/* Tests the card a solve of the list opens (timer.js), with the real timer,
   stats, csTimer import and sync over a small stand-in for the page.

   A row opens it; the scramble is there whole and is copied whole; the
   comment of a csTimer file shows, as text; a new one is still there after
   a reload and on another device; the time and the penalty are changed
   there; Delete can be undone; the keys pressed in it do not reach the
   timer; it goes with its solve, its session, and when a solve starts.

   Run: node scripts/test_timer_solve_card.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'sync.js'));
const CsTimerImport = require(path.join(ROOT, 'cstimer-import.js'));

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
        fire(type) { (this.on[type] || []).forEach(fn => fn({ target: this })); }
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
    const panel = new El('div'); panel.className = 'cs-solve-list-panel'; document.body.appendChild(panel);
    for (const id of ['timer-view', 'timer-display-text', 'cs-solve-list', 'cs-btn-delete-last']) document.body.appendChild(new El('div', id));
    panel.appendChild(document.getElementById('cs-solve-list'));
    document.getElementById('timer-view').className = 'view active';
    const storage = stored || {};
    const window = {
        document, console, navigator: { clipboard: { writeText: async t => { storage.copied = t; } } }, confirm: () => true, alert() { }, performance: { now: () => clock },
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
            const e = Object.assign({ key: name, code: name === ' ' ? 'Space' : name, target: document.activeElement, preventDefault() { kept = true; }, stopPropagation() { }, stopImmediatePropagation() { } }, more);
            for (const type of ['keydown', 'keyup']) (listeners[type] || []).forEach(fn => fn(Object.assign(e, { type })));
            return kept;
        },
    };
}

const KEY = 'cstimer_data_v2';
const LONG = "R2 U' F2 D L2 B2 U2 F2 R2 D' B2 L' F U2 R' B D2 L U' F'";
const HTML = '<img src=x onerror=alert(1)> <b>pause</b>';
const SOLVES = [
    { id: 's0', time: 12340, penalty: '+2', scramble: LONG, event: '333', timestamp: 1000, comment: HTML, phases: [1000, 5000, 3000, 3340] },
    { id: 's1', time: 9000, penalty: '', scramble: 'R U', event: '333', timestamp: 2000 },
    { id: 's2', time: 11000, penalty: '', scramble: 'F U', event: '333', timestamp: 3000 },
];
const store = () => ({
    [KEY]: JSON.stringify({
        sessions: { a: { id: 'a', name: 'Main', event: '333', solves: SOLVES }, b: { id: 'b', name: 'Other', event: '222', solves: [] } },
        sessionOrder: ['a', 'b'], activeSession: 'a', settings: {},
    }),
});
const open = async (stored) => { const p = page(stored || store()); await p.ready; p.wait(100); return p; };
const solve = (p, id) => p.TM.state.sessions.a.solves.find(s => s.id === id);
const row = (p, id) => p.document.querySelectorAll('.cs-solve').find(r => r.dataset.solveId === id);
const card = p => p.$('.cs-card');
const type = (p, sel, text) => { const el = p.$(sel); el.focus(); el.value = text; el.fire('input'); return el; };
const pen = (p, text) => p.document.querySelectorAll('.cs-card-pen').find(b => b.textContent === text);

(async () => {
    /* ---- opening it ------------------------------------------------------ */
    {
        const p = await open();
        check('the time of a row is a button: the keyboard reaches it', row(p, 's0').querySelector('.cs-solve-time').tagName === 'BUTTON');
        for (const part of ['.cs-solve-time', '.cs-solve-num', '.cs-solve-scramb']) {
            row(p, 's0').querySelector(part).click();
            check(`${part} opens the card`, card(p));
            if (!card(p)) break;
            p.$('.cs-card-back').click();
            check('the back button closes it', !card(p));
            check('...and the focus goes back to the row', p.document.activeElement === row(p, 's0').querySelector('.cs-solve-time'));
        }
        row(p, 's0').querySelector('.cs-solve-pen').click();
        check('the penalty of the row still changes there', !card(p) && solve(p, 's0').penalty === 'DNF');
        row(p, 's0').click();
        if (!card(p)) { console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); }
        check('it opens in the place of the list, inside its panel', card(p).parentNode === p.$('.cs-solve-list-panel') && card(p).parentNode.classList.contains('is-solve-open'));
        check('it takes the focus', p.document.activeElement === card(p));
        row(p, 's1').click();
        check('one card at a time', p.document.querySelectorAll('.cs-card').length === 1);
    }

    /* ---- what it shows --------------------------------------------------- */
    {
        const p = await open();
        row(p, 's0').click();
        check('the time, with its penalty', p.$('.cs-card-time').textContent === '14.34', p.$('.cs-card-time').textContent);
        check('the date', p.$('.cs-card-date').textContent.includes('1970'));
        check('the whole scramble', p.$('.cs-card-scramble').textContent === LONG);
        p.$('.cs-card-copy').click(); await new Promise(setImmediate);
        check('...copied whole', p.storage.copied === LONG && p.$('.cs-card-copy').textContent === 'Copied', p.$('.cs-card-copy').textContent);
        p.wait(3000);
        check('...and it can be copied again', p.$('.cs-card-copy').textContent === 'Copy');
        check('the phases', /Cross\s+1\.00.*F2L\s+5\.00.*OLL\s+3\.00.*PLL\s+3\.34/.test(p.$('.cs-card-phases').textContent), p.$('.cs-card-phases').textContent);
        check('the comment is the value of a field, never markup', p.$('.cs-card-comment').value === HTML && !card(p).querySelector('img'));
        check('the penalty in use is marked', pen(p, '+2').attrs['aria-pressed'] === 'true' && pen(p, 'OK').attrs['aria-pressed'] === 'false');
        row(p, 's1').click();
        check('no phases, nothing about phases', !p.$('.cs-card-phases'));
        check('no comment, an empty field', p.$('.cs-card-comment').value === '');
    }

    /* ---- the comment ----------------------------------------------------- */
    {
        const p = await open();
        row(p, 's1').click();
        type(p, '.cs-card-comment', ` ${HTML} `);
        check('it is kept, and marked as an edit for the sync', solve(p, 's1').comment === HTML && solve(p, 's1').editedAt > 0);
        type(p, '.cs-card-comment', 'x'.repeat(300));
        check('200 characters at most', solve(p, 's1').comment.length === 200 && p.$('.cs-card-comment').maxLength === 200);
        type(p, '.cs-card-comment', 'lucky cross');
        p.wait(1000);
        const again = await open(p.storage);
        row(again, 's1').click();
        check('it survives a reload', again.$('.cs-card-comment').value === 'lucky cross');
        type(again, '.cs-card-comment', '  ');
        check('emptied, it is gone', !('comment' in solve(again, 's1')));
    }
    {
        const file = { session1: [[[0, 10500], LONG, HTML, 1700000000]], properties: { sessionData: JSON.stringify({ 1: { name: 'Old', opt: { scrType: '333' } } }) } };
        const [session] = CsTimerImport.parse(file).sessions;
        const stored = JSON.parse(store()[KEY]);
        stored.sessions.a.solves = session.solves.map((s, i) => ({ id: `c${i}`, event: '333', ...s }));
        const p = await open({ [KEY]: JSON.stringify(stored) });
        row(p, 'c0').click();
        check('a comment from csTimer is there', p.$('.cs-card-comment').value === HTML);
    }

    /* ---- the comment, on two devices --------------------------------------- */
    {
        const db = { index: { timer: {} }, parts: {} };
        const copy = x => JSON.parse(JSON.stringify(x));
        const api = {
            index: async () => copy(db.index), part: async n => copy(db.parts[n] || []),
            post: async ({ parts = {}, index = {} }) => {
                for (const [n, v] of Object.entries(parts)) { if (v === null) delete db.parts[n]; else db.parts[n] = copy(v); }
                for (const [k, v] of Object.entries(index)) { if (k.startsWith('timer/')) db.index.timer[k.slice(6)] = copy(v); else db.index[k] = copy(v); }
            },
        };
        const one = await open(), two = await open({}), seen = [{}, {}];
        const sync = (p, i) => S.run({ api, timer: { read: p.TM.getSyncData, write: p.TM.applySyncData }, seen: seen[i] });
        await sync(one, 0); await sync(two, 1);
        await two.TM.switchSession('a');
        row(one, 's1').click();
        type(one, '.cs-card-comment', 'from one');
        await sync(one, 0); await sync(two, 1);
        row(two, 's1').click();
        check('a new comment reaches the other device', two.$('.cs-card-comment').value === 'from one');

        // A change arrives from there while something is being written here.
        two.document.body.focus();
        type(one, '.cs-card-comment', 'half a sent');
        two.TM.state.sessions.a.solves[2].penalty = 'DNF'; two.TM.state.sessions.a.solves[2].editedAt = Date.now() + 5000;
        await sync(two, 1); await sync(one, 0);
        check('a sync does not touch what is being written', card(one) && one.$('.cs-card-comment').value === 'half a sent' && one.document.activeElement === one.$('.cs-card-comment') && solve(one, 's2').penalty === 'DNF');
        // An edit is told from the one before by its time, in milliseconds, and nobody types two in the same one.
        await new Promise(r => setTimeout(r, 5));
        type(one, '.cs-card-comment', 'half a sentence');
        check('...and what follows is kept', solve(one, 's1').comment === 'half a sentence');
        await sync(one, 0); await sync(two, 1);
        check('an open card shows what arrived', two.$('.cs-card-comment').value === 'half a sentence', two.$('.cs-card-comment').value);
    }

    /* ---- the time and the penalty ------------------------------------------ */
    {
        const p = await open();
        row(p, 's0').click();
        check('the field has the time without the penalty', p.$('.cs-card-raw').value === '12.34');
        for (const [text, ms] of [['10.5', 10500], ['1:02.34', 62340], ['1:02,34', 62340], ['9,5', 9500], ['1234', 12340]]) {
            type(p, '.cs-card-raw', text).fire('change');
            check(`"${text}" is a time`, solve(p, 's0').time === ms, solve(p, 's0').time);
        }
        check('the card and the list follow', p.$('.cs-card-time').textContent === '14.34' && row(p, 's0').querySelector('.cs-solve-time').textContent === '14.34' && p.$('.cs-card-raw').value === '12.34');
        for (const text of ['', 'abc', '0', '-3.2']) {
            type(p, '.cs-card-raw', text).fire('change');
            check(`"${text}" is not, and changes nothing`, solve(p, 's0').time === 12340 && !p.$('.cs-card-error').hidden && p.$('.cs-card-raw').attrs['aria-invalid'] === 'true');
        }
        type(p, '.cs-card-raw', '12.00').fire('change');
        check('the warning goes with a good one', p.$('.cs-card-error').hidden && p.$('.cs-card-raw').attrs['aria-invalid'] === 'false');
        pen(p, 'DNF').click();
        check('DNF', solve(p, 's0').penalty === 'DNF' && p.$('.cs-card-time').textContent === 'DNF' && pen(p, 'DNF').attrs['aria-pressed'] === 'true');
        pen(p, 'OK').click();
        check('OK', solve(p, 's0').penalty === '' && p.$('.cs-card-time').textContent === '12.00');
    }

    /* ---- deleting ---------------------------------------------------------- */
    {
        const p = await open();
        row(p, 's0').click();
        p.$('.cs-card-delete').click();
        check('Delete deletes this solve and goes back to the list', !solve(p, 's0') && p.TM.state.sessions.a.solves.length === 2 && !card(p) && !p.$('.cs-solve-list-panel').classList.contains('is-solve-open'));
        p.$('.cs-undo-btn').click();
        const back = p.TM.state.sessions.a.solves[0];
        check('...and can be undone, comment and phases included', back.comment === HTML && back.phases.length === 4);
    }

    /* ---- the keyboard ------------------------------------------------------ */
    {
        const p = await open();
        row(p, 's0').click();
        p.key('Backspace'); p.key('2'); p.key('3'); p.key('z', { ctrlKey: true });
        check('the keys for the last solve do nothing while another is open', p.TM.state.sessions.a.solves.length === 3 && solve(p, 's2').penalty === '');
        p.$('.cs-card-copy').focus();
        check('Space on a button is the button\'s', !p.key(' ') && p.TM.getPhase() === 'idle');
        p.$('.cs-card-comment').focus();
        check('Space in the comment is a space', !p.key(' ') && p.TM.getPhase() === 'idle');
        p.key('Escape');
        check('Escape closes it, from the comment too', !card(p) && p.document.activeElement === row(p, 's0').querySelector('.cs-solve-time'));
        row(p, 's0').click();
        check('Space outside its controls is still the timer\'s', p.key(' '));
    }

    /* ---- when it goes ------------------------------------------------------ */
    {
        const p = await open();
        row(p, 's0').click();
        p.TM.smartStart();
        check('a solve starting closes it', !card(p));
        p.wait(5000); p.TM.smartStop(); p.wait(100);
        row(p, 's0').click();
        await p.TM.switchSession('b');
        check('so does another session', !card(p));
        await p.TM.switchSession('a');
        row(p, 's0').click();
        p.TM.closeSolve();
        check('and the phone\'s sheet, when it closes', !card(p));
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
