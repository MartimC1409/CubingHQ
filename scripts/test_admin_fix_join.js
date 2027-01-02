/* Tests asking an agent to make the tests pass in a pull request of several
   proposals: when it can be asked, what the agent starts from (with the real
   scripts/scout.js, a process of its own), that only its fix is handed in,
   and that an approved fix goes into that same pull request.

   Run: node scripts/test_admin_fix_join.js */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { github, codeIn, tell, claude, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const runs = require('../api/admin/_lib/runs.js');
const route = require('../api/admin/[action].js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chq-fix-join-'));
const server = http.createServer((req, res) => route(req, res));
let cookie, r, clicks = 0;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const click = () => `click-number-${String(++clicks).padStart(6, '0')}`;
const change = (id) => rtdb.get(`coach/_admin/changes/${id}`);
const states = async (ids) => (await Promise.all(ids.map(change))).map(c => c.status).join();
const file = (name, content, more) => ({ path: name, op: 'put', mode: '100644', encoding: 'utf-8', content, ...more });
const headOf = (number) => { const { branch } = github.pulls.get(number); return { branch, sha: github.refs.get(branch) }; };
const pullOf = async (number) => (await get('pull', `?number=${number}`)).body.pull;
const askFix = (number, more) => post('pull-fix', { number, sha: headOf(number).sha, key: click(), ...more });
const lastCode = () => codeIn(claude.sessions.at(-1).text);
const deliver = (code, words) => tell(code, { final: true, change: JSON.stringify({ result: 'ready', title: 'Acerta a contagem', summary: 'As duas mudavam a contagem.', checks: [], ...words }) });

/* ---- a repository of its own, which GitHub has too ------------------------------ */

const repo = path.join(tmp, 'repo');
const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const LONG = Array.from({ length: 12 }, (_, i) => `const n${i} = ${i};\n`);
const withLines = (lines) => LONG.map((line, i) => lines[i] || line).join('');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]);
let known, base;
function makeRepo() {
    for (const name of ['scripts/scout.js', 'scripts/scout-screen.js', 'api/admin/_change-schema.js', 'api/admin/_report-schema.js', 'api/admin/_agents/areas.js']) {
        fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
        fs.copyFileSync(path.join(__dirname, '..', name), path.join(repo, name));
    }
    fs.writeFileSync(path.join(repo, 'timer.js'), LONG.join(''));
    fs.writeFileSync(path.join(repo, 'old.js'), 'gone\n');
    fs.writeFileSync(path.join(repo, 'count.js'), 'module.exports = 2;\n');
    // Fails as soon as both changes are in, until the count says so.
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ scripts: { test: "node -e \"const n = (require('fs').readFileSync('timer.js', 'utf8').match(/mudou/g) || []).length; process.exit(n === 2 && require('./count.js') !== 4 ? 1 : 0)\"" } }));
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'x');
    base = git('rev-parse', 'HEAD');
    known = Object.fromEntries(git('ls-files').split('\n').map(name => [name, fs.readFileSync(path.join(repo, name), 'utf8')]));
}

/** Two approved together, whose tests failed. @returns the number of the pull request and the ids */
async function failing() {
    fresh();
    cookie = await signIn();
    await rtdb.set('coach/_admin/findings', { media: { title: 'A média está errada', status: 'confirmed', severity: 'high', category: 'functional', area: 'timer', visibility: 'public', actual: 'x', steps: ['Abrir'], firstSeen: 1, lastSeen: 1, times: 1 } });
    github.commits.set(base, github.commits.get(github.commit(known, null, 'x')));
    github.refs.set('main', base);
    const ids = [];
    for (const [title, files, about] of [
        ['Mudar um', [file('timer.js', withLines({ 1: '// mudou\n' })), file('img/x.png', PNG.toString('base64'), { encoding: 'base64' })], { item: { kind: 'bug', id: 'media' } }],
        ['Mudar dois', [file('timer.js', withLines({ 8: '// mudou\n' })), { path: 'old.js', op: 'delete' }], { notes: 'Muda' }],
    ]) {
        r = await post('run-start', { agent: 'construtor', area: 'site', key: click(), ...about });
        await tell(lastCode(), { hello: true });
        ids.push(r.body.id);
        r = await deliver(lastCode(), { title, files, baseCommit: base });
        if (r.status !== 200) throw new Error(r.text);
    }
    r = await post('changes-join', { ids });
    if (r.status !== 200) throw new Error(r.text);
    const number = r.body.pr;
    github.tests(headOf(number).sha, 'failure');
    github.vercel(headOf(number).sha, 'success');
    return { number, ids };
}

