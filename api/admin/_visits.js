/* ============================================================
   Which pages are opened the most

     GET visits   → { since, periods: [{ days, pages: [{ name, visits }] }] }

   Most opened first, for today, the last 7 days and the last 30. `since`
   is the first day there are numbers for, null when there are none. See
   api/_lib/visits.js for what is kept.
   ============================================================ */
'use strict';

const visits = require('../_lib/visits.js');
const { route } = require('./_lib/guard.js');

const PERIODS = [1, 7, visits.DAYS];

const most = route('GET', async () => {
    const kept = await visits.days(), dates = Object.keys(kept).sort();
    const periods = PERIODS.map((days) => {
        const from = visits.dateOf(Date.now() - (days - 1) * visits.DAY), tally = {};
        for (const date of dates) if (date >= from) for (const [page, n] of Object.entries(kept[date])) tally[page] = (tally[page] || 0) + n;
        const pages = Object.entries(tally).filter(([page]) => visits.nameOf(page)).map(([page, n]) => ({ name: visits.nameOf(page), visits: n }));
        return { days, pages: pages.sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, 'pt')) };
    });
    return { since: dates[0] || null, periods };
});

module.exports = { visits: most };
