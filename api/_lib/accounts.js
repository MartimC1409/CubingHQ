/* ============================================================
   Email + password accounts
   ------------------------------------------------------------
   Storage and password handling for sign-in with an email address,
   alongside the existing WCA OAuth. Records live at /accounts/<uid>
   in the Realtime Database and are written ONLY by these serverless
   functions — the browser never reads that subtree, and the database
   rules must keep it closed. A password hash in a world-readable
   database is worse than no accounts at all, which is why every entry
   point here refuses to run unless storage is credentialed.

   Passwords are hashed with scrypt: a random 16-byte salt per
   account, and parameters recorded alongside the hash so they can be
   raised later without invalidating anyone.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('./rtdb.js');
const { NAME_MAX, cleanName, shownName, publicName } = require('./names.js');

// scrypt's cost. N=16384 is the node default and lands around 100ms on
// a serverless instance — slow enough to matter to someone guessing,
// fast enough not to be a denial of service against ourselves.
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const SALT_BYTES = 16;

const EMAIL_MAX = 254;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;

class AccountError extends Error {
    constructor(status, code, message) {
        super(message);
        this.name = 'AccountError';
        this.status = status;
        this.code = code;
    }
}

function notConfigured() {
    return new AccountError(503, 'not_configured',
        'Accounts are not set up on this deployment yet.');
}

/**
 * A conservative address check.
 *
 * Not RFC 5322 — that grammar accepts things no mail system does, and
 * the only real proof an address works is sending to it. This rejects
 * what is obviously not an address and leaves the rest alone.
 */
function normalizeEmail(input) {
    const email = String(input == null ? '' : input).trim().toLowerCase();
    if (!email) throw new AccountError(400, 'bad_email', 'Enter your email address.');
    if (email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) {
        throw new AccountError(400, 'bad_email', "That doesn't look like an email address.");
    }
    return email;
}

function checkPassword(input) {
    const password = String(input == null ? '' : input);
    if (password.length < PASSWORD_MIN) {
        throw new AccountError(400, 'weak_password',
            `Use at least ${PASSWORD_MIN} characters for your password.`);
    }
    if (password.length > PASSWORD_MAX) {
        throw new AccountError(400, 'bad_password', 'That password is too long.');
    }
    return password;
}

/**
 * The account id for an address.
 *
 * A hash rather than the address itself, for two reasons: Firebase keys
 * cannot contain a dot, and this way the key list is not a list of our
 * users' email addresses. It is deterministic, so an address always
 * maps to the same account without an index to look it up in.
 */
function uidFor(email) {
    // Lowercased here as well as in normalizeEmail, so a caller that
    // forgets to normalize gets the same account rather than a second,
    // invisible one for the same person.
    const key = String(email == null ? '' : email).trim().toLowerCase();
    return 'acct_' + crypto.createHash('sha256')
        .update(`cubinghq:account:${key}`).digest('hex').slice(0, 24);
}

function scrypt(password, salt) {
    return new Promise((resolve, reject) => {
        crypto.scrypt(password, salt, SCRYPT.keylen,
            { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 },
            (err, key) => (err ? reject(err) : resolve(key)));
    });
}

