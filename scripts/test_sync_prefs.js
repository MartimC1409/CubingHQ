/* Tests the theme and the accent colour following the account: whole
   devices (theme.js and sync.js, each in a page of its own) signed in to
   one account on the real endpoint (api/auth/_sync.js), over a database
   in memory.

   A colour changed on one device is on the other at its next visit; the
   later change wins; "Only on this device" neither sends nor receives;
   nothing is sent when nothing changed, nor signed out; the server takes
   only the names and values of its list; the copy of an account has them
   and its erasure deletes them.

   Run: node scripts/test_sync_prefs.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

// The clock is ours, so the order of the changes is too.
let now = 1.8e12;
Date.now = () => now;

/* ---- the database, in memory ------------------------------------------- */
const tree = {};
const steps = p => p.split('/').filter(Boolean);
const getAt = p => steps(p).reduce((n, x) => (n && typeof n === 'object' ? n[x] : undefined), tree);
const setAt = (p, v) => {
    const ks = steps(p), last = ks.pop();
    let n = tree;
    for (const x of ks) n = n[x] = (n[x] && typeof n[x] === 'object') ? n[x] : {};
    if (v === null) delete n[last]; else n[last] = v;
};
global.fetch = async (url, opts = {}) => {
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]), m = opts.method || 'GET';
    if (m === 'PATCH') for (const [x, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${x}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'DELETE') setAt(p, null);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
const handler = require(path.join(ROOT, 'api/auth/[action].js'));
const session = require(path.join(ROOT, 'api/_lib/session.js'));
const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));

