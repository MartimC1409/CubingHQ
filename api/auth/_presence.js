/* ============================================================
   POST /api/auth/presence   — a page that is open, from presence.js

     { id, page }                it is in sight
     { id, page, opened: true }  the same, and it was not open until now
     { id, gone: true }          not any more

   No sign-in, and always the same quiet answer: the page that asks has
   nothing to do with it. The country is the one Vercel works out from the
   address of the request; the address itself is not kept.
   ============================================================ */
'use strict';

const { sendJson, readBody, methodGuard } = require('../_lib/http.js');
const rtdb = require('../_lib/rtdb.js');
const rate = require('../_lib/ratelimit.js');
const online = require('../_lib/online.js');
const visits = require('../_lib/visits.js');

// A whole competition can be behind one address.
const LIMIT = { max: 600, windowMs: 10 * 60 * 1000 };
// Those that run the page's scripts without anybody in front of it.
const ROBOTS = /bot\b|crawl|spider|headless|lighthouse|preview|monitor/i;

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        const { id, gone, page: address, opened } = (await readBody(req)) || {};
        if (online.ID.test(String(id)) && rtdb.isConfigured() && !ROBOTS.test(req.headers['user-agent'] || '') && rate.take(`presence:${rate.clientIp(req)}`, LIMIT)) {
            const page = visits.pageOf(address);
            if (gone === true) await online.leave(id);
            else await Promise.all([online.arrive(id, req.headers['x-vercel-ip-country'], page), opened === true && page && visits.add(page)]);
        }
    } catch (err) {
        console.error('[presence] could not record:', err && err.message);
    }
    sendJson(res, 200, { ok: true });
};
