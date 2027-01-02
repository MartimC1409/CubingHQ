/* What a phone needs on every page: fields iOS does not zoom into, controls a
   finger can hit, pages that start below the fixed bar, and a timer that fits
   a phone on its side.
   Run: node scripts/test_mobile_fit.js */
'use strict';
const fs = require('fs');
const path = require('path');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }

const css = read('emerald-ui.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** Everything inside the @media blocks with exactly this condition. */
function media(condition) {
    let out = '', from = 0;
    const open = `@media ${condition} {`;
    for (let i; (i = css.indexOf(open, from)) !== -1;) {
        let depth = 1, end = i + open.length;
        while (depth && end < css.length) { if (css[end] === '{') depth++; else if (css[end] === '}') depth--; end++; }
        out += css.slice(i + open.length, end - 1);
        from = end;
    }
    return out;
}

/* ---- fingers ---- */
const touch = media('(pointer: coarse)');
check('fields are 16px on a touch screen, whatever an id or a style says', /select, textarea \{ font-size: 16px !important; \}/.test(touch));
const tall = (touch.match(/[^{}]*\{ min-height: 44px; \}/g) || []).join(' ');
for (const name of ['.records-filter-chip', '.battle-filter-chip', '.alg-group-chip', '.alg-status', '.g3d-chip', '.tr-chip', '.vcube-mode', '.cs-mtop-chip', '.site-footer-linkbtn']) {
    check(`${name} is 44px tall`, tall.split(/[,{\s]+/).includes(name));
}
check('the links of the footer and of the information pages too', /\.site-footer-nav a, \.page-topbar-links a[^{]*\{[^}]*min-height: 44px/.test(touch));

/* ---- the fixed bar ---- */
// style.css gives every view 12px at the top below 768px, and the bar is taller.
const phone = media('(max-width: 768px)') + read('trainers.css') + (/^#battle-view \{.*$/m.exec(read('style.css')) || [''])[0];
const OWN = ['vcube', 'timer', 'gen3d']; // placed by their own rules, or low enough already
const views = [...read('index.html').matchAll(/<(?:section|div) id="([a-z0-9]+)-view" class="view/g)].map(m => m[1]);
check('the views are found', views.length > 15, views.length);
for (const view of views.filter(name => !OWN.includes(name))) {
    check(`#${view}-view starts below the bar`, new RegExp(`#${view}-view\\b[^{}]*\\{ padding-top: (calc\\()?(58|80)px`).test(phone));
}

/* ---- on its side ---- */
const [, sideways] = /const SIDEWAYS = '([^']+)'/.exec(read('timer-mobile.js')) || [];
check('the timer knows when a phone is on its side', !!sideways);
check('and the style sheet means the same by it', /\.cs-mcards \{ display: contents; \}/.test(media(sideways)), sideways);
const least = /matches \? (\d+) : 320/.exec(read('timer-mobile.js'));
check('there it asks for less height than a phone has', least && Number(least[1]) <= 220, least && least[1]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
