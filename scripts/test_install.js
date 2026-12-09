/* Tests "Install the app" (install.js): what is offered when, and the
   page. Run: node scripts/test_install.js */
'use strict';
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const I = require(path.join(ROOT, 'install.js'));
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }
const base = { standalone: false, canPrompt: true, ios: false, visits: 2, dismissedAt: 0, now: 1e12 };
const d = o => I.decide(Object.assign({}, base, o));
check('the browser can install, second visit: the band', d({}).offer === 'prompt' && d({}).band === true);
check('first visit: the footer entry only', d({ visits: 1 }).offer === 'prompt' && d({ visits: 1 }).band === false);
check('already installed: nothing', d({ standalone: true }).offer === null && !d({ standalone: true }).band);
check('an iPhone: explained', d({ canPrompt: false, ios: true }).offer === 'ios' && d({ canPrompt: false, ios: true }).band);
check('neither: nothing', d({ canPrompt: false }).offer === null && !d({ canPrompt: false }).band);
check('dismissed: quiet for a month', !d({ dismissedAt: base.now - 10 * 864e5 }).band);
check('...then back', d({ dismissedAt: base.now - I.MONTH - 1 }).band);
check('...the footer entry stays', d({ dismissedAt: base.now - 10 * 864e5 }).offer === 'prompt');
for (const page of ['index.html', 'timer.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    check(`${page}: the band and the footer entry`, html.includes('id="install-band"') && html.includes('id="install-link"'));
    check(`${page}: install.js loaded`, html.includes('src="install.js?v='));
}
const SRC = fs.readFileSync(path.join(ROOT, 'install.js'), 'utf8');
check('waits for the browser\'s own prompt', /beforeinstallprompt/.test(SRC) && /e\.prompt\(\)/.test(SRC));
const MAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
check('the app has shortcuts to the daily challenge and the virtual cube', MAN.shortcuts.some(s => s.url === '/timer.html#daily') && MAN.shortcuts.some(s => s.url === '/index.html#vcube'));
const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
for (const k of ['install.link', 'install.text', 'install.ios', 'install.go', 'install.dismiss']) {
    const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
    check(`${k} in English and Portuguese`, n === 2, n);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
