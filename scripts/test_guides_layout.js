/* Tests that the guides and the algorithm pages wear the same bar and
   footer as the rest of the site.

   They had a small bar of their own: no logo, no menus, no account, no
   language or theme, and no tab bar on phones. They are pages apart from
   index.html, so they carry a copy of its bar. This compares the copies
   with the original, so a button added to one and not the others fails
   here.

   Run: node scripts/test_guides_layout.js */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

const between = (html, from, to) => {
    const a = html.indexOf(from), b = html.indexOf(to, a);
    return a < 0 || b < 0 ? '' : html.slice(a, b);
};
const bar = (html) => between(html, '<div class="nav-links"', 'id="theme-toggle"');
/** Every item of a bar: its id, its words, its translation keys and its icon. */
const items = (html) => [...bar(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g)].map(([, tag, attrs, inside]) => {
    const get = (name) => (new RegExp(`\\b${name}="([^"]*)"`).exec(attrs) || [])[1] || '';
    return {
        tag, id: get('id'), href: get('href'), now: get('aria-current'), on: /\bactive\b/.test(get('class')),
        same: [get('id'), get('title'), get('data-i18n'), get('data-i18n-title'), get('class').replace(/ active\b/, ''), inside.replace(/\s+/g, ' ').trim()].join('|'),
    };
});

const index = read('index.html');
const wanted = items(index);
check(`index.html has its bar (${wanted.length} items)`, wanted.length >= 17);
const routes = new Set([...between(index, 'HASH_TO_VIEW = {', '}').matchAll(/'(#[a-z0-9]+)'/g)].map(m => m[1]));
const brand = (html) => between(html, '<div class="brand-icon">', '</header>').replace(/<\/?(a|div|nav)\b[^>]*>/g, '').replace(/\s+/g, '');
const SCRIPTS = ['i18n.js', 'theme.js', 'nav-session.js', 'nav-menus.js', 'mobile-nav.js'];

const PAGES = [].concat(...['guides', 'algorithms'].map(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.html')).map(f => `${d}/${f}`)));
check('the guides and the algorithm pages are there', PAGES.length >= 16);
for (const page of PAGES) {
    const html = read(page);
    const got = items(html);
    check(`${page}: the same items as index.html, in the same order`, got.map(i => i.same).join('\n') === wanted.map(i => i.same).join('\n'),
        wanted.filter((w, i) => !got[i] || got[i].same !== w.same).map(w => w.id).join(', '));
    check(`${page}: the same logo, and it goes home`, brand(html) === brand(index) && /<a class="nav-brand" id="nav-logo" href="\/"/.test(html));
    for (const i of got.filter(x => !/-toggle$/.test(x.id))) {
        const [to, hash] = i.href.split('#');
        check(`${page}: ${i.id} is a link that goes somewhere`, i.tag === 'a' && (hash ? to === '/' && routes.has('#' + hash) : ['/', '/guides/', '/timer.html'].includes(to)), i.href);
    }
    const here = page.startsWith('guides/') ? 'nav-guides-btn' : 'nav-algorithms-btn';
    check(`${page}: only its own item is lit`, got.filter(i => i.on).map(i => i.id).join() === here && got.filter(i => i.now).map(i => i.id).join() === here);

    const at = SCRIPTS.map(s => html.indexOf(`<script src="/${s}?v=`));
    check(`${page}: loads what the bar needs, in order`, at.every((n, i) => n > html.indexOf('id="theme-toggle"') && (!i || n > at[i - 1])), at.join());
    check(`${page}: and its styles`, html.includes('<link rel="stylesheet" href="/launch-ui.css?v='));
    for (const lang of ['es', 'pt-BR', 'pl']) check(`${page}: names the ${lang} words`, html.includes(`<link rel="x-chq-dict" hreflang="${lang}" href="/i18n-`));
    check(`${page}: the text says it is in English, whatever the bar speaks`, /<main id="main" lang="en"/.test(html));
    check(`${page}: the keyboard can skip the bar`, /<body[^>]*>\s*<a href="#main" class="skip-link"/.test(html));
    check(`${page}: the old bar is gone`, !html.includes('page-topbar'));

    const foot = between(html, '<footer', '</footer>');
    const links = [...foot.matchAll(/<(?:a|button)\b[^>]*>[^<]*<\/(?:a|button)>/g)].map(m => m[0]).filter(l => !/target="_blank"/.test(l));
    check(`${page}: the footer is translated too`, links.length >= 10 && links.every(l => / data-i18n="/.test(l)));
}

// A page in a folder: "index.html#home" would look for it in the folder.
check('the account button leads to the site from any folder', !/href = 'index\.html/.test(read('nav-session.js')));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
