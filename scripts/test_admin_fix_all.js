/* Tests fixing every open bug in one go: which ones go, what the agent is
   told, that no two agents get the same one, and that each bug follows the
   one proposal to the site, or goes back to the list if it was left out.

   Run: node scripts/test_admin_fix_all.js */
'use strict';

const { claude, github, codeIn, tell, clock, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

let cookie, clicks = 0;
const get = (action, query) => call(action, { method: 'GET', cookie, query: query ? `?${query}` : '' });
const post = (action, body) => call(action, { cookie, body });
const click = () => `click-number-${String(++clicks).padStart(6, '0')}`;
const ROOT = 'coach/_admin/findings';
const bug = (title, more) => ({ title, status: 'new', severity: 'medium', category: 'functional', area: 'timer', visibility: 'public', actual: `Acontece: ${title}`, steps: ['Abrir'], firstSeen: 1, lastSeen: 1, times: 1, ...more });
const BUGS = {
    baixo: bug('Texto cortado', { severity: 'low' }), grave: bug('Perde os tempos', { severity: 'critical', status: 'confirmed' }), segredo: bug('Falha privada', { severity: 'high', visibility: 'private' }),
    feito: bug('Já corrigido', { status: 'resolved' }), nao: bug('Não é um bug', { status: 'not_a_bug' }), revisto: bug('Já tem pull request', { status: 'in_review' }), ocupado: bug('Outro agente trata dele', { status: 'in_progress' }),
};
const states = async (...ids) => { const all = await rtdb.get(ROOT); return ids.map(id => all[id].status).join(); };
async function ready(bugs = BUGS) {
    fresh();
    cookie = await signIn();
    await rtdb.set(ROOT, bugs);
}
const start = (more) => post('run-start', { agent: 'construtor', item: { kind: 'bugs' }, key: click(), ...more });
async function running(more) {
    const r = await start(more);
    if (r.status !== 200) throw new Error(r.text);
    const { text } = claude.sessions.at(-1), code = codeIn(text);
    await tell(code, { step: 'O agente começou', hello: true });
    return { id: r.body.id, code, text };
}
const proposal = (more) => JSON.stringify({
    result: 'ready', title: 'Corrige vários bugs', summary: 'Corrige os bugs por resolver.', cause: null, tested: [], notTested: [], revert: null, evidence: [], baseCommit: github.refs.get('main'),
    files: [{ path: 'timer.js', op: 'put', mode: '100644', encoding: 'utf-8', content: 'const a = 1;\nconst b = 3;\n' }], checks: [{ command: 'npm test', exitCode: 0 }], ...more,
});
const handIn = (code, more) => tell(code, { change: proposal(more), final: true });
const change = async (id) => (await get('change', `id=${id}`)).body.change;

(async () => {
    /* ---- which ones ------------------------------------------------------- */
    await ready();
    let r = await get('findings', 'status=open&severity=low');
    check('the list says how many can be fixed in one go, whatever its filters', r.body.toFix === 3 && r.body.rows.length === 1, r.body);
    r = await get('findings', 'status=to_fix');
    check('and which, the worst first', r.body.rows.map(b => b.id).join() === 'grave,segredo,baixo' && r.body.together === 20, r.body);
    r = await post('run-context', { agent: 'construtor', item: { kind: 'bugs' } });
    check('what would be sent can be seen before, and starts nothing', /Key: grave/.test(r.body.text) && /Key: baixo/.test(r.body.text) && await states('grave') === 'confirmed', r.body);
    check('only an agent that changes the site can do it', (await start({ agent: 'bugs', area: 'timer' })).status === 400);

    /* ---- one agent for all of them ------------------------------------------ */
    let run = await running({ notes: 'Começa pelo timer' });
    const order = ['grave', 'segredo', 'baixo'].map(id => run.text.indexOf(`Key: ${id}\n`));
    check('one agent is told of all three, the worst first', claude.sessions.length === 1 && order.every(n => n > 0) && order.join() === [...order].sort((a, b) => a - b).join(), order);
    check('and of no other', !/Key: (feito|nao|revisto|ocupado)/.test(run.text) && /Começa pelo timer/.test(run.text) && /São 3 bugs/.test(run.text));
    check('what is private is still marked', (run.text.match(/Privado: sim/g) || []).length === 1);
    check('the three are being dealt with, and the others as they were', await states('grave', 'segredo', 'baixo', 'feito', 'nao', 'revisto') === 'in_progress,in_progress,in_progress,resolved,not_a_bug,in_review');
    check('a second click finds nothing left to fix', (await start()).status === 409);
    r = await start({ item: { kind: 'bug', id: 'baixo' } });
    check('no other agent gets one of them', r.status === 409, r.body);
    check('the run says what it is about', (await get('run', `id=${run.id}`)).body.run.item.title === 'Corrigir 3 bugs');

    /* ---- one proposal, one pull request, one merge ------------------------------- */
    check('a bug nobody asked for cannot be left out', (await tell(run.code, { change: proposal({ notFixed: [{ key: 'feito', why: 'x' }] }) })).status === 422);
    check('nor without saying why', (await tell(run.code, { change: proposal({ notFixed: [{ key: 'baixo' }] }) })).status === 422);
    check('nor all of them', (await tell(run.code, { change: proposal({ notFixed: ['grave', 'segredo', 'baixo'].map(key => ({ key, why: 'x' })) }) })).status === 422);
    r = await handIn(run.code, { notFixed: [{ key: 'baixo', why: 'Não o consegui repetir.' }] });
    check('the proposal is taken', r.status === 200, r.body);
    check('the one left out goes back to the list, the others wait', await states('grave', 'segredo', 'baixo') === 'in_progress,in_progress,new');
    const left = await rtdb.get(`${ROOT}/baixo`);
    check('with why, once', Object.values(left.log).filter(l => l.reason === 'Não o consegui repetir.').length === 1, left.log);
    let c = await change(run.id);
    check('the proposal says which it fixes and which it does not', c.item.list.map(b => b.id).join() === 'grave,segredo' && c.item.private === true && c.item.title === 'Corrigir 2 bugs' && c.notFixed[0].title === 'Texto cortado' && c.notFixed[0].key === 'baixo', c);
    check('each has the way to it', (await rtdb.get(`${ROOT}/grave`)).change === run.id);

    const { body: { pr } } = await post('change-approve', { id: run.id, confirmed: true });
    check('one approval opens one pull request for all', github.pulls.size === 1 && await states('grave', 'segredo', 'baixo') === 'in_review,in_review,new');
    check('which does not name the ones left out', !/baixo|Não o consegui/.test(JSON.stringify([...github.pulls.values()])));
    github.tests(github.refs.get(github.pulls.get(pr).branch));
    github.vercel(github.refs.get(github.pulls.get(pr).branch), 'success');
    r = await post('pull-merge', { number: pr, sha: github.refs.get(github.pulls.get(pr).branch) });
    check('one merge', r.status === 200, r.body);
    github.vercel(github.refs.get('main'), 'success');
    await get('pulls');
    check('and all are fixed once it is out', await states('grave', 'segredo', 'baixo') === 'resolved,resolved,new', await states('grave', 'segredo', 'baixo'));

    /* ---- when nothing comes of it -------------------------------------------------- */
    await ready();
    run = await running();
    await post('run-stop', { id: run.id });
    check('stopped with nothing, each goes back to where it was', await states('grave', 'segredo', 'baixo') === 'confirmed,new,new');
    run = await running();
    await handIn(run.code);
    await post('change-reject', { id: run.id });
    check('and turned down, the same', await states('grave', 'segredo', 'baixo') === 'confirmed,new,new');
    run = await running();
    await handIn(run.code, { result: 'question', question: 'Qual?', files: [] });
    check('with a question too', await states('grave', 'segredo', 'baixo') === 'confirmed,new,new');

    /* ---- asked again ------------------------------------------------------------------ */
    await ready();
    run = await running();
    await handIn(run.code, { notFixed: [{ key: 'baixo', why: 'Falta.' }] });
    const first = run.id, old = (await post('change-approve', { id: first, confirmed: true })).body.pr;
    r = await post('change-redo', { id: first, reason: 'De outra maneira', key: click() });
    const again = { id: r.body.run, text: claude.sessions.at(-1).text };
    check('another try is for the same bugs', r.status === 200 && /Key: grave/.test(again.text) && /Key: segredo/.test(again.text) && !/Key: baixo/.test(again.text), r.body);
    await tell(codeIn(again.text), { hello: true, step: 'x' });
    await handIn(codeIn(again.text), { notFixed: [{ key: 'segredo', why: 'Falta.' }], summary: 'Outra' });
    check('until it is approved, the one it drops is still in the first pull request', await states('grave', 'segredo') === 'in_progress,in_review');
    const next = (await post('change-approve', { id: again.id, confirmed: true })).body.pr;
    check('approving it closes the first one, and frees what it dropped', github.pulls.get(old).state === 'closed' && await states('grave', 'segredo') === 'in_review,new', await states('grave', 'segredo'));
    await post('pull-close', { number: next });
    check('closed without a merge, each goes back to where it began', await states('grave', 'segredo') === 'confirmed,new', await states('grave', 'segredo'));

    /* ---- an agent already on one of them ------------------------------------------------- */
    await ready();
    await running({ item: { kind: 'bug', id: 'grave' } });
    await post('finding-update', { id: 'grave', status: 'confirmed' });   // by hand, while the agent works
    run = await running();
    check('the others go without the one that has an agent', !/Key: grave/.test(run.text) && /Key: segredo/.test(run.text));

    /* ---- very many, and very long ---------------------------------------------------------- */
    const long = 'ação '.repeat(800);
    await ready(Object.fromEntries(Array.from({ length: 45 }, (_, n) => [`bug-${n}`, bug(`Bug ${n}`, { lastSeen: n, severity: n < 3 ? 'high' : 'low', actual: long, expected: long, userImpact: long, rootCause: long, suggestedFix: long, regressionTest: long, steps: Array(30).fill(long) })])));
    run = await running();
    const keys = run.text.match(/^Key: .+$/gm);
    check('twenty at a time, the worst first', keys.length === 20 && keys.slice(0, 3).join() === 'Key: bug-2,Key: bug-1,Key: bug-0', keys);
    check('and the message fits in what Claude takes', Buffer.byteLength(run.text) < 62 * 1024, Buffer.byteLength(run.text));
    check('the others are left for the next', (await get('findings')).body.toFix === 25);
    clock.advance(1000);
    check('which another agent can take meanwhile', (await start()).status === 200 && (await get('findings')).body.toFix === 5);

    await ready({ feito: BUGS.feito });
    r = await start();
    check('with nothing to fix it says so', r.status === 409 && /Não há bugs/.test(r.body.error.message), r.body);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