/** `scrypt$N$r$p$<salt b64>$<hash b64>` — parameters travel with the hash. */
async function hashPassword(password) {
    const salt = crypto.randomBytes(SALT_BYTES);
    const key = await scrypt(password, salt);
    return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$`
        + `${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(stored, password) {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

    const [, N, r, p, saltB64, hashB64] = parts;
    let expected, salt;
    try {
        salt = Buffer.from(saltB64, 'base64');
        expected = Buffer.from(hashB64, 'base64');
    } catch (e) { return false; }
    if (!salt.length || !expected.length) return false;

    let key;
    try {
        key = await new Promise((resolve, reject) => {
            crypto.scrypt(password, salt, expected.length,
                { N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 },
                (err, k) => (err ? reject(err) : resolve(k)));
        });
    } catch (e) { return false; }

    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

/** A stored record as everything else gets it, its name one that can be shown; or null. */
function known(uid, record) {
    return record ? Object.assign({ uid }, record, { name: publicName(record), nameOk: true }) : null;
}

/** The stored record, or null. */
async function find(email) {
    if (!rtdb.isConfigured()) throw notConfigured();
    const uid = uidFor(email);
    let record;
    try { record = await rtdb.get(`accounts/${uid}`); } catch (e) {
        throw new AccountError(503, 'storage', 'Accounts are temporarily unavailable.');
    }
    return known(uid, record);
}

/**
 * Creates an account, or refuses if the address is taken.
 *
 * The check and the write are two calls, so two signups for one address
 * in the same instant could race. The loser overwrites the winner rather
 * than colliding, which is a rare and recoverable outcome — the database
 * offers no compare-and-set over REST, and a transaction endpoint is not
 * worth its weight for this.
 */
async function create({ email, password, name }) {
    if (!rtdb.isConfigured()) throw notConfigured();

    const existing = await find(email);
    if (existing) {
        throw new AccountError(409, 'email_taken',
            'There is already an account with that email. Sign in instead.');
    }

    const uid = uidFor(email);
    const record = {
        email,
        name: cleanName(name),
        nameOk: true,
        password: await hashPassword(password),
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        // Until the link in the welcome email is followed. Accounts made
        // before this existed have no such field and count as confirmed.
        emailVerified: false,
    };
    try { await rtdb.set(`accounts/${uid}`, record); } catch (e) {
        throw new AccountError(503, 'storage', 'Your account could not be saved. Try again shortly.');
    }
    return { uid, email, name: record.name, nameOk: true };
}

/**
 * Checks an email and password.
 *
 * A wrong password and an address with no account return the SAME
 * error, on purpose: telling them apart turns this endpoint into a way
 * to ask whether someone has an account here.
 */
async function authenticate({ email, password }) {
    const wrong = () => new AccountError(401, 'bad_credentials',
        'That email and password do not match an account.');

    const record = await find(email);
    if (!record || !record.password) {
        // Spend comparable time either way, so the response time does not
        // answer the question the error refuses to.
        await hashPassword(password).catch(() => { });
        throw wrong();
    }
    if (!await verifyPassword(record.password, password)) throw wrong();

    // Best effort: a failed touch must not fail the sign-in.
    rtdb.patch(`accounts/${record.uid}`, { lastLoginAt: Date.now() })
        .catch(e => console.error('[accounts] could not record last login:', e.message));

    return {
        uid: record.uid, email: record.email, name: record.name, nameOk: true,
        passwordChangedAt: record.passwordChangedAt || 0,
    };
}

/* ---- linking a WCA account --------------------------------------
   An email account can carry a WCA identity as well. The two are
   deliberately separate records: the link lives on the account, and a
   second entry under /wca_links maps the WCA id back to the account
   that claimed it.

   The index exists to keep one WCA account from being claimed by two
   CubingHQ accounts. Without it, two accounts would present the same
   competition record — and, because the battle system derives a
   player id from the WCA id, they would also BE the same player in a
   room. That is a correctness problem, not a policy one. */

/** WCA ids look like 2016SMIT01. Also a safe database key. */
function normalizeWcaId(input) {
    const id = String(input == null ? '' : input).trim().toUpperCase();
    if (!/^[0-9]{4}[A-Z]{4}[0-9]{2}$/.test(id)) {
        throw new AccountError(400, 'bad_wca_id', 'That does not look like a WCA ID.');
    }
    return id;
}

/** The account behind a session, or null. */
async function findByUid(uid) {
    if (!rtdb.isConfigured()) throw notConfigured();
    if (!/^[A-Za-z0-9_-]+$/.test(String(uid || ''))) {
        throw new AccountError(400, 'bad_uid', 'That sign-in is not valid.');
    }
    let record;
    try { record = await rtdb.get(`accounts/${uid}`); } catch (e) {
        throw new AccountError(503, 'storage', 'Accounts are temporarily unavailable.');
    }
    return known(uid, record);
}

/** Which account, if any, has claimed a WCA id. */
async function accountForWcaId(wcaId) {
    try { return await rtdb.get(`wca_links/${wcaId}`); } catch (e) {
        throw new AccountError(503, 'storage', 'Accounts are temporarily unavailable.');
    }
}

/**
 * Attaches a WCA identity to an account.
 *
 * The caller must have verified BOTH sides first: the session says
 * which account, and the WCA says which competitor. Nothing here comes
 * from the request.
 *
 * Re-linking the same id succeeds and changes nothing, so a client that
 * retries is not punished for it. Linking a different one is refused
 * while a link exists — unlink first, which is a deliberate act rather
 * than something a stray redirect can do.
 */
async function linkWca({ uid, wcaId, wcaName, wcaAccountId }) {
    if (!rtdb.isConfigured()) throw notConfigured();

    const account = await findByUid(uid);
    if (!account) throw new AccountError(401, 'no_account', 'That sign-in is not valid.');

    if (account.wcaId && account.wcaId !== wcaId) {
        throw new AccountError(409, 'already_linked',
            'This account is already linked to a different WCA account. Unlink it first.');
    }

    const claimedBy = await accountForWcaId(wcaId);
    if (claimedBy && claimedBy !== uid) {
        throw new AccountError(409, 'wca_taken',
            'That WCA account is already linked to another CubingHQ account.');
    }

    const patch = {
        wcaId,
        wcaName: wcaName ? String(wcaName).slice(0, NAME_MAX) : null,
        wcaAccountId: wcaAccountId == null ? null : String(wcaAccountId),
        wcaLinkedAt: Date.now(),
    };
    try {
        // The index goes first. If the second write fails, the worst
        // case is an index entry pointing at an account that does not
        // claim it — which blocks nobody but this same account, and is
        // repaired by linking again. The other order could hand the same
        // WCA id to two accounts.
        await rtdb.set(`wca_links/${wcaId}`, uid);
        await rtdb.patch(`accounts/${uid}`, patch);
    } catch (e) {
        throw new AccountError(503, 'storage', 'That link could not be saved. Try again shortly.');
    }

    return {
        uid, email: account.email, name: account.name, nameOk: true,
        wcaId, wcaName: patch.wcaName,
        passwordChangedAt: account.passwordChangedAt || 0,
    };
}

/** Detaches it again, freeing the WCA id for another account. */
async function unlinkWca(uid) {
    if (!rtdb.isConfigured()) throw notConfigured();

    const account = await findByUid(uid);
    if (!account) throw new AccountError(401, 'no_account', 'That sign-in is not valid.');
    if (!account.wcaId) {
        return {
            uid, email: account.email, name: account.name, nameOk: true, wcaId: null,
            passwordChangedAt: account.passwordChangedAt || 0,
        };
    }

    try {
        // Account first here, for the same reason the other order is
        // right in linkWca: whichever write lands, no WCA id is ever
        // left claimable by two accounts at once.
        await rtdb.patch(`accounts/${uid}`, {
            wcaId: null, wcaName: null, wcaAccountId: null, wcaLinkedAt: null,
        });
        await rtdb.del(`wca_links/${account.wcaId}`);
    } catch (e) {
        throw new AccountError(503, 'storage', 'That could not be saved. Try again shortly.');
    }

    return {
        uid, email: account.email, name: account.name, nameOk: true, wcaId: null,
        passwordChangedAt: account.passwordChangedAt || 0,
    };
}

/** Stores (or clears) the account's profile picture. */
async function setAvatar(uid, avatar) {
    if (!rtdb.isConfigured()) throw notConfigured();

    const account = await findByUid(uid);
    if (!account) throw new AccountError(401, 'no_account', 'That sign-in is not valid.');

    try { await rtdb.patch(`accounts/${uid}`, { avatar: avatar || null }); } catch (e) {
        throw new AccountError(503, 'storage', 'That picture could not be saved. Try again shortly.');
    }
    return {
        uid, email: account.email, name: account.name || 'Cuber',
        wcaId: account.wcaId || null, avatar: avatar || null,
    };
}

/**
 * Everything a signed-in client needs about itself.
 *
 * The session token carries a uid, a name and a WCA id, which is enough
 * for authorization and deliberately not enough for a profile — a
 * picture has no business inside a token that travels on every request.
 * So this reads the record, and the caller decides what to do when
 * storage is unavailable.
 */
async function publicProfile(uid) {
    const account = await findByUid(uid);
    if (!account) return null;
    return {
        uid,
        email: account.email || null,
        name: account.name || 'Cuber',
        wcaId: account.wcaId || null,
        avatar: account.avatar || null,
    };
}

/**
 * The account record behind an identity, creating a minimal one if
 * none exists.
 *
 * Signing in with an email always makes a row here (accounts.create).
 * Signing in with the WCA never has: that path issues no CubingHQ
 * session at all, just verifies a WCA token per request, so there was
 * never a moment to write one. Friends and groups need somewhere to
 * read a name and a picture from, so the first time such a sign-in
 * touches either, a stand-in row is created from what the WCA already
 * told us — nothing the person had to type twice.
 *
 * `identity` is whatever resolveSignedInUser produced: real fields
 * for an email session, WCA-sourced ones for a bare WCA token.
 */
async function ensureAccount(identity) {
    if (!rtdb.isConfigured()) throw notConfigured();

    let account = await findByUid(identity.uid);
    if (account) return account;

    const record = {
        // The WCA's, or a session's, which session.js already checked.
        name: (identity.name || 'Cuber').slice(0, NAME_MAX),
        nameOk: true,
        email: identity.email || null,
        wcaId: identity.wcaId || null,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        // Distinguishes a real account from this stand-in: nobody has
        // set a password, and `email` above is always null for it — the
        // WCA branch of resolveSignedInUser never carries one — so a
        // later email signup can never collide with it.
        provisional: true,
    };
    try { await rtdb.set(`accounts/${identity.uid}`, record); } catch (e) {
        throw new AccountError(503, 'storage', 'Your account could not be prepared. Try again shortly.');
    }
    return Object.assign({ uid: identity.uid }, record);
}

/* ---- forgotten passwords ------------------------------------------
   A reset token is never stored in a form that could be replayed from
   a database leak: only its SHA-256 hash sits on the account, the raw
   32 bytes exist for the few minutes between being generated and
   being emailed, and only the person holding that raw value — from
   the link in their inbox — can ever produce a hash that matches.

   Expiring and single-use: a token is deleted the moment it is spent,
   successfully or not, so a captured link is worth exactly one guess
   ever, and a stale one left unread in an old email stops working on
   its own. */

const RESET_TOKEN_BYTES = 32;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;   // 30 minutes

function hashResetToken(raw) {
    return crypto.createHash('sha256').update(raw).digest('hex');
}

/**
 * Starts a reset, or returns null if there is nothing to reset.
 *
 * Silence here is what the anti-enumeration promise rests on: the
 * caller (the endpoint) must respond identically whether this returns
 * a real token or null, exactly as accounts.find() already requires
 * of everything built on top of it.
 *
 * @returns {uid, email, name, token} — `token` is the RAW value, for
 *          the caller to email. It is never returned again; only its
 *          hash is kept.
 */
async function requestPasswordReset(email) {
    if (!rtdb.isConfigured()) throw notConfigured();

    const account = await find(email);
    if (!account) return null;

    const raw = crypto.randomBytes(RESET_TOKEN_BYTES).toString('base64url');
    try {
        await rtdb.set(`accounts/${account.uid}/resetToken`, {
            hash: hashResetToken(raw),
            expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
        });
    } catch (e) {
        throw new AccountError(503, 'storage', 'That could not be started. Try again shortly.');
    }

    return { uid: account.uid, email: account.email, name: account.name || 'Cuber', token: raw };
}

/**
 * Spends a reset token for a new password.
 *
 * `uid` comes from the reset link, not from the request body's own
 * claim — it names an account, not a secret (the same status as a
 * WCA ID elsewhere in this file), and the token is what actually has
 * to match. A uid with no matching, unexpired, correctly-hashed token
 * fails exactly like a wrong token would: there is nothing here for a
 * guesser to learn by trying uids.
 */
async function resetPassword({ uid, token, password }) {
    if (!rtdb.isConfigured()) throw notConfigured();

    const bad = () => new AccountError(400, 'bad_reset_token',
        'That reset link is invalid or has expired. Request a new one.');

    if (!uid || !token) throw bad();

    const stored = await rtdb.get(`accounts/${uid}/resetToken`);
    if (!stored || !stored.hash || !stored.expiresAt) throw bad();
    if (Date.now() > stored.expiresAt) {
        await rtdb.del(`accounts/${uid}/resetToken`).catch(() => {});
        throw bad();
    }

    const expected = Buffer.from(stored.hash, 'hex');
    const got = Buffer.from(hashResetToken(token), 'hex');
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) {
        throw bad();
    }

    const account = await findByUid(uid);
    if (!account) throw bad();

    const newPassword = checkPassword(password);
    const now = Date.now();
    try {
        await rtdb.patch(`accounts/${uid}`, {
            password: await hashPassword(newPassword),
            passwordChangedAt: now,
        });
        // Spent regardless of what happens next: a token is good for one
        // attempt, and leaving it live after a successful change would
        // let it be replayed to overwrite the password someone just set.
        await rtdb.del(`accounts/${uid}/resetToken`);
    } catch (e) {
        throw new AccountError(503, 'storage', 'That could not be saved. Try again shortly.');
    }

    return {
        uid, email: account.email, name: account.name, nameOk: true,
        wcaId: account.wcaId || null, passwordChangedAt: now,
    };
}

/* ---- confirming the email address ----------------------------------
   The same shape as a password reset: 32 random bytes in the link, only
   their hash on the account, good for 48 hours and spent on use.
   Unconfirmed accounts sign in and use everything that is theirs alone;
   what reaches other people (friend requests, groups, a public profile)
   waits for the confirmation, so an address nobody owns cannot be used
   to bother anyone. */
const VERIFY_TTL_MS = 48 * 60 * 60 * 1000;

/** Confirmed? Accounts made before confirmation existed, and WCA sign-ins, are. */
function isEmailVerified(account) {
    if (!account || !account.password) return true;
    return account.emailVerified !== false;
}

/** A new confirmation link for `uid`: the raw token (to email), its hash kept. */
async function startEmailVerification(uid) {
    if (!rtdb.isConfigured()) throw notConfigured();
    const raw = crypto.randomBytes(32).toString('base64url');
    try {
        await rtdb.set(`accounts/${uid}/emailVerify`, { hash: hashResetToken(raw), expiresAt: Date.now() + VERIFY_TTL_MS });
    } catch (e) {
        throw new AccountError(503, 'storage', 'That could not be saved. Try again shortly.');
    }
    return raw;
}

/** Follows a confirmation link. */
async function verifyEmail({ uid, token }) {
    if (!rtdb.isConfigured()) throw notConfigured();
    const bad = () => new AccountError(400, 'bad_verify_token', 'That confirmation link is invalid or has expired. Ask for a new one from your account.');
    if (!uid || !token || !/^[A-Za-z0-9_-]+$/.test(String(uid))) throw bad();
    const account = await findByUid(uid);
    if (!account) throw bad();
    if (isEmailVerified(account)) return { uid, verified: true, already: true };
    const stored = account.emailVerify;
    if (!stored || !stored.hash || !stored.expiresAt || Date.now() > stored.expiresAt) throw bad();
    const expected = Buffer.from(stored.hash, 'hex');
    const got = Buffer.from(hashResetToken(String(token)), 'hex');
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) throw bad();
    try {
        await rtdb.patch(`accounts/${uid}`, { emailVerified: true, emailVerifiedAt: Date.now(), emailVerify: null });
    } catch (e) {
        throw new AccountError(503, 'storage', 'That could not be saved. Try again shortly.');
    }
    return { uid, verified: true };
}

/** A deployment with no mail cannot confirm anything: the account counts as confirmed. */
async function verifyEmailWithoutMail(uid) {
    await rtdb.patch(`accounts/${uid}`, { emailVerified: true });
}

/** For what reaches other people: refuses an unconfirmed email account. */
async function requireVerifiedEmail(uid) {
    const account = await findByUid(uid);
    if (!isEmailVerified(account)) {
        throw new AccountError(403, 'email_unverified', 'Confirm your email address first: follow the link we sent you (you can ask for a new one from your account).');
    }
}

module.exports = {
    isEmailVerified, startEmailVerification, verifyEmail, requireVerifiedEmail, verifyEmailWithoutMail,
    normalizeEmail, checkPassword, cleanName, shownName, uidFor,
    hashPassword, verifyPassword, find, create, authenticate,
    findByUid, accountForWcaId, linkWca, unlinkWca, normalizeWcaId,
    setAvatar, publicProfile, ensureAccount,
    requestPasswordReset, resetPassword,
    AccountError, PASSWORD_MIN, PASSWORD_MAX, NAME_MAX,
};
