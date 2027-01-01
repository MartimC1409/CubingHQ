/* Tests that a time just under the minute is never written as 60.00 or
   1:60.00 (timer-core.js, record-format.js), and that every other time is
   written as it was.

   Run: node scripts/test_time_rounding.js */

'use strict';

const path = require('path');
const ROOT = path.join(__dirname, '..');
const Core = require(path.join(ROOT, 'timer-core.js'));
const Format = require(path.join(ROOT, 'record-format.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const WRITTEN = {
    0: '0.00', 5430: '5.43', 59990: '59.99', 59994: '59.99', 59996: '1:00.00', 60000: '1:00.00', 62340: '1:02.34',
    119994: '1:59.99', 119997: '2:00.00', 3599994: '59:59.99', 3599999: '60:00.00', 3600000: '60:00.00',
};
for (const [ms, text] of Object.entries(WRITTEN)) {
    check(`the timer writes ${ms} ms as ${text}`, Core.fmt(Number(ms)) === text, Core.fmt(Number(ms)));
    check(`records and the Simulator write ${ms} ms as ${text}`, Format.formatTime(ms / 1000) === text, Format.formatTime(ms / 1000));
}
check('a DNF is still a DNF', [Infinity, NaN, null, undefined].every(x => Core.fmt(x) === 'DNF') && Format.formatTime(Infinity) === 'DNF');

const SIXTY = /(^|:)60\.\d\d$/;      // 60:00.00 is an hour
const bad = [];
for (let ms = 0; ms < 7300000; ms += 1) if (SIXTY.test(Core.fmt(ms)) || SIXTY.test(Format.formatTime(ms / 1000))) bad.push(ms);
check('no time up to two hours has sixty seconds', bad.length === 0, bad.slice(0, 5));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
