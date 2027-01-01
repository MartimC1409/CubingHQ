/* ============================================================
   /api/auth/sync   — the signed-in person's times, on their account

     GET  /api/auth/sync               the index: what each device last
                                       wrote (a version per session)
     GET  /api/auth/sync?part=<name>   one part: up to 1000 solves
     POST /api/auth/sync               { parts: {name: solves | null},
                                         index: {key: entry | null} }

   The server is a plain store; the browser (sync.js) does the merging:
   it reads the index, fetches the parts that changed elsewhere,
   merges them solve by solve, and writes back what changed here. So
   this checks who is asking, the shape and the size of what is
   written, and nothing about cubing.

   A part named a_<n> is not solves but marks on algorithm cases, which
   ones the person knows or is learning, and when that changed: up to
   1000 of { k: case, s: status, c: when }.

   The theme and the accent colour are in the index itself, one entry
   each (prefs/theme, prefs/accent): { v: value, at: when }. Only the
   names and values of PREFS are taken; anything else is refused.

   Where it lives. Under /coach/<uid>/sync: /coach is closed to the
   world in the database rules (it held the AI Coach's synced data),
   so the times are private without a change to the rules, and the
   path is built from the verified uid alone, never from the request.
   Not under /accounts/<uid>: every sign-in reads that record whole,
   and it would then carry every solve ever made.

   No function of its own: it is one more action of /api/auth (see
   _lib/dispatch.js on the Hobby plan's twelve).
   ============================================================ */
'use strict';

const { sendJson, sendError, methodGuard, readBody } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const rtdb = require('../_lib/rtdb.js');
const ratelimit = require('../_lib/ratelimit.js');
const accounts = require('../_lib/accounts.js');
const accountData = require('../_lib/account-data.js');

const PART_NAME = /^(t_[A-Za-z0-9_-]{1,40}_\d{1,4}|[va]_\d{1,4})$/;
const INDEX_KEY = /^(timer\/[A-Za-z0-9_-]{1,40}|order|vcube|algs)$/;
// The same names and values as theme.js offers.
const PREFS = { theme: ['dark', 'light'], accent: ['orange', 'green', 'blue', 'red'] };
const PREF_KEY = new RegExp(`^prefs/(${Object.keys(PREFS).join('|')})$`);
const MAX_PART_SOLVES = 1000;
const MAX_PARTS_PER_CALL = 60;
const MAX_INDEX_KEYS = 400;
const MAX_CALL_BYTES = 2 * 1024 * 1024;
const LIMIT = { max: 120, windowMs: 60 * 1000 };

function bad(status, code, message) {
    const e = new Error(message);
    e.status = status; e.code = code;
    return e;
}

const base = uid => `coach/${uid}/sync`;

/** A solve as it may be stored: numbers and short strings only. */
function cleanSolve(s) {
    if (!s || typeof s !== 'object') return null;
    const id = String(s.id || '');
    const time = Number(s.time);
    if (!/^[A-Za-z0-9_.-]{1,60}$/.test(id) || !isFinite(time) || time < 0 || time > 24 * 3600 * 1000) return null;
    const out = { id, time: Math.round(time) };
    if (s.penalty === '+2' || s.penalty === 'DNF') out.penalty = s.penalty;
    for (const k of ['timestamp', 'at', 'editedAt', 'addedAt', 'inspectionMs', 'moves']) {
        if (Number(s[k]) > 0 && isFinite(Number(s[k]))) out[k] = Math.round(Number(s[k]));
    }
    if (typeof s.scramble === 'string' && s.scramble) out.scramble = s.scramble.slice(0, 600);
    if (typeof s.comment === 'string' && s.comment) out.comment = s.comment.slice(0, 200);
    if (typeof s.event === 'string' && /^[a-z0-9]{2,8}$/.test(s.event)) out.event = s.event;
    return out;
}

/** A mark on an algorithm case (the same checks as sync.js). */
function cleanMark(m) {
    if (!m || typeof m !== 'object' || typeof m.k !== 'string' || !/^[^|]{1,20}\|[^|]{1,40}\|[^|]{1,60}$/.test(m.k)) return null;
    if (!['new', 'learning', 'known'].includes(m.s)) return null;
    return { k: m.k, s: m.s, c: Number(m.c) > 0 ? Math.round(Math.min(Number(m.c), 8e15)) : 0 };
}

/** A preference: one of its values, and when it was chosen (0: before choices had a date). */
function cleanPref(name, e) {
    const at = e && e.at;
    if (!e || !PREFS[name].includes(e.v) || !Number.isFinite(at) || at < 0) throw bad(400, 'bad_pref', `Not a value for ${name}.`);
    return { v: e.v, at: Math.round(Math.min(at, 8e15)) };
}

