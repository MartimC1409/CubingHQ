/* Tests the battle room actions of /api/battle against a small in-memory
   database: creating, joining, leaving, sending a time, changing the
   event, the next scramble and the chat, and who each one is for.

   Run: node scripts/test_battle_actions.js */

'use strict';

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function eq(label, got, want) {
    check(label, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

process.env.FIREBASE_DB_URL = 'https://db.example.com';
process.env.FIREBASE_DB_SECRET = 'test-secret';
process.env.AUTH_SIGNING_SECRET = 'test-signing-secret';
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

const handler = require('../api/battle.js');
const session = require('../api/_lib/session.js');

/* ---------- the database ---------------------------------------- */

let db = {};
let writes = 0;
let nextId = 1;

function readAt(segs) {
    return segs.reduce((node, s) => (node && node[s] !== undefined ? node[s] : null), db);
}
function writeAt(segs, value) {
    const parents = [];
    let node = db;
    for (const s of segs.slice(0, -1)) {
        parents.push([node, s]);
        node = node[s] = node[s] || {};
    }
    const last = segs[segs.length - 1];
    if (value === null) delete node[last]; else node[last] = JSON.parse(JSON.stringify(value));
    // The database keeps no empty nodes.
    for (const [parent, key] of parents.reverse()) {
        if (!Object.keys(parent[key]).length) delete parent[key];
    }
}

global.fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    if (u.host !== 'db.example.com') return { ok: false, status: 401, json: async () => ({}), text: async () => '{}' };
    const segs = u.pathname.replace(/\.json$/, '').split('/').filter(Boolean);
    const body = opts.body === undefined ? undefined : JSON.parse(opts.body);
    let out = null;
    if (opts.method !== 'GET') writes++;
    if (opts.method === 'GET') out = readAt(segs);
    if (opts.method === 'PUT') { writeAt(segs, body); out = body; }
    if (opts.method === 'DELETE') writeAt(segs, null);
    if (opts.method === 'PATCH') {
        for (const [key, value] of Object.entries(body)) writeAt(segs.concat(key.split('/')), value);
        out = body;
    }
    if (opts.method === 'POST') { const name = `-N${nextId++}`; writeAt(segs.concat(name), body); out = { name }; }
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
};

/* ---------- the people ------------------------------------------- */

const account = (uid, name, wcaId) => ({ authorization: `Bearer ${session.issue({ uid, name, nameOk: true, wcaId })}` });
const guest = (letter) => ({ 'x-chq-guest': letter.repeat(32), 'x-chq-guest-name': 'Somebody' });

const ANA = account('acct_ana', 'Ana', '2019ANAA01');
const RUI = account('acct_rui', 'Rui');
const GUEST = guest('g');
const OTHER = guest('h');

async function call(who, method, path, data) {
    handler._resetLimits();
    writes = 0;
    let status = 0, body = null;
    await handler({ method: 'POST', headers: who || {}, socket: {}, body: { method, path, data } }, {
        statusCode: 0, setHeader() { }, end(b) { status = this.statusCode; body = b ? JSON.parse(b) : null; },
    });
    return { status, body };
}
const post = (who, path, data = {}) => call(who, 'POST', path, data);

async function refused(label, promise, status) {
    const before = JSON.stringify(db);
    const r = await promise;
    check(`${label}: refused`, status ? r.status === status : r.status >= 400 && r.status < 500, `got ${r.status}`);
    eq(`${label}: nothing is written`, writes, 0);
    eq(`${label}: nothing changes`, JSON.stringify(db), before);
}

const NEW_ROOM = { name: 'Friday battles', isPrivate: false, password: null, event: '3x3', scramble: "R U R' U'" };

(async () => {
    /* ---- creating ------------------------------------------------ */

    let r = await post(ANA, '/battle/rooms', Object.assign({}, NEW_ROOM, {
        host: 'acct_rui', hostName: 'Rui', members: { acct_rui: { name: 'Rui' } }, solves: { '3x3': { 0: { acct_rui: { time: 1 } } } },
    }));
    eq('an account creates a room', r.status, 200);
    const id = r.body.name;
    const path = `/battle/rooms/${id}`;
    const room = () => readAt(['battle', 'rooms', id]);
    eq('the answer says who the person is in it', r.body.uid, 'wca_2019ANAA01');
    eq('and carries the room', r.body.room.name, 'Friday battles');
    eq('the host is whoever created it', room().host, 'wca_2019ANAA01');
    eq('with their own name', room().hostName, 'Ana');
    eq('and they are the only member', Object.keys(room().members).join(), 'wca_2019ANAA01');
    eq('there are no times yet', room().solves, undefined);
    eq('the first scramble is in place', room().scrambles[0].scramble, "R U R' U'");

    await refused('a guest creating a room', post(GUEST, '/battle/rooms', NEW_ROOM), 401);
    for (const [label, change] of [['a short name', { name: 'ab' }], ['a long name', { name: 'x'.repeat(41) }],
        ['a name that is not text', { name: { a: 1 } }], ['an unknown event', { event: 'constructor' }],
        ['no scramble', { scramble: '' }], ['a private room without a password', { isPrivate: true }]]) {
        await refused(label, post(ANA, '/battle/rooms', Object.assign({}, NEW_ROOM, change)), 400);
    }

    /* ---- only the listed actions ---------------------------------- */

    for (const who of [null, GUEST, RUI, ANA]) {
        for (const [method, p] of [
            ['DELETE', '/battle/rooms'], ['PUT', '/battle/rooms'], ['PATCH', '/battle/rooms'],
            ['PUT', '/battle/rooms/-Nnew'], ['PUT', path], ['PATCH', path], ['DELETE', path],
            ['PUT', `${path}/solves/3x3/0/wca_2019ANAA01`], ['PATCH', `${path}/members/wca_2019ANAA01`],
            ['DELETE', `${path}/members/wca_2019ANAA01`],
            ['DELETE', '/battle_chats'], ['PUT', '/battle_chats'], ['DELETE', `/battle_chats/${id}`],
            ['POST', path], ['POST', `${path}/members`], ['POST', `${path}/constructor`],
            ['POST', `${path}/solve/extra`], ['POST', '/battle_chats'], ['POST', `/battle_chats/${id}/x`],
        ]) {
            await refused(`${method} ${p}`, call(who, method, p, method === 'DELETE' ? undefined : { t: 1 }));
        }
    }

    /* ---- joining -------------------------------------------------- */

    await refused('joining without saying who', post(null, `${path}/join`), 401);
    await refused('joining a room that is not there', post(GUEST, '/battle/rooms/-Ngone/join'), 410);
    r = await post(GUEST, `${path}/join`);
    eq('a guest joins', r.status, 200);
    const g = r.body.uid;
    check('with an id that is not their secret', /^guest_/.test(g) && !JSON.stringify(db).includes('g'.repeat(32)), g);
    eq('and is a member', room().members[g].name, 'Guest');
    eq('the answer carries the room with them in it', r.body.room.members[g].name, 'Guest');
    eq('joining again keeps one seat', (await post(GUEST, `${path}/join`)).body.uid, g);
    eq('so there are two', Object.keys(room().members).length, 2);

    r = await post(ANA, '/battle/rooms', Object.assign({}, NEW_ROOM, { isPrivate: true, password: 'cubes' }));
    const locked = `/battle/rooms/${r.body.name}/join`;
    await refused('a private room without its password', post(GUEST, locked), 403);
    await refused('a private room with another password', post(GUEST, locked, { password: 'cube' }), 403);
    eq('a private room with its password', (await post(GUEST, locked, { password: 'cubes' })).status, 200);

    /* ---- sending a time ------------------------------------------- */

    const solve = { event: '3x3', index: 0, time: 12340 };
    await refused('a time from outside the room', post(OTHER, `${path}/solve`, solve), 403);
    await refused('a time without saying who', post(null, `${path}/solve`, solve), 401);
    r = await post(GUEST, `${path}/solve`, Object.assign({ uid: 'wca_2019ANAA01', userId: 'wca_2019ANAA01' }, solve));
    eq('a member sends a time', r.status, 200);
    eq('it is theirs', room().solves['3x3'][0][g].time, 12340);
    eq('and nobody else gets one', Object.keys(room().solves['3x3'][0]).join(), g);
    await post(GUEST, `${path}/solve`, Object.assign({}, solve, { time: 11000.5 }));
    eq('sending again replaces it', room().solves['3x3'][0][g].time, 11000.5);
    for (const [label, change] of [['zero', { time: 0 }], ['a negative time', { time: -5 }], ['text as a time', { time: '12' }],
        ['a day-long time', { time: 9e7 }], ['a scramble that is not there', { index: 7 }], ['a scramble that is not a number', { index: '0/x' }],
        ['an unknown event', { event: '__proto__' }]]) {
        await refused(label, post(GUEST, `${path}/solve`, Object.assign({}, solve, change)), 400);
    }

    /* ---- what only the host does ----------------------------------- */

    for (const [who, name] of [[GUEST, 'a member'], [OTHER, 'somebody outside']]) {
        await refused(`${name} changing the event`, post(who, `${path}/event`, { event: '2x2', scramble: 'R U' }), 403);
        await refused(`${name} asking for the next scramble`, post(who, `${path}/scramble`, { index: 1, scramble: 'R U' }), 403);
    }
    await refused('a scramble out of turn', post(ANA, `${path}/scramble`, { index: 5, scramble: 'R U' }), 409);
    eq('the host moves to the next scramble', (await post(ANA, `${path}/scramble`, { index: 1, scramble: 'R U2' })).status, 200);
    eq('which is stored', room().scrambles[1].scramble, 'R U2');
    eq('and current', room().currentScrambleIndex, 1);
    await refused('the same scramble twice', post(ANA, `${path}/scramble`, { index: 1, scramble: 'F' }), 409);
    eq('a time for the one before still counts', (await post(ANA, `${path}/solve`, solve)).status, 200);
    eq('the host changes the event', (await post(ANA, `${path}/event`, { event: '2x2', scramble: 'R U' })).status, 200);
    eq('for the room', room().event, '2x2');
    await refused('an event that does not exist', post(ANA, `${path}/event`, { event: '9x9', scramble: 'R' }), 400);

    /* ---- chat ------------------------------------------------------- */

    const chat = `/battle_chats/${id}`;
    await refused('a message from outside the room', post(OTHER, chat, { text: 'hi' }), 403);
    await refused('an empty message', post(GUEST, chat, { text: '   ' }), 400);
    r = await post(ANA, chat, { text: ' hello ', userId: 'x', userName: 'Rui', timestamp: 1 });
    let message = readAt(['battle_chats', id, r.body.name]);
    eq('a member talks', message.text, 'hello');
    eq('under their own name', message.userName, 'Ana');
    eq('and the id the chat already knew them by', message.userId, '2019ANAA01');
    check('at the time it arrived', message.timestamp > 1e12);
    r = await post(GUEST, chat, { text: 'y'.repeat(900), userName: 'Zé' });
    message = readAt(['battle_chats', id, r.body.name]);
    eq('a guest picks the name to show', message.userName, 'Zé');
    eq('with their own id', message.userId, g);
    eq('and a long message is cut', message.text.length, 300);

    /* ---- leaving ------------------------------------------------------ */

    await refused('leaving a room one is not in', post(OTHER, `${path}/leave`), 403);
    await post(RUI, `${path}/join`);
    eq('the host leaves', (await post(ANA, `${path}/leave`)).status, 200);
    eq('the room stays', Object.keys(room().members).length, 2);
    check('with one of the others as host', room().host !== 'wca_2019ANAA01' && !!room().members[room().host]);
    eq('under their name', room().hostName, room().members[room().host].name);
    await post(GUEST, `${path}/leave`);
    eq('the one left is the host', room().host, 'acct_rui');
    await post(RUI, `${path}/leave`);
    eq('and the last one out closes it', room(), null);
    check('the other rooms are untouched', Object.keys(db.battle.rooms).length === 1);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
