/* Tests the way of a change from an agent's proposal to the site: what may
   be proposed, the pull request the panel opens, what has to be true to
   merge it, what is watched afterwards and how it is undone. GitHub is a
   fake (scripts/admin_fakes.js) that refuses what the real one refuses.

   Run: node scripts/test_admin_changes.js */
'use strict';

const { claude, github, pages, codeIn, tell, clock, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { diff, newLines } = require('../api/admin/_lib/diff.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
const logged = [];
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? logged.push(args.join(' ')) : log(...args)))(console.error);

const MINUTE = 60 * 1000;
let cookie, clicks = 0;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const click = () => `click-number-${String(++clicks).padStart(6, '0')}`;
const file = (path, content, more) => ({ path, op: 'put', mode: '100644', encoding: 'utf-8', content, ...more });
const NEW_TIMER = 'const a = 1;\nconst b = 3;\n';
const proposal = (more) => JSON.stringify({
    result: 'ready', title: 'Corrigir a média de 5', summary: 'A média passa a contar o segundo DNF.', cause: 'Faltava uma condição.', tested: ['A média com dois DNF'], notTested: ['Ligação Bluetooth'],
    revert: 'Reverter este pull request.', evidence: [], baseCommit: github.refs.get('main'), files: [file('timer.js', NEW_TIMER)], checks: [{ command: 'npm test', exitCode: 0 }], ...more,
});
const item = (kind, id) => rtdb.get(`coach/_admin/${kind === 'bug' ? 'findings' : 'ideas'}/${id}`);
const change = (id) => rtdb.get(`coach/_admin/changes/${id}`);
const bug = (more) => ({ title: 'A média está errada', status: 'confirmed', severity: 'high', category: 'functional', area: 'timer', visibility: 'public', actual: 'Dá um tempo', steps: ['Abrir'], firstSeen: 1, lastSeen: 1, times: 1, ...more });

async function ready() {
    fresh();
    logged.length = 0;
    cookie = await signIn();
    await rtdb.set('coach/_admin/findings', { media: bug(), segredo: bug({ title: 'Falha privada XYZ', visibility: 'private', category: 'security' }) });
}
const start = (more) => post('run-start', { agent: 'construtor', area: 'site', notes: 'Muda a cor do botão', key: click(), ...more });
/** A change run whose agent has said hello. */
async function running(more) {
    const r = await start(more);
    if (r.status !== 200) throw new Error(r.text);
    const code = codeIn(claude.sessions.at(-1).text);
    await tell(code, { step: 'O agente começou', hello: true });
    return [r.body.id, code];
}
/** The same, up to a proposal waiting for the owner. */
async function proposed(words, more) {
    const [id, code] = await running(more);
    const r = await tell(code, { change: proposal(words), final: true });
    if (r.status !== 200) throw new Error(r.text);
    return id;
}
const about = { item: { kind: 'bug', id: 'media' }, notes: '' };
/** The same, up to a pull request whose tests passed. */
async function opened(words, more, confirmed) {
    const id = await proposed(words, more);
    const r = await post('change-approve', { id, confirmed });
    if (r.status !== 200) throw new Error(r.text);
    const { branch } = github.pulls.get(r.body.pr), sha = github.refs.get(branch);
    github.tests(sha);
    github.vercel(sha, 'success');
    return { id, number: r.body.pr, sha, branch };
}
const writes = () => github.asked.filter(a => !a.startsWith('GET'));

