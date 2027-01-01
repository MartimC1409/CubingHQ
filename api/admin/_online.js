/* ============================================================
   Who is on the site now, by country

     GET online   → { at, total, countries: [{ code, name, people }] }

   Asked every few seconds while somebody looks at it. Where the country
   is not known, `code` is null. See api/_lib/online.js for what is kept.
   ============================================================ */
'use strict';

const online = require('../_lib/online.js');
const { route } = require('./_lib/guard.js');
const { nameOf } = require('./_lib/countries.js');

const now = route('GET', async () => {
    let unknown = 0, total = 0;
    const countries = [];
    for (const [code, people] of Object.entries(await online.count())) {
        const name = nameOf(code);
        total += people;
        if (name) countries.push({ code, name, people });
        else unknown += people;
    }
    countries.sort((a, b) => b.people - a.people || a.name.localeCompare(b.name, 'pt'));
    if (unknown) countries.push({ code: null, name: 'País desconhecido', people: unknown });
    return { at: Date.now(), total, countries };
});

module.exports = { online: now };
