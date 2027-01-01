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
    + "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", header('Content-Security-Policy'));
check('not indexed', header('X-Robots-Tag') === 'noindex, nofollow' && /<meta name="robots" content="noindex, nofollow">/.test(html));
check('not kept, not sniffed, not told to others', header('Cache-Control') === 'no-store' && header('X-Content-Type-Options') === 'nosniff' && header('Referrer-Policy') === 'no-referrer');
// The headers are for /admin/; without the slash the page would come bare.
check('/admin goes to /admin/', vercel.redirects.some(r => r.source === '/admin' && r.destination === '/admin/'));

check('no script in the page', [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].every(m => /\bsrc="/.test(m[1]) && !m[2].trim()));
check('no style in the page', !/<style\b/i.test(html) && !tags.some(t => /\sstyle\s*=/i.test(t)));
check('no handler in the page', !tags.some(t => /\son[a-z]+\s*=/i.test(t)));
const loaded = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map(m => m[1]);
// Its scripts, its sheet, its manifest and two pictures.
check('nothing from another site, no ads, no analytics', new Set(loaded).size === scripts.length + 4 && loaded.every(u => u.startsWith('/admin/')), loaded.join(', '));
check('and all of it exists', loaded.every(u => fs.existsSync(path.join(ROOT, u.split('?')[0]))));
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
// How a number is written is also called a style, and is not one of these.
check('no style is written into an element', !/\bstyle: (?!'(?:currency|percent)')|setAttribute\('style'|cssText/.test(js));

/* ---- every screen ---------------------------------------------------- */

const linksIn = (id) => [...new RegExp(`<nav id="${id}"[\\s\\S]*?</nav>`).exec(html)[0].matchAll(/<a href="#([a-z-]+)"/g)].map(m => m[1]);
const menu = linksIn('nav'), tabs = linksIn('tabs');
const screens = [...js.matchAll(/\bscreens(?:\.([a-z]+)|\['([a-z-]+)'\]) = /g)].map(m => m[1] || m[2]);
check('the menu has ten entries, each with a screen', menu.length === 10 && menu.every(name => screens.includes(name)), `${menu} / ${screens}`);
check('the bar of a phone has four of them, and the way to the rest', tabs.length === 4 && tabs.every(name => menu.includes(name)) && /id="more"[^>]*aria-controls="side"/.test(html), tabs.join());
// link('x') that nobody draws would be the first screen without a word.
const targets = [...js.matchAll(/\blink\((?:'([a-z-]+)|`([a-z-]+))/g)].map(m => m[1] || m[2]);
check('every link leads to a screen', targets.length > 30 && targets.every(name => screens.includes(name)), targets.filter(name => !screens.includes(name)).join());
// page() is what shows loading and failures, so a screen has to be made with it.
check('no screen draws itself without it', (js.match(/\bshow\('inside'/g) || []).length === 1);
for (const empty of ['Ainda não houve nenhuma execução', 'Ainda não há bugs', 'Ainda não há ideias', 'Nenhum bug com estes filtros', 'Ainda não há atividade registada', 'Ninguém está a trabalhar', 'Nada à tua espera', 'Ainda não há propostas', 'Nenhum pull request aberto', 'Nenhum erro registado', 'Nenhuma mensagem por tratar', 'Ainda não aconteceu nada', 'Ainda não está ligado à Google', 'Sem dados neste período', 'Ainda não há contas', 'Nenhuma conta com estes filtros']) check(`it says when empty: ${empty}`, js.includes(empty));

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

/* ---- on a phone's home screen --------------------------------------------- */

const own = JSON.parse(read('admin/panel.webmanifest')), theirs = JSON.parse(read('manifest.webmanifest'));
check('it is an app of its own, not the site again', own.id === '/admin/' && own.start_url === '/admin/' && own.id !== theirs.id && own.short_name !== theirs.short_name && own.display === 'standalone' && own.lang === 'pt-PT');
// Signing in is on the site: outside the scope a phone would open it apart from the app.
check('and signing in stays inside it', own.scope === '/');
/** What a PNG says of itself: its size, and whether it can have see-through parts. */
const png = (file) => { const b = fs.readFileSync(path.join(ROOT, file)); return { ok: b.toString('latin1', 1, 4) === 'PNG', size: `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, clear: b[25] !== 2 }; };
const touch = /<link rel="apple-touch-icon" href="([^"]+)">/.exec(html)[1];
for (const { src, sizes } of [{ src: touch, sizes: '180x180' }, ...own.icons]) {
    const { ok, size, clear } = png(src);
    check(`${src} is ${sizes}, with no see-through part for iOS to paint black`, ok && size === sizes && !clear, `${size}${clear ? ', see-through' : ''}`);
}
check('for every kind of phone', ['192x192 any', '512x512 any', '512x512 maskable'].every(want => own.icons.some(i => `${i.sizes} ${i.purpose}` === want)));
check('its picture is not the one of the site', !fs.readFileSync(path.join(ROOT, touch)).equals(fs.readFileSync(path.join(ROOT, /<link rel="apple-touch-icon"[^>]*href="([^"]+)"/.exec(read('index.html'))[1].split('?')[0]))));
check('it opens like an app', /<meta name="apple-mobile-web-app-capable" content="yes">/.test(html) && /<meta name="apple-mobile-web-app-title" content="CHQ Admin">/.test(html) && /<link rel="manifest" href="\/admin\/panel\.webmanifest">/.test(html));
// Whoever is sent to the site to sign in is brought back, and only to a path of ours.
const back = /const RETURN_KEY = '([a-z_]+)'/.exec(read('app.js'));
check('the site brings back whoever the panel sent to sign in', back && js.includes(`sessionStorage.setItem('${back[1]}'`) && /\/\^\\\/\[a-z\]\+\\\/\$\/\.test\(to\)/.test(read('app.js')));

/* ---- for everybody ------------------------------------------------------- */

check('in Portuguese', /<html lang="pt-PT">/.test(html));
check('it zooms', /name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/.test(html));
check('fields, buttons and lists are big enough to touch', /\.btn, select, input \{\s*min-height: 44px;/.test(css));
check('focus shows', /:focus-visible \{ outline: 3px/.test(css));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
