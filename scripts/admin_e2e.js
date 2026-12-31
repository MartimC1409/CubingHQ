/* End to end: the admin panel in a real browser, over https, behind the
   headers vercel.json gives it and with the real /api/admin handlers.
   Accounts, database and the agent are made up (scripts/admin_fakes.js);
   nothing reaches the network or uses anybody's plan.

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

(async () => {
    const quiet = console.error;
    console.error = (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : quiet(...args));
    const server = await serve();
    const origin = `https://localhost:${server.address().port}`;
    const browser = await playwright.chromium.launch({ args: ['--ignore-certificate-errors'] });
    const problems = [];
    let current;

    async function open({ width = 1200, colorScheme = 'dark', token } = {}) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'pt-PT', colorScheme, viewport: { width, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
        const page = await ctx.newPage();
        page.setDefaultTimeout(8000);
        current = page;
        page.on('pageerror', e => problems.push(e.message));
        // The browser itself reports every 4xx; those are the point here.
        page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
        page.on('request', r => { if (!r.url().startsWith(origin)) problems.push(`asked for ${r.url()}`); });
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
        await page.click(`nav >> text=${name}`);
        await page.locator('h1', { hasText: name === 'Início' ? /^Olá, / : new RegExp(`^${name}$`) }).waitFor();
    }
    const enter = async (page, password) => { await page.fill('#password', password); await page.keyboard.press('Enter'); };
    const owner = () => fakes.tokenFor(fakes.OWNER);

    try {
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
        ok('without an agent the first screen says where to go', await page.locator('.notice', { hasText: 'ainda não está ligado ao Claude' }).isVisible());

        /* ---- settings: connecting the agent, and the log ------------------------- */
        const lines = {}, now = Date.now();
        const nasty = '<img src=x onerror="document.title=1"><b>x</b>';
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
        await page.click('text=Nova execução');
        await screen(page, 'new-run', 'Nova execução');
        await page.selectOption('text=O que procurar', 'features');
        ok('the button follows what is asked for', await page.locator('.btn.main').textContent() === 'Procurar ideias');
        await page.selectOption('text=O que procurar', 'both');
        await page.selectOption('text=Área', 'timer');
        await page.fill('textarea', 'Vê as médias');
        await page.click('text=Ver o que vai ser enviado');
        ok('it shows what would be sent', (await page.locator('dialog pre').textContent()).includes('Vê as médias'));
        ok('and it fits', !(await inspect(page)).length, await inspect(page));
        await page.click('dialog >> text=Fechar');
        await page.click('form .btn.main');
        await title(page, 'Bugs e ideias em Timer');
        const [session] = fakes.claude.sessions, code = fakes.codeIn(session.text);
        ok('the run opens and is starting', session.text.includes('Vê as médias') && await page.locator('.chip', { hasText: 'A arrancar' }).isVisible());
        ok('with a way to its conversation', await page.locator('a', { hasText: 'Abrir no Claude' }).getAttribute('href') === `https://claude.ai/code/${session.id}`);

        await fakes.tell(code, { step: 'O agente começou' });
        await fakes.tell(code, { step: `Vou correr os testes ${nasty}` });
        ok('what it does shows up by itself', await page.locator('.timeline li', { hasText: 'Vou correr os testes <img src=x' }).waitFor({ timeout: 8000 }).then(() => true, () => false) && await page.locator('.timeline img, .timeline b').count() === 0);
        ok('and that it is under way', await page.locator('.chip', { hasText: 'A decorrer' }).isVisible());
        await fakes.tell(code, { step: 'Encontrei um bug nas médias' });
        await page.locator('.timeline li', { hasText: 'nas médias' }).waitFor({ timeout: 8000 });
        ok('the newest first, each of them once', (await page.locator('.timeline .what').allTextContents()).map(x => x.slice(0, 8)).join() === 'Encontre,Vou corr,O agente');
        await screen(page, 'run-live', 'Bugs e ideias em Timer');

        const example = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/agente-scout.md'), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1]);
        const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
        const bug = example.bugs[0];
        for (const [name, bytes] of [['evidence/ecra.png', png], ['evidence/prova.js', Buffer.from('assert(false)')]]) await fakes.tell(code, { file: { name, data: bytes.toString('base64') } });
        const report = JSON.stringify({ ...example, bugs: [
            { ...bug, key: 'bug-mau', title: `Média errada ${nasty}`, severity: 'high', category: 'security', evidence: [{ type: 'screenshot', file: 'evidence/ecra.png', note: 'O ecrã' }, { type: 'test', file: 'evidence/prova.js', note: 'O teste' }] },
            { ...bug, key: 'bug-pequeno', title: 'Texto cortado', severity: 'low', category: 'visual', visibility: 'public' }, { title: 'Sem nada' },
        ], ideas: [example.ideas[0], { ...example.ideas[0], key: 'outra-ideia', title: 'Outra ideia', evidence: [{ source: 'web', ref: 'javascript:alert(1)', note: 'má' }, { source: 'web', ref: 'https://example.com/x', note: 'boa' }] }] });
        await fakes.tell(code, { report, final: true });
        ok('the end shows up by itself', await page.locator('.chip', { hasText: 'Concluída' }).waitFor({ timeout: 8000 }).then(() => true, () => false));
        await page.locator('.row', { hasText: 'Texto cortado' }).waitFor();
        await fakes.tell(code, { report, final: true });
        ok('delivering again repeats nothing', await page.locator('.row').count() === 4 && Object.keys(await rtdb.get('coach/_admin/findings')).length === 2 && Object.values(await rtdb.get('coach/_admin/findings')).every(b => b.times === 1), await page.locator('.row').allTextContents());
        ok('what was refused is said', await page.locator('.card', { hasText: 'Itens recusados' }).locator('li', { hasText: 'Sem nada' }).isVisible());
        await screen(page, 'run-done', 'Bugs e ideias em Timer');
        await page.click('text=O que o agente foi fazendo');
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
        await page.locator('li', { hasText: 'Outra ideia' }).dragTo(page.locator('.column', { hasText: 'Aprovadas' }));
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

        /* ---- going quiet, stopping and the switch ------------------------------------------ */
        await page.goto(`${origin}/admin/#nova-execucao/bugs`);
        await title(page, 'Nova execução');
        await page.click('form .btn.main');
        await title(page, 'Bugs em');
        const second = fakes.codeIn(fakes.claude.sessions.at(-1).text);
        fakes.clock.advance(16 * 60 * 1000);
        await page.locator('.chip', { hasText: 'Sem notícias' }).waitFor({ timeout: 8000 });
        ok('one that never spoke says where to look', await page.locator('.notice', { hasText: 'ainda não deu sinal' }).isVisible());
        await screen(page, 'run-quiet', 'Bugs em');
        await menu(page, 'Início');
        ok('and it shows on the first screen', await page.locator('main li a', { hasText: '1 execução sem notícias' }).waitFor().then(() => true, () => false));
        await page.click('text=1 execução sem notícias');
        await title(page, 'Bugs em');
        await fakes.tell(second, { step: 'O agente começou' });
        await page.locator('.chip', { hasText: 'A decorrer' }).waitFor({ timeout: 8000 });
        ok('when it speaks the warning goes', await page.locator('.notice').count() === 0);
        await page.click('.actions >> text=Parar');
        ok('stopping asks first', await page.evaluate(() => document.activeElement.textContent) === 'Cancelar' && Object.keys(await rtdb.get('coach/_admin/open')).length === 1);
        ok('and the question fits', !(await inspect(page)).length, await inspect(page));
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stop.png') });
        await page.click('dialog >> text=Parar esta execução >> nth=-1');
        ok('and then it stops', await page.locator('.chip', { hasText: 'Parada' }).waitFor({ timeout: 8000 }).then(() => true, () => false) && (await fakes.tell(second, { step: 'x' })).status === 410);
        fakes.claude.next = () => fakes.claude.problem(429, 'rate_limit_error', 'x', { 'retry-after': '1500' });
        await page.goto(`${origin}/admin/#nova-execucao/bugs`);
        await title(page, 'Nova execução');
        await page.setViewportSize({ width: 360, height: 640 });
        await page.click('form .btn.main');
        await page.locator('.problem', { hasText: 'limite de utilização' }).waitFor();
        ok('on a phone what went wrong is not under the menu', await page.evaluate(() => document.querySelector('.problem').getBoundingClientRect().bottom <= document.querySelector('nav').getBoundingClientRect().top));
        ok('when Claude says no the form says why', await page.locator('.problem', { hasText: 'limite de utilização' }).waitFor().then(() => true, () => false));
        await screen(page, 'run-refused', 'Nova execução', 'form .btn.main');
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
        await page.click('.actions >> text=Pausar o agente');
        await page.click('dialog button.main');
        await page.locator('text=Tirar a pausa').waitFor();
        await menu(page, 'Início');
        ok('it says what is new', await page.locator('main li', { hasText: /^2 bugs novos$/ }).waitFor().then(() => true, () => false));
        ok('the switch shows on the first screen', await page.locator('.notice', { hasText: 'em pausa' }).waitFor().then(() => true, () => false));
        await screen(page, 'home', 'Olá, Ana');
        await page.goto(`${origin}/admin/#nova-execucao/bugs`);
        await page.locator('.notice', { hasText: 'em pausa' }).waitFor();
        ok('and nothing can be started', await page.locator('form .btn.main').isDisabled());

        /* ---- when a screen cannot load ------------------------------------------------------ */
        for (const [hash, name] of [['inicio', 'Olá, Ana'], ['execucoes', 'Execuções'], ['bugs', 'Bugs'], ['ideias', 'Ideias'], ['definicoes', 'Definições']]) {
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
        ok('a chosen theme wins over the system and is remembered', await page.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(244, 247, 245)');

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
        await page.click('#logout');
        ok('“Sair” leaves', (await title(page, 'Entrar no painel')) === 'Entrar no painel' && (await page.context().cookies()).length === 0);

        /* ---- the site's service worker -------------------------------------- */
        await page.goto(`${origin}/robots.txt`);
        await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
        await page.goto(`${origin}/admin/`);
        await title(page, 'Entrar no painel');
        const kept = await page.evaluate(async () => { const urls = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) urls.push(new URL(r.url).pathname); return { controlled: !!navigator.serviceWorker.controller, urls }; });
        ok('it is in charge of the page and keeps none of it', kept.controlled && !kept.urls.some(u => /^\/(api\/)?admin/.test(u)), kept);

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
})().catch(e => { console.log(e); process.exit(1); });
