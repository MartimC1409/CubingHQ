/* Tests keeping the times on the account: the browser's merge (sync.js)
   between two devices and a fake account, and the server's endpoint
   (api/auth/_sync.js) against a fake database.

   Two devices that both made solves end up with all of them, in the
   same order; a +2 or DNF given on one reaches the other; a deleted
   solve stays deleted (it does not come back from the other device);
   "clear session" clears what was there and keeps what came after; a
   session deleted on one device goes on the other, unless it changed
   there since; a session of 2 500 solves travels in parts and shrinks
   cleanly; nothing is sent when nothing changed; the virtual cube's
   times merge too and keep their moves on the device that made them.
   The server: sign-in required, only well-formed parts and entries,
   always under the caller's own /coach/<uid>/sync.

   Run: node scripts/test_sync.js */

'use strict';

const path = require('path');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'sync.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/* ---- a fake account, as the endpoint stores it ------------------------- */
function account() {
    const db = { index: { timer: {} }, parts: {} };
    let posts = 0;
    return {
        db,
        get posts() { return posts; },
        api: {
            index: async () => JSON.parse(JSON.stringify(db.index)),
            part: async (name) => JSON.parse(JSON.stringify(db.parts[name] || [])),
            post: async ({ parts = {}, index = {} }) => {
                posts++;
                for (const [n, v] of Object.entries(parts)) { if (v === null) delete db.parts[n]; else db.parts[n] = JSON.parse(JSON.stringify(v)); }
                for (const [k, v] of Object.entries(index)) {
                    if (k.startsWith('timer/')) { const sid = k.slice(6); if (v === null) delete db.index.timer[sid]; else db.index.timer[sid] = JSON.parse(JSON.stringify(v)); }
                    else db.index[k] = JSON.parse(JSON.stringify(v));
                }
            },
        },
    };
}
let n = 0;
const solve = (time, ts, extra) => Object.assign({ id: 'x' + (n++), time, scramble: 'R U', event: '333', penalty: '', timestamp: ts }, extra || {});
function device(sessions) {
    const d = { timer: { sessions: sessions || {}, sessionOrder: Object.keys(sessions || {}) }, vcube: { solves: [], deleted: [], clearedAt: 0 }, seen: {} };
    d.io = {
        timer: { read: () => d.timer, write: (x) => { d.timer = x; } },
        vcube: { read: () => d.vcube, write: (x) => { d.vcube = x; } },
    };
    d.sync = (acc) => S.run({ api: acc.api, timer: d.io.timer, vcube: d.io.vcube, seen: d.seen });
    return d;
}
const times = (d, sid) => (d.timer.sessions[sid] ? d.timer.sessions[sid].solves.map(s => s.time + (s.penalty || '')).join(',') : 'none');

