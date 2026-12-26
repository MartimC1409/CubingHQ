/* ============================================================
   The calendar of one person at one competition
   ------------------------------------------------------------
     GET /api/social/calendar?comp=&id=&lang=&lead=&all=   → text/calendar

   A phone's calendar subscribes to this address and asks again by
   itself, so a group that moves the night before moves on the phone.
   No sign-in: a calendar app cannot send one, and everything here is
   the WCA's public data (its WCIF, where competitiongroups.com keeps
   the groups). Nothing is stored; a competition is remembered for five
   minutes so that a hall full of phones is one question to the WCA.

   When the WCA does not answer this fails instead of sending an empty
   calendar: calendar apps keep what they had.
   ============================================================ */
'use strict';

const Day = require('../../comp-day.js');

const API = 'https://www.worldcubeassociation.org/api/v0';
const KEEP = 5 * 60 * 1000, MAX = 8;
const seen = new Map();     // competition id → { at, wcif (a promise) }

const failure = (status, code, message) => Object.assign(new Error(message), { status, code });

async function ask(id, fetchImpl) {
    let res;
    try { res = await fetchImpl(`${API}/competitions/${id}/wcif/public`, { signal: AbortSignal.timeout(20000) }); } catch (e) { throw failure(503, 'wca_unavailable', 'The WCA did not answer. Try again shortly.'); }
    if (res.status === 404) throw failure(404, 'not_found', 'There is no such competition.');
    if (!res.ok) throw failure(503, 'wca_unavailable', 'The WCA did not answer. Try again shortly.');
    return res.json();
}

function wcifOf(id, fetchImpl, now) {
    const hit = seen.get(id);
    if (hit && now - hit.at < KEEP) return hit.wcif;
    seen.delete(id);
    while (seen.size >= MAX) seen.delete(seen.keys().next().value);
    const wcif = ask(id, fetchImpl);
    seen.set(id, { at: now, wcif });
    wcif.catch(() => { if (seen.get(id) && seen.get(id).wcif === wcif) seen.delete(id); });
    return wcif;
}

/** @param q URLSearchParams → the text of the calendar */
async function calendar(q, opts) {
    const o = opts || {}, now = o.now || Date.now();
    const comp = String(q.get('comp') || ''), id = Day.normId(q.get('id'));
    if (!/^[A-Za-z0-9]{4,40}$/.test(comp) || !Day.WCAID.test(id)) throw failure(400, 'bad_request', 'That calendar address is not complete.');
    const lead = Number(q.get('lead'));
    const day = Day.dayOf(await wcifOf(comp, o.fetch || fetch, now), id);
    return Day.ics(day, { lang: String(q.get('lang') || 'en'), lead: Day.LEADS.includes(lead) ? lead : 0, all: q.get('all') === '1', now });
}

module.exports = { calendar, _reset: () => seen.clear() };
