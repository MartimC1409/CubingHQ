/* Tests keeping the marks on algorithm cases on the account: two devices
   (alg-progress.js) and a fake account through the browser's merge
   (sync.js), then the real endpoint (api/auth/_sync.js) with the copy and
   the erasure of an account (api/_lib/account-data.js).

   A case marked on one device reaches the other; the later mark wins,
   whichever device syncs first; a reset is not undone by the other
   device; marks from before they had a date are never lost to a device
   that has none; nothing is sent when nothing changed, and nothing at
   all signed out; practice times stay on the device.

   Run: node scripts/test_sync_algs.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'sync.js'));
const P = require(path.join(ROOT, 'alg-progress.js'));
const Move = require(path.join(ROOT, 'move.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const copy = x => JSON.parse(JSON.stringify(x));
const KEY = P.STORAGE_KEY;
const k = n => P.key('3x3', 'OLL', `OLL ${n}`);

// The clock is ours, so the order of the marks is too.
let now = 1000;
Date.now = () => now;

function storage(initial) {
    const m = new Map(Object.entries(initial || {}));
    return { getItem: x => (m.has(x) ? m.get(x) : null), setItem: (x, v) => { m.set(x, String(v)); }, removeItem: x => { m.delete(x); } };
}
function account() {
    const acc = { index: {}, parts: {}, posts: 0, gets: 0 };
    acc.api = {
        index: async () => copy(acc.index),
        part: async (name) => { acc.gets++; return copy(acc.parts[name] || []); },
        post: async ({ parts = {}, index = {} }) => {
            acc.posts++;
            for (const [n, v] of Object.entries(parts)) { if (v === null) delete acc.parts[n]; else acc.parts[n] = copy(v); }
            for (const [n, v] of Object.entries(index)) acc.index[n] = copy(v);
        },
    };
    return acc;
}
function device(cases) {
    const store = storage(cases ? { [KEY]: JSON.stringify({ v: 1, cases, prefs: {} }) } : {});
    const d = { store, seen: {}, writes: 0 };
    d.open = () => { d.p = P.create(store); };
    d.open();
    d.sync = acc => S.run({ api: acc.api, timer: null, vcube: null, algs: { read: () => d.p.marks(), write: (x) => { d.writes++; d.p.applyMarks(x); } }, seen: d.seen });
    return d;
}

(async () => {
    /* ---- two devices, one account ------------------------------------- */
    {
        const acc = account(), A = device(), B = device();
        await A.sync(acc);
        check('nothing marked, nothing sent', acc.posts === 0 && !acc.index.algs);

        now = 2000; A.p.setStatus(k(1), 'known');
        now = 2100; A.p.setStatus(k(2), 'learning');
        A.p.record(k(1), 1500);
        await A.sync(acc); await B.sync(acc);
        check('a case marked on A shows on B', B.p.status(k(1)) === 'known' && B.p.status(k(2)) === 'learning');
        check('...also after B is opened again', (B.open(), B.p.status(k(1)) === 'known'));
        check('practice times stay on A', B.p.stats(k(1)).count === 0 && !JSON.stringify(acc.parts).includes('1500'));

        const posts = acc.posts, gets = acc.gets;
        await A.sync(acc); await B.sync(acc);
        check('nothing changed, nothing sent or fetched', acc.posts === posts && acc.gets === gets);
        A.p.record(k(1), 1400); A.p.setStatus(k(1), 'known');
        await A.sync(acc);
        check('a time, or the same mark again, is not a change', acc.posts === posts);

        // Both mark the same case while apart. The later mark was B's.
        now = 3000; A.p.setStatus(k(3), 'known');
        now = 3100; B.p.setStatus(k(3), 'learning');
        now = 3200; B.p.setStatus(k(4), 'known');
        await B.sync(acc); await A.sync(acc); await B.sync(acc);
        check('the later mark wins when it was sent first', A.p.status(k(3)) === 'learning' && B.p.status(k(3)) === 'learning');
        now = 4000; A.p.setStatus(k(4), 'learning');
        now = 4100; B.p.setStatus(k(4), 'new');
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('...and when it was sent last, also back to "not learnt"', A.p.status(k(4)) === 'new' && B.p.status(k(4)) === 'new');
        check('what only one of them marked is still there', A.p.status(k(1)) === 'known' && B.p.status(k(2)) === 'learning');

        /* ---- reset ---- */
        now = 5000; B.p.setStatus(k(5), 'known');
        await B.sync(acc);
        now = 6000; A.p.reset([1, 2, 3, 4, 5].map(k));
        await B.sync(acc); await A.sync(acc); await B.sync(acc); await A.sync(acc);
        const none = d => [1, 2, 3, 4, 5].every(n => d.p.status(k(n)) === 'new');
        check('a reset on A reaches B, and B does not undo it', none(A) && none(B));
        check('...not even a mark of B that A had not seen', A.p.status(k(5)) === 'new');
        now = 7000; B.p.setStatus(k(1), 'learning');
        await B.sync(acc); await A.sync(acc);
        check('a mark made after the reset stands', A.p.status(k(1)) === 'learning');
        const C = device();
        await C.sync(acc);
        check('a third device gets the same', C.p.status(k(1)) === 'learning' && C.p.status(k(2)) === 'new');
    }

    /* ---- both wrote at once --------------------------------------------- */
    {
        const acc = account(), A = device(), B = device();
        now = 1000; A.p.setStatus(k(1), 'known'); B.p.setStatus(k(2), 'known');
        await Promise.all([A.sync(acc), B.sync(acc)]);
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('two syncs at the same time lose nothing', [A, B].every(d => d.p.status(k(1)) === 'known' && d.p.status(k(2)) === 'known'));
        const posts = acc.posts;
        for (let i = 0; i < 3; i++) { await A.sync(acc); await B.sync(acc); }
        check('...and then they settle', acc.posts === posts);

        // A mark made while the parts were on their way.
        now = 2000; B.p.setStatus(k(3), 'known'); await B.sync(acc);
        const slow = Object.assign({}, acc.api, { part: async (n) => { now = 2100; A.p.setStatus(k(4), 'learning'); return acc.api.part(n); } });
        await S.run({ api: slow, algs: { read: () => A.p.marks(), write: x => A.p.applyMarks(x) }, seen: A.seen });
        check('a mark made during a sync is kept', A.p.status(k(4)) === 'learning' && A.p.status(k(3)) === 'known');
    }

    /* ---- marks from before they had a date ------------------------------- */
    {
        const acc = account();
        const A = device({ [k(1)]: { s: 'known' }, [k(2)]: { s: 'learning' }, [k(3)]: { s: 'known', t: [900], n: 1 } });
        const B = device({ [k(2)]: { s: 'known' }, [k(4)]: { s: 'known' } });
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('old marks of both devices are joined', [A, B].every(d => d.p.status(k(1)) === 'known' && d.p.status(k(3)) === 'known' && d.p.status(k(4)) === 'known'));
        check('two old marks that differ: the one further on, on both', A.p.status(k(2)) === 'known' && B.p.status(k(2)) === 'known');
        check('the practice times of A are still there', A.p.stats(k(3)).count === 1);
        now = 9000; A.p.setStatus(k(1), 'learning');
        await A.sync(acc); await B.sync(acc);
        check('a new mark beats an old one', B.p.status(k(1)) === 'learning');
    }

    /* ---- what could lose marks -------------------------------------------- */
    {
        const acc = account(), A = device();
        now = 1000; A.p.setStatus(k(1), 'known'); A.p.setStatus(k(2), 'known');
        await A.sync(acc);
        // The browser lost the marks but not the note of the last sync.
        A.store.removeItem(KEY); A.open();
        now = 2000; A.p.setStatus(k(3), 'learning');
        await A.sync(acc);
        check('marks gone from a device come back from the account', A.p.status(k(1)) === 'known' && A.p.status(k(2)) === 'known' && A.p.status(k(3)) === 'learning');
        check('...and are not taken off it', acc.parts.a_0.length === 3);

        // B's clock is an hour behind.
        const B = device();
        await B.sync(acc);
        now = 500; B.p.setStatus(k(1), 'learning');
        await B.sync(acc); await A.sync(acc);
        check('a mark made after seeing another one wins, whatever the clock says', A.p.status(k(1)) === 'learning');

        const odd = device({ 'not a case': { s: 'known' }, [k(9)]: { s: 'known' } }), other = account();
        await odd.sync(other); await odd.sync(other);
        check('what is not a case is never sent', other.parts.a_0.length === 1 && other.posts === 1);
    }

    /* ---- carried over from the old address (move.js) ----------------------- */
    {
        const at = (cases, changed) => JSON.stringify({ v: 1, cases, changed, prefs: {} });
        const r = Move.merge({ [KEY]: at({ [k(1)]: { s: 'learning', n: 1 }, [k(2)]: { s: 'known' } }, { [k(1)]: 50, [k(2)]: 60 }) },
            { [KEY]: at({ [k(1)]: { s: 'known', n: 9 }, [k(3)]: { s: 'known' } }, { [k(1)]: 40, [k(3)]: 30 }) });
        const { changed } = JSON.parse(r[KEY]);
        check('each case keeps the date of the mark it keeps', changed[k(1)] === 40 && changed[k(2)] === 60 && changed[k(3)] === 30, JSON.stringify(changed));
    }

    /* ---- the page: what makes it sync, and what never does ------------------- */
    {
        const page = async (signedIn) => {
            const on = {}, calls = [], timers = [];
            const ls = storage(signedIn ? { wca_access_token: 'token' } : {});
            const add = (name, fn) => { (on[name] = on[name] || []).push(fn); };
            class CustomEvent { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
            const win = {
                localStorage: ls, CustomEvent, console, atob, JSON, Date, Map, Set, setTimeout: (fn) => timers.push(fn), clearTimeout: () => { },
                addEventListener: add, dispatchEvent: (e) => { (on[e.type] || []).forEach(fn => fn(e)); },
                document: { documentElement: { hasAttribute: () => false }, addEventListener: add, getElementById: () => null, visibilityState: 'visible' },
                fetch: async (url, o) => { calls.push([o.method, o.body || '']); return { ok: true, json: async () => ({ index: {} }) }; },
            };
            win.window = win.self = win;
            vm.createContext(win);
            for (const f of ['alg-progress.js', 'sync.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), win);
            const flush = async () => { while (timers.length) { timers.shift()(); for (let i = 0; i < 30; i++) await null; } };
            (on.DOMContentLoaded || []).forEach(fn => fn());
            await flush();
            return { win, calls, timers, flush };
        };
        const out = await page(false);
        out.win.AlgProgress.setStatus(k(1), 'known'); out.win.AlgProgress.reset([k(1)]);
        await out.flush(); await out.win.ChqSync.sync();
        check('signed out, nothing leaves the device', out.calls.length === 0, JSON.stringify(out.calls));

        const inn = await page(true);
        inn.calls.length = 0;
        inn.win.AlgProgress.record(k(1), 1000); inn.win.AlgProgress.setPref('x', 1);
        check('signed in, a practice time does not ask for a sync', inn.timers.length === 0);
        inn.win.AlgProgress.setStatus(k(1), 'known'); inn.win.AlgProgress.setStatus(k(2), 'learning');
        await inn.flush();
        const sent = inn.calls.filter(([m]) => m === 'POST').map(([, b]) => JSON.parse(b));
        check('...a burst of marks goes in one write', sent.length === 1 && sent[0].parts.a_0.length === 2, JSON.stringify(inn.calls));
    }

    /* ---- the server ---------------------------------------------------------- */
    {
        const tree = {};
        const getAt = p => p.split('/').filter(Boolean).reduce((n, x) => (n && typeof n === 'object' ? n[x] : undefined), tree);
        const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(x => { n = n[x] = (n[x] && typeof n[x] === 'object') ? n[x] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
        global.fetch = async (url, opts = {}) => {
            const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]), m = opts.method || 'GET';
            if (m === 'PATCH') for (const [x, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${x}`, v);
            if (m === 'PUT') setAt(p, JSON.parse(opts.body));
            if (m === 'DELETE') setAt(p, null);
            const out = m === 'GET' ? getAt(p) : { ok: 1 };
            return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
        };
        Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
        now = 1.8e12;
        const handler = require(path.join(ROOT, 'api/auth/[action].js'));
        const session = require(path.join(ROOT, 'api/_lib/session.js'));
        const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));
        const ana = await accounts.create({ email: 'ana@example.com', password: 'a good password', name: 'Ana' });
        const headers = { authorization: `Bearer ${session.issue(ana)}` };
        const call = async (url, body) => {
            let out = null, status = 0;
            const res = { statusCode: 0, setHeader() { }, end(b) { out = b ? JSON.parse(b) : null; status = this.statusCode; } };
            await handler({ method: body ? 'POST' : 'GET', url, body, headers, socket: {}, query: Object.fromEntries(new URL(url, 'http://x').searchParams), [Symbol.asyncIterator]: async function* () { } }, res);
            return { status, body: out };
        };
        const real = { api: {
            index: async () => (await call('/api/auth/sync')).body.index,
            part: async n => (await call(`/api/auth/sync?part=${n}`)).body.part,
            post: async (b) => { const r = await call('/api/auth/sync', b); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); },
        } };
        const A = device(), B = device({ [k(8)]: { s: 'known' } });
        A.p.setStatus(k(1), 'known'); now++; A.p.setStatus(k(2), 'learning');
        await A.sync(real); await B.sync(real); await A.sync(real);
        check('through the real endpoint, both devices have all of it', [A, B].every(d => d.p.status(k(1)) === 'known' && d.p.status(k(2)) === 'learning' && d.p.status(k(8)) === 'known'));
        now++; B.p.reset([k(1)]);
        await B.sync(real); await A.sync(real);
        check('...and a reset too', A.p.status(k(1)) === 'new');

        // Every case there is.
        const ALGORITHMS = new Function(['algorithms.js', 'algorithms-extra.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join(';') + ';return ALGORITHMS;')();
        const all = Object.entries(ALGORITHMS).flatMap(([ev, sets]) => Object.entries(sets).flatMap(([set, d]) => (Array.isArray(d) ? d : Object.values(d).flat()).map(c => P.key(ev, set, c.name))));
        now++; all.forEach(x => A.p.setStatus(x, 'known'));
        await A.sync(real); await B.sync(real);
        check('every case of the site can be kept', all.length > 700 && B.p.summary(all).known === all.length, B.p.summary(all).known);

        const base = `coach/${ana.uid}/sync`;
        let r = await call('/api/auth/sync', { parts: { a_0: [{ k: k(1), s: 'known', c: 5, evil: 'x' }, { k: k(2), s: 'wizard', c: 5 }, { k: 'x', s: 'known' }, null, { k: k(3), s: 'new', c: 'y' }] }, index: { algs: { v: 'z', chunks: 1, count: 1 } } });
        check('only well-formed marks are stored', r.status === 200 && JSON.stringify(getAt(`${base}/parts/a_0`)) === JSON.stringify([{ k: k(1), s: 'known', c: 5 }, { k: k(3), s: 'new', c: 0 }]), JSON.stringify(getAt(`${base}/parts/a_0`)));
        for (const name of ['a_x', 'a_0/../x', 'algs']) check(`a part named "${name}" is refused`, (await call('/api/auth/sync', { parts: { [name]: [] } })).status === 400);

        r = await call('/api/auth/export');
        check('"my data" has the marks', r.body.algorithmProgress.length === 1 && r.body.algorithmProgress[0].case === k(1) && r.body.algorithmProgress[0].status === 'known' && r.body.algorithmProgress[0].changedAt === new Date(5).toISOString(), JSON.stringify(r.body.algorithmProgress));
        r = await call('/api/auth/delete-account', { password: 'a good password' });
        check('deleting the account deletes them', r.status === 200 && !JSON.stringify(tree).includes('OLL 1'));
        check('...and a device still signed in cannot put them back', (await call('/api/auth/sync', { parts: { a_0: [] } })).status === 401);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
