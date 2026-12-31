/* ============================================================
   Admin panel — configuration
   ------------------------------------------------------------
   The variables the panel cannot run without. They exist only in the
   Production environment, so a preview build of a pull request, whose
   code nobody has approved yet, answers 503 and lets nobody in.
   Absent and unusable are the same thing here: the panel stays shut.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { hasCredential } = require('../../_lib/firebase-auth.js');
const { decodeBase32 } = require('./totp.js');

const read = (name) => String(process.env[name] || '').trim();
const listed = () => read('ADMIN_UIDS').split(/[\s,]+/).filter(Boolean);

const CHECKS = {
    ADMIN_UIDS: () => listed().length > 0 && listed().every(uid => /^[A-Za-z0-9_-]+$/.test(uid)),
    // RFC 4226 asks for a shared secret of at least 128 bits.
    ADMIN_TOTP_SECRET: () => (decodeBase32(read('ADMIN_TOTP_SECRET')) || '').length >= 16,
    ADMIN_SESSION_SECRET: () => read('ADMIN_SESSION_SECRET').length >= 32,
};

/** @returns [{name, problem: 'missing' | 'invalid'}], empty when ready. */
function problems() {
    const out = [];
    for (const [name, usable] of Object.entries(CHECKS)) {
        if (!read(name)) out.push({ name, problem: 'missing' });
        else if (!usable()) out.push({ name, problem: 'invalid' });
    }
    if (!rtdb.isConfigured()) {
        if (!read('FIREBASE_DB_URL')) out.push({ name: 'FIREBASE_DB_URL', problem: 'missing' });
        if (!hasCredential()) out.push({ name: 'FIREBASE_SERVICE_ACCOUNT_JSON', problem: 'missing' });
    }
    return out;
}

const isAdmin = (uid) => listed().includes(String(uid));
const totpKey = () => decodeBase32(read('ADMIN_TOTP_SECRET'));
const sessionSecret = () => read('ADMIN_SESSION_SECRET');

module.exports = { problems, isAdmin, totpKey, sessionSecret };