/** An index entry: a handful of short fields. */
function cleanEntry(key, e) {
    if (e === null) return null;
    if (key === 'order') {
        if (!Array.isArray(e)) throw bad(400, 'bad_index', 'The session order must be a list.');
        return e.filter(x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, 500);
    }
    if (!e || typeof e !== 'object') throw bad(400, 'bad_index', 'An index entry must be an object.');
    const out = {};
    for (const k of ['v', 'name', 'event', 'importKey']) if (typeof e[k] === 'string') out[k] = e[k].slice(0, 80);
    for (const k of ['chunks', 'count', 'createdAt', 'updatedAt', 'clearedAt', 'deleted']) {
        if (isFinite(Number(e[k])) && Number(e[k]) >= 0) out[k] = Math.round(Number(e[k]));
    }
    if (Array.isArray(e.deletedIds)) out.deletedIds = e.deletedIds.filter(x => typeof x === 'string' && x.length <= 60).slice(-2000);
    if (out.chunks !== undefined && out.chunks > 1000) throw bad(400, 'too_many_parts', 'That session is too large to sync.');
    return out;
}

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        const user = await resolveSignedInUser(req, { required: 'Sign in to keep your times on your account.' });
        if (!ratelimit.take(`sync:${user.uid}`, LIMIT)) {
            res.setHeader('Retry-After', String(ratelimit.retryAfter(`sync:${user.uid}`, LIMIT)));
            throw bad(429, 'rate_limited', 'Too many syncs in a minute. It will catch up by itself.');
        }
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Keeping times on accounts is not set up on this deployment yet.');
        await accountData.requireAccount(user, accounts);

        if (req.method === 'GET') {
            const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
            if (q.part) {
                const name = String(q.part);
                if (!PART_NAME.test(name)) throw bad(400, 'bad_part', 'No such part.');
                const part = await rtdb.get(`${base(user.uid)}/parts/${name}`);
                return sendJson(res, 200, { part: Array.isArray(part) ? part : (part ? Object.values(part) : []) });
            }
            const index = await rtdb.get(`${base(user.uid)}/index`);
            return sendJson(res, 200, { index: index || {} });
        }

        const body = await readBody(req);
        if (!body || typeof body !== 'object') throw bad(400, 'bad_body', 'Nothing to write.');
        if (JSON.stringify(body).length > MAX_CALL_BYTES) throw bad(413, 'too_large', 'Send less at a time.');

        const parts = body.parts && typeof body.parts === 'object' ? body.parts : {};
        const names = Object.keys(parts);
        if (names.length > MAX_PARTS_PER_CALL) throw bad(413, 'too_large', 'Send fewer parts at a time.');
        const writes = {};
        for (const name of names) {
            if (!PART_NAME.test(name)) throw bad(400, 'bad_part', `Not a part: ${name}`);
            const v = parts[name];
            if (v === null) { writes[`parts/${name}`] = null; continue; }
            if (!Array.isArray(v) || v.length > MAX_PART_SOLVES) throw bad(400, 'bad_part', `A part is up to ${MAX_PART_SOLVES} solves.`);
            writes[`parts/${name}`] = v.map(name.startsWith('a_') ? cleanMark : cleanSolve).filter(Boolean);
        }
        const index = body.index && typeof body.index === 'object' ? body.index : {};
        const keys = Object.keys(index);
        if (keys.length > MAX_INDEX_KEYS) throw bad(413, 'too_large', 'Send fewer sessions at a time.');
        for (const key of keys) {
            const pref = PREF_KEY.exec(key);
            if (pref) { writes[`index/${key}`] = cleanPref(pref[1], index[key]); continue; }
            if (!INDEX_KEY.test(key)) throw bad(400, 'bad_index', `Not an index entry: ${key}`);
            writes[`index/${key}`] = cleanEntry(key, index[key]);
        }
        if (Object.keys(writes).length) {
            // One multi-path update: the parts and the index entries that
            // describe them land together.
            await rtdb.patch(base(user.uid), writes);
        }
        sendJson(res, 200, { ok: true, written: Object.keys(writes).length });
    } catch (err) {
        if (err && err.name === 'StorageError') {
            return sendError(res, bad(503, 'storage', 'Your times could not be reached on the account just now. They are safe on this device.'));
        }
        sendError(res, err);
    }
};

module.exports._internal = { cleanSolve, cleanEntry, PART_NAME, INDEX_KEY, PREFS };
