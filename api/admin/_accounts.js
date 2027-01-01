/* ============================================================
   Who has an account

     GET  accounts   → { at, partial, dates, created, before, accounts }

   Only what tells how the site is growing: the name people chose to show,
   how they sign in, and when they came. Each account is put together
   field by field below, so that what is added to the record one day stays
   here until somebody decides otherwise. What never leaves the server:
   the address, the password's hash, the picture, the WCA ID, friends,
   times, and the account's own id, which is made from the address.

   Like what visitors write, this is for the owner's eyes and goes to no
   agent.
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { isEmailVerified, NAME_MAX } = require('../_lib/accounts.js');
const { route } = require('./_lib/guard.js');

const DAY = 24 * 60 * 60 * 1000;
const DAYS = 30;
// Records carry a picture of up to 96 KB, so they come a few at a time.
const PAGE = 50;
// As many as fit in the time and the size an answer can have.
const MOST = 5000;

const quoted = (value) => encodeURIComponent(JSON.stringify(value));
const dateOf = (at) => new Date(at).toISOString().slice(0, 10);
const time = (value) => (Number.isFinite(value) && value > 0 ? value : null);

/** Signing up without a name uses the start of the address, which is not ours to show. */
function shownName(record) {
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const start = String(record.email || '').split('@')[0].slice(0, NAME_MAX);
    return name && !name.includes('@') && name.toLowerCase() !== start.toLowerCase() ? name : null;
}

function shown(uid, record) {
    const byEmail = uid.startsWith('acct_');
    return {
        name: shownName(record),
        by: byEmail ? 'email' : 'wca',
        wca: !byEmail || !!record.wcaId,
        confirmed: isEmailVerified(record),
        created: time(record.createdAt),
        // Written only when somebody types their password.
        entered: byEmail ? time(record.lastLoginAt) : null,
    };
}

/** Every account, in the order of their ids, which says nothing. */
async function everybody() {
    const all = [];
    for (let last = null; ;) {
        // The range includes its own start, so one extra to drop.
        const rows = Object.entries(await rtdb.get('accounts', `orderBy=${quoted('$key')}&limitToFirst=${PAGE + (last ? 1 : 0)}${last ? `&startAt=${quoted(last)}` : ''}`) || {})
            .filter(([uid]) => uid !== last).sort(([a], [b]) => (a < b ? -1 : 1));
        for (const [uid, record] of rows) all.push(shown(uid, record));
        if (rows.length < PAGE) return { all, partial: false };
        if (all.length >= MOST) return { all, partial: true };
        last = rows[rows.length - 1][0];
    }
}

const accounts = route('GET', async () => {
    const { all, partial } = await everybody();
    const now = Date.now();
    const dates = Array.from({ length: DAYS }, (_, i) => dateOf(now - (DAYS - 1 - i) * DAY)), earlier = dateOf(now - (2 * DAYS - 1) * DAY);
    const tally = {};
    let before = 0;
    for (const { created } of all) {
        if (!created) continue;
        const date = dateOf(created);
        tally[date] = (tally[date] || 0) + 1;
        if (date >= earlier && date < dates[0]) before++;
    }
    return { at: now, partial, dates, created: dates.map(date => tally[date] || 0), before, accounts: all.sort((a, b) => (b.created || 0) - (a.created || 0)) };
});

module.exports = { accounts };
