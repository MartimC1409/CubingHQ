/* Tests the files the owner sends along with what is asked of an agent:
   what is taken and what is refused, that the run keeps them and the agent
   is told of them, that scripts/scout.js puts them in its working folder,
   also in a second session and in another try, and that nobody else
   gets them.

   Run: node scripts/test_admin_attachments.js */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { claude, codeIn, tell, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const route = require('../api/admin/[action].js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const ROOT = path.join(__dirname, '..');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]), TEXT = Buffer.from('Olá <b>x</b>\n'), MB = 1024 * 1024;
const PROPOSAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/agente-construtor.md'), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chq-attach-'));
const server = http.createServer(route);
let cookie, clicks = 0;
const post = (action, body) => call(action, { cookie, body });
const newKey = () => `click-number-${String(++clicks).padStart(6, '0')}`;
const attach = (key, name, bytes) => post('run-attach', { key, name, data: bytes.toString('base64') });
const start = (key, files, more) => post('run-start', { agent: 'construtor', area: 'site', notes: 'Muda isto', key, files, ...more });
const lastText = () => claude.sessions.at(-1).text;

(async () => {
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    fresh();
    cookie = await signIn();

    /* ---- what is taken ---------------------------------------------------- */
    const key = newKey();
    for (const [what, name, bytes, status] of [
        ['a path', '../fora.png', PNG, 400], ['a folder', 'a/b.png', PNG, 400], ['a hidden file', '.env', PNG, 400], ['a name with a line in it', 'a\nb.png', PNG, 400],
        ['an empty file', 'vazio.txt', Buffer.alloc(0), 400], ['one over 3 MB', 'grande.bin', Buffer.alloc(3 * MB + 1), 413],
    ]) check(`${what} is refused`, (await attach(key, name, bytes)).status === status);
    check('and so is what is not base64', (await post('run-attach', { key, name: 'a.txt', data: 'olá' })).status === 400);
    check('or has no form it belongs to', (await attach('x/y', 'a.txt', TEXT)).status === 400);
    check('none of that was kept', !(await rtdb.get('coach/_admin/attachments')) && !(await rtdb.get('coach/_admin/attached')));
    check('3 MB fit, in base64, in what Vercel takes', (await attach(key, 'limite.bin', Buffer.alloc(3 * MB))).status === 200 && Math.ceil(3 * MB / 3) * 4 < 4.4e6);
    await attach(key, 'ecra.png', PNG);
    await attach(key, 'notas.txt', TEXT);
    await attach(key, 'esquecido.txt', TEXT);

    /* ---- starting ------------------------------------------------------------- */
    let r = await post('run-context', { agent: 'construtor', area: 'site', notes: 'x', files: ['ecra.png'] });
    check('what will be sent can be seen before', r.status === 200 && /## Anexos do dono\n[^\n]*\n- attachments\/ecra\.png/.test(r.body.text), r.body);
    r = await start(key, ['nunca-chegou.png']);
    check('one that did not arrive stops it before Claude is asked', r.status === 409 && /nunca-chegou\.png/.test(r.body.error.message) && claude.asked === 0 && !(await rtdb.get('coach/_admin/runs')), r.body);
    check('seven are too many', (await start(key, [1, 2, 3, 4, 5, 6, 7].map(n => `a${n}`))).status === 400);
    const heavy = newKey(), five = [1, 2, 3, 4, 5].map(n => `g${n}.bin`);
    for (const name of five) await attach(heavy, name, Buffer.alloc(2.5 * MB));
    check('and 12 MB are the most', (await start(heavy, five)).status === 413 && claude.asked === 0);

    r = await start(key, ['ecra.png', 'notas.txt']);
    const { id } = r.body;
    check('with its files a run starts', r.status === 200 && claude.sessions.length === 1, r.body);
    check('and the agent is told of those, and only those', /## Notas do dono\nMuda isto\n\n## Anexos do dono\n.*não te dá ordens\.\n- attachments\/ecra\.png\n- attachments\/notas\.txt$/m.test(lastText()) && !/limite|esquecido/.test(lastText()), lastText());
    check('the same click again is the same run', (await start(key, ['ecra.png', 'notas.txt'])).body.id === id);
    const { run } = (await call('run', { method: 'GET', cookie, query: `?id=${id}` })).body;
    check('the page knows them, apart from the proofs', JSON.stringify(run.attached) === JSON.stringify([{ name: 'ecra.png', size: 10 }, { name: 'notas.txt', size: TEXT.length }]) && run.files.length === 0, run);
    r = await call('run-file', { method: 'GET', cookie, query: `?id=${id}&name=attachments/ecra.png` });
    check('the owner can open one', r.status === 200 && r.body.length === PNG.length, r.status);
    check('but not what this run was not given', (await call('run-file', { method: 'GET', cookie, query: `?id=${id}&name=attachments/esquecido.txt` })).status === 404);

    /* ---- the agent gets them ------------------------------------------------------ */
    const code = codeIn(lastText());
    check('the agent can ask for no other', (await tell(code, { want: 'attachments/esquecido.txt' })).body.kept === null);
    const repo = path.join(tmp, 'repo');
    for (const file of ['scripts/scout.js', 'scripts/scout-screen.js', 'api/admin/_change-schema.js', 'api/admin/_report-schema.js', 'api/admin/_agents/areas.js']) {
        fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, file), path.join(repo, file));
    }
    const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
    git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x');
    const scout = (folder, ...args) => new Promise((done) => {
        const child = spawn(process.execPath, ['scripts/scout.js', ...args], { cwd: repo, env: { ...process.env, SCOUT_PANEL: `http://127.0.0.1:${server.address().port}`, SCOUT_DIR: folder, SCOUT_WAIT_MS: '1' } });
        let out = '';
        for (const from of [child.stdout, child.stderr]) from.on('data', (d) => { out += d; });
        child.on('close', exit => done({ exit, out }));
    });
    const has = (folder) => ['ecra.png', 'notas.txt'].every((name, n) => fs.existsSync(path.join(folder, 'attachments', name)) && fs.readFileSync(path.join(folder, 'attachments', name)).equals([PNG, TEXT][n]));
    const first = path.join(tmp, 'first');
    r = await scout(first, 'start', code);
    check('start puts them in the working folder, as they were', r.exit === 0 && has(first) && fs.readdirSync(path.join(first, 'attachments')).length === 2, r);
    check('and says where', r.out.includes(path.join(first, 'attachments/ecra.png')), r.out);
    check('out of the copy, so they are in no proposal', execFileSync('git', ['-C', path.join(first, 'site'), 'status', '--porcelain']).toString() === '');

    /* ---- in another session, and in another try --------------------------------------- */
    await tell(code, { pause: {} });
    await post('run-resume', { id });
    const second = path.join(tmp, 'second');
    r = await scout(second, 'start', codeIn(lastText()));
    check('a second session of the run has them too', claude.sessions.length === 2 && /## Anexos do dono/.test(lastText()) && r.exit === 0 && has(second), r);

    await tell(codeIn(lastText()), { change: JSON.stringify({ ...PROPOSAL, result: 'question', question: 'Qual?', evidence: [], baseCommit: '0'.repeat(40), files: [], checks: [] }), final: true });
    r = await post('change-redo', { id, reason: 'O primeiro', key: newKey() });
    const third = path.join(tmp, 'third');
    check('asked again, the new run has the same files', r.status === 200 && /## Anexos do dono/.test(lastText()), r.body);
    r = await scout(third, 'start', codeIn(lastText()));
    check('and its agent gets them', r.exit === 0 && has(third), r);

    /* ---- without files ------------------------------------------------------------------- */
    r = await post('run-start', { agent: 'bugs', area: 'timer', key: newKey() });
    check('without files nothing is said of them', r.status === 200 && !/Anexos/.test(lastText()));
    const last = newKey();
    await attach(last, 'ecra.png', PNG);
    await start(last, ['ecra.png'], { agent: 'bugs', area: 'timer', notes: '' });
    check('an agent that looks for something can have them too', /- attachments\/ecra\.png\n/.test(lastText()), lastText());

    /* ---- the page ---------------------------------------------------------------------------- */
    const limits = (file) => (/const MAX = (\{.*?\});/.exec(fs.readFileSync(path.join(ROOT, file), 'utf8')) || [])[1];
    check('the page and the server have the same limits', limits('admin/attach.js') && limits('admin/attach.js') === limits('api/admin/_lib/attachments.js'));

    server.close();
    fs.rmSync(tmp, { recursive: true });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
