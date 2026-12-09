/* Tests confirming an email address (accounts.js, /api/auth/verify-email,
   /api/auth/resend-verification, the welcome email).

   Signing up sends one welcome email with a confirmation link; the
   account is unconfirmed until it is followed, and /me says so. The
   link works once; a wrong, made-up or expired token does nothing.
   "Send again" sends a new link, a few times an hour at most. Without
   mail set up, an account counts as confirmed (nothing could ever
   confirm it). Accounts made before confirmation existed count as
   confirmed. Then the page.

   Run: node scripts/test_email_verify.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const tree = {};
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
const mail = [];
global.fetch = async (url, opts = {}) => {
    if (String(url).startsWith('https://api.resend.com')) { mail.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ id: 'm' + mail.length }), text: async () => '{}' }; }
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
    const m = opts.method || 'GET';
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'DELETE') setAt(p, null);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign', RESEND_API_KEY: 'k', MAIL_FROM: 'CubingHQ <hello@example.com>' });
const handler = require(path.join(ROOT, 'api/auth/[action].js'));
const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));
const ratelimit = require(path.join(ROOT, 'api/_lib/ratelimit.js'));

async function call(req) {
    let status = 0, body = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await handler(Object.assign({ method: 'POST', headers: {}, socket: {}, query: {}, [Symbol.asyncIterator]: async function* () { } }, req), res);
    return { status, body };
}
const linkIn = m => { const u = /#(verify_uid=[^"\s<]+)/.exec(m.text || m.html); return u ? new URLSearchParams(u[1]) : null; };

(async () => {
    let r = await call({ url: '/api/auth/signup', body: { email: 'eva@example.com', password: 'a good password', name: 'Eva' } });
    check('signed up', r.status === 200 && r.body.token, JSON.stringify(r.body));
    const auth = { authorization: `Bearer ${r.body.token}` };
    const uid = r.body.user.uid;
    check('one welcome email', mail.length === 1 && mail[0].to[0] === 'eva@example.com');
    const link = linkIn(mail[0]);
    check('...with a confirmation link for this account', link && link.get('verify_uid') === uid && link.get('verify_token').length > 30);
    check('...the token itself is not kept, only its hash', !JSON.stringify(getAt(`accounts/${uid}`)).includes(link.get('verify_token')));
    r = await call({ url: '/api/auth/me', method: 'GET', headers: auth });
    check('/me says it is not confirmed', r.body.user.emailVerified === false);

    r = await call({ url: '/api/auth/verify-email', body: { uid, token: 'made-up' } });
    check('a made-up token does nothing', r.status === 400 && getAt(`accounts/${uid}/emailVerified`) === false);
    r = await call({ url: '/api/auth/verify-email', body: { uid: 'acct_nobody', token: link.get('verify_token') } });
    check('the token on another account does nothing', r.status === 400);
    r = await call({ url: '/api/auth/verify-email', body: { uid, token: link.get('verify_token') } });
    check('the link confirms it', r.status === 200 && r.body.verified === true && getAt(`accounts/${uid}/emailVerified`) === true);
    check('...and is spent', !getAt(`accounts/${uid}/emailVerify`));
    r = await call({ url: '/api/auth/me', method: 'GET', headers: auth });
    check('/me says it is confirmed', r.body.user.emailVerified === true);
    r = await call({ url: '/api/auth/verify-email', body: { uid, token: link.get('verify_token') } });
    check('following it again says so, harmlessly', r.status === 200 && r.body.already === true);

    // Expired
    r = await call({ url: '/api/auth/signup', body: { email: 'old@example.com', password: 'a good password' } });
    const uid2 = r.body.user.uid, auth2 = { authorization: `Bearer ${r.body.token}` };
    const link2 = linkIn(mail[mail.length - 1]);
    setAt(`accounts/${uid2}/emailVerify/expiresAt`, Date.now() - 1);
    r = await call({ url: '/api/auth/verify-email', body: { uid: uid2, token: link2.get('verify_token') } });
    check('an expired link does nothing', r.status === 400 && getAt(`accounts/${uid2}/emailVerified`) === false);
    // Send again
    const before = mail.length;
    r = await call({ url: '/api/auth/resend-verification', headers: auth2 });
    check('"send again" sends a new link', r.status === 200 && mail.length === before + 1);
    const link3 = linkIn(mail[mail.length - 1]);
    r = await call({ url: '/api/auth/verify-email', body: { uid: uid2, token: link2.get('verify_token') } });
    check('...and the old one no longer works', r.status === 400);
    r = await call({ url: '/api/auth/resend-verification', headers: auth2 });
    r = await call({ url: '/api/auth/resend-verification', headers: auth2 });
    r = await call({ url: '/api/auth/resend-verification', headers: auth2 });
    check('...a few times an hour at most', r.status === 429);
    r = await call({ url: '/api/auth/verify-email', body: { uid: uid2, token: linkIn(mail[mail.length - 1]).get('verify_token') } });
    check('the newest link works', r.status === 200 && getAt(`accounts/${uid2}/emailVerified`) === true);
    r = await call({ url: '/api/auth/resend-verification', headers: auth });
    check('a confirmed account is told so, and sent nothing', r.status === 200 && r.body.verified === true);

    // Older accounts, and WCA sign-ins
    setAt('accounts/acct_legacy', { email: 'legacy@example.com', password: 'scrypt$x', createdAt: 1 });
    check('an account from before confirmation existed counts as confirmed', accounts.isEmailVerified(getAt('accounts/acct_legacy')));
    check('a WCA sign-in has no email to confirm', accounts.isEmailVerified({ wcaId: '2015X', provisional: true }));

    // No mail set up: nothing could confirm it, so it counts as confirmed.
    delete process.env.RESEND_API_KEY;
    ratelimit._reset();
    r = await call({ url: '/api/auth/signup', body: { email: 'nomail@example.com', password: 'a good password' } });
    check('without mail, an account counts as confirmed', r.status === 200 && getAt(`accounts/${r.body.user.uid}/emailVerified`) === true);

    /* ---- the page ------------------------------------------------------ */
    const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('the app follows the link on load', /checkEmailVerifyLink\(\);/.test(APP) && APP.includes("'/api/auth/verify-email'"));
    check('the account offers to send it again', INDEX.includes('id="account-verify-resend"') && APP.includes("'/api/auth/resend-verification'"));
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    for (const k of ['verify.done', 'verify.bad', 'verify.pending', 'verify.resend', 'verify.sent', 'verify.wait', 'verify.failed', 'verify.needed']) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
