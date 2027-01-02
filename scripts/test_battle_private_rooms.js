/* Tests the private battle rooms: the server checks the password, every
   answer carries only what the page shows, and the password window tells
   a wrong password from any other failure.

   Run: node scripts/test_battle_private_rooms.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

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

/* ---------- a small in-memory database ----------------------------- */

const db = { battle: { rooms: {} } };
let nextId = 1;
const readAt = (segs) => segs.reduce((node, s) => (node && node[s] !== undefined ? node[s] : null), db);
function writeAt(segs, value) {
    const parent = segs.slice(0, -1).reduce((node, s) => (node[s] = node[s] || {}), db);
    parent[segs[segs.length - 1]] = JSON.parse(JSON.stringify(value));
}
global.fetch = async (url, opts) => {
    const segs = new URL(String(url)).pathname.replace(/\.json$/, '').split('/').filter(Boolean);
    const body = opts.body && JSON.parse(opts.body);
    let out = body;
    if (opts.method === 'GET') out = readAt(segs);
    if (opts.method === 'PATCH') for (const [key, value] of Object.entries(body)) writeAt(segs.concat(key.split('/')), value);
    if (opts.method === 'POST') { out = { name: `-N${nextId++}` }; writeAt(segs.concat(out.name), body); }
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
};

const ANA = { authorization: `Bearer ${session.issue({ uid: 'acct_ana', name: 'Ana', nameOk: true })}` };
const GUEST = { 'x-chq-guest': 'g'.repeat(32) };
const WORD = 'seven-cubes';

async function call(who, method, at, data) {
    handler._resetLimits();
    let text = '', status = 0;
    await handler({ method: 'POST', headers: who, socket: {}, body: JSON.parse(JSON.stringify({ method, path: at, data })) }, {
        statusCode: 0, setHeader() { }, end(b) { status = this.statusCode; text = b; },
    });
    return { status, text, body: JSON.parse(text) };
}

/** Nothing about the password, wherever it may be in the answer. */
function clean(label, r) {
    eq(`${label}: answered`, r.status, 200);
    check(`${label}: only what the page shows`, !/password|scrypt/i.test(r.text) && !r.text.includes(WORD));
}

async function server() {
    const made = await call(ANA, 'POST', '/battle/rooms', { name: 'Friday', isPrivate: true, password: WORD, event: '3x3', scramble: 'R U' });
    clean('creating', made);
    const at = `/battle/rooms/${made.body.name}`;
    const stored = readAt(['battle', 'rooms', made.body.name]);
    check('the database does not keep the password itself', !JSON.stringify(stored).includes(WORD));

    const list = await call({}, 'GET', '/battle/rooms');
    clean('the list', list);
    eq('the list: the room is there', list.body[made.body.name].name, 'Friday');
    eq('the list: and is private', list.body[made.body.name].isPrivate, true);
    const one = await call({}, 'GET', at);
    clean('one room', one);
    eq('one room: with its host', one.body.host, 'acct_ana');
    for (const key of ['password', 'passwordHash']) eq(`a room's ${key} is not a place to read`, (await call({}, 'GET', `${at}/${key}`)).status, 403);
    eq('a room that is not there is still null', (await call({}, 'GET', '/battle/rooms/-Ngone')).body, null);

    for (const password of [undefined, null, '', 'seven', WORD.toUpperCase(), { a: 1 }, 7, 'x'.repeat(5000), stored.passwordHash]) {
        const r = await call(GUEST, 'POST', `${at}/join`, { password });
        eq(`joining with ${JSON.stringify(password) || 'nothing'}`.slice(0, 50), r.status, 403);
        eq('...says it is the password', r.body.error.code, 'wrong_password');
    }
    clean('joining with the password', await call(GUEST, 'POST', `${at}/join`, { password: WORD }));
    clean('the room with two people', await call({}, 'GET', at));

    // A room opened before this version.
    db.battle.rooms['-Nold'] = { name: 'Older', isPrivate: true, password: WORD, host: 'x', members: { x: { name: 'X' } } };
    clean('the list with an older room', await call({}, 'GET', '/battle/rooms'));
    clean('an older room', await call({}, 'GET', '/battle/rooms/-Nold'));
    eq('an older room refuses another password', (await call(GUEST, 'POST', '/battle/rooms/-Nold/join', { password: 'no' })).status, 403);
    clean('an older room takes its password', await call(GUEST, 'POST', '/battle/rooms/-Nold/join', { password: WORD }));
    db.battle.rooms['-Nbad'] = { name: 'Broken', isPrivate: true, host: 'x', members: { x: { name: 'X' } } };
    eq('a private room with nothing to compare stays closed', (await call(GUEST, 'POST', '/battle/rooms/-Nbad/join', {})).status, 403);

    const open = await call(ANA, 'POST', '/battle/rooms', { name: 'Open', isPrivate: false, password: null, event: '3x3', scramble: 'R U' });
    clean('a public room', open);
    eq('which anyone joins', (await call(GUEST, 'POST', `/battle/rooms/${open.body.name}/join`, { password: null })).status, 200);
}

