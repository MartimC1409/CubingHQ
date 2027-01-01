/* Tests the times typed by hand in the timer (timer.js): the decimals may
   come after a point or after a comma, as Portuguese, Spanish and Polish
   write them, and what is not a time is refused.

   Run: node scripts/test_timer_manual_entry.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/* ---- the field, its button, and nothing else of the page ----------------- */
const element = () => ({ value: '', placeholder: '', on: {}, style: {}, dataset: {}, addEventListener(type, fn) { this.on[type] = fn; } });
const input = element(), submit = element();
const find = sel => ({ '#cs-manual-input': input, '#cs-manual-submit': submit }[sel] || null);
const window = {
    console, navigator: {}, performance, setTimeout: () => 0, clearTimeout() { }, requestAnimationFrame: () => 0, cancelAnimationFrame() { },
    localStorage: { getItem: () => null, setItem() { } },
    CustomEvent: class { constructor(type) { this.type = type; } },
    ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
    document: { body: element(), querySelector: find, querySelectorAll: () => [], getElementById: id => find(`#${id}`), addEventListener() { }, dispatchEvent() { } },
};
window.window = window;
vm.createContext(window);
for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file });

(async () => {
    const TM = window.TimerModule;
    await TM.init();
    const solves = () => TM.state.sessions[TM.state.activeSession].solves;
    const enter = () => input.on.keydown({ key: 'Enter', preventDefault() { } });
    /** @returns the time that was saved, or null when it was refused */
    const typed = (text, send) => {
        const before = solves().length;
        input.value = text;
        send();
        return solves().length > before ? solves()[solves().length - 1].time : null;
    };

    for (const [text, ms] of [
        ['1:02,34', 62340], ['9,8', 9800], ['12,34', 12340], ['0,99', 990], ['1:05,3', 65300], [' 9,87 ', 9870],
        ['1:02.34', 62340], ['9.8', 9800], ['12.34', 12340], ['1:05', 65000],
        ['1234', 12340], ['455', 4550], ['45', 45000],
    ]) {
        const byEnter = typed(text, enter), byButton = typed(text, submit.on.click);
        check(`"${text}" with Enter`, byEnter === ms, byEnter);
        check(`"${text}" with the button`, byButton === ms, byButton);
        check('...and the field is empty for the next one', input.value === '');
    }
    for (const text of ['', ',', 'abc', '0,00']) {
        const ms = typed(text, enter);
        check(`"${text}" is not a time, and nothing is saved`, ms === null, ms);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
