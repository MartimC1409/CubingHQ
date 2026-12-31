/* ============================================================
   Admin panel — the one door
   ------------------------------------------------------------
   Every action is built with route(), and route() asks requireAdmin()
   before the action runs. Only an action that says `open: true` skips
   it, and scripts/test_admin_guard.js holds the list of those that may.

   Messages are in Portuguese, like the panel itself.
   ============================================================ */
'use strict';

const { sendJson, sendError, methodGuard, readBody } = require('../../_lib/http.js');
const { resolveSignedInUser } = require('../../_lib/identity.js');
const rate = require('../../_lib/ratelimit.js');
const config = require('./config.js');
const session = require('./session.js');

const FRESH_MS = 10 * 60 * 1000;
// Asking who somebody is can cost a request to the WCA.
const WHO_LIMIT = { max: 30, windowMs: 15 * 60 * 1000 };

function refuse(status, code, message, extra) {
    return Object.assign(new Error(message), { status, code, extra });
}

const mayAskWho = (req) => rate.take(`admin-who:${rate.clientIp(req)}`, WHO_LIMIT);

/**
 * A change has to come from our own page: same origin, our header (which
 * another site cannot send without a preflight nobody answers) and JSON.
 * The cookie being SameSite=Strict says the same thing a third way.
 */
function requireOwnPage(req) {
    const h = req.headers || {};
    if (!h.host || h.origin !== `https://${h.host}` || h['x-chq-admin'] !== '1') {
        throw refuse(403, 'bad_origin', 'Este pedido não veio do painel. Recarrega a página e tenta outra vez.');
    }
    if (!/^application\/json\b/i.test(String(h['content-type'] || ''))) {
        throw refuse(415, 'bad_type', 'Este pedido não veio no formato certo.');
    }
}

/**
 * The live admin session behind a request, or an error.
 * @param fresh  also ask for the password to have been typed in the last 10
 *               minutes, for what lets an agent read more or cannot be undone
 */
async function requireAdmin(req, { fresh = false } = {}) {
    const signIn = () => refuse(401, 'admin_required', 'A sessão do painel terminou. Entra outra vez.');
    const claims = session.readCookie(req);
    if (!claims) throw signIn();
    if (req.method !== 'GET') requireOwnPage(req);
    const live = await session.load(claims);
    // Checked on every request, so taking a uid out of ADMIN_UIDS is enough.
    if (!live || !config.isAdmin(live.uid)) throw signIn();
    if (fresh) requireFresh(live);
    return live;
}

/** For an action that only sometimes needs it: see `fresh` above. */
function requireFresh(admin) {
    if (Date.now() - admin.passwordAt > FRESH_MS) {
        throw refuse(403, 'password_needed', 'Esta ação pede a password do painel outra vez.');
    }
}

const query = (req) => new URLSearchParams(String(req.url || '').split('?')[1] || '');

/** 503 with what is missing and, for whoever is signed in, their own uid: it is what goes in ADMIN_UIDS. */
async function notReady(req, problems) {
    let uid = null;
    if (mayAskWho(req)) {
        try { uid = (await resolveSignedInUser(req)).uid; } catch (e) { /* signed out: nothing to show */ }
    }
    const names = problems.map(p => p.name).join(', ');
    return refuse(503, 'not_configured', `O painel ainda não está configurado. Falta ou está errado: ${names}.`, { problems, uid });
}

async function jsonBody(req) {
    let body;
    try { body = await readBody(req); } catch (e) {
        throw refuse(e.status === 413 ? 413 : 400, 'bad_body', 'Não consegui ler este pedido.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw refuse(400, 'bad_body', 'Não consegui ler este pedido.');
    return body;
}

function fail(res, err) {
    if (err && err.name === 'StorageError') {
        console.error('[admin] storage:', err.code, err.message);
        return sendError(res, refuse(503, 'storage', 'A base de dados não respondeu. Tenta outra vez daqui a pouco.'));
    }
    if (!err || !err.status) {
        // Not one of ours: its message was never meant to be read.
        console.error('[admin]', err);
        return sendJson(res, 500, { error: { code: 'internal', message: 'Algo falhou no servidor. Tenta outra vez.' } });
    }
    if (err.retryAfter) res.setHeader('Retry-After', String(err.retryAfter));
    return sendJson(res, err.status, { error: { code: err.code, message: err.message, ...err.extra } });
}

/**
 * @param method   the only method the action answers
 * @param action   async ({req, res, body, admin}) => what to send back
 * @param options  open: runs without a session; fresh: see requireAdmin
 */
function route(method, action, { open = false, fresh = false } = {}) {
    return async function handler(req, res) {
        try {
            if (!methodGuard(req, res, [method])) return;
            const problems = config.problems();
            if (problems.length) throw await notReady(req, problems);
            if (open && method !== 'GET') requireOwnPage(req);
            const admin = open ? null : await requireAdmin(req, { fresh });
            const body = method === 'GET' ? null : await jsonBody(req);
            const answer = await action({ req, res, body, admin });
            // An action that sends a file ends the response itself.
            if (!res.writableEnded) sendJson(res, 200, answer || { ok: true });
        } catch (err) {
            fail(res, err);
        }
    };
}

module.exports = { route, requireAdmin, requireFresh, query, refuse, fail, jsonBody, mayAskWho };
