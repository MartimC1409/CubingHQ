/* ============================================================
   Who is on the site now
   ------------------------------------------------------------
     coach/_online/<random id>   { at, country, page }

   One row for each page that is open and in sight (presence.js): when it
   last said so, the country the request came from and which page it is now
   (visits.js has the list). No address and no account. A row goes when the page does; one whose page went
   without a word stops counting after ALIVE_MS and is deleted later.
   ============================================================ */
'use strict';

const rtdb = require('./rtdb.js');

const ROOT = 'coach/_online';
// A page says it is there every minute: this forgives one that got lost.
const ALIVE_MS = 150 * 1000;
const KEEP_MS = 10 * 60 * 1000;
const ID = /^[0-9a-f]{32}$/;

const arrive = (id, country, page) => rtdb.set(`${ROOT}/${id}`, { at: Date.now(), ...(/^[A-Z]{2}$/.test(country || '') && { country }), ...(page && { page }) });
const leave = (id) => rtdb.del(`${ROOT}/${id}`);

async function prune(rows) {
    const old = Object.entries(rows).filter(([, row]) => !(row.at > Date.now() - KEEP_MS)).map(([id]) => id);
    if (old.length) await rtdb.patch(ROOT, Object.fromEntries(old.map(id => [id, null])));
}

/** How many there are in each country and on each page: { countries: { PT: 3, '': 1 }, pages: { timer: 4 } }, where '' is for those that could not be told. */
async function count() {
    const rows = (await rtdb.get(ROOT)) || {}, since = Date.now() - ALIVE_MS, countries = {}, pages = {};
    for (const { at, country = '', page = '' } of Object.values(rows)) {
        if (!(at > since)) continue;
        countries[country] = (countries[country] || 0) + 1;
        pages[page] = (pages[page] || 0) + 1;
    }
    await prune(rows).catch((err) => console.error('[online] could not prune:', err.message));
    return { countries, pages };
}

module.exports = { arrive, leave, count, ID, ALIVE_MS };
