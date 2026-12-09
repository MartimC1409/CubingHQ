/* ============================================================
   POST /api/auth/verify-email          { uid, token }   the link
   POST /api/auth/resend-verification   (signed in)      a new link

   An email account confirms its address by following the link in the
   welcome email (#verify_uid=...&verify_token=..., a fragment so the
   token never reaches a server log). Until then it signs in and uses
   everything that is its own; friend requests, groups and a public
   profile wait (see accounts.requireVerifiedEmail).
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const accounts = require('../_lib/accounts.js');
const mailer = require('../_lib/mailer.js');
const rate = require('../_lib/ratelimit.js');
const { resolveSignedInUser } = require('../_lib/identity.js');

const SITE_URL = (process.env.COACH_SITE_URL || 'https://www.cubinghq.online').replace(/\/$/, '');
const RESEND = { max: 3, windowMs: 60 * 60 * 1000 };
const VERIFY_IP = { max: 30, windowMs: 60 * 60 * 1000 };

function verifyLink(uid, token) {
    return `${SITE_URL}/#${new URLSearchParams({ verify_uid: uid, verify_token: token }).toString()}`;
}

/** The welcome email, with the link that confirms the address. */
function welcomeEmail(name, link) {
    const safeName = String(name || 'there').replace(/[<>&]/g, '');
    const text = `Hi ${safeName},\n\n`
        + `Welcome to CubingHQ! Confirm your email address with this link (it works for 48 hours):\n\n${link}\n\n`
        + `Your account already works: the timer, the simulator, your stats and records are all there. `
        + `Confirming lets you add friends, make groups and have a public profile.\n\n`
        + `If you have a WCA ID, you can link it any time from your account panel to pull in your official results. `
        + `Not required, and nothing about signing up needed it.\n\n`
        + `If you did not make this account, ignore this email and nothing will happen.`;
    const html = `<p>Hi ${safeName},</p>`
        + `<p>Welcome to CubingHQ! Confirm your email address with the button below (it works for 48 hours).</p>`
        + `<p><a href="${link}">Confirm my email</a></p>`
        + `<p>Your account already works: the timer, the simulator, your stats and records are all there. `
        + `Confirming lets you add friends, make groups and have a public profile.</p>`
        + `<p>If you have a WCA ID, you can link it any time from your account panel to pull in your official results. `
        + `Not required, and nothing about signing up needed it.</p>`
        + `<p style="color:#666;font-size:0.9em">If you did not make this account, ignore this email and nothing will happen.</p>`;
    return { text, html };
}

/** Sends a new link; true when sent. Used by signup and by "send again". */
async function sendVerification(user) {
    if (!mailer.isConfigured()) return false;
    const token = await accounts.startEmailVerification(user.uid);
    const { text, html } = welcomeEmail(user.name, verifyLink(user.uid, token));
    await mailer.sendMail({ to: user.email, subject: 'Welcome to CubingHQ: confirm your email', text, html });
    return true;
}

async function verify(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        if (!rate.take(`verify-ip:${rate.clientIp(req)}`, VERIFY_IP)) {
            const e = new Error('Too many attempts. Try again later.'); e.status = 429; e.code = 'rate_limited'; throw e;
        }
        const body = (await readBody(req)) || {};
        const result = await accounts.verifyEmail({ uid: String(body.uid || ''), token: String(body.token || '') });
        sendJson(res, 200, result);
    } catch (err) { sendError(res, err); }
}

async function resend(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        const me = await resolveSignedInUser(req, { required: 'Sign in first.' });
        const account = await accounts.findByUid(me.uid);
        if (!account) { const e = new Error('That sign-in is not valid.'); e.status = 401; e.code = 'no_account'; throw e; }
        if (accounts.isEmailVerified(account)) return sendJson(res, 200, { verified: true });
        if (!rate.take(`verify-resend:${me.uid}`, RESEND)) {
            const e = new Error('A few links were sent already. Check your inbox (and spam), or try again in an hour.'); e.status = 429; e.code = 'rate_limited'; throw e;
        }
        let sent = false;
        try { sent = await sendVerification({ uid: me.uid, email: account.email, name: account.name }); } catch (e) { console.error('[auth] verification email failed:', e.message); }
        if (!sent) { const e = new Error('The email could not be sent just now. Try again shortly.'); e.status = 503; e.code = 'mail'; throw e; }
        sendJson(res, 200, { sent: true });
    } catch (err) { sendError(res, err); }
}

module.exports = { verify, resend, sendVerification, verifyLink };