(async () => {
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    makeRepo();
    let folder = path.join(tmp, 'one');
    const at = (name) => path.join(folder, name);
    const scout = (...args) => new Promise((done) => {
        const child = spawn(process.execPath, ['scripts/scout.js', ...args], { cwd: repo, env: { ...process.env, SCOUT_PANEL: `http://127.0.0.1:${server.address().port}`, SCOUT_DIR: folder, SCOUT_WAIT_MS: '1', SCOUT_LOOK_MS: '150' } });
        let out = '';
        for (const from of [child.stdout, child.stderr]) from.on('data', d => { out += d; });
        child.on('close', code => done({ code, out }));
    });
    const inCopy = (...args) => execFileSync('git', ['-C', at('site'), ...args]).toString();

    /* ---- asking for it --------------------------------------------------------- */
    let { number, ids } = await failing();
    let seen = await pullOf(number);
    check('a joint pull request whose tests failed can be given to an agent', seen.fix && seen.fix.state === 'none' && !seen.ready, seen);
    check('only for the commit on the screen', (await askFix(number, { sha: base })).body.error.code === 'moved' && (await askFix(number, { sha: 'x' })).status === 400 && (await askFix(number, { key: 'x' })).status === 400);
    check('nobody else can ask', (await call('pull-fix', { body: { number } })).status === 401 && (await get('pull-fix')).status === 405);
    const started = claude.asked;
    const twice = await Promise.all([askFix(number), askFix(number)]);
    check('two clicks are one agent', twice.filter(x => x.status === 200).length === 1 && twice.some(x => x.body.error && x.body.error.code === 'taken') && claude.asked === started + 1, twice.map(x => x.body));
    const run = twice.find(x => x.status === 200).body.run;
    seen = await pullOf(number);
    check('the pull request leads to the agent', seen.fix.state === 'working' && seen.fix.run === run, seen.fix);
    check('and nobody can ask again meanwhile', (await askFix(number)).body.error.code === 'taken');
    check('the proposals stay as they were', await states(ids) === 'open,open');
    check('it is in the activity log', (await get('audit')).body.entries.some(e => e.action === 'pull-fix' && e.target === String(number)));
    const { text } = claude.sessions.at(-1);
    check('the message says what it is for', text.includes(`O pull request ${number} junta`) && /- Mudar um\n- Mudar dois/.test(text) && /Corrigir um pull request conjunto/.test(text), text);
    check('and does not tell it to leave those changes alone', !/Outras alterações em curso/.test(text), text);
    check('the instructions it names are there', fs.readFileSync(path.join(__dirname, '../docs/agente-construtor.md'), 'utf8').includes('\n## Corrigir um pull request conjunto\n'));

    /* ---- what the agent starts from -------------------------------------------------- */
    // Too big for one answer: it comes in parts.
    const real = github.route;
    github.route = (...args) => { const answer = real(...args); if (answer && answer.tree && answer.truncated === false) answer.tree.forEach((e) => { e.size = 2e6; }); return answer; };
    const code = lastCode();
    r = await scout('start', code);
    github.route = real;
    const joined = withLines({ 1: '// mudou\n', 8: '// mudou\n' });
    check('its copy has all of them together', r.code === 0 && fs.readFileSync(at('site/timer.js'), 'utf8') === joined && fs.readFileSync(at('site/img/x.png')).equals(PNG) && !fs.existsSync(at('site/old.js')), r);
    check('as they are on GitHub, and nothing counts as its own work yet', inCopy('status', '--porcelain') === '' && inCopy('ls-tree', '-r', '--name-only', 'HEAD').trim().split('\n').join() === [...github.treeOf(headOf(number).sha).keys()].sort().join(), inCopy('status', '--porcelain'));
    check('the tests fail there as they did on GitHub', (await scout('run', 'npm', 'test')).code === 1);
    fs.writeFileSync(at('site/count.js'), 'module.exports = 4;\n');
    r = await scout('start', code);
    check('starting again loses nothing', r.code === 0 && fs.readFileSync(at('site/count.js'), 'utf8') === 'module.exports = 4;\n' && inCopy('diff', '--name-only', 'HEAD').trim() === 'count.js', r);

    /* ---- the plan's usage runs out half way --------------------------------------------- */
    await scout('step', 'A meio');
    await tell(code, { pause: { until: null } });
    await runs.resume(run, true);
    folder = path.join(tmp, 'two');
    r = await scout('start', lastCode());
    check('another session goes on from there', r.code === 0 && /1 ficheiro mudado/.test(r.out) && fs.readFileSync(at('site/timer.js'), 'utf8') === joined && inCopy('diff', '--name-only', 'HEAD').trim() === 'count.js', r);

    /* ---- what it hands in ------------------------------------------------------------------ */
    fs.writeFileSync(at('proposal.json'), JSON.stringify({ result: 'ready', title: 'Acerta a contagem', summary: 'As duas mudavam a contagem.', evidence: [] }));
    check('the tests have to pass, as always', /Corre-o outra vez|Falta correr|npm test falhou/.test((await scout('finish')).out));
    check('with the fix they do', (await scout('run', 'npm', 'test')).code === 0);
    r = await scout('finish');
    check('only the fix is handed in', r.code === 0 && /uma alteração em 1 ficheiro/.test(r.out), r);
    r = await get('change', `?id=${run}`);
    check('and the owner sees only that, next to the pull request', r.body.change.files.map(f => f.path).join() === 'count.js' && r.body.change.status === 'pending' && r.body.change.fixes.pull === number && r.body.diffs[0][0].lines.join() === '-module.exports = 2;,+module.exports = 4;', r.body);
    seen = await pullOf(number);
    check('the pull request leads to it', seen.fix.state === 'ready' && seen.fix.run === run, seen.fix);
    check('it does not go with others into another pull request', (await post('changes-join', { ids: [run, ids[0]] })).body.error.code === 'is_fix' && (await change(run)).status === 'pending');

    /* ---- approving it ------------------------------------------------------------------------- */
    github.push({ 'other.js': 'x\n' });
    await post('pull-update', { number, sha: headOf(number).sha });
    const before = headOf(number).sha;
    r = await post('change-approve', { id: run });
    const now = headOf(number);
    check('the fix goes into the same pull request', r.status === 200 && r.body.pr === number && github.pulls.size === 1 && github.commits.get(now.sha).parents.join() === before && github.read(now.branch, 'count.js') === 'module.exports = 4;\n', r.body);
    check('with all that was there, and what came meanwhile', github.read(now.branch, 'timer.js') === joined && github.read(now.branch, 'other.js') === 'x\n' && !github.treeOf(now.sha).has('old.js'));
    seen = await pullOf(number);
    check('the tests run again, with nothing left to ask', seen.tests === 'missing' && seen.fix === null && seen.changes.map(c => c.id).join() === [...ids, run].join(), seen);
    check('a second click does nothing', (await post('change-approve', { id: run })).status === 409 && headOf(number).sha === now.sha);
    github.tests(now.sha);
    github.vercel(now.sha, 'success');
    r = await post('pull-merge', { number, sha: now.sha });
    check('one merge and all are in', r.status === 200 && await states([...ids, run]) === 'merged,merged,merged' && github.read('main', 'count.js') === 'module.exports = 4;\n', r.body);
    github.vercel(github.refs.get('main'), 'success');
    await get('pulls');
    check('and the bug is solved', (await rtdb.get('coach/_admin/findings/media')).status === 'resolved');

    /* ---- when it does not go that way ------------------------------------------------------------ */
    const fixed = async (words) => { const { run: id } = (await askFix(number)).body, sent = await deliver(lastCode(), { baseCommit: headOf(number).sha, files: [file('count.js', 'module.exports = 4;\n')], ...words }); return { id, sent }; };
    ({ number, ids } = await failing());
    let one = await fixed({ baseCommit: base });
    check('a change made on something else is refused', one.sent.status === 422 && /baseCommit/.test(one.sent.body.error.message), one.sent.body);
    await post('run-stop', { id: one.id });
    check('an agent that was stopped can be asked again', (await pullOf(number)).fix.state === 'none');
    one = await fixed();
    await post('change-reject', { id: one.id });
    check('after a no too, and the proposals are as they were', (await pullOf(number)).fix.state === 'none' && await states(ids) === 'open,open');

    one = await fixed({ result: 'question', title: 'Dúvida', question: 'Qual das duas?', files: [] });
    check('it may ask the owner', (await pullOf(number)).fix.state === 'ready' && (await change(one.id)).status === 'answer');
    r = await post('change-redo', { id: one.id, key: click(), reason: 'A primeira' });
    seen = await pullOf(number);
    check('and goes on with the answer, on the same pull request', r.status === 200 && seen.fix.state === 'working' && seen.fix.run === r.body.run && /Pull request conjunto/.test(claude.sessions.at(-1).text) && /A primeira/.test(claude.sessions.at(-1).text), [r.body, seen.fix]);
    r = await tell(lastCode(), { hello: true });
    check('starting from it again', r.body.joint && r.body.joint.commit === headOf(number).sha, r.body);
    await deliver(lastCode(), { baseCommit: headOf(number).sha, files: [file('count.js', 'module.exports = 3;\n')] });
    await post('change-approve', { id: seen.fix.run });
    github.tests(headOf(number).sha, 'failure');
    check('if it still fails, it can be asked once more', (await pullOf(number)).fix.state === 'none');
    await post('pull-close', { number });
    check('closed without a merge, the proposals wait again and the fix is over', await states([...ids, seen.fix.run]) === 'pending,pending,closed');

    ({ number, ids } = await failing());
    one = await fixed();
    await post('pull-close', { number });
    r = await post('change-approve', { id: one.id });
    check('a fix for a pull request that was closed goes nowhere, and says so', r.status === 409 && r.body.error.code === 'not_open' && (await change(one.id)).status === 'pending' && /já não está aberto/.test((await change(one.id)).error), r.body);
    ({ number } = await failing());
    one = await fixed();
    const { branch, sha } = headOf(number);
    github.refs.set(branch, github.commit({ 'count.js': 'module.exports = 9;\n' }, sha, 'x'));
    r = await post('change-approve', { id: one.id });
    check('one that no longer fits is not forced in', r.status === 409 && r.body.error.code === 'clash' && github.read(branch, 'count.js') === 'module.exports = 9;\n', r.body);

    // Cut short on the way: trying again ends with one commit.
    for (const [verb, where, how] of [['POST', /^\/git\/trees$/, 'before'], ['POST', /^\/git\/commits$/, 'after'], ['PATCH', /^\/git\/refs\//, 'before'], ['PATCH', /^\/git\/refs\//, 'after']]) {
        ({ number } = await failing());
        one = await fixed();
        const first = headOf(number).sha;
        let cut = false;
        github.route = (...args) => {
            const hit = !cut && args[0] === verb && where.test(args[1]);
            if (hit) cut = true;
            const answer = hit && how === 'before' ? null : real(...args);
            if (hit) throw new TypeError('fetch failed');
            return answer;
        };
        r = await post('change-approve', { id: one.id });
        github.route = real;
        check(`no answer ${how} ${verb} ${where.source} leaves it waiting`, cut && r.status === 502 && (await change(one.id)).status === 'pending', r.body);
        r = await post('change-approve', { id: one.id });
        check('and trying again finishes it', r.status === 200 && (await change(one.id)).status === 'open' && github.commits.get(headOf(number).sha).parents.join() === first && (await pullOf(number)).changes.length === 3, r.body);
    }

    /* ---- where it does not apply ------------------------------------------------------------------------ */
    ({ number, ids } = await failing());
    github.tests(headOf(number).sha);
    check('not while the tests pass', (await pullOf(number)).fix === null && (await askFix(number)).body.error.code === 'no_fix');
    await post('pull-close', { number });
    check('not when it is closed', (await askFix(number)).body.error.code === 'not_open');
    const alone = (await post('change-approve', { id: ids[1] })).body.pr;
    github.tests(headOf(alone).sha, 'failure');
    check('one proposal alone goes back to its own agent, as before', (await pullOf(alone)).fix === null && (await askFix(alone)).body.error.code === 'no_fix');
})().catch((e) => { fail++; console.error(e); }).finally(() => {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
});
