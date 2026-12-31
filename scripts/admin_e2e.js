/* End to end: the admin panel in a real browser, over https, behind the
   headers vercel.json gives it and with the real /api/admin handlers.
   Accounts and database are made up (scripts/admin_fakes.js); nothing
   reaches the network.

   Needs Playwright (not a dependency of the site) and openssl:
     npm run test:admin-e2e
   ADMIN_SHOTS=<dir> saves a screenshot of each screen. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { execSync, execFileSync } = require('child_process');
let playwright;
try { playwright = require('playwright'); } catch (e) {
    playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const fakes = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const totp = require('../api/admin/_lib/totp.js');
const adminApi = require('../api/admin/[action].js');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.ADMIN_SHOTS || '';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.txt': 'text/plain' };
let pass = 0, fail = 0;
function ok(label, cond, extra) { if (cond) { pass++; console.log(`  ok  ${label}`); } else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}` : '')); } }

/** A certificate for this run only; the browser is told not to mind it. */
function certificate() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chq-admin-'));
    try {
        execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
            '-keyout', path.join(dir, 'key'), '-out', path.join(dir, 'cert')], { stdio: 'ignore' });
        return { key: fs.readFileSync(path.join(dir, 'key')), cert: fs.readFileSync(path.join(dir, 'cert')) };
    } finally { fs.rmSync(dir, { recursive: true }); }
}

