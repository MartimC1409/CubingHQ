/* ============================================================
   /api/auth/coins   — the coins and the collection

     GET    anyone: what there is, what it costs and how coins are
            earned; signed in, also my balance, my items and what is on
     POST { buy: id }                        signed in
     POST { wear: { slot, id or null } }     signed in

   The browser says what it wants and nothing else: the balance, the
   price and who has what are worked out in _lib/coins.js.
   No function of its own: one more action of /api/auth.
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const accounts = require('../_lib/accounts.js');
const data = require('../_lib/account-data.js');
const rtdb = require('../_lib/rtdb.js');
const rate = require('../_lib/ratelimit.js');
const coins = require('../_lib/coins.js');

const READ = { max: 120, windowMs: 60 * 1000 };
const WRITE = { max: 60, windowMs: 60 * 60 * 1000 };
const bad = (status, code, message) => Object.assign(new Error(message), { status, code });

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'The collection is not set up on this deployment yet.');
        if (req.method === 'GET') {
            if (!rate.take(`coins-read:${rate.clientIp(req)}`, READ)) throw bad(429, 'rate_limited', 'Too many requests. Try again in a minute.');
            let uid = null;
            if (req.headers.authorization || req.headers.Authorization) { try { uid = (await resolveSignedInUser(req)).uid; } catch (e) { uid = null; } }
            return sendJson(res, 200, { items: coins.ITEMS, earn: coins.EARN, me: uid ? await coins.wallet(uid) : null });
        }
        const me = await resolveSignedInUser(req, { required: 'Sign in to have a collection.' });
        if (!rate.take(`coins:${me.uid}`, WRITE)) throw bad(429, 'rate_limited', 'That is a lot of changes at once. Try again later.');
        await data.requireAccount(me, accounts);
        const body = (await readBody(req)) || {};
        if (typeof body.buy === 'string') return sendJson(res, 200, { me: await coins.buy(me.uid, body.buy) });
        if (body.wear && typeof body.wear === 'object') return sendJson(res, 200, { me: await coins.wear(me.uid, body.wear.slot, body.wear.id === undefined ? null : body.wear.id) });
        throw bad(400, 'bad_request', 'Say what to buy or what to wear.');
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'Your collection cannot be reached just now. Try again shortly.'));
        sendError(res, err);
    }
};
