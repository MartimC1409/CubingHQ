/* ============================================================
   POST /api/admin/login   { code }   (Authorization: Bearer <site token>)

   Two things at once: a CubingHQ account that is on the list, and a code
   from the phone. Signing in again with a new code replaces the session,
   which is also how an action that asks for a fresh code gets one.
   ============================================================ */
'use strict';

const accounts = require('../_lib/accounts.js');
const siteSession = require('../_lib/session.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const { route, refuse, mayAskWho } = require('./_lib/guard.js');
const config = require('./_lib/config.js');
const attempts = require('./_lib/attempts.js');
const session = require('./_lib/session.js');
const audit = require('./_lib/audit.js');

const SIGNED_OUT = 'Entra primeiro na tua conta do CubingHQ e volta a esta página.';
const UNAVAILABLE = 'Não consegui confirmar a tua conta. Tenta outra vez daqui a pouco.';

/** A site token outlives a password change, so ask the account itself. */
async function requireCurrentPassword(req) {
    const claims = siteSession.verify(String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim());
    if (!claims) return;   // a WCA sign-in: the WCA has just confirmed it
    let account;
    try { account = await accounts.findByUid(claims.uid); } catch (e) { throw refuse(503, 'storage', UNAVAILABLE); }
    const gone = !account && claims.uid.startsWith('acct_');
    if (gone || (account && siteSession.isStaleAfterPasswordChange(claims, account.passwordChangedAt))) {
        throw refuse(401, 'sign_in_required', SIGNED_OUT);
    }
}

module.exports = route('POST', async ({ req, res, body }) => {
    if (!mayAskWho(req)) throw refuse(429, 'rate_limited', 'Demasiadas tentativas. Espera 15 minutos.');
    const user = await resolveSignedInUser(req, { required: SIGNED_OUT, unavailable: UNAVAILABLE });
    await requireCurrentPassword(req);
    if (!config.isAdmin(user.uid)) {
        throw refuse(403, 'not_admin', 'Esta conta não tem acesso ao painel.', { uid: user.uid });
    }

    const code = String(body.code || '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) throw refuse(400, 'bad_code', 'Escreve os 6 dígitos que aparecem na aplicação do telemóvel.');

    const tried = await attempts.check(user.uid, config.totpKey(), code);
    if (tried.result === 'locked') {
        if (tried.now) await audit.record(user.uid, 'login', { result: 'locked' });
        const seconds = Math.max(1, Math.ceil((tried.until - Date.now()) / 1000));
        const minutes = Math.ceil(seconds / 60);
        throw Object.assign(refuse(429, 'locked',
            `Demasiados códigos errados. Podes tentar outra vez daqui a ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`), { retryAfter: seconds });
    }
    if (tried.result !== 'ok') {
        await audit.record(user.uid, 'login', { result: `${tried.result}_code` });
        const left = tried.left === 1 ? 'Resta 1 tentativa.' : `Restam ${tried.left} tentativas.`;
        throw refuse(400, `${tried.result}_code`, tried.result === 'used'
            ? `Esse código já foi usado. Espera pelo próximo. ${left}`
            : `Código errado. ${left}`);
    }

    const previous = session.readCookie(req);
    if (previous) await session.end(previous.sid);
    // The line goes in first: an entry that could not be recorded does not happen.
    await audit.record(user.uid, 'login');
    const live = await session.start(res, user);
    try { await audit.prune(); } catch (e) { console.error('[admin] could not prune the log:', e.message); }
    return session.describe(live);
}, { open: true });
