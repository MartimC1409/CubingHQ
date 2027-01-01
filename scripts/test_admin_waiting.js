/* Tests what happens to the agents when the usage of the Claude plan is
   spent: they wait with all they have, they are woken at the hour it comes
   back, and go on in a new session from where they were. Also what happens
   when the hour is not known, when the alarm does not ring and when an old
   session comes back.

   Run: node scripts/test_admin_waiting.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { claude, github, queue, codeIn, tell, clock, db, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const runs = require('../api/admin/_lib/runs.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const MINUTE = 60 * 1000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const EXAMPLE = JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/agente-scout.md'), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString('base64');
let cookie, clicks = 0;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const start = (more) => post('run-start', { agent: 'bugs', area: 'timer', notes: '', key: `click-number-${String(++clicks).padStart(6, '0')}`, ...more });
const run = (id) => rtdb.get(`coach/_admin/runs/${id}`);
const feed = async () => Object.values(await rtdb.get('coach/_admin/feed') || {}).map(line => line.what);
const lastCode = () => codeIn(claude.sessions.at(-1).text);
const report = (change) => JSON.stringify({ ...EXAMPLE, mode: 'bugs', ideas: [], ...change });
const spent = (headers) => () => claude.problem(429, 'rate_limit_error', 'x', headers);
async function running(more) {
    const r = await start(more);
    if (r.status !== 200) throw new Error(r.text);
    const code = lastCode();
    await tell(code, { step: 'O agente começou', hello: true });
    return [r.body.id, code];
}
/** Everything new, on a Vercel with queues. A day goes by between two of these, and the session with it. */
async function ready() { fresh(); queue.on(); cookie = await signIn(); }
async function later(ms) { clock.advance(ms); cookie = await signIn(); }

