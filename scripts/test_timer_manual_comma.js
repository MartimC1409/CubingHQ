/* Tests typing a time in the timer's manual entry with a decimal comma, as
   Portuguese, Spanish and Polish write it, with the real timer over a small
   stand-in for the page.

   Run: node scripts/test_timer_manual_comma.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — got ${JSON.stringify(extra)}` : '')); }
}

/** The timer, and a way to type a time into it: the ms it kept, or null. */
async function open() {
    const handlers = {};
    // Only the manual entry exists: every other part of the page is optional.
    const input = { value: '', placeholder: '', addEventListener: (type, fn) => { handlers[type] = fn; }, dataset: {}, classList: { add() { }, remove() { } } };
    const find = id => (id === 'cs-manual-input' ? input : null);
    const window = {
        console, performance: { now: () => 0 },
        document: {
            querySelector: sel => find(sel.slice(1)), querySelectorAll: () => [], getElementById: find,
            addEventListener() { }, dispatchEvent() { }, body: { classList: { add() { }, remove() { }, toggle() { } }, dataset: {} },
        },
        localStorage: { getItem: () => null, setItem() { } },
        CustomEvent: class { constructor(type, init) { Object.assign(this, { type }, init); } },
        setTimeout: fn => { Promise.resolve().then(fn); return 1; }, clearTimeout() { },
        requestAnimationFrame: () => 1, cancelAnimationFrame() { }, addEventListener() { },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file });
    await window.TimerModule.init();
    return async text => {
        const { sessions, activeSession } = window.TimerModule.state;
        const { solves } = sessions[activeSession];
        const before = solves.length;
        input.value = text;
        handlers.keydown({ key: 'Enter', preventDefault() { } });
        await new Promise(done => setImmediate(done));
        return solves.length > before ? solves[solves.length - 1].time : null;
    };
}

(async () => {
    const type = await open();
    const times = {
        // with a comma
        '1:02,34': 62340, '9,8': 9800, '12,34': 12340, '0,75': 750, ' 9,80 ': 9800, '1:02,3': 62300,
        // as before
        '1:02.34': 62340, '9.8': 9800, '12.34': 12340, '1234': 12340, '455': 4550, '45': 45000, '1:05': 65000,
        // not times
        ',': null, 'abc': null, '0,00': null,
    };
    for (const [text, want] of Object.entries(times)) {
        const got = await type(text);
        check(`"${text}" ${want === null ? 'is not a time' : `is ${want} ms`}`, got === want, got);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
