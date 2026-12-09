/* ============================================================
   GET /api/auth/export   — a copy of everything held for the account

   The GDPR's right of access and to portability, without writing to
   us: one JSON file (see _lib/account-data.js for what is in it, and
   what is never: the password hash, a reset token). Times kept only
   on a device are not here; the timer exports those itself.
   ============================================================ */
'use strict';

const { sendJson, sendError, methodGuard } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const rtdb = require('../_lib/rtdb.js');
const ratelimit = require('../_lib/ratelimit.js');
const data = require('../_lib/account-data.js');

const LIMIT = { max: 10, windowMs: 60 * 60 * 1000 };
// The platform answers up to 4.5 MB; the times go first if it is more.
const MAX_BYTES = 4 * 1024 * 1024;

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['GET'])) return;
    try {
        const me = await resolveSignedInUser(req, { required: 'Sign in to download your data.' });
        if (!ratelimit.take(`export:${me.uid}`, LIMIT)) {
            const e = new Error('That is a lot of downloads at once. Try again later.'); e.status = 429; e.code = 'rate_limited'; throw e;
        }
        if (!rtdb.isConfigured()) { const e = new Error('Accounts are not set up on this deployment yet.'); e.status = 503; e.code = 'not_configured'; throw e; }
        const copy = await data.collect(me.uid);
        let body = JSON.stringify(copy, null, 1);
        if (body.length > MAX_BYTES && copy.times) {
            copy.times = { note: 'Your times are too many to fit in this file. The timer has them all: open it and use Export.' };
            body = JSON.stringify(copy, null, 1);
        }
        res.setHeader('Content-Disposition', `attachment; filename="cubinghq-my-data-${new Date().toISOString().slice(0, 10)}.json"`);
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(body);
    } catch (err) {
        if (err && err.name === 'StorageError') { const e = new Error('Your data cannot be read just now. Try again shortly.'); e.status = 503; e.code = 'storage'; return sendError(res, e); }
        sendError(res, err);
    }
};
