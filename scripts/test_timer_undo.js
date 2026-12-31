/* Tests taking back a deleted solve (timer.js), with the real timer, stats
   and sync over a small stand-in for the page.

   The ×, the Delete button after a solve, the bin of the list, Backspace
   and Ctrl+Z all show the bar; Undo puts the solve back where it was,
   whole, and the averages with it; it is still there after a reload, and
   after a sync, whether or not the account heard of the deletion; the bar
   goes by itself, and when a solve starts; the keyboard reaches the
   button and pressing it does not start the timer.

   Run: node scripts/test_timer_undo.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'sync.js'));
const Stats = require(path.join(ROOT, 'cube-stats.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/* ---- as much of a page as the timer needs ------------------------------- */
function page(stored) {
    const timers = new Map();
    let clock = 0, nextTimer = 1;
    const document = {};
    class El {
        constructor(tag, id) { Object.assign(this, { tagName: tag.toUpperCase(), id: id || '', className: '', dataset: {}, style: {}, attrs: {}, children: [], parentNode: null, on: {}, _text: '' }); }
        get classList() {
            const has = c => this.className.split(' ').includes(c);
            return {
                contains: has, add: c => { if (!has(c)) this.className += ` ${c}`; },
                remove: c => { this.className = this.className.split(' ').filter(x => x !== c).join(' '); },
                toggle(c, want) { if (want) this.add(c); else this.remove(c); },
            };
        }
        get isConnected() { for (let e = this; e; e = e.parentNode) if (e === document.body) return true; return false; }
        set innerHTML(v) { this.children.forEach(c => { c.parentNode = null; }); this.children = []; this._text = v; }
        set textContent(v) { this.innerHTML = String(v); }
        get textContent() { return this._text + this.children.map(c => c.textContent).join(' '); }
        setAttribute(k, v) { this.attrs[k] = v; }
        appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c; }
        append(...all) { all.forEach(c => this.appendChild(c)); }
        remove() { if (!this.parentNode) return; this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; if (!document.activeElement.isConnected) document.activeElement = document.body; }
        contains(e) { for (; e; e = e.parentNode) if (e === this) return true; return false; }
        matches(sel) { return sel.split(',').map(s => s.trim()).some(s => (s[0] === '.' ? s.slice(1).split('.').every(c => this.classList.contains(c)) : s[0] === '#' ? this.id === s.slice(1) : this.tagName === s.toUpperCase())); }
        closest(sel) { for (let e = this; e; e = e.parentNode) if (e.matches(sel)) return e; return null; }
        all() { return this.children.flatMap(c => [c, ...c.all()]); }
        querySelector(sel) { return this.all().find(e => e.matches(sel)) || null; }
        querySelectorAll(sel) { return this.all().filter(e => e.matches(sel)); }
        addEventListener(type, fn) { (this.on[type] = this.on[type] || []).push(fn); }
        focus() { document.activeElement = this; }
        blur() { document.activeElement = document.body; }
        click() { for (let e = this; e; e = e.parentNode) (e.on.click || []).forEach(fn => fn({ target: this, stopPropagation() { }, preventDefault() { } })); }
    }
    const listeners = {};
    document.body = new El('body');
    document.activeElement = document.body;
    Object.assign(document, {
        createElement: tag => new El(tag),
        querySelector: sel => document.body.querySelector(sel),
        querySelectorAll: sel => document.body.querySelectorAll(sel),
        getElementById: id => document.body.querySelector(`#${id}`),
        addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
        dispatchEvent: e => (listeners[e.type] || []).forEach(fn => fn(e)),
    });
    for (const id of ['timer-view', 'timer-display-text', 'cs-solve-list', 'cs-btn-delete-last', 'cs-solve-actions', 'cs-act-plus2', 'cs-act-dnf', 'cs-act-delete']) document.body.appendChild(new El('div', id));
    document.getElementById('timer-view').className = 'view active';
    const storage = stored || {};
    const window = {
        document, console, confirm: () => true, alert() { }, performance: { now: () => clock },
        localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
        CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
        setTimeout: (fn, ms) => { timers.set(nextTimer, { fn, at: clock + (ms || 0) }); return nextTimer++; },
        clearTimeout: id => timers.delete(id),
        requestAnimationFrame: () => 1, cancelAnimationFrame() { },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file });
    const TM = window.TimerModule;
    return {
        document, storage, TM,
        ready: TM.init(),
        $: sel => document.querySelector(sel),
        bar: () => document.querySelector('.cs-undo'),
        undo: () => document.querySelector('.cs-undo-btn'),
        wait(ms) {
            const end = clock + ms;
            for (;;) {
                const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) break;
                timers.delete(due[0]); clock = due[1].at; due[1].fn();
            }
            clock = end;
        },
        /** @returns whether the page kept the key for itself */
        key(name, more) {
            let kept = false;
            const e = Object.assign({ key: name, code: name === ' ' ? 'Space' : name, target: document.activeElement, preventDefault() { kept = true; }, stopPropagation() { } }, more);
            for (const type of ['keydown', 'keyup']) (listeners[type] || []).forEach(fn => fn(Object.assign(e, { type })));
            return kept;
        },
    };
}

