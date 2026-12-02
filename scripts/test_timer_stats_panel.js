/* Tests the timer's stats panel stays compact.

   A new session's stats were spread down the whole column: every blank
   value ("—") carried .cs-empty, which is also the class of the "No solves
   yet" message and brings 24px of padding with it, so each blank row was
   80px tall instead of 32. The panel now marks blanks .is-empty, and shows
   the averages as one current | best table instead of six stacked rows.

   Run: node scripts/test_timer_stats_panel.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

const timer = read('timer.js');
const start = timer.indexOf('function renderStatsPanel()');
// The code only: the comments explain the old class by name.
const panel = timer.slice(start, timer.indexOf('function renderSettings()', start))
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
check('found the stats panel renderer', start !== -1 && panel.length > 200);

check('a blank stat is not marked as the empty-state message', !/cs-empty/.test(panel));
check('...it has a class of its own', /is-empty/.test(panel));
check('the averages are one table', /<table class="cs-avg-table">/.test(panel));
check('...with a current and a best column',
    /\$\{L\.currPfx\}/.test(panel) && /\$\{L\.bestPfx\}/.test(panel));
check('...and a row each for Ao5 (or Mo3), Ao12 and Ao100',
    /avgRow\(avgLabel, curAo5, bestAo5\)/.test(panel) &&
    /avgRow\('Ao12', curAo12, bestAo12\)/.test(panel) &&
    /avgRow\('Ao100', curAo100, bestAo100\)/.test(panel));
check('the table names itself for screen readers', /cs-sr/.test(panel));

const css = read('timer.css');
const blank = (css.match(/\.cs-statline \.cs-val\.is-empty \{([^}]*)\}/) || ['', ''])[1];
check('a blank stat is styled', blank.length > 0);
check('...without the empty-state padding', !/padding/.test(blank), blank);
check('the averages table spans both columns of the phone sheet',
    /\.cs-sheet-body \.cs-avg-table \{ grid-column: 1 \/ -1; \}/.test(css));

const i18n = read('i18n.js');
check('the table caption is translated in both languages',
    (i18n.match(/'stats\.averages':/g) || []).length === 2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