(async () => {
    /* ---- the limit, in the middle of the work ------------------------------- */
    await ready();
    let [id, code] = await running();
    await tell(code, { step: 'Confirmei um bug' });
    await tell(code, { file: { name: 'evidence/a.png', data: PNG } });
    await tell(code, { half: '{"words":{"notas.md":"falta o DNF"}}' });
    const until = Date.now() + 3 * HOUR;
    let r = await tell(code, { pause: { until } });
    let now = await run(id);
    check('an agent without usage waits', r.status === 200 && now.status === 'waiting' && now.until === until, now);
    check('until a little after it comes back', now.resumeAt > until && now.resumeAt - until <= MINUTE, now.resumeAt - until);
    check('and the panel asked to be woken then', now.alarm === true && queue.messages.length === 1 && Math.abs(queue.messages[0].at - now.resumeAt) < 2000 && queue.messages[0].body.at === now.resumeAt, queue.messages);
    check('it keeps its place', Object.keys(await rtdb.get('coach/_admin/open')).length === 1);
    r = (await get('live')).body.runs[0];
    check('the page sees it waiting, and until when', r.status === 'waiting' && r.resumeAt === now.resumeAt && r.until === until && r.alarm === true && !r.ended && !r.quiet, r);
    check('the owner is told', (await feed()).filter(what => what === 'run-waiting').length === 1);
    await tell(code, { term: { command: 'npm test', text: 'x', code: 0 } });
    check('what was still being written does not wake it', (await run(id)).status === 'waiting');

    await later(2 * HOUR);
    await get('live');
    check('before its time nothing starts', (await queue.deliver()).length === 0 && claude.asked === 1 && (await run(id)).status === 'waiting');
    await later(HOUR + MINUTE);
    check('at its time the queue calls', (await queue.deliver()).join() === '200' && !queue.messages.length, queue.messages);
    now = await run(id);
    check('and the same run goes on, in a new session', now.status === 'starting' && claude.sessions.length === 2 && now.session === claude.sessions[1].id && Object.keys(await rtdb.get('coach/_admin/runs')).length === 1, now);
    const { text } = claude.sessions[1], next = lastCode();
    check('which is told that it goes on', /## Continuação\n.*não recomeces/.test(text) && !/Continuação/.test(claude.sessions[0].text) && text.includes('Área: timer'), text.slice(0, 600));
    check('with a code of its own', next !== code && next.startsWith(`${id}.`));
    check('the owner is told that too', (await feed()).at(-1) === 'run-resumed', await feed());
    check('and it is not quiet for having waited', (await get('run', `?id=${id}`)).body.run.quiet === false, (await get('run', `?id=${id}`)).body);

    r = await tell(code, { step: 'Voltei' });
    check('the old session, if it comes back, is sent away', r.status === 410 && r.body.error.code === 'moved' && /continuou noutra sessão/.test(r.body.error.message), r.body);
    check('and so is its usage limit', (await tell(code, { pause: {} })).status === 410 && (await run(id)).status === 'starting');
    r = await tell(next, { hello: true, step: 'O agente começou' });
    check('the new one is given what there was', r.body.before.half && r.body.before.files.join() === 'evidence/a.png' && r.body.before.steps.join() === 'O agente começou,Confirmei um bug', r.body);
    check('its work as it stood', (await tell(next, { want: 'half' })).body.kept === '{"words":{"notas.md":"falta o DNF"}}');
    check('and its proofs', (await tell(next, { want: 'evidence/a.png' })).body.kept === PNG && (await tell(next, { want: 'evidence/../x' })).body.kept === null);
    await tell(next, { report: report(), final: true });
    now = await run(id);
    check('it ends as any other', now.status === 'done' && Object.keys(await rtdb.get('coach/_admin/findings')).length === 1 && !(await rtdb.get('coach/_admin/open')), now);
    check('and the unfinished work is thrown away', !(await rtdb.get('coach/_admin/halves')));

    /* ---- every one of them at once ---------------------------------------------- */
    await ready();
    const all = [];
    for (let i = 0; i < runs.MAX_OPEN; i++) all.push(await running({ area: 'auto' }));
    const back = Date.now() + HOUR;
    await Promise.all(all.map(([, c]) => tell(c, { pause: { until: back } })));
    check('all of them wait', (await get('live')).body.runs.every(x => x.status === 'waiting'));
    await later(HOUR + MINUTE);
    await queue.deliver();
    check('and all of them go on, each once', claude.sessions.length === 2 * runs.MAX_OPEN && (await get('live')).body.runs.every(x => x.status === 'starting'), claude.sessions.length);
    await Promise.all([runs.wake(), runs.wake(), get('live')]);
    check('however many times it is asked', claude.sessions.length === 2 * runs.MAX_OPEN);

    await ready();
    [id, code] = await running();
    await tell(code, { pause: { until: Date.now() + HOUR } });
    await later(HOUR + MINUTE);
    await Promise.all([queue.deliver(), get('live'), get('live'), runs.wake()]);
    check('two at the same moment start one session', claude.sessions.length === 2, claude.sessions.length);

    /* ---- starting without usage --------------------------------------------------- */
    await ready();
    claude.next = spent({ 'retry-after': '1500' });
    r = await start();
    id = r.body.id;
    now = await run(id);
    check('one that cannot start yet waits instead of failing', r.status === 200 && now.status === 'waiting' && Math.abs(now.until - Date.now() - 25 * MINUTE) < 2000 && now.alarm === true, now);
    check('and is announced as waiting', (await feed()).join() === 'run-waiting');
    r = await start({ area: 'api' });
    check('another does not even ask', r.status === 200 && claude.asked === 1 && (await run(r.body.id)).until === now.until, await run(r.body.id));
    await later(26 * MINUTE);
    await queue.deliver();
    check('both start at the hour', claude.sessions.length === 2 && (await run(id)).status === 'starting' && (await run(r.body.id)).status === 'starting');
    check('from the beginning, since nothing was done', claude.sessions.every(s => !/Continuação/.test(s.text)));
    check('with codes that work', (await tell(lastCode(), { step: 'x', hello: true })).status === 200);

    for (const [status, message] of [[403, "You've hit your weekly limit"], [400, 'Usage limit reached for this account']]) {
        await ready();
        claude.next = () => claude.problem(status, 'x', message);
        r = await start();
        check(`“${message}” is a limit whatever its number`, r.status === 200 && (await run(r.body.id)).status === 'waiting', r.body);
    }

    /* ---- an hour that nobody knows --------------------------------------------------- */
    await ready();
    claude.next = spent();
    id = (await start()).body.id;
    const waits = [];
    for (let i = 0; i < 6; i++) {
        now = await run(id);
        waits.push(Math.round((now.resumeAt - Date.now()) / MINUTE));
        check('it does not say an hour it does not know', now.until === undefined && now.status === 'waiting', now);
        claude.next = i < 5 ? spent() : null;
        await later(now.resumeAt - Date.now() + 1000);
        await queue.deliver();
    }
    check('it asks again, each time less often', waits.join() === '5,10,20,30,30,30', waits);
    check('until there is usage', (await run(id)).status === 'starting' && claude.sessions.length === 1);
    check('saying it once', (await feed()).join() === 'run-waiting,run-resumed', await feed());
    await ready();
    [id, code] = await running();
    for (const bad of [Date.now() - HOUR, Date.now() + 30 * DAY, 'amanhã', null]) {
        await tell(code, { pause: { until: bad } });
        now = await run(id);
        check(`${bad} is not an hour to wait for`, now.status === 'waiting' && !now.until && now.resumeAt > Date.now() && now.resumeAt < Date.now() + HOUR, now);
    }
    await tell(code, { step: 'Afinal continuei' });
    now = await run(id);
    check('if that same session goes on by itself, it is working again', now.status === 'running' && !now.resumeAt && !now.until, now);
    await tell(code, { pause: {} });
    check('and the next wait is counted from the start', Math.round(((await run(id)).resumeAt - Date.now()) / MINUTE) === 5);
    await tell(code, { step: 'Continuei outra vez' });
    await later(HOUR);
    await queue.deliver();
    check('and nobody starts another', claude.sessions.length === 1 && !queue.messages.length);

    /* ---- a week ------------------------------------------------------------------------ */
    await ready();
    [id, code] = await running();
    await tell(code, { pause: { until: Date.now() + 7 * DAY - HOUR } });
    const { resumeAt } = await run(id);
    check('the queue is not asked for more than it takes', queue.messages[0].at < resumeAt - 12 * HOUR, queue.messages);
    await later(6 * DAY + MINUTE);
    await queue.deliver();
    check('woken early, it asks again', (await run(id)).status === 'waiting' && queue.messages.length === 1 && Math.abs(queue.messages[0].at - resumeAt) < 2000, queue.messages);
    await later(DAY);
    await queue.deliver();
    check('and after a week it still goes on', (await run(id)).status === 'starting' && claude.sessions.length === 2);
    check('with a code that is good from now', (await tell(lastCode(), { step: 'x', hello: true })).status === 200);
    await later(49 * HOUR);
    check('and not for ever', (await tell(lastCode(), { step: 'x' })).status === 401);

    /* ---- an alarm that does not ring ---------------------------------------------------- */
    for (const [what, prepare] of [['a queue that fails', () => { queue.broken = 500; }], ['no queue', () => queue.reset()], ['no connection', () => { queue.fetch = ((old) => () => { queue.fetch = old; throw new TypeError('fetch failed'); })(queue.fetch); }]]) {
        await ready();
        prepare();
        [id, code] = await running();
        r = await tell(code, { pause: { until: Date.now() + HOUR } });
        check(`${what}: it waits all the same, and says that the hour is not certain`, r.status === 200 && (await run(id)).status === 'waiting' && (await run(id)).alarm === false, await run(id));
        await later(HOUR + MINUTE);
        r = (await get('live')).body.runs[0];
        check(`${what}: with the panel open it goes on`, r.status === 'starting' && claude.sessions.length === 2, r);
    }
    await ready();
    process.env.CRON_SECRET = 'cron';
    [id, code] = await running();
    await tell(code, { pause: { until: Date.now() + HOUR } });
    await later(HOUR + MINUTE);
    const daily = { statusCode: 200, setHeader() { }, end() { } };
    await rtdb.set('coach/_alerts_meta', { lastRun: Date.now() });
    await require('../api/auth/_alerts.js').cron({ method: 'GET', headers: { authorization: 'Bearer cron' }, query: {} }, daily);
    check('and otherwise once a day', daily.statusCode === 200 && (await run(id)).status === 'starting');

    /* ---- the message of the queue -------------------------------------------------------- */
    await ready();
    [id, code] = await running();
    await tell(code, { pause: { until: Date.now() + HOUR } });
    await later(HOUR + MINUTE);
    db.down = true;
    check('when the database fails the message is not thrown away', (await queue.deliver())[0] === 503 && queue.messages.length === 1);
    db.down = false;
    await queue.deliver();
    check('and it comes again', (await run(id)).status === 'starting' && !queue.messages.length);
    const wake = (method, body) => new Promise((done) => { const res = { statusCode: 200, setHeader() { }, end() { done(res.statusCode); } }; require('../api/admin/wake.js')({ method, body, url: '/api/admin/wake', socket: {}, headers: { 'content-type': 'application/json' } }, res); });
    check('called by somebody else it does nothing', await wake('POST', {}) === 200 && await wake('GET') === 405 && claude.sessions.length === 2);
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8')).functions, names = Object.keys(config);
    check('vercel.json gives the queue to it, before the rule for the others', config['api/admin/wake.js'].experimentalTriggers[0].topic === 'admin-wake' && names.indexOf('api/admin/wake.js') < names.indexOf('api/admin/**/*.js'));

    /* ---- the owner ------------------------------------------------------------------------- */
    await ready();
    [id, code] = await running();
    check('one that is working is not started again', (await post('run-resume', { id })).status === 409 && claude.sessions.length === 1);
    await tell(code, { report: report(), pause: { until: Date.now() + 5 * HOUR } });
    claude.next = spent();
    r = await post('run-resume', { id });
    check('asked too early, it goes on waiting', r.status === 200 && r.body.run.status === 'waiting' && r.body.run.resumeAt < Date.now() + HOUR, r.body);
    r = await post('run-resume', { id });
    check('asked when there is usage, it goes on at once', r.status === 200 && r.body.run.status === 'starting' && claude.sessions.length === 2, r.body);
    check('no secret in the answer', !/"(turn|waits|by)"/.test(r.text) && !r.text.includes(lastCode().split('.').at(-1)));
    check('it is in the activity log', (await get('audit')).body.entries.some(e => e.action === 'run-resume' && e.target === id));
    clock.advance(16 * MINUTE);
    r = await post('run-resume', { id });
    check('one that never spoke can be started again', r.status === 200 && claude.sessions.length === 3 && (await tell(codeIn(claude.sessions[1].text), { step: 'x' })).status === 410);
    await tell(lastCode(), { pause: {} });
    r = await post('run-stop', { id });
    check('one that waits can be stopped, and what it had is kept', r.body.run.status === 'partial' && !r.body.run.resumeAt && Object.keys(await rtdb.get('coach/_admin/findings')).length === 1, r.body);
    await later(HOUR);
    await queue.deliver();
    check('and then it stays stopped', claude.sessions.length === 3 && (await run(id)).status === 'partial');
    check('one that ended is not started again', (await post('run-resume', { id })).status === 409);

    await ready();
    [id, code] = await running();
    await tell(code, { pause: { until: Date.now() + HOUR } });
    await post('settings-save', { change: { paused: true } });
    check('pausing the agents ends the ones that wait too', (await run(id)).status === 'stopped');

    await ready();
    [id, code] = await running();
    await tell(code, { pause: { until: Date.now() + HOUR } });
    await later(HOUR + MINUTE);
    claude.next = () => claude.problem(401, 'authentication_error', 'x');
    await queue.deliver();
    now = await run(id);
    check('what goes wrong when it is time loses nothing', now.status === 'waiting' && /SCOUT_TOKEN/.test(now.error) && now.resumeAt > Date.now() && queue.messages.length === 1, now);
    await later(11 * MINUTE);
    await queue.deliver();
    check('and it goes on when it is right', (await run(id)).status === 'starting' && !(await run(id)).error);

    /* ---- a change half done ------------------------------------------------------------------- */
    await ready();
    [id, code] = await running({ agent: 'construtor', area: 'site', notes: 'Muda o b' });
    await tell(code, { half: '{"files":[{"path":"timer.js"}]}' });
    await tell(code, { pause: { until: Date.now() + HOUR } });
    check('an unfinished change is not a proposal', !(await rtdb.get('coach/_admin/changes')));
    await post('run-stop', { id });
    check('not even if the owner stops it there', (await run(id)).status === 'stopped' && !(await rtdb.get('coach/_admin/changes')) && !(await rtdb.get('coach/_admin/halves')));
    check('GitHub was not asked for anything', !github.pulls.size);

    /* ---- codes -------------------------------------------------------------------------------- */
    const first = '1798800000000-aaaaaaaa', turn = `${Date.now()}-bbbbbbbb`;
    check('a code says which session it is for', runs.runOf(runs.codeOf(first, turn)).turn === turn);
    const [a, b, c] = runs.codeOf(first, turn).split('.'), plain = runs.codeOf(turn).split('.');
    for (const [what, forged] of [['another turn', `${a}.${Date.now()}-cccccccc.${c}`], ['another run', `${b}.${b}.${c}`], ['no turn', `${a}.${c}`], ['the code of the first session with a turn', `${plain[0]}.${turn}.${plain[1]}`], ['one more part', `${a}.${b}.${b}.${c}`], ['nothing', ''], ['only a signature', `.${c}`]]) check(`${what}: refused`, runs.runOf(forged) === null);
    for (const half of [{ a: 1 }, 'x'.repeat(4.4 * 1024 * 1024)]) check('unfinished work has to be text, and not endless', [400, 413].includes((await tell(runs.codeOf(turn), { half })).status));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
