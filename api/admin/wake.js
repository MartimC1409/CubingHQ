/* ============================================================
   /api/admin/wake   — the hour that alarm.js asked to be woken at
   ------------------------------------------------------------
   A function of its own, because a queue delivers to a function and not
   to an action of one. Vercel gives it no public address. Were it ever
   to have one, calling it does only what is due anyway.
   ============================================================ */
'use strict';

const { sendJson, methodGuard } = require('../_lib/http.js');
const { fail, jsonBody } = require('./_lib/guard.js');
const config = require('./_lib/config.js');
const alarm = require('./_lib/alarm.js');
const runs = require('./_lib/runs.js');

// Two clocks are never quite the same.
const EARLY_MS = 5 * 1000;

module.exports = async function wake(req, res) {
    try {
        if (!methodGuard(req, res, ['POST'])) return;
        const { at } = await jsonBody(req);
        if (Number.isFinite(at) && at > Date.now() + EARLY_MS) await alarm.set(at);
        else if (!config.problems().length) await runs.wake();
        await alarm.done(req.headers);
        sendJson(res, 200, { ok: true });
    } catch (err) {
        // Not said to be dealt with: it is delivered again in a minute.
        fail(res, err);
    }
};
