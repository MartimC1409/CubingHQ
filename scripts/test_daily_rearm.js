/* Tests that the daily challenge is never stuck on "ready" (daily.js): when
   another scramble takes the place of the day's before the solve, the button
   that loads it comes back, and the solve of the other scramble does not
   count; the attempt that does count still does.

   Run: node scripts/test_daily_rearm.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const on = {}, stored = {};
const element = () => ({
    hidden: true, innerHTML: '', on: {}, setAttribute() { }, contains: () => false, querySelector: () => null,
    // The panel listens to clicks twice: for the attempt and for the calendar.
    addEventListener(type, fn) { const first = this.on[type]; this.on[type] = first ? (e) => { first(e); fn(e); } : fn; },
});
const nodes = { 'cs-daily': element(), 'cs-btn-daily': element() };
const window = {
    document: {
        getElementById: id => nodes[id],
        addEventListener: (type, fn) => { (on[type] = on[type] || []).push(fn); },
    },
    location: { hash: '' },
    localStorage: { getItem: k => (k in stored ? stored[k] : null), setItem: (k, v) => { stored[k] = v; } },
    fetch: async () => { throw new Error('offline'); },
    TimerModule: { startDaily: async (scramble) => { window.loaded = scramble; }, setDailyPenalty() { } },
};
window.self = window;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'daily.js'), 'utf8'), window);
const emit = (type, detail) => (on[type] || []).forEach(fn => fn({ detail }));
const change = scramble => emit('cs-scramble-changed', { scramble, event: '333' });
const settle = () => new Promise(done => setImmediate(done));
const panel = () => nodes['cs-daily'].innerHTML;
const button = () => panel().includes('data-daily="arm"');
const press = async (attr, dataset) => { nodes['cs-daily'].on.click({ target: { closest: sel => (sel === `[${attr}]` ? { dataset } : null) } }); await settle(); };
const arm = () => press('data-daily="arm"');

(async () => {
    emit('DOMContentLoaded');
    nodes['cs-btn-daily'].on.click();
    await settle();
    check('the panel opens with the button', button());

    await arm();
    const ours = window.loaded;
    check('pressed: ready, and no button', !button() && /Your next solve is your attempt/.test(panel()));

    change(ours);
    check('the day\'s own scramble announced again changes nothing', !button());

    change("R U R'");
    check('another scramble: the button is back', button());
    check('...and it no longer says the next solve is the attempt', !/Your next solve is your attempt/.test(panel()));

    emit('cs-solve-recorded', { solve: { time: 9000, scramble: "R U R'" } });
    await settle();
    check('the solve of the other scramble is not the attempt', !stored.chq_daily_done && button());

    await arm();
    emit('cs-solve-recorded', { solve: { time: 8000, scramble: ours } });
    change('F B');
    await settle();
    check('loaded again, the solve counts', JSON.parse(stored.chq_daily_done || '{}').time === 8000, stored.chq_daily_done);
    check('...and the question about it stays, with no button', !button() && /Was the solve fine\?/.test(panel()), panel());
    await press('data-daily-pen', { dailyPen: '' });
    change("L D");
    check('answered, what it says stays too', !button() && /Sign in to be in the day/.test(panel()), panel());

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
