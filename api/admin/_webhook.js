/* ============================================================
   POST /api/admin/webhook   — Anthropic says a session stopped

   Like login, it answers without a session. What it asks for instead is
   the signature: made with a key only Anthropic and this server have,
   over the exact bytes received and the time they were sent.

     coach/_admin/webhooks/<event>   { at, run }   kept for 7 days

   The notice itself is only a hint: what happened is read from the
   session. It is written down after the work is done, because a function
   may be stopped as soon as it answers, and an error here makes Anthropic
   send it again.
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { sendJson, methodGuard } = require('../_lib/http.js');
const { refuse, fail } = require('./_lib/guard.js');
const { client, webhookKey, explain } = require('./_lib/anthropic.js');
const config = require('./_lib/config.js');
const runs = require('./_lib/runs.js');

const ROOT = 'coach/_admin/webhooks';
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 256 * 1024;
const TYPES = ['session.status_idled', 'session.status_terminated', 'session.budget_reached'];

/**
 * The bytes as they came. The stream is read before anything touches
 * `req.body`, which on Vercel parses them. Should the platform have done it
 * already, the text is put back together: if one byte came out different
 * the signature does not match and the notice is refused.
 */
async function received(req) {
    const tooLarge = () => refuse(413, 'too_large', 'Too large.');
    const chunks = [];
    let size = 0;
    if (!req.readableEnded && typeof req[Symbol.asyncIterator] === 'function') {
        for await (const chunk of req) {
            size += chunk.length;
            if (size > MAX_BYTES) throw tooLarge();
            chunks.push(Buffer.from(chunk));
        }
    }
    if (size) return Buffer.concat(chunks).toString('utf8');
    let { body } = req;
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    else if (body && typeof body === 'object') body = JSON.stringify(body);
    if (typeof body !== 'string' || !body) throw refuse(400, 'bad_body', 'Empty.');
    if (Buffer.byteLength(body) > MAX_BYTES) throw tooLarge();
    return body;
}

async function verified(req) {
    const h = req.headers || {};
    if (!h['webhook-id'] || !h['webhook-timestamp'] || !h['webhook-signature']) throw refuse(401, 'bad_signature', 'Not signed.');
    const text = await received(req);
    try {
        return client().beta.webhooks.unwrap(text, { headers: h, key: webhookKey() });
    } catch (err) {
        if (err.code === 'no_key') throw err;
        throw refuse(401, 'bad_signature', 'The signature does not match.');
    }
}

module.exports = async function handler(req, res) {
    try {
        if (!methodGuard(req, res, ['POST'])) return;
        if (config.problems().length || !webhookKey()) throw refuse(503, 'not_configured', 'Not configured.');
        const event = await verified(req);
        const { type, session_id: session } = event.data || {};
        if (!TYPES.includes(type) || !/^[\w-]{1,100}$/.test(event.id) || !/^[\w-]{1,100}$/.test(session)) return sendJson(res, 200, { ignored: true });

        const known = (await rtdb.get(ROOT)) || {};
        if (Object.hasOwn(known, event.id)) return sendJson(res, 200, { repeated: true });
        const run = await runs.idOfSession(client(), session);
        if (run) await runs.sync(client(), run);
        const old = Object.keys(known).filter(id => known[id].at < Date.now() - KEEP_MS);
        await rtdb.patch(ROOT, { ...Object.fromEntries(old.map(id => [id, null])), [event.id]: { at: Date.now(), run } });
        sendJson(res, 200, { ok: true });
    } catch (err) {
        fail(res, explain(err));
    }
};
