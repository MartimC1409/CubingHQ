/* ============================================================
   POST /api/auth/delete-account   — erase the account, by its owner

     { password }            an account made with an email address
     { confirm: "DELETE" }   one made by signing in with the WCA

   The GDPR's right to erasure, without writing to us. Everything the
   server holds for the account goes (see _lib/account-data.js): the
   record, the times kept on it, the public profile, friends and
   requests on both sides, groups (owned ones deleted, others left),
   Cube Fights history. An email account asks for its password again,
   so a phone left signed in cannot be emptied by someone else.

   Session tokens are signed, not stored, so one cannot be revoked;
   instead /api/auth/me, sync and profile refuse an email account
   whose record is gone, and every other device signs out.
   ============================================================ */
'use strict';

const { sendJson, sendError, methodGuard, readBody } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const accounts = require('../_lib/accounts.js');
const rtdb = require('../_lib/rtdb.js');
const ratelimit = require('../_lib/ratelimit.js');
const data = require('../_lib/account-data.js');

const LIMIT = { max: 5, windowMs: 60 * 60 * 1000 };

function bad(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        const me = await resolveSignedInUser(req, { required: 'Sign in to delete your account.' });
        if (!ratelimit.take(`delete:${me.uid}`, LIMIT)) throw bad(429, 'rate_limited', 'Too many attempts. Try again later.');
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Accounts are not set up on this deployment yet.');
        const body = (await readBody(req)) || {};
        const account = await accounts.findByUid(me.uid);
        if (account && account.password) {
            const ok = await accounts.verifyPassword(account.password, String(body.password || ''));
            if (!ok) throw bad(401, 'bad_password', 'That password is not right.');
        } else if (body.confirm !== 'DELETE') {
            throw bad(400, 'confirm', 'Confirm that you want to delete the account.');
        }
        const result = await data.erase(me.uid);
        if (result.failed.length) {
            console.error('[delete-account] partial erase for', me.uid, result.failed.join(', '));
            throw bad(503, 'partial', 'Part of your data could not be deleted just now. Try again: what is left will go.');
        }
        sendJson(res, 200, { deleted: true });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'Your account cannot be reached just now. Nothing was deleted; try again shortly.'));
        sendError(res, err);
    }
};
