/* End to end: the move from cubinghq.online to thecubinghq.com, in a real
   browser. Both addresses are served from this folder (nothing reaches
   the network), so the browser treats them as the two sites they are:
   separate storage, a window between them, origins to check.

   Needs Playwright (not a dependency of the site):
     node scripts/move_e2e.js
   MOVE_SHOTS=<dir> saves a screenshot of each screen. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
let playwright;
try { playwright = require('playwright'); } catch (e) {
    playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.MOVE_SHOTS || '';
const OLD = 'https://www.cubinghq.online', BARE = 'https://thecubinghq.com', WWW = 'https://www.thecubinghq.com', EVIL = 'https://evil.example';
const TYPES = { '.html': 'text/html', '.txt': 'text/plain', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
let pass = 0, fail = 0;
function ok(label, cond, extra) { if (cond) { pass++; console.log(`  ok  ${label}`); } else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

const timer = solves => JSON.stringify({ sessions: { sess_a: { id: 'sess_a', name: 'Casa', event: '333', createdAt: 1, solves } }, sessionOrder: ['sess_a'], activeSession: 'sess_a', settings: {} });
const solves = (n, from) => Array.from({ length: n }, (_, i) => ({ id: `s${from + i}`, time: 9000 + i, timestamp: 1e12 + from + i, scramble: "R U R' U'" }));

// `NEW` is the form of the new address that serves the site; the other redirects.
async function world(browser, NEW, o = {}) {
    const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'pt-PT', acceptDownloads: true }, o));
    const net = { up: true };
    await ctx.route('**/*', async (route) => {
        const u = new URL(route.request().url());
        if (u.origin === EVIL) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' });
        const other = NEW === WWW ? BARE : WWW;
        // The redirect. A page follows it (a script stands in for the 308, whose
        // target Playwright would not intercept); a request from another site
        // does not get past it, as Vercel's 308 carries no CORS header.
        if (u.origin === other) {
            if (!net.up || route.request().resourceType() !== 'document') return route.abort();
            return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(NEW)} + location.pathname + location.search + location.hash)</script>` });
        }
        if (![OLD, NEW].includes(u.origin) || (u.origin === NEW && !net.up) || u.pathname.startsWith('/api/') || u.pathname.startsWith('/_vercel/')) return route.abort();
        const file = path.join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
        if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream', headers: { 'access-control-allow-origin': '*' } });
    });
    const page = await ctx.newPage();
    const errors = [];
    ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    page.on('pageerror', e => errors.push(e.message));
    // Puts entries in one address's storage, from a file that runs nothing.
    const seed = async (origin, items) => { await page.goto(origin + '/robots.txt'); await page.evaluate((x) => { for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, items); };
    const stored = async (origin) => { const p = await ctx.newPage(); await p.goto(origin + '/robots.txt'); const r = await p.evaluate(() => Object.assign({}, localStorage)); await p.close(); return r; };
    return { ctx, page, net, errors, seed, stored };
}
const count = items => Object.values((JSON.parse(items.cstimer_data_v2 || 'null') || { sessions: {} }).sessions).reduce((n, s) => n + s.solves.length, 0);
const at = (p, url) => p.waitForURL(url, { timeout: 15000, waitUntil: 'domcontentloaded' });

const CASES = {
    async 'someone with times'(browser, NEW) {
        const w = await world(browser, NEW), { page } = w;
        await w.seed(OLD, { cstimer_data_v2: timer(solves(3000, 0)), 'sc-theme': 'light', chq_lang: 'es', cubinghq_tr_path: '{"xp":3}', wca_access_token: 'w', 'sc-consent': '{"x":1}' });
        await page.evaluate(() => new Promise((done) => {
            const r = indexedDB.open('cubinghq_hands', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('v');
            r.onsuccess = () => { const tx = r.result.transaction('v', 'readwrite'); tx.objectStore('v').put(new Blob(['x'.repeat(200000)], { type: 'video/mp4' }), 'case'); tx.oncomplete = () => { r.result.close(); done(); }; };
        }));
        await page.goto(OLD + '/timer.html#daily');
        await at(page, OLD + '/move.html**');
        await page.waitForSelector('#move-go:visible');
        ok('is asked, in their language, with the count', /3[.\s]?000/.test(await page.textContent('#move-found')) && /Traer/.test(await page.textContent('#move-go')), await page.textContent('#move-out'));
        await shot(page, 'old-desktop');
        const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('#move-go')]);
        await Promise.all([popup.isClosed() || popup.waitForEvent('close'), at(page, NEW + '/timer.html#daily')]);
        ok('the window closes and they land on the same page', page.url() === NEW + '/timer.html#daily', page.url());
        const got = await w.stored(NEW);
        ok('every time is there', count(got) === 3000, count(got));
        ok('and the settings, progress and sign-in', got['sc-theme'] === 'light' && got.chq_lang === 'es' && got.cubinghq_tr_path === '{"xp":3}' && got.wca_access_token === 'w');
        ok('the cookie answer is not carried', !(got['sc-consent'] || '').includes('"x":1'));
        const video = await page.evaluate(() => new Promise((done) => { const r = indexedDB.open('cubinghq_hands', 1); r.onsuccess = () => { const q = r.result.transaction('v').objectStore('v').get('case'); q.onsuccess = async () => done(q.result ? [q.result.type, (await q.result.text()).length] : null); }; }));
        ok('and the video', video && video[0] === 'video/mp4' && video[1] === 200000, JSON.stringify(video));
        const left = await w.stored(OLD);
        ok('nothing was deleted at the old address', count(left) === 3000 && left.wca_access_token === 'w');
        await page.goto(OLD + '/guides/');
        await at(page, NEW + '/guides/');
        ok('the next visit goes straight across', true);
        await w.seed(OLD, { cstimer_data_v2: timer(solves(3001, 0)) });
        await page.goto(OLD + '/');
        await at(page, OLD + '/move.html**');
        await page.click('#move-go');
        await at(page, NEW + '/');
        const again = count(await w.stored(NEW));
        ok('a time made there since is added, none twice', again === 3001, again);
        ok('no script errors', w.errors.length === 0, w.errors.join(' | '));
        await w.ctx.close();
    },
    async 'the new address is not there'(browser, NEW) {
        const w = await world(browser, NEW), { page } = w;
        await w.seed(OLD, { cstimer_data_v2: timer(solves(5, 0)) });
        w.net.up = false;
        await page.goto(OLD + '/timer.html');
        await page.waitForTimeout(1500);
        ok('the old one carries on', page.url() === OLD + '/timer.html', page.url());
        await w.seed(OLD, {});
        await page.clock.install();
        await page.goto(OLD + '/move.html');
        await page.click('#move-go');
        await page.clock.fastForward(21000);      // the wait for an answer
        await page.waitForSelector('#move-status.is-bad', { timeout: 5000 });
        ok('the page says it did not work, and marks nothing', !('chq_moved' in await w.stored(OLD)));
        await w.ctx.close();
    },
    async 'nothing to bring'(browser, NEW) {
        const w = await world(browser, NEW), { page } = w;
        await page.goto(OLD + '/guides/learn-oll-pll.html');
        await at(page, NEW + '/guides/learn-oll-pll.html');
        ok('straight across', true);
        await page.goto(NEW + '/timer.html');
        await page.waitForSelector('#move-band:visible');
        ok('an empty timer offers to bring times', /cubinghq\.online/.test(await page.textContent('#move-band')));
        await shot(page, 'band-desktop');
        await page.click('#move-band .install-go');
        await at(page, OLD + '/move.html**');
        await page.waitForSelector('#move-none:visible');
        ok('with none there, says so', true);
        await shot(page, 'none');
        await page.click('#move-none a');
        await at(page, NEW + '/timer.html');
        ok('and goes back', true);
        await page.click('#move-band .install-x');
        await page.reload();
        await page.waitForTimeout(500);
        ok('dismissed, it stays away', await page.isHidden('#move-band'));
        await w.ctx.close();
    },
    async 'on a phone, by file'(browser, NEW) {
        const w = await world(browser, NEW, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), { page } = w;
        await w.seed(OLD, { cstimer_data_v2: timer(solves(12, 0)), chq_auth_token: 'secret-token' });
        await page.goto(OLD + '/move.html');
        await page.waitForSelector('#move-go:visible');
        await shot(page, 'old-phone');
        ok('nothing sticks out sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.click('.move-file summary');
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#move-save')]);
        const file = await dl.path();
        ok('the file has no sign-in', !fs.readFileSync(file, 'utf8').includes('secret-token'));
        await w.seed(NEW, { cstimer_data_v2: timer(solves(4, 100)) });
        await page.goto(NEW + '/timer.html');
        await page.waitForTimeout(300);
        ok('a timer with times gets no offer', await page.isHidden('#move-band'));
        await page.goto(NEW + '/move.html');
        await shot(page, 'new-phone');
        await page.setInputFiles('#move-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
        await page.waitForSelector('#move-status.is-bad');
        ok('another file is refused', count(await w.stored(NEW)) === 4);
        await page.setInputFiles('#move-file', file);
        await page.waitForSelector('#move-open:visible');
        const n = count(await w.stored(NEW));
        ok('the file is added to what is there', n === 16, n);
        await shot(page, 'new-phone-done');
        await w.ctx.close();
    },
    async 'another site tries'(browser, NEW) {
        const w = await world(browser, NEW), { page } = w;
        await page.goto(EVIL + '/');
        const heard = await page.evaluate(async (NEW) => {
            const got = [];
            addEventListener('message', e => got.push(e.data));
            const win = open(NEW + '/move.html#in', 'x');
            for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 100)); win.postMessage({ chq: 'move', step: 'data', items: { chq_auth_token: 'evil', chq_lang: 'pl' } }, '*'); }
            return got;
        }, NEW);
        const got = await w.stored(NEW);
        ok('its data is not taken', !('chq_auth_token' in got) && got.chq_lang !== 'pl', JSON.stringify(got));
        ok('and it hears nothing but "ready"', heard.every(m => m.step === 'ready'));
        await w.seed(OLD, { cstimer_data_v2: timer(solves(5, 0)) });
        await page.goto(EVIL + '/');
        const leak = await page.evaluate(async (OLD) => {
            const got = [];
            addEventListener('message', e => got.push(e.data));
            const win = open(OLD + '/move.html', 'y');
            for (let i = 0; i < 15; i++) { await new Promise(r => setTimeout(r, 100)); win.postMessage({ chq: 'move', step: 'ready' }, '*'); }
            return got;
        }, OLD);
        ok('the old address gives it nothing', leak.length === 0, JSON.stringify(leak).slice(0, 200));
        await w.ctx.close();
    },
    async 'no room at the new address'(browser, NEW) {
        const w = await world(browser, NEW), { page } = w;
        await w.seed(NEW, { cstimer_data_v2: timer(solves(3, 0)), filler: 'x'.repeat(4.9e6) });
        await w.seed(OLD, { cstimer_data_v2: timer(solves(6000, 10)) });
        await page.goto(OLD + '/move.html');
        await page.click('#move-go');
        await page.waitForSelector('#move-status.is-bad', { timeout: 15000 });
        ok('says so, and changes nothing', count(await w.stored(NEW)) === 3 && !('chq_moved' in await w.stored(OLD)));
        await w.ctx.close();
    },
};

(async () => {
    const browser = await playwright.chromium.launch();
    // Each case has its own browser profile, so they run side by side.
    // Then all of it again with the bare domain serving the site.
    for (const at of [WWW, BARE]) {
        console.log(at);
        await Promise.all(Object.entries(CASES).map(([name, run]) => run(browser, at).catch(e => ok(name, false, e.message.split('\n').slice(0, 4).join(' ')))));
    }
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