const KEY = 'cstimer_data_v2';
const SOLVES = [[12340, '+2'], [9000, ''], [15000, 'DNF'], [11000, ''], [13000, ''], [10500, '']]
    .map(([time, penalty], i) => ({ id: `s${i}`, time, penalty, scramble: `R${i} U`, event: '333', timestamp: 1000 + i, comment: `c${i}` }));
const store = () => ({
    [KEY]: JSON.stringify({
        sessions: { a: { id: 'a', name: 'Main', event: '333', solves: SOLVES }, b: { id: 'b', name: 'Other', event: '222', solves: [] } },
        sessionOrder: ['a', 'b'], activeSession: 'a', settings: {},
    }),
});
const open = async (stored) => { const p = page(stored || store()); await p.ready; p.wait(100); return p; };
const solves = p => p.TM.state.sessions.a.solves;
/** Everything of the solves but the id, which is a new one after an undo. */
const content = list => JSON.stringify(list.map(({ id, ...rest }) => rest));
const averages = list => [5, 12].map(n => Stats.getAverage(list, n)).concat(Stats.getBestSingle(list), Stats.getMean(list)).join();
const remove = (p, id) => p.document.querySelectorAll('.cs-solve').find(r => r.dataset.solveId === id).querySelector('.cs-solve-del').click();

