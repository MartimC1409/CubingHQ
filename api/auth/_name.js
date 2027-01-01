/* ============================================================
   POST /api/auth/name

     Authorization: Bearer <session token>
     { name: "..." }

   Changes the display name of an email account, and the copies of it
   that other people read (account-data.js).

   Answers with a NEW session token, as linking a WCA account does: the
   name travels inside it, and a signed token cannot be amended. Other
   devices get theirs from /api/auth/me.
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const accounts = require('../_lib/accounts.js');
const session = require('../_lib/session.js');
const rate = require('../_lib/ratelimit.js');
const data = require('../_lib/account-data.js');
const filter = require('../../content-filter.js');

const LIMIT = { max: 10, windowMs: 60 * 60 * 1000 };
const bad = (status, code, message) => Object.assign(new Error(message), { status, code });

/**
 * The name to keep, or an error that says what is wrong with it. Signing
 * up falls back to the neutral name instead; here somebody is waiting to
 * see the one they typed.
 */
function checkName(input) {
    const name = (typeof input === 'string' ? input : '').trim().replace(/\s+/g, ' ');
    // Spaces nobody can see count as nothing too.
    if (!/[^\s\p{C}]/u.test(name)) throw bad(400, 'no_name', 'Write a name.');
    if (accounts.cleanName(name) !== name || !filter.allowsName(name)) {
        throw bad(400, 'bad_name', `Choose another name, with up to ${accounts.NAME_MAX} characters: no insults, email addresses, phone numbers or links.`);
    }
    return name;
}

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        const header = req.headers.authorization || req.headers.Authorization || '';
        const match = /^Bearer\s+(.+)$/i.exec(String(header).trim());
        const me = match && session.verify(match[1].trim());
        const expired = () => bad(401, 'invalid_session', 'Sign in again to change your name.');
        if (!me) throw expired();

        const name = checkName(((await readBody(req)) || {}).name);
        if (!rate.take(`name:${me.uid}`, LIMIT)) throw bad(429, 'rate_limited', 'You changed it a few times already. Try again in an hour.');

        // A token from before a password reset must not be traded for a
        // new one, which would work again everywhere.
        const account = await accounts.findByUid(me.uid);
        if (!account || session.isStaleAfterPasswordChange(me, account.passwordChangedAt)) throw expired();

        await data.rename(me.uid, name);
        sendJson(res, 200, { token: session.issue(Object.assign({}, account, { name })), name });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', "The name couldn't be saved. Try again shortly."));
        sendError(res, err);
    }
};

module.exports._internal = { checkName };
