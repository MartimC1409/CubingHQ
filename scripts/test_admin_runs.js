/* Tests a run of the Scout from the click to the results: starting its task
   on Claude, answers that get lost, two clicks at once, what the agent may
   send and with which code, and ending as many times as anybody likes.

   Run: node scripts/test_admin_runs.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { claude, codeIn, tell, clock, db, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { MAX_OPEN } = require('../api/admin/_lib/runs.js');
const EXAMPLE = fs.readFileSync(path.join(__dirname, '../docs/agente-scout.md'), 'utf8').match(/```json\n([\s\S]*?)\n```/)[1];

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
const logged = [];
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? logged.push(args.join(' ')) : log(...args)))(console.error);

const MINUTE = 60 * 1000;
const ASK = { agent: 'bugs', area: 'timer', notes: '' };
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
let cookie, clicks = 0;

const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const start = (more) => post('run-start', { ...ASK, key: `click-number-${String(++clicks).padStart(6, '0')}`, ...more });
const run = (id) => rtdb.get(`coach/_admin/runs/${id}`);
const settings = (change) => rtdb.patch('coach/_admin/settings', change);
const report = (change) => JSON.stringify({ ...JSON.parse(EXAMPLE), ...change });
const findings = async () => (await rtdb.get('coach/_admin/findings')) || {};
const places = async () => Object.keys(await rtdb.get('coach/_admin/open') || {}).length;
const again = JSON.parse(EXAMPLE).bugs[0];

async function ready() {
    fresh();
    cookie = await signIn();
}
/** A run the agent has already answered to. @returns [its id, its code] */
async function running(more) {
    const r = await start(more);
    if (r.status !== 200) throw new Error(r.text);
    const code = codeIn(claude.sessions.at(-1).text);
    const hello = await tell(code, { step: 'O agente começou' });
    if (hello.status !== 200) throw new Error(hello.text);
    return [r.body.id, code];
}

