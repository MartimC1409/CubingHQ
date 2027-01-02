/* End to end: the admin panel in a real browser, over https, behind the
   headers vercel.json gives it and with the real /api/admin handlers.
   Accounts, database and the agent are made up (scripts/admin_fakes.js);
   nothing reaches the network or uses anybody's plan.

   Needs Playwright (not a dependency of the site) and openssl:
     npm run test:admin-e2e
   One part alone: node scripts/admin_e2e.js looking|changing|watching|fitting|counting
   ADMIN_SHOTS=<dir> saves a screenshot of each screen. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { execSync, execFile, execFileSync } = require('child_process');
let playwright;
try { playwright = require('playwright'); } catch (e) {
    playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const fakes = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const online = require('../api/_lib/online.js');
const adminApi = require('../api/admin/[action].js');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.ADMIN_SHOTS || '';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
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
    for (const n of document.querySelectorAll('input, select, textarea')) if (!n.labels.length) found.push(`${n.outerHTML.slice(0, 60)} has no label`);
    const ids = [...document.querySelectorAll('[id]')].map(n => n.id), twice = ids.find((id, i) => ids.indexOf(id) !== i);
    if (twice) found.push(`two elements are called ${twice}`);
    const visible = [...document.querySelectorAll('body *')].filter(n => n.checkVisibility() && !n.closest('.unseen'));
    for (const n of visible.filter(x => x.matches('button, input, select, textarea, summary, a.btn, a.row, nav a'))) {
        if (n.getBoundingClientRect().height < 44) found.push(`${n.textContent || n.id} is ${n.getBoundingClientRect().height}px high`);
    }
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
    const light = (c) => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    for (const n of visible) {
        if (![...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) || n.matches('option, :disabled')) continue;
        let back = n;
        while (back && rgb(getComputedStyle(back).backgroundColor)[3] < 255) back = back.parentElement;
        const [a, b] = [light(rgb(getComputedStyle(n).color)), light(rgb(getComputedStyle(back || document.body).backgroundColor))].sort((x, y) => y - x);
        if ((a + .05) / (b + .05) < 4.5) found.push(`"${n.textContent.trim().slice(0, 30)}" has contrast ${((a + .05) / (b + .05)).toFixed(2)}`);
    }
    return found;
});

/** The five parts do not depend on each other, so each has its own process and they run together. */
async function all() {
    const parts = await Promise.all(['looking', 'changing', 'watching', 'fitting', 'counting'].map(part => new Promise(done => {
        execFile(process.execPath, [__filename, part], { maxBuffer: 1e8 }, (err, out, errors) => {
            console.log(`\n${part}\n${out.trimEnd()}${errors && `\n${errors.trimEnd()}`}`);
            const [, passed = 0, failed = 1] = /(\d+) passed, (\d+) failed/.exec(out) || [];
            done([Number(passed), Number(failed)]);
        });
    })));
    const [passed, failed] = [0, 1].map(i => parts.reduce((sum, part) => sum + part[i], 0));
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
}

