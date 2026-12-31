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

const read = (name) => String(process.env[name] || '').trim();
const listed = () => read('ADMIN_UIDS').split(/[\s,]+/).filter(Boolean);

const PASSWORD_MIN = 12;
const password = {
    // An accent can be one character or two, depending on the keyboard, and
    // the ends are trimmed here because they are when the variable is saved.
    clean: (text) => String(text).normalize('NFC').trim(),
    get: () => password.clean(process.env.ADMIN_PASSWORD || ''),
};

const CHECKS = {
    ADMIN_UIDS: () => listed().length > 0 && listed().every(uid => /^[A-Za-z0-9_-]+$/.test(uid)),
    ADMIN_PASSWORD: () => password.get().length >= PASSWORD_MIN,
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
// The password is part of it, so changing the password ends every session.
const sessionSecret = () => `${read('ADMIN_SESSION_SECRET')}\n${password.get()}`;

module.exports = { problems, isAdmin, password, sessionSecret };
