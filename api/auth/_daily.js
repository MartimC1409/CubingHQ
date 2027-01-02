/* ============================================================
   /api/auth/daily   — the daily challenge's ranking

     GET  ?date=YYYY-MM-DD   anyone: the day's top 50, how many took
                             part, and (signed in) my own place and
                             the days I did, 60 back: nobody else's
     POST { date, time, penalty }   signed in: my attempt, once a day

   The scramble is not stored: daily.js makes it from the date, here
   and in the browser alike. One attempt per person per day (the first
   one sent is kept, as the first solve is the one that counts); a
   date only from yesterday to tomorrow (time zones), never further.
   Names in a public ranking reach other people, so an email account
   must have confirmed its address. Kept under /coach (closed in the
   rules): coach/_daily/<date>/<uid>, with coach/<uid>/daily/<date>
   so the account's own entries can be found to copy or erase.
   No function of its own: one more action of /api/auth.
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const accounts = require('../_lib/accounts.js');
const { checkNames } = require('../_lib/names.js');
const rtdb = require('../_lib/rtdb.js');
const rate = require('../_lib/ratelimit.js');
const daily = require('../../daily.js');
const { EARN } = require('../_lib/coins.js');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const READ = { max: 120, windowMs: 60 * 1000 };
const WRITE = { max: 10, windowMs: 60 * 60 * 1000 };

function bad(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

function allowedDate(date, now) {
    if (!DATE.test(date)) return false;
    const t = Date.parse(`${date}T00:00:00Z`);
    const d0 = Date.parse(`${daily.today(now)}T00:00:00Z`);
    return isFinite(t) && Math.abs(t - d0) <= 24 * 3600 * 1000;
}

/** The days of an account that the calendar shows, oldest first; null when they cannot be read. */
async function daysDone(uid, now) {
    try {
        const query = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(JSON.stringify(daily.since(now)))}`;
        return Object.keys(await rtdb.get(`coach/${uid}/daily`, query) || {}).sort();
    } catch (e) { console.error('[daily] the days done could not be read:', e.message); return null; }
}

function ranked(day, meUid) {
    const list = Object.entries(day || {}).map(([uid, e]) => ({ uid, name: e.name || 'Cuber', nameOk: e.nameOk, time: e.time, penalty: e.penalty || '', at: e.at || 0 }));
    list.sort((a, b) => (daily.effective(a.time, a.penalty) - daily.effective(b.time, b.penalty)) || (a.at - b.at));
    let rank = 0, prev = null;
    list.forEach((e, i) => {
        const v = daily.effective(e.time, e.penalty);
        if (v !== prev) rank = i + 1;
        prev = v;
        e.rank = e.penalty === 'DNF' ? null : rank;
        if (meUid && e.uid === meUid) e.me = true;
    });
    return list;
}

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'The daily challenge is not set up on this deployment yet.');
        const now = Date.now();
        if (req.method === 'GET') {
            if (!rate.take(`daily-read:${rate.clientIp(req)}`, READ)) throw bad(429, 'rate_limited', 'Too many requests. Try again in a minute.');
            const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
            const date = String(q.date || daily.today(now));
            if (!DATE.test(date)) throw bad(400, 'bad_date', 'That is not a date.');
            let meUid = null;
            if (req.headers.authorization || req.headers.Authorization) { try { meUid = (await resolveSignedInUser(req)).uid; } catch (e) { meUid = null; } }
            // Only with the day being raced: an older one is asked for its time.
            const [board, days] = await Promise.all([rtdb.get(`coach/_daily/${date}`), meUid && allowedDate(date, now) ? daysDone(meUid, now) : null]);
            const list = ranked(board, meUid);
            const shown = await checkNames(list.filter((e, i) => i < 50 || e.me));
            const mine = shown.find(e => e.me) || null;
            const strip = e => ({ rank: e.rank, name: e.name, time: e.time, penalty: e.penalty, me: !!e.me });
            res.setHeader('Cache-Control', meUid ? 'no-store' : 'public, max-age=30');
            return sendJson(res, 200, { date, scramble: daily.scrambleFor(date), count: list.length, entries: shown.slice(0, 50).map(strip), mine: mine ? strip(mine) : null, ...(days && { days }) });
        }
        const me = await resolveSignedInUser(req, { required: 'Sign in to be in the ranking.' });
        if (!rate.take(`daily:${me.uid}`, WRITE)) throw bad(429, 'rate_limited', 'Too many attempts.');
        await accounts.requireVerifiedEmail(me.uid);
        const body = (await readBody(req)) || {};
        const date = String(body.date || '');
        if (!allowedDate(date, now)) throw bad(400, 'bad_date', 'That is not today\'s challenge.');
        const time = Math.round(Number(body.time));
        const penalty = body.penalty === '+2' || body.penalty === 'DNF' ? body.penalty : '';
        if (!isFinite(time) || time < 1000 || time > 10 * 60 * 1000) throw bad(400, 'bad_time', 'That time does not look like a solve.');
        const existing = await rtdb.get(`coach/_daily/${date}/${me.uid}`);
        if (existing) throw bad(409, 'already', 'You already did today\'s challenge. Your first attempt is the one that counts.');
        const account = await accounts.findByUid(me.uid);
        const name = String((account && account.name) || me.name || 'Cuber').slice(0, 40);
        await rtdb.set(`coach/_daily/${date}/${me.uid}`, { name, nameOk: true, time, penalty, at: now });
        await rtdb.set(`coach/${me.uid}/daily/${date}`, true);
        sendJson(res, 200, { saved: true, coins: EARN.daily });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'The ranking cannot be reached just now.'));
        sendError(res, err);
    }
};

module.exports._internal = { ranked, allowedDate };
