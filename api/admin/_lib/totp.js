/* ============================================================
   Admin panel — one-time codes
   ------------------------------------------------------------
   RFC 6238 as every authenticator app implements it: SHA-1, a new code
   every 30 seconds, six digits. Pure functions; remembering which code
   was already used is attempts.js's job.
   ============================================================ */
'use strict';

const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30 * 1000;
const DRIFT = 1;   // one step either side, for a phone whose clock is a little off

function encodeBase32(bytes) {
    let bits = 0, held = 0, out = '';
    for (const byte of bytes) {
        held = (held << 8) | byte;
        bits += 8;
        while (bits >= 5) { bits -= 5; out += ALPHABET[(held >>> bits) & 31]; }
        held &= (1 << bits) - 1;
    }
    return bits ? out + ALPHABET[(held << (5 - bits)) & 31] : out;
}

/** The bytes behind a base32 secret, or null if it is not one. */
function decodeBase32(text) {
    const clean = String(text || '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
    if (!clean) return null;
    let bits = 0, held = 0;
    const out = [];
    for (const char of clean) {
        const value = ALPHABET.indexOf(char);
        if (value < 0) return null;
        held = (held << 5) | value;
        bits += 5;
        if (bits >= 8) { bits -= 8; out.push((held >>> bits) & 255); }
        held &= (1 << bits) - 1;
    }
    return Buffer.from(out);
}

const stepAt = (now) => Math.floor(now / STEP_MS);

function codeAt(key, step) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const mac = crypto.createHmac('sha1', key).update(counter).digest();
    const offset = mac[mac.length - 1] & 15;
    return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** The step a code belongs to, or null when it is not valid now. */
function matchStep(key, code, now = Date.now()) {
    const given = Buffer.from(String(code));
    let found = null;
    // Every candidate is compared, whichever matches.
    for (let step = stepAt(now) - DRIFT; step <= stepAt(now) + DRIFT; step++) {
        const want = Buffer.from(codeAt(key, step));
        if (given.length === want.length && crypto.timingSafeEqual(given, want)) found = step;
    }
    return found;
}

module.exports = { encodeBase32, decodeBase32, codeAt, matchStep, stepAt, STEP_MS };
