/* ============================================================
   Admin panel — checking a code, and counting the wrong ones
   ------------------------------------------------------------
   Five wrong codes shut the door for 15 minutes. The count lives in the
   database, because the shared rate limiter only counts within one
   server instance, and it is written conditionally, so a burst of
   guesses sent at once is counted one by one.

   The last code used is kept in the same place: a code works once, even
   if somebody read it over a shoulder and is quick.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const totp = require('./totp.js');

const MAX_WRONG = 5;
const LOCK_MS = 15 * 60 * 1000;

/**
 * @returns {result: 'ok'}
 *        | {result: 'wrong' | 'used', left}
 *        | {result: 'locked', until, now: true when this attempt did it}
 */
async function check(uid, key, code) {
    let outcome;
    await rtdb.transact(`coach/_admin/login/${uid}`, (stored) => {
        const state = stored || {};
        const now = Date.now();
        if (state.lockedUntil > now) {
            outcome = { result: 'locked', until: state.lockedUntil, now: false };
            return undefined;
        }
        const step = totp.matchStep(key, code, now);
        if (step !== null && step > (state.lastStep || 0)) {
            outcome = { result: 'ok' };
            return { wrong: 0, lastStep: step };
        }
        const wrong = (state.wrong || 0) + 1;
        const lastStep = state.lastStep || 0;
        if (wrong >= MAX_WRONG) {
            outcome = { result: 'locked', until: now + LOCK_MS, now: true };
            return { wrong: 0, lastStep, lockedUntil: now + LOCK_MS };
        }
        outcome = { result: step === null ? 'wrong' : 'used', left: MAX_WRONG - wrong };
        return { wrong, lastStep };
    });
    return outcome;
}

module.exports = { check, MAX_WRONG, LOCK_MS };