async function call(token, url, body) {
    let out = null, status = 0;
    const res = { statusCode: 0, setHeader() { }, end(b) { out = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await handler({
        method: body ? 'POST' : 'GET', url, body, headers: { authorization: `Bearer ${token}` }, socket: {},
        query: Object.fromEntries(new URL(url, 'http://x').searchParams), [Symbol.asyncIterator]: async function* () { },
    }, res);
    return { status, body: out };
}

/* ---- a device: its storage outlives the pages opened on it --------------- */
function device(token, initial) {
    const m = new Map(Object.entries(initial || {}));
    if (token) m.set('chq_auth_token', token);
    const d = { m, posts: [], calls: 0, online: true, look: () => `${m.get('sc-theme')}/${m.get('sc-accent')}` };
    d.visit = async () => {
        const on = {}, timers = [], attrs = {};
        const add = (name, fn) => { (on[name] = on[name] || []).push(fn); };
        const fire = (e) => { (on[e.type] || []).forEach(fn => fn(e)); };
        class CustomEvent { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
        const win = {
            CustomEvent, console, atob, clearTimeout: () => { }, setTimeout: fn => timers.push(fn), getComputedStyle: () => ({ getPropertyValue: () => '' }),
            localStorage: { getItem: x => (m.has(x) ? m.get(x) : null), setItem: (x, v) => { m.set(x, String(v)); }, removeItem: x => { m.delete(x); } },
            addEventListener: add, dispatchEvent: fire,
            document: {
                documentElement: { hasAttribute: () => false, setAttribute: (k, v) => { attrs[k] = v; } }, readyState: 'loading', visibilityState: 'visible',
                addEventListener: add, dispatchEvent: fire, getElementById: () => null, querySelector: () => null,
            },
            fetch: async (url, o) => {
                if (!d.online) throw new Error('offline');
                d.calls++;
                if (o.body) d.posts.push(JSON.parse(o.body));
                const r = await call(o.headers.Authorization.slice(7), url, o.body && JSON.parse(o.body));
                return { ok: r.status === 200, status: r.status, json: async () => r.body };
            },
        };
        win.window = win.self = win;
        vm.createContext(win);
        vm.runInContext('Date.now = () => __now()', Object.assign(win, { __now: () => now }));
        for (const f of ['theme.js', 'sync.js']) vm.runInContext(read(f), win);
        d.settle = async () => { while (timers.length) { timers.shift()(); await new Promise(r => setImmediate(r)); for (let i = 0; i < 200; i++) await null; } };
        d.win = win; d.T = win.AppTheme; d.attrs = attrs; d.timers = timers;
        (on.DOMContentLoaded || []).forEach(fn => fn());
        await d.settle();
        return d;
    };
    return d;
}

(async () => {
    const person = async (name) => {
        const acc = await accounts.create({ email: `${name}@example.com`, password: 'a good password', name });
        return { uid: acc.uid, token: session.issue(acc), prefs: () => getAt(`coach/${acc.uid}/sync/index/prefs`) };
    };

    /* ---- two devices, one account ------------------------------------- */
    {
        const ana = await person('Ana'), A = device(ana.token), B = device(ana.token);
        await A.visit(); await B.visit();
        check('nothing chosen, nothing sent', !A.posts.length && !B.posts.length && !ana.prefs());

        now += 1000; A.T.setAccent('blue'); A.T.setAccent('red'); A.T.setMode('light');
        await A.settle();
        check('a burst of changes goes in one write', A.posts.length === 1, JSON.stringify(A.posts));
        check('...with nothing but the two choices', JSON.stringify(Object.keys(A.posts[0].index).sort()) === '["prefs/accent","prefs/theme"]');
        await B.visit();
        check('changed on A, it is on B at the next visit', B.look() === 'light/red', B.look());
        check('...and on the page that is open', B.attrs['data-theme'] === 'light' && B.attrs['data-accent'] === 'red');
        const fresh = device(ana.token);
        await fresh.visit();
        check('a new device gets it on its first visit', fresh.look() === 'light/red', fresh.look());

        A.posts = []; B.posts = [];
        await A.visit(); await B.visit(); A.T.setAccent('red'); await A.settle();
        check('nothing changed, nothing sent', !A.posts.length && !B.posts.length && !fresh.posts.length, JSON.stringify(A.posts));

        // Changed on both while apart, each a different thing, then the same one.
        A.online = B.online = false;
        now += 1000; A.T.setMode('dark'); await A.settle();
        now += 1000; B.T.setAccent('blue'); await B.settle();
        now += 1000; A.T.setAccent('orange'); await A.settle();
        now += 1000; B.T.setAccent('green'); await B.settle();
        A.online = B.online = true;
        await B.visit(); await A.visit(); await B.visit();
        check('the later change wins, each choice on its own', A.look() === 'dark/green' && B.look() === 'dark/green', `${A.look()} ${B.look()}`);

        // A's clock is an hour behind.
        now -= 3600e3; A.T.setAccent('blue'); await A.settle(); now += 3600e3;
        await B.visit();
        check('a change made after seeing another one wins, whatever the clock says', B.look() === 'dark/blue', B.look());

        /* ---- only on this device ---- */
        now += 1000; B.T.setLocalOnly(true);
        now += 1000; B.T.setMode('light'); B.posts = [];
        await B.settle(); await A.visit(); await B.visit();
        check('"Only on this device": what changes there stays there', A.look() === 'dark/blue' && B.look() === 'light/blue' && !B.posts.length, `${A.look()} ${B.look()}`);
        now += 1000; A.T.setAccent('orange'); await A.settle(); await B.visit();
        check('...and what changes elsewhere does not reach it', B.look() === 'light/blue' && B.T.isLocalOnly(), B.look());
        now += 1000; B.T.setLocalOnly(false); await B.settle(); await A.visit();
        check('switched off, it has the account\'s again, and sends nothing of its own', B.look() === 'dark/orange' && A.look() === 'dark/orange' && !B.posts.length, `${A.look()} ${B.look()}`);
        now += 1000; B.T.setMode('light'); await B.settle(); await A.visit();
        check('...and its changes count once more', A.look() === 'light/orange', A.look());

        /* ---- signed out, and someone else's computer ---- */
        const out = device(null);
        await out.visit(); out.T.setAccent('red'); out.T.setMode('dark'); await out.settle();
        check('signed out, nothing leaves the device', out.calls === 0);
        now += 1000; out.T.setAccent('green');
        out.m.set('chq_auth_token', ana.token);
        await out.visit(); await out.visit(); await A.visit();
        check('signing in on a computer with colours of its own brings the account\'s', out.look() === 'light/orange' && A.look() === 'light/orange', `${out.look()} ${A.look()}`);

        /* ---- a value this version does not know ---- */
        setAt(`coach/${ana.uid}/sync/index/prefs/accent`, { v: 'plaid', at: now + 5 });
        A.posts = [];
        await A.visit();
        check('a colour this page does not know changes nothing', A.look() === 'light/orange' && A.attrs['data-accent'] === 'orange' && !A.posts.length, A.look());
    }

    /* ---- choices from before they had a date ------------------------------- */
    {
        const rui = await person('Rui');
        const A = device(rui.token, { 'sc-theme': 'light', 'sc-accent': 'blue' }), B = device(rui.token, { 'sc-theme': 'dark' });
        await A.visit(); await B.visit(); await A.visit();
        check('an old choice goes to the account, and to a device that had none', B.m.get('sc-accent') === 'blue', B.look());
        check('...but does not replace one already made there', A.look() === 'light/blue' && B.m.get('sc-theme') === 'dark', `${A.look()} ${B.look()}`);
        A.posts = []; B.posts = [];
        await B.visit(); await A.visit(); await B.visit();
        check('...and it settles', !A.posts.length && !B.posts.length);
        now += 1000; B.T.setMode('light'); B.T.setMode('dark'); await B.settle(); await A.visit();
        check('the next change is for both', A.look() === 'dark/blue', A.look());
    }

    /* ---- the server ---------------------------------------------------------- */
    {
        const eva = await person('Eva');
        const post = (key, e) => call(eva.token, '/api/auth/sync', { index: { [key]: e } });
        const refused = {
            'a name not on the list': ['prefs/font', { v: 'dark', at: 1 }],
            'a name under a name': ['prefs/theme/v', { v: 'dark', at: 1 }],
            'all of them at once': ['prefs', { theme: { v: 'dark', at: 1 } }],
            'a value not on the list': ['prefs/theme', { v: 'sepia', at: 1 }],
            'the value of another name': ['prefs/theme', { v: 'red', at: 1 }],
            'a value that is not text': ['prefs/accent', { v: ['red'], at: 1 }],
            'no value': ['prefs/accent', { at: 1 }],
            'nothing': ['prefs/accent', null],
            'a date that is not one': ['prefs/accent', { v: 'red', at: 'today' }],
        };
        for (const [what, [key, e]] of Object.entries(refused)) check(`the server refuses ${what}`, (await post(key, e)).status === 400);
        check('...and stored none of it', !eva.prefs(), JSON.stringify(eva.prefs()));
        const r = await post('prefs/theme', { v: 'light', at: 5, evil: 'x' });
        check('only the value and its date are stored', r.status === 200 && JSON.stringify(eva.prefs()) === '{"theme":{"v":"light","at":5}}', JSON.stringify(eva.prefs()));

        const { PREFS } = require(path.join(ROOT, 'api/auth/_sync.js'))._internal;
        const page = await device(null).visit();
        check('the page and the server have the same list', JSON.stringify(PREFS) === JSON.stringify({ theme: page.T.MODES, accent: page.T.ACCENTS }));

        await post('prefs/accent', { v: 'red', at: 0 });
        const mine = (await call(eva.token, '/api/auth/export')).body.preferences;
        check('"my data" has them', JSON.stringify(mine) === JSON.stringify({ theme: { value: 'light', changedAt: new Date(5).toISOString() }, accent: { value: 'red', changedAt: null } }), JSON.stringify(mine));
        const gone = await call(eva.token, '/api/auth/delete-account', { password: 'a good password' });
        check('deleting the account deletes them', gone.status === 200 && !eva.prefs());
        check('...and a device still signed in cannot put them back', (await post('prefs/theme', { v: 'light', at: 9 })).status === 401 && !eva.prefs());
    }

    /* ---- the rest of it ------------------------------------------------------ */
    const Move = require(path.join(ROOT, 'move.js'));
    check('the dates do not go to another address without their choices', !('sc-prefs' in Move.pack({ 'sc-prefs': '{}', 'sc-theme': 'light' })));
    check('the policies say so', /theme and accent colour/i.test(read('privacy.html')) && read('cookies.html').includes('sc-prefs'));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
