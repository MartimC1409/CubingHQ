/* ============================================================
   POST /api/auth/errors   — script errors from errlog.js

     { errors: [{ kind, msg, src, line, col, stack, page, lang, ua }] }

   No sign-in: errors happen to everyone. Each address may send a
   few batches an hour; past that, and whenever storage is not set
   up, the answer is a quiet "nothing recorded" — the page that sent
   it has nothing useful to do with an error about its errors.
   See api/_lib/error-log.js for what is kept.
   ============================================================ */
'use strict';

const { sendJson, readBody, methodGuard } = require('../_lib/http.js');
const rtdb = require('../_lib/rtdb.js');
const rate = require('../_lib/ratelimit.js');
const errorLog = require('../_lib/error-log.js');

const LIMIT = { max: 20, windowMs: 60 * 60 * 1000 };

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        if (!rate.take(`errors:${rate.clientIp(req)}`, LIMIT) || !rtdb.isConfigured()) return sendJson(res, 200, { logged: 0 });
        const body = (await readBody(req)) || {};
        const logged = await errorLog.record(rtdb, body.errors, Date.now());
        sendJson(res, 200, { logged });
    } catch (err) {
        console.error('[errors] could not record:', err && err.message);
        sendJson(res, 200, { logged: 0 });
    }
};
