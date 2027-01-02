/* ============================================================
   /api/auth/league   — the weekly leagues

     GET  ?week=2026-W52&tier=0-4   anyone: a division's table; signed
                                    in, also my division and my place
     POST { week, solves: [{ time, penalty } ×5] }   my week, once

   The rules are league.js, shared with the page: the scrambles come
   from the week, the average is worked out here, never taken from the
   browser. Going up or down is settled when it is needed (the next
   time the person looks or plays) from last week's table, so there is
   nothing to run every Monday.

   Kept under /coach (closed in the rules):
     coach/_league/<week>/<tier>/<uid>   { name, nameOk, avg, best, solves, at }
     coach/<uid>/league                  { tier, last, weeks: { week: tier } }
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const accounts = require('../_lib/accounts.js');
const { checkNames } = require('../_lib/names.js');
const data = require('../_lib/account-data.js');
const clubs = require('../_lib/clubs.js');
const rtdb = require('../_lib/rtdb.js');
const rate = require('../_lib/ratelimit.js');
const L = require('../../league.js');
const { EARN } = require('../_lib/coins.js');

const READ = { max: 120, windowMs: 60 * 1000 };
const WRITE = { max: 10, windowMs: 60 * 60 * 1000 };
const bad = (status, code, message) => Object.assign(new Error(message), { status, code });

/** The division someone is in this week: { tier (null for a newcomer), move, from } */
async function standing(uid, week) {
    const rec = await rtdb.get(`coach/${uid}/league`);
    if (!rec || typeof rec.tier !== 'number') return { rec: null, tier: null, move: 0 };
    if (rec.last === week || !rec.last) return { rec, tier: rec.tier, move: rec.move || 0 };
    const list = L.ranked(await rtdb.get(`coach/_league/${rec.last}/${rec.tier}`));
    const move = L.move(list, uid, rec.tier);
    return { rec, tier: rec.tier + move, move };
}

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'The leagues are not set up on this deployment yet.');
        const week = L.weekOf();
        if (req.method === 'GET') {
            if (!rate.take(`league-read:${rate.clientIp(req)}`, READ)) throw bad(429, 'rate_limited', 'Too many requests. Try again in a minute.');
            const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
            const w = String(q.week || week);
            if (!L.isWeek(w) || L.startOf(w) > Date.now()) throw bad(400, 'bad_week', 'That week has not started.');
            let uid = null;
            if (req.headers.authorization || req.headers.Authorization) { try { uid = (await resolveSignedInUser(req)).uid; } catch (e) { uid = null; } }
            const me = uid ? await standing(uid, week) : { tier: null, move: 0 };
            const asked = /^[0-4]$/.test(String(q.tier)) ? +q.tier : null;
            const tier = asked !== null ? asked : me.tier !== null ? me.tier : 0;
            const list = L.ranked(await rtdb.get(`coach/_league/${w}/${tier}`));
            const z = L.zones(list.length, tier);
            const strip = e => ({ rank: e.rank, name: e.name, avg: e.avg === undefined ? null : e.avg, best: e.best === undefined ? null : e.best, me: e.uid === uid });
            const shown = await checkNames(list.filter((e, i) => i < 100 || e.uid === uid));
            const mine = shown.find(e => e.uid === uid);
            const played = !!(me.rec && me.rec.weeks && me.rec.weeks[week] !== undefined);
            res.setHeader('Cache-Control', uid ? 'no-store' : 'public, max-age=30');
            return sendJson(res, 200, { week: w, current: week, ends: L.endOf(w), tier, count: list.length, up: z.up, down: z.down, entries: shown.slice(0, 100).map(strip), mine: mine ? strip(mine) : null, me: { tier: me.tier, move: played ? 0 : me.move, played } });
        }
        const me = await resolveSignedInUser(req, { required: 'Sign in to be in a league.' });
        if (!rate.take(`league:${me.uid}`, WRITE)) throw bad(429, 'rate_limited', 'Too many attempts.');
        await data.requireAccount(me, accounts);
        await accounts.requireVerifiedEmail(me.uid);
        const body = (await readBody(req)) || {};
        // Started before midnight on Sunday, sent a little after: still last week's.
        const w = String(body.week || '');
        if (w !== week && !(L.isWeek(w) && w === L.weekBefore(week) && Date.now() - L.startOf(week) < 3600 * 1000)) throw bad(400, 'bad_week', 'That week is over.');
        const solves = (Array.isArray(body.solves) ? body.solves : []).slice(0, 6).map(s => ({ time: Math.round(Number(s && s.time)), penalty: s && (s.penalty === '+2' || s.penalty === 'DNF') ? s.penalty : '' }));
        if (solves.length !== 5 || solves.some(s => !isFinite(s.time) || s.time < 1000 || s.time > 10 * 60 * 1000)) throw bad(400, 'bad_time', 'Those times do not look like five solves.');
        const st = await standing(me.uid, w);
        if (st.rec && st.rec.weeks && st.rec.weeks[w] !== undefined) throw bad(409, 'already', 'You already played this week. The next one starts on Monday.');
        const avg = L.ao5(solves);
        const ok = solves.filter(s => s.penalty !== 'DNF').map(s => s.time + (s.penalty === '+2' ? 2000 : 0));
        const tier = st.tier === null ? L.firstTier(avg) : st.tier;
        const account = await accounts.findByUid(me.uid);
        const entry = { name: String((account && account.name) || me.name || 'Cuber').slice(0, 40), nameOk: true, solves, at: Date.now() };
        if (avg !== null) entry.avg = avg;
        if (ok.length) entry.best = Math.min(...ok);
        await rtdb.set(`coach/_league/${w}/${tier}/${me.uid}`, entry);
        await rtdb.patch(`coach/${me.uid}/league`, { tier, last: w, move: st.move });
        await rtdb.set(`coach/${me.uid}/league/weeks/${w}`, tier);
        // A club that cannot be reached must not lose somebody's week.
        if (avg !== null) { try { await clubs.addScore(me.uid, w, avg); } catch (e) { console.error('[league] club score not saved:', e.message); } }
        sendJson(res, 200, { saved: true, tier, avg, coins: EARN.league });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'The leagues cannot be reached just now.'));
        sendError(res, err);
    }
};
module.exports._internal = { standing };
