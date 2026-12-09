/* The timer page's layout must grow with the timer column: with a fixed
   viewport height, a short window (a laptop at 125-150% scaling) let the
   timer spill out and the footer drew over the timer and its buttons.
   Run: node scripts/test_timer_layout.js */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }

const css = fs.readFileSync(path.join(ROOT, 'emerald-ui.css'), 'utf8');
const m = /@media \(min-width: 1101px\) \{\s*html \.cs-navbar-spacer ~ #app-main \.cstimer-layout \{([^}]*)\}([^@]*)\}/.exec(css);
check('the desktop timer layout rule is there', !!m);
const rule = m ? m[1] : '';
check('at least the viewport tall, not exactly it', /min-height:\s*calc\(100vh - var\(--vg-nav-h\)\)/.test(rule) && /height:\s*auto/.test(rule) && !/(^|[^-])height:\s*calc/.test(rule), rule.trim());
check('the side columns do not stretch the row', m && /\.cstimer-left,\s*html \.cs-navbar-spacer ~ #app-main \.cstimer-right \{\s*contain:\s*size;/.test(m[2]));
const timer = fs.readFileSync(path.join(ROOT, 'timer.css'), 'utf8');
check('the digits are sized by the window height too', /\.cs-timer-display \{[^}]*font-size:\s*clamp\(4rem, min\(14vw, 21vh\), 12rem\)/.test(timer));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
