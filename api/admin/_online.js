/* ============================================================
   Who is on the site now, by country and by page

     GET online   → { at, total, countries: [{ code, name, people }],
                    pages: [{ name, people }] }

   Asked every few seconds while somebody looks at it. Where the country
   is not known, `code` is null, and where the page is not, `name` is. See api/_lib/online.js for what is kept.
   ============================================================ */
'use strict';

const online = require('../_lib/online.js');
const { nameOf: pageName } = require('../_lib/visits.js');
const { route } = require('./_lib/guard.js');
const { nameOf } = require('./_lib/countries.js');

const now = route('GET', async () => {
    const now = await online.count();
    let unknown = 0, total = 0;
    const countries = [];
    for (const [code, people] of Object.entries(now.countries)) {
        const name = nameOf(code);
        total += people;
        if (name) countries.push({ code, name, people });
        else unknown += people;
    }
    countries.sort((a, b) => b.people - a.people || a.name.localeCompare(b.name, 'pt'));
    if (unknown) countries.push({ code: null, name: 'País desconhecido', people: unknown });
    const pages = Object.entries(now.pages).map(([page, people]) => ({ name: pageName(page), people }))
        .sort((a, b) => !a.name - !b.name || b.people - a.people || a.name.localeCompare(b.name, 'pt'));
    return { at: Date.now(), total, countries, pages };
});

module.exports = { online: now };
