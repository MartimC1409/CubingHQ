/* Tests the admin page as it is served: nothing inline, no HTML made from
   strings, closed headers, and invisible to search engines, the service
   worker's cache and the rest of the site.

   Run: node scripts/test_admin_page.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { htmlFiles } = require('./version_assets.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

const html = read('admin/index.html');
const scripts = fs.readdirSync(path.join(ROOT, 'admin')).filter(f => f.endsWith('.js'));
const js = scripts.map(f => read(`admin/${f}`)).join('\n');
const css = read('admin/admin.css');
const tags = html.match(/<[a-z][^>]*>/gi);

/* ---- the policy, and a page that fits in it ----------------------- */

const vercel = JSON.parse(read('vercel.json'));
const rule = vercel.headers.find(h => h.source === '/admin/(.*)');
const header = (name) => ((rule || { headers: [] }).headers.find(h => h.key === name) || {}).value;
check('the policy is the closed one', header('Content-Security-Policy') === "default-src 'none'; script-src 'self'; style-src 'self'; "
    + "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", header('Content-Security-Policy'));
check('not indexed', header('X-Robots-Tag') === 'noindex, nofollow' && /<meta name="robots" content="noindex, nofollow">/.test(html));
check('not kept, not sniffed, not told to others', header('Cache-Control') === 'no-store' && header('X-Content-Type-Options') === 'nosniff' && header('Referrer-Policy') === 'no-referrer');
// The headers are for /admin/; without the slash the page would come bare.
check('/admin goes to /admin/', vercel.redirects.some(r => r.source === '/admin' && r.destination === '/admin/'));