(async () => {
    /* ---- every way of deleting one solve ------------------------------- */
    const ways = {
        'the ×': [p => remove(p, 's1'), 's1', '9.00'],
        'the × on the first solve': [p => remove(p, 's0'), 's0', '14.34'],
        'the bin of the list': [p => p.$('#cs-btn-delete-last').click(), 's5', '10.50'],
        'Backspace': [p => p.key('Backspace'), 's5', '10.50'],
        'Shift+Backspace': [p => p.key('Backspace', { shiftKey: true }), 's5', '10.50'],
        'Ctrl+Z': [p => p.key('z', { ctrlKey: true }), 's5', '10.50'],
    };
    for (const [way, [act, id, shown]] of Object.entries(ways)) {
        const p = await open();
        act(p);
        check(`${way} deletes at once`, solves(p).length === 5 && !solves(p).some(s => s.id === id));
        check(`${way} shows the bar, with the time`, p.bar() && p.bar().textContent.includes(shown), p.bar() && p.bar().textContent);
        if (!p.undo()) continue;
        p.undo().click();
        check(`${way}: Undo puts it back in its place, whole`, content(solves(p)) === content(SOLVES), content(solves(p)));
        check(`${way}: the averages are what they were`, averages(solves(p)) === averages(SOLVES));
        check(`${way}: the bar goes`, !p.bar());
        p.wait(100);
        const again = await open(p.storage);
        check(`${way}: still there after a reload`, content(solves(again)) === content(SOLVES));
    }

    /* ---- the Delete button after a solve ------------------------------- */
    {
        const p = await open();
        p.TM.smartStart(); p.wait(8000); p.TM.smartStop(); p.wait(100);
        const id = solves(p)[6].id;
        p.$('#cs-act-delete').click();
        check('the Delete button shows the bar', solves(p).length === 6 && p.bar());
        if (p.undo()) p.undo().click();
        check('...and Undo brings the solve back', solves(p).length === 7 && solves(p)[6].time === 8000);

        // Taken back while its +2 / DNF buttons are still there: they are for it.
        p.TM.smartStart(); p.wait(7000); p.TM.smartStop(); p.wait(100);
        remove(p, solves(p)[7].id);
        if (p.undo()) p.undo().click();
        p.$('#cs-act-plus2').click();
        check('the +2 button still works on a solve taken back', solves(p)[7] && solves(p)[7].penalty === '+2');
        check('the solve before is untouched', solves(p)[6] && solves(p)[6].penalty === '' && id);
    }

    /* ---- what happens in between ----------------------------------------- */
    {
        const p = await open();
        remove(p, 's1');
        p.wait(6500);
        check('the bar stays long enough to be read', p.bar());
        p.wait(1500);
        check('...and goes by itself', !p.bar() && solves(p).length === 5);
        remove(p, 's2'); p.wait(5000); remove(p, 's3'); p.wait(5000);
        check('a second deletion has all its time', p.bar() && p.bar().textContent.includes('11.00'));
        check('one bar at a time', p.document.querySelectorAll('.cs-undo').length === 1);
        await p.TM.switchSession('b');
        if (p.undo()) p.undo().click();
        check('it goes back to its own session', p.TM.state.sessions.b.solves.length === 0 && solves(p).map(s => s.time).join() === '12340,11000,13000,10500', solves(p).map(s => s.time).join());
        await p.TM.switchSession('a');
        remove(p, 's4');
        p.TM.smartStart();
        check('a solve starting takes the bar away: a tap anywhere stops the clock', !p.bar());
    }
    {
        const p = await open();
        remove(p, 's1');
        p.TM.deleteSession('a');
        check('a session deleted meanwhile takes the bar with it', !p.bar());
    }

    /* ---- the keyboard, and screen readers --------------------------------- */
    {
        const p = await open();
        p.key('Backspace');
        check('the bar is announced', p.bar() && p.bar().attrs.role === 'alert');
        check('deleting does not take the focus: Space is for the next solve', p.document.activeElement === p.document.body);
        check('Tab goes to Undo', p.key('Tab') && p.undo() && p.document.activeElement === p.undo());
        check('a real button, with a name', p.undo() && p.undo().tagName === 'BUTTON' && p.undo().textContent === 'Undo');
        check('Space on it is the button\'s, not the timer\'s', !p.key(' ') && p.TM.getPhase() === 'idle');
        p.wait(20000);
        check('it does not go while the focus is on it', p.bar());
        check('the next Tab moves on', !p.key('Tab'));
        p.document.activeElement.blur();
        p.wait(8000);
        check('...and then it goes', !p.bar());
    }

    /* ---- the account sync ------------------------------------------------- */
    for (const synced of [false, true]) {
        const label = synced ? 'the account had heard of the deletion' : 'the account had not';
        const db = { index: { timer: {} }, parts: {} };
        const copy = x => JSON.parse(JSON.stringify(x));
        const api = {
            index: async () => copy(db.index), part: async n => copy(db.parts[n] || []),
            post: async ({ parts = {}, index = {} }) => {
                for (const [n, v] of Object.entries(parts)) { if (v === null) delete db.parts[n]; else db.parts[n] = copy(v); }
                for (const [k, v] of Object.entries(index)) { if (k.startsWith('timer/')) db.index.timer[k.slice(6)] = copy(v); else db.index[k] = copy(v); }
            },
        };
        const p = await open(), seen = {}, otherSeen = {};
        let other = { sessions: {}, sessionOrder: [] };
        const here = () => S.run({ api, timer: { read: p.TM.getSyncData, write: p.TM.applySyncData }, seen });
        const there = () => S.run({ api, timer: { read: () => other, write: d => { other = d; } }, seen: otherSeen });
        await here(); await there();
        remove(p, 's1');
        if (synced) {
            await here(); await there();
            check('the deletion reached the other device', other.sessions.a.solves.length === 5);
            // Something new from there, merged here while the bar is up.
            other.sessions.a.solves.push({ id: 'new', time: 8000, scramble: 'F', event: '333', penalty: '', timestamp: 9000 });
            await there(); await here();
        }
        if (p.undo()) p.undo().click();
        await here(); await there(); await here(); await there();
        const want = synced ? '12340,9000,15000,11000,13000,10500,8000' : '12340,9000,15000,11000,13000,10500';
        check(`${label}: it stays, once, in its place`, solves(p).map(s => s.time).join() === want, solves(p).map(s => s.time).join());
        check(`${label}: and on the other device`, other.sessions.a.solves.map(s => s.time).join() === want, other.sessions.a.solves.map(s => s.time).join());
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
