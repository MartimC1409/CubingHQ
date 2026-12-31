/* Tests a run of the Scout from the click to the results, against a Claude
   API in memory: the money kept aside, the limits, two clicks at once,
   answers that get lost, and collecting as many times as anybody likes.

   Run: node scripts/test_admin_runs.js */
'use strict';

const { claude, clock, db, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { EXAMPLE } = require('../api/admin/_agents/scout.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const MINUTE = 60 * 1000;
const SESSIONS = /^\/v1\/sessions$/;
const ASK = { mode: 'bugs', area: 'timer', model: 'claude-opus-5-6', effort: 'high', limit: 500, notes: '' };
let cookie, clicks = 0;

const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const start = (more) => post('run-start', { ...ASK, key: `click-number-${String(++clicks).padStart(6, '0')}`, ...more });
const run = (id) => rtdb.get(`coach/_admin/runs/${id}`);
const settings = (change) => rtdb.patch('coach/_admin/settings', change);
const report = (change) => JSON.stringify({ ...JSON.parse(EXAMPLE), ...change });
const month = async () => (await get('runs')).body.month;
const sync = (id) => post('run-sync', { id });

/** Signed in, with the agent made. */
async function ready() {
    fresh();
    cookie = await signIn();
    const r = await post('agents-setup');
    if (r.status !== 200) throw new Error(r.text);
}
/** A run under way. @returns [its id, its session] */
async function running(more) {
    const r = await start(more);
    if (r.status !== 200) throw new Error(r.text);
    return [r.body.id, (await run(r.body.id)).session];
}

(async () => {
    /* ---- before there is an agent ---------------------------------------- */
    fresh();
    cookie = await signIn();
    let r = await start();
    check('without the agent it says what to do', r.status === 409 && r.body.error.code === 'not_set_up', r.body);
    delete process.env.ANTHROPIC_API_KEY;
    r = await post('agents-setup');
    check('without a key too', r.status === 409 && /ANTHROPIC_API_KEY/.test(r.body.error.message), r.body);
    check('and the list still opens', (await get('runs')).status === 200);

    /* ---- the request ------------------------------------------------------- */
    await ready();
    r = await start({ notes: 'Olha para o +2' });
    check('a run starts', r.status === 200 && r.body.id, r.body);
    const id = r.body.id;
    const [s] = claude.sessions;
    const asked = s.asked;
    check('with the budget in cents', asked.budget.max_list_cost.amount === '500');
    check('the model and the effort, together', asked.agent.model.id === 'claude-opus-5-6' && asked.agent.model.effort === 'high' && asked.agent.version === 1);
    check('the repository without any token', asked.resources[0].url === 'https://github.com/MartimC1409/CubingHQ' && !/token/i.test(JSON.stringify(asked.resources)));
    check('the closed machine for bugs', asked.environment_id === claude.environments.find(e => e.name === 'cubinghq-dev').id);
    check('the owner\'s notes', asked.initial_events[0].content[0].text.includes('Olha para o +2'));
    check('and the rubric for bugs', /Zero bugs é aceitável/.test(asked.initial_events[1].rubric.content));
    check('no key goes along', !JSON.stringify(asked).includes(claude.KEY));
    let now = await run(id);
    check('it is running', now.status === 'running' && now.session === s.id && now.limit === 500);
    check('its whole limit is set aside', (await month()).reserved === 500 && (await month()).left === 3500, await month());
    check('it is in the activity log', (await get('audit')).body.entries.some(e => e.action === 'run-start' && e.target === id));
    check('no internal field reaches the page', !/"(key|claim|by)"/.test((await get('run', `?id=${id}`)).text));

    /* ---- what is refused ------------------------------------------------------ */
    for (const [what, more] of [
        ['a mode that does not exist', { mode: 'all' }], ['an area that does not exist', { area: 'x' }], ['another model', { model: 'claude-x' }],
        ['another effort', { effort: 'huge' }], ['no limit', { limit: undefined }], ['a limit as text', { limit: '500' }], ['a limit of nothing', { limit: 0 }],
        ['a huge limit', { limit: 1000000 }], ['half a cent', { limit: 100.5 }], ['endless notes', { notes: 'a'.repeat(2001) }], ['no key', { key: undefined }], ['a strange key', { key: '../../../../../../x' }],
    ]) check(`${what} is refused`, (await start(more)).status === 400);
    check('and none of it left anything behind', claude.sessions.length === 1 && Object.keys(await rtdb.get('coach/_admin/runs')).length === 1);

    /* ---- the limits ------------------------------------------------------------ */
    r = await start({ area: 'fights' });
    check('a second one fits', r.status === 200);
    r = await start({ area: 'api' });
    check('a third at the same time does not', r.status === 409 && r.body.error.code === 'too_many', r.body);
    check('and leaves nothing behind', Object.keys(await rtdb.get('coach/_admin/runs')).length === 2 && claude.sessions.length === 2);

    await ready();
    await settings({ limitMonth: 900 });
    await running();
    r = await start({ area: 'api' });
    check('over the month is refused, with what is left', r.status === 409 && r.body.error.code === 'over_month' && /4,00 US\$/.test(r.body.error.message), r.body);
    check('exactly what is left fits', (await start({ area: 'api', limit: 400 })).status === 200);

    await ready();
    await settings({ limitMonth: 900 });
    const [a, b] = await Promise.all([start(), start({ area: 'api' })]);
    check('two at once cannot both take the last of it', [a, b].filter(x => x.status === 200).length === 1 && claude.sessions.length === 1, [a.body, b.body]);

    await ready();
    const twice = { key: 'the-same-click-twice' };
    const both = await Promise.all([start(twice), start(twice)]);
    check('a double click is one run', both[0].body.id === both[1].body.id && claude.sessions.length === 1, both.map(x => x.body));
    check('counted once', (await month()).reserved === 500);
    check('and there is one in the list', (await get('runs')).body.rows.length === 1);

    await ready();
    await settings({ paused: true });
    r = await start();
    check('while paused nothing starts', r.status === 409 && r.body.error.code === 'paused' && !claude.sessions.length);
    await settings({ paused: null });
    claude.when('POST', SESSIONS, async () => { await settings({ paused: true }); });
    r = await start();
    check('pausing in the middle of a start stops it', r.status === 200 && claude.session((await run(r.body.id)).session).status === 'idle');

    await ready();
    clock.advance(11 * MINUTE);
    check('up to the usual limit no password is asked', (await start()).status === 200);
    r = await start({ area: 'api', limit: 501 });
    check('above it, it is', r.status === 403 && r.body.error.code === 'password_needed' && claude.sessions.length === 1, r.body);

    /* ---- which area is next -------------------------------------------------------- */
    await ready();
    const [first] = await running({ area: 'auto' });
    check('automatic starts with the first area never looked at', (await run(first)).area === 'timer');
    const [second] = await running({ area: 'auto' });
    check('and skips the one being looked at', (await run(second)).area === 'vcube');
    r = await post('run-context', { mode: 'bugs', area: 'auto', notes: 'x' });
    check('the preview is what would be sent, for the area it would be', r.status === 200 && r.body.area === 'daily' && /Área: daily/.test(r.body.text), r.body);
    const sent = async (more) => /Reports de visitantes/.test((await post('run-context', { mode: 'bugs', area: 'timer', ...more })).body.text);
    check('with visitors\' reports only when they are allowed', !(await sent()));
    check('or asked to be shown', await sent({ reports: true }));

    /* ---- when creating goes wrong ------------------------------------------------------ */
    await ready();
    claude.when('POST', SESSIONS, () => { throw claude.problem(400, 'Your credit balance is too low'); });
    r = await start();
    check('no credit is explained', r.status === 502 && r.body.error.code === 'no_credit' && /saldo/.test(r.body.error.message), r.body);
    check('the money is given back', (await month()).reserved === 0);
    check('the run says why it failed', Object.values(await rtdb.get('coach/_admin/runs'))[0].status === 'failed');
    check('it was tried once', claude.count('POST', SESSIONS) === 1);

    await ready();
    claude.when('POST', SESSIONS, () => claude.LOST);
    r = await start();
    check('an answer that got lost is found again', r.status === 200 && (await run(r.body.id)).status === 'running' && claude.sessions.length === 1);
    check('without asking twice', claude.count('POST', SESSIONS) === 1);

    await ready();
    claude.when('POST', SESSIONS, () => { throw claude.problem(503, 'overloaded'); });
    claude.when('GET', SESSIONS, () => { throw claude.problem(503, 'overloaded'); }, 4);
    r = await start();
    check('when nobody knows, the room stays taken', (await run(r.body.id)).status === 'reserved' && (await month()).reserved === 500);
    clock.advance(6 * MINUTE);
    now = (await get('run-events', `?id=${r.body.id}`)).body.run;
    check('and is given back once it is clear it never started', now.status === 'failed' && (await month()).reserved === 0, now);

    /* ---- watching ---------------------------------------------------------------------- */
    await ready();
    let [rid, sid] = await running();
    claude.say(sid, 'agent.thinking');
    const step = claude.say(sid, 'agent.tool_use', { name: 'bash', input: { command: 'npm test' } });
    claude.say(sid, 'agent.tool_result', { tool_use_id: step.id, is_error: true, content: [{ type: 'text', text: 'boom' }] });
    claude.say(sid, 'agent.tool_use', { name: 'constructor', input: {} });
    claude.say(sid, 'agent.message', { content: [{ type: 'text', text: 'Encontrei <b>um</b> bug' }] });
    claude.spend(sid, 120);
    clock.advance(20 * 1000);
    r = await get('run-events', `?id=${rid}`);
    const texts = r.body.events.map(e => e.text);
    check('what it does is told in plain words', texts.includes('Corre os testes do site') && texts.includes('Encontrei <b>um</b> bug') && texts.includes('Usa a ferramenta constructor'), texts);
    check('the command is a detail', r.body.events.find(e => e.kind === 'step').detail === 'npm test');
    check('a step that failed points at it', r.body.events.find(e => e.kind === 'error').of === step.id);
    check('its thinking is not shown', r.body.events.every(e => e.text));
    check('the cost is up to date', r.body.run.cost === 120 && (await month()).spent === 120 && (await month()).reserved === 380, r.body.run);
    claude.say(sid, 'agent.tool_use', { name: 'read', input: { file_path: '/workspace/cubinghq/timer.js' } });
    r = await get('run-events', `?id=${rid}&since=${encodeURIComponent(r.body.since)}`);
    check('asking again brings what is new', r.body.events.some(e => e.text === 'Lê timer.js'));
    check('a bad date is refused', (await get('run-events', `?id=${rid}&since=x`)).status === 400);
    for (const bad of ['', 'x', '../sessions', `${rid}/key`]) check(`the id "${bad}" is refused`, (await get('run', `?id=${encodeURIComponent(bad)}`)).status === 400);
    check('a run that does not exist is a 404', (await get('run', '?id=1700000000000-00000000')).status === 404);

    /* ---- the end, collected many times ------------------------------------------------------ */
    claude.leave(sid, 'report.json', '{"old": true}');
    clock.advance(1000);
    claude.leave(sid, 'report.json', report({ bugs: [{ ...JSON.parse(EXAMPLE).bugs[0], key: 'bug-um' }, { ...JSON.parse(EXAMPLE).bugs[0], key: 'bug-dois' }, { title: 'mau' }], ideas: [] }));
    claude.leave(sid, 'evidence/prova.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]));
    claude.leave(sid, 'evidence/pagina.html', '<script>alert(1)</script>');
    claude.session(sid).outcome_evaluations.push({ result: 'satisfied', explanation: 'Bem feito' });
    claude.spend(sid, 234);
    claude.end(sid);
    await Promise.all([sync(rid), sync(rid), get('run-events', `?id=${rid}`), get('runs'), sync(rid)]);
    for (let i = 0; i < 3; i++) await sync(rid);
    now = await run(rid);
    const bugs = await rtdb.get('coach/_admin/findings');
    check('it is done, with the newest report', now.status === 'done' && now.counts.bugs === 2 && now.counts.new === 2 && now.counts.refused === 1, now);
    check('each bug is there once', Object.keys(bugs).sort().join() === 'bug-dois,bug-um');
    check('and was seen once', Object.values(bugs).every(x => x.times === 1 && Object.keys(x.log).length === 1), bugs);
    check('the rest of its money is back', (await month()).spent === 234 && (await month()).reserved === 0, await month());
    check('the grade is kept', now.grade.result === 'satisfied');
    check('the area was looked at', (await rtdb.get('coach/_admin/areas/timer')).bugs === now.at);
    check('the suspicions are with the run', (await get('run', `?id=${rid}`)).body.suspicions.length === JSON.parse(EXAMPLE).suspicions.length);

    /* ---- the proofs --------------------------------------------------------------------------- */
    r = await get('run-file', `?id=${rid}&name=evidence/prova.png`);
    check('a picture is a picture', r.status === 200 && r.headers['content-type'] === 'image/png' && /^inline/.test(r.headers['content-disposition']) && r.body.length === 10);
    r = await get('run-file', `?id=${rid}&name=evidence/pagina.html`);
    check('a page is only text to download', r.headers['content-type'] === 'text/plain; charset=utf-8' && /^attachment/.test(r.headers['content-disposition']));
    check('and could do nothing anyway', r.headers['content-security-policy'] === "default-src 'none'; sandbox" && r.headers['x-content-type-options'] === 'nosniff');
    check('the folder does not matter', (await get('run-file', `?id=${rid}&name=prova.png`)).status === 200);
    check('a file it did not leave is a 404', (await get('run-file', `?id=${rid}&name=../../etc/passwd`)).status === 404);
    check('a run that ended by itself gets no higher limit', (await post('run-budget', { id: rid, limit: 800 })).body.error.code === 'not_at_limit');

    /* ---- the same bug again -------------------------------------------------------------------- */
    await rtdb.patch('coach/_admin/findings/bug-um', { status: 'resolved' });
    await rtdb.patch('coach/_admin/findings/bug-dois', { status: 'not_a_bug', title: 'Decidido' });
    await sync(rid);
    check('collecting an old run does not bring back what was solved', (await rtdb.get('coach/_admin/findings/bug-um')).status === 'resolved');
    clock.advance(MINUTE);
    [rid, sid] = await running();
    const again = JSON.parse(EXAMPLE).bugs[0];
    claude.leave(sid, 'report.json', report({ bugs: [{ ...again, key: 'bug-um', title: 'Novo título' }, { ...again, key: 'outro-nome', duplicateOf: 'bug-dois' }], ideas: [] }));
    claude.end(sid);
    await sync(rid);
    await sync(rid);
    const back = await rtdb.get('coach/_admin/findings/bug-um'), still = await rtdb.get('coach/_admin/findings/bug-dois');
    check('a solved bug seen again comes back', back.status === 'new' && back.returned === true && back.times === 2 && back.title === 'Novo título', back);
    check('a decision of the owner stays', still.status === 'not_a_bug' && still.times === 2 && still.title === 'Decidido', still);
    check('a duplicate is not a new entry', !(await rtdb.get('coach/_admin/findings/outro-nome')));
    now = await run(rid);
    check('and the run says so, however often it is collected', now.counts.new === 0 && now.counts.again === 1 && now.counts.returned === 1, now.counts);

    /* ---- what the owner said about it ----------------------------------------------------------- */
    await ready();
    const same = { ...again, severity: 'critical', category: 'functional', visibility: 'public' };
    const seenBefore = { status: 'new', severity: 'medium', category: 'functional', area: 'timer', firstSeen: 1, lastSeen: 1, times: 1 };
    await rtdb.set('coach/_admin/findings', {
        rated: { ...seenBefore, title: 'Antigo' }, secret: { ...seenBefore, title: 'Antigo', visibility: 'private' }, mine: { ...seenBefore, title: 'Escrito por mim', byHand: true },
    });
    await post('finding-update', { id: 'rated', severity: 'low' });
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', report({ bugs: ['rated', 'secret', 'mine'].map(key => ({ ...same, key })), ideas: [] }));
    claude.end(sid);
    await sync(rid);
    const { rated, secret, mine } = await rtdb.get('coach/_admin/findings');
    check('the newest description comes in', rated.title === again.title && secret.title === again.title && secret.severity === 'critical', secret);
    check('but not over the severity the owner chose', rated.severity === 'low', rated);
    check('nor what was private', secret.visibility === 'private', secret);
    check('nor what the owner wrote', mine.title === 'Escrito por mim' && mine.severity === 'medium' && mine.times === 2, mine);

    /* ---- the limit -------------------------------------------------------------------------------- */
    await ready();
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', report({ ideas: [] }));
    claude.spend(sid, 503);
    claude.end(sid, 'budget_reached');
    await sync(rid);
    now = await run(rid);
    check('at the limit it is partial, with what there was', now.status === 'partial' && now.stopReason === 'budget_reached' && now.counts.bugs === 1, now);
    check('a partial run does not count as having looked', !(await rtdb.get('coach/_admin/areas/timer')));
    check('what it spent over is counted', (await month()).spent === 503 && (await month()).reserved === 0);
    check('a little more is not enough', (await post('run-budget', { id: rid, limit: 520 })).status === 400);
    await settings({ limitMonth: 600 });
    r = await post('run-budget', { id: rid, limit: 800 });
    check('more than the month has is refused', r.status === 409 && r.body.error.code === 'over_month' && claude.session(sid).budget.max_list_cost.amount === '500', r.body);
    await settings({ limitMonth: null });
    await settings({ paused: true });
    check('nor does it go on while paused', (await post('run-budget', { id: rid, limit: 800 })).body.error.code === 'paused' && claude.session(sid).status === 'idle');
    await settings({ paused: null });
    clock.advance(MINUTE);
    claude.when('POST', /sessions\/sesn_\d+$/, () => { throw claude.problem(400, 'no'); });
    r = await post('run-budget', { id: rid, limit: 800 });
    check('a refusal leaves everything as it was', r.status === 502 && (await run(rid)).status === 'partial' && (await run(rid)).limit === 500 && (await month()).reserved === 0, r.body);
    r = await post('run-budget', { id: rid, limit: 800 });
    now = await run(rid);
    check('with a higher limit it goes on', r.status === 200 && now.status === 'running' && now.limit === 800 && claude.session(sid).status === 'running', r.body);
    check('and the difference is set aside', (await month()).spent === 503 && (await month()).reserved === 297, await month());
    check('while it runs, its limit is not raised again', (await post('run-budget', { id: rid, limit: 900 })).status === 409);
    clock.advance(MINUTE);
    claude.leave(sid, 'report.json', report({ bugs: [again, { ...again, key: 'mais-um' }], ideas: [] }));
    claude.spend(sid, 700);
    claude.end(sid);
    await sync(rid);
    now = await run(rid);
    const all = await rtdb.get('coach/_admin/findings');
    check('the second collection adds only what is new', now.status === 'done' && Object.keys(all).length === 2 && Object.values(all).every(x => x.times === 1), all);

    await ready();
    [rid, sid] = await running();
    claude.end(sid, 'budget_reached');
    clock.advance(MINUTE);
    await sync(rid);
    claude.when('POST', /sessions\/sesn_\d+$/, () => { throw claude.problem(503, 'x'); });
    claude.when('GET', /sessions\/sesn_\d+$/, () => undefined);
    claude.when('GET', /sessions\/sesn_\d+$/, () => { throw claude.problem(503, 'x'); }, 2);
    r = await post('run-budget', { id: rid, limit: 800 });
    check('not knowing whether it went on, the room stays taken', r.status === 502 && (await month()).reserved === 800, await month());
    await sync(rid);
    check('the end from before is not taken for a new one', (await run(rid)).status === 'running' && (await month()).reserved === 800, await run(rid));
    clock.advance(6 * MINUTE);
    await sync(rid);
    check('until it is clear that it did not', (await run(rid)).status === 'stopped' && (await month()).reserved === 0, await run(rid));
    clock.advance(11 * MINUTE);
    r = await post('run-budget', { id: rid, limit: 900 });
    check('raising a limit asks for the password', r.status === 403 && r.body.error.code === 'password_needed');

    /* ---- stopping ------------------------------------------------------------------------------------- */
    await ready();
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', report({ ideas: [] }));
    r = await post('run-stop', { id: rid });
    check('stopping interrupts it', r.status === 200 && claude.session(sid).status === 'idle');
    await sync(rid);
    check('and keeps what it had', (await run(rid)).status === 'partial' && (await run(rid)).counts.bugs === 1);
    check('what has ended cannot be stopped', (await post('run-stop', { id: rid })).status === 409);
    [rid, sid] = await running();
    await post('run-stop', { id: rid });
    await sync(rid);
    check('stopped with nothing is just stopped', (await run(rid)).status === 'stopped' && !(await run(rid)).error, await run(rid));

    await ready();
    const pair = [await running(), await running({ area: 'api' })];
    r = await post('settings-save', { change: { paused: true } });
    check('the switch stops everything', r.status === 200 && !r.body.unreached.length && pair.every(([, x]) => claude.session(x).status === 'idle'), r.body);
    await ready();
    [rid, sid] = await running();
    claude.when('POST', /events$/, () => { throw claude.problem(503, 'x'); });
    r = await post('settings-save', { change: { paused: true } });
    check('and says which it could not reach', r.body.unreached.join() === rid && (await rtdb.get('coach/_admin/settings')).paused === true, r.body);

    /* ---- endings that are not the good one ------------------------------------------------------------------- */
    for (const [reason, file, status, why] of [
        ['end_turn', null, 'failed', /sem deixar relatório/], ['terminated', null, 'failed', /terminou com um erro/],
        ['retries_exhausted', null, 'failed', /não respondeu/], ['refusal', null, 'failed', /recusou/],
        ['terminated', report({ ideas: [] }), 'partial', null], ['end_turn', '{', 'failed', /não é um JSON válido/], ['end_turn', '[]', 'failed', /formato/],
    ]) {
        await ready();
        [rid, sid] = await running();
        if (file) claude.leave(sid, 'report.json', file);
        claude.end(sid, reason);
        await sync(rid);
        now = await run(rid);
        check(`${reason} with ${file ? file.slice(0, 5) : 'no report'} is ${status}`, now.status === status && (why ? why.test(now.error) : !now.error), now);
        check('and gives the money back', (await month()).reserved === 0);
    }
    check('a report that came late can still be collected', await (async () => {
        await ready();
        [rid, sid] = await running();
        claude.end(sid);
        await sync(rid);
        const early = (await run(rid)).status;
        claude.leave(sid, 'report.json', report({ ideas: [] }));
        await sync(rid);
        return early === 'failed' && (await run(rid)).status === 'done' && !(await run(rid)).error;
    })());
    check('files that are gone do not undo what was collected', await (async () => {
        claude.when('GET', /files$/, () => ({ data: [], has_more: false }), 9);
        await sync(rid);
        return (await run(rid)).status === 'done' && (await run(rid)).counts.bugs === 1;
    })());
    await ready();
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', report({ ideas: [] }));
    claude.end(sid);
    claude.when('GET', /files$/, () => ({ data: [], has_more: false }));
    await sync(rid);
    check('files that take a moment to show up are waited for', (await run(rid)).status === 'done' && claude.count('GET', /files$/) === 2, await run(rid));

    await ready();
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', ' '.repeat(2 * 1024 * 1024 + 1));
    claude.leave(sid, 'evidence/enorme.png', ' '.repeat(4 * 1024 * 1024 + 1));
    claude.end(sid);
    await sync(rid);
    r = await get('run-file', `?id=${rid}&name=evidence/enorme.png`);
    check('what is too big is said, without fetching it', /mais de 2 MB/.test((await run(rid)).error) && r.status === 413 && claude.count('GET', /content$/) === 0, r.body);

    /* ---- the server stopping half way ---------------------------------------------------------------------------- */
    await ready();
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', report({ ideas: [], bugs: [again, { ...again, key: 'mais-um' }] }));
    claude.end(sid);
    let writes = 0;
    db.before = (method, path) => { if (method === 'PUT' && /findings/.test(path) && ++writes === 2) throw new Error('gone'); };
    r = await sync(rid);
    check('a storage failure half way is said', r.status === 503 && (await run(rid)).status === 'running', r.body);
    db.before = null;
    await sync(rid);
    const whole = await rtdb.get('coach/_admin/findings');
    check('and the next one finishes the job', (await run(rid)).status === 'done' && Object.values(whole).length === 2 && Object.values(whole).every(x => x.times === 1), whole);
    check('counting all as new', (await run(rid)).counts.new === 2);

    await ready();
    [rid, sid] = await running();
    claude.leave(sid, 'report.json', report({ ideas: [] }));
    claude.end(sid);
    await rtdb.patch(`coach/_admin/runs/${rid}`, { status: 'collecting', collectingAt: Date.now(), claim: 'somebody' });
    await sync(rid);
    check('while somebody collects, nobody else does', (await run(rid)).status === 'collecting' && !(await rtdb.get('coach/_admin/findings')));
    clock.advance(2 * MINUTE);
    await sync(rid);
    check('unless they were cut off', (await run(rid)).status === 'done');

    /* ---- the month turning ------------------------------------------------------------------------------------------- */
    await ready();
    const ledger = require('../api/admin/_lib/ledger.js');
    check('months are Lisbon\'s', ledger.monthOf(Date.UTC(2026, 6, 31, 23, 30)) === '2026-08' && ledger.monthOf(Date.UTC(2026, 11, 31, 23, 30)) === '2026-12');
    [rid, sid] = await running();
    const started = ledger.monthOf(Date.now());
    while (ledger.monthOf(Date.now()) === started) clock.advance(12 * 60 * MINUTE);
    cookie = await signIn();
    claude.spend(sid, 100);
    const turned = await month();
    check('what is still running keeps its room in the new month', turned.reserved === 400 && turned.spent === 0, turned);
    await running({ area: 'api' });
    check('and its place among the two', (await start({ area: 'fights' })).status === 409);
    claude.end(sid, 'budget_reached');
    await sync(rid);
    check('a run of another month does not go on', (await post('run-budget', { id: rid, limit: 800 })).body.error.code === 'old_month');

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
