/* Tests that changing the event of a battle room also changes the scramble
   the room is on. The room shows scrambles[currentScrambleIndex], so that
   is where the new one has to be.

   Run: node scripts/test_battle_event_scramble.js */

'use strict';

let pass = 0, fail = 0;
function eq(label, got, want) {
    if (Object.is(got, want)) pass++;
    else { fail++; console.error(`FAIL ${label} — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}

process.env.FIREBASE_DB_URL = 'https://db.example.com';
process.env.FIREBASE_DB_SECRET = 'test-secret';
process.env.AUTH_SIGNING_SECRET = 'test-signing-secret';
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

const handler = require('../api/battle.js');
const session = require('../api/_lib/session.js');

// The database holds one room, at /battle/rooms/-Nroom.
let room = null;
global.fetch = async (url, opts = {}) => {
    const body = opts.body === undefined ? null : JSON.parse(opts.body);
    let out = room;
    if (opts.method === 'POST') { room = body; out = { name: '-Nroom' }; }
    if (opts.method === 'PATCH') {
        for (const [key, value] of Object.entries(body)) {
            const segs = key.split('/');
            const last = segs.pop();
            segs.reduce((node, s) => (node[s] = node[s] || {}), room)[last] = value;
        }
        out = body;
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
};

const headers = { authorization: `Bearer ${session.issue({ uid: 'acct_ana', name: 'Ana', nameOk: true })}` };
async function post(path, data) {
    handler._resetLimits();
    let status = 0;
    await handler({ method: 'POST', headers, socket: {}, body: { method: 'POST', path, data } },
        { setHeader() { }, end() { status = this.statusCode; } });
    return status;
}
const act = (action, data) => post(`/battle/rooms/-Nroom/${action}`, data);
// What renderBattleRoomView in app.js reads.
const shown = () => room.scrambles[room.currentScrambleIndex];

(async () => {
    eq('a 3x3 room is created', await post('/battle/rooms',
        { name: 'Friday battles', isPrivate: false, password: null, event: '3x3', scramble: "R U2 F' L2 D B2 R'" }), 200);
    await act('solve', { event: '3x3', index: 0, time: 9000 });

    eq('the host changes the event', await act('event', { event: '2x2', scramble: "R U' F2" }), 200);
    eq('the room is on 2x2', room.event, '2x2');
    eq('and shows the 2x2 scramble', shown().scramble, "R U' F2");
    eq('which is marked as 2x2', shown().event, '2x2');
    eq('as the next one of the room', room.currentScrambleIndex, 1);
    eq('the 3x3 scramble is kept', room.scrambles[0].scramble, "R U2 F' L2 D B2 R'");
    eq('with its times', room.solves['3x3'][0].acct_ana.time, 9000);

    eq('a time for the new scramble counts', await act('solve', { event: '2x2', index: 1, time: 3000 }), 200);
    eq('"New scramble" goes on from there', await act('scramble', { index: 2, scramble: 'U R2' }), 200);
    eq('with one more 2x2 scramble', shown().event, '2x2');

    eq('choosing the event the room is already on is fine', await act('event', { event: '2x2', scramble: 'F R' }), 200);
    eq('and leaves everybody on their scramble', shown().scramble, 'U R2');

    eq('back to 3x3', await act('event', { event: '3x3', scramble: 'L2 D' }), 200);
    eq('there is a 3x3 scramble again', shown().scramble, 'L2 D');

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
