/* Tests scripts/scout.js as the agent runs it, a process of its own, against
   the real /api/admin handlers over http: the working folder, what it checks
   before sending, asking again when the panel fails, and being told to stop.

   Run: node scripts/test_admin_scout.js */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { claude, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { codeOf } = require('../api/admin/_lib/runs.js');
const route = require('../api/admin/[action].js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);
const EXAMPLE = JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/agente-scout.md'), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chq-scout-'));
const asked = [];
/** Answers the next requests with these statuses instead; 0 hangs up. */
let trouble = [];

const server = http.createServer((req, res) => {
    asked.push(req.url);
    if (trouble.length) {
        const status = trouble.shift();
        if (!status) return req.socket.destroy();
        res.statusCode = status;
        return res.end('<html>');
    }
    route(req, res);
});

(async () => {
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const panel = `http://127.0.0.1:${server.address().port}`;
    // A small repository with only what the program needs, as if just cloned.
    const repo = path.join(tmp, 'repo');
    for (const file of ['scripts/scout.js', 'api/admin/_report-schema.js', 'api/admin/_agents/areas.js']) {
        fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
        fs.copyFileSync(path.join(__dirname, '..', file), path.join(repo, file));
    }
    const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
    git('init', '-q');
    git('remote', 'add', 'origin', 'https://github.com/example/example.git');
    git('add', '.');
    git('commit', '-qm', 'x');

    let folder;
    const file = (name) => path.join(folder, name);
    const scout = (...args) => new Promise((done) => {
        const child = spawn(process.execPath, ['scripts/scout.js', ...args], { cwd: repo, env: { ...process.env, SCOUT_PANEL: panel, SCOUT_DIR: folder, SCOUT_WAIT_MS: '1', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01Abc' } });
        let out = '';
        child.stdout.on('data', d => { out += d; });
        child.stderr.on('data', d => { out += d; });
        child.on('close', code => done({ code, out }));
    });
    const write = (change) => fs.writeFileSync(file('report.json'), typeof change === 'string' ? change : JSON.stringify({ ...EXAMPLE, ...change }));
    let count = 0;
    /** @returns the id of a run, its code, and the owner's cookie */
    async function launched(answer) {
        fresh();
        trouble = [];
        folder = path.join(tmp, `work-${++count}`);
        claude.next = answer;
        const cookie = await signIn();
        const { body } = await call('run-start', { cookie, body: { mode: 'both', area: 'timer', key: `click-number-${String(count).padStart(6, '0')}` } });
        return { id: body.id, code: codeOf(body.id), cookie };
    }
    const run = (id) => rtdb.get(`coach/_admin/runs/${id}`);

    /* ---- beginning --------------------------------------------------------- */
    let { id, code, cookie } = await launched();
    let r = await scout('step', 'cedo demais');
    check('nothing works before start', r.code === 1 && /Falta começar/.test(r.out) && !asked.length, r);
    for (const args of [[], ['toString'], ['start'], ['start', 'x'], ['start', code.slice(5)]]) check(`“${args.join(' ').slice(0, 20)}” is refused without asking`, (await scout(...args)).code === 1 && !asked.length);
    r = await scout('start', `${code.slice(0, -3)}xxx`);
    check('a wrong code stops there', r.code === 1 && /código desta execução não é válido/.test(r.out) && !fs.existsSync(folder) && asked.length === 1, r);
    r = await scout('start', code);
    check('the right one gets going', r.code === 0 && /Modo: both\. Área: timer/.test(r.out), r);
    check('the panel knows', (await run(id)).status === 'running' && (await run(id)).session === claude.sessions[0].id);
    check('there is a copy of the repository', fs.existsSync(file('site/scripts/scout.js')) && fs.existsSync(file('evidence')));
    check('that knows no other', execFileSync('git', ['-C', file('site'), 'remote']).toString() === '');
    check('and the repository itself is as it was', git('remote') === 'origin' && git('status', '--porcelain') === '');
    check('the code is only for this user to read', (fs.statSync(file('run.json')).mode & 0o777) === 0o600);
    check('starting twice does no harm', (await scout('start', code)).code === 0);

    /* ---- saying what it does ------------------------------------------------- */
    await scout('step', 'A ver', 'as médias', 'x'.repeat(400));
    const steps = Object.values(await rtdb.get(`coach/_admin/steps/${id}`)).map(s => s.text);
    check('a step arrives, cut to size', steps.at(-1).startsWith('A ver as médias xxx') && steps.at(-1).length === 300, steps);
    check('an empty one is refused', (await scout('step', ' ')).code === 1);

    /* ---- the report -------------------------------------------------------------- */
    r = await scout('save');
    check('without a report it says so', r.code === 1 && /Não encontrei/.test(r.out), r);
    write('{');
    r = await scout('save');
    check('a broken one too', r.code === 1 && /não é um JSON válido/.test(r.out), r);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
    const bug = EXAMPLE.bugs[0];
    const proof = (name) => [{ type: 'screenshot', file: name, note: 'x' }];
    fs.writeFileSync(file('evidence/ok.png'), png);
    fs.writeFileSync(file('evidence/vazio.txt'), '');
    fs.writeFileSync(file('evidence/enorme.txt'), Buffer.alloc(1.5 * 1024 * 1024 + 1, 'a'));
    fs.writeFileSync(file('solto.txt'), 'x');
    for (const [what, change, said] of [
        ['a proof that is not there', { bugs: [{ ...bug, evidence: proof('evidence/nada.png') }] }, /nada\.png não existe/], ['an empty proof', { bugs: [{ ...bug, evidence: proof('evidence/vazio.txt') }] }, /vazio\.txt não existe ou está vazia/],
        ['a proof that is too big', { bugs: [{ ...bug, evidence: proof('evidence/enorme.txt') }] }, /mais de 1,5 MB/], ['a proof somewhere else', { bugs: [{ ...bug, evidence: proof('solto.txt') }] }, /tem de estar em evidence/],
        ['a bug without proof', { bugs: [{ ...bug, evidence: [] }] }, /falta uma prova/], ['a bug without a title', { bugs: [{}] }, /Não tem título/], ['a gravity that does not exist', { bugs: [{ ...bug, severity: 'urgente' }] }, /gravidade/],
        ['no commit', { bugs: [], baseCommit: 'main' }, /baseCommit/], ['no summary', { bugs: [], summary: '' }, /summary/],
    ]) {
        write(change);
        asked.length = 0;
        r = await scout('finish');
        check(`${what}: nothing is delivered, and it says why`, r.code === 1 && said.test(r.out) && /Nada foi entregue/.test(r.out) && !asked.length, r);
    }
    check('the run goes on', (await run(id)).status === 'running');

    write({ bugs: [{ ...bug, evidence: proof('evidence/ok.png') }, { ...bug, key: 'por-acabar', evidence: proof('evidence/nada.png') }] });
    r = await scout('save');
    check('saving takes what is unfinished, with a warning', r.code === 0 && /Por corrigir/.test(r.out) && /Ainda não está entregue/.test(r.out), r);
    check('nothing shows up in the panel yet', !(await rtdb.get('coach/_admin/findings')) && Object.keys((await run(id)).files).length === 1);
    asked.length = 0;
    await scout('save');
    check('a proof is not sent twice', asked.length === 1, asked);
    fs.writeFileSync(file('evidence/ok.png'), Buffer.concat([png, png]));
    asked.length = 0;
    await scout('save');
    check('unless it changed', asked.length === 2 && Object.values((await run(id)).files)[0].size === 20, asked);

    write({ bugs: [{ ...bug, evidence: proof('evidence/ok.png') }], summary: 'a'.repeat(1300) });
    trouble = [0, 503, 500, 429];
    r = await scout('finish');
    check('it keeps asking while the panel fails', r.code === 0 && /Entregue: 1 bugs, 1 ideias/.test(r.out) && !trouble.length, r);
    check('and says what was shortened', /cortado aos 1200/.test(r.out), r.out);
    check('it is done', (await run(id)).status === 'done' && Object.keys(await rtdb.get('coach/_admin/findings')).length === 1);
    r = await call('run-file', { method: 'GET', cookie, query: `?id=${id}&name=evidence/ok.png` });
    check('and the owner can open the proof', r.status === 200 && r.body.length === 20);
    check('delivering again changes nothing', (await scout('finish')).code === 0 && Object.values(await rtdb.get('coach/_admin/findings'))[0].times === 1);

    /* ---- the owner ends it --------------------------------------------------------- */
    ({ id, code, cookie } = await launched());
    await scout('start', code);
    write({ bugs: [] });
    await call('run-stop', { cookie, body: { id } });
    for (const args of [['step', 'x'], ['save'], ['finish'], ['start', code]]) {
        r = await scout(...args);
        check(`${args[0]} is told to stop`, r.code === 1 && /deu esta execução por terminada\. Para aqui/.test(r.out), r);
    }

    /* ---- a panel that is not there ----------------------------------------------------- */
    ({ id, code } = await launched(() => { throw new TypeError('fetch failed'); }));
    check('when the answer of Claude got lost, the panel learns the session from it', !(await run(id)).session && (await scout('start', code)).code === 0 && (await run(id)).session === 'session_01Abc', await run(id));
    trouble = Array(9).fill(502);
    asked.length = 0;
    r = await scout('start', code);
    check('it gives up in the end, and says so', r.code === 1 && /não respondeu depois de 6 tentativas/.test(r.out) && asked.length === 6, r);
    check('no output ever shows the code', !r.out.includes(code.split('.')[1]));
})().catch((e) => { fail++; console.error(e); }).finally(() => {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
});
