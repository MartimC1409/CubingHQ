/* What the admin panel's tests run against instead of the outside world:
   the Firebase REST dialect the panel uses (versions, conditional writes,
   key ranges), the WCA's "who am I", the part of the Claude API the panel
   talks to (scripts/anthropic_fake.js) and a clock that can be moved.

   Used by scripts/test_admin_*.js and scripts/admin_e2e.js. Nothing here
   reaches the network: an address it does not know throws. */
'use strict';

process.env.AUTH_SIGNING_SECRET = 'test-signing-secret';
process.env.FIREBASE_DB_URL = 'https://db.example.com';
process.env.FIREBASE_DB_SECRET = 'legacy-secret';

const HOST = 'www.thecubinghq.com';
const OWNER = 'acct_owner';
const PASSWORD = 'uma password só de testes';
const claude = require('./anthropic_fake.js');

function configure() {
    process.env.ADMIN_UIDS = `${OWNER}, wca_2020TEST01`;
    process.env.ADMIN_PASSWORD = PASSWORD;
    process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret-of-32-chars-or-more';
    process.env.ANTHROPIC_API_KEY = claude.KEY;
    process.env.ANTHROPIC_WEBHOOK_SIGNING_KEY = claude.WEBHOOK_KEY;
}

/* ---- the clock ---------------------------------------------------- */

const realNow = Date.now;
let ahead = 0;
Date.now = () => realNow() + ahead;
const clock = { advance(ms) { ahead += ms; } };

/* ---- the database -------------------------------------------------- */

let data = {};
const versionOf = (value) => (value === undefined ? 'null_etag'
    : require('crypto').createHash('sha1').update(JSON.stringify(value)).digest('base64'));

function at(parts) {
    return parts.reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), data);
}
/** Firebase keeps no nulls, no empty objects and no empty lists, at any depth. */
function stored(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.length ? value.map(stored) : null;
    const kept = Object.entries(value).map(([k, v]) => {
        if (/[.$#[\]/]/.test(k)) throw new Error(`Firebase does not take the key ${k}`);
        return [k, stored(v)];
    }).filter(([, v]) => v !== null);
    return kept.length ? Object.fromEntries(kept) : null;
}
function put(parts, value) {
    value = stored(value);
    const parent = parts.slice(0, -1).reduce((node, key) => (node[key] = node[key] || {}), data);
    if (value === null) delete parent[parts[parts.length - 1]];
    else parent[parts[parts.length - 1]] = value;
    // An object whose last child went is gone too.
    if (parts.length > 1 && !Object.keys(parent).length) put(parts.slice(0, -1), null);
}
function range(node, query) {
    const [end, first, last] = ['endAt', 'limitToFirst', 'limitToLast'].map(name => query.get(name));
    let keys = Object.keys(node || {}).sort();
    if (end) keys = keys.filter(key => key <= JSON.parse(end));
    if (first) keys = keys.slice(0, Number(first));
    if (last) keys = keys.slice(-Number(last));
    return keys.length ? Object.fromEntries(keys.map(key => [key, node[key]])) : null;
}

const db = {
    down: false,
    /** Called before each request; may throw, or wait. */
    before: null,
    reset() { data = {}; },
    async fetch(url, { method = 'GET', headers = {}, body } = {}) {
        if (db.down) throw new Error('unreachable');
        if (db.before) await db.before(method, url.pathname);
        const parts = url.pathname.replace(/\.json$/, '').split('/').filter(Boolean);
        const now = at(parts);
        if (headers['if-match'] && headers['if-match'] !== versionOf(now)) return new Response('{}', { status: 412 });
        if (method === 'PUT') put(parts, JSON.parse(body));
        if (method === 'PATCH') for (const [key, value] of Object.entries(JSON.parse(body))) put([...parts, key], value);
        if (method === 'DELETE') put(parts, null);
        const answer = method !== 'GET' ? null : url.searchParams.has('orderBy') ? range(now, url.searchParams) : now;
        return new Response(JSON.stringify(answer === undefined ? null : answer),
            { headers: headers['X-Firebase-ETag'] ? { etag: versionOf(now) } : {} });
    },
};

global.fetch = async (address, options = {}) => {
    const url = new URL(address);
    if (url.hostname === 'db.example.com') return db.fetch(url, options);
    if (url.hostname === 'api.anthropic.com') return claude.fetch(url, options);
    if (url.hostname === 'www.worldcubeassociation.org' && url.pathname === '/api/v0/me') {
        return options.headers.Authorization === 'Bearer wca-token'
            ? Response.json({ me: { id: 1, wca_id: '2020TEST01', name: 'Wanda' } })
            : new Response('{}', { status: 401 });
    }
    throw new Error(`a test tried to reach ${url.hostname}`);
};

/* ---- people and requests -------------------------------------------- */

const siteSession = require('../api/_lib/session.js');
const rate = require('../api/_lib/ratelimit.js');
require('../api/admin/_lib/runs.js').timing.fileWait = 1;

const tokenFor = (uid, extra) => siteSession.issue({ uid, name: 'Ana', ...extra });

/** Accounts, no sessions, no failed attempts, no log. */
function fresh() {
    db.reset();
    db.down = false;
    db.before = null;
    claude.reset();
    rate._reset();
    configure();
    data.accounts = { [OWNER]: { name: 'Ana', email: 'ana@example.test' }, acct_other: { name: 'Bea', email: 'bea@example.test' } };
}

/**
 * One request to the real dispatcher, as the page would send it. Any
 * header can be replaced, or dropped with null.
 */
async function call(action, { method = 'POST', token, cookie, body = {}, headers = {}, query = '' } = {}) {
    const route = require('../api/admin/[action].js');
    const all = {
        host: HOST, origin: `https://${HOST}`, 'x-chq-admin': '1', 'content-type': 'application/json',
        authorization: token && `Bearer ${token}`, cookie, ...headers,
    };
    const sent = {};
    const res = { statusCode: 200, writableEnded: false, setHeader(name, value) { sent[name.toLowerCase()] = value; }, end(text) { this.text = text; this.writableEnded = true; } };
    await route({
        method, url: `/api/admin/${action}${query}`, body, socket: {},
        headers: Object.fromEntries(Object.entries(all).filter(([, value]) => value != null)),
    }, res);
    const set = sent['set-cookie'] || '';
    // A file comes as bytes; everything else is JSON.
    const isFile = Buffer.isBuffer(res.text);
    return { status: res.statusCode, body: isFile ? res.text : JSON.parse(res.text), text: String(res.text), headers: sent, setCookie: set, cookie: set.split(';')[0] };
}

/** Signs the owner in and returns the cookie to send back. */
async function signIn() {
    const r = await call('login', { token: tokenFor(OWNER), body: { password: PASSWORD } });
    if (r.status !== 200) throw new Error(`could not sign in: ${r.text}`);
    return r.cookie;
}

module.exports = { claude, HOST, OWNER, PASSWORD, configure, clock, db, fresh, tokenFor, call, signIn };
