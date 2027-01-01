/* Tests the penalty of the daily challenge's attempt (daily.js), with the
   real timer over a small stand-in for the page.

   Nothing is sent when the clock stops: the panel asks whether the solve
   was fine, a +2 or a DNF, and what goes to the ranking, what the panel
   shows and what the session keeps are the same. A +2 marked under the
   time or with the keyboard counts as well; the question survives a
   reload; the next solve answers it; an attempt is sent once.

   Run: node scripts/test_daily_penalty.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const IDS = ['timer-view', 'timer-display-text', 'cs-solve-actions', 'cs-act-plus2', 'cs-act-dnf', 'cs-act-delete', 'cs-btn-daily', 'cs-daily'];

/** The timer with the challenge's panel open. */
async function open({ storage = {}, signedIn = true, full = false } = {}) {
    if (signedIn) storage.chq_auth_token = 'token';
    const listeners = {}, sent = [], els = {};
    let clock = 0, timers = [];
    const element = id => {
        const on = {}, classes = new Set(id === 'timer-view' ? ['active'] : []);
        return {
            id, on, style: {}, dataset: {}, innerHTML: '', textContent: '', isConnected: true, children: [],
            classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle: (c, want) => (want ? classes.add(c) : classes.delete(c)) },
            setAttribute() { }, remove() { }, append() { }, appendChild() { }, contains: () => false, closest: () => null,
            querySelector: () => null, querySelectorAll: () => [],
            addEventListener: (type, fn) => { (on[type] = on[type] || []).push(fn); },
            click(target) { (on.click || []).forEach(fn => fn({ target: target || this, stopPropagation() { }, preventDefault() { } })); },
        };
    };
    for (const id of IDS) els[id] = element(id);
    const document = {
        body: element('body'), createElement: element,
        getElementById: id => els[id] || null, querySelector: sel => els[sel.slice(1)] || null, querySelectorAll: () => [],
        addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
        dispatchEvent: e => (listeners[e.type] || []).forEach(fn => fn(e)),
    };
    document.activeElement = document.body;
    const window = {
        document, console: { ...console, warn() { } }, location: { hash: '#daily' }, confirm: () => true, performance: { now: () => clock },
        localStorage: {
            getItem: k => (k in storage ? storage[k] : null),
            setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); storage[k] = String(v); },
        },
        CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
        setTimeout: (fn, ms) => { timers.push({ fn, at: clock + (ms || 0) }); return timers.length; }, clearTimeout() { },
        requestAnimationFrame: () => 1, cancelAnimationFrame() { },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
        fetch: async (url, opts = {}) => {
            if (opts.method === 'POST') sent.push(JSON.parse(opts.body));
            return { ok: true, json: async () => (opts.method === 'POST' ? { saved: true } : { count: 0, entries: [], mine: null }) };
        },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer.js', 'daily.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file });
    const settle = () => new Promise(done => setImmediate(done));
    const wait = (ms) => { clock += ms; const due = timers.filter(t => t.at <= clock); timers = timers.filter(t => t.at > clock); due.forEach(t => t.fn()); };
    const TM = window.TimerModule;
    await TM.init();
    document.dispatchEvent({ type: 'DOMContentLoaded' });
    await settle();
    const press = (key, value) => els['cs-daily'].click({ closest: sel => (sel === `[data-${key}]` || sel === `[data-${key}="${value}"]` ? { dataset: { dailyPen: value } } : null) });
    return {
        storage, sent, TM,
        text: () => els['cs-daily'].innerHTML,
        asks: () => /data-daily-pen/.test(els['cs-daily'].innerHTML),
        act: id => els[id].click(),
        async arm() { press('daily', 'arm'); await settle(); await settle(); },
        async answer(pen) { press('daily-pen', pen); await settle(); },
        async solve(ms) { TM.smartStart(); wait(ms); TM.smartStop(); wait(100); await settle(); },
        key(name) { for (const type of ['keydown', 'keyup']) (listeners[type] || []).forEach(fn => fn({ type, key: name, code: `Digit${name}`, target: document.body, preventDefault() { }, stopPropagation() { } })); },
        attempt: () => Object.values(TM.state.sessions).find(s => s.daily).solves[0],
    };
}
const attempted = async (opts) => { const p = await open(opts); await p.arm(); await p.solve(9000); return p; };
const outcome = p => JSON.stringify(p.sent.map(s => [s.time, s.penalty]));

