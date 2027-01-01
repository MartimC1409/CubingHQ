/* Tests putting every proposal that waits into one pull request: what goes
   in, what is left out and why, and that each proposal and each bug follows
   it to the site, or goes back to waiting when it is closed.

   Run: node scripts/test_admin_join_all.js */
'use strict';

const { github, codeIn, tell, claude, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { stampOf } = require('../api/_lib/stamps.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

let cookie, r, clicks = 0;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const click = () => `click-number-${String(++clicks).padStart(6, '0')}`;
const change = (id) => rtdb.get(`coach/_admin/changes/${id}`);
const bug = (id) => rtdb.get(`coach/_admin/findings/${id}`);
const states = async (ids) => (await Promise.all(ids.map(change))).map(c => c.status).join();
const writes = () => github.asked.filter(a => !a.startsWith('GET'));
const joinAll = (ids, more) => post('changes-join', { ids, ...more });
const file = (path, content, more) => ({ path, op: 'put', mode: '100644', encoding: 'utf-8', content, ...more });

/* ---- a site where every change also touches the same few lines ------------ */

const LONG = Array.from({ length: 12 }, (_, i) => `const n${i} = ${i};\n`);
const withLine = (n, text) => LONG.map((line, i) => (i === n ? text : line)).join('');
const pageFor = (code) => `<title>CubingHQ</title>\n<script src="timer.js?v=${stampOf(code)}"></script>\n`;
const newsWith = (...entries) => `# Changelog\n\n## 1 de janeiro de 2027\n\n${entries.map(e => `### ${e}\n- ${e}\n\n`).join('')}`;
const listOf = (...tests) => `{\n  "scripts": {\n    "test": "${tests.map(t => `node scripts/test_${t}.js`).join(' && ')}"\n  }\n}\n`;
const touching = (n, name, more = []) => {
    const code = withLine(n, `const n${n} = '${name}';\n`);
    return { title: `Mudar ${name}`, summary: `Resumo de ${name}.`, files: [file('timer.js', code), file('index.html', pageFor(code)), file('CHANGELOG.md', newsWith(name, 'Primeira')), file('package.json', listOf('a', 'b', name)), ...more] };
};
async function proposed(words, about) {
    const base = github.refs.get('main');
    r = await post('run-start', { agent: 'construtor', area: 'site', notes: 'Muda', key: click(), ...about });
    if (r.status !== 200) throw new Error(r.text);
    const { id } = r.body, code = codeIn(claude.sessions.at(-1).text);
    await tell(code, { step: 'x', hello: true });
    r = await tell(code, { final: true, change: JSON.stringify({ result: 'ready', summary: 'x', cause: null, tested: [], notTested: [], revert: null, evidence: [], baseCommit: base, checks: [{ command: 'npm test', exitCode: 0 }], ...words }) });
    if (r.status !== 200) throw new Error(r.text);
    return id;
}
async function several(...changes) {
    fresh();
    cookie = await signIn();
    await rtdb.set('coach/_admin/findings', { media: { title: 'A média está errada', status: 'confirmed', severity: 'high', category: 'functional', area: 'timer', visibility: 'public', actual: 'x', steps: ['Abrir'], firstSeen: 1, lastSeen: 1, times: 1 } });
    github.push({ 'timer.js': LONG.join(''), 'index.html': pageFor(LONG.join('')), 'CHANGELOG.md': newsWith('Primeira'), 'package.json': listOf('a', 'b') });
    const ids = [];
    for (const [words, about] of changes) ids.push(await proposed(words, about));
    return ids;
}
const about = { item: { kind: 'bug', id: 'media' }, notes: '' };
const passing = (sha) => { github.tests(sha); github.vercel(sha, 'success'); };
const headOf = (number) => { const { branch } = github.pulls.get(number); return { branch, sha: github.refs.get(branch) }; };
const pullOf = async (number) => (await get('pull', `?number=${number}`)).body.pull;

(async () => {
    /* ---- all in one --------------------------------------------------------- */
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]);
    let ids = await several([touching(1, 'um'), about], [touching(5, 'dois', [file('img/x.png', png.toString('base64'), { encoding: 'base64' }), file('novo.sh', 'x\n', { mode: '100755' })])], [touching(9, 'tres', [{ path: 'old.js', op: 'delete' }])]);
    github.push({ 'other.js': 'x\n' });
    const main = github.refs.get('main');
    r = await joinAll(ids);
    const number = r.body.pr;
    check('three proposals are one pull request', r.status === 200 && github.pulls.size === 1 && !r.body.left.length && github.pulls.get(number).base === 'main', r.body);
    if (r.status !== 200) { console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); }
    let { branch, sha } = headOf(number);
    check('with one commit on top of main, which is not touched', github.commits.get(sha).parents.join() === main && github.refs.get('main') === main);
    const code = LONG.map((line, i) => ({ 1: "const n1 = 'um';\n", 5: "const n5 = 'dois';\n", 9: "const n9 = 'tres';\n" }[i] || line)).join('');
    check('it has what each one changed', github.read(branch, 'timer.js') === code && github.read(branch, 'index.html') === pageFor(code) && github.read(branch, 'CHANGELOG.md') === newsWith('tres', 'dois', 'um', 'Primeira') && github.read(branch, 'package.json') === listOf('a', 'b', 'um', 'dois', 'tres'), github.read(branch, 'package.json'));
    const tree = github.treeOf(sha);
    check('new files, pictures and deletions too, and nothing of main is lost', github.blobs.get(tree.get('img/x.png').sha).equals(png) && tree.get('novo.sh').mode === '100755' && !tree.has('old.js') && github.read(branch, 'other.js') === 'x\n');
    const { title, body } = github.pulls.get(number);
    check('it says what is in it', title === 'Junta 3 alterações ao site' && ['um', 'dois', 'tres'].every(name => body.includes(`## Mudar ${name}\n\nResumo de ${name}.`)), body);
    check('each proposal leads to it, and its bug is in review', await states(ids) === 'open,open,open' && (await change(ids[2])).pr === number && (await bug('media')).status === 'in_review');
    check('nothing is left waiting', (await get('live')).body.waiting === 0);
    check('it is in the news once and in the activity log', Object.values(await rtdb.get('coach/_admin/feed')).filter(f => f.what === 'pull-opened').length === 1 && (await get('audit')).body.entries.some(e => e.action === 'changes-join' && e.target === String(number)));
    let seen = await pullOf(number);
    check('the pull request knows its proposals', seen.changes.map(c => c.title).join() === 'Mudar um,Mudar dois,Mudar tres' && seen.changes[0].id === ids[0] && seen.change === null, seen);
    check('a second click does nothing', (await joinAll(ids)).status === 409 && github.pulls.size === 1);

    passing(sha);
    r = await post('pull-merge', { number, sha });
    check('one merge and all are in', r.status === 200 && await states(ids) === 'merged,merged,merged' && github.read('main', 'timer.js') === code && (await bug('media')).status === 'in_review', r.body);
    github.vercel(github.refs.get('main'), 'success');
    r = await get('pulls');
    check('once it is out the bug is solved', r.body.releases[0].state === 'live' && (await bug('media')).status === 'resolved', r.body);
    r = await post('pull-revert', { number });
    check('and it can be undone in one go', r.status === 200 && github.read(headOf(r.body.number).branch, 'timer.js') === LONG.join(''), r.body);

    /* ---- what does not go together -------------------------------------------- */
    ids = await several([touching(1, 'um')], [touching(1, 'dois'), about], [touching(9, 'tres')]);
    r = await joinAll(ids);
    check('one that clashes is left out, and the others go', r.status === 200 && r.body.left.length === 1 && r.body.left[0].id === ids[1] && /timer\.js/.test(r.body.left[0].why) && github.pulls.get(r.body.pr).title === 'Junta 2 alterações ao site', r.body);
    check('it goes on waiting, and says why', await states(ids) === 'open,pending,open' && /timer\.js/.test((await change(ids[1])).error) && (await bug('media')).status === 'in_progress', await change(ids[1]));
    check('nothing of it went along', !/dois/.test(github.read(headOf(r.body.pr).branch, 'timer.js') + github.read(headOf(r.body.pr).branch, 'package.json') + github.pulls.get(r.body.pr).body));
    ids = await several([touching(1, 'um')], [touching(5, 'dois')]);
    github.push({ 'timer.js': LONG.map(() => 'x();\n').join('') });
    r = await joinAll(ids);
    check('when none fits, no pull request is opened', r.status === 409 && r.body.error.code === 'clash' && !writes().length && await states(ids) === 'pending,pending', r.body);

    /* ---- closing it ------------------------------------------------------------- */
    for (const [how, close] of [['here', (n) => post('pull-close', { number: n })], ['on GitHub', async (n) => { github.pulls.get(n).state = 'closed'; await get('pulls'); }]]) {
        ids = await several([touching(1, 'um'), about], [touching(5, 'dois')]);
        const first = (await joinAll(ids)).body.pr;
        await close(first);
        check(`closed ${how}, the proposals wait again`, await states(ids) === 'pending,pending' && !(await change(ids[0])).pr && (await bug('media')).status === 'in_progress', [await change(ids[0]), await bug('media')]);
        r = await post('change-approve', { id: ids[0] });
        check('and can go one by one', r.status === 200 && r.body.pr !== first && (await pullOf(r.body.pr)).change === ids[0], r.body);
        await post('pull-close', { number: r.body.pr });
        check('each closed on its own as always', await states(ids) === 'closed,pending' && (await bug('media')).status === 'confirmed');
    }
    ids = await several([touching(1, 'um')], [touching(5, 'dois')]);
    await joinAll(ids).then(({ body: { pr } }) => post('pull-close', { number: pr }));
    github.push({ 'other.js': 'x\n' });
    r = await joinAll(ids);
    check('or together again, on what main has by then', r.status === 200 && github.read(headOf(r.body.pr).branch, 'other.js') === 'x\n', r.body);
    github.pulls.get(r.body.pr).state = 'open';
    github.route('PUT', `/pulls/${r.body.pr}/merge`, null, { sha: headOf(r.body.pr).sha, commit_title: `T (#${r.body.pr})` });
    github.vercel(github.refs.get('main'), 'success');
    r = await get('pulls');
    check('merged on GitHub itself it is noticed for all', await states(ids) === 'merged,merged' && r.body.releases.length === 1, [await states(ids), r.body]);

    /* ---- main moves on, tests fail ------------------------------------------------ */
    ids = await several([touching(1, 'um')], [touching(5, 'dois')], [touching(9, 'tres')]);
    const alone = (await post('change-approve', { id: ids[2] })).body.pr, both = (await joinAll(ids.slice(0, 2))).body.pr;
    passing(headOf(alone).sha);
    await post('pull-merge', { number: alone, sha: headOf(alone).sha });
    r = await post('pulls-mend', {});
    check('what comes into main later is put into it', r.body.joined === 1 && !(await pullOf(both)).conflict && /tres[\s\S]*dois[\s\S]*um|dois[\s\S]*um[\s\S]*tres/.test(github.read(headOf(both).branch, 'CHANGELOG.md')), r.body);
    github.tests(headOf(both).sha, 'failure');
    const asked = claude.asked;
    seen = await pullOf(both);
    check('no agent is promised', !seen.mends && !/agente/.test(seen.stops.join()), seen.stops);
    check('if the tests fail it says how to go on, and no agent is asked', (await post('pulls-mend', {})).body.redone === 0 && claude.asked === asked && !(await pullOf(both)).mends && /voltam a ficar à tua espera/.test((await pullOf(both)).stops.join()), await pullOf(both));
    ids = await several([touching(1, 'um')], [touching(5, 'dois')]);
    r = await joinAll(ids);
    github.tests(headOf(r.body.pr).sha, 'failure');
    check('also when they fail from the start', /testes falharam.*voltam a ficar à tua espera/.test((await pullOf(r.body.pr)).stops.join()), await pullOf(r.body.pr));

    /* ---- one that replaces another --------------------------------------------------- */
    ids = await several([touching(1, 'um'), about], [touching(5, 'dois')]);
    const old = (await post('change-approve', { id: ids[0] })).body.pr;
    const again = (await post('change-redo', { id: ids[0], key: click() })).body.run;
    await tell(codeIn(claude.sessions.at(-1).text), { hello: true });
    await tell(codeIn(claude.sessions.at(-1).text), { final: true, change: JSON.stringify({ result: 'ready', title: 'Outra vez', summary: 'x', baseCommit: github.refs.get('main'), files: [file('timer.js', withLine(1, 'y();\n'))], checks: [] }) });
    r = await joinAll([again, ids[1]]);
    check('takes the place of the old pull request', r.status === 200 && github.pulls.get(old).state === 'closed' && github.pulls.get(r.body.pr).state === 'open' && (await bug('media')).status === 'in_review', r.body);

    /* ---- asking for it ------------------------------------------------------------------ */
    ids = await several([touching(1, 'um', [file('api/x.js', 'x\n')])], [touching(5, 'dois')]);
    r = await get('changes');
    check('the list says which are sensitive, and which can go', r.body.rows.map(c => (c.sensitive || []).join()).join('|') === '|api/x.js', r.body.rows);
    r = await joinAll(ids);
    check('a sensitive one asks to be confirmed', r.status === 409 && r.body.error.code === 'sensitive' && !writes().length && await states(ids) === 'pending,pending', r.body);
    for (const bad of [undefined, 'x', [], [ids[0]], [ids[0], ids[0]], [ids[0], '../x'], Array(31).fill(ids[0])]) check(`${JSON.stringify(bad)} is not a list of them`.slice(0, 80), (await joinAll(bad, { confirmed: true })).status === 400);
    check('a yes is a yes', (await joinAll(ids, { confirmed: 'yes' })).status === 400);
    check('nobody else can ask', (await call('changes-join', { body: { ids } })).status === 401 && (await get('changes-join')).status === 405 && !writes().length);
    await post('change-reject', { id: ids[0] });
    r = await joinAll(ids, { confirmed: true });
    check('one decided meanwhile stops it, and the other goes on waiting', r.status === 409 && r.body.error.code === 'decided' && !writes().length && await states(ids) === 'rejected,pending', r.body);

    const question = await several([touching(1, 'um')], [{ result: 'question', title: 'Dúvida', question: 'Azul?', files: [] }]);
    check('a question is not a change', (await joinAll(question)).status === 409 && await states(question) === 'pending,answer');

    ids = await several([touching(1, 'um')], [touching(5, 'dois')]);
    const twice = await Promise.all([joinAll(ids), joinAll([...ids].reverse())]);
    check('two clicks are one pull request', twice.filter(x => x.status === 200).length === 1 && github.pulls.size === 1 && !/opening/.test(await states(ids)), twice.map(x => x.body));

    // Cut short at every step on the way: trying again ends with one branch and one pull request.
    for (const [at, how] of [['/git/trees', 'before'], ['/git/commits', 'before'], ['/git/refs', 'after'], ['/pulls', 'before'], ['/pulls', 'after']]) {
        ids = await several([touching(1, 'um'), about], [touching(5, 'dois')]);
        const real = github.route;
        let cut = false;
        github.route = (...args) => {
            const hit = !cut && args[0] === 'POST' && args[1] === at;
            if (hit) cut = true;
            const answer = hit && how === 'before' ? null : real(...args);
            if (hit) throw new TypeError('fetch failed');
            return answer;
        };
        r = await joinAll(ids);
        check(`no answer ${how} ${at} leaves them waiting`, r.status === 502 && await states(ids) === 'pending,pending' && /GitHub não respondeu/.test((await change(ids[0])).error), r.body);
        r = await joinAll(ids);
        github.route = real;
        check('and trying again finishes it', r.status === 200 && github.pulls.size === 1 && github.refs.size === 2 && await states(ids) === 'open,open' && !(await change(ids[0])).error, [r.body, [...github.refs.keys()]]);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
