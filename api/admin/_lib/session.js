/* ============================================================
   Admin panel — sessions
   ------------------------------------------------------------
   Unlike the site's own sign-in (a 30-day token the page can read and
   nobody can revoke), this one lives in a cookie no script can read,
   ends after 8 hours or 60 idle minutes, and exists only while its row
   is in the database: deleting the row ends it everywhere.

   The signature decides whether a cookie is ours without asking the
   database; the row decides whether it is still good.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { sessionSecret } = require('./config.js');

// __Host- makes the browser itself refuse the cookie unless it is Secure,
// has Path=/ and names no Domain, so no subdomain can plant one.
const COOKIE = '__Host-chq_admin';
const MAX_AGE_MS = 8 * 60 * 60 * 1000;
const IDLE_MS = 60 * 60 * 1000;
const TOUCH_EVERY_MS = 60 * 1000;
const ROOT = 'coach/_admin/sessions';

const sign = (payload) => crypto.createHmac('sha256', sessionSecret())
    .update(`cubinghq:admin-session:v1:${payload}`).digest('base64url');

function setCookie(res, value, maxAgeMs) {
    res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeMs / 1000}`);
}
const clearCookie = (res) => setCookie(res, '', 0);

/** The {uid, sid, exp} in the request's cookie, if we signed it and it has not run out. */
function readCookie(req) {
    const pair = String((req.headers && req.headers.cookie) || '').split(';')
        .map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`));
    if (!pair) return null;
    const [payload, given, ...rest] = pair.slice(COOKIE.length + 1).split('.');
    if (!payload || !given || rest.length) return null;
    const a = Buffer.from(given);
    const b = Buffer.from(sign(payload));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let claims;
    try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch (e) { return null; }
    if (!claims || !/^[0-9a-f]{32}$/.test(claims.sid) || !(claims.exp > Date.now())) return null;
    return claims;
}

const isLive = (row, now) => !!row && now - row.createdAt < MAX_AGE_MS && now - row.lastSeenAt < IDLE_MS;

/** Starts a session, sets its cookie, and sweeps the ones that ran out. */
async function start(res, { uid, name }) {
    const now = Date.now();
    const sid = crypto.randomBytes(16).toString('hex');
    const row = { uid, name, createdAt: now, lastSeenAt: now, passwordAt: now };
    const change = { [sid]: row };
    for (const [id, old] of Object.entries(await rtdb.get(ROOT) || {})) {
        if (!isLive(old, now)) change[id] = null;
    }
    await rtdb.patch(ROOT, change);
    const exp = now + MAX_AGE_MS;
    const payload = Buffer.from(JSON.stringify({ uid, sid, iat: now, exp })).toString('base64url');
    setCookie(res, `${payload}.${sign(payload)}`, MAX_AGE_MS);
    return { sid, ...row };
}

/** The live session behind verified cookie claims, or null. */
async function load(claims) {
    const row = await rtdb.get(`${ROOT}/${claims.sid}`);
    const now = Date.now();
    if (!isLive(row, now) || row.uid !== claims.uid) return null;
    // Once a minute is plenty for a 60-minute limit, and saves a write per
    // request. If the row was deleted meanwhile this leaves a stub with no
    // start, which is not a live session and goes in the next sweep.
    if (now - row.lastSeenAt >= TOUCH_EVERY_MS) await rtdb.patch(`${ROOT}/${claims.sid}`, { lastSeenAt: now });
    return { sid: claims.sid, ...row };
}

/** What the page may know about a session. The id stays on the server. */
const describe = ({ uid, name, createdAt }) => ({ uid, name, endsAt: createdAt + MAX_AGE_MS, idleMs: IDLE_MS });

const end = (sid) => rtdb.del(`${ROOT}/${sid}`);
const endAll = () => rtdb.del(ROOT);

module.exports = { COOKIE, MAX_AGE_MS, IDLE_MS, readCookie, clearCookie, start, load, describe, end, endAll };