(async () => {
    /* ---- before it is connected ------------------------------------------ */
    for (const [name, value] of [['SCOUT_URL', ''], ['SCOUT_TOKEN', ''], ['SCOUT_URL', 'https://evil.example/trig_1/x'], ['SCOUT_TOKEN', 'a b']]) {
        await ready();
        process.env[name] = value;
        const r = await start();
        check(`with ${name} "${value}" it says what to do`, r.status === 409 && r.body.error.code === 'not_set_up' && claude.asked === 0, r.body);
        check('and the list still opens, saying so', (await get('runs')).body.ready === false);
    }
    await ready();
    for (const good of ['trig_01TestTask', 'https://api.anthropic.com/v1/claude_code/routines/trig_01TestTask/fire', 'https://api.anthropic.com/v1/claude_code/routines/trig_01TestTask']) {
        process.env.SCOUT_URL = ` ${good} `;
        check(`${good} will do`, require('../api/admin/_lib/claude.js').connections().SCOUT_URL === 'ok');
    }

    /* ---- the request ------------------------------------------------------- */
    await ready();
    let r = await start({ notes: 'Olha para o +2' });
    check('a run starts', r.status === 200 && r.body.id, r.body);
    const id = r.body.id;
    const [s] = claude.sessions;
    check('with one request', claude.asked === 1);
    check('that says what to do and where', /^Modo: bugs$/m.test(s.text) && /^Área: timer /m.test(s.text) && s.text.includes('Olha para o +2'));
    check('and carries a code for this run', codeIn(s.text).startsWith(`${id}.`));
    check('and no secret of the panel', ![claude.TOKEN, process.env.ADMIN_SESSION_SECRET, process.env.ADMIN_PASSWORD, process.env.FIREBASE_DB_SECRET].some(x => s.text.includes(x)));
    let now = await run(id);
    check('it is starting, and knows its conversation', now.status === 'starting' && now.session === s.id, now);
    check('the code is not kept', !JSON.stringify(await rtdb.get('coach')).includes(codeIn(s.text).split('.')[1]));
    check('it is in the activity log', (await get('audit')).body.entries.some(e => e.action === 'run-start' && e.target === id));
    const page = (await get('run', `?id=${id}`)).text + (await get('runs')).text + (await get('run-steps', `?id=${id}`)).text;
    check('no internal field reaches the page', !/"(key|claim|by|turn|waits|collectingAt)"/.test(page) && !page.includes(codeIn(s.text).split('.')[1]));

    /* ---- what is refused ------------------------------------------------------ */
    for (const [what, more] of [
        ['no agent', { agent: undefined }], ['an agent with a strange name', { agent: { id: 'bugs' } }], ['an area that does not exist', { area: 'x' }], ['the whole site, for bugs', { area: 'site' }], ['endless notes', { notes: 'a'.repeat(2001) }],
        ['notes that are not text', { notes: { a: 1 } }], ['no key', { key: undefined }], ['a strange key', { key: '../../../../../../x' }],
    ]) check(`${what} is refused`, (await start(more)).status === 400);
    check('and none of it left anything behind', claude.asked === 1 && Object.keys(await rtdb.get('coach/_admin/runs')).length === 1);

    /* ---- the places ------------------------------------------------------------ */
    check('an agent that does not exist is a 404', (await start({ agent: 'x' })).status === 404 && (await start({ agent: '1700000000000-00000000' })).status === 404);
    for (let i = 2; i <= MAX_OPEN; i++) check(`${i} at the same time fit`, (await start({ area: 'auto' })).status === 200);
    check('each in an area of its own', new Set(Object.values(await rtdb.get('coach/_admin/runs')).map(x => x.area)).size === MAX_OPEN && MAX_OPEN > 4);
    r = await start({ area: 'api' });
    check('one more does not', r.status === 409 && r.body.error.code === 'too_many' && r.body.error.message.includes(`Já há ${MAX_OPEN} `), r.body);
    check('and leaves nothing behind', Object.keys(await rtdb.get('coach/_admin/runs')).length === MAX_OPEN && claude.asked === MAX_OPEN);
    check('the page knows how many there can be', (await get('runs')).body.max === MAX_OPEN);
    await ready();
    for (let i = 1; i < MAX_OPEN; i++) await running({ area: 'auto' });
    const [a, b] = await Promise.all([start({ area: 'fights' }), start({ area: 'api' })]);
    check('two at once cannot both take the last place', [a, b].filter(x => x.status === 200).length === 1 && claude.asked === MAX_OPEN, [a.body, b.body]);

    await ready();
    const twice = { key: 'the-same-click-twice' };
    const both = await Promise.all([start(twice), start(twice)]);
    check('a double click is one run', both[0].body.id === both[1].body.id && claude.asked === 1, both.map(x => x.body));
    check('and there is one in the list, in one place', await places() === 1 && (await get('runs')).body.rows.length === 1);

    await ready();
    await settings({ paused: true });
    r = await start();
    check('while paused nothing starts', r.status === 409 && r.body.error.code === 'paused' && claude.asked === 0);
    await settings({ paused: null });
    claude.next = async () => { await settings({ paused: true }); };
    r = await start();
    check('pausing in the middle of a start ends it', r.status === 200 && (await run(r.body.id)).status === 'stopped' && await places() === 0);
    check('and its agent is told so', (await tell(codeIn(claude.sessions[0].text), { step: 'x' })).status === 410);

    await ready();
    clock.advance(11 * MINUTE);
    check('no password is asked to start', (await start()).status === 200);

    /* ---- which area is next -------------------------------------------------------- */
    await ready();
    const [first] = await running({ area: 'auto' });
    check('automatic starts with the first area never looked at', (await run(first)).area === 'timer');
    const [second] = await running({ area: 'auto' });
    check('and skips the one being looked at', (await run(second)).area === 'vcube');
    r = await post('run-context', { agent: 'bugs', area: 'auto', notes: 'x' });
    check('the preview is what would be sent, for the area it would be', r.status === 200 && r.body.area === 'daily' && /Área: daily/.test(r.body.text), r.body);
    check('without a code that works', !codeIn(r.body.text) && /^Código: \(/m.test(r.body.text));

    const [whole, wholeCode] = await running({ agent: 'ideias', area: 'site' });
    check('ideas can be looked for in the whole site', (await run(whole)).area === 'site' && /^Área: site \(Todo o site\)$/m.test(claude.sessions.at(-1).text));
    const spread = ['trainers', undefined].map((area, i) => ({ ...JSON.parse(EXAMPLE).ideas[0], key: `idea-${i}`, area }));
    r = await tell(wholeCode, { report: report({ bugs: [], ideas: spread }), final: true });
    const kept = await rtdb.get('coach/_admin/ideas');
    check('and each one is kept in its area', r.status === 200 && kept['idea-0'].area === 'trainers' && kept['idea-1'].area === 'site', r.body);
    check('the panel knows when that was', (await get('runs')).body.whole.features === (await run(whole)).at && Object.keys(await rtdb.get('coach/_admin/areas')).join() === 'site');
    check('and automatic still has every area to see', (await post('run-context', { agent: 'ideias', area: 'auto' })).body.area === 'daily');
    const { AREAS } = require('../api/admin/_agents/areas.js');
    await rtdb.set('coach/_admin/open', null);
    await rtdb.set('coach/_admin/areas', Object.fromEntries(AREAS.map(({ id: name }, i) => [name, { bugs: 1000 + (i + 3) % AREAS.length, features: 1000 + (i + 5) % AREAS.length }])));
    const oldest = async (agent) => (await post('run-context', { agent, area: 'auto' })).body.area;
    check('once all were seen, the one left alone the longest is next', await oldest('bugs') === AREAS.at(-3).id && await oldest('ideias') === AREAS.at(-5).id, [await oldest('bugs'), await oldest('ideias')]);
    const sent = async (more) => /Reports de visitantes/.test((await post('run-context', { agent: 'bugs', area: 'timer', ...more })).body.text);
    check('with visitors\' reports only when they are allowed', !(await sent()));
    check('or asked to be shown', await sent({ reports: true }));

    /* ---- when Claude says no ---------------------------------------------------------- */
    for (const [status, type, message, headers, expected] of [
        [400, 'invalid_request_error', 'The routine is paused.', {}, /está em pausa no Claude/], [400, 'invalid_request_error', 'text too long', {}, /recusou o pedido/],
        [401, 'authentication_error', `the token ${claude.TOKEN} does not match`, {}, /SCOUT_TOKEN/], [403, 'permission_error', 'x', {}, /subscrição/], [404, 'not_found_error', 'x', {}, /SCOUT_URL/],
        [503, 'overloaded_error', 'x', {}, /muita procura/],
    ]) {
        await ready();
        logged.length = 0;
        claude.next = () => claude.problem(status, type, message, headers);
        r = await start();
        check(`${status} is explained`, r.status === 502 && expected.test(r.body.error.message), r.body);
        const [row] = Object.values(await rtdb.get('coach/_admin/runs'));
        check('the run says why it failed, and frees its place', row.status === 'failed' && row.error === r.body.error.message && await places() === 0 && claude.asked === 1, row);
        check('the token is neither shown nor logged', !r.text.includes(claude.TOKEN) && !logged.join().includes(claude.TOKEN) && logged.length > 0, logged);
    }

    // Asking twice would start two: when nobody knows, the agent itself will tell.
    for (const [what, next] of [
        ['no answer', () => { throw new TypeError('fetch failed'); }], ['a 500', () => claude.problem(500, 'api_error', 'x')], ['an answer that is not JSON', () => new Response('<html>')],
        ['a session with a strange name', () => Response.json({ claude_code_session_id: 'javascript:alert(1)' })], ['nothing in it', () => Response.json(null)],
    ]) {
        await ready();
        claude.next = next;
        r = await start();
        now = await run(r.body.id);
        check(`${what}: the run waits for the agent`, r.status === 200 && now.status === 'starting' && !now.session && /não respondeu a tempo/.test(now.error) && await places() === 1 && claude.asked === 1, now);
    }
    // The fake never got to it, so the code is made here as the server does.
    const code = require('../api/admin/_lib/runs.js').codeOf(r.body.id);
    await tell(code, { step: 'O agente começou', session: 'session_01Abc' });
    now = await run(r.body.id);
    check('and when it speaks, all is well', now.status === 'running' && now.session === 'session_01Abc' && !now.error, now);
    await tell(code, { session: 'session_02Other' });
    check('its conversation does not change', (await run(r.body.id)).session === 'session_01Abc');
    check('a strange one is refused', (await tell(code, { session: 'https://x' })).status === 400);

    /* ---- the code -------------------------------------------------------------------------- */
    await ready();
    let [rid, key] = await running();
    const [otherId] = await running({ area: 'api' });
    const before = JSON.stringify(await rtdb.get('coach'));
    for (const [what, bad] of [
        ['none', ''], ['another run\'s signature', `${otherId}.${key.split('.')[1]}`], ['one letter off', `${key.slice(0, -2)}${key.at(-2) === 'A' ? 'B' : 'A'}${key.at(-1)}`], ['a cut one', key.slice(0, -1)], ['a longer one', `${key}A`],
        ['only the id', rid], ['an empty signature', `${rid}.`], ['three parts', `${key}.x`], ['a path', `../../accounts.${key.split('.')[1]}`], ['the panel\'s cookie', cookie.split('=')[1]],
    ]) {
        r = await tell(bad, { step: 'x' });
        check(`${what} is not a code`, r.status === 401 && r.body.error.code === 'bad_code', r.body);
    }
    check('and changes nothing', JSON.stringify(await rtdb.get('coach')) === before);
    let reads = 0;
    db.before = () => { reads++; };
    await tell('x.y', { step: 'x' });
    db.before = null;
    check('nor costs a trip to the database', reads === 0);
    check('a code opens nothing else in the panel', (await call('runs', { method: 'GET', headers: { authorization: `Bearer ${key}` } })).status === 401
        && (await call('run-stop', { body: { id: rid }, headers: { authorization: `Bearer ${key}` } })).status === 401);
    check('the cookie does not open this', (await call('agent', { cookie, body: { step: 'x' } })).status === 401);
    check('nor does the code of a run that is not there do anything', (await tell(require('../api/admin/_lib/runs.js').codeOf('1700000000000-00000000'), { step: 'x' })).status === 401
        && (await tell(require('../api/admin/_lib/runs.js').codeOf(`${Date.now()}-00000000`), { step: 'x' })).status === 410);
    const sessionSecret = process.env.ADMIN_SESSION_SECRET;
    process.env.ADMIN_SESSION_SECRET = '';
    r = await tell(key, { step: 'x' });
    check('a panel that is not configured listens to nobody', r.status === 503 && r.body.error.code === 'not_configured', r.body);
    process.env.ADMIN_SESSION_SECRET = sessionSecret;
    process.env.ADMIN_PASSWORD = 'uma password nova e comprida';
    check('changing the password ends the codes', (await tell(key, { step: 'x' })).status === 401);
    process.env.ADMIN_PASSWORD = require('./admin_fakes.js').PASSWORD;
    clock.advance(47 * 60 * MINUTE);
    check('it is good for two days', (await tell(key, { step: 'x' })).status === 200);
    clock.advance(61 * MINUTE);
    check('and no longer', (await tell(key, { step: 'x' })).status === 401);

    /* ---- listening ------------------------------------------------------------------------------ */
    await ready();
    [rid, key] = await running();
    check('the first word makes it running', (await run(rid)).status === 'running');
    await tell(key, { step: 'Encontrei <b>um</b>\n bug' });
    r = await get('run-steps', `?id=${rid}`);
    check('what it says comes in order, as text', r.body.steps.map(x => x.text).join('|') === 'O agente começou|Encontrei <b>um</b>\n bug' && r.body.steps.every(x => x.at > 1e12), r.body);
    const last = r.body.steps.at(-1).id;
    check('asking again brings nothing old', (await get('run-steps', `?id=${rid}&after=${last}`)).body.steps.length === 0);
    await tell(key, { step: 'Mais um' });
    check('only what is new', (await get('run-steps', `?id=${rid}&after=${last}`)).body.steps.map(x => x.text).join() === 'Mais um');
    check('a bad place to start is refused', (await get('run-steps', `?id=${rid}&after=x`)).status === 400);
    for (const bad of ['', 'x', '../sessions', `${rid}/key`]) check(`the id "${bad}" is refused`, (await get('run', `?id=${encodeURIComponent(bad)}`)).status === 400 && (await get('run-steps', `?id=${encodeURIComponent(bad)}`)).status === 400);
    check('a run that does not exist is a 404', (await get('run', '?id=1700000000000-00000000')).status === 404);
    for (const [what, body] of [['an endless note', { step: 'a'.repeat(301) }], ['a note that is not text', { step: { a: 1 } }], ['a report that is not text', { report: {} }], ['ending with no report', { final: true }]]) check(`${what} is refused`, (await tell(key, body)).status === 400);
    check('and ending with no report ends nothing', (await run(rid)).status === 'running');
    await rtdb.patch(`coach/_admin/runs/${rid}`, { steps: 300 });
    await tell(key, { step: 'a mais' });
    check('after 300 notes no more are kept', !(await get('run-steps', `?id=${rid}`)).text.includes('a mais'));
    // The run ends between the two things the page asks the database for.
    let reading = 0;
    db.before = async (method, at) => {
        if (method !== 'GET' || !(at.includes(`/runs/${rid}`) || at.includes(`/steps/${rid}`)) || ++reading !== 2) return;
        db.before = null;
        await rtdb.set(`coach/_admin/steps/${rid}/${Date.now() + 5}-00000000`, { text: 'A última' });
        await rtdb.patch(`coach/_admin/runs/${rid}`, { status: 'done' });
    };
    r = await get('run-steps', `?id=${rid}`);
    check('the page never sees the end without the last thing said', reading >= 2 && (!r.body.run.ended || r.text.includes('A última')), r.body.run);
    await rtdb.patch(`coach/_admin/runs/${rid}`, { status: 'running' });
    r = await call('agent', { headers: { authorization: `Bearer ${key}` }, body: '{' });
    check('a body that is not JSON is refused', r.status === 400);

    const quiet = async () => (await get('runs')).body.rows[0].quiet;
    clock.advance(119 * MINUTE);
    cookie = await signIn();
    check('two hours are nothing', !(await quiet()));
    clock.advance(2 * MINUTE);
    check('more than that is said', await quiet());
    check('but it is not over: it can still speak', (await tell(key, { step: 'Voltei' })).status === 200 && !(await quiet()));
    await ready();
    await start();
    clock.advance(16 * MINUTE);
    check('one that never spoke is said sooner', await quiet());

    /* ---- the proofs --------------------------------------------------------------------------- */
    await ready();
    [rid, key] = await running();
    const give = (name, bytes) => tell(key, { file: { name, data: Buffer.from(bytes).toString('base64') } });
    check('a proof is taken', (await give('evidence/prova.png', PNG)).status === 200 && (await give('evidence/a/pagina.html', '<script>alert(1)</script>')).status === 200);
    r = await get('run-file', `?id=${rid}&name=evidence/prova.png`);
    check('a picture is a picture', r.status === 200 && r.headers['content-type'] === 'image/png' && /^inline/.test(r.headers['content-disposition']) && r.body.equals(PNG));
    r = await get('run-file', `?id=${rid}&name=evidence/a/pagina.html`);
    check('a page is only text to download', r.headers['content-type'] === 'text/plain; charset=utf-8' && r.headers['content-disposition'] === 'attachment; filename="pagina.html"');
    check('and could do nothing anyway', r.headers['content-security-policy'] === "default-src 'none'; sandbox" && r.headers['x-content-type-options'] === 'nosniff');
    for (const name of ['evidence/outra.png', '../../etc/passwd', 'prova.png', 'evidence/../x']) check(`${name} is not there`, (await get('run-file', `?id=${rid}&name=${name}`)).status === 404);
    for (const name of ['prova.png', '../evidence/x', 'evidence/../../x', '/evidence/x', 'evidence/a\nb', '', null, { a: 1 }]) check(`a proof called ${JSON.stringify(name)} is refused`, (await tell(key, { file: { name, data: 'YQ==' } })).status === 400);
    for (const data of ['', '%%%', 'data:image/png;base64,YQ==', null, [1]]) check(`${JSON.stringify(data)} is not a file`, (await tell(key, { file: { name: 'evidence/x', data } })).status === 400);
    check('nor is a word', (await tell(key, { file: 'evidence/x' })).status === 400);
    check('one that is too big is refused', (await give('evidence/enorme', Buffer.alloc(1.5 * 1024 * 1024 + 1))).status === 413);
    await give('evidence/prova.png', Buffer.concat([PNG, PNG]));
    check('the same name again replaces it', Object.keys((await run(rid)).files).length === 2 && (await get('run-file', `?id=${rid}&name=evidence/prova.png`)).body.length === 20);
    for (let i = 0; i < 38; i++) await give(`evidence/n-${i}`, 'x');
    check('at most 40', (await give('evidence/n-38', 'x')).status === 413 && (await give('evidence/n-37', 'y')).status === 200);
    [rid, key] = await running({ area: 'api' });
    for (let i = 0; i < 5; i++) await give(`evidence/g-${i}`, Buffer.alloc(1.5 * 1024 * 1024));
    check('and 8 MB', (await give('evidence/g-5', Buffer.alloc(1024 * 1024))).status === 413 && Object.keys((await run(rid)).files).length === 5);

    /* ---- the report, as it grows and delivered many times ------------------------------------------- */
    await ready();
    [rid, key] = await running();
    for (const bad of ['{', '[]', ' '.repeat(2 * 1024 * 1024 + 1)]) check(`${bad.slice(0, 3)} is not a report`, (await tell(key, { report: bad, final: true })).body.error.code === 'bad_report');
    check('and the run goes on', (await run(rid)).status === 'running');
    r = await tell(key, { report: report({ bugs: [again, { title: 'mau' }] }) });
    check('it is told what was refused', r.status === 200 && r.body.refused.length === 1 && r.body.refused[0].title === 'mau', r.body);
    check('until it is delivered nothing shows up', !Object.keys(await findings()).length && (await get('findings')).body.total === 0);
    await give('evidence/prova.png', PNG);
    const good = report({ bugs: [{ ...again, key: 'bug-um' }, { ...again, key: 'bug-dois' }, { title: 'mau' }], ideas: [] });
    const answers = await Promise.all([1, 2, 3].map(() => tell(key, { report: good, final: true })));
    check('delivered three times at once, it is taken', answers.some(x => x.status === 200) && answers.every(x => x.status === 200 || x.body.error.code === 'busy'), answers.map(x => x.body));
    const { endedAt } = await run(rid);
    clock.advance(1000);
    for (let i = 0; i < 3; i++) check('and again, because the answer got lost', (await tell(key, { report: good, final: true })).status === 200);
    now = await run(rid);
    check('without ending it again', endedAt > 1e12 && now.endedAt === endedAt);
    check('it is done, with the last report', now.status === 'done' && now.counts.bugs === 2 && now.counts.new === 2 && now.counts.refused === 1 && now.summary, now);
    check('each bug is there once', Object.keys(await findings()).sort().join() === 'bug-dois,bug-um');
    check('and was seen once', Object.values(await findings()).every(x => x.times === 1 && Object.keys(x.log).length === 1));
    check('its place is free and the draft is gone', await places() === 0 && !(await rtdb.get('coach/_admin/drafts')));
    check('the area was looked at', (await rtdb.get('coach/_admin/areas/timer')).bugs === now.at);
    check('the suspicions are with the run', (await get('run', `?id=${rid}`)).body.suspicions.length === JSON.parse(EXAMPLE).suspicions.length);
    check('the bug says which proofs can be opened', (await get('finding', '?id=bug-um')).body.files.join() === 'evidence/prova.png');
    for (const [what, body] of [['a step', { step: 'x' }], ['a proof', { file: { name: 'evidence/x', data: 'YQ==' } }], ['a report', { report: good }]]) {
        check(`after the end ${what} is too late`, (await tell(key, body)).status === 410);
    }

    /* ---- the same bug again -------------------------------------------------------------------- */
    await rtdb.patch('coach/_admin/findings/bug-um', { status: 'resolved' });
    await rtdb.patch('coach/_admin/findings/bug-dois', { status: 'not_a_bug', title: 'Decidido' });
    await tell(key, { report: good, final: true });
    check('an old delivery does not bring back what was solved', (await findings())['bug-um'].status === 'resolved');
    clock.advance(MINUTE);
    [rid, key] = await running();
    await tell(key, { report: report({ bugs: [{ ...again, key: 'bug-um', title: 'Novo título' }, { ...again, key: 'outro-nome', duplicateOf: 'bug-dois' }], ideas: [] }), final: true });
    const { 'bug-um': back, 'bug-dois': still, 'outro-nome': copy } = await findings();
    check('a solved bug seen again comes back', back.status === 'new' && back.returned === true && back.times === 2 && back.title === 'Novo título', back);
    check('a decision of the owner stays', still.status === 'not_a_bug' && still.times === 2 && still.title === 'Decidido', still);
    check('a duplicate is not a new entry', !copy);
    now = await run(rid);
    check('and the run says so', now.counts.new === 0 && now.counts.again === 1 && now.counts.returned === 1, now.counts);

    /* ---- what the owner said about it ----------------------------------------------------------- */
    await ready();
    const same = { ...again, severity: 'critical', category: 'functional', visibility: 'public' };
    const seenBefore = { status: 'new', severity: 'medium', category: 'functional', area: 'timer', firstSeen: 1, lastSeen: 1, times: 1 };
    await rtdb.set('coach/_admin/findings', {
        rated: { ...seenBefore, title: 'Antigo' }, secret: { ...seenBefore, title: 'Antigo', visibility: 'private' }, mine: { ...seenBefore, title: 'Escrito por mim', byHand: true },
    });
    await post('finding-update', { id: 'rated', severity: 'low' });
    [rid, key] = await running();
    await tell(key, { report: report({ bugs: ['rated', 'secret', 'mine'].map(k => ({ ...same, key: k })), ideas: [] }), final: true });
    const { rated, secret, mine } = await findings();
    check('the newest description comes in', rated.title === again.title && secret.title === again.title && secret.severity === 'critical', secret);
    check('but not over the severity the owner chose', rated.severity === 'low', rated);
    check('nor what was private', secret.visibility === 'private', secret);
    check('nor what the owner wrote', mine.title === 'Escrito por mim' && mine.severity === 'medium' && mine.times === 2, mine);

    /* ---- stopping ------------------------------------------------------------------------------------- */
    await ready();
    [rid, key] = await running();
    await tell(key, { report: report({ ideas: [] }) });
    r = await post('run-stop', { id: rid });
    now = await run(rid);
    check('stopping keeps what there was', r.status === 200 && r.body.run.status === 'partial' && now.counts.bugs === 1 && Object.keys(await findings()).length === 1, r.body);
    check('a partial run does not count as having looked', !(await rtdb.get('coach/_admin/areas/timer')));
    r = await tell(key, { report: report({}), final: true });
    check('the agent is told to stop, and brings nothing more', r.status === 410 && /Para aqui/.test(r.body.error.message) && Object.keys(await findings()).length === 1, r.body);
    check('what has ended cannot be stopped', (await post('run-stop', { id: rid })).status === 409);
    [rid, key] = await running();
    await post('run-stop', { id: rid });
    now = await run(rid);
    check('stopped with nothing is just stopped', now.status === 'stopped' && !now.error && !now.counts && await places() === 0, now);

    await ready();
    const pair = [await running(), await running({ area: 'api' })];
    r = await post('settings-save', { change: { paused: true } });
    check('the switch ends everything', r.status === 200 && !r.body.unreached.length && (await Promise.all(pair.map(([x]) => run(x)))).every(x => x.status === 'stopped'), r.body);
    await ready();
    [rid] = await running();
    db.before = (method, at) => { if (method === 'PUT' && at.includes(`/runs/${rid}`)) throw new Error('gone'); };
    r = await post('settings-save', { change: { paused: true } });
    db.before = null;
    check('and says which it could not', r.status === 200 && r.body.unreached.join() === rid && (await rtdb.get('coach/_admin/settings')).paused === true, r.body);

    await ready();
    [rid, key] = await running();
    await tell(key, { report: report({ ideas: [] }) });
    const [ended] = await Promise.all([tell(key, { report: report({ ideas: [] }), final: true }), post('run-stop', { id: rid })]);
    now = await run(rid);
    check('delivering and stopping at once is one end', ['done', 'partial'].includes(now.status) && (now.status === 'done' ? [200, 503] : [410, 200, 503]).includes(ended.status) && Object.values(await findings()).every(x => x.times === 1), [now.status, ended.body]);

    /* ---- the server stopping half way ---------------------------------------------------------------------------- */
    const two = report({ ideas: [], bugs: [again, { ...again, key: 'mais-um' }] });
    await ready();
    [rid, key] = await running();
    let writes = 0;
    db.before = (method, at) => { if (method === 'PUT' && /findings/.test(at) && ++writes === 2) throw new Error('gone'); };
    r = await tell(key, { report: two, final: true });
    check('a storage failure half way is said', r.status === 503 && (await run(rid)).status === 'collecting', r.body);
    db.before = null;
    r = await tell(key, { report: two, final: true });
    check('and trying again finishes the job', r.status === 200 && (await run(rid)).status === 'done' && Object.values(await findings()).length === 2 && Object.values(await findings()).every(x => x.times === 1), await run(rid));
    check('counting all as new', (await run(rid)).counts.new === 2);

    for (const [who, next] of [['the list', () => get('runs')], ['its page', () => get('run-steps', `?id=${rid}`)], ['the agent', () => tell(key, { report: two, final: true })]]) {
        await ready();
        [rid, key] = await running();
        await tell(key, { report: two });
        await rtdb.patch(`coach/_admin/runs/${rid}`, { status: 'collecting', collectingAt: Date.now(), ending: 'delivered', claim: 'somebody' });
        r = await next();
        if (who === 'the agent') check('and is told to come back', r.status === 503 && r.body.error.code === 'busy', r.body);
        check(`while somebody is at it, ${who} waits`, (await run(rid)).status === 'collecting' && !Object.keys(await findings()).length);
        clock.advance(2 * MINUTE);
        await next();
        check(`if they were cut off, ${who} finishes`, (await run(rid)).status === 'done' && Object.keys(await findings()).length === 2, await run(rid));
    }
    await ready();
    [rid, key] = await running();
    await tell(key, { report: two });
    await rtdb.patch(`coach/_admin/runs/${rid}`, { status: 'collecting', collectingAt: 1, ending: 'delivered', claim: 'somebody' });
    await post('settings-save', { change: { paused: true } });
    check('a delivery cut short and then paused is still a delivery', (await run(rid)).status === 'done');
    await rtdb.set('coach/_admin/open', { [rid]: { key: 'x', area: 'timer' }, '1700000000000-00000000': { key: 'y', area: 'api' } });
    await get('runs');
    check('places of runs that ended are given back', await places() === 0);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
