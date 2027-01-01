/* ============================================================
   Who is on the site now
   ------------------------------------------------------------
     coach/_online/<random id>   { at, country }

   One row for each page that is open and in sight (presence.js): when it
   last said so and the country the request came from. No address, no
   account, no page. A row goes when the page does; one whose page went
   without a word stops counting after ALIVE_MS and is deleted later.
   ============================================================ */
'use strict';

const rtdb = require('./rtdb.js');

const ROOT = 'coach/_online';
// A page says it is there every minute: this forgives one that got lost.
const ALIVE_MS = 150 * 1000;
const KEEP_MS = 10 * 60 * 1000;
const ID = /^[0-9a-f]{32}$/;

const arrive = (id, country) => rtdb.set(`${ROOT}/${id}`, { at: Date.now(), ...(/^[A-Z]{2}$/.test(country || '') && { country }) });
const leave = (id) => rtdb.del(`${ROOT}/${id}`);

async function prune(rows) {
    const old = Object.entries(rows).filter(([, row]) => !(row.at > Date.now() - KEEP_MS)).map(([id]) => id);
    if (old.length) await rtdb.patch(ROOT, Object.fromEntries(old.map(id => [id, null])));
}

/** How many there are in each country: { PT: 3, '': 1 }, where '' is for those that could not be told. */
async function count() {
    const rows = (await rtdb.get(ROOT)) || {}, since = Date.now() - ALIVE_MS, tally = {};
    for (const { at, country = '' } of Object.values(rows)) if (at > since) tally[country] = (tally[country] || 0) + 1;
    await prune(rows).catch((err) => console.error('[online] could not prune:', err.message));
    return tally;
}

module.exports = { arrive, leave, count, ID, ALIVE_MS };
