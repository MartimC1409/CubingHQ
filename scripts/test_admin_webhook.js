/* Tests the notice Anthropic sends when a session stops: who may send it,
   what an altered one is worth, and that the same one twice does nothing.

   Run: node scripts/test_admin_webhook.js */
'use strict';

const { Readable } = require('stream');
const { Webhook } = require('standardwebhooks');
const { claude, clock, db, fresh, call, signIn, HOST } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { EXAMPLE } = require('../api/admin/_agents/scout.js');
const route = require('../api/admin/[action].js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const signed = (text, { key = claude.WEBHOOK_KEY, id = 'msg_1', at = new Date(Date.now()) } = {}) => ({
    'webhook-id': id, 'webhook-timestamp': String(Math.floor(at.getTime() / 1000)), 'webhook-signature': new Webhook(key).sign(id, at, text),
});
/** `as` is how the platform hands over the body. */
async function send(text, headers = signed(text), as = 'stream') {
    const req = as === 'stream' ? Readable.from([Buffer.from(text)]) : { async *[Symbol.asyncIterator]() { }, body: { buffer: Buffer.from(text), string: text, parsed: as === 'parsed' && JSON.parse(text) }[as] };
    // Touching the parsed body before the stream was read would lose the bytes.
    if (as === 'stream') Object.defineProperty(req, 'body', { get() { throw new Error('the body was parsed'); } });
    Object.assign(req, { method: 'POST', url: '/api/admin/webhook', socket: {}, headers: { host: HOST, 'content-type': 'application/json', ...headers } });
    const res = { setHeader() { }, end(t) { this.text = t; } };
    await route(req, res);
    return { status: res.statusCode, body: JSON.parse(res.text) };
}
const notice = (session, { id = 'whe_1', type = 'session.status_idled' } = {}) => JSON.stringify({ type: 'event', id, created_at: new Date(Date.now()).toISOString(), data: { type, session_id: session } });

/** A run that has just ended, and nobody has noticed. */
async function ended() {
    fresh();
    const cookie = await signIn();
    await call('agents-setup', { cookie });
    const { body } = await call('run-start', { cookie, body: { mode: 'bugs', area: 'timer', model: 'claude-opus-5-6', effort: 'high', limit: 500, key: 'click-0000000000001' } });
    const { session } = await rtdb.get(`coach/_admin/runs/${body.id}`);
    claude.leave(session, 'report.json', EXAMPLE);
    claude.end(session);
    return { id: body.id, session };
}
const status = async (id) => (await rtdb.get(`coach/_admin/runs/${id}`)).status;
const findings = async () => rtdb.get('coach/_admin/findings');

(async () => {
    let { id, session } = await ended();
    let r = await send(notice(session));
    check('a signed notice collects the run', r.status === 200 && await status(id) === 'done', r.body);
    check('and is written down', (await rtdb.get('coach/_admin/webhooks/whe_1')).run === id);
    const before = JSON.stringify(await rtdb.get('coach')), asked = claude.count('GET', /./);
    r = await send(notice(session));
    check('the same one again does nothing', r.status === 200 && r.body.repeated && JSON.stringify(await rtdb.get('coach')) === before && claude.count('GET', /./) === asked, r.body);
    r = await send(notice(session, { id: 'whe_2' }));
    check('another about the same end changes no result', r.status === 200 && Object.values(await findings()).every(x => x.times === 1));

    for (const as of ['buffer', 'string', 'parsed']) {
        ({ id, session } = await ended());
        r = await send(notice(session), undefined, as);
        check(`it also works when the body comes as ${as}`, r.status === 200 && await status(id) === 'done', r.body);
    }

    ({ id, session } = await ended());
    const text = notice(session);
    for (const [what, sent, headers] of [
        ['no signature', text, {}], ['another key', text, signed(text, { key: `whsec_${Buffer.from('another key').toString('base64')}` })],
        ['a changed body', text.replace('idled', 'terminated'), signed(text)], ['another id', text, { ...signed(text), 'webhook-id': 'msg_2' }],
        ['an old one', text, signed(text, { at: new Date(Date.now() - 10 * 60 * 1000) })], ['one from the future', text, signed(text, { at: new Date(Date.now() + 10 * 60 * 1000) })],
        ['a new date on an old signature', text, { ...signed(text, { at: new Date(Date.now() - 3600000) }), 'webhook-timestamp': String(Math.floor(Date.now() / 1000)) }],
        ['an empty signature', text, { ...signed(text), 'webhook-signature': '' }], ['a made up one', text, { ...signed(text), 'webhook-signature': 'v1,AAAA' }],
    ]) {
        r = await send(sent, headers);
        check(`${what} is refused`, r.status === 401 && r.body.error.code === 'bad_signature', r.body);
    }
    const big = JSON.stringify({ a: 'x'.repeat(300 * 1024) });
    check('a huge one is refused', (await send(big)).status === 413 && (await send(big, undefined, 'string')).status === 413);
    check('and an empty one', (await send('', { ...signed('x') }, 'string')).status === 400);
    check('none of them did anything', await status(id) === 'running' && !(await rtdb.get('coach/_admin/webhooks')));

    process.env.ANTHROPIC_WEBHOOK_SIGNING_KEY = '';
    check('without the key nothing is accepted', (await send(text, signed(text, { key: claude.WEBHOOK_KEY }))).status === 503);
    process.env.ANTHROPIC_WEBHOOK_SIGNING_KEY = claude.WEBHOOK_KEY;

    check('a notice about something else is thanked and ignored', (await send(notice(session, { type: 'agent.updated' }))).body.ignored === true && await status(id) === 'running');
    check('an id that is not one too', (await send(notice(session, { id: '../runs' }))).body.ignored === true && (await send(notice('../../agents'))).body.ignored === true);
    claude.session(session).metadata = { kind: 'chat' };
    check('a session that is not a run is none of its business', (await send(notice(session))).status === 200 && await status(id) === 'running');

    ({ id, session } = await ended());
    db.before = (method, path) => { if (method === 'PUT' && /findings/.test(path)) throw new Error('gone'); };
    r = await send(notice(session));
    check('a failure asks for it to be sent again', r.status === 503 && !(await rtdb.get('coach/_admin/webhooks')), r.body);
    db.before = null;
    check('and the next one does the work', (await send(notice(session))).status === 200 && await status(id) === 'done');
    claude.when('GET', /sessions/, () => { throw claude.problem(500, 'secret detail'); }, 3);
    r = await send(notice(session, { id: 'whe_9' }));
    check('Anthropic not answering is not an answer', r.status === 502, r.body);

    clock.advance(8 * 24 * 60 * 60 * 1000);
    await send(notice(session, { id: 'whe_later' }));
    check('notices are kept for 7 days', Object.keys(await rtdb.get('coach/_admin/webhooks')).join() === 'whe_later');

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