function serve() {
    const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers;
    const server = https.createServer(certificate(), async (req, res) => {
        const { pathname } = new URL(req.url, 'https://localhost');
        for (const rule of rules) {
            if (new RegExp(`^${rule.source}$`).test(pathname)) for (const { key, value } of rule.headers) res.setHeader(key, value);
        }
        if (pathname.startsWith('/api/admin/')) return adminApi(req, res);
        const file = path.join(ROOT, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
        if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
        res.end(fs.readFileSync(file));
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** What is wrong with the screen as drawn: too wide, too small to touch, too faint to read. */
const inspect = (page) => page.evaluate(() => {
    const found = [];
    if (document.documentElement.scrollWidth > innerWidth) found.push(`scrolls sideways (${document.documentElement.scrollWidth} > ${innerWidth})`);
    const visible = [...document.querySelectorAll('body *')].filter(n => n.checkVisibility() && !n.closest('.unseen'));
    for (const n of visible.filter(x => x.matches('button, input, select, a.btn'))) {
        if (n.getBoundingClientRect().height < 44) found.push(`${n.textContent || n.id} is ${n.getBoundingClientRect().height}px high`);
    }
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
    const light = (c) => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    for (const n of visible) {
        if (![...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())) continue;
        let back = n;
        while (back && rgb(getComputedStyle(back).backgroundColor)[3] < 255) back = back.parentElement;
        const [a, b] = [light(rgb(getComputedStyle(n).color)), light(rgb(getComputedStyle(back || document.body).backgroundColor))].sort((x, y) => y - x);
        if ((a + .05) / (b + .05) < 4.5) found.push(`"${n.textContent.trim().slice(0, 30)}" has contrast ${((a + .05) / (b + .05)).toFixed(2)}`);
    }
    return found;
});

(async () => {
    const quiet = console.error;
    console.error = (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : quiet(...args));
    const server = await serve();
    const origin = `https://localhost:${server.address().port}`;
    const browser = await playwright.chromium.launch({ args: ['--ignore-certificate-errors'] });
    const problems = [];

    async function open({ width = 1200, colorScheme = 'dark', token } = {}) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'pt-PT', colorScheme, viewport: { width, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
        const page = await ctx.newPage();
        page.on('pageerror', e => problems.push(e.message));
        // The browser itself reports every 4xx; those are the point here.
        page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
        page.on('request', r => { if (!r.url().startsWith(origin)) problems.push(`asked for ${r.url()}`); });
        if (token) { await page.goto(`${origin}/robots.txt`); await page.evaluate(t => localStorage.setItem('chq_auth_token', t), token); }
        return page;
    }
    const title = async (page, text) => { await page.locator('h1', { hasText: text }).waitFor({ timeout: 5000 }).catch(() => { }); return page.locator('h1').textContent(); };
    async function screen(page, name, text) {
        const got = await title(page, text);
        ok(`${name}: the screen is there`, got.includes(text), got);
        const focused = await page.evaluate(() => document.activeElement && document.activeElement.matches('h1, input'));
        ok(`${name}: focus moved to it`, focused);
        for (const [width, scheme] of [[360, 'light'], [360, 'dark'], [1200, 'light'], [1200, 'dark']]) {
            await page.setViewportSize({ width, height: 800 });
            await page.emulateMedia({ colorScheme: scheme });
            const wrong = await inspect(page);
            ok(`${name}: fits, reads and can be touched at ${width}px, ${scheme}`, !wrong.length, wrong);
            if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${width}-${scheme}.png`), fullPage: true });
        }
    }
    const enter = async (page, code) => { await page.fill('#code', code); await page.keyboard.press('Enter'); };
    const owner = () => fakes.tokenFor(fakes.OWNER);

    try {
        /* ---- before it is configured --------------------------------- */
        fakes.fresh();
        for (const name of ['ADMIN_UIDS', 'ADMIN_TOTP_SECRET', 'ADMIN_SESSION_SECRET']) process.env[name] = '';
        let page = await open({ token: owner() });
        await page.goto(`${origin}/admin/`);
        await screen(page, 'setup', 'Falta configurar o painel');
        const [uid, totpSecret, sessionSecret] = await page.locator('code.value').allTextContents();
        ok('it shows my uid', uid === fakes.OWNER, uid);
        await page.locator('li button', { hasText: 'Copiar' }).nth(1).click();
        ok('and copies the key', await page.evaluate(() => navigator.clipboard.readText()) === totpSecret);
        ok('the phone link carries the same key', (await page.locator('a[href^="otpauth:"]').getAttribute('href')).includes(`secret=${totpSecret}&`));
        Object.assign(process.env, { ADMIN_UIDS: uid, ADMIN_TOTP_SECRET: totpSecret, ADMIN_SESSION_SECRET: sessionSecret });
        await page.reload();
        await title(page, 'Código do telemóvel');
        await enter(page, totp.codeAt(totp.decodeBase32(totpSecret), totp.stepAt(Date.now())));
        ok('what the page made is what the server needs', (await title(page, 'Olá, Ana')) === 'Olá, Ana');
        await page.context().close();

        /* ---- the way in ------------------------------------------------ */
        fakes.fresh();
        page = await open();
        await page.goto(`${origin}/admin/`);
        await screen(page, 'signin', 'Entra na tua conta');
        await page.context().close();

        page = await open({ token: fakes.tokenFor('acct_other') });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Código do telemóvel');
        await enter(page, fakes.codeNow());
        await screen(page, 'denied', 'Esta conta não tem acesso');
        ok('it shows that account its uid', await page.locator('code.value').textContent() === 'acct_other');
        await page.context().close();

        page = await open({ token: owner() });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Código do telemóvel');
        await enter(page, '000');
        await page.locator('.problem', { hasText: '6 dígitos' }).waitFor();
        await screen(page, 'code', 'Código do telemóvel');
        const code = fakes.codeNow();
        await enter(page, `${code.slice(0, 3)} ${code.slice(3)}`);
        ok('a code typed with a space gets in', (await title(page, 'Olá, Ana')) === 'Olá, Ana');

        /* ---- inside ------------------------------------------------------ */
        const cookies = await page.context().cookies();
        ok('the browser kept the cookie as we asked', cookies.length === 1 && cookies[0].name === '__Host-chq_admin' && cookies[0].httpOnly && cookies[0].secure && cookies[0].sameSite === 'Strict', cookies);
        ok('and no script can read it', await page.evaluate(() => document.cookie) === '');

        const lines = {}, now = Date.now();
        const nasty = '<img src=x onerror="document.title=1"><b>x</b>';
        for (let i = 1; i <= 40; i++) lines[`${now - i * 1000}-0000000a`] = { at: now - i * 1000, uid: i === 1 ? nasty : fakes.OWNER, action: i === 1 ? nasty : 'login', result: ['ok', 'wrong_code', 'locked'][i % 3] };
        await rtdb.patch('coach/_admin/audit', lines);
        await page.reload();
        await page.locator('.log li').nth(29).waitFor();
        ok('the log opens with 30 lines', await page.locator('.log li').count() === 30);
        ok('markup in it is only text', await page.locator('.log img, .log b').count() === 0 && (await page.locator('.log').textContent()).includes('<img src=x'));
        await screen(page, 'home', 'Olá, Ana');
        await page.setViewportSize({ width: 360, height: 800 });
        ok('the bar is one line on a phone', (await page.locator('.bar').boundingBox()).height < 70);
        await page.click('text=Mostrar mais');
        await page.locator('.log li').nth(40).waitFor();
        ok('and the rest on request', await page.locator('.log li').count() === 41 && !(await page.locator('text=Mostrar mais').isVisible()));

        await page.selectOption('#theme', 'light');
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.reload();
        await title(page, 'Olá');
        ok('a chosen theme wins over the system and is remembered', await page.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(244, 247, 245)');

        fakes.db.down = true;
        await page.reload();
        await screen(page, 'error', 'Não consegui abrir o painel');
        fakes.db.down = false;
        await page.click('text=Tentar outra vez');
        ok('and trying again works', (await title(page, 'Olá')).startsWith('Olá'));

        /* ---- the way out ---------------------------------------------------- */
        await page.click('text=Terminar todas as sessões');
        ok('ending everything asks first, with the harmless button in focus', await page.evaluate(() => document.activeElement.textContent) === 'Cancelar');
        await page.setViewportSize({ width: 360, height: 800 });
        const wrong = await inspect(page);
        ok('the question fits a phone', !wrong.length, wrong);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'revoke-360.png') });
        await page.keyboard.press('Escape');
        const closed = await page.locator('dialog').waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
        ok('Escape leaves things as they were', closed && !!(await rtdb.get('coach/_admin/sessions')) && await title(page, 'Olá') === 'Olá, Ana');
        await page.click('text=Terminar todas as sessões');
        await page.locator('dialog .main').click();
        await title(page, 'Código do telemóvel');
        ok('saying yes ends them', await rtdb.get('coach/_admin/sessions') === null && (await page.context().cookies()).length === 0);
        fakes.clock.advance(31000);
        await enter(page, fakes.codeNow());
        await title(page, 'Olá');
        fakes.clock.advance(61 * 60 * 1000);
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        ok('coming back to a session that ran out asks for a code', (await title(page, 'Código do telemóvel')) === 'Código do telemóvel'
            && await page.locator('.notice', { hasText: 'terminou' }).isVisible());
        await enter(page, fakes.codeNow());
        await title(page, 'Olá');
        await page.click('#logout');
        ok('“Sair” leaves', (await title(page, 'Código do telemóvel')) === 'Código do telemóvel' && (await page.context().cookies()).length === 0);

        /* ---- the site's service worker -------------------------------------- */
        await page.goto(`${origin}/robots.txt`);
        await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Código do telemóvel');
        const kept = await page.evaluate(async () => { const urls = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) urls.push(new URL(r.url).pathname); return { controlled: !!navigator.serviceWorker.controller, urls }; });
        ok('it is in charge of the page and keeps none of it', kept.controlled && !kept.urls.some(u => /^\/(api\/)?admin/.test(u)), kept);

        ok('no script errors, no policy violations, nothing asked of another site', !problems.length, problems);
    } finally {
        await browser.close();
        server.close();
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
