/* Tests the three inspection choices (off, WCA, strict) in the whole of
   timer.js, driven by the space bar on a hand-cranked clock: what the
   display shows, what is recorded, and that somebody who had inspection
   on before there was a choice keeps the strict rule.

   Run: node scripts/test_timer_inspection.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'timer-core.js'));
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

let pass = 0, fail = 0;
function eq(label, got, want) {
    if (Object.is(got, want)) pass++;
    else { fail++; console.error(`FAIL ${label} — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}

/* ---- the rule can be a getter, read as each inspection begins ---- */
{
    let clock = 0, rule = 'strict';
    const t = C.createSolveTimer({ holdMs: 0, inspection: true, inspectionRule: () => rule, now: () => clock });
    t.startInspection(0);
    rule = 'wca';
    clock = 15000; t.tick();
    eq('a rule changed during inspection waits for the next solve', t.phase, 'inspection_dnf');
    t.reset();
    clock = 20000; t.press();
    clock = 36000; t.tick();
    eq('the next solve reads the new rule', t.phase, 'inspecting');
    eq('...and 16s is a pending +2', t.pendingPenalty(), '+2');
    rule = 'strict';
    t.press(); t.release();
    eq('...kept by the start', t.startPenalty, '+2');
}

/* ---- the solo timer ---------------------------------------------- */
/** The timer page, down to its view and its display, with what was saved from last time. */
async function open(inspection) {
    const timers = new Map(), listeners = {};
    const storage = inspection ? { cstimer_data_v2: JSON.stringify({
        sessions: { a: { id: 'a', name: 'A', event: '333', solves: [] } }, sessionOrder: ['a'], activeSession: 'a', settings: { inspection },
    }) } : {};
    let clock = 0, next = 1, frame = null;
    const element = () => ({
        textContent: '', style: {}, dataset: {}, isConnected: true,
        classList: { add() { }, remove() { }, toggle() { }, contains: c => c === 'active' },
        addEventListener() { }, setAttribute() { },
    });
    const parts = { '#timer-view': element(), '#timer-display-text': element() };
    const body = element();
    const window = {
        console, performance: { now: () => clock },
        document: {
            body, activeElement: body,
            querySelector: sel => parts[sel] || null, querySelectorAll: () => [], getElementById: id => parts[`#${id}`] || null,
            createElement: element, dispatchEvent() { },
            addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
        },
        localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
        CustomEvent: class { },
        setTimeout: (fn, ms) => { timers.set(next, { fn, at: clock + (ms || 0) }); return next++; },
        clearTimeout: id => timers.delete(id),
        requestAnimationFrame: (fn) => { frame = fn; return 1; }, cancelAnimationFrame: () => { frame = null; },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer.js']) vm.runInContext(read(file), window, { filename: file });
    const TM = window.TimerModule;
    await TM.init();
    const key = type => (listeners[type] || []).forEach(fn => fn({ type, key: ' ', code: 'Space', target: body, preventDefault() { }, stopPropagation() { } }));
    return {
        get phase() { return TM.state.phase; },
        solves: () => TM.state.sessions[TM.state.activeSession].solves,
        press: () => key('keydown'), release: () => key('keyup'),
        /** What the display shows once everything due by `ms` has run. */
        at(ms) {
            clock = ms;
            for (const [id, t] of [...timers]) if (t.at <= ms) { timers.delete(id); t.fn(); }
            const fn = frame; frame = null;
            if (fn) fn();
            return parts['#timer-display-text'].textContent;
        },
    };
}

(async () => {
    let page = await open('wca');
    page.press(); page.release();
    eq('WCA: counts down', page.at(14000), '1.00');
    eq('WCA: +2 on screen after 15s', page.at(15001), '+2');
    page.at(15600); page.press();
    eq('WCA: still +2 while holding', page.at(15700), '+2');
    eq('WCA: ...and once ready', page.at(16000), '+2');
    page.release();
    eq('WCA: starts at 16s', page.phase, 'running');
    eq('WCA: the clock takes the place of the +2', page.at(17500), '1.50');
    page.at(26000); page.press();
    eq('WCA: recorded once', page.solves().length, 1);
    eq('...with its own time', page.solves()[0] && page.solves()[0].time, 10000);
    eq('...and +2', page.solves()[0] && page.solves()[0].penalty, '+2');

    page = await open('wca');
    page.press(); page.release();
    page.at(5000); page.press(); page.at(5400); page.release();
    page.at(9000); page.press();
    eq('WCA: started in time, no penalty', page.solves()[0] && page.solves()[0].penalty, '');

    page = await open('wca');
    page.press(); page.release();
    eq('WCA: +2 until 17s', page.at(16999), '+2');
    eq('WCA: DNF at 17s', page.at(17000), 'DNF');
    eq('...and out of inspection', page.phase, 'inspection_dnf');

    page = await open('on');
    page.press(); page.release();
    eq('a saved "on" still counts down', page.at(14000), '1.00');
    eq('...and is still strict: DNF at 15s', page.at(15000), 'DNF');

    page = await open();
    page.press();
    eq('off, as it comes: straight to the hold', page.phase, 'holding');

    /* ---- what the pages say --------------------------------------- */
    for (const file of ['index.html', 'timer.html']) {
        const select = (read(file).match(/<select id="cs-setting-inspection"[\s\S]*?<\/select>/) || [''])[0];
        eq(`${file} offers the three choices`, (select.match(/value="[^"]*"/g) || []).join(' '), 'value="off" value="wca" value="on"');
    }
    for (const file of ['timer.js', 'i18n.js', 'i18n-es.js', 'i18n-pl.js', 'i18n-pt-br.js']) {
        const labels = read(file).match(/'timer\.phase\.dnf'.*/g) || [];
        eq(`${file}: DNF is never written with +2`, labels.filter(l => l.includes('+2')).join(' | '), '');
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
