/* Tests scripts/scout.js as the agent runs it, a process of its own, against
   the real /api/admin handlers over http: the working folder, what it checks
   before sending, asking again when the panel fails, being told to stop,
   what the owner sees while it works, and handing in a change.

   Run: node scripts/test_admin_scout.js */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { claude, github, codeIn, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { codeOf } = require('../api/admin/_lib/runs.js');
const route = require('../api/admin/[action].js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);
const example = (doc) => JSON.parse(fs.readFileSync(path.join(__dirname, '../docs', doc), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1]);
const EXAMPLE = example('agente-scout.md'), PROPOSAL = example('agente-construtor.md');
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
    for (const file of ['scripts/scout.js', 'scripts/scout-screen.js', 'api/admin/_change-schema.js', 'api/admin/_report-schema.js', 'api/admin/_agents/areas.js']) {
        fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
        fs.copyFileSync(path.join(__dirname, '..', file), path.join(repo, file));
    }
    const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
    git('init', '-q');
    git('remote', 'add', 'origin', 'https://github.com/example/example.git');
    fs.writeFileSync(path.join(repo, 'timer.js'), 'const a = 1;\nconst b = 2;\n');
    fs.writeFileSync(path.join(repo, 'old.js'), 'gone\n');
    fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\n.env\n');
    fs.writeFileSync(path.join(repo, 'package.json'), '{"scripts":{"test":"node -e \\"process.exit(require(\'fs\').existsSync(\'fail\') ? 3 : 0)\\""}}\n');
    git('add', '.');
    git('commit', '-qm', 'x');

    let folder;
    const file = (name) => path.join(folder, name);
    const scout = (...args) => new Promise((done) => {
        const child = spawn(process.execPath, ['scripts/scout.js', ...args], { cwd: repo, env: { ...process.env, SCOUT_PANEL: panel, SCOUT_DIR: folder, SCOUT_WAIT_MS: '1', SCOUT_LOOK_MS: '150', SCOUT_SCREEN_MS: '100', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01Abc' } });
        let out = '';
        child.stdout.on('data', d => { out += d; });
        child.stderr.on('data', d => { out += d; });
        child.on('close', code => done({ code, out }));
    });
    const write = (change) => fs.writeFileSync(file('report.json'), typeof change === 'string' ? change : JSON.stringify({ ...EXAMPLE, ...change }));
    let count = 0;
    /** @returns the id of a run, its code, and the owner's cookie */
    async function launched(answer, ask = { agent: 'both', area: 'timer' }) {
        fresh();
        trouble = [];
        folder = path.join(tmp, `work-${++count}`);
        claude.next = answer;
        const cookie = await signIn();
        if (ask.agent === 'both') ask.agent = (await call('agent-save', { cookie, body: { name: 'Os dois', work: 'both', area: 'auto', mission: 'Tudo', tone: 0 } })).body.id;
        const { body } = await call('run-start', { cookie, body: { ...ask, key: `click-number-${String(count).padStart(6, '0')}` } });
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

    /* ---- working where the owner can see ------------------------------------------- */
    ({ id, code, cookie } = await launched());
    await scout('start', code);
    const term = (of) => rtdb.get(`coach/_admin/terms/${of}`);
    fs.writeFileSync(file('site/x.js'), `console.log('\\u001b[32mverde\\u001b[0m'); process.stdout.write('10%\\r90%\\n'); console.log('${code}'); console.log('ghp_' + 'a'.repeat(36)); setTimeout(() => { console.log('fim'); process.exit(4); }, 700);`);
    const working = scout('run', 'node', 'x.js');
    let during = null;
    for (let i = 0; i < 40 && !(during && /verde/.test(during.text)); i++) { await new Promise(done => setTimeout(done, 50)); during = await term(id); }
    check('the owner sees it while it runs', during && during.running === true && during.command === 'node x.js' && /verde/.test(during.text), during);
    r = await working;
    check('the agent sees it all too, and how it ended', r.code === 4 && /verde[\s\S]*fim/.test(r.out), r);
    const after = await term(id);
    check('without colours, half lines, the code or a secret', after.text === 'verde\n90%\n[código]\n[linha escondida: parecia ter um segredo]\nfim' && after.code === 4 && !after.running, after);
    trouble = Array(9).fill(502);
    r = await scout('run', 'echo olá | cat');
    check('a panel that is down does not stop the work', r.code === 0 && /olá/.test(r.out), r);
    trouble = [];
    check('a command that does not exist fails as always', (await scout('run', 'nao-existe-xyz')).code === 127);
    check('no command is said', /Falta o comando/.test((await scout('run')).out));
    check('it runs in the copy', fs.realpathSync((await scout('run', 'pwd')).out.trim()) === fs.realpathSync(file('site')));

    fs.writeFileSync(file('site/browser.js'), `const { chromium } = require('playwright');
        (async () => { const b = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}); const p = await b.newPage({ viewport: { width: 320, height: 240 } }); await p.setContent('<h1>Olá</h1>'); await p.goto('data:text/html,<h1>Ola</h1>'); await new Promise(r => setTimeout(r, 900)); await b.close(); })();`);
    let browser = true;
    try { require('playwright'); } catch (e) { browser = false; }
    if (browser) {
        r = await scout('run', 'node', 'browser.js');
        const shot = Buffer.from(await rtdb.get(`coach/_admin/screens/${id}`) || '', 'base64');
        check('what its browser shows is seen by the owner', r.code === 0 && shot[0] === 0xff && shot[1] === 0xd8 && shot.length > 500 && (await run(id)).screenAt > 1e12, [r, shot.length]);
    } else console.log('(no Playwright here: the browser part was skipped)');
    fs.writeFileSync(file('evidence/a.png'), png);
    check('a picture can be shown by hand', (await scout('screen', file('evidence/a.png'))).code === 0 && (await run(id)).screenTitle === 'a.png');
    check('one that is not there is said', (await scout('screen', file('nada.png'))).code === 1 && (await scout('screen')).code === 1);
    const long = scout('run', 'sleep 20');
    await new Promise(done => setTimeout(done, 400));
    await call('run-stop', { cookie, body: { id } });
    fs.writeFileSync(file('site/y.js'), '');
    const began = Date.now();
    const other = scout('run', 'for i in $(seq 100); do echo $i; sleep 0.1; done');
    r = await other;
    check('when the owner ends the run, what was going is stopped', r.code === 1 && /Para aqui/.test(r.out) && Date.now() - began < 8000, r);
    long.catch(() => { });

    /* ---- a change ------------------------------------------------------------------------ */
    const CHANGE = { agent: 'construtor', area: 'site', notes: 'Muda o b' };
    ({ id, code, cookie } = await launched(undefined, CHANGE));
    r = await scout('start', code);
    check('in a change it is told where to work', /Modo: change/.test(r.out) && /proposal\.json/.test(r.out), r);
    const base = git('rev-parse', 'HEAD');
    // GitHub has the same files as this repository.
    const known = Object.fromEntries(['timer.js', 'old.js', 'package.json', 'scripts/scout.js', '.gitignore'].map(name => [name, fs.readFileSync(path.join(repo, name), 'utf8')]));
    const seed = () => { github.commits.set(base, github.commits.get(github.commit(known, null, 'x'))); github.refs.set('main', base); };
    seed();
    const propose = (more) => fs.writeFileSync(file('proposal.json'), JSON.stringify({ ...PROPOSAL, evidence: [{ file: 'evidence/depois.png', note: 'x' }], ...more }));
    r = await scout('finish');
    check('without a proposal it says so', r.code === 1 && /Não encontrei.*proposal\.json/.test(r.out), r);
    propose();
    r = await scout('finish');
    check('without a change too', r.code === 1 && /nenhum ficheiro alterado/.test(r.out), r);
    fs.writeFileSync(file('site/timer.js'), 'const a = 1;\nconst b = 3;\n');
    fs.rmSync(file('site/old.js'));
    fs.mkdirSync(file('site/img'));
    fs.writeFileSync(file('site/img/novo-1.png'), png);
    fs.writeFileSync(file('site/.env'), 'SEGREDO=1');
    fs.mkdirSync(file('site/node_modules/x'), { recursive: true });
    fs.writeFileSync(file('site/node_modules/x/i.js'), 'x');
    asked.length = 0;
    r = await scout('finish');
    check('without its proofs and without tests it is not taken', r.code === 1 && /depois\.png não existe/.test(r.out) && /Falta correr os testes/.test(r.out) && !asked.length, r);
    fs.writeFileSync(file('evidence/depois.png'), png);
    fs.writeFileSync(file('site/fail'), '');
    check('the exit code of the tests comes through', (await scout('run', 'npm', 'test')).code === 3);
    check('and failing ones are refused', /O npm test falhou/.test((await scout('finish')).out));
    fs.rmSync(file('site/fail'));
    await scout('run', 'npm', 'test');
    fs.appendFileSync(file('site/timer.js'), '// mais\n');
    r = await scout('finish');
    check('and so is what changed after them', r.code === 1 && /mudaram depois do último npm test/.test(r.out), r);
    fs.writeFileSync(file('site/timer.js'), 'const a = 1;\nconst b = 3;\n');
    execFileSync('git', ['-C', file('site'), '-c', 'user.name=x', '-c', 'user.email=x@example.test', '-c', 'commit.gpgsign=false', 'commit', '-qam', 'local'], { stdio: 'ignore' });
    r = await scout('finish');
    check('put back as it was, it is delivered', r.code === 0 && /Entregue: uma alteração em 3 ficheiros/.test(r.out), r);
    const change = await rtdb.get(`coach/_admin/changes/${id}`);
    check('with what is different and nothing else', change.files.map(f => `${f.op} ${f.path}`).sort().join() === 'add img/novo-1.png,change timer.js,delete old.js' && change.baseCommit === base, change.files);
    check('what was run comes along', change.checks.some(c => c.command === 'npm test' && c.exitCode === 0), change.checks);
    check('and the proof', Object.keys((await run(id)).files).length === 1);
    check('nothing in the repository itself changed', git('status', '--porcelain') === '' && git('log', '--oneline').split('\n').length === 1);

    r = await call('change-redo', { cookie, body: { id, reason: 'Usa 4', key: 'click-number-redo-1' } });
    const redone = { id: r.body.run, code: codeOf(r.body.run) };
    folder = path.join(tmp, 'work-redo');
    r = await scout('start', redone.code);
    check('asked to do it again, it has what it made', r.code === 0 && /Proposta anterior/.test(r.out) && fs.readFileSync(file('previous/timer.js'), 'utf8') === 'const a = 1;\nconst b = 3;\n' && fs.readFileSync(file('previous/img/novo-1.png')).equals(png) && fs.readFileSync(file('previous-apagados.txt'), 'utf8') === 'old.js\n', r);
    check('next to the copy, not in it', fs.readFileSync(file('site/timer.js'), 'utf8') === 'const a = 1;\nconst b = 2;\n');
    propose({ result: 'question', question: 'Azul ou verde?', evidence: [] });
    fs.writeFileSync(file('site/timer.js'), 'experiências\n');
    r = await scout('finish');
    check('a question needs no tests and takes no files', r.code === 0 && /uma resposta sem alterações/.test(r.out) && (await rtdb.get(`coach/_admin/changes/${redone.id}`)).status === 'answer', r);

    ({ id, code, cookie } = await launched(undefined, CHANGE));
    seed();
    await scout('start', code);
    fs.mkdirSync(file('site/.github/workflows'), { recursive: true });
    fs.writeFileSync(file('site/.github/workflows/x.yml'), 'x');
    fs.symlinkSync('/etc/passwd', file('site/link'));
    propose({ evidence: [] });
    await scout('run', 'npm', 'test');
    asked.length = 0;
    r = await scout('finish');
    check('what may not be changed is refused before leaving', r.code === 1 && /não pode ser mudada por um agente/.test(r.out) && !asked.length, r);
    fs.rmSync(file('site/.github'), { recursive: true });
    await scout('run', 'npm', 'test');
    r = await scout('finish');
    check('a link to somewhere else is not followed', r.code === 1 && /só ficheiros normais/.test(r.out) && !/root:/.test(r.out), r);

    /* ---- the usage is spent: from one session to the next --------------------------------- */
    /** As Claude Code calls it when a session stops, with its own record of it next to it. */
    const hook = (event, lines = [], dir = folder) => new Promise((done) => {
        const transcript = path.join(tmp, `transcript-${++count}.jsonl`);
        fs.writeFileSync(transcript, `${lines.map(line => JSON.stringify(line)).join('\n')}\n{"half a line`);
        const child = spawn(process.execPath, ['scripts/scout.js', 'hook'], { cwd: repo, env: { ...process.env, SCOUT_PANEL: panel, SCOUT_DIR: dir, SCOUT_WAIT_MS: '1' } });
        let out = '';
        child.stdout.on('data', d => { out += d; });
        child.stderr.on('data', d => { out += d; });
        child.on('close', code => done({ code, out }));
        child.stdin.end(typeof event === 'string' ? event : JSON.stringify({ transcript_path: transcript, ...event }));
    });
    const LIMIT = { hook_event_name: 'StopFailure', error: 'rate_limit', last_assistant_message: "You've hit your 5-hour limit · resets 3pm (UTC)" };
    const until = Math.floor(Date.now() / 1000) + 7200;
    const noted = [{ type: 'user', message: { content: 'x' } }, { type: 'assistant', isApiErrorMessage: true, quotaLimits: { status: 'rejected', resetsAt: until } }];
    const half = async (of) => JSON.parse(await rtdb.get(`coach/_admin/halves/${of}`));
    /** The run goes on in a new session, on another machine. @returns its code */
    const moveOn = async () => {
        const answer = await call('run-resume', { cookie, body: { id } });
        if (answer.status !== 200) throw new Error(answer.text);
        folder = path.join(tmp, `work-${++count}`);
        return codeIn(claude.sessions.at(-1).text);
    };
    await new Promise(done => setTimeout(done, 20));

    ({ id, code, cookie } = await launched(undefined, CHANGE));
    seed();
    await scout('start', code);
    asked.length = 0;
    await scout('step', 'Ainda nada mudou');
    await scout('step', 'E continua');
    check('what did not change is sent once', asked.length === 2 && (await half(id)).files.length === 0);
    fs.writeFileSync(file('site/timer.js'), 'const a = 1;\nconst b = 5; // "ção"\n');
    fs.writeFileSync(file('site/novo.sh'), '#!/bin/sh\n', { mode: 0o755 });
    fs.writeFileSync(file('site/foto.png'), png);
    fs.rmSync(file('site/old.js'));
    await scout('step', 'Mudei o timer');
    check('each step leaves the work as it is', (await half(id)).files.map(f => `${f.op} ${f.path}`).sort().join() === 'delete old.js,put foto.png,put novo.sh,put timer.js', await half(id));
    await scout('run', 'npm', 'test');
    fs.writeFileSync(file('notas.md'), 'Falta ver no telemóvel.\n');
    fs.writeFileSync(file('evidence/antes.png'), png);
    fs.writeFileSync(file('site/enorme.bin'), Buffer.alloc(4 * 1024 * 1024, 1));
    r = await hook(LIMIT, noted);
    let now = await run(id);
    check('when the limit comes the run waits for the hour Claude gave', r.code === 0 && !r.out && now.status === 'waiting' && now.until === until * 1000, [r, now]);
    check('with the notes, the proofs and the work', (await half(id)).words['notas.md'] === 'Falta ver no telemóvel.\n' && Object.keys(now.files).length === 1);
    check('without what is too big, saying so', (await half(id)).left.join() === 'enorme.bin' && (await half(id)).files.length === 4, (await half(id)).left);
    check('and nothing of it is a proposal', !(await rtdb.get('coach/_admin/changes')) && !(await rtdb.get('coach/_admin/drafts')));

    const old = folder, newer = await moveOn();
    r = await scout('start', newer);
    check('the next session has it all back', r.code === 0 && fs.readFileSync(file('site/timer.js'), 'utf8') === 'const a = 1;\nconst b = 5; // "ção"\n' && !fs.existsSync(file('site/old.js')) && fs.readFileSync(file('site/foto.png')).equals(png) && (fs.statSync(file('site/novo.sh')).mode & 0o111) !== 0 && fs.readFileSync(file('evidence/antes.png')).equals(png) && fs.readFileSync(file('notas.md'), 'utf8') === 'Falta ver no telemóvel.\n', r);
    check('and is told what was done and what is missing', /já vinha a meio\. Não recomeces/.test(r.out) && /4 ficheiros mudados/.test(r.out) && /- Mudei o timer/.test(r.out) && !/- O agente começou/.test(r.out) && /grandes: enorme\.bin/.test(r.out) && /evidence\/antes\.png/.test(r.out), r.out);
    fs.writeFileSync(file('proposal.json'), JSON.stringify({ ...PROPOSAL, evidence: [{ file: 'evidence/antes.png', note: 'x' }] }));
    asked.length = 0;
    r = await scout('finish');
    check('the tests it ran still count, and the proofs are not sent again', r.code === 0 && /Entregue/.test(r.out) && asked.length === 1, r);
    check('what it delivers is the whole change', (await rtdb.get(`coach/_admin/changes/${id}`)).files.length === 4);
    const mine = folder;
    folder = old;
    r = await scout('step', 'Ainda aqui estou');
    check('the old session is sent away', r.code === 1 && /continuou noutra sessão/.test(r.out), r);
    check('and may stop', (await hook({ hook_event_name: 'Stop' })).out === '');
    folder = mine;
    asked.length = 0;
    check('after delivering, the limit is nobody\'s business', !(await hook(LIMIT, noted)).out && !(await hook({ hook_event_name: 'Stop' })).out && !asked.length);

    ({ id, code, cookie } = await launched());
    await scout('start', code);
    write({ bugs: [{ ...bug, evidence: proof('evidence/nada.png') }], mode: 'both' });
    r = await hook({ ...LIMIT, last_assistant_message: 'x' });
    check('a report is kept as good as it is, for the owner too', (await run(id)).status === 'waiting' && !(await run(id)).until && /nada\.png/.test(await rtdb.get(`coach/_admin/drafts/${id}`)), r);
    // The site has moved on so much that this commit is not in the new copy.
    await rtdb.set(`coach/_admin/halves/${id}`, JSON.stringify({ ...await half(id), base: 'f'.repeat(40), files: [{ path: 'timer.js', op: 'put', mode: '100644', encoding: 'utf-8', content: 'meu\n' }, { path: '../fora.js', op: 'put', mode: '100644', encoding: 'utf-8', content: 'x' }] }));
    r = await scout('start', await moveOn());
    check('work on a version that is gone is put next to the copy', r.code === 0 && /refaz sobre a versão atual/.test(r.out) && fs.readFileSync(file('previous/timer.js'), 'utf8') === 'meu\n' && fs.readFileSync(file('site/timer.js'), 'utf8') === 'const a = 1;\nconst b = 2;\n' && !fs.existsSync(path.join(tmp, 'fora.js')), r);
    check('with the report', JSON.parse(fs.readFileSync(file('report.json'), 'utf8')).bugs.length === 1);

    ({ id, code, cookie } = await launched());
    for (const content of [`Código: ${code}\nModo: both`, [{ type: 'text', text: 'instruções' }, { type: 'text', text: `Código: ${code}\nModo: both` }]]) {
        await rtdb.patch(`coach/_admin/runs/${id}`, { status: 'starting' });
        await hook(LIMIT, [{ type: 'mode' }, { type: 'user', message: { content } }, noted[1]]);
        check('a session stopped before it began finds the code in the message', (await run(id)).status === 'waiting' && (await run(id)).until === until * 1000, await run(id));
    }
    asked.length = 0;
    for (const lines of [[], [{ type: 'user', message: { content: 'Muda o timer' } }], [{ type: 'user', message: { content: [{ type: 'tool_result', content: `Código: ${code}` }] } }], [{ type: 'assistant', message: { content: `Código: ${code}` } }]]) for (const event of [LIMIT, { hook_event_name: 'Stop' }]) {
        r = await hook(event, lines);
        check('in a session that is not an agent\'s it does nothing', r.code === 0 && !r.out && !asked.length && !fs.existsSync(folder), r);
    }
    for (const event of ['', '{', '[]', 'null']) check(`“${event}” does not trouble it`, (await hook(event)).code === 0);

    await scout('start', code);
    r = await hook({ hook_event_name: 'Stop' });
    check('an agent that stops without delivering is told to go on', JSON.parse(r.out).decision === 'block' && /ainda não foi entregue/.test(JSON.parse(r.out).reason), r);
    check('once', !(await hook({ hook_event_name: 'Stop', stop_hook_active: true })).out);
    // The words of the message, for when Claude Code keeps its record in some other way.
    const inZone = (at, timeZone, options) => new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true, ...options }).format(at).replace(/\s(AM|PM)/, (_, half12) => half12.toLowerCase()).replace(':00', '');
    const soon = (Math.floor(Date.now() / 60000) + 95) * 60000, far = soon + 3 * 24 * 3600 * 1000;
    for (const [said, at] of [[`resets ${inZone(soon, 'UTC')} (UTC)`, soon], [`resets ${inZone(soon, 'America/New_York')} (America/New_York)`, soon], [`resets ${inZone(far, 'Europe/Lisbon', { month: 'short', day: 'numeric' })} (Europe/Lisbon)`, far], ['resets em breve', undefined], ['', undefined]]) {
        await hook({ ...LIMIT, last_assistant_message: `You've hit your weekly limit · ${said}` });
        check(`“${said}” is understood`, (await run(id)).status === 'waiting' && (await run(id)).until === at, [(await run(id)).until, at]);
    }
    trouble = Array(60).fill(502);
    r = await hook(LIMIT, noted);
    check('with the panel down it gives up in silence', r.code === 0 && !r.out, r);
    trouble = [];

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