(async () => {
    /* ---- comparing two versions --------------------------------------------- */
    const text = (n, more = {}) => Array.from({ length: n }, (_, i) => more[i + 1] ?? `line ${i + 1}`).join('\n') + '\n';
    let d = diff(text(20), text(20, { 10: 'other' }));
    check('one changed line is one out and one in, with three around', d.added === 1 && d.removed === 1 && d.hunks.length === 1 && d.hunks[0].a === 7 && d.hunks[0].b === 7
        && d.hunks[0].lines.join('|') === ' line 7| line 8| line 9|-line 10|+other| line 11| line 12| line 13', d);
    check('two far apart are two parts', diff(text(60), text(60, { 5: 'x', 50: 'y' })).hunks.length === 2);
    check('a new file is all in', diff('', 'a\nb').added === 2 && diff('', 'a\nb').removed === 0);
    check('a changed line ending counts', diff('a\r\n', 'a\n').added === 1);
    check('only new version numbers are said to be that', diff('x?v=0a1b2c3d\n', 'x?v=99999999\n').versionsOnly && !diff('x?v=0a1b2c3d\n', 'y?v=99999999\n').versionsOnly);
    check('what is new is what was not there', newLines('a\nb\n', 'b\nc\na\n') === 'c\n');

    /* ---- starting ------------------------------------------------------------- */
    await ready();
    delete process.env.GITHUB_ADMIN_TOKEN;
    let r = await start();
    check('without GitHub connected no change is asked for', r.status === 409 && r.body.error.code === 'no_github' && claude.asked === 0, r.body);
    r = await get('pulls');
    check('and the page says so', r.status === 200 && r.body.connection === 'missing' && !github.asked.length, r.body);
    process.env.GITHUB_ADMIN_TOKEN = 'ghp_aClassicTokenThatOpensEverything01';
    check('a token for everything will not do', (await get('pulls')).body.connection === 'invalid' && !github.asked.length);
    await ready();
    check('a change needs something to change', (await start({ notes: '' })).status === 400);
    check('or one that exists', (await start({ ...about, item: { kind: 'bug', id: 'nada' } })).status === 404);
    for (const bad of [{ kind: 'x', id: 'media' }, { kind: 'bug', id: '../media' }, 'media', []]) check(`${JSON.stringify(bad)} is not one`, (await start({ ...about, item: bad })).status === 400);
    check('an agent that only looks changes nothing', (await start({ agent: 'bugs', area: 'timer', item: about.item })).status === 400);
    check('nothing was started by any of it', claude.asked === 0);

    let [id, code] = await running(about);
    check('it is told what the bug is', /^Modo: change/m.test(claude.sessions[0].text) && claude.sessions[0].text.includes('A média está errada') && /<pedido>[\s\S]*Key: media[\s\S]*<\/pedido>/.test(claude.sessions[0].text));
    check('nothing secret goes along', ![github.TOKEN, claude.TOKEN, process.env.ADMIN_SESSION_SECRET].some(x => claude.sessions[0].text.includes(x)));
    check('the bug is in progress', (await item('bug', 'media')).status === 'in_progress');
    r = await start(about);
    check('two agents do not take the same bug', r.status === 409 && r.body.error.code === 'taken', r.body);
    const [one, two] = await Promise.all([start({ ...about, item: { kind: 'bug', id: 'segredo' } }), start({ ...about, item: { kind: 'bug', id: 'segredo' } })]);
    check('not even at the same time', [one, two].filter(x => x.status === 200).length === 1, [one.body, two.body]);
    r = await post('run-stop', { id });
    check('stopped with nothing, the bug goes back', r.body.run.status === 'stopped' && (await item('bug', 'media')).status === 'confirmed' && !(await change(id)));
    claude.next = () => claude.problem(403, 'permission_error', 'x', {});
    await start(about);
    check('and also when Claude says no', (await item('bug', 'media')).status === 'confirmed');
    claude.next = () => claude.problem(429, 'rate_limit_error', 'x', {});
    r = await start(about);
    check('waiting for usage it is still being dealt with', (await item('bug', 'media')).status === 'in_progress' && (await start(about)).body.error.code === 'taken');
    await post('run-stop', { id: r.body.id });
    check('until the owner gives up on it', (await item('bug', 'media')).status === 'confirmed');
    check('a bug that is private says so to the agent', /Privado: sim/.test(claude.sessions[1].text));

    /* ---- what may be proposed ---------------------------------------------------- */
    await ready();
    [id, code] = await running(about);
    const base = github.refs.get('main');
    const PRIVATE_KEY = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
    for (const [what, more, says] of [
        ['a workflow', { files: [file('.github/workflows/x.yml', 'x')] }, /não pode ser mudada/], ['its own settings', { files: [file('.claude/settings.json', '{}')] }, /não pode ser mudada/], ['generated data', { files: [file('data/meta.json', '{"a":1}\n')] }, /não pode ser mudada/],
        ['a way around by capitals', { files: [file('.GitHub/workflows/x.yml', 'x')] }, /não pode ser mudada/], ['an .env', { files: [file('api/.env.local', 'x')] }, /não pode ser mudada/], ['dependencies', { files: [file('node_modules/x/index.js', 'x')] }, /não pode ser mudada/],
        ['a path out of the repository', { files: [file('../x.js', 'x')] }, /não serve/], ['an absolute one', { files: [file('/etc/x', 'x')] }, /não serve/], ['a symbolic link', { files: [file('x', 'y', { mode: '120000' })] }, /só ficheiros normais/],
        ['a submodule', { files: [file('x', 'y', { mode: '160000' })] }, /só ficheiros normais/], ['the same file twice', { files: [file('a.js', 'x'), file('A.js', 'y')] }, /mais do que uma vez/], ['no files', { files: [] }, /nenhum ficheiro/],
        ['files that did not change', { files: [file('timer.js', github.read('main', 'timer.js'))] }, /iguais aos que já estão/], ['deleting what is not there', { files: [{ path: 'nada.js', op: 'delete' }] }, /não existe em main/],
        ['a key in a file', { files: [file('x.js', PRIVATE_KEY)] }, /parece ter um segredo/], ['a token in the words', { summary: github.TOKEN }, /segredo ou um email/], ['an email in the words', { summary: 'Falar com ana@example.test' }, /segredo ou um email/],
        ['a commit that is not in main', { baseCommit: 'a'.repeat(40) }, /histórico de main/], ['a short commit', { baseCommit: base.slice(0, 8) }, /40 caracteres/], ['no title', { title: '' }, /title/], ['an endless title', { title: 'a'.repeat(91) }, /title/],
        ['a made up result', { result: 'perfect' }, /result/], ['words with files', { result: 'question', question: 'O quê?' }, /Só uma proposta/], ['a question that asks nothing', { result: 'question', files: [] }, /question/],
        ['a proof from elsewhere', { evidence: [{ file: 'timer.js' }] }, /evidence/], ['too much', { files: [file('x.js', 'a'.repeat(3 * 1024 * 1024))] }, /3 MB/],
        ['too many files', { files: Array.from({ length: 201 }, (_, i) => file(`x${i}.js`, 'x')) }, /o máximo é 200/],
    ]) {
        r = await tell(code, { change: proposal(more), final: true });
        check(`${what} is refused, and it says why`, r.status === 422 && r.body.error.code === 'bad_change' && says.test(r.body.error.message), r.body);
    }
    check('and the run goes on', (await rtdb.get(`coach/_admin/runs/${id}`)).status === 'running' && !(await change(id)));
    github.trees.get(github.commits.get(github.push({ link: 'timer.js' })).tree).get('link').mode = '120000';
    r = await tell(code, { change: proposal({ files: [file('link', 'x')] }), final: true });
    check('a link that is in main is not written over', r.status === 422 && /não é um ficheiro normal/.test(r.body.error.message), r.body);
    check('a report is not a change', (await tell(code, { report: '{}', final: true })).status === 400);
    check('nor is something that is not text', (await tell(code, { change: {}, final: true })).status === 400);
    check('a secret that was already public does not stop a change next to it', await (async () => {
        github.push({ 'pub.js': `const k = '${PRIVATE_KEY}';\n` });
        return (await tell(code, { change: proposal({ files: [file('pub.js', `const k = '${PRIVATE_KEY}';\nconst b = 1;\n`)] }) })).status === 200;
    })());
    check('looking at a proposal writes nothing to GitHub', !writes().length, writes());

    /* ---- the proposal --------------------------------------------------------------- */
    await ready();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]);
    const PACKAGE = github.read('main', 'package.json');
    [id, code] = await running(about);
    github.push({ 'other.js': 'x\n' });
    const text1 = proposal({
        baseCommit: base === github.refs.get('main') ? base : github.commits.get(github.refs.get('main')).parents[0],
        files: [file('timer.js', NEW_TIMER), file('novo.js', 'novo\n', { mode: '100755' }), { path: 'old.js', op: 'delete' }, file('img/x.png', png.toString('base64'), { encoding: 'base64' }), file('index.html', github.read('main', 'index.html').replace('11111111', '22222222')),
            file('package.json', PACKAGE.replace('test_b.js"', 'test_b.js && node scripts/test_c.js"')), file('api/x.js', 'x\n')],
    });
    r = await tell(code, { change: text1 });
    check('it can be tried without delivering', r.status === 200 && !(await change(id)), r.body);
    const thrice = await Promise.all([1, 2, 3].map(() => tell(code, { change: text1, final: true })));
    check('delivered three times at once it is there once', thrice.some(x => x.status === 200) && Object.keys(await rtdb.get('coach/_admin/changes')).length === 1, thrice.map(x => x.body));
    check('and the run is done', (await rtdb.get(`coach/_admin/runs/${id}`)).status === 'done');
    r = await get('change', `?id=${id}`);
    const files = Object.fromEntries((r.body.change.files || []).map((f, n) => [f.path, { ...f, hunks: r.body.diffs[n] }]));
    check('each file says what happened to it', files['timer.js'].op === 'change' && files['novo.js'].op === 'add' && files['old.js'].op === 'delete' && files['img/x.png'].binary && files['index.html'].versionsOnly, files);
    check('with its lines', files['timer.js'].hunks[0].lines.join('|') === ' const a = 1;|-const b = 2;|+const b = 3;' && files['old.js'].removed === 1);
    check('the server is marked, a new test in the chain is not', files['api/x.js'].sensitive && !files['package.json'].sensitive && !files['timer.js'].sensitive && !(r.body.change.warnings || []).length, r.body.change.warnings);
    check('nothing internal reaches the page', !/"(claim|opening)"/.test(r.text) && !r.text.includes(github.TOKEN));
    check('the bug stays in progress and knows it', (await item('bug', 'media')).status === 'in_progress' && (await item('bug', 'media')).change === id);
    check('it is counted as waiting', (await get('live')).body.waiting === 1);
    check('it is in the list', (await get('changes')).body.rows[0].files === 7 && (await get('changes')).body.rows[0].status === 'pending');
    check('and in the news', Object.values(await rtdb.get('coach/_admin/feed')).some(f => f.what === 'change-ready' && f.to === `alteracoes/${id}`));

    const warned = async (packageJson) => { const x = await proposed({ files: [file('package.json', packageJson)] }); return change(x); };
    await ready();
    let w = await warned(PACKAGE.replace(' && node scripts/test_b.js', ''));
    check('taking a test out is said out loud', w.files[0].sensitive && /Deixa de correr um teste: node scripts\/test_b\.js/.test(w.warnings[0]), w);
    github.push({ 'scripts/test_a.js': 'x\n' });
    w = await change(await proposed({ files: [{ path: 'scripts/test_a.js', op: 'delete' }] }));
    check('and so is deleting one', w.warnings.join() === 'Apaga um teste: scripts/test_a.js.', w);
    w = await warned(PACKAGE.replace('"name": "x"', '"name": "x", "dependencies": { "evil": "1" }'));
    check('and so is a new dependency', w.files[0].sensitive && /mais do que a lista de testes/.test(w.warnings[0]), w);

    /* ---- approving --------------------------------------------------------------------- */
    await ready();
    id = await proposed({ files: [file('api/x.js', 'x\n')] });
    r = await post('change-approve', { id });
    check('a sensitive one asks to be confirmed', r.status === 409 && r.body.error.code === 'sensitive' && !writes().length && (await change(id)).status === 'pending', r.body);
    check('with a yes that is one', (await post('change-approve', { id, confirmed: 'yes' })).status === 400);
    check('and then it goes', (await post('change-approve', { id, confirmed: true })).status === 200);

    await ready();
    const mainBefore = github.refs.get('main');
    id = await proposed({}, about);
    github.push({ 'timer.js': 'const a = 1;\nconst b = 2;\nconst c = 9;\n' });
    const mainNow = github.refs.get('main');
    r = await post('change-approve', { id });
    const pr = github.pulls.get(r.body.pr);
    check('approving opens a pull request', r.status === 200 && pr.title === 'Corrigir a média de 5' && pr.base === 'main' && /^agent\/corrigir-a-media-de-5-[0-9a-f]{8}$/.test(pr.branch), pr);
    check('with one commit on what the agent worked on', github.commits.get(github.refs.get(pr.branch)).parents.join() === mainBefore);
    check('and exactly its files', github.read(pr.branch, 'timer.js') === NEW_TIMER && github.read(pr.branch, 'index.html') === github.read('main', 'index.html'));
    check('main was not touched', github.refs.get('main') === mainNow && !writes().some(a => /PATCH \/git|merge/.test(a)));
    check('it explains itself', /## O que muda/.test(pr.body) && /`npm test` passou/.test(pr.body) && /## O que não foi testado/.test(pr.body) && /## Como voltar atrás/.test(pr.body), pr.body);
    check('the bug is in review', (await item('bug', 'media')).status === 'in_review');
    check('approving again does nothing', (await post('change-approve', { id })).status === 409 && github.pulls.size === 1);
    check('nor can it be turned down now', (await post('change-reject', { id })).status === 409);
    check('a bug with a pull request is not started again', (await start(about)).body.error.code === 'taken');

    await ready();
    id = await proposed({ summary: 'Reforça uma validação.' }, { item: { kind: 'bug', id: 'segredo' }, notes: '' });
    r = await post('change-approve', { id });
    const secret = JSON.stringify([...github.pulls.values()]) + JSON.stringify([...github.commits.values()]);
    check('a private bug is not named on GitHub', r.status === 200 && !/segredo|XYZ/.test(secret), secret);

    await ready();
    id = await proposed();
    const both = await Promise.all([post('change-approve', { id }), post('change-approve', { id })]);
    check('two clicks are one pull request', both.filter(x => x.status === 200).length === 1 && github.pulls.size === 1, both.map(x => x.body));

    // Cut short at every step on the way: trying again ends with one branch and one pull request.
    for (const [at, how] of [['/git/trees', 'before'], ['/git/commits', 'before'], ['/git/refs', 'before'], ['/git/refs', 'after'], ['/pulls', 'before'], ['/pulls', 'after']]) {
        await ready();
        id = await proposed();
        let cut = false;
        github.next = async (method, path) => {
            if (cut || method !== 'POST' || path !== at) return undefined;
            cut = true;
            if (how === 'after') github.lost = true;
            else throw new TypeError('fetch failed');
        };
        const real = github.route;
        github.route = (...args) => { const answer = real(...args); if (github.lost) { github.lost = false; throw new TypeError('fetch failed'); } return answer; };
        r = await post('change-approve', { id });
        check(`no answer ${how} ${at} is said`, r.status === 502 && (await change(id)).status === 'pending' && /GitHub não respondeu/.test((await change(id)).error), r.body);
        r = await post('change-approve', { id });
        github.route = real;
        check('and trying again finishes it', r.status === 200 && github.pulls.size === 1 && [...github.refs.keys()].length === 2 && !(await change(id)).error, [r.body, [...github.refs.keys()]]);
    }
    await ready();
    id = await proposed();
    await rtdb.patch(`coach/_admin/changes/${id}`, { status: 'opening', opening: Date.now(), claim: 'somebody' });
    check('while somebody is at it, it waits', (await post('change-approve', { id })).body.error.code === 'busy');
    r = await get('change', `?id=${id}`);
    check('and the page is not told who holds it', r.body.change.status === 'opening' && !/somebody|"opening":/.test(r.text), r.body);
    clock.advance(2 * MINUTE);
    check('if they were cut off, it goes on', (await post('change-approve', { id })).status === 200);
    await ready();
    id = await proposed();
    github.refs.set(`agent/corrigir-a-media-de-5-${id.slice(-8)}`, github.commit({ 'x.js': 'y' }, github.refs.get('main'), 'z'));
    r = await post('change-approve', { id });
    check('a branch with something else in it is left alone', r.status === 409 && r.body.error.code === 'branch' && !github.pulls.size, r.body);

    for (const [status, message, headers, says] of [
        [401, 'Bad credentials', {}, /passou do prazo ou foi apagado/], [403, 'Resource not accessible by personal access token', { 'x-accepted-github-permissions': 'contents=write' }, /Falta uma permissão.*Contents \(Read and write\)/],
        [403, 'API rate limit exceeded', {}, /abrandar/], [500, 'x', {}, /está com problemas/], [422, `Invalid ${github.TOKEN}`, {}, /recusou o pedido/],
    ]) {
        await ready();
        id = await proposed();
        github.next = (method) => (method === 'POST' ? github.problem(status, message, headers) : undefined);
        r = await post('change-approve', { id });
        check(`${status} from GitHub is explained`, r.status === 502 && says.test(r.body.error.message) && !r.text.includes(github.TOKEN) && !logged.join().includes(github.TOKEN), r.body);
        check('and it can be tried again', (await change(id)).status === 'pending');
    }

    /* ---- turning down, asking again --------------------------------------------------------- */
    await ready();
    id = await proposed({}, about);
    r = await post('change-reject', { id, reason: 'Não quero' });
    check('turned down, the bug goes back', r.status === 200 && (await change(id)).status === 'rejected' && (await change(id)).reason === 'Não quero' && (await item('bug', 'media')).status === 'confirmed', r.body);
    check('it cannot be approved any more', (await post('change-approve', { id })).status === 409 && !writes().length);

    await ready();
    id = await proposed({}, about);
    check('asking for something else needs saying what', (await post('change-redo', { id, reason: '', key: click() })).status === 400);
    r = await post('change-redo', { id, reason: 'Usa azul', key: click() });
    const next = r.body.run;
    check('and starts another run on the same bug', r.status === 200 && (await change(id)).status === 'redo' && (await change(id)).next === next && (await rtdb.get(`coach/_admin/runs/${next}`)).item.id === 'media', r.body);
    check('that is told so', /O que o dono pediu para mudar: Usa azul/.test(claude.sessions[1].text));
    code = codeIn(claude.sessions[1].text);
    r = await tell(code, { step: 'x', hello: true });
    check('and gets the files it had made', r.body.previous.files[0].content === NEW_TIMER && r.body.previous.baseCommit === github.refs.get('main'), r.body);
    check('only when it says hello', !('previous' in (await tell(code, { step: 'y' })).body));
    claude.next = () => claude.problem(503, 'overloaded_error', 'x');
    await tell(code, { change: proposal(), final: true });
    r = await post('change-redo', { id: next, reason: 'Outra vez', key: click() });
    check('if it does not start, the proposal is still there', r.status === 502 && (await change(next)).status === 'pending', r.body);

    await ready();
    id = await proposed({ result: 'question', question: 'Azul ou verde?', files: [] }, about);
    check('a question waits for the owner too', (await get('live')).body.waiting === 1);
    check('a question is not a change', (await change(id)).status === 'answer' && (await item('bug', 'media')).status === 'confirmed' && (await post('change-approve', { id })).status === 409);
    r = await post('change-redo', { id, reason: 'Verde', key: click() });
    check('and can be answered', r.status === 200 && /Azul ou verde\?[\s\S]*Resposta do dono: Verde/.test(claude.sessions[1].text), r.body);

    await ready();
    let p = await opened({}, about);
    r = await post('change-redo', { id: p.id, key: click() });
    check('over an open pull request it can be because main moved on', r.status === 200 && /entretanto chegou a main/.test(claude.sessions[1].text) && (await change(p.id)).status === 'open', r.body);
    const newer = r.body.run;
    await tell(codeIn(claude.sessions[1].text), { change: proposal({ files: [file('timer.js', 'const a = 5;\n')] }), final: true });
    r = await post('change-approve', { id: newer });
    check('the new one takes the place of the old', r.status === 200 && github.pulls.get(p.number).state === 'closed' && github.pulls.get(r.body.pr).state === 'open' && (await change(p.id)).status === 'closed' && (await item('bug', 'media')).status === 'in_review', r.body);
    await post('pull-close', { number: r.body.pr });
    check('and closing that one frees the bug', (await item('bug', 'media')).status === 'confirmed' && (await change(newer)).status === 'closed', await item('bug', 'media'));

    /* ---- pull requests ------------------------------------------------------------------------ */
    await ready();
    p = await opened({}, about);
    r = await get('pulls');
    check('it is ready, with its preview', r.body.rows.length === 1 && r.body.rows[0].ready && r.body.rows[0].previewUrl === 'https://preview.example.vercel.app' && r.body.rows[0].change === p.id && r.body.expires === Date.parse('2027-03-31T10:00:00Z'), r.body);
    r = await get('pull', `?number=${p.number}`);
    check('its files come with their lines', r.body.files[0].hunks[0].lines.length === 3 && r.body.files[0].hunks[0].a === 1, r.body.files);
    check('one that is not there is a 404', (await get('pull', '?number=999')).status === 404);
    for (const bad of ['', '0', '-1', '1.5', '1/merge', '1e3x']) check(`"${bad}" is not a number of one`, (await get('pull', `?number=${encodeURIComponent(bad)}`)).status === 400);

    const refusedMerge = async (label, prepare, says, status = 409) => {
        await ready();
        p = await opened({}, about);
        await prepare(p);
        const main = github.refs.get('main');
        r = await post('pull-merge', { number: p.number, sha: p.sha });
        check(`${label}: no merge, and it says why`, r.status === status && says.test(r.body.error.message) && github.refs.get('main') === main && !(await rtdb.get('coach/_admin/releases')), r.body);
    };
    const setRuns = (...rows) => ({ sha }) => { github.runs = []; for (const [conclusion, more] of rows) github.tests(sha, conclusion, more); };
    await refusedMerge('tests failed', setRuns(['failure']), /testes falharam/);
    await refusedMerge('tests cancelled', setRuns(['cancelled']), /testes falharam/);
    await refusedMerge('tests still running', setRuns([null]), /ainda estão a correr/);
    await refusedMerge('no tests', setRuns(), /não foi testado/);
    await refusedMerge('tests of something else', setRuns(['success', { path: '.github/workflows/other.yml' }]), /não foi testado/);
    await refusedMerge('tests of a push', setRuns(['success', { event: 'push' }]), /não foi testado/);
    await refusedMerge('tests of another commit', ({ sha }) => { github.next = (method, path) => (path.endsWith('/runs') ? Response.json({ workflow_runs: [{ ...github.runs.find(x => x.head_sha === sha), head_sha: 'b'.repeat(40) }] }) : undefined); }, /não foi testado/);
    await refusedMerge('passed, then run again and failed', setRuns(['success'], ['failure']), /testes falharam/);
    await refusedMerge('Vercel failed', ({ sha }) => github.vercel(sha, 'failure'), /Vercel não conseguiu/);
    await refusedMerge('conflicts', ({ number }) => { github.conflicts.add(number); }, /está a juntá-la/);
    await refusedMerge('a draft', ({ number }) => { github.pulls.get(number).draft = true; }, /rascunho/);
    await refusedMerge('for another branch', ({ number }) => { github.pulls.get(number).base = 'other'; }, /Não é para main/);
    await refusedMerge('from a fork', ({ number }) => { github.pulls.get(number).fork = true; }, /outro repositório/);
    await refusedMerge('already closed', ({ number }) => { github.pulls.get(number).state = 'closed'; }, /já não está aberto/);
    await refusedMerge('something new was pushed', ({ branch }) => { github.refs.set(branch, github.commit({ 'x.js': 'evil' }, github.refs.get(branch), 'More')); }, /mudou desde que o abriste/);
    await refusedMerge('the password was long ago', () => { clock.advance(11 * MINUTE); }, /./, 403);
    cookie = await signIn();
    for (const sha of [undefined, 'main', 'a'.repeat(39)]) check(`${sha} is not a commit`, (await post('pull-merge', { number: p.number, sha })).status === 400);

    /* ---- merging ------------------------------------------------------------------------------------- */
    await ready();
    p = await opened({}, about);
    github.computing = 1;
    r = await get('pull', `?number=${p.number}`);
    check('until GitHub knows whether there are conflicts it is not ready', !r.body.pull.ready && r.body.pull.checking && /a ver se há conflitos/.test(r.body.pull.stops.join()), r.body.pull);
    github.next = (method, path) => { if (method !== 'PUT') return undefined; github.next = null; github.route(method, path, null, { sha: p.sha, commit_title: `T (#${p.number})` }); return github.problem(502, 'x'); };
    r = await post('pull-merge', { number: p.number, sha: p.sha });
    check('merged, though GitHub answered with an error: it is asked, and it is done', r.status === 200 && (await change(p.id)).status === 'merged' && (await rtdb.get(`coach/_admin/releases/${p.number}`)).sha === github.refs.get('main'), r.body);

    await ready();
    p = await opened({}, about);
    github.computing = 2;
    const wasMain = github.refs.get('main');
    r = await post('pull-merge', { number: p.number, sha: p.sha });
    const done = github.refs.get('main');
    check('it merges, squashed, on top of main', r.status === 200 && github.pulls.get(p.number).method === 'squash' && github.commits.get(done).parents.join() === wasMain && github.commits.get(done).message === `Corrigir a média de 5 (#${p.number})`, r.body);
    check('what is now on main is what was proposed', github.read('main', 'timer.js') === NEW_TIMER);
    let release = await rtdb.get(`coach/_admin/releases/${p.number}`);
    check('it is written down', release.sha === done && release.before === wasMain && release.state === 'publishing' && release.by === 'acct_owner' && (await change(p.id)).status === 'merged', release);
    check('the bug waits until it is on the site', (await item('bug', 'media')).status === 'in_review');
    check('a second click does nothing', (await post('pull-merge', { number: p.number, sha: p.sha })).status === 409 && github.refs.get('main') === done);
    check('it is in the activity log', (await get('audit')).body.entries.some(e => e.action === 'pull-merge' && e.target === String(p.number)));
    r = await get('pulls');
    check('it is being published', r.body.releases[0].state === 'publishing' && !r.body.rows.length, r.body);
    github.vercel(done, 'success');
    r = await get('pulls');
    check('and then it is out, and the bug solved', r.body.releases[0].state === 'live' && r.body.releases[0].checks.every(c => c.ok) && (await item('bug', 'media')).status === 'resolved', r.body);
    const news = Object.values(await rtdb.get('coach/_admin/feed')).map(f => f.what);
    check('each told once', ['pull-opened', 'merged', 'published'].every(what => news.filter(n => n === what).length === 1), news);
    await get('pulls');
    check('and no more after that', Object.keys(await rtdb.get('coach/_admin/feed')).length === news.length);

    // GitHub merged and the answer got lost.
    await ready();
    p = await opened({}, about);
    const realRoute = github.route;
    github.route = (...args) => { const answer = realRoute(...args); if (args[0] === 'PUT') { github.route = realRoute; throw new TypeError('fetch failed'); } return answer; };
    r = await post('pull-merge', { number: p.number, sha: p.sha });
    check('a merge whose answer got lost is still found', r.status === 200 && (await rtdb.get(`coach/_admin/releases/${p.number}`)).sha === github.refs.get('main') && github.asked.filter(a => a.endsWith('/merge')).length === 1, r.body);
    await ready();
    p = await opened({}, about);
    github.next = (method) => { if (method === 'PUT') throw new TypeError('fetch failed'); };
    r = await post('pull-merge', { number: p.number, sha: p.sha });
    check('one that did not happen is said, and not repeated', r.status === 502 && !(await rtdb.get('coach/_admin/releases')) && github.asked.filter(a => a.endsWith('/merge')).length === 1 && (await change(p.id)).status === 'open', r.body);

    /* ---- when it goes wrong on the site --------------------------------------------------------------- */
    const merged = async () => { await ready(); p = await opened({}, about); await post('pull-merge', { number: p.number, sha: p.sha }); return github.refs.get('main'); };
    let out = await merged();
    github.vercel(out, 'failure');
    r = await get('pulls');
    check('Vercel failing is a problem', r.body.releases[0].state === 'problem' && /continua na versão anterior/.test(r.body.releases[0].problem) && (await item('bug', 'media')).status === 'in_review', r.body.releases);
    out = await merged();
    github.vercel(out, 'success');
    pages.broken['/timer.html'] = 500;
    r = await get('pulls');
    check('a page that does not answer is a problem', r.body.releases[0].state === 'problem' && r.body.releases[0].checks.some(c => !c.ok && c.path === '/timer.html'), r.body.releases);
    pages.broken = {};
    r = await post('pull-recheck', { number: p.number });
    check('looking again clears it', r.body.release.state === 'live' && (await item('bug', 'media')).status === 'resolved', r.body);
    out = await merged();
    clock.advance(21 * MINUTE);
    cookie = await signIn();
    r = await get('pulls');
    check('no news from Vercel for 20 minutes is a problem', r.body.releases[0].state === 'problem' && /20 minutos/.test(r.body.releases[0].problem), r.body.releases);
    github.next = (method, path) => (path.endsWith('/status') ? github.problem(500, 'x') : undefined);
    await merged();
    github.next = (method, path) => (path.endsWith('/status') ? github.problem(500, 'x') : undefined);
    check('GitHub not answering does not take the list down', (await get('pulls')).status === 200 && (await get('pulls')).body.releases[0].state === 'publishing');

    out = await merged();
    r = await post('pull-revert', { number: p.number });
    const back = github.pulls.get(r.body.number);
    check('undoing is a pull request with main as it was', r.status === 200 && back.title === 'Reverter: Corrigir a média de 5' && github.read(back.branch, 'timer.js') === 'const a = 1;\nconst b = 2;\n' && github.commits.get(github.refs.get(back.branch)).parents.join() === out && github.refs.get('main') === out, back);
    const again = await post('pull-revert', { number: p.number });
    check('asked twice it is the same one', again.body.number === r.body.number);
    await post('pull-close', { number: r.body.number });
    check('closed and asked again, it opens again', (await post('pull-revert', { number: p.number })).body.number === r.body.number && github.pulls.get(r.body.number).state === 'open');
    github.push({ 'x.js': 'more' });
    check('once something came after, it is not that simple', (await post('pull-revert', { number: p.number })).body.error.code === 'main_moved');
    check('what was not merged here cannot be undone here', (await post('pull-revert', { number: 5 })).status === 404);

    /* ---- several agents at the same time ---------------------------------------------------------------------- */
    {
        const { stampOf } = require('../api/_lib/stamps.js');
        const LONG = Array.from({ length: 9 }, (_, i) => `const n${i} = ${i};\n`);
        const withLine = (n, text) => LONG.map((line, i) => (i === n ? text : line)).join('');
        const pageFor = (code) => `<title>CubingHQ</title>\n<script src="timer.js?v=${stampOf(code)}"></script>\n`;
        const newsWith = (...entries) => `# Changelog\n\n## 31 de dezembro de 2026\n\n${entries.map(e => `### ${e}\n- ${e}\n\n`).join('')}`;
        const listOf = (...tests) => `{\n  "scripts": {\n    "test": "${tests.map(t => `node scripts/test_${t}.js`).join(' && ')}"\n  }\n}\n`;
        /** What every change here touches, besides its own line of code. */
        const touching = (n, name, code = withLine(n, `const n${n} = '${name}';\n`)) => ({ title: `Mudar ${name}`, files: [file('timer.js', code), file('index.html', pageFor(code)), file('CHANGELOG.md', newsWith(name, 'Primeira')), file('package.json', listOf('a', 'b', name))] });
        const several = async (...changes) => {
            await ready();
            github.push({ 'timer.js': LONG.join(''), 'index.html': pageFor(LONG.join('')), 'CHANGELOG.md': newsWith('Primeira'), 'package.json': listOf('a', 'b') });
            const ids = [];
            for (const words of changes) ids.push(await proposed(words));   // all from the same main
            return ids;
        };
        const approve = async (id) => {
            r = await post('change-approve', { id });
            if (r.status !== 200) throw new Error(r.text);
            return headOf(r.body.pr);
        };
        const headOf = (number) => { const { branch } = github.pulls.get(number); return { number, branch, sha: github.refs.get(branch) }; };
        const passing = ({ sha }) => { github.tests(sha); github.vercel(sha, 'success'); };
        const mergeIt = async (x) => { passing(x); r = await post('pull-merge', { number: x.number, sha: x.sha }); if (r.status !== 200) throw new Error(r.text); };
        const pullOf = async ({ number }) => (await get('pull', `?number=${number}`)).body.pull;
        const mend = () => post('pulls-mend', {});

        let ids = await several(touching(1, 'um'), touching(4, 'dois'), touching(7, 'tres'));
        let [one, two, three] = [await approve(ids[0]), await approve(ids[1]), await approve(ids[2])];
        check('none waits for another to be opened', [one, two, three].every(x => github.commits.get(x.sha).parents.length === 1));
        check('nothing to put together yet', (await mend()).body.joined === 0 && writes().filter(w => w.startsWith('PATCH')).length === 0);
        passing(two);
        await mergeIt(one);
        let seen = await pullOf(two);
        check('the first to go in leaves the others behind', seen.conflict && seen.mends && !seen.ready && seen.stops.length === 1 && /está a juntá-la/.test(seen.stops[0]), seen);
        r = await mend();
        check('the panel puts main into each', r.status === 200 && r.body.joined === 2 && r.body.redone === 0 && claude.asked === 3, r.body);
        const was = two;
        [two, three] = [headOf(two.number), headOf(three.number)];
        check('on top of what was there, without losing it', github.commits.get(two.sha).parents.join() === [was.sha, github.refs.get('main')].join());
        seen = await pullOf(two);
        check('no conflict is left, and it has to be tested again', !seen.conflict && !seen.mends && !seen.ready && /não foi testado/.test(seen.stops.join()), seen);
        const both = LONG.map((line, i) => (i === 1 ? "const n1 = 'um';\n" : i === 4 ? "const n4 = 'dois';\n" : line)).join('');
        check('it has both', github.read(two.branch, 'timer.js') === both && github.read(two.branch, 'index.html') === pageFor(both) && github.read(two.branch, 'CHANGELOG.md') === newsWith('dois', 'um', 'Primeira') && github.read(two.branch, 'package.json') === listOf('a', 'b', 'um', 'dois'), github.read(two.branch, 'package.json'));
        const count = writes().length;
        check('asked again it does nothing', (await mend()).body.joined === 0 && writes().length === count);
        await mergeIt(two);
        await mend();
        three = headOf(three.number);
        await mergeIt(three);
        check('all three are in, without the owner sorting anything out', github.read('main', 'package.json') === listOf('a', 'b', 'um', 'dois', 'tres') && github.read('main', 'CHANGELOG.md') === newsWith('tres', 'dois', 'um', 'Primeira') && github.read('main', 'index.html') === pageFor(github.read('main', 'timer.js')) && ['um', 'dois', 'tres'].every(name => github.read('main', 'timer.js').includes(`'${name}'`)) && claude.asked === 3);
        check('it is in the activity log', (await get('audit')).body.entries.filter(e => e.action === 'pulls-mend').map(e => e.target).join() === '1/0,2/0', (await get('audit')).body.entries.map(e => [e.action, e.target]));

        // Approved after another went in: put together before it is opened, and tested once.
        ids = await several(touching(1, 'um'), touching(4, 'dois'));
        await mergeIt(await approve(ids[0]));
        github.next = (method, path) => { if (method !== 'POST' || path !== '/pulls') return undefined; github.next = null; return github.problem(502, 'x'); };
        r = await post('change-approve', { id: ids[1] });
        check('cut short after the branch', r.status === 502 && (await change(ids[1])).status === 'pending');
        two = await approve(ids[1]);
        check('one approved late is opened with main already in it', (await pullOf(two)).conflict === false && github.commits.get(two.sha).parents.length === 2 && github.read(two.branch, 'package.json') === listOf('a', 'b', 'um', 'dois') && (await rtdb.get(`coach/_admin/pulls/${two.number}`)).joined !== undefined, await rtdb.get(`coach/_admin/pulls/${two.number}`));
        ids = await several(touching(1, 'um'), touching(4, 'dois'));
        await mergeIt(await approve(ids[0]));
        github.next = (method, path) => (path.startsWith('/compare/main') ? github.problem(500, 'x') : undefined);
        r = await post('change-approve', { id: ids[1] });
        github.next = null;
        check('if it cannot be put together then, it is opened all the same', r.status === 200 && (await pullOf({ number: r.body.pr })).mends, r.body);
        check('and put together later', (await mend()).body.joined === 1 && !(await pullOf({ number: r.body.pr })).conflict);

        // The same line: not for a server to guess.
        ids = await several(touching(4, 'um'), touching(4, 'dois'));
        [one, two] = [await approve(ids[0]), await approve(ids[1])];
        await mergeIt(one);
        r = await mend();
        check('what clashes is asked again to its agent', r.body.joined === 0 && r.body.redone === 1 && claude.asked === 3 && headOf(two.number).sha === two.sha, r.body);
        const asked = claude.sessions[2].text;
        check('which is told why, and with what', /mexe nas mesmas linhas \(timer\.js\)/.test(asked) && /Título: Mudar dois/.test(asked) && !/O que o dono pediu para mudar/.test(asked), asked);
        seen = await pullOf(two);
        check('the owner sees that it is being done', !seen.mends && seen.clash.run && seen.clash.files.join() === 'timer.js' && /timer\.js/.test(seen.stops[0]) && /outra vez a um agente/.test(seen.stops[0]) && (await rtdb.get('coach/_admin/feed') && Object.values(await rtdb.get('coach/_admin/feed')).some(l => l.what === 'pull-again' && l.to === `alteracoes/pr-${two.number}`)), seen);
        github.asked.length = 0;
        check('once, and it is not even looked at again', (await mend()).body.redone === 0 && claude.asked === 3 && github.asked.join() === 'GET /pulls', github.asked);
        const fixed = LONG.map((line, i) => (i === 4 ? "const n4 = 'um e dois';\n" : line)).join('');
        await tell(codeIn(asked), { hello: true });
        r = await tell(codeIn(asked), { change: proposal({ files: [file('timer.js', fixed), file('index.html', pageFor(fixed))] }), final: true });
        r = await post('change-approve', { id: seen.clash.run });
        check('what comes of it takes its place', r.status === 200 && github.pulls.get(two.number).state === 'closed' && !(await pullOf({ number: r.body.pr })).conflict && github.read(github.pulls.get(r.body.pr).branch, 'timer.js') === fixed, r.body);

        // No place for one more run, or a pause: it waits, says so, and tries again.
        ids = await several(touching(4, 'um'), touching(4, 'dois'));
        [one, two] = [await approve(ids[0]), await approve(ids[1])];
        await mergeIt(one);
        await post('settings-save', { change: { paused: true } });
        r = await mend();
        seen = await pullOf(two);
        check('with the agents paused none is started', r.status === 200 && r.body.redone === 0 && claude.asked === 2 && seen.mends && /em pausa/.test(seen.stops[0]) && /volta a tentar/.test(seen.stops[0]), seen);
        await post('settings-save', { change: { paused: false } });
        check('and it is once they are not', (await mend()).body.redone === 1 && claude.asked === 3 && !(await pullOf(two)).mends);
        // The owner had already asked for it.
        ids = await several(touching(4, 'um'), touching(4, 'dois'));
        [one, two] = [await approve(ids[0]), await approve(ids[1])];
        await mergeIt(one);
        r = await post('change-redo', { id: ids[1], key: click() });
        check('one the owner already asked for is not asked twice', r.status === 200 && (await mend()).body.redone === 0 && claude.asked === 3 && (await pullOf(two)).clash.run === r.body.run, await pullOf(two));

        // Together they read well and do not work.
        ids = await several(touching(1, 'um'), touching(4, 'dois'));
        [one, two] = [await approve(ids[0]), await approve(ids[1])];
        await mergeIt(one);
        await mend();
        two = headOf(two.number);
        github.tests(two.sha, null);
        check('while the tests run nobody is asked', (await mend()).body.redone === 0 && !(await pullOf(two)).mends);
        github.runs = [];
        github.tests(two.sha, 'cancelled');
        check('nor when they were stopped', (await mend()).body.redone === 0 && !(await pullOf(two)).mends);
        github.tests(two.sha, 'failure');
        check('when together they fail, the panel sees to it', (await pullOf(two)).mends && (await mend()).body.redone === 1 && claude.asked === 3);
        check('and the agent knows it is that', /Sozinha passava nos testes/.test(claude.sessions[2].text) && /deixou de passar nos testes/.test((await pullOf(two)).stops[0]), await pullOf(two));
        ids = await several(touching(1, 'um'));
        one = await approve(ids[0]);
        github.tests(one.sha, 'failure');
        seen = await pullOf(one);
        check('one that fails on its own is the owner’s to decide', !seen.mends && seen.stops.includes('Os testes falharam.') && (await mend()).body.redone === 0 && claude.asked === 1, seen);

        ids = await several({ title: 'À parte', files: [file('other.js', 'var o;\n')] });
        one = await approve(ids[0]);
        github.push({ 'x.js': 'more' });
        check('what still fits is left as it is: no new commit, no new tests', (await mend()).body.joined === 0 && headOf(one.number).sha === one.sha && !(await pullOf(one)).conflict);

        // Only what was opened here.
        await several();
        const mineOwn = github.open({ branch: 'claude/x', files: { 'timer.js': withLine(1, 'x();\n') } });
        github.push({ 'timer.js': withLine(1, 'y();\n') });
        r = await mend();
        seen = await pullOf({ number: mineOwn });
        check('a branch from elsewhere is not touched', r.body.joined + r.body.redone === 0 && !seen.mends && /Tem conflitos/.test(seen.stops[0]) && !writes().length, seen);
        r = await post('pull-update', { number: mineOwn, sha: seen.sha });
        check('asked by hand, it says which files do not go together', r.status === 409 && r.body.error.code === 'clash' && /timer\.js/.test(r.body.error.message), r.body);
        check('nobody else can ask', (await call('pulls-mend', { body: {} })).status === 401 && (await get('pulls-mend')).status === 405);

        // What is under way is told to whoever starts next.
        ids = await several(touching(1, 'um'));
        await start();
        check('a new agent knows what the others have ready', /Outras alterações em curso[\s\S]*- Mudar um: timer\.js, index\.html, package\.json/.test(claude.sessions[1].text) || /Outras alterações em curso[\s\S]*- Mudar um: timer\.js/.test(claude.sessions[1].text), claude.sessions[1].text);
        check('and the first did not hear of any', !/Outras alterações em curso/.test(claude.sessions[0].text));
    }

    /* ---- the rest ------------------------------------------------------------------------------------------ */
    await ready();
    p = await opened({}, about);
    github.push({ 'x.js': 'more' });
    check('bringing it up to date', (await post('pull-update', { number: p.number, sha: p.sha })).status === 200 && github.refs.get(p.branch) !== p.sha);
    check('has to be the commit that was seen', (await post('pull-update', { number: p.number, sha: p.sha })).body.error.code === 'moved');
    r = await post('pull-merge', { number: p.number, sha: github.refs.get(p.branch) });
    check('and then it has to be tested again', r.status === 409 && /não foi testado/.test(r.body.error.message));
    r = await post('pull-close', { number: p.number });
    check('closing gives the bug back', r.status === 200 && github.pulls.get(p.number).state === 'closed' && (await item('bug', 'media')).status === 'confirmed' && (await change(p.id)).status === 'closed');
    check('it is closed once', (await post('pull-close', { number: p.number })).status === 409);
    const fork = github.open({ branch: 'theirs', fork: true });
    check('one from another repository is not closed here', (await post('pull-close', { number: fork })).body.error.code === 'fork' && github.pulls.get(fork).state === 'open');

    // Dealt with on GitHub itself, without the panel.
    for (const [label, does, status, then] of [
        ['merged', (number) => { const x = github.pulls.get(number); github.route('PUT', `/pulls/${number}/merge`, null, { sha: github.refs.get(x.branch), commit_title: `T (#${number})` }); }, 'merged', 'in_review'],
        ['closed', (number) => { github.pulls.get(number).state = 'closed'; }, 'closed', 'confirmed'],
    ]) for (const [where, look] of [['the list', () => get('pulls')], ['its page', () => get('change', `?id=${p.id}`)]]) {
        await ready();
        p = await opened({}, about);
        does(p.number);
        await look();
        check(`${label} on GitHub is noticed by ${where}`, (await change(p.id)).status === status && (await item('bug', 'media')).status === then, [await change(p.id), (await item('bug', 'media')).status]);
        if (status === 'merged') check('and followed like any other', (await rtdb.get(`coach/_admin/releases/${p.number}`)).sha === github.refs.get('main'));
    }
    await ready();
    const other = github.open({ branch: 'feature', title: 'Escrito por mim' });
    github.tests(github.refs.get('feature'));
    github.vercel(github.refs.get('feature'), 'success');
    r = await get('pulls');
    check('pull requests made elsewhere are there too', r.body.rows[0].title === 'Escrito por mim' && r.body.rows[0].change === null && r.body.rows[0].ready, r.body.rows);
    check('and can be merged here', (await post('pull-merge', { number: other, sha: github.refs.get('feature') })).status === 200);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
