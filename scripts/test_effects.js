/* Tests the "visual effects" choice that keeps the site light on modest
   computers (emerald-ui.js § 0, emerald-ui.css § 11b, theme.js), the
   cheaper WebGL cubes, and cubing.js loading on demand on the home page.
   Run: node scripts/test_effects.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }

const SRC = fs.readFileSync(path.join(ROOT, 'emerald-ui.js'), 'utf8');
// Runs emerald-ui.js as a page would, up to deciding the effects.
function boot({ cores = 8, mem = 8, reduced = false, saveData = false, saved = null, slowAt = null } = {}) {
    const attrs = {}, store = new Map();
    if (saved) store.set('sc-effects', saved);
    if (slowAt) store.set('sc-effects-auto', String(slowAt));
    const events = [];
    const root = { getAttribute: k => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); }, hasAttribute: k => k in attrs, classList: { add() {}, remove() {}, contains: () => false } };
    const sandbox = {
        navigator: { hardwareConcurrency: cores, deviceMemory: mem, connection: { saveData } },
        localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
        document: { documentElement: root, readyState: 'loading', addEventListener() {}, dispatchEvent: e => events.push(e) },
        CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
        Date, Number, Math, String,
    };
    sandbox.window = sandbox;
    sandbox.matchMedia = q => ({ matches: reduced && /reduce/.test(q) });
    vm.createContext(sandbox);
    vm.runInContext(SRC, sandbox);
    return { fx: attrs['data-effects'], api: sandbox.ChqEffects, store, events };
}

check('a capable computer gets the full effects', boot().fx === 'full');
check('four threads or fewer: reduced', boot({ cores: 4 }).fx === 'lite');
check('4 GB of memory or less: reduced', boot({ mem: 4 }).fx === 'lite');
check('reduced motion: reduced', boot({ reduced: true }).fx === 'lite');
check('Save-Data: reduced', boot({ saveData: true }).fx === 'lite');
check('measured slow in the last two weeks: reduced', boot({ slowAt: Date.now() - 3 * 864e5 }).fx === 'lite');
check('...measured three weeks ago: full again', boot({ slowAt: Date.now() - 21 * 864e5 }).fx === 'full');
check('choosing Full wins over a modest computer', boot({ cores: 2, saved: 'full' }).fx === 'full');
check('choosing Reduced wins over a capable one', boot({ saved: 'lite' }).fx === 'lite');
check('a nonsense saved value is Automatic', boot({ saved: 'turbo' }).api.choice() === 'auto');
const b = boot();
b.api.set('lite');
check('changing it applies at once, is kept, and is announced', b.fx === 'full' && b.store.get('sc-effects') === 'lite' && b.api.effective() === 'lite' && b.events.some(e => e.type === 'app-effects-changed' && e.detail.effects === 'lite'));

// The WebGL cubes: cheaper, and only where they are seen.
check('the cubes draw 30 frames a second at most', /const STEP = 33;/.test(SRC));
check('...at a pixel ratio of 1.5 at most', /setPixelRatio\(Math\.min\(window\.devicePixelRatio \|\| 1, coarse \? 1 : 1\.5\)\)/.test(SRC));
check('...only while the hero is on screen', /new IntersectionObserver\(\(entries\) => \{\s*heroSeen = /.test(SRC));
check('...never on a software renderer', /swiftshader\|llvmpipe/.test(SRC));
check('...and give way when this computer cannot keep up', /\(ms - firstMs\) \/ 59 > 50/.test(SRC));
check('...and stop when effects are reduced', /app-effects-changed[\s\S]{0,320}setActive\(false\);\s*dead = true;/.test(SRC));

// The reduced look.
const CSS = fs.readFileSync(path.join(ROOT, 'emerald-ui.css'), 'utf8');
const lite = (sel) => new RegExp(`html\\[data-effects="lite"\\] ${sel.replace(/[.#[\]()]/g, '\\$&')}`).test(CSS);
check('reduced: the light behind the page stands still, unblurred, unblended', /html\[data-effects="lite"\] \.vg-bl \{\s*animation: none !important;\s*filter: none;\s*mix-blend-mode: normal;/.test(CSS));
for (const sel of ['.vg-beam', '.vg-noise', '.vg-up', '.vg-up2', '#vg-gl']) check(`reduced: ${sel} goes`, lite(sel));
check('reduced: no frosted glass on the bar', /html\[data-effects="lite"\] \.navbar,\s*html\[data-effects="lite"\] \.cs-fixed-navbar,\s*html\[data-effects="lite"\] \.hx-chip \{\s*-webkit-backdrop-filter: none !important;\s*backdrop-filter: none !important;/.test(CSS));
const shine = /@keyframes vg-shine \{([^@]*?)\}\s*\}/.exec(CSS);
check('the plate\'s shine moves by transform, not by left', shine && /transform: translateX/.test(shine[1]) && !/left:/.test(shine[1]));
check('the particles carry no blur filter', !/\.vg-up2 \{[^}]*filter: blur/.test(CSS));

// The choice in the Theme menu, in every language.
const THEME = fs.readFileSync(path.join(ROOT, 'theme.js'), 'utf8');
check('the Theme menu offers Automatic, Reduced and Full', /const FX = \['auto', 'lite', 'full'\];/.test(THEME) && /data-fx="\$\{f\}"/.test(THEME) && /window\.ChqEffects\.set\(btn\.dataset\.fx\)/.test(THEME));
const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
for (const k of ['theme.effects', 'theme.fx.auto', 'theme.fx.lite', 'theme.fx.full', 'theme.fx.hint', 'theme.fx.autoLite', 'theme.fx.autoFull']) {
    check(`${k} in English and Portuguese`, (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length === 2);
}

// cubing.js: on demand on the home page, straight away on the timer.
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
check('the home page does not load cubing.js with the page', !/<script src="https:\/\/cdn\.cubing\.net\/v0\/js\/cubing\/twisty"/.test(INDEX));
check('...but when the first cube preview comes on screen', /var SRC = 'https:\/\/cdn\.cubing\.net\/v0\/js\/cubing\/twisty';/.test(INDEX) && /new IntersectionObserver/.test(INDEX) && /getElementsByTagName\('twisty-player'\)/.test(INDEX));
check('the timer page still loads it at once (its scramble picture)', /<script src="https:\/\/cdn\.cubing\.net\/v0\/js\/cubing\/twisty" type="module"><\/script>/.test(fs.readFileSync(path.join(ROOT, 'timer.html'), 'utf8')));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
