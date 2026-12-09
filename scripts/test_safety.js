/* Tests blocking, reporting and muting (api/_lib/social.js block,
   /api/social/block|unblock|blocked, /api/auth/report, safety.js).

   Blocking someone ends a friendship and withdraws requests both ways;
   their new requests are dropped in silence (the same answer as for an
   address with no account, so they cannot tell); one's own request to
   someone one blocked is refused, saying why; they can no longer be
   added to one's groups; unblocking lets requests through again. A
   report needs no sign-in, is kept where the world cannot read it,
   reaches REPORTS_TO by email, and refuses junk. Then the page.

   Run: node scripts/test_safety.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const tree = {};
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
const mail = [];
let pushes = 0;
global.fetch = async (url, opts = {}) => {
    if (String(url).startsWith('https://api.resend.com')) { mail.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' }; }
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
    const m = opts.method || 'GET';
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'DELETE') setAt(p, null);
    if (m === 'POST') { const id = '-Npush' + (++pushes); setAt(`${p}/${id}`, JSON.parse(opts.body)); return { ok: true, status: 200, text: async () => JSON.stringify({ name: id }) }; }
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign', RESEND_API_KEY: 'k', MAIL_FROM: 'CubingHQ <hello@example.com>', REPORTS_TO: 'owner@example.com' });
const social = require(path.join(ROOT, 'api/social/[action].js'));
const auth = require(path.join(ROOT, 'api/auth/[action].js'));
const session = require(path.join(ROOT, 'api/_lib/session.js'));
const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));

async function call(handler, req) {
    let status = 0, body = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await handler(Object.assign({ method: 'POST', headers: {}, socket: {}, query: {}, [Symbol.asyncIterator]: async function* () { } }, req), res);
    return { status, body };
}
async function person(email, name) {
    const u = await accounts.create({ email, password: 'a good password', name });
    await accounts.verifyEmailWithoutMail(u.uid);
    return { uid: u.uid, headers: { authorization: `Bearer ${session.issue(u)}` } };
}
const post = (who, action, body) => call(social, { url: `/api/social/${action}`, headers: who.headers, body });
const get = (who, action) => call(social, { url: `/api/social/${action}`, method: 'GET', headers: who.headers });

(async () => {
    const ana = await person('ana@example.com', 'Ana');
    const bruno = await person('bruno@example.com', 'Bruno');
    const carla = await person('carla@example.com', 'Carla');

    // Friends first, with a group.
    await post(ana, 'request', { identifier: 'bruno@example.com' });
    await post(bruno, 'accept', { fromUid: ana.uid });
    check('friends to begin with', !!getAt(`friends/${ana.uid}/${bruno.uid}`) && !!getAt(`friends/${bruno.uid}/${ana.uid}`));
    await post(carla, 'request', { identifier: 'ana@example.com' });

    /* ---- blocking ---------------------------------------------------- */
    let r = await post(ana, 'block', { uid: bruno.uid });
    check('Ana blocks Bruno', r.status === 200 && r.body.blocked === true);
    check('...the friendship ends on both sides', !getAt(`friends/${ana.uid}/${bruno.uid}`) && !getAt(`friends/${bruno.uid}/${ana.uid}`));
    r = await get(ana, 'blocked');
    check('...and he is on her blocked list, by name', r.body.blocked.length === 1 && r.body.blocked[0].name === 'Bruno');

    r = await post(bruno, 'request', { identifier: 'ana@example.com' });
    check('Bruno\'s request "is sent", as for anyone', r.status === 200 && r.body.sent === true);
    check('...but never reaches her', !getAt(`friend_requests/${ana.uid}/${bruno.uid}`));
    r = await post(ana, 'request', { identifier: 'bruno@example.com' });
    check('Ana asking Bruno is refused, saying why', r.status === 409 && r.body.error.code === 'you_blocked');

    // Blocking someone who had asked: the request goes.
    check('Carla\'s request is waiting', !!getAt(`friend_requests/${ana.uid}/${carla.uid}`));
    await post(ana, 'block', { uid: carla.uid });
    check('blocking her withdraws it', !getAt(`friend_requests/${ana.uid}/${carla.uid}`) && !getAt(`accounts/${carla.uid}/outgoing_requests/${ana.uid}`));

    // A group: someone blocked cannot be added (no longer a friend).
    r = await post(ana, 'create-group', { name: 'Club', memberUids: [] });
    const gid = r.body && (r.body.groupId || (r.body.group && r.body.group.id));
    check('a group of her own', r.status === 200 && !!gid, JSON.stringify(r.body));
    r = await post(ana, 'add-to-group', { groupId: gid, memberUid: bruno.uid });
    check('someone blocked cannot be added to a group', r.status === 400 && r.body.error.code === 'not_a_friend', JSON.stringify(r.body));

    r = await post(ana, 'block', { uid: ana.uid });
    check('one cannot block oneself', r.status === 400);
    r = await post(ana, 'unblock', { uid: bruno.uid });
    check('unblocked', r.status === 200 && !getAt(`accounts/${ana.uid}/blocked/${bruno.uid}`));
    r = await post(bruno, 'request', { identifier: 'ana@example.com' });
    check('...and his requests reach her again', !!getAt(`friend_requests/${ana.uid}/${bruno.uid}`));

    /* ---- reporting --------------------------------------------------- */
    const report = (body, headers) => call(auth, { url: '/api/auth/report', headers: headers || {}, body });
    r = await report({ kind: 'chat', reason: 'abuse', details: 'Insults in the room', target: { uid: '2015SILV01', name: 'Troll', text: 'something rude', messageId: '-Nabc', room: 'room1' } });
    check('a guest can report a chat message', r.status === 200 && r.body.received === true, JSON.stringify(r.body));
    const reports = getAt('coach/_reports') || {};
    const saved = Object.values(reports)[0];
    check('...kept where the world cannot read it (/coach)', saved && saved.kind === 'chat' && saved.target.text === 'something rude' && saved.status === 'open');
    check('...without the reporter\'s address, only a hash of it', saved && saved.from && saved.from.length === 16 && !JSON.stringify(saved).includes('127.0.0.1'));
    check('...and emailed to whoever runs the site', mail.length === 1 && mail[0].to[0] === 'owner@example.com' && /chat/.test(mail[0].subject));
    r = await report({ kind: 'profile', reason: 'inappropriate', target: { handle: 'someone' } }, ana.headers);
    check('a signed-in report records who sent it', r.status === 200 && Object.values(getAt('coach/_reports')).some(x => x.reporter === ana.uid));
    for (const [label, body] of [['no kind', { reason: 'spam', target: { uid: 'x' } }], ['a made-up kind', { kind: 'nuke', reason: 'spam', target: { uid: 'x' } }],
        ['no reason', { kind: 'user', target: { uid: 'x' } }], ['no target', { kind: 'user', reason: 'spam', target: {} }]]) {
        r = await report(body);
        check(`refused: ${label}`, r.status === 400, r.status);
    }

    /* ---- the page ----------------------------------------------------- */
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const SAFE = fs.readFileSync(path.join(ROOT, 'safety.js'), 'utf8');
    check('the report form', INDEX.includes('id="report-modal"') && /name="report-reason" value="abuse"/.test(INDEX));
    check('friends and requests can be blocked', (APP.match(/friend-block-btn/g) || []).length >= 3);
    check('the blocked list, to unblock', INDEX.includes('id="friends-blocked"') && APP.includes("friendsApi('unblock'"));
    check('chat messages can be muted and reported', APP.includes('window.ChqSafety.mute(msg.userId') && APP.includes("kind: 'chat'"));
    check('muted people are not shown', APP.includes('window.ChqSafety.isMuted(msg.userId)'));
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set([].concat((APP.match(/i18nT\('safety\.[\w.]+'/g) || []).map(k => k.slice(7, -1)), (SAFE.match(/T\('safety\.[\w.]+'/g) || []).map(k => k.slice(3, -1)), (INDEX.match(/data-i18n="safety\.[\w.]+"/g) || []).map(k => k.split('"')[1])))];
    check('the strings are there', keys.length >= 25, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