/* ---------- the password window ------------------------------------- */

const SRC = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
function slice(from, to) {
    const start = SRC.indexOf(from), end = SRC.indexOf(to, start);
    if (start === -1 || end === -1) throw new Error(`not found in app.js: ${start === -1 ? from : to}`);
    return SRC.slice(start, end + to.length);
}

async function confirmWith(answer) {
    const els = {}, seen = { toasts: [], entered: null, asked: [] };
    const $ = (sel) => (els[sel] = els[sel] || { style: {}, value: '', disabled: false, addEventListener(type, fn) { this[type] = fn; } });
    const ctx = vm.createContext({
        $, console: { error() { } }, JSON, BATTLE_PATH: '/battle/rooms', RTDB: '', i18nT: (key) => key,
        battleState: { pendingRoomId: '-N1' },
        showToast: (text) => seen.toasts.push(text),
        enterBattleRoom: async (id) => { seen.entered = id; },
        fetch: async (url, opts) => {
            const sent = JSON.parse(opts.body);
            seen.asked.push(sent);
            const [status, body] = sent.method === 'GET' ? [200, { name: 'Friday', isPrivate: true }] : answer;
            return { ok: status === 200, status, json: async () => body, text: async () => JSON.stringify(body) };
        },
    });
    vm.runInContext([
        slice('    let fbLastError = null;', "return fbRequest('DELETE', path); }"),
        slice("        $('#battle-pw-confirm').addEventListener('click'", '\n        });\n'),
        slice('    async function joinBattleRoom(', '\n    }\n'),
    ].join('\n'), ctx);
    $('#battle-password-modal').style.display = 'flex';
    $('#battle-pw-error').style.display = 'none';
    $('#battle-pw-input').value = WORD;
    await $('#battle-pw-confirm').click();
    return Object.assign(seen, {
        open: $('#battle-password-modal').style.display === 'flex',
        wrong: $('#battle-pw-error').style.display === 'flex',
        stuck: $('#battle-pw-confirm').disabled,
    });
}

async function page() {
    let r = await confirmWith([200, { uid: 'g', room: { name: 'Friday' } }]);
    eq('the right password enters the room', r.entered, '-N1');
    check('and closes the window', !r.open && !r.wrong && !r.stuck);
    eq('the server is the one that gets it', r.asked[r.asked.length - 1].data.password, WORD);

    r = await confirmWith([403, { error: { code: 'wrong_password', message: 'No.' } }]);
    check('a wrong one leaves the window open, saying so', r.open && r.wrong && !r.stuck && !r.entered);
    eq('without a second message', r.toasts.length, 0);

    for (const [status, code] of [[403, 'denied'], [410, 'room_gone'], [429, 'rate_limited']]) {
        r = await confirmWith([status, { error: { code, message: 'No.' } }]);
        check(`${code} is not called a wrong password`, !r.wrong && !r.entered && !r.stuck);
        eq(`${code} has its message`, r.toasts.join(), 'toast.roomJoinFailed');
    }
}

(async () => {
    await server();
    await page();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