check('no script in the page', [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].every(m => /\bsrc="/.test(m[1]) && !m[2].trim()));
check('no style in the page', !/<style\b/i.test(html) && !tags.some(t => /\sstyle\s*=/i.test(t)));
check('no handler in the page', !tags.some(t => /\son[a-z]+\s*=/i.test(t)));
const loaded = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map(m => m[1]);
check('nothing from another site, no ads, no analytics', new Set(loaded).size === scripts.length + 2 && loaded.every(u => /^\/(admin|icons)\//.test(u)), loaded.join(', '));
check('every script of the panel is loaded', scripts.every(f => loaded.some(u => u.startsWith(`/admin/${f}?v=`))), scripts.join(', '));
check('nor from the sheet', !/@import|url\(/.test(css));

/* ---- text goes in as text ------------------------------------------ */

for (const [name, re] of [
    ['innerHTML or outerHTML', /\b(inner|outer)HTML\b/], ['insertAdjacentHTML', /insertAdjacentHTML/],
    ['document.write', /document\s*\.\s*write/], ['setHTML', /setHTML/], ['DOMParser', /DOMParser|createContextualFragment/],
    ['eval', /\beval\s*\(|new Function\b/], ['srcdoc', /srcdoc/],
]) check(`the script does not use ${name}`, !re.test(js));
// Three kinds: the site, a screen of the panel or a file of ours, and
// outside(), which is the only one to take an address from data and lets
// through nothing but https.
const hrefs = [...js.matchAll(/\bhref: (.+?)(?=, |\s+\})/g)].map(m => m[1]);
check('links are written here, not taken from data', hrefs.length > 5 && hrefs.every(h => ["'/'", '`#${to}`', 'fileUrl(id', 'url.href'].includes(h)), hrefs.join(' | '));
check('and those that are can only be https', hrefs.filter(h => h === 'url.href').length === 1 && /if \(!url \|\| url\.protocol !== 'https:'\) return el\('span'/.test(js));
const pictures = [...js.matchAll(/\bsrc: ([^,]+)/g)].map(m => m[1]);
check('pictures come from our own server', pictures.length > 3 && pictures.every(p => /^(file|screen)Url\(/.test(p)) && !/\.src\s*=/.test(js), pictures.join(' | '));
for (const name of ['fileUrl', 'screenUrl']) check(`and ${name} is an address of the panel`, new RegExp(`const ${name} = \\([a-z, ]+\\) => \`/api/admin/run-[a-z]+\\?\\$\\{new URLSearchParams\\(`).test(js));
// The policy would refuse it, and the browser would only say so in its console.
check('no style is written into an element', !/\bstyle: |setAttribute\('style'|cssText/.test(js));

/* ---- every screen ---------------------------------------------------- */

const linksIn = (id) => [...new RegExp(`<nav id="${id}"[\\s\\S]*?</nav>`).exec(html)[0].matchAll(/<a href="#([a-z-]+)"/g)].map(m => m[1]);
const menu = linksIn('nav'), tabs = linksIn('tabs');
const screens = [...js.matchAll(/\bscreens(?:\.([a-z]+)|\['([a-z-]+)'\]) = /g)].map(m => m[1] || m[2]);
check('the menu has eight entries, each with a screen', menu.length === 8 && menu.every(name => screens.includes(name)), `${menu} / ${screens}`);
check('the bar of a phone has four of them, and the way to the rest', tabs.length === 4 && tabs.every(name => menu.includes(name)) && /id="more"[^>]*aria-controls="side"/.test(html), tabs.join());
// link('x') that nobody draws would be the first screen without a word.
const targets = [...js.matchAll(/\blink\((?:'([a-z-]+)|`([a-z-]+))/g)].map(m => m[1] || m[2]);
check('every link leads to a screen', targets.length > 30 && targets.every(name => screens.includes(name)), targets.filter(name => !screens.includes(name)).join());
// page() is what shows loading and failures, so a screen has to be made with it.
check('no screen draws itself without it', (js.match(/\bshow\('inside'/g) || []).length === 1);
for (const empty of ['Ainda não houve nenhuma execução', 'Ainda não há bugs', 'Ainda não há ideias', 'Nenhum bug com estes filtros', 'Ainda não há atividade registada', 'Ninguém está a trabalhar', 'Nada à tua espera', 'Ainda não há propostas', 'Nenhum pull request aberto', 'Nenhum erro registado', 'Nenhuma mensagem por tratar', 'Ainda não aconteceu nada']) check(`it says when empty: ${empty}`, js.includes(empty));

/* ---- out of the way of the site --------------------------------------- */

const excluded = Function(`return ${/const EXCLUDED = (\[.*\]);/.exec(read('sw.js'))[1]}`)();
for (const p of ['/admin', '/admin/', '/admin/index.html', '/admin/admin.js', '/api/admin/me']) check(`the service worker leaves ${p} alone`, excluded.some(re => re.test(p)));
for (const p of ['/', '/index.html', '/guides/', '/app.js']) check(`and still serves ${p}`, !excluded.some(re => re.test(p)));
check('robots.txt keeps crawlers out', /^Disallow: \/admin\/$/m.test(read('robots.txt')));
check('not in the sitemap', !/\/admin/.test(read('sitemap.xml')));
const site = htmlFiles().filter(f => !/^admin/.test(f)).concat(fs.readdirSync(ROOT).filter(f => f.endsWith('.js') && f !== 'sw.js'));
const linking = site.filter(f => /["'`(]\/?admin\//.test(read(f)));
check('nothing public links to it', linking.length === 0, linking.join(', '));
check('its versions are kept with the rest', htmlFiles().includes(path.join('admin', 'index.html')));
check('and it is published', !read('.vercelignore').split('\n').some(l => /^\/?(api\/)?admin\/?$/.test(l.trim())));

/* ---- for everybody ------------------------------------------------------- */

check('in Portuguese', /<html lang="pt-PT">/.test(html));
check('it zooms', /name="viewport" content="width=device-width, initial-scale=1"/.test(html));
check('fields, buttons and lists are big enough to touch', /\.btn, select, input \{\s*min-height: 44px;/.test(css));
check('focus shows', /:focus-visible \{ outline: 3px/.test(css));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
