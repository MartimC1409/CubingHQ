/* ============================================================
   Admin panel — checking the password, and counting the wrong ones
   ------------------------------------------------------------
   Five wrong passwords within 15 minutes shut the door for another 15.
   The count lives in the database, because the shared rate limiter only
   counts within one server instance, and it is written conditionally, so
   a burst of guesses sent at once is counted one by one.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { password } = require('./config.js');

const MAX_WRONG = 5;
const LOCK_MS = 15 * 60 * 1000;

const digest = (text) => crypto.createHash('sha256').update(text).digest();

/** Same length whatever was typed, so the comparison says nothing about the real one. */
const isRight = (given) => crypto.timingSafeEqual(digest(password.clean(given)), digest(password.get()));

/**
 * @returns {result: 'ok'}
 *        | {result: 'wrong', left}
 *        | {result: 'locked', until, now: true when this attempt did it}
 */
async function check(uid, given) {
    const right = isRight(given);
    let outcome;
    await rtdb.transact(`coach/_admin/login/${uid}`, (stored) => {
        const state = stored || {};
        const now = Date.now();
        if (state.lockedUntil > now) {
            outcome = { result: 'locked', until: state.lockedUntil, now: false };
            return undefined;
        }
        if (right) {
            outcome = { result: 'ok' };
            return null;
        }
        const wrong = (now - state.wrongAt < LOCK_MS ? state.wrong : 0) + 1;
        if (wrong >= MAX_WRONG) {
            outcome = { result: 'locked', until: now + LOCK_MS, now: true };
            return { lockedUntil: now + LOCK_MS };
        }
        outcome = { result: 'wrong', left: MAX_WRONG - wrong };
        return { wrong, wrongAt: now };
    });
    return outcome;
}

module.exports = { check, MAX_WRONG, LOCK_MS };
