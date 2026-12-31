/* ============================================================
   Coach API — storage
   ------------------------------------------------------------
   Thin REST wrapper over the Firebase Realtime Database, used only
   from the server. The credential it carries bypasses the security
   rules — that is the point: /coach is closed to the world in the
   rules, and only this code can open it.

   The credential itself comes from _lib/firebase-auth.js, which
   accepts either a service account (current) or the legacy database
   secret, so this file does not care which one a deployment has.

   Paths are always built from a verified uid, never from request
   input, so a caller cannot walk out of their own subtree.
   ============================================================ */
'use strict';

const { authorize, hasCredential, CREDENTIAL_VAR } = require('./firebase-auth.js');

const DB_URL = () => (process.env.FIREBASE_DB_URL || '').replace(/\/$/, '');

class StorageError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'StorageError';
        this.code = code;
    }
}

/** True when the server is configured to persist anything at all. */
function isConfigured() {
    return !!(DB_URL() && hasCredential());
}

// Firebase keys cannot contain . $ # [ ] / or control characters.
// uids come from the WCA (letters and digits), but encode defensively
// rather than trusting that to stay true.
function safeSegment(seg) {
    const s = String(seg);
    if (!/^[A-Za-z0-9_-]+$/.test(s)) {
        throw new StorageError('bad_path', 'Unsafe storage path segment.');
    }
    return s;
}

function url(path, query) {
    if (!isConfigured()) {
        throw new StorageError('not_configured',
            'Cloud sync is not configured on this deployment.');
    }
    const clean = path.split('/').filter(Boolean).map(safeSegment).join('/');
    return `${DB_URL()}/${clean}.json${query ? `?${query}` : ''}`;
}

/**
 * One round trip. `query` is a raw query string (orderBy and friends),
 * `etag` asks for the node's version and `ifMatch` makes a write
 * conditional on it; a write refused for that reason is a conflict, not
 * an error.
 */
async function exchange(path, method, body, { query, etag, ifMatch } = {}) {
    const auth = await authorize();
    if (auth.kind === 'service_account_failed') {
        // Configured but unusable — a wrong or mangled key. Distinct from
        // "not configured", and from a rules refusal, because the fix is
        // different for each.
        console.error(`[rtdb] ${CREDENTIAL_VAR} is set but could not be used`);
        throw new StorageError('denied', 'Storage rejected the request.');
    }
    const target = url(path, [auth.query, query].filter(Boolean).join('&'));
    const headers = Object.assign({}, auth.headers);
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (etag) headers['X-Firebase-ETag'] = 'true';
    if (ifMatch) headers['if-match'] = ifMatch;

    let res;
    try {
        res = await fetch(target, {
            method,
            headers: Object.keys(headers).length ? headers : undefined,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(15000),
        });
    } catch (e) {
        throw new StorageError('unreachable', 'Storage is temporarily unreachable.');
    }
    if (ifMatch && res.status === 412) return { conflict: true };
    if (!res.ok) {
        // 401 here means the secret is wrong or the rules changed —
        // an operator problem, so make it loud in the logs.
        if (res.status === 401 || res.status === 403) {
            console.error(`[rtdb] auth rejected — check ${CREDENTIAL_VAR} and the /coach rules`);
            throw new StorageError('denied', 'Storage rejected the request.');
        }
        throw new StorageError('http_' + res.status, `Storage returned ${res.status}.`);
    }
    const version = etag ? res.headers.get('etag') : null;
    if (method === 'DELETE') return { value: null };
    const text = await res.text();
    if (!text || text === 'null') return { value: null, etag: version };
    try { return { value: JSON.parse(text), etag: version }; } catch (e) {
        throw new StorageError('malformed', 'Storage returned an unreadable response.');
    }
}

const request = async (path, method, body, opts) => (await exchange(path, method, body, opts)).value;

/**
 * Read, decide, write only if nobody wrote in between; retried on a
 * conflict. `fn` gets the current value and returns the next one, or
 * undefined to leave it alone. It can run more than once, so it must not
 * do anything but decide.
 */
async function transact(path, fn, tries = 8) {
    for (let i = 0; i < tries; i++) {
        const { value, etag } = await exchange(path, 'GET', undefined, { etag: true });
        // Without a version the write below would be unconditional, and the
        // caller is here precisely because that is not good enough.
        if (!etag) throw new StorageError('no_etag', 'Storage did not say which version it returned.');
        const next = fn(value);
        if (next === undefined) return value;
        const done = await exchange(path, 'PUT', next, { ifMatch: etag });
        if (!done.conflict) return next;
    }
    throw new StorageError('busy', 'Storage is busy. Try again.');
}

const get = (path, query) => request(path, 'GET', undefined, { query });
const set = (path, value) => request(path, 'PUT', value);
const patch = (path, value) => request(path, 'PATCH', value);
const push = (path, value) => request(path, 'POST', value);
const del = (path) => request(path, 'DELETE');

module.exports = { get, set, patch, push, del, transact, isConfigured, StorageError };
