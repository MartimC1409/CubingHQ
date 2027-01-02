/* Tests that no time made on the timer is lost without a word (timer.js),
   with the real timer, stats and merge over a small stand-in for the page.

   Two tabs: the solves of both are kept, whichever saves last and whether
   or not the browser told one about the other; what one tab deletes,
   clears or imports again is not undone by the other; a session made or
   deleted in one tab is made or deleted in both.

   Full storage: a warning that stays, with the way to export and to make
   room, and that goes when saving works again. Room is made only when
   asked, from the older scrambles; the times stay.

   The keys 1, 2 and 3 do nothing while the clock runs.

   Run: node scripts/test_timer_keeps_solves.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const KEY = 'cstimer_data_v2';

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/** One browser: its storage, the limit it has and the tabs open on it. */
function browser(stored) {
    const b = { raw: stored ? JSON.stringify(stored) : null, limit: Infinity, tabs: [], now: 1e12 };
    b.saved = () => JSON.parse(b.raw);
    b.times = (sid) => (b.saved().sessions[sid] || { solves: [] }).solves.map(s => s.time + (s.penalty || '')).join();
    b.open = () => { const t = tab(b); b.tabs.push(t); return t; };
    return b;
}

function tab(b) {
    const timers = new Map(), listeners = {}, onWindow = {}, said = [];
    let clock = 0, nextTimer = 1;
    class El {
        constructor(tag, id) { Object.assign(this, { tagName: tag.toUpperCase(), id: id || '', className: '', dataset: {}, style: {}, children: [], parentNode: null, on: {}, _text: '' }); }
        get classList() {
            const names = () => this.className.split(' ').filter(Boolean);
            const set = (c, want) => { this.className = names().filter(x => x !== c).concat(want ? c : []).join(' '); };
            return { contains: c => names().includes(c), add: c => set(c, true), remove: c => set(c, false), toggle: set };
        }
        get isConnected() { return document.body.contains(this); }
        set innerHTML(v) { this.children = []; this._text = v; }
        set textContent(v) { this.innerHTML = String(v); }
        get textContent() { return this._text + this.children.map(c => c.textContent).join(' '); }
        setAttribute() { }
        insertBefore(c, before) { c.parentNode = this; this.children.splice(this.children.indexOf(before), 0, c); }
        appendChild(c) { c.parentNode = this; this.children.push(c); }
        append(...all) { all.forEach(c => this.appendChild(c)); }
        remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
        contains(e) { for (; e; e = e.parentNode) if (e === this) return true; return false; }
        all() { return this.children.flatMap(c => [c, ...c.all()]); }
        matches(sel) { return sel.split(',').map(s => s.trim()).some(s => (s[0] === '#' ? this.id === s.slice(1) : s[0] === '.' ? this.classList.contains(s.slice(1)) : this.tagName === s.toUpperCase())); }
        closest(sel) { for (let e = this; e; e = e.parentNode) if (e.matches(sel)) return e; return null; }
        querySelector(sel) { return this.all().find(e => e.matches(sel)) || null; }
        querySelectorAll(sel) { return this.all().filter(e => e.matches(sel)); }
        addEventListener(type, fn) { (this.on[type] = this.on[type] || []).push(fn); }
        click() { (this.on.click || []).forEach(fn => fn({ target: this })); }
    }
    const document = {
        documentElement: { hasAttribute: () => true },      // sync.js: only the merging
        createElement: tag => new El(tag),
        querySelector: sel => document.body.querySelector(sel),
        querySelectorAll: sel => document.body.querySelectorAll(sel),
        getElementById: id => document.body.querySelector(`#${id}`),
        addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
        dispatchEvent: e => (listeners[e.type] || []).forEach(fn => fn(e)),
    };
    document.body = new El('body');
    document.activeElement = document.body;
    document.body.appendChild(new El('input', 'cs-import-file'));
    for (const id of ['timer-view', 'cs-timer-display-area', 'timer-display-text', 'cs-solve-list']) document.body.appendChild(new El('div', id));
    document.getElementById('timer-view').className = 'view active';
    const window = {
        document, console: { ...console, warn() { } }, confirm: (m) => { said.push(m); return true; }, alert: (m) => { said.push(m); }, performance: { now: () => clock },
        Date: class extends Date { static now() { return ++b.now; } },
        localStorage: {
            getItem: () => b.raw,
            setItem: (k, v) => {
                if (v.length > b.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
                b.raw = v;
            },
        },
        CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
        addEventListener: (type, fn) => { (onWindow[type] = onWindow[type] || []).push(fn); },
        setTimeout: (fn, ms) => { timers.set(nextTimer, { fn, at: clock + (ms || 0) }); return nextTimer++; },
        clearTimeout: id => timers.delete(id),
        FileReader: class { readAsText(text) { this.result = text; this.onload(); } },
        requestAnimationFrame: () => 1, cancelAnimationFrame() { },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'cstimer-import.js', 'timer.js', 'sync.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file });
    const TM = window.TimerModule;
    const t = {
        TM, said, document,
        ready: TM.init(),
        times: () => TM.getSession().solves.map(s => s.time + (s.penalty || '')).join(),
        warning: () => document.querySelector('.cs-unsaved'),
        wait(ms) {
            const end = clock + ms;
            for (;;) {
                const due = [...timers].filter(([, x]) => x.at <= end).sort((x, y) => x[1].at - y[1].at)[0];
                if (!due) break;
                timers.delete(due[0]); clock = due[1].at; due[1].fn();
            }
            clock = end;
        },
        key(key, code) {
            const e = { key, code: code || key, target: document.body, preventDefault() { }, stopPropagation() { } };
            for (const type of ['keydown', 'keyup']) listeners[type].forEach(fn => fn(Object.assign(e, { type })));
        },
        solve(ms) { TM.smartStart(); t.wait(ms); TM.smartStop(); t.wait(400); },
        give(data) { document.getElementById('cs-import-file').on.change[0]({ target: { files: [JSON.stringify(data)], value: 'x' } }); },
        /** The browser says another tab wrote. */
        told() { (onWindow.storage || []).forEach(fn => fn({ key: KEY })); t.wait(0); },
    };
    return t;
}

const start = () => ({
    sessions: {
        s1: { id: 's1', name: 'Main', event: '333', createdAt: 1, solves: [9000, 9500].map((time, i) => ({ id: `a${i}`, time, scramble: 'R U', event: '333', penalty: '', timestamp: 100 + i })) },
        s2: { id: 's2', name: 'Other', event: '333', createdAt: 2, solves: [{ id: 'b0', time: 7000, scramble: 'R U', event: '333', penalty: '', timestamp: 50 }] },
    },
    sessionOrder: ['s1', 's2'], settings: {}, activeSession: 's1',
});
async function two() {
    const b = browser(start()), A = b.open(), B = b.open();
    await A.ready; await B.ready;
    return { b, A, B };
}

(async () => {
    /* ---- two tabs ------------------------------------------------------- */
    for (const told of [false, true]) {
        const how = told ? ' (the browser told the other tab)' : ' (nobody told the other tab)';
        {
            const { b, A, B } = await two();
            A.solve(1000); A.solve(2000);
            if (told) { B.told(); check('the other tab shows them at once', B.times() === '9000,9500,1000,2000', B.times()); }
            B.solve(3000);
            check('the solves of both tabs are kept' + how, b.times('s1') === '9000,9500,1000,2000,3000', b.times('s1'));
            check('...and both are in the tab that saved last' + how, B.times() === b.times('s1'), B.times());
            if (told) A.told();
            A.solve(4000);
            check('...and back again' + how, b.times('s1') === '9000,9500,1000,2000,3000,4000', b.times('s1'));
        }
        {
            const { b, A, B } = await two();
            A.key('Backspace'); A.wait(100);
            if (told) B.told();
            B.solve(3000);
            check('a solve deleted in one tab does not come back' + how, b.times('s1') === '9000,3000', b.times('s1'));
        }
        {
            const { b, A, B } = await two();
            A.key('3'); A.wait(100);
            if (told) B.told();
            B.solve(3000);
            check('a DNF given in one tab stays' + how, b.times('s1') === '9000,9500DNF,3000', b.times('s1'));
        }
        {
            const { b, A, B } = await two();
            A.TM.deleteSession('s2'); A.wait(10);
            await A.TM.newSession('New', '222'); A.wait(10);
            if (told) B.told();
            B.solve(3000);
            const s = b.saved();
            check('a session deleted in one tab stays deleted, and a new one stays' + how, !s.sessions.s2 && s.sessionOrder.length === 2 && s.sessionOrder.every(id => s.sessions[id]) && b.times('s1') === '9000,9500,3000', JSON.stringify(s.sessionOrder));
        }
    }
    {
        // The session open in one tab, deleted in the other just before a solve.
        const { b, A, B } = await two();
        A.TM.deleteSession('s1'); A.wait(10);
        B.solve(3000);
        check('a session deleted in one tab and used in the other comes back with its solves', b.times('s1') === '9000,9500,3000', b.times('s1'));
    }
    {
        const { b, A, B } = await two();
        A.TM.deleteSession('s1'); A.wait(10);
        B.TM.deleteSession('s2'); B.wait(10);
        B.solve(3000);
        check('each tab deletes what the other left: there is still a session to solve in', b.times('s1') === '9000,9500,3000', b.times('s1'));
    }
    {
        const { A, B } = await two();
        A.TM.deleteSession('s1'); A.wait(10);
        B.told();
        check('the other tab leaves a session that is gone', B.TM.state.activeSession === 's2' && B.times() === '7000', B.TM.state.activeSession);
    }
    {
        // Cleared in the past, then put back there by an import (addedAt).
        const data = start();
        data.sessions.s1.clearedAt = 5000; data.sessions.s1.solves = [];
        const b = browser(data), A = b.open(), B = b.open();
        await A.ready; await B.ready;
        A.TM.getSession().solves.push(...start().sessions.s1.solves.map(s => ({ ...s, addedAt: 6000 })));
        A.TM.saveState(); A.wait(10);
        B.told(); B.solve(3000);
        check('what was brought back in one tab is not cleared again by the other', b.times('s1') === '9000,9500,3000', b.times('s1'));
    }
    {
        const { b, A, B } = await two();
        B.TM.smartStart(); B.wait(1000);
        A.solve(2000); B.told();
        check('a solve under way is left alone', B.TM.getPhase() === 'running' && B.times() === '9000,9500');
        B.wait(500); B.TM.smartStop(); B.wait(400);
        check('...and nothing is missing when it ends', b.times('s1') === '9000,9500,2000,1500', b.times('s1'));
    }

    {
        // No room for this tab, twice, while the other one saves: what the other did is taken once.
        const { b, A, B } = await two();
        A.solve(1000);
        b.limit = 10;
        B.solve(3000); B.solve(3500);
        check('the solves of the other tab appear once in the tab that cannot save', B.times() === '9000,9500,1000,3000,3500', B.times());
        b.limit = Infinity;
        B.solve(4000);
        check('...and everything is saved when it can', b.times('s1') === '9000,9500,1000,3000,3500,4000', b.times('s1'));
    }
    {
        // An import that does not fit goes back to what this tab had, without the other's solves.
        const { b, A, B } = await two();
        A.solve(1000);
        b.limit = b.raw.length + 50;
        B.give({ session1: Array.from({ length: 50 }, (_, i) => [[0, 5000 + i], "R U R' U'", '', 1600000000 + i]), properties: { sessionData: JSON.stringify({ 1: { name: 'x', opt: {} } }) } });
        check('a csTimer import with no room says so', /not enough room/.test(B.said.at(-1)), B.said.at(-1));
        check('...and keeps what the other tab saved', b.times('s1') === '9000,9500,1000' && b.saved().sessionOrder.length === 2, b.times('s1'));
    }

    /* ---- the storage is full -------------------------------------------- */
    {
        const data = start();
        data.sessions.s1.solves = Array.from({ length: 300 }, (_, i) => ({ id: `c${i}`, time: 9000, scramble: "R U R' U' ".repeat(6), event: '333', penalty: '', timestamp: 100 + i }));
        const b = browser(data), A = b.open();
        await A.ready; A.wait(10);
        A.solve(1000);
        check('no warning while the times are saved', !A.warning());
        b.limit = b.raw.length + 20;
        A.solve(2000);
        check('full: there is a warning', A.warning() && /not being saved/.test(A.warning().textContent), A.warning() && A.warning().textContent);
        A.wait(60000); A.solve(3000);
        check('...it stays, and there is only one', A.document.querySelectorAll('.cs-unsaved').length === 1);
        check('...the saved times are as they were, and nothing gave up its scramble', b.saved().sessions.s1.solves.length === 301 && b.saved().sessions.s1.solves.every(s => s.scramble));
        const [exportBtn, free] = A.warning() ? A.warning().querySelectorAll('button') : [];
        check('...with a way to export and a way to make room', !!exportBtn && !!free);
        if (free) free.click();
        const solves = b.saved().sessions.s1.solves;
        check('making room asks first and saves every time', A.said.length === 1 && solves.length === 303, `${A.said.length} ${solves.length}`);
        check('...only the older scrambles go', solves.filter(s => s.scramble === undefined).length === 103 && solves.slice(-200).every(s => s.scramble !== undefined), solves.filter(s => s.scramble === undefined).length);
        check('...and the warning goes', !A.warning());

        b.limit = 10;
        A.solve(4000);
        const kept = A.TM.getSession().solves.filter(s => s.scramble !== undefined).length;
        if (A.warning()) A.warning().querySelectorAll('button')[1].click();
        check('still no room: it says so and the warning stays', A.said.length === 3 && !!A.warning(), A.said.length);
        check('...and no scramble was given up for nothing', A.TM.getSession().solves.filter(s => s.scramble !== undefined).length === kept);
        b.limit = Infinity;
        A.solve(5000);
        check('room again: the warning goes by itself, with every time saved', !A.warning() && b.saved().sessions.s1.solves.length === 305);
    }

    /* ---- 1, 2 and 3 while the clock runs --------------------------------- */
    {
        const b = browser(start()), A = b.open();
        await A.ready; A.wait(10);
        A.TM.smartStart(); A.wait(1000);
        for (const [key, code] of [['3', 'Digit3'], ['2', 'Numpad2'], ['"', 'Digit3'], ['1', 'Digit1']]) {
            A.key(key, code);
            check(`${key} (${code}) during a solve changes nothing`, A.times() === '9000,9500' && !A.TM.getSession().solves[1].editedAt, A.times());
        }
        A.TM.smartStop(); A.wait(400);
        A.key('2', 'Digit2');
        check('after it, 2 gives the last solve a +2', A.times() === '9000,9500,1000+2', A.times());
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
