/* ============================================================
   CubingHQ — weekly leagues: the rules
   ------------------------------------------------------------
   A week runs Monday to Sunday (UTC). Its five 3x3 scrambles are made
   from the week itself, the same for everyone, as the daily challenge
   does from the date (daily.js). Five solves, one go, an average of
   five. Five divisions; the first average puts a newcomer in theirs.
   When a week is over the best fifth of a division goes up and the
   last fifth goes down; who did not play stays where they were.

   Nothing here touches the page or the network: the browser
   (tr-league.js) and the server (api/auth/_league.js) share it.
   Checked by scripts/test_league.js.
   ============================================================ */
(function (root) {
    'use strict';
    const daily = typeof module !== 'undefined' && module.exports ? require('./daily.js') : root.ChqDaily;
    const DAY = 86400000;
    const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];
    // A first average under each of these (ms) starts in the next division up.
    const START = [40000, 25000, 15000, 10000];

    /** The ISO week of a moment: "2026-W52". */
    function weekOf(now) {
        const d = new Date(now === undefined ? Date.now() : now);
        const th = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        th.setUTCDate(th.getUTCDate() + 4 - (th.getUTCDay() || 7));        // its Thursday decides the year
        const n = Math.ceil(((th - Date.UTC(th.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
        return `${th.getUTCFullYear()}-W${String(n).padStart(2, '0')}`;
    }
    const isWeek = w => /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(w);
    /** Monday 00:00 UTC of a week (ms). */
    function startOf(week) {
        const [y, n] = week.split('-W').map(Number);
        const j4 = Date.UTC(y, 0, 4), mon = j4 - ((new Date(j4).getUTCDay() || 7) - 1) * DAY;
        return mon + (n - 1) * 7 * DAY;
    }
    const endOf = week => startOf(week) + 7 * DAY;
    const weekBefore = week => weekOf(startOf(week) - DAY);
    const scrambles = week => [1, 2, 3, 4, 5].map(i => daily.scrambleFor(`league-${week}-${i}`));

    /** Five { time, penalty } → average of five in ms, or null for a DNF. */
    function ao5(solves) {
        const v = solves.map(s => daily.effective(s.time, s.penalty)).sort((a, b) => a - b);
        if (v.length !== 5 || !isFinite(v[3])) return null;
        return Math.round((v[1] + v[2] + v[3]) / 3);
    }
    function firstTier(avg) { if (avg === null) return 0; let k = 0; while (k < START.length && avg < START[k]) k++; return k; }

    /** A division's entries { uid: { avg, best, at, … } } best first with ranks (DNFs last, no rank). */
    function ranked(entries) {
        const v = x => (typeof x === 'number' ? x : Infinity);
        const list = Object.entries(entries || {}).map(([uid, e]) => Object.assign({ uid }, e));
        list.sort((a, b) => (v(a.avg) - v(b.avg) || 0) || (v(a.best) - v(b.best) || 0) || ((a.at || 0) - (b.at || 0)));
        list.forEach((e, i) => { e.rank = typeof e.avg === 'number' ? (i && list[i - 1].avg === e.avg && list[i - 1].best === e.best ? list[i - 1].rank : i + 1) : null; });
        return list;
    }
    /** How many go up and down from a division where n people played. */
    function zones(n, tier) {
        return { up: tier < TIERS.length - 1 && n >= 3 ? Math.ceil(n / 5) : 0, down: tier > 0 && n >= 5 ? Math.floor(n / 5) : 0 };
    }
    /** Where someone ends after a week: +1, 0 or -1. `list` from ranked(). */
    function move(list, uid, tier) {
        const i = list.findIndex(e => e.uid === uid);
        if (i < 0) return 0;
        const z = zones(list.length, tier);
        if (list[i].rank && list[i].rank <= z.up) return 1;
        return i >= list.length - z.down ? -1 : 0;
    }

    // ---- clubs ---------------------------------------------------------------------------
    const CLUB_COUNT = 3;
    /** A club's score: the mean of its best three averages of the week → { avg, n }, avg null with fewer. */
    function clubScore(avgs) {
        const v = Object.values(avgs || {}).filter(x => typeof x === 'number').sort((a, b) => a - b);
        return { n: v.length, avg: v.length >= CLUB_COUNT ? Math.round(v.slice(0, CLUB_COUNT).reduce((a, b) => a + b, 0) / CLUB_COUNT) : null };
    }

    const api = { TIERS, weekOf, isWeek, startOf, endOf, weekBefore, scrambles, ao5, firstTier, ranked, zones, move, clubScore, CLUB_COUNT };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ChqLeague = api;
})(typeof self !== 'undefined' ? self : this);