(async () => {
    /* ---- the question -------------------------------------------------- */
    for (const [pen, shown] of [['', '9.00'], ['+2', '11.00+'], ['DNF', 'DNF']]) {
        const p = await attempted(), name = pen || 'fine';
        check(`${name}: nothing is sent before the answer`, p.sent.length === 0 && p.asks(), outcome(p));
        await p.answer(pen);
        check(`${name}: what is sent has it`, outcome(p) === JSON.stringify([[9000, pen]]), outcome(p));
        check(`${name}: so does the panel, which asks no more`, p.text().includes(`<b>${shown}</b>`) && !p.asks(), p.text());
        check(`${name}: and the session`, p.attempt().penalty === pen, p.attempt().penalty);
        await p.answer('DNF');
        await p.solve(5000);
        check(`${name}: sent once`, p.sent.length === 1, outcome(p));
    }

    /* ---- marked on the timer itself ------------------------------------- */
    for (const [way, mark] of [['the +2 under the time', p => p.act('cs-act-plus2')], ['the 2 key', p => p.key('2')]]) {
        const p = await attempted();
        mark(p);
        check(`${way}: the panel has it at once`, p.text().includes('<b>11.00+</b>') && p.asks(), p.text());
        await p.answer('');
        check(`${way}: it is sent`, outcome(p) === '[[9000,"+2"]]', outcome(p));
        check(`${way}: and stays in the session`, p.attempt().penalty === '+2');
    }
    {
        const p = await attempted();
        p.act('cs-act-plus2'); p.act('cs-act-plus2');
        await p.answer('');
        check('a +2 taken back does not count', outcome(p) === '[[9000,""]]', outcome(p));
    }

    /* ---- not answered ----------------------------------------------------- */
    {
        const p = await attempted();
        p.act('cs-act-plus2');
        await p.solve(5000);
        check('the next solve sends the attempt as it was marked', outcome(p) === '[[9000,"+2"]]', outcome(p));
    }
    {
        const before = await attempted();
        const p = await open({ storage: before.storage });
        check('after a reload it still asks, with no second attempt', p.asks() && !/data-daily="arm"/.test(p.text()), p.text());
        await p.answer('+2');
        check('...and the answer is sent', outcome(p) === '[[9000,"+2"]]', outcome(p));
    }

    /* ---- with no account, and with no room to store ------------------------ */
    {
        const p = await attempted({ signedIn: false });
        await p.answer('+2');
        check('signed out: nothing is sent, the time has its +2', p.sent.length === 0 && p.text().includes('<b>11.00+</b>'), p.text());
        const q = await attempted({ full: true });
        await q.answer('+2');
        check('a full browser storage: it still asks and sends', outcome(q) === '[[9000,"+2"]]', outcome(q));
    }

    /* ---- the words ---------------------------------------------------------- */
    for (const [file, keys, times] of [['i18n.js', ['daily.ask', 'daily.fine'], 2], ['i18n-pt-br.js', ['daily.ask'], 1], ['i18n-es.js', ['daily.ask', 'daily.fine'], 1], ['i18n-pl.js', ['daily.ask', 'daily.fine'], 1]]) {
        const words = fs.readFileSync(path.join(ROOT, file), 'utf8');
        for (const k of keys) check(`${k} in ${file}`, words.split(`'${k}':`).length - 1 === times);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