(async () => {
    /* ---- two devices, one account ------------------------------------ */
    {
        const acc = account();
        const A = device({ s1: { id: 's1', name: 'Main', event: '333', createdAt: 1, solves: [solve(9000, 100), solve(9500, 200), solve(10000, 300)] } });
        const B = device();
        await A.sync(acc);
        check('A puts its session on the account', acc.db.index.timer.s1 && acc.db.index.timer.s1.count === 3);
        await B.sync(acc);
        check('B gets it', times(B, 's1') === '9000,9500,10000', times(B, 's1'));
        check('...with its name and event', B.timer.sessions.s1.name === 'Main' && B.timer.sessions.s1.event === '333');

        // Both solve while apart.
        A.timer.sessions.s1.solves.push(solve(8800, 400));
        B.timer.sessions.s1.solves.push(solve(8700, 450));
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('both solves on both devices', times(A, 's1') === '9000,9500,10000,8800,8700' && times(B, 's1') === times(A, 's1'), `${times(A, 's1')} | ${times(B, 's1')}`);

        // Nothing changed: nothing sent.
        const before = acc.posts;
        await A.sync(acc); await B.sync(acc);
        check('nothing changed, nothing sent', acc.posts === before, acc.posts - before);

        // A gives the first solve a DNF.
        const first = A.timer.sessions.s1.solves[0];
        first.penalty = 'DNF'; first.editedAt = 1000;
        await A.sync(acc); await B.sync(acc);
        check('a DNF given on A reaches B', times(B, 's1').startsWith('9000DNF'), times(B, 's1'));

        // B deletes a solve; A still has it until it syncs.
        const gone = B.timer.sessions.s1.solves[1];
        B.timer.sessions.s1.solves.splice(1, 1);
        B.timer.sessions.s1.deletedIds = [gone.id];
        await B.sync(acc); await A.sync(acc); await B.sync(acc);
        check('a solve deleted on B goes from A', !A.timer.sessions.s1.solves.some(s => s.id === gone.id));
        check('...and does not come back to B', !B.timer.sessions.s1.solves.some(s => s.id === gone.id));

        // A clears the session at 500; B made one at 600 meanwhile.
        A.timer.sessions.s1.solves = []; A.timer.sessions.s1.clearedAt = 500;
        B.timer.sessions.s1.solves.push(solve(7000, 600));
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('"clear session" clears what was there, on both', times(A, 's1') === '7000' && times(B, 's1') === '7000', `${times(A, 's1')} | ${times(B, 's1')}`);

        // A renames it later than B does: A's name wins.
        B.timer.sessions.s1.name = 'Old name'; B.timer.sessions.s1.updatedAt = 50;
        A.timer.sessions.s1.name = 'New name'; A.timer.sessions.s1.updatedAt = 60;
        await B.sync(acc); await A.sync(acc); await B.sync(acc);
        check('the later rename wins on both', A.timer.sessions.s1.name === 'New name' && B.timer.sessions.s1.name === 'New name');

        // A deletes the session; B did not touch it since: gone on B too.
        A.timer.sessions.s2 = { id: 's2', name: 'Other', event: '222', createdAt: 2, solves: [solve(3000, 700)] };
        A.timer.sessionOrder.push('s2');
        await A.sync(acc); await B.sync(acc);
        check('a new session reaches B', times(B, 's2') === '3000' && B.timer.sessionOrder.includes('s2'));
        delete A.timer.sessions.s2; A.timer.sessionOrder = A.timer.sessionOrder.filter(x => x !== 's2');
        await A.sync(acc); await B.sync(acc);
        check('a session deleted on A goes from B', !B.timer.sessions.s2 && !B.timer.sessionOrder.includes('s2'));
        check('...and from the account', acc.db.index.timer.s2.deleted > 0 && !acc.db.parts.t_s2_0);
        await A.sync(acc);
        check('...and does not come back to A', !A.timer.sessions.s2);

        // A deletes s1, but B solved in it since: it stays, with B's solves.
        delete A.timer.sessions.s1; A.timer.sessionOrder = A.timer.sessionOrder.filter(x => x !== 's1');
        B.timer.sessions.s1.solves.push(solve(6500, 800));
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('a session deleted on A but used on B since comes back', times(A, 's1') === '7000,6500' && times(B, 's1') === '7000,6500', `${times(A, 's1')} | ${times(B, 's1')}`);
    }

    /* ---- a new device ---------------------------------------------------- */
    {
        const acc = account();
        const A = device({ s1: { id: 's1', name: 'Main', event: '333', createdAt: 1, solves: [solve(9000, 100)] } });
        await A.sync(acc);
        // B opens the timer for the first time: an empty session of its own.
        const B = device({ fresh: { id: 'fresh', name: 'Session 1', event: '333', createdAt: 2, solves: [] } });
        await B.sync(acc);
        check('a new device\'s empty session gives way to the account\'s', Object.keys(B.timer.sessions).join() === 's1' && B.timer.sessionOrder.join() === 's1');
        check('...and never reaches the account', !acc.db.index.timer.fresh);
        const C = device({ mine: { id: 'mine', name: 'Mine', event: '333', createdAt: 3, solves: [solve(8000, 200)] } });
        await C.sync(acc);
        check('a session with solves is kept beside the account\'s', Object.keys(C.timer.sessions).sort().join() === 'mine,s1');
    }

    /* ---- a big session travels in parts -------------------------------- */
    {
        const acc = account();
        const many = Array.from({ length: 2500 }, (_, i) => solve(8000 + i, 1000 + i));
        const A = device({ big: { id: 'big', name: 'csTimer 1', event: '333', createdAt: 1, solves: many } });
        const B = device();
        await A.sync(acc);
        check('2 500 solves in three parts', acc.db.index.timer.big.chunks === 3 && acc.db.parts.t_big_2.length === 500);
        await B.sync(acc);
        check('...all of them on B, in order', B.timer.sessions.big.solves.length === 2500 && B.timer.sessions.big.solves[2499].time === 10499);
        const cut = A.timer.sessions.big.solves.splice(0, 1600);
        A.timer.sessions.big.deletedIds = cut.map(s => s.id).slice(-2000);
        await A.sync(acc);
        check('deleting most of it shrinks the parts', acc.db.index.timer.big.chunks === 1 && !acc.db.parts.t_big_1 && !acc.db.parts.t_big_2);
        await B.sync(acc);
        check('...on B too', B.timer.sessions.big.solves.length === 900);
    }

    /* ---- the virtual cube's times -------------------------------------- */
    {
        const acc = account();
        const A = device(), B = device();
        A.vcube.solves = [{ id: 'v1', time: 20000, at: 10, log: [{ move: 'R', ms: 0 }] }, { id: 'v2', time: 21000, at: 20 }];
        B.vcube.solves = [{ id: 'v3', time: 19000, at: 15 }];
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('virtual-cube times merge, oldest first', A.vcube.solves.map(s => s.id).join() === 'v1,v3,v2' && B.vcube.solves.map(s => s.id).join() === 'v1,v3,v2');
        check('the moves stay on the device that made the solve', A.vcube.solves[0].log && !B.vcube.solves[0].log);
        check('...and never go to the account', !JSON.stringify(acc.db.parts).includes('"log"'));
        B.vcube.solves = B.vcube.solves.filter(s => s.id !== 'v3'); B.vcube.deleted = ['v3'];
        await B.sync(acc); await A.sync(acc);
        check('a virtual-cube time deleted on B goes from A', A.vcube.solves.map(s => s.id).join() === 'v1,v2');
    }

    /* ---- the merge itself ---------------------------------------------- */
    {
        const a = [{ id: 'a', time: 1, timestamp: 5, editedAt: 10, penalty: '+2' }];
        const b = [{ id: 'a', time: 1, timestamp: 5, editedAt: 20, penalty: 'DNF' }, { id: 'b', time: 2, timestamp: 3 }];
        const m = S.mergeSolves(a, b, [], 0, 'timestamp');
        check('the later edit wins', m.find(s => s.id === 'a').penalty === 'DNF');
        check('oldest first', m[0].id === 'b');
        const tie = S.mergeSolves([{ id: 'a', time: 1, log: [1] }], [{ id: 'a', time: 1 }], [], 0, 'at');
        check('a tie keeps this device\'s copy', !!tie[0].log);
        check('fingerprints follow the content', S.timerFp({ solves: a }) !== S.timerFp({ solves: b }) && S.timerFp({ solves: a }) === S.timerFp({ solves: JSON.parse(JSON.stringify(a)) }));
    }

    /* ---- the server ---------------------------------------------------- */
    {
        const tree = {};
        const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
        const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
        const seenPaths = [];
        global.fetch = async (url, opts = {}) => {
            const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
            seenPaths.push(p);
            const m = opts.method || 'GET';
            if (m === 'PATCH') { const body = JSON.parse(opts.body); for (const [k, v] of Object.entries(body)) setAt(`${p}/${k}`, v); }
            if (m === 'PUT') setAt(p, JSON.parse(opts.body));
            const out = m === 'GET' ? getAt(p) : { ok: 1 };
            return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
        };
        Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
        const handler = require(path.join(ROOT, 'api/auth/[action].js'));
        const session = require(path.join(ROOT, 'api/_lib/session.js'));
        const tok = session.issue({ uid: 'acct_abc123', email: 'a@b.c', name: 'Ana' });
        setAt('accounts/acct_abc123', { email: 'a@b.c', name: 'Ana', createdAt: 1 });
        const call = async (req) => {
            let status = 0, body = null;
            const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; status = this.statusCode; } };
            await handler(Object.assign({ method: 'GET', headers: {}, socket: {}, [Symbol.asyncIterator]: async function* () { } }, req), res);
            return { status, body };
        };
        const auth = { authorization: `Bearer ${tok}` };
        let r = await call({ url: '/api/auth/sync' });
        check('signed out: refused', r.status === 401, r.status);
        r = await call({ url: '/api/auth/sync', headers: auth });
        check('signed in: an empty index', r.status === 200 && JSON.stringify(r.body.index) === '{}', JSON.stringify(r.body));
        r = await call({ url: '/api/auth/sync', method: 'POST', headers: auth, body: { parts: { t_s1_0: [{ id: 'a1', time: 9000, timestamp: 5, evil: '<script>' }] }, index: { 'timer/s1': { v: 'abc', name: 'Main', chunks: 1, count: 1 } } } });
        check('a write', r.status === 200, JSON.stringify(r.body));
        check('...lands under the caller\'s own /coach/<uid>/sync', JSON.stringify(getAt('coach/acct_abc123/sync/parts/t_s1_0')) === '[{"id":"a1","time":9000,"timestamp":5}]');
        check('...without fields it does not know', !JSON.stringify(tree).includes('evil'));
        r = await call({ url: '/api/auth/sync?part=t_s1_0', query: { part: 't_s1_0' }, headers: auth });
        check('a part read back', r.body.part.length === 1 && r.body.part[0].time === 9000);
        r = await call({ url: '/api/auth/sync', headers: auth });
        check('the index read back', r.body.index.timer.s1.name === 'Main');
        for (const name of ['../accounts', 't_s1_0/../../x', 'accounts', 't_' + 'a'.repeat(50) + '_0']) {
            r = await call({ url: '/api/auth/sync', method: 'POST', headers: auth, body: { parts: { [name]: [] } } });
            check(`a part named "${name.slice(0, 20)}" is refused`, r.status === 400, r.status);
        }
        r = await call({ url: '/api/auth/sync', method: 'POST', headers: auth, body: { index: { 'accounts/x': {} } } });
        check('an index entry outside timer/vcube/order is refused', r.status === 400);
        r = await call({ url: '/api/auth/sync', method: 'POST', headers: auth, body: { parts: { t_s1_0: new Array(1001).fill({ id: 'a', time: 1 }) } } });
        check('a part of more than 1000 solves is refused', r.status === 400);
        check('every database path was the caller\'s own', seenPaths.every(p => p.startsWith('coach/acct_abc123/sync') || p.startsWith('accounts/acct_abc123/')), seenPaths.filter(p => !p.startsWith('coach/acct_abc123/sync')).join(' '));
        // A deleted account: its token still verifies, but nothing is written.
        setAt('accounts/acct_abc123', null);
        r = await call({ url: '/api/auth/sync', method: 'POST', headers: auth, body: { parts: { t_s1_0: [] } } });
        check('a deleted account cannot sync (its token still verifies)', r.status === 401 && r.body.error.code === 'account_gone', JSON.stringify(r.body));
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