async function one() {
    const quiet = console.error;
    console.error = (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : quiet(...args));
    const server = await serve();
    const origin = `https://localhost:${server.address().port}`;
    const browser = await playwright.chromium.launch({ args: ['--ignore-certificate-errors'] });
    const problems = [];
    let current, elsewhere = origin;

    async function open({ width = 1200, colorScheme = 'dark', token } = {}) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'pt-PT', colorScheme, viewport: { width, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
        const page = await ctx.newPage();
        page.setDefaultTimeout(8000);
        current = page;
        page.on('pageerror', e => problems.push(e.message));
        // The browser itself reports every 4xx; those are the point here.
        page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
        page.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith(elsewhere)) problems.push(`asked for ${r.url()}`); });
        if (token) { await page.goto(`${origin}/robots.txt`); await page.evaluate(t => localStorage.setItem('chq_auth_token', t), token); }
        return page;
    }
    const title = async (page, text) => { await page.locator('h1', { hasText: text }).waitFor({ timeout: 5000 }).catch(() => { }); return page.locator('h1').textContent(); };
    async function screen(page, name, text, focus = 'h1, input') {
        const got = await title(page, text);
        ok(`${name}: the screen is there`, got.includes(text), got);
        const focused = await page.evaluate(where => document.activeElement && document.activeElement.matches(where), focus);
        ok(`${name}: focus is where it should be`, focused);
        for (const [width, scheme] of [[360, 'light'], [360, 'dark'], [1200, 'light'], [1200, 'dark']]) {
            await page.setViewportSize({ width, height: 800 });
            await page.emulateMedia({ colorScheme: scheme });
            const wrong = await inspect(page);
            ok(`${name}: fits, reads and can be touched at ${width}px, ${scheme}`, !wrong.length, wrong);
            if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${width}-${scheme}.png`), fullPage: true });
        }
    }
    /** Opens a screen from the menu and waits for it, not for one with a title that starts the same. */
    async function menu(page, name) {
        const seen = page.locator(`#nav a:visible, #tabs a:visible`, { hasText: name });
        // On a phone only four are at hand; the rest are behind “Mais”.
        if (!await seen.count()) await page.click('#more');
        await seen.first().click();
        await page.locator('h1', { hasText: name === 'Início' ? /^Olá, / : new RegExp(`^${name}$`) }).waitFor();
    }
    const enter = async (page, password) => { await page.fill('#password', password); await page.keyboard.press('Enter'); };
    const owner = () => fakes.tokenFor(fakes.OWNER);
    const nasty = '<img src=x onerror="document.title=1"><b>x</b>';

    /** Straight in, with two bugs and two ideas already found: where the second and the third part start. */
    async function inside() {
        fakes.fresh();
        const page = await open({ token: owner() });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Entrar no painel');
        await enter(page, fakes.PASSWORD);
        await title(page, 'Olá, Ana');
        const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
        const cookie = await fakes.signIn();
        await fakes.call('run-start', { cookie, body: { agent: 'bugs', area: 'timer', key: crypto.randomUUID() } });
        const code = fakes.codeIn(fakes.claude.sessions[0].text);
        await fakes.tell(code, { step: 'O agente começou' });
        await give(code, png);
        await fakes.call('finding-update', { cookie, body: { id: 'bug-mau', severity: 'medium' } });
        return { page, png, cookie };
    }
    /** What an agent that was looking for bugs and ideas brings back; one of them is no good. */
    async function give(code, png) {
        const example = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/agente-scout.md'), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1]);
        const bug = example.bugs[0];
        for (const [name, bytes] of [['evidence/ecra.png', png], ['evidence/prova.js', Buffer.from('assert(false)')]]) await fakes.tell(code, { file: { name, data: bytes.toString('base64') } });
        return fakes.tell(code, { final: true, report: JSON.stringify({ ...example, bugs: [
            { ...bug, key: 'bug-mau', title: `Média errada ${nasty}`, severity: 'high', category: 'security', evidence: [{ type: 'screenshot', file: 'evidence/ecra.png', note: 'O ecrã' }, { type: 'test', file: 'evidence/prova.js', note: 'O teste' }] },
            { ...bug, key: 'bug-pequeno', title: 'Texto cortado', severity: 'low', category: 'visual', visibility: 'public' }, { title: 'Sem nada' },
        ], ideas: [example.ideas[0], { ...example.ideas[0], key: 'outra-ideia', title: 'Outra ideia', evidence: [{ source: 'web', ref: 'javascript:alert(1)', note: 'má' }, { source: 'web', ref: 'https://example.com/x', note: 'boa' }] }] }) });
    }

    /* ==== the way in, the settings, an agent at work and what it found ==== */
    async function looking() {
        /* ---- before it is configured --------------------------------- */
        fakes.fresh();
        for (const name of ['ADMIN_UIDS', 'ADMIN_PASSWORD', 'ADMIN_SESSION_SECRET']) process.env[name] = '';
        let page = await open({ token: owner() });
        await page.goto(`${origin}/admin/`);
        await screen(page, 'setup', 'Falta configurar o painel');
        const [uid, sessionSecret] = await page.locator('code.value').allTextContents();
        ok('it shows my uid', uid === fakes.OWNER, uid);
        await page.locator('li button', { hasText: 'Copiar' }).nth(1).click();
        ok('and copies the secret', await page.evaluate(() => navigator.clipboard.readText()) === sessionSecret);
        Object.assign(process.env, { ADMIN_UIDS: uid, ADMIN_PASSWORD: fakes.PASSWORD, ADMIN_SESSION_SECRET: sessionSecret });
        await page.reload();
        await title(page, 'Entrar no painel');
        await enter(page, fakes.PASSWORD);
        ok('what the page made is what the server needs', (await title(page, 'Olá, Ana')) === 'Olá, Ana');
        await page.context().close();

        /* ---- the way in ------------------------------------------------ */
        fakes.fresh();
        const connected = { SCOUT_URL: process.env.SCOUT_URL, SCOUT_TOKEN: process.env.SCOUT_TOKEN };
        Object.assign(process.env, { SCOUT_URL: '', SCOUT_TOKEN: 'x y' });
        page = await open();
        await page.goto(`${origin}/admin/`);
        await screen(page, 'signin', 'Entra na tua conta');
        await page.context().close();

        page = await open({ token: fakes.tokenFor('acct_other') });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Entrar no painel');
        await enter(page, fakes.PASSWORD);
        await screen(page, 'denied', 'Esta conta não tem acesso');
        ok('it shows that account its uid', await page.locator('code.value').textContent() === 'acct_other');
        await page.context().close();

        page = await open({ token: owner() });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Entrar no painel');
        await enter(page, 'uma password errada');
        await page.locator('.problem', { hasText: 'Restam 4 tentativas' }).waitFor();
        await screen(page, 'password', 'Entrar no painel');
        ok('what is typed is hidden', await page.locator('#password').getAttribute('type') === 'password');
        await page.click('text=Mostrar password');
        ok('unless asked for', await page.locator('#password').getAttribute('type') === 'text');
        await page.click('text=Esconder password');
        await enter(page, fakes.PASSWORD);
        ok('the right password gets in', (await title(page, 'Olá, Ana')) === 'Olá, Ana');

        /* ---- inside ------------------------------------------------------ */
        const cookies = await page.context().cookies();
        ok('the browser kept the cookie as we asked', cookies.length === 1 && cookies[0].name === '__Host-chq_admin' && cookies[0].httpOnly && cookies[0].secure && cookies[0].sameSite === 'Strict', cookies);
        ok('and no script can read it', await page.evaluate(() => document.cookie) === '');

        await screen(page, 'home-empty', 'Olá, Ana');
        ok('without an agent the first screen says where to go', await page.locator('.notice', { hasText: 'ainda não está ligado ao Claude' }).waitFor().then(() => true, () => false));
        ok('and draws no chart of nothing', await page.locator('.plot').count() === 0 && await page.locator('.figure').count() === 5);

        /* ---- settings: connecting the agent, and the log ------------------------- */
        const lines = {}, now = Date.now();
        for (let i = 1; i <= 40; i++) lines[`${now - i * 1000}-0000000a`] = { at: now - i * 1000, uid: i === 1 ? nasty : fakes.OWNER, action: i === 1 ? nasty : 'login', result: ['ok', 'wrong_password', 'locked'][i % 3] };
        await rtdb.patch('coach/_admin/audit', lines);
        await page.setViewportSize({ width: 360, height: 800 });
        await menu(page, 'Definições');
        await title(page, 'Definições');
        await page.locator('.log li').nth(29).waitFor();
        ok('the log opens with 30 lines', await page.locator('.log li').count() === 30);
        ok('markup in it is only text', await page.locator('.log img, .log b').count() === 0 && (await page.locator('.log').textContent()).includes('<img src=x'));
        ok('the bar is one line on a phone', (await page.locator('.bar').boundingBox()).height < 70);
        await screen(page, 'settings', 'Definições');
        await page.click('text=Mostrar mais');
        await page.locator('.log li').nth(41).waitFor();
        ok('and the rest on request', await page.locator('.log li').count() === 42 && !(await page.locator('text=Mostrar mais').isVisible()));
        const card = page.locator('.card', { hasText: 'Ligação ao Claude' });
        const hub = page.locator('.card', { hasText: 'Ligação ao GitHub' });
        ok('the way to connect GitHub is only open while it is not', await hub.locator('.chip').textContent() === 'Configurado' && !(await hub.locator('.steps').isVisible()));
        const form = new URL(await hub.locator('.steps a').first().getAttribute('href'));
        ok('its form asks for what the panel uses and nothing else', form.origin + form.pathname === 'https://github.com/settings/personal-access-tokens/new' && ['contents:write', 'pull_requests:write', 'actions:read', 'statuses:read', 'deployments:read'].every(p => form.searchParams.get(p.split(':')[0]) === p.split(':')[1]) && [...form.searchParams].length === 8, form.search);
        ok('it says what is missing and what is wrong', await card.locator('li', { hasText: 'SCOUT_URL, ' }).first().locator('.chip').textContent() === 'Em falta' && await card.locator('li', { hasText: 'SCOUT_TOKEN, ' }).first().locator('.chip').textContent() === 'Valor errado');
        ok('and opens the way to connect it', await card.locator('.steps > li').count() === 4 && await card.locator('.steps > li').last().isVisible());
        await card.locator('button', { hasText: 'Copiar' }).nth(1).click();
        ok('the text for the task is copied whole', await page.evaluate(() => navigator.clipboard.readText()) === require('../api/admin/_agents/scout.js').PROMPT);
        Object.assign(process.env, connected);
        await page.reload();
        await card.locator('.chip', { hasText: 'Configurado' }).nth(1).waitFor();
        ok('once connected the way is folded', !(await card.locator('.steps').isVisible()));

        /* ---- a run, from the click to the results ------------------------------ */
        await menu(page, 'Execuções');
        await screen(page, 'runs-empty', 'Execuções');
        await menu(page, 'Agentes');
        ok('with nobody at work it says so', await page.locator('.card', { hasText: 'Ninguém está a trabalhar' }).isVisible());
        await screen(page, 'agents', 'Agentes');
        await page.click('text=Criar um agente');
        await screen(page, 'new-agent', 'Criar um agente');
        await page.getByLabel('Nome', { exact: true }).fill('Olho de lince');
        await page.getByLabel('O que faz', { exact: true }).selectOption('both');
        const usual = page.getByLabel('Área onde costuma trabalhar', { exact: true });
        ok('one that looks for bugs and ideas has no whole site to choose', await usual.locator('option[value=site]').count() === 0);
        await page.getByLabel('O que faz', { exact: true }).selectOption('features');
        await usual.selectOption('site');
        await page.getByLabel('O que faz', { exact: true }).selectOption('both');
        ok('one that looks for ideas does', await usual.inputValue() === 'auto');
        await usual.selectOption('timer');
        await page.getByLabel('Cor', { exact: true }).selectOption('4');
        await page.getByLabel('Missão', { exact: true }).fill(`Vê as médias ${nasty}`);
        ok('the form shows how it will look', await page.locator('form .face.tone-4').textContent() === 'O' && await page.locator('form strong', { hasText: 'Olho de lince' }).isVisible());
        await page.click('text=Criar o agente');
        await title(page, 'Agentes');
        const lynx = page.locator('.member', { hasText: 'Olho de lince' });
        ok('the new agent is with the others', await lynx.waitFor().then(() => true, () => false) && await page.locator('.member').count() === 4 && await lynx.locator('img, b').count() === 0);
        await lynx.getByLabel('Editar: Olho de lince').click();
        await title(page, 'Editar agente');
        ok('it can be changed', await page.getByLabel('Nome', { exact: true }).inputValue() === 'Olho de lince' && await page.getByLabel('Área onde costuma trabalhar', { exact: true }).inputValue() === 'timer' && await page.getByLabel('Cor', { exact: true }).inputValue() === '4');
        await page.getByLabel('Nome', { exact: true }).fill('Lince');
        await page.click('text=Guardar');
        await page.locator('.member', { hasText: 'Lince' }).locator('.btn.main').click();
        await screen(page, 'new-run', 'Lançar um agente');
        ok('it opens with its own agent and area', await page.locator('.btn.main').textContent() === 'Procurar bugs e ideias' && await page.getByLabel('Área', { exact: true }).inputValue() === 'timer');
        await page.getByLabel('Agente', { exact: true }).selectOption('ideias');
        ok('the button follows who is chosen', await page.locator('.btn.main').textContent() === 'Procurar ideias');
        const place = page.getByLabel('Área', { exact: true });
        await place.selectOption('site');
        ok('ideas can be looked for in the whole site, and it says what that means', await page.locator('.hint', { hasText: 'dá uma volta por tudo' }).isVisible() && /Todo o site \(ainda não analisado\)/.test(await place.textContent()));
        await screen(page, 'new-run-whole', 'Lançar um agente', 'select, h1, input');
        await page.click('text=Ver o que vai ser enviado');
        ok('and that is what is sent', (await page.locator('dialog pre').textContent()).includes('Área: site (Todo o site)'));
        await page.click('dialog >> text=Fechar');
        await page.getByLabel('Agente', { exact: true }).selectOption('bugs');
        ok('so can bugs: the choice stays, and so does what it means', await place.inputValue() === 'site' && await page.locator('.hint', { hasText: 'dá uma volta por tudo' }).isVisible() && /Todo o site \(ainda não analisado\)/.test(await place.textContent()));
        await screen(page, 'new-run-whole-bugs', 'Lançar um agente', 'button, select');
        await page.click('text=Ver o que vai ser enviado');
        ok('and that is what the bug hunter is sent', /Modo: bugs\nÁrea: site \(Todo o site\)/.test(await page.locator('dialog pre').textContent()));
        await page.click('dialog >> text=Fechar');
        await page.getByLabel('Agente', { exact: true }).selectOption({ label: 'Lince' });
        await page.fill('textarea', 'Vê as médias');
        await page.click('text=Ver o que vai ser enviado');
        ok('it shows what would be sent', (await page.locator('dialog pre').textContent()).includes('Vê as médias'));
        ok('and it fits', !(await inspect(page)).length, await inspect(page));
        await page.click('dialog >> text=Fechar');
        await page.click('form .btn.main');
        await title(page, 'Bugs e ideias em Timer');
        const [session] = fakes.claude.sessions, code = fakes.codeIn(session.text);
        const first = page.url().split('/').pop();
        ok('the run opens and is starting', session.text.includes('Vê as médias') && await page.locator('.facts .chip', { hasText: 'A arrancar' }).isVisible());
        ok('with a way to its conversation', await page.locator('a', { hasText: 'Abrir no Claude' }).getAttribute('href') === `https://claude.ai/code/${session.id}`);

        await fakes.tell(code, { step: 'O agente começou' });
        await fakes.tell(code, { step: `Vou correr os testes ${nasty}` });
        ok('what it does shows up by itself', await page.locator('.timeline li', { hasText: 'Vou correr os testes <img src=x' }).waitFor({ timeout: 8000 }).then(() => true, () => false) && await page.locator('.timeline img, .timeline b').count() === 0);
        ok('and that it is under way', await page.locator('.chip', { hasText: 'A decorrer' }).isVisible());
        await fakes.tell(code, { step: 'Encontrei um bug nas médias' });
        await page.locator('.timeline li', { hasText: 'nas médias' }).waitFor({ timeout: 8000 });
        ok('the newest first, each of them once', (await page.locator('.timeline .what').allTextContents()).map(x => x.slice(0, 8)).join() === 'Encontre,Vou corr,O agente');
        /* ---- live: what it sees and what it runs ------------------------------- */
        const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
        await fakes.tell(code, { term: { command: 'npm test', text: `ok 1\n${nasty}`, code: null, running: true } });
        await fakes.tell(code, { screen: { data: png.toString('base64'), title: 'O timer' } });
        ok('its screen shows up by itself', await page.locator('.monitor-screen img').waitFor({ timeout: 8000 }).then(() => page.locator('.monitor-screen img').evaluate(async i => { await i.decode(); return i.naturalWidth === 300; }), () => false) && await page.locator('.monitor-caption', { hasText: 'O timer' }).isVisible());
        ok('and its terminal', (await page.locator('.term').textContent()).startsWith('$ npm testa correrok 1') && await page.locator('.term img, .term b').count() === 0, await page.locator('.term').textContent());
        await page.click('.monitor-screen');
        ok('the screen can be seen bigger', await page.locator('dialog img').waitFor().then(() => true, () => false));
        await page.keyboard.press('Escape');
        await screen(page, 'run-live', 'Bugs e ideias em Timer', '.monitor-screen');
        await menu(page, 'Agentes');
        const station = page.locator('.station');
        await station.locator('.monitor-screen img').waitFor();
        ok('everybody at work is on one screen', await station.count() === 1 && (await station.textContent()).includes('Lince') && await station.locator('.timeline li').count() === 3 && await page.locator('#working', { hasText: '1 agente a trabalhar' }).isVisible());
        await screen(page, 'agents-live', 'Agentes');
        await page.evaluate(() => { document.querySelector('.station').kept = true; });
        await fakes.tell(code, { step: 'Vou confirmar noutro browser' });
        await fakes.tell(code, { term: { command: 'npm test', text: 'tudo certo', code: 0, running: false } });
        ok('the card changes in place', await station.locator('.timeline li', { hasText: 'noutro browser' }).waitFor({ timeout: 8000 }).then(() => true, () => false) && await station.locator('.term', { hasText: 'terminou bem' }).isVisible() && await page.evaluate(() => document.querySelector('.station').kept === true));
        await menu(page, 'Início');
        ok('the first screen shows it too', await station.locator('.monitor-screen img').waitFor().then(() => true, () => false));
        await page.click('#bell');
        ok('the news are at the bell', await page.locator('#news .feed-row', { hasText: 'Começou a trabalhar' }).isVisible() && !(await inspect(page)).length, await inspect(page));
        ok('and once seen they are no longer new', await page.locator('#bell .count').count() === 0);
        await page.locator('#news .feed-row').first().click();
        ok('each leads to what it is about', page.url().endsWith(`#execucoes/${first}`) && !(await page.locator('#news').isVisible()));
        await title(page, 'Bugs e ideias em Timer');

        await give(code, png);
        ok('the end shows up by itself', await page.locator('.facts .chip', { hasText: 'Concluída' }).waitFor({ timeout: 8000 }).then(() => true, () => false));
        await page.locator('.row', { hasText: 'Texto cortado' }).waitFor();
        await give(code, png);
        ok('delivering again repeats nothing', await page.locator('.row').count() === 4 && Object.keys(await rtdb.get('coach/_admin/findings')).length === 2 && Object.values(await rtdb.get('coach/_admin/findings')).every(b => b.times === 1), await page.locator('.row').allTextContents());
        ok('what was refused is said', await page.locator('.card', { hasText: 'Itens recusados' }).locator('li', { hasText: 'Sem nada' }).isVisible());
        await screen(page, 'run-done', 'Bugs e ideias em Timer');
        await page.click('text=O que o agente foi fazendo');
        ok('and the news come to the corner', await page.locator('.toast', { hasText: 'Acabou' }).waitFor({ timeout: 22000 }).then(() => true, () => false));
        ok('what it did can still be read', await page.locator('.timeline li', { hasText: 'O agente começou' }).waitFor().then(() => true, () => false));

        /* ---- bugs ------------------------------------------------------------------ */
        await menu(page, 'Bugs');
        await page.locator('.row').nth(1).waitFor();
        ok('the worst bug comes first', (await page.locator('.row').first().textContent()).includes('Média errada'));
        ok('its title is only text', await page.locator('.rows img, .rows b').count() === 0);
        await screen(page, 'bugs', 'Bugs');
        await page.fill('input[type=search]', 'cortado');
        await page.locator('.row', { hasText: 'Média' }).waitFor({ state: 'detached' });
        ok('searching finds', await page.locator('.row').count() === 1);
        await page.selectOption('text=Gravidade', 'critical');
        ok('and says when there is nothing', await page.locator('text=Nenhum bug com estes filtros.').waitFor().then(() => true, () => false));
        await page.selectOption('text=Gravidade', '');
        await page.locator('.row').waitFor();
        await page.click('.row');
        await title(page, 'Texto cortado');
        await page.goBack();
        await title(page, 'Bugs');
        ok('going back finds the list as it was', await page.inputValue('input[type=search]') === 'cortado' && await page.locator('.row').count() === 1);
        await page.fill('input[type=search]', '');
        await page.locator('.row', { hasText: 'Média' }).click();
        await title(page, 'Média errada');
        await page.locator('.shot img').waitFor();
        ok('the picture is drawn', await page.locator('.shot img').evaluate(async i => { await i.decode(); return i.naturalWidth > 0; }));
        ok('a private one says so', await page.locator('.notice', { hasText: 'Privado' }).isVisible());
        await screen(page, 'bug', 'Média errada');
        await page.click('.shot');
        await page.locator('dialog img').waitFor();
        ok('and can be seen bigger', !(await inspect(page)).length, await inspect(page));
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'proof.png') });
        await page.keyboard.press('Escape');
        ok('closing goes back to it', await page.evaluate(() => document.activeElement.className) === 'shot');
        await page.click('.actions >> text=Confirmar');
        ok('it can be confirmed', await page.locator('.facts .chip', { hasText: 'Confirmado' }).waitFor().then(() => true, () => false));
        await page.selectOption('text=Mudar a gravidade', 'medium');
        await page.locator('.log li', { hasText: 'Gravidade mudada de “Alto” para “Médio”' }).waitFor();
        await page.fill('textarea', 'Uma nota');
        await page.click('text=Guardar nota');
        ok('a note goes to its history', await page.locator('.log li', { hasText: 'Nota: Uma nota' }).waitFor().then(() => true, () => false));
        await page.click('text=Repetido de…');
        await page.selectOption('dialog >> text=Bug original', 'bug-pequeno');
        await page.click('dialog >> text=Marcar como repetido');
        ok('it can be a duplicate of another', await page.locator('.facts a', { hasText: 'bug-pequeno' }).waitFor().then(() => true, () => false));
        await page.click('text=Reabrir');
        await page.locator('.facts .chip', { hasText: 'Novo' }).waitFor();
        await menu(page, 'Bugs');
        await page.click('text=Registar um bug');
        await screen(page, 'new-bug', 'Registar um bug');
        await page.fill('text=Título', 'Visto por mim');
        await page.fill('text=O que acontece', 'Acontece isto');
        await page.click('text=Guardar bug');
        ok('one by hand is kept', (await title(page, 'Visto por mim')) === 'Visto por mim');

        /* ---- ideas ------------------------------------------------------------------- */
        await menu(page, 'Ideias');
        await page.locator('.row', { hasText: 'Outra ideia' }).waitFor();
        await screen(page, 'ideas', 'Ideias');
        await page.locator('.board li', { hasText: 'Outra ideia' }).dragTo(page.locator('.column', { hasText: 'Aprovadas' }));
        ok('an idea can be dragged to another column', await page.locator('.column', { hasText: 'Aprovadas (1)' }).locator('.row', { hasText: 'Outra ideia' }).waitFor({ timeout: 5000 }).then(() => true, () => false));
        await page.click('text=Outra ideia');
        await title(page, 'Outra ideia');
        const sources = page.locator('.card', { hasText: 'Em que se baseia' });
        ok('only a real address becomes a link', await sources.locator('a').count() === 1 && await sources.locator('a').getAttribute('href') === 'https://example.com/x');
        await screen(page, 'idea', 'Outra ideia');
        await page.click('.actions >> text=Rejeitar');
        await page.click('dialog >> text=Rejeitar esta ideia >> nth=-1');
        ok('rejecting asks why', await page.locator('dialog').isVisible());
        await page.fill('dialog textarea', 'Já temos parecido');
        await page.click('dialog button.main');
        ok('and keeps the reason', await page.locator('.facts', { hasText: 'Já temos parecido' }).waitFor().then(() => true, () => false));
        await page.goto(`${origin}/admin/#nova-ideia`);
        await screen(page, 'new-idea', 'Registar uma ideia');

    }

    /* ==== changes: from a bug to the site, and back ==== */
    async function changing() {
        const { page, png } = await inside();
        const lastCode = () => fakes.codeIn(fakes.claude.sessions.at(-1).text);
        const text = (name, content) => ({ path: name, op: 'put', mode: '100644', encoding: 'utf-8', content });
        const proposal = (more) => JSON.stringify({
            result: 'ready', title: 'O texto deixa de ficar cortado', summary: `O botão cresce com o texto. ${nasty}`, cause: 'A largura era fixa.', tested: ['O botão em polaco'], notTested: ['No Safari'], revert: 'Reverter.',
            checks: [{ command: 'npm test', exitCode: 0 }], evidence: [{ file: 'evidence/depois.png', note: 'Como ficou' }], baseCommit: fakes.github.refs.get('main'),
            files: [text('timer.js', `const a = 1;\nconst c = '${nasty}';\n`), text('sw.js', 'const EXCLUDED = [];\n')], ...more,
        });
        await page.goto(`${origin}/admin/#bugs/bug-pequeno`);
        await title(page, 'Texto cortado');
        await page.click('text=Corrigir com um agente');
        await title(page, 'Lançar um agente');
        await page.locator('form .btn.main').waitFor();
        ok('from a bug, only agents that change things are offered', await page.locator('form select').first().locator('option').count() === 1 && await page.locator('.btn.main').textContent() === 'Corrigir este bug' && await page.locator('.card a', { hasText: 'Texto cortado' }).isVisible());
        await screen(page, 'new-change', 'Lançar um agente');
        await page.click('form .btn.main');
        await title(page, 'Texto cortado');
        await page.locator('.live').waitFor();
        const builder = lastCode();
        await fakes.tell(builder, { file: { name: 'evidence/depois.png', data: png.toString('base64') } });
        const given = await fakes.tell(builder, { change: proposal(), final: true });
        ok('the proposal is taken', given.status === 200, given.text);
        await page.locator('.btn.main', { hasText: 'Ver a proposta' }).click({ timeout: 8000 });
        await title(page, 'O texto deixa de ficar cortado');
        ok('it says what changes, as text', await page.locator('.diff .is-new', { hasText: '<img src=x' }).isVisible() && await page.locator('.diff .is-old', { hasText: 'const b = 2;' }).isVisible() && await page.locator('.diff img, .text img').count() === 0);
        ok('with what to look at twice, and the proof', await page.locator('.card', { hasText: 'Vê com atenção' }).locator('text=sw.js').isVisible() && await page.locator('.shot img').evaluate(async i => { await i.decode(); return i.naturalWidth > 0; }));
        await screen(page, 'proposal', 'O texto deixa de ficar cortado');
        await page.click('text=Aprovar e abrir o pull request');
        ok('a sensitive file has to be seen first', await page.locator('dialog li', { hasText: 'sw.js' }).isVisible() && fakes.github.pulls.size === 0);
        await page.click('dialog button.main');
        await page.locator('.road').waitFor();
        const [[number, opened]] = fakes.github.pulls, head = fakes.github.refs.get(opened.branch);
        ok('approving opens the pull request, and main stays as it was', opened.state === 'open' && !fakes.github.read('main', 'sw.js') && page.url().endsWith(`#alteracoes/pr-${number}`));
        ok('it cannot be merged before the tests', await page.locator('button', { hasText: 'Fazer o merge' }).isDisabled() && await page.locator('.stops', { hasText: 'ainda não foi testado' }).isVisible());
        fakes.github.tests(head);
        fakes.github.vercel(head, 'success');
        ok('when they pass it shows by itself', await page.locator('.road', { hasText: 'À tua espera' }).waitFor({ timeout: 15000 }).then(() => true, () => false) && await page.locator('button', { hasText: 'Fazer o merge' }).isEnabled());
        ok('with a way to see how it will be', await page.locator('a.btn', { hasText: 'Ver como fica' }).getAttribute('href') === 'https://preview.example.vercel.app/');
        await screen(page, 'pull', 'O texto deixa de ficar cortado');
        fakes.clock.advance(11 * 60 * 1000);
        await page.click('text=Fazer o merge');
        await page.click('dialog button.main');
        await page.locator('dialog h2', { hasText: 'Escreve a password outra vez' }).waitFor();
        ok('merging asks for the password', opened.state === 'open');
        await page.fill('dialog input', fakes.PASSWORD);
        await page.keyboard.press('Enter');
        await page.locator('.road', { hasText: 'A publicar' }).waitFor();
        ok('and then it is in main', !!opened.merged_at && fakes.github.read('main', 'sw.js') === 'const EXCLUDED = [];\n');
        fakes.pages.broken = { '/timer.html': 500 };
        fakes.github.vercel(fakes.github.refs.get('main'), 'success');
        ok('if the site breaks it says what and how to go back', await page.locator('.stops', { hasText: 'Timer: respondeu 500' }).waitFor({ timeout: 15000 }).then(() => true, () => false) && await page.locator('.stops', { hasText: 'Instant Rollback' }).isVisible());
        await screen(page, 'release-problem', 'O texto deixa de ficar cortado');
        fakes.pages.broken = {};
        await page.click('text=Verificar outra vez');
        ok('and when it is well again', await page.locator('.road', { hasText: 'Publicada' }).waitFor().then(() => true, () => false) && (await rtdb.get('coach/_admin/findings/bug-pequeno')).status === 'resolved');
        await page.click('text=Desfazer esta alteração');
        await page.click('dialog button.main');
        await title(page, 'Reverter: O texto');
        ok('undoing it is another pull request', fakes.github.pulls.size === 2 && fakes.github.read('main', 'sw.js') !== null);
        await page.click('text=Fechar sem merge');
        await page.click('dialog button.main');
        ok('which can be closed', await page.locator('.road', { hasText: 'Fechado sem merge' }).waitFor().then(() => true, () => false));

        /* ---- a change the agent has a question about ------------------------------------------- */
        await menu(page, 'Alterações');
        await page.click('text=Pedir uma alteração');
        await title(page, 'Lançar um agente');
        await page.click('form .btn.main');
        ok('a change needs to be described', await page.evaluate(() => document.activeElement.matches('textarea:invalid')));
        await page.fill('textarea', 'Muda o texto do botão');
        await page.click('form .btn.main');
        await title(page, 'Alteração ao site');
        await fakes.tell(lastCode(), { change: proposal({ result: 'question', question: 'Que botão?', files: [], evidence: [], title: 'Que botão é para mudar' }), final: true });
        await page.locator('.btn.main', { hasText: 'Ver a proposta' }).click({ timeout: 8000 });
        await title(page, 'Que botão é para mudar');
        ok('a question is shown as one', await page.locator('.card', { hasText: 'precisa de uma resposta tua' }).locator('text=Que botão?').isVisible() && await page.locator('text=Aprovar e abrir').count() === 0);
        await page.click('text=Responder');
        await page.fill('dialog textarea', 'O de começar');
        await page.click('dialog button.main');
        await title(page, 'Alteração ao site');
        ok('the answer goes with a new try', fakes.claude.sessions.at(-1).text.includes('O de começar'));
        await fakes.tell(lastCode(), { change: proposal({ title: 'Outro texto no botão', evidence: [], files: [text('timer.js', 'const a = 9;\n')] }), final: true });
        await page.locator('.btn.main', { hasText: 'Ver a proposta' }).click({ timeout: 8000 });
        await title(page, 'Outro texto no botão');
        await page.click('text=Rejeitar');
        await page.click('dialog button.main');
        ok('a proposal can be turned down', await page.locator('.facts .chip', { hasText: 'Rejeitada' }).waitFor().then(() => true, () => false));
        fakes.github.open({ branch: 'mine', title: 'Feito à mão' });
        await menu(page, 'Alterações');
        await page.locator('.row', { hasText: 'Feito à mão' }).waitFor();
        ok('the list has what waits, what is open and what came of the rest', await page.locator('.card', { hasText: 'Últimas publicações' }).locator('.chip', { hasText: 'Publicada' }).count() === 1 && await page.locator('.card', { hasText: 'Já decididas' }).locator('.row').count() === 3 && await page.locator('.card', { hasText: 'Nenhuma proposta por decidir' }).isVisible());
        await screen(page, 'changes', 'Alterações');

        /* ---- every bug at once ------------------------------------------------------------------ */
        await rtdb.patch('coach/_admin/findings/bug-pequeno', { status: 'new' });
        await menu(page, 'Bugs');
        await page.click('text=Corrigir todos');
        await title(page, 'Lançar um agente');
        await page.locator('form .btn.main').waitFor();
        ok('all the bugs to fix go to one agent', await page.locator('form .btn.main').textContent() === 'Corrigir estes 2 bugs' && await page.locator('.card .row').count() === 2);
        await screen(page, 'fix-all', 'Lançar um agente');
        await page.click('form .btn.main');
        await title(page, 'Corrigir 2 bugs');
        await fakes.tell(lastCode(), { change: proposal({ title: 'Corrige os bugs do timer', evidence: [], files: [text('timer.js', 'const a = 7;\n')], notFixed: [{ key: 'bug-mau', why: `Não o consegui repetir. ${nasty}` }] }), final: true });
        await page.locator('.btn.main', { hasText: 'Ver a proposta' }).click({ timeout: 8000 });
        await title(page, 'Corrige os bugs do timer');
        ok('the proposal says which it fixes and which it does not', await page.locator('.card', { hasText: 'Os bugs que corrige' }).locator('a').allTextContents().then(t => t.join()) === 'Texto cortado' && await page.locator('.card', { hasText: 'Ficaram por corrigir' }).locator('text=Não o consegui repetir').isVisible());
        await screen(page, 'proposal-all', 'Corrige os bugs do timer');
        await page.click('text=Rejeitar');
        await page.click('dialog button.main, dialog button.bad');
        await page.locator('.facts .chip', { hasText: 'Rejeitada' }).waitFor();
        ok('turned down, they are all back in the list', (await rtdb.get('coach/_admin/findings/bug-pequeno')).status === 'new' && (await rtdb.get('coach/_admin/findings/bug-mau')).status === 'new');

        /* ---- three agents at the same time ------------------------------------------------------ */
        const { stampOf } = require('../api/_lib/stamps.js');
        const cookie = (await page.context().cookies()).map(c => `${c.name}=${c.value}`).join('; ');
        const lines = Array.from({ length: 9 }, (_, i) => `const n${i} = ${i};\n`), code = (n, line) => lines.map((l, i) => (i === n ? line : l)).join('');
        const pageFor = (js) => `<script src="timer.js?v=${stampOf(js)}"></script>\n`;
        fakes.github.push({ 'timer.js': lines.join(''), 'index.html': pageFor(lines.join('')) });
        const waiting = [];
        for (const [name, js] of [['Primeira', code(1, 'one();\n')], ['Segunda', code(5, 'two();\n')], ['Terceira', code(1, 'three();\n')]]) {
            const started = await fakes.call('run-start', { cookie, body: { agent: 'construtor', area: 'site', notes: name, key: `three-at-once-${name}` } });
            const given = await fakes.tell(lastCode(), { change: proposal({ title: `Alteração ${name}`, summary: 'Muda.', evidence: [], files: [text('timer.js', js), text('index.html', pageFor(js))] }), final: true });
            if (started.status !== 200 || given.status !== 200) throw new Error(started.text + given.text);
            waiting.push(started.body.run || started.body.id);
        }
        const opens = [];
        for (const id of waiting) opens.push((await fakes.call('change-approve', { cookie, body: { id } })).body.pr);
        const headOf = (n) => fakes.github.refs.get(fakes.github.pulls.get(n).branch);
        for (const n of opens) { fakes.github.tests(headOf(n)); fakes.github.vercel(headOf(n), 'success'); }
        const [firstHead, secondHead, thirdHead] = opens.map(headOf), sessions = fakes.claude.sessions.length;
        // The second one is open somewhere else while the first goes in.
        const other = await page.context().newPage();
        await other.goto(`${origin}/admin/#alteracoes/pr-${opens[1]}`);
        await other.locator('.road', { hasText: 'À tua espera' }).waitFor();
        await page.goto(`${origin}/admin/#alteracoes/pr-${opens[0]}`);
        await title(page, 'Alteração Primeira');
        await page.locator('.road', { hasText: 'À tua espera' }).waitFor();
        await page.click('text=Fazer o merge');
        const mended = page.waitForResponse('**/api/admin/pulls-mend');
        await page.click('dialog button.main');
        await page.locator('.road', { hasText: 'A publicar' }).waitFor();
        ok('merging one puts it into the others, without being asked', (await (await mended).json()).joined === 1 && headOf(opens[0]) === firstHead && headOf(opens[1]) !== secondHead && fakes.github.read(fakes.github.pulls.get(opens[1]).branch, 'index.html') === pageFor(code(1, 'one();\n').replace(lines[5], 'two();\n')));
        ok('and the one that clashes goes back to an agent', fakes.claude.sessions.length === sessions + 1 && /mexe nas mesmas linhas \(timer\.js\)/.test(fakes.claude.sessions.at(-1).text) && headOf(opens[2]) === thirdHead);
        await other.click('text=Fazer o merge');
        await other.click('dialog button.main');
        ok('a page left open says what changed instead of merging', await other.locator('.stops', { hasText: 'ainda não foi testado' }).waitFor().then(() => true, () => false) && await other.locator('button', { hasText: 'Fazer o merge' }).isDisabled() && fakes.github.pulls.get(opens[1]).state === 'open');
        fakes.github.tests(headOf(opens[1]));
        fakes.github.vercel(headOf(opens[1]), 'success');
        ok('and is ready again by itself', await other.locator('.road', { hasText: 'À tua espera' }).waitFor({ timeout: 15000 }).then(() => true, () => false));
        await page.goto(`${origin}/admin/#alteracoes`);
        await title(page, 'Alterações');
        await page.locator('.row', { hasText: 'Alteração Segunda' }).first().waitFor();
        ok('the list tells them apart', await page.locator('.row', { hasText: 'Alteração Segunda' }).locator('.chip', { hasText: 'Pronto para o merge' }).count() === 1 && await page.locator('.row', { hasText: 'Alteração Terceira' }).locator('.chip', { hasText: 'A ser refeito' }).count() === 1);
        await screen(page, 'three-at-once', 'Alterações');
        await page.locator('.row', { hasText: 'Alteração Terceira' }).first().click();
        await title(page, 'Alteração Terceira');
        ok('the clash is explained, with the agent that is on it', await page.locator('.stops', { hasText: 'Mexe nas mesmas linhas que outra alteração que entrou primeiro (timer.js)' }).isVisible() && await page.locator('text=Pedir ao agente que refaça').count() === 0);
        await screen(page, 'clash', 'Alteração Terceira');
        await page.click('text=Ver o agente');
        ok('one tap away', /#execucoes\//.test(page.url()) && await page.locator('.live').waitFor().then(() => true, () => false));
        // Something went in from outside the panel, with nobody looking: seen on the next visit.
        fakes.github.push({ 'timer.js': code(1, 'one();\n').replace(lines[8], 'outside();\n'), 'index.html': pageFor('outside') });
        const before = headOf(opens[1]);
        const late = other.waitForResponse('**/api/admin/pulls-mend');
        await other.goto('about:blank');
        await other.goto(`${origin}/admin/#alteracoes/pr-${opens[1]}`);
        await late;
        ok('what came in from outside is put in on the next visit', await other.locator('.stops', { hasText: 'ainda não foi testado' }).waitFor({ timeout: 15000 }).then(() => true, () => false) && headOf(opens[1]) !== before && fakes.github.read(fakes.github.pulls.get(opens[1]).branch, 'timer.js').includes('outside();'));
        await other.close();

        /* ---- every proposal that waits, in one pull request ------------------------------------- */
        const rest = code(1, 'one();\n').replace(lines[8], 'outside();\n'), put = (line, by) => rest.replace(lines[line], by);
        for (const [name, files] of [['Quarta', [text('timer.js', put(3, 'four();\n')), text('index.html', pageFor(put(3, 'four();\n')))]], ['Quinta', [text('timer.js', put(6, 'five();\n')), text('api/five.js', 'five();\n')]], ['Sexta', [text('timer.js', put(3, 'six();\n'))]]]) {
            await fakes.call('run-start', { cookie, body: { agent: 'construtor', area: 'site', notes: name, key: `all-in-one-${name}` } });
            const given = await fakes.tell(lastCode(), { change: proposal({ title: `Alteração ${name}`, summary: `Muda a ${name}.`, evidence: [], files, baseCommit: fakes.github.refs.get('main') }), final: true });
            if (given.status !== 200) throw new Error(given.text);
        }
        await page.goto(`${origin}/admin/#alteracoes`);
        const joinThem = page.locator('button', { hasText: 'Juntar todas num só pull request (3)' });
        await joinThem.waitFor();
        await screen(page, 'join-all', 'Alterações');
        await joinThem.focus();
        await page.keyboard.press('Enter');
        const asking = page.locator('dialog', { hasText: 'Juntar 3 propostas' });
        await asking.waitFor();
        ok('it says what goes, and what is sensitive in it', await asking.locator('li').count() === 3 && await asking.locator('text=api/five.js').isVisible());
        await screen(page, 'join-all-ask', 'Alterações', 'dialog *');
        const pullsBefore = fakes.github.pulls.size;
        await asking.locator('button', { hasText: 'Cancelar' }).click();
        await joinThem.waitFor();
        ok('saying no opens nothing', fakes.github.pulls.size === pullsBefore);
        await joinThem.click();
        await page.click('dialog button.main');
        const leftOut = page.locator('dialog', { hasText: 'sem 1 proposta' });
        ok('it says which one did not go along, and why', await leftOut.locator('li', { hasText: 'Alteração Sexta' }).locator('text=timer.js').waitFor().then(() => true, () => false));
        await screen(page, 'join-all-left', 'Alterações', 'dialog *');
        await leftOut.locator('button').click();
        await title(page, 'Junta 2 alterações ao site');
        ok('one pull request has the others', fakes.github.pulls.size === pullsBefore + 1 && await page.locator('.card', { hasText: 'As propostas que junta' }).locator('a').count() === 2);
        await screen(page, 'join-all-pull', 'Junta 2 alterações ao site');

        /* ---- its tests fail, and an agent is asked to put it right ------------------------------- */
        const jointHead = () => fakes.github.refs.get([...fakes.github.pulls.values()].at(-1).branch), failed = jointHead();
        fakes.github.tests(failed, 'failure');
        fakes.github.vercel(failed, 'success');
        await page.reload();
        const askFix = page.locator('button', { hasText: 'Pedir a um agente que corrija' });
        await askFix.waitFor();
        await screen(page, 'join-all-failed', 'Junta 2 alterações ao site');
        await askFix.focus();
        await page.keyboard.press('Enter');
        await page.locator('dialog', { hasText: 'Gasta uma execução do teu plano' }).waitFor();
        await screen(page, 'join-all-fix-ask', 'Junta 2 alterações ao site', 'dialog *');
        await page.click('dialog button.main');
        await title(page, 'Construtor');
        ok('the owner is taken to the agent', /#execucoes\//.test(page.url()) && /Pull request conjunto/.test(fakes.claude.sessions.at(-1).text), page.url());
        const jointPull = `${origin}/admin/#alteracoes/pr-${[...fakes.github.pulls.keys()].at(-1)}`;
        await page.goto(jointPull);
        ok('the pull request says an agent is on it', await page.locator('.stops', { hasText: 'Há um agente a corrigir' }).locator('a', { hasText: 'Ver o agente' }).waitFor().then(() => true, () => false));
        await fakes.tell(lastCode(), { change: proposal({ title: 'Acerta os testes', summary: 'As duas mudavam a mesma contagem.', evidence: [], files: [text('count.js', 'four();\n')], baseCommit: failed }), final: true });
        await page.reload();
        await page.locator('.stops a', { hasText: 'Ver a proposta' }).click();
        await screen(page, 'join-all-fix', 'Acerta os testes');
        await page.locator('button', { hasText: 'Aprovar e juntar ao pull request' }).click();
        await title(page, 'Junta 2 alterações ao site');
        ok('approved, it goes into the same pull request', fakes.github.pulls.size === pullsBefore + 1 && jointHead() !== failed && await page.locator('.card', { hasText: 'As propostas que junta' }).locator('a').count() === 3);
        ok('and there is nothing more to ask', await askFix.count() === 0);
        await page.click('text=Fechar sem merge');
        await page.click('dialog button.main');
        await page.locator('.road', { hasText: 'Fechado sem merge' }).waitFor();
        await page.goto(`${origin}/admin/#alteracoes`);
        ok('closed, they all wait again', await joinThem.waitFor().then(() => true, () => false));
    }

    /* ==== as big as the window, and at work from a phone ==== */
    async function fitting() {
        const { page, png, cookie } = await inside();
        for (const name of ['Revisor de textos', 'Só com o polegar']) await fakes.call('agent-save', { cookie, body: { name, work: 'bugs', area: 'timer', mission: 'Vê se está tudo bem.', tone: 3 } });
        const { rows: team } = (await fakes.call('agents', { method: 'GET', cookie })).body;
        const at = async (width, height, hash) => {
            await page.setViewportSize({ width, height });
            await page.goto(`${origin}/admin/#robots`);
            await page.goto(`${origin}/admin/#${hash}`);
        };
        /** Which of these are not whole in the window; and whether the page can be scrolled down. */
        const outside = (selector) => page.evaluate((s) => {
            const tabs = document.querySelector('#tabs'), foot = tabs.checkVisibility() ? tabs.getBoundingClientRect().top : innerHeight;
            return [...document.querySelectorAll(s)].filter(n => n.checkVisibility()).map(n => [n, n.getBoundingClientRect()])
                .filter(([, r]) => r.top < 0 || r.left < 0 || r.right > innerWidth + 1 || r.bottom > foot + 1 || r.width < 20 || r.height < 20).map(([n, r]) => `${n.className} ${Math.round(r.top)}-${Math.round(r.bottom)}`);
        }, selector);
        const scrolls = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

        /* ---- nobody at work ---------------------------------------------------- */
        await at(1280, 720, 'agentes');
        ok('with nobody at work it shows what was done last', await page.locator('.idle .row', { hasText: 'Timer e estatísticas' }).waitFor().then(() => true, () => false));
        await at(390, 664, 'agentes');
        await page.locator('.member').first().waitFor();
        ok('and on a phone it opens on the agents, ready to start', !(await page.locator('.wall').isVisible()) && await scrolls() <= 0 && !(await outside('.crew')).length, await outside('.crew'));

        /* ---- four at work --------------------------------------------------------- */
        const ids = [];
        for (const [agent, area] of [['bugs', 'timer'], ['ideias', 'site'], ['bugs', 'i18n'], [team.at(-1).id, 'daily']]) {
            ids.push((await fakes.call('run-start', { cookie, body: { agent, area, key: crypto.randomUUID() } })).body.id);
            const code = fakes.codeIn(fakes.claude.sessions.at(-1).text);
            for (let i = 0; i < 12; i++) await fakes.tell(code, { step: `Passo ${i}: estou a ver se as médias, os recordes e as penalizações batem certo.` });
            await fakes.tell(code, { screen: { data: png.toString('base64'), title: 'O timer' } });
            await fakes.tell(code, { term: { command: 'npm test', text: 'ok\n'.repeat(60), code: null, running: true } });
        }
        await page.reload();   // with nobody at work it asks for news less often
        for (const [width, height] of [[1440, 900], [1280, 720], [1200, 800], [1000, 640]]) {
            await at(width, height, 'agentes');
            await page.locator('.station .monitor-screen img').nth(3).waitFor();
            const out = await outside('.station, .station .monitor-screen, .station .round, .crew');
            ok(`${width}×${height}: the four at work and the agents are all in the window, and it does not scroll`, !out.length && await scrolls() <= 0 && await page.locator('.member').count() === 5, { out, scrolls: await scrolls() });
            await at(width, height, 'inicio');
            await page.locator('.station .monitor-screen img').first().waitFor();
            const home = await outside('.figure, .stations, .todo-card');
            ok(`${width}×${height}: so are the numbers, who is at work and what waits on the first screen`, !home.length && (height < 860 || await scrolls() <= 0), { home, scrolls: await scrolls() });
            await at(width, height, `execucoes/${ids[0]}`);
            await page.locator('.live .monitor-screen img').waitFor();
            await page.locator('.timeline li').nth(11).waitFor();
            const run = await outside('.live > *, .strip a, .live .term');
            ok(`${width}×${height}: and one of them alone`, !run.length && await scrolls() <= 0, { run, scrolls: await scrolls() });
        }
        ok('from one, the others are a click away', await page.locator('.strip a').count() === 4 && await page.locator('.strip [aria-current]').count() === 1);
        await at(1280, 500, 'agentes');
        await page.locator('.station').nth(3).waitFor();
        ok('in a window too low for that the page scrolls instead of squeezing them', await scrolls() > 0 && await page.locator('.station').first().evaluate(n => n.offsetHeight > 200));

        /* ---- on a phone ------------------------------------------------------------- */
        for (const [width, height] of [[390, 844], [390, 664], [360, 640]]) {
            await at(width, height, 'agentes');
            await page.locator('.strip button').nth(3).waitFor();
            const last = page.locator('.station').nth(3), inSight = (n) => n.evaluate((node) => new Promise(done => { new IntersectionObserver(([e], o) => { if (e.intersectionRatio > 0.98) { o.disconnect(); done(true); } }, { threshold: [0.98, 1] }).observe(node); setTimeout(() => done(false), 3000); }));
            const out = await outside('.strip button, .stations, .parts');
            ok(`${width}×${height}: the page does not scroll, and there is one button for each at work`, !out.length && await scrolls() <= 0 && await page.locator('.strip button').count() === 4, { out, scrolls: await scrolls() });
            await page.locator('.strip button').nth(3).click();
            ok(`${width}×${height}: each is one tap away`, await inSight(last) && await page.locator('.strip button[aria-current]').count() === 1 && await page.locator('.strip button').nth(3).evaluate(n => n.hasAttribute('aria-current')));
            await page.click('.parts >> text=Equipa (5)');
            ok(`${width}×${height}: and so are the ones that can be started`, await page.locator('.crew').isVisible() && !(await page.locator('.wall').isVisible()) && await scrolls() <= 0);
            await at(width, height, `execucoes/${ids[0]}`);
            await page.locator('.live .monitor-screen img').waitFor();
            const run = await outside('.live > *, .live .monitor-screen, .strip a, .lead .btn, .back');
            ok(`${width}×${height}: a run fits in the window`, !run.length && await scrolls() <= 0, { run, scrolls: await scrolls() });
        }
        ok('two runs of the same agent have different names', new Set(await page.locator('.strip a').allTextContents()).size === 4, await page.locator('.strip a').allTextContents());
        await page.click('.parts >> text=Terminal');
        ok('its parts take turns', await page.locator('.live .term pre').isVisible() && !(await page.locator('.live .timeline').isVisible()) && await page.locator('.parts [aria-pressed="true"]').textContent() === 'Terminal');
        ok('and the terminal is at its end', await page.locator('.live .term pre').evaluate(n => n.scrollHeight > n.clientHeight && n.scrollTop + n.clientHeight >= n.scrollHeight - 2));
        await screen(page, 'run-of-four', 'Bugs em Timer', '.parts button');
        await page.setViewportSize({ width: 390, height: 664 });
        await page.locator('.strip a:not([aria-current])').first().click();
        await page.waitForFunction(was => !location.hash.endsWith(was), ids[0]);
        await page.locator('.live').waitFor();
        await page.click('.back');
        ok('the way back is on the page', (await title(page, 'Agentes')) === 'Agentes' && page.url().endsWith('#agentes'));
        await page.locator('.station').first().waitFor();
        await screen(page, 'agents-four', 'Agentes');
        await page.setViewportSize({ width: 390, height: 664 });
        await page.evaluate(() => { document.querySelector('.agents').old = true; });
        await page.click('#tabs a[href="#agentes"]');
        ok('touching the tab that is open draws it again', await page.waitForFunction(() => { const now = document.querySelector('.agents'); return now && !now.old; }, null, { timeout: 5000 }).then(() => true, () => false));
        for (const [hash, name] of [['lancar', 'Agentes'], ['bugs/bug-pequeno', 'Bugs'], ['nova-ideia', 'Ideias']]) {
            await page.goto(`${origin}/admin/#${hash}`);
            ok(`${hash}: back is to ${name}`, await page.locator('.back', { hasText: name }).waitFor().then(() => true, () => false) && await page.locator('#nav [aria-current]').getAttribute('href') === `#${name.toLowerCase()}`);
        }
        await page.goto(`${origin}/admin/#bugs`);
        await page.locator('.row').first().waitFor();
        ok('a screen of the menu has none', await page.locator('.back').count() === 0);
        ok('the filters wait behind a button', !(await page.getByLabel('Gravidade').isVisible()) && await page.getByLabel('Procurar').isVisible());
        await page.click('text=Filtros');
        ok('and it opens them', await page.getByLabel('Gravidade').isVisible() && await page.locator('.filters-more').getAttribute('aria-expanded') === 'true' && !(await inspect(page)).length, await inspect(page));
        // iOS zooms the page in to a field with smaller letters, and leaves it there.
        await page.click('#more');
        const small = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')].filter(n => parseFloat(getComputedStyle(n).fontSize) < 16).map(n => n.id || n.name));
        ok('no field makes an iPhone zoom in', !small.length, small);
        await page.selectOption('#theme', 'dark');
        ok('the edge of the phone follows the theme', await page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].every(m => m.content === '#070b0a')));

        /* ---- as many as there can be -------------------------------------------------------- */
        const most = (await fakes.call('runs', { method: 'GET', cookie })).body.max;
        while (ids.length < most) {
            ids.push((await fakes.call('run-start', { cookie, body: { agent: 'bugs', area: 'auto', key: crypto.randomUUID() } })).body.id);
            const code = fakes.codeIn(fakes.claude.sessions.at(-1).text);
            await fakes.tell(code, { step: 'Estou a ver se as médias, os recordes e as penalizações batem certo.' });
            await fakes.tell(code, { screen: { data: png.toString('base64'), title: 'O timer' } });
            if (![5, 7, most].includes(ids.length)) continue;
            for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1000, 640]]) {
                await at(width, height, 'agentes');
                await page.locator('.station .monitor-screen img').nth(ids.length - 1).waitFor();
                const out = await outside(height < 800 ? '.wall, .crew' : '.station, .station .monitor-screen, .station .round, .crew');
                const small = await page.locator('.station').evaluateAll(all => all.filter(n => n.offsetHeight < 148 || n.offsetWidth < 180).map(n => `${n.offsetWidth}x${n.offsetHeight}`));
                ok(`${width}×${height}: ${ids.length} at work, ${height < 800 ? 'and only their part scrolls' : 'all in the window'}`, !out.length && !small.length && await scrolls() <= 0, { out, small, scrolls: await scrolls() });
                const end = page.locator('.station').last();
                await end.scrollIntoViewIfNeeded();
                ok(`${width}×${height}: the last of ${ids.length} can be seen whole`, !(await end.evaluate((n) => { const r = n.getBoundingClientRect(), w = n.closest('.stations').getBoundingClientRect(); return r.bottom > w.bottom + 1 || r.top < w.top - 1 || r.right > w.right + 1; })));
                if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `wall-${ids.length}-${width}.png`) });
                await at(width, height, 'inicio');
                await page.locator('.station .monitor-screen img').first().waitFor();
                const home = await outside('.figure, .stations, .todo-card');
                ok(`${width}×${height}: the first screen with ${ids.length}`, !home.length && !(await inspect(page)).length, { home, wrong: await inspect(page) });
                if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `home-${ids.length}-${width}.png`) });
                await at(width, height, `execucoes/${ids.at(-1)}`);
                await page.locator('.live .monitor-screen img').waitFor();
                ok(`${width}×${height}: one of ${ids.length}, and its place among them is in view`, !(await outside('.live > *, .strip [aria-current]')).length && await scrolls() <= 0, await outside('.live > *, .strip [aria-current]'));
                if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `one-of-${ids.length}-${width}.png`) });
            }
            for (const [width, height] of [[768, 1024], [390, 664], [360, 640]]) {
                await at(width, height, 'agentes');
                const tablet = width > 600, buttons = page.locator('.strip button'), all = page.locator('.station');
                await all.nth(ids.length - 1).waitFor({ state: 'attached' });
                if (!tablet) {
                    await buttons.nth(ids.length - 1).click();
                    await page.waitForFunction(() => { const [s, now] = ['.strip', '.strip [aria-current]'].map(q => document.querySelector(q).getBoundingClientRect()); return now.left >= s.left - 1 && now.right <= s.right + 1 && !document.querySelector('.strip [aria-current]').nextElementSibling; }, null, { timeout: 4000 }).then(() => ok(`${width}×${height}: the last of ${ids.length} is at hand`, true), () => ok(`${width}×${height}: the last of ${ids.length} is at hand`, false));
                }
                const wrong = await inspect(page);
                ok(`${width}×${height}: ${ids.length} at work fit, read and can be touched`, !wrong.length && await scrolls() <= 0, { wrong, scrolls: await scrolls() });
                if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `wall-${ids.length}-${width}.png`) });
            }
        }
        ok('there can be more than four', most === 10);
        const extra = await fakes.call('run-start', { cookie, body: { agent: 'bugs', area: 'auto', key: crypto.randomUUID() } });
        ok('one more is refused, saying why', extra.status === 409 && extra.body.error.message.includes('10'), extra.text);
        // All of them without usage at once, which is how it happens.
        for (const { text } of fakes.claude.sessions.slice(-most)) await fakes.tell(fakes.codeIn(text), { pause: { until: Date.now() + 2 * 36e5 } });
        for (const [width, height] of [[1920, 1080], [1440, 900], [1000, 640], [390, 664]]) {
            await at(width, height, 'agentes');
            await page.locator('.station.is-waiting').nth(most - 1).waitFor({ state: 'attached' });
            const cut = await page.locator('.station .begun').evaluateAll(all => all.filter(n => !/^retoma às \d\d:\d\d/.test(n.textContent) || n.clientWidth < 100).map(n => `${n.textContent} in ${n.clientWidth}px`));
            ok(`${width}×${height}: with all of them waiting, each says until when`, !cut.length && await page.locator('.station [aria-label^="Retomar já"]').first().isVisible() && !(await inspect(page)).length, { cut, wrong: await inspect(page) });
            if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `wall-waiting-${width}.png`) });
        }
        for (const id of ids.splice(4)) await fakes.call('run-stop', { cookie, body: { id } });
        for (const id of ids) await fakes.call('run-resume', { cookie, body: { id } });
        // The news of it are over the page for a while; whoever is in a hurry closes them.
        while (await page.locator('.toast').count()) await page.locator('.toast button').first().click();

        /* ---- a decision, while its reasons are read ------------------------------------------- */
        const open = await fakes.call('run-stop', { cookie, body: { id: ids[3] } });
        ok('one is stopped', open.status === 200, open.text);
        await fakes.call('run-start', { cookie, body: { agent: 'construtor', area: 'site', notes: 'Muda o botão', key: crypto.randomUUID() } });
        await fakes.tell(fakes.codeIn(fakes.claude.sessions.at(-1).text), { final: true, change: JSON.stringify({ result: 'ready', title: 'Outro botão', summary: 'Muda.\n'.repeat(60), cause: 'C', tested: ['T'], notTested: [], revert: 'R', checks: [{ command: 'npm test', exitCode: 0 }], baseCommit: fakes.github.refs.get('main'), files: [{ path: 'timer.js', op: 'put', mode: '100644', encoding: 'utf-8', content: 'const a = 9;\n' }] }) });
        await page.goto(`${origin}/admin/#alteracoes`);
        await page.locator('.row', { hasText: 'Outro botão' }).click();
        await page.locator('.decide').waitFor();
        const whole = async () => !(await outside('.decide, .decide .btn')).length;
        const top = await whole();
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        ok('the decision is at hand from the start of a long proposal to its end', top && await whole() && await scrolls() > 600);
        ok('and covers nothing at the end', await page.evaluate(() => { const [last, decide] = [...document.querySelectorAll('#view > div > *')].slice(-2).map(n => n.getBoundingClientRect()); return last.bottom <= decide.top; }));
        await screen(page, 'proposal-long', 'Outro botão');
        await page.context().close();

        /* ---- added to a home screen: signing in happens on the site, and it comes back ------------- */
        fakes.fresh();
        const app = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'pt-PT', viewport: { width: 390, height: 664 } });
        // The site itself asks others for its typeface and its numbers: not here.
        await app.route(url => url.origin !== origin, route => route.abort());
        await app.route('**/api/auth/login', route => route.fulfill({ json: { token: owner(), user: { id: fakes.OWNER, username: 'Ana', name: 'Ana', email: 'ana@example.test', emailVerified: true } } }));
        let account = { status: 200, json: { user: { id: fakes.OWNER, username: 'Ana', name: 'Ana', email: 'ana@example.test', emailVerified: true } } };
        await app.route('**/api/auth/me', route => route.fulfill(account));
        const phone = await app.newPage();
        phone.setDefaultTimeout(8000);
        current = phone;
        await phone.goto(`${origin}/admin/`);
        const manifest = await phone.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
        const icon = await phone.evaluate(async () => { const i = new Image(); i.src = document.querySelector('link[rel="apple-touch-icon"]').href; await i.decode(); return i.naturalWidth; });
        ok('an iPhone finds its own name and picture for it', manifest.short_name === 'CHQ Admin' && manifest.start_url === '/admin/' && icon === 180, { manifest, icon });
        await phone.click('text=Ir para o CubingHQ');
        ok('without an account the site asks for one at once', await phone.locator('#auth-email').waitFor().then(() => true, () => false) && new URL(phone.url()).pathname === '/');
        await phone.fill('#auth-email', 'ana@example.test');
        await phone.fill('#auth-password', 'uma password qualquer');
        await phone.click('#auth-submit-btn');
        ok('and once signed in it goes back to the panel', (await title(phone, 'Entrar no painel')) === 'Entrar no painel' && new URL(phone.url()).pathname === '/admin/', phone.url());
        await enter(phone, fakes.PASSWORD);
        await title(phone, 'Olá, Ana');
        const restored = phone.waitForResponse('**/api/auth/me');
        await phone.goto(`${origin}/`);
        await restored;
        await phone.waitForTimeout(500);
        ok('only that once', new URL(phone.url()).pathname === '/');
        await phone.evaluate(() => { localStorage.clear(); sessionStorage.setItem('chq_return', JSON.stringify({ to: '//example.com/', at: Date.now() })); });
        await phone.reload();
        await phone.waitForTimeout(500);
        ok('and never to another site', !(await phone.locator('#auth-email').isVisible()));
        // An account that is not the owner's: sent back, it would go round for ever.
        await app.clearCookies();
        account = { status: 200, json: { user: { id: 'acct_other', username: 'Rui', name: 'Rui', email: 'rui@example.test', emailVerified: true } } };
        await phone.evaluate(t => { sessionStorage.clear(); localStorage.setItem('chq_auth_token', t); }, fakes.tokenFor('acct_other'));
        await phone.goto(`${origin}/admin/`);
        await title(phone, 'Entrar no painel');
        await enter(phone, fakes.PASSWORD);
        await title(phone, 'Esta conta não tem acesso');
        const known = phone.waitForResponse('**/api/auth/me');
        await phone.click('text=Ir para o CubingHQ');
        await known;
        await phone.waitForTimeout(500);
        ok('nor somebody it does not let in', new URL(phone.url()).pathname === '/' && await phone.evaluate(() => sessionStorage.getItem('chq_return')) === null);
        // The commonest on a phone: the site's session ran out.
        account = { status: 401, json: { error: 'x' } };
        await phone.evaluate(() => localStorage.setItem('chq_auth_token', 'x.y.z'));
        await phone.goto(`${origin}/admin/`);
        await title(phone, 'Entrar no painel');
        await enter(phone, fakes.PASSWORD);
        await title(phone, 'Entra na tua conta');
        await phone.click('text=Ir para o CubingHQ');
        await phone.locator('#auth-email').waitFor();
        await phone.fill('#auth-email', 'ana@example.test');
        await phone.fill('#auth-password', 'uma password qualquer');
        await phone.click('#auth-submit-btn');
        ok('a session that ran out comes back too', (await title(phone, 'Entrar no painel')) === 'Entrar no painel' && new URL(phone.url()).pathname === '/admin/', phone.url());
        await app.close();
    }

    /* ==== the site, what goes wrong and the way out ==== */
    async function watching() {
        const { page, cookie } = await inside();
        await fakes.call('finding-update', { cookie, body: { id: 'bug-pequeno', status: 'resolved' } });

        /* ---- the site ------------------------------------------------------------------------------ */
        const hour = 36e5, today = Date.now();
        await rtdb.set('coach/_errors', { e1: { msg: `TypeError ${nasty}`, src: 'timer.js@12', line: 3, count: 4, first: today - hour, last: today - 1000, pages: ['/timer.html'], stack: 'at x (timer.js:3)' } });
        await rtdb.set('coach/_bugs', { p1: { at: today - hour, reason: 'Não grava', details: nasty, email: 'rita@example.test', context: { page: '/timer.html', browser: 'Safari' }, status: 'open' } });
        await rtdb.set('contact_messages', { m1: { sentAt: today - hour, name: 'Rita', email: 'rita@example.test', subject: 'Olá', message: 'Bom dia' } });
        const visitor = (n) => String(n).padStart(32, '0');
        for (const [n, [country, on]] of [['PT', 'timer'], ['PT', 'timer'], ['AU', 'news'], ['']].entries()) await online.arrive(visitor(n), country, on);
        const daysAgo = (n) => new Date(today - n * 24 * hour).toISOString().slice(0, 10);
        await rtdb.set('coach/_visits', { [daysAgo(0)]: { home: 31, timer: 48, news: 9 }, [daysAgo(3)]: { home: 60, timer: 52, records: 17 }, [daysAgo(20)]: { 'guide-regulations': 400 } });
        await page.goto(`${origin}/admin/#inicio`);
        ok('the first screen says how many are on the site', await page.locator('.figure', { hasText: 'No site agora' }).locator('.figure-value', { hasText: /^4$/ }).waitFor().then(() => true, () => false));
        let asked = 0;
        page.on('request', r => { if (r.url().endsWith('/api/admin/online')) asked++; });
        await menu(page, 'Site');
        await page.locator('.letter').nth(1).waitFor();
        const where = async () => (await page.locator('.online-list li').evaluateAll(all => all.map(li => [...li.firstChild.children].map(n => n.textContent).join(' ')))).join();
        await page.locator('.online-list li').nth(2).waitFor();
        ok('so does this one, and where they are', await page.locator('.online-total').textContent() === '4' && await where() === 'Portugal 2,Austrália 1,País desconhecido 1', await where());
        /** How much of the middle of the globe has the colour of a country with somebody in it. */
        const lit = () => page.locator('.globe canvas').evaluate((c) => {
            const probe = document.createElement('canvas').getContext('2d');
            probe.fillStyle = getComputedStyle(document.querySelector('.ink-lit')).color; probe.fillRect(0, 0, 1, 1);
            const [, green] = probe.getImageData(0, 0, 1, 1).data, side = Math.round(c.width / 4), { data } = c.getContext('2d').getImageData(Math.round(c.width / 2 - side / 2), Math.round(c.height / 2 - side / 2), side, side);
            let n = 0;
            for (let i = 0; i < data.length; i += 4) if (data[i + 1] - data[i] > green / 4) n++;
            return n / (side * side);
        });
        const before = await lit();
        await page.locator('.online-list button', { hasText: 'Austrália' }).click();
        await page.waitForTimeout(1500);
        ok('touching a country turns the globe to it', before < 0.2 && await lit() > 0.5 && await page.locator('.online-list [aria-pressed="true"]').textContent() === 'Austrália1', [before, await lit()]);
        ok('and the globe says it in words', await page.locator('.globe canvas').getAttribute('aria-label') === 'Globo com Portugal: 2, Austrália: 1');
        const barsOf = async (title) => (await page.locator('.card', { hasText: title }).locator('.ranked li').evaluateAll(all => all.map(li => `${li.children[0].textContent} ${li.children[2].textContent}`))).join();
        ok('under it, the pages they are on', await barsOf('Onde estão agora') === 'Timer 2,Notícias 1,Página desconhecida 1', await barsOf('Onde estão agora'));
        ok('and those opened the most, in 7 days', await barsOf('Páginas mais visitadas') === 'Timer 100,Página inicial 91,Recordes 17,Notícias 9', await barsOf('Páginas mais visitadas'));
        const period = page.locator('.card', { hasText: 'Páginas mais visitadas' }).locator('.parts button');
        await period.first().focus();
        await page.keyboard.press('Enter');
        ok('or today, with the keyboard too', await barsOf('Páginas mais visitadas') === 'Timer 48,Página inicial 31,Notícias 9' && await period.first().getAttribute('aria-pressed') === 'true', await barsOf('Páginas mais visitadas'));
        await period.last().click();
        ok('or in 30, which says since when there are numbers', /^Guia: regulamento da WCA 400,/.test(await barsOf('Páginas mais visitadas')) && await page.locator('.card', { hasText: 'Páginas mais visitadas' }).locator('p', { hasText: '617 visitas ao todo. Só há números desde' }).count() === 1);
        await online.leave(visitor(2));
        await online.arrive(visitor(9), 'BR');
        ok('who comes and goes is seen without doing anything', await page.locator('.online-list', { hasText: 'Brasil' }).waitFor().then(() => true, () => false) && await where() === 'Portugal 2,Brasil 1,País desconhecido 1' && await page.locator('.online-list [aria-pressed="true"]').count() === 0, await where());
        ok('it says how the site is', await page.locator('.card', { hasText: 'O site agora' }).locator('.chip', { hasText: 'Funciona' }).count() === 5);
        ok('and what visitors ran into, as text', await page.locator('.errors li').count() === 1 && await page.locator('main .letter img, main .errors img').count() === 0);
        await page.click('.errors summary');
        await screen(page, 'site', 'Site', 'summary');
        await page.locator('.letter', { hasText: 'Não grava' }).locator('button').click();
        ok('a message can be marked as dealt with', await page.locator('details', { hasText: '1 já tratado' }).waitFor().then(() => true, () => false) && (await rtdb.get('coach/_bugs/p1')).status === 'done');
        ok('and the globe is still there, once', await page.locator('.online canvas').count() === 1);
        asked = 0;
        await page.waitForTimeout(5500);
        ok('asked every five seconds, by one alone', asked === 1 || asked === 2, asked);
        await menu(page, 'Definições');
        asked = 0;
        await page.waitForTimeout(5500);
        ok('and not at all from another screen', asked === 0, asked);

        /* ---- going quiet, stopping and the switch ------------------------------------------ */
        await page.goto(`${origin}/admin/#lancar/bugs`);
        await title(page, 'Lançar um agente');
        await page.click('form .btn.main');
        await title(page, 'Bugs em');
        const second = fakes.codeIn(fakes.claude.sessions.at(-1).text);
        fakes.clock.advance(16 * 60 * 1000);
        await page.locator('.chip', { hasText: 'Sem notícias' }).waitFor({ timeout: 8000 });
        ok('one that never spoke says where to look', await page.locator('.notice', { hasText: 'ainda não deu sinal' }).isVisible());
        await screen(page, 'run-quiet', 'Bugs em');
        await menu(page, 'Início');
        ok('and it shows on the first screen', await page.locator('.todo a', { hasText: '1 execução sem notícias' }).waitFor().then(() => true, () => false));
        await page.click('text=1 execução sem notícias');
        await title(page, 'Bugs em');
        await fakes.tell(second, { step: 'O agente começou' });
        await page.locator('.chip', { hasText: 'A decorrer' }).waitFor({ timeout: 8000 });
        ok('when it speaks the warning goes', await page.locator('.notice').count() === 0);
        await page.click('.lead >> text=Parar');
        ok('stopping asks first', await page.evaluate(() => document.activeElement.textContent) === 'Cancelar' && Object.keys(await rtdb.get('coach/_admin/open')).length === 1);
        ok('and the question fits', !(await inspect(page)).length, await inspect(page));
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stop.png') });
        await page.click('dialog button.main');
        ok('and then it stops', await page.locator('.chip', { hasText: 'Parada' }).waitFor({ timeout: 8000 }).then(() => true, () => false) && (await fakes.tell(second, { step: 'x' })).status === 410);

        /* ---- the plan's usage is spent ------------------------------------------------------ */
        fakes.queue.on();
        await page.goto(`${origin}/admin/#lancar/bugs`);
        await title(page, 'Lançar um agente');
        await page.click('form .btn.main');
        await title(page, 'Bugs em');
        const third = fakes.codeIn(fakes.claude.sessions.at(-1).text);
        await fakes.tell(third, { hello: true, step: 'O agente começou' });
        await page.locator('.chip', { hasText: 'A decorrer' }).waitFor();
        ok('one at work can only be stopped', await page.locator('.lead .btn').allTextContents().then(all => all.join()) === 'Parar');
        await fakes.tell(third, { pause: { until: Date.now() + 2 * hour } });
        await page.locator('.chip', { hasText: 'Pendente' }).waitFor();
        const hourOf = new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' });
        const back = hourOf.format((await rtdb.get(`coach/_admin/runs/${third.split('.')[0]}`)).resumeAt);
        ok('without usage it says that it waits, and until when', await page.locator('.notice', { hasText: 'chegou ao limite' }).textContent().then(text => text.includes('Retoma sozinho') && text.includes(back) && !text.includes('deixa o painel aberto')), [back, await page.locator('.notice').allTextContents()]);
        ok('and can be told to go on now', await page.locator('.lead .btn').allTextContents().then(all => all.join()) === 'Retomar já,Parar');
        await screen(page, 'run-waiting', 'Bugs em');
        await page.setViewportSize({ width: 1200, height: 800 });
        ok('the top says so too', await page.locator('#working', { hasText: '1 agente pendente' }).waitFor().then(() => true, () => false), await page.locator('#working').textContent());
        await menu(page, 'Agentes');
        await page.locator('.station .chip', { hasText: 'Pendente' }).waitFor();
        ok('and so does the wall, with the hour', (await page.locator('.station').textContent()).includes(`retoma às ${back}`) && await page.locator('.member', { hasText: 'pendente' }).count() === 1, await page.locator('.station').textContent());
        await screen(page, 'agents-waiting', 'Agentes');
        await page.setViewportSize({ width: 1200, height: 800 });
        fakes.claude.next = () => fakes.claude.problem(429, 'rate_limit_error', 'x');
        await page.click('.station [aria-label^="Retomar já"]');
        ok('asked too early it says that it is still waiting', await page.locator('dialog', { hasText: 'continua no limite' }).waitFor().then(() => true, () => false) && /volta a tentar às/.test(await page.locator('dialog').textContent()));
        await page.click('dialog button');
        await page.click('.station [aria-label^="Retomar já"]');
        ok('asked again, it goes on in a new session', await page.locator('.station .chip', { hasText: 'A arrancar' }).waitFor().then(() => true, () => false) && await page.locator('.station [aria-label^="Retomar já"]').isHidden());
        await fakes.tell(fakes.codeIn(fakes.claude.sessions.at(-1).text), { pause: { until: Date.now() + 30 * hour } });
        await page.locator('.station .chip', { hasText: 'Pendente' }).waitFor();
        ok('on another day it says which', /retoma a \d/.test(await page.locator('.station').textContent()), await page.locator('.station').textContent());
        await fakes.call('run-stop', { cookie, body: { id: third.split('.')[0] } });
        fakes.queue.reset();

        fakes.claude.next = () => fakes.claude.problem(403, 'permission_error', 'x');
        await page.goto(`${origin}/admin/#lancar/bugs`);
        await title(page, 'Lançar um agente');
        await page.setViewportSize({ width: 360, height: 640 });
        await page.click('form .btn.main');
        await page.locator('.problem', { hasText: 'subscrição' }).waitFor();
        ok('on a phone what went wrong is not under the menu', await page.evaluate(() => document.querySelector('.problem').getBoundingClientRect().bottom <= document.querySelector('#tabs').getBoundingClientRect().top));
        ok('when Claude says no the form says why', await page.locator('.problem', { hasText: 'subscrição' }).waitFor().then(() => true, () => false));
        await screen(page, 'run-refused', 'Lançar um agente', 'form .btn.main');
        await menu(page, 'Execuções');
        await page.locator('.row').nth(1).waitFor();
        await screen(page, 'runs', 'Execuções');
        await menu(page, 'Definições');
        ok('letting the agent read reports asks first', await page.click('text=Incluir os reports dos visitantes').then(() => page.locator('dialog', { hasText: 'política de privacidade' }).isVisible()));
        fakes.clock.advance(11 * 60 * 1000);
        await page.click('dialog button.main');
        await page.locator('dialog h2', { hasText: 'Escreve a password outra vez' }).waitFor();
        await page.fill('dialog input', 'errada, mas comprida');
        await page.keyboard.press('Enter');
        ok('and for the password, saying in the dialog when it is wrong', await page.locator('dialog .problem', { hasText: 'Password errada' }).waitFor().then(() => true, () => false) && !((await rtdb.get('coach/_admin/settings')) || {}).visitorReports);
        await page.fill('dialog input', fakes.PASSWORD);
        await page.keyboard.press('Enter');
        ok('and then they go', await page.locator('text=Deixar de incluir').waitFor().then(() => true, () => false));
        await page.click('.actions >> text=Pausar os agentes');
        await page.click('dialog button.main');
        await page.locator('text=Tirar a pausa').waitFor();
        await menu(page, 'Início');
        ok('it says what is new', await page.locator('main li', { hasText: /^1 bug novo$/ }).waitFor().then(() => true, () => false));
        ok('the switch shows on the first screen', await page.locator('.notice', { hasText: 'em pausa' }).waitFor().then(() => true, () => false));
        await screen(page, 'home', 'Olá, Ana');
        // A phone being turned: measured at once, before anything has had the time to be drawn again.
        ok('a chart is never wider than its place', await page.evaluate(() => {
            const plot = document.querySelector('.plot'), was = document.documentElement.scrollWidth;
            plot.style.width = '200px';
            const wide = plot.querySelector('svg').getBoundingClientRect().width;
            plot.style.width = '';
            return wide === 200 && document.documentElement.scrollWidth === was;
        }));
        const chart = page.locator('.chart', { hasText: 'Encontrados e corrigidos' });
        await chart.scrollIntoViewIfNeeded();
        const box = await chart.locator('svg').boundingBox();
        await page.mouse.move(box.x + box.width - 14, box.y + 60);
        ok('pointing at a chart says the numbers', /Encontrados: \d+Corrigidos: 1/.test(await chart.locator('.tip').textContent()), await chart.locator('.tip').textContent());
        await chart.locator('summary').click();
        ok('and they are in a table too', await chart.locator('tbody tr').count() === 14 && await chart.locator('tbody tr').first().locator('td').nth(1).textContent() === '1');
        await page.goto(`${origin}/admin/#lancar/bugs`);
        await page.locator('.notice', { hasText: 'em pausa' }).waitFor();
        ok('and nothing can be started', await page.locator('form .btn.main').isDisabled());

        /* ---- when a screen cannot load ------------------------------------------------------ */
        for (const [hash, name] of [['inicio', 'Olá, Ana'], ['agentes', 'Agentes'], ['alteracoes', 'Alterações'], ['site', 'Site'], ['contas', 'Contas'], ['estatisticas', 'Estatísticas'], ['execucoes', 'Execuções'], ['bugs', 'Bugs'], ['ideias', 'Ideias'], ['definicoes', 'Definições']]) {
            await page.goto(`${origin}/admin/#robots`);
            fakes.db.before = (method, at) => { if (!/sessions/.test(at)) throw new Error('down'); };
            await page.goto(`${origin}/admin/#${hash}`);
            const said = await page.locator('.problem', { hasText: 'A base de dados não respondeu' }).waitFor({ timeout: 5000 }).then(() => true, () => false);
            fakes.db.before = null;
            await page.click('text=Tentar outra vez');
            await page.locator('.problem').waitFor({ state: 'detached' });
            const drawn = await page.locator('main .card, main .row, main .board').first().waitFor().then(() => true, () => false);
            ok(`${name}: says why it could not load, and trying again works`, said && drawn && (await page.locator('h1').textContent()) === name, { said, drawn });
        }
        await page.goto(`${origin}/admin/#bugs/nao-existe`);
        ok('a bug that does not exist says so', await page.locator('.problem', { hasText: 'Esse bug não existe.' }).waitFor().then(() => true, () => false));
        await page.goto(`${origin}/admin/#constructor`);
        ok('an address that is not a screen is the first one', (await title(page, 'Olá, Ana')) === 'Olá, Ana');

        await page.selectOption('#theme', 'light');
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.reload();
        await title(page, 'Olá');
        ok('a chosen theme wins over the system and is remembered', await page.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(242, 245, 243)');

        fakes.db.down = true;
        await page.reload();
        await screen(page, 'error', 'Não consegui abrir o painel');
        fakes.db.down = false;
        await page.click('text=Tentar outra vez');
        ok('and trying again works', (await title(page, 'Olá')).startsWith('Olá'));

        /* ---- the way out ---------------------------------------------------- */
        await menu(page, 'Definições');
        await page.click('text=Terminar todas as sessões');
        ok('ending everything asks first, with the harmless button in focus', await page.evaluate(() => document.activeElement.textContent) === 'Cancelar');
        await page.setViewportSize({ width: 360, height: 800 });
        const wrong = await inspect(page);
        ok('the question fits a phone', !wrong.length, wrong);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'revoke-360.png') });
        await page.keyboard.press('Escape');
        const closed = await page.locator('dialog').waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
        ok('Escape leaves things as they were', closed && !!(await rtdb.get('coach/_admin/sessions')) && await title(page, 'Definições') === 'Definições');
        await page.click('text=Terminar todas as sessões');
        await page.locator('dialog .main').click();
        await title(page, 'Entrar no painel');
        ok('saying yes ends them', await rtdb.get('coach/_admin/sessions') === null && (await page.context().cookies()).length === 0);
        await enter(page, fakes.PASSWORD);
        ok('signing in again goes back to the same screen', (await title(page, 'Definições')) === 'Definições');
        fakes.clock.advance(61 * 60 * 1000);
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        ok('coming back to a session that ran out asks for the password', (await title(page, 'Entrar no painel')) === 'Entrar no painel'
            && await page.locator('.notice', { hasText: 'terminou' }).isVisible());
        await enter(page, fakes.PASSWORD);
        await title(page, 'Definições');
        await page.click('#more');
        await page.click('#logout');
        ok('“Sair” leaves', (await title(page, 'Entrar no painel')) === 'Entrar no painel' && (await page.context().cookies()).length === 0);

        /* ---- the site's service worker -------------------------------------- */
        await page.goto(`${origin}/robots.txt`);
        await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Entrar no painel');
        const kept = await page.evaluate(async () => { const urls = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) urls.push(new URL(r.url).pathname); return { controlled: !!navigator.serviceWorker.controller, urls }; });
        ok('it is in charge of the page and keeps none of it', kept.controlled && !kept.urls.some(u => /^\/(api\/)?admin/.test(u)), kept);

    }

    /* ==== the numbers from Google, and signing in with it ==== */
    async function counting() {
        fakes.fresh();
        const long = 'Maria Antonieta de Vasconcelos e Albuquer', hour = 36e5, ago = (days) => Date.now() - days * 24 * hour;
        await rtdb.patch('accounts', Object.fromEntries(Array.from({ length: 42 }, (_, i) => [`acct_${String(i).padStart(3, '0')}`, {
            name: ['José', nasty.slice(0, 40), long.slice(0, 40), 'quim.zarolho'][i] || `Cuber ${i}`, email: i === 3 ? 'quim.zarolho@example.test' : `segredo${i}@example.test`, password: 'scrypt$x', avatar: 'data:image/png;base64,x',
            createdAt: ago(i * 1.7) - hour, lastLoginAt: ago(i), emailVerified: i % 9 !== 4, wcaId: i % 4 ? null : `2016TEST${String(i).padStart(2, '0')}`,
        }])));
        await rtdb.set('accounts/wca_2019OLDE01', { name: 'Rita Antiga', wcaId: '2019OLDE01', provisional: true, createdAt: ago(200), lastLoginAt: ago(200) });
        const { google } = fakes;
        google.shape = (date) => 1 + Math.sin(Date.parse(date) / 864e5) / 2 + (Date.parse(date) / 864e5 % 7) / 4;
        const secret = process.env.GOOGLE_ADMIN_CLIENT_SECRET;
        process.env.GOOGLE_ADMIN_CLIENT_SECRET = '';
        const page = await open({ token: owner() });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Entrar no painel');
        await enter(page, fakes.PASSWORD);
        await title(page, 'Olá, Ana');

        /* ---- who has an account ------------------------------------------------------ */
        let sent = '';
        page.on('response', async (r) => { if (/api\/admin\/accounts/.test(r.url())) sent = await r.text(); });
        await page.locator('a.figure', { hasText: 'Contas' }).click();
        await page.locator('.rows .row').nth(29).waitFor();
        const names = () => page.locator('.row .row-title').allTextContents();
        ok('the number of accounts leads to them, newest first', (await names()).length === 30 && (await names())[0] === 'José', (await names()).slice(0, 3));
        ok('nobody is known by their address', (await names())[3] === 'Sem nome escolhido' && !/@|segredo|zarolho|scrypt|base64|2016TEST|acct_/.test(sent + await page.locator('#view').innerText()) && sent.length > 1000);
        ok('a name is only text', (await names())[1].startsWith('<img') && await page.locator('main img, .row b').count() === 0);
        await screen(page, 'accounts', 'Contas');
        await page.click('text=Mostrar mais');
        ok('the rest is a touch away', (await names()).length === 45 && !(await page.locator('text=Mostrar mais').isVisible()));
        await page.getByLabel('Procurar por nome').fill('jose');
        ok('a name is found without its accents, as it is typed', (await names()).join() === 'José' && await page.locator('p[aria-live]').textContent() === '1 conta', await names());
        await page.getByLabel('Procurar por nome').fill('ninguém');
        ok('and nobody is said to be nobody', await page.locator('text=Nenhuma conta com estes filtros').isVisible());
        await page.getByLabel('Procurar por nome').fill('');
        await page.getByLabel('Mostrar').selectOption('unconfirmed');
        const waiting = (await names()).length;
        ok('those still to confirm are as many as the number says', waiting === 5 && await page.locator('.row .chip').count() === waiting && await page.locator('.figure', { hasText: 'Por confirmar' }).locator('.figure-value').textContent() === String(waiting), waiting);
        await menu(page, 'Site');
        await menu(page, 'Contas');
        await page.locator('.row .chip').first().waitFor();
        ok('coming back finds what was being looked at', (await names()).length === waiting && await page.getByLabel('Mostrar').inputValue() === 'unconfirmed');

        await menu(page, 'Estatísticas');
        await page.locator('.card', { hasText: 'Ainda não está ligado à Google' }).waitFor();
        await screen(page, 'stats-off', 'Estatísticas');
        await page.click('text=Ligar nas Definições');
        const card = page.locator('.card', { hasText: 'Ligação à Google' });
        await card.locator('.steps > li').nth(3).waitFor();
        ok('the way to connect it is open, with the address to give Google', await card.locator('code.value').textContent() === `${origin}/admin/` && await card.locator('.steps').isVisible() && await card.locator('button', { hasText: 'Ligar à Google' }).count() === 0);
        await screen(page, 'settings-google', 'Definições');
        process.env.GOOGLE_ADMIN_CLIENT_SECRET = secret;
        await page.reload();
        const connect = card.locator('button', { hasText: 'Ligar à Google' });
        await connect.waitFor();

        /* ---- there and back: the browser really leaves for another site ---------- */
        elsewhere = 'https://accounts.google.com/';
        let scopes = [];
        await page.route(`${elsewhere}**`, (route) => {
            const { code, state } = google.agree(route.request().url(), scopes), to = `${origin}/admin/?`;
            const way = (more) => `${to}${new URLSearchParams({ state, ...more })}`.replace(/&/g, '&amp;');
            route.fulfill({ contentType: 'text/html', body: `<title>Google</title><a id="yes" href="${way({ code, scope: 'x' })}">Sim</a> <a id="no" href="${way({ error: 'access_denied' })}">Não</a>` });
        });
        await connect.click();
        await page.click('#no');
        ok('saying no to Google connects nothing, and says so', await page.locator('.problem', { hasText: 'nada foi ligado' }).waitFor().then(() => true, () => false) && !(await rtdb.get('coach/_admin/google')));
        await page.click('text=Tentar outra vez');
        await page.click('text=Ligar nas Definições');
        fakes.clock.advance(11 * 60 * 1000);
        scopes = Object.values(google.SCOPES);
        await connect.click();
        await page.locator('dialog h2', { hasText: 'Escreve a password outra vez' }).waitFor();
        await page.fill('dialog input', fakes.PASSWORD);
        await page.keyboard.press('Enter');
        await page.click('#yes');
        ok('saying yes comes back to the numbers', await page.locator('.figure').nth(4).waitFor().then(() => true, () => false) && await title(page, 'Estatísticas') === 'Estatísticas');
        ok('with nothing of it left in the address', page.url() === `${origin}/admin/#estatisticas`, page.url());
        await page.reload();
        await page.locator('.figure').nth(4).waitFor();
        ok('and opening it again just shows them', await page.locator('.problem').count() === 0 && google.asked.filter(x => x.endsWith('/token')).length === 2);

        /* ---- the numbers ------------------------------------------------------------- */
        const said = async (label) => (await page.locator('.figure', { hasText: label }).first().locator('.figure-value').textContent()).replace(/\s/g, ' ');
        ok('money is written as money', /^\d+,\d\d €$/.test(await said('Hoje')) && /^\d+,\d\d €$/.test(await said('Últimos 28 dias')) && await said('Por pagar') === '12,34 €', [await said('Hoje'), await said('Últimos 28 dias'), await said('Por pagar')]);
        ok('and so is the side of its chart, with cents', (await page.locator('.chart', { hasText: 'Por dia, até ontem' }).locator('svg text').allTextContents()).some(x => /^0,\d+$/.test(x)));
        ok('a page of ours is its path, and leads to it', await page.locator('.listing a', { hasText: '/guides/learn-oll-pll.html?x=1' }).getAttribute('href') === 'https://www.thecubinghq.com/guides/learn-oll-pll.html?x=1');
        ok('what came from outside is only text', await page.locator('main img, main .listing b').count() === 0 && await page.locator('.listing', { hasText: '<img src=x' }).count() === 1 && await page.locator('.listing', { hasText: '<b>oll</b> pll' }).count() === 1);
        ok('both are there on a computer', await page.locator('h2', { hasText: /^AdSense$/ }).isVisible() && await page.locator('h2', { hasText: /^Search Console$/ }).isVisible());
        await screen(page, 'stats', 'Estatísticas');
        for (const scheme of ['light', 'dark']) {
            await page.setViewportSize({ width: 360, height: 800 });
            await page.emulateMedia({ colorScheme: scheme });
            await page.locator('.parts button', { hasText: 'Search Console' }).click();
            ok(`on a phone it is one or the other, ${scheme}`, !(await page.locator('h2', { hasText: /^AdSense$/ }).isVisible()) && await page.locator('h2', { hasText: /^Search Console$/ }).isVisible() && !(await inspect(page)).length, await inspect(page));
            if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `stats-search-360-${scheme}.png`), fullPage: true });
        }
        const period = (n) => page.locator('.parts button', { hasText: `${n} dias` });
        await period(90).click();
        await page.locator('.chart tbody tr').nth(89).waitFor({ state: 'attached' });
        ok('another period changes the numbers and not what was being looked at', await period(90).getAttribute('aria-pressed') === 'true' && await period(28).getAttribute('aria-pressed') === 'false' && await page.locator('h2', { hasText: /^Search Console$/ }).isVisible() && !(await page.locator('h2', { hasText: /^AdSense$/ }).isVisible()));
        ok('and it still fits', !(await inspect(page)).length, await inspect(page));
        await page.setViewportSize({ width: 1200, height: 800 });

        /* ---- when Google says no ------------------------------------------------------- */
        google.next = (url) => url.hostname.startsWith('adsense') && google.problem(403, 'It is disabled.', 'SERVICE_DISABLED');
        await period(7).click();
        await page.locator('.problem', { hasText: 'Falta ativar a AdSense Management API' }).waitFor();
        ok('what fails says why, and the other stays', await page.locator('.figure', { hasText: 'Posição média' }).isVisible() && await page.locator('.figure', { hasText: 'Por pagar' }).count() === 0);
        await screen(page, 'stats-problem', 'Estatísticas', 'h1, .parts button');
        google.next = null;
        for (let i = -1; i < 400; i++) google.quiet.add(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
        Object.assign(google, { sites: [{ domain: 'thecubinghq.com', state: 'GETTING_READY' }], payments: [] });
        fakes.clock.advance(11 * 60 * 1000);
        await period(28).click();
        await page.locator('.chip', { hasText: 'Em análise' }).waitFor();
        ok('a site still waiting for AdSense is zeros and not a failure', /^0,00 €$/.test((await said('Últimos 28 dias'))) && await said('Posição média') === '—');
        await screen(page, 'stats-empty', 'Estatísticas', 'h1, .parts button');

        /* ---- and taking it away ----------------------------------------------------------- */
        await menu(page, 'Definições');
        await card.locator('.chip', { hasText: 'Ligado' }).nth(1).waitFor();
        ok('once connected the way is folded', !(await card.locator('.steps').isVisible()));
        await screen(page, 'settings-google-on', 'Definições');
        await card.locator('button', { hasText: 'Desligar' }).click();
        await page.click('dialog button.main');
        await connect.waitFor();
        ok('disconnecting forgets it here and there', !(await rtdb.get('coach/_admin/google')) && !google.refresh.size);
        ok('and the log has both', await page.locator('.log li', { hasText: 'Ligação à Google feita' }).waitFor().then(() => true, () => false) && await page.locator('.log li', { hasText: 'Ligação à Google desfeita' }).count() === 1);
    }

    try {
        await { looking, changing, watching, fitting, counting }[process.argv[2]]();
        ok('no script errors, no policy violations, nothing asked of another site', !problems.length, problems);
    } catch (err) {
        ok('every step could be taken', false, err.message.split('\n').slice(0, 4).join(' ') + (err.stack.match(/admin_e2e\.js:\d+/) || [''])[0]);
        if (current && SHOTS) await current.screenshot({ path: path.join(SHOTS, 'stuck.png'), fullPage: true }).catch(() => { });
    } finally {
        await browser.close();
        server.close();
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
}

(process.argv[2] ? one() : all()).catch(e => { console.log(e); process.exit(1); });
