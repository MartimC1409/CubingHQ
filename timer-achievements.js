/* ============================================================
   CubingHQ — achievements
   ------------------------------------------------------------
   Twelve clear milestones: how many solves, the first 3x3 average of
   5 under a minute, 45, 30, 20, 15 and 10 seconds, every OLL and PLL
   known, five events tried. Nothing of it is kept: each is worked out
   from what the browser already has (the timer's sessions and the
   marks of alg-progress.js), so somebody with years of solves has
   theirs at once, and a solve deleted takes back what it gave.

   The list opens from the timer's personal bests, signed in or not.
   Up to three can go on the public profile (profile.js), which is
   the only time one leaves the device. The server knows them by id:
   the same ids are in api/auth/_profile.js.

   Exposed as window.Achievements, and as a CommonJS module for the
   tests.
   ============================================================ */
(function (root) {
    'use strict';

    const TIMER_KEY = 'cstimer_data_v2';
    const ALGS_KEY = 'cubinghq_alg_progress_v1';
    const MAX_SHOWN = 3;

    // In each group from the easiest to the hardest.
    const ALL = [
        { id: 'solves100', group: 'solves', need: 100 },
        { id: 'solves1000', group: 'solves', need: 1000 },
        { id: 'solves5000', group: 'solves', need: 5000 },
        { id: 'sub60', group: 'ao5', need: 60 },
        { id: 'sub45', group: 'ao5', need: 45 },
        { id: 'sub30', group: 'ao5', need: 30 },
        { id: 'sub20', group: 'ao5', need: 20 },
        { id: 'sub15', group: 'ao5', need: 15 },
        { id: 'sub10', group: 'ao5', need: 10 },
        { id: 'oll', group: 'oll', need: 57 },
        { id: 'pll', group: 'pll', need: 21 },
        { id: 'events5', group: 'events', need: 5 },
    ];

    // ---- pure -----------------------------------------------------------
    // As the timer writes it: 19.996 is a 20.00, and not under 20.
    const centis = ms => Math.round(ms / 10);

    /**
     * @param totals { solves, events, ao5 (ms or null), oll, pll }
     * @returns every achievement with `have`, `done` and `left`: how much is
     *   missing, in centiseconds for an average; null without one yet
     */
    function check(totals) {
        return ALL.map((a) => {
            const have = totals[a.group];
            if (a.group !== 'ao5') return { ...a, have, done: have >= a.need, left: Math.max(0, a.need - have) };
            if (have === null) return { ...a, have, done: false, left: null };
            const over = centis(have) - (a.need * 100 - 1);
            return { ...a, have, done: over <= 0, left: Math.max(0, over) };
        });
    }

    /** What is in `now` and was not in `before`, only the hardest of each group. */
    function gained(before, now) {
        const fresh = ALL.filter(a => now.includes(a.id) && !before.includes(a.id));
        return fresh.filter((a, i) => !fresh[i + 1] || fresh[i + 1].group !== a.group).map(a => a.id);
    }

    function knownCases(stored, set) {
        const cases = (stored && stored.cases) || {};
        return Object.keys(cases).filter(k => k.startsWith(`3x3|${set}|`) && cases[k] && cases[k].s === 'known').length;
    }

    // ---- from what this browser has ---------------------------------------
    function stored(key) {
        try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
    }

    /**
     * @param event leave out for everything. With the event of a solve, only
     *   what one of those can change: the 3x3 average is not worked out again
     *   for a solve of another event.
     */
    function totals(event) {
        const TM = root.TimerModule;
        const live = !!(TM && TM.state.loaded);
        const data = live ? TM.state : stored(TIMER_KEY);
        const used = Object.values((data && data.sessions) || {}).filter(s => s && Array.isArray(s.solves) && s.solves.length);
        let ao5 = null;
        if (!event || event === '333') {
            const records = live ? TM.getRecords('333') : root.TimerPBs && root.TimerPBs.compute(used, '333', false);
            ao5 = records ? records.ao5 : null;
        }
        const algs = event ? null : stored(ALGS_KEY);
        return {
            solves: used.reduce((n, s) => n + s.solves.length, 0),
            events: new Set(used.map(s => s.event)).size,
            ao5,
            oll: knownCases(algs, 'OLL'),
            pll: knownCases(algs, 'PLL'),
        };
    }

    const list = () => check(totals());
    /** The ids of those there are; see totals() for `event`. */
    const earned = event => check(totals(event)).filter(a => a.done).map(a => a.id);

    // ---- words ------------------------------------------------------------
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const number = n => n.toLocaleString(root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : 'en');
    const ICON = '<svg class="ach-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M8.5 13 7 22l5-3 5 3-1.5-9"/></svg>';

    function name(id) {
        const a = ALL.find(x => x.id === id);
        if (!a) return '';
        if (a.group === 'solves') return fill(T('pf.solves', '{n} solves'), { n: number(a.need) });
        if (a.group === 'ao5') return fill(T('ach.ao5', 'Sub-{n} average of 5'), { n: a.need });
        if (a.group === 'oll') return T('ach.oll', 'Full OLL');
        if (a.group === 'pll') return T('ach.pll', 'Full PLL');
        return T('ach.events', 'Five events');
    }

    function how(a) {
        if (a.group === 'solves') return T('ach.solvesHow', 'On the timer, every event together');
        if (a.group === 'ao5') return T('ach.ao5How', '3x3x3, on the timer');
        if (a.group === 'events') return T('ach.eventsHow', 'Solves in five different events on the timer');
        return fill(T('ach.algsHow', 'All {n} cases marked as “Known” in Algorithms'), { n: a.need });
    }

    /** Where it stands and how much is missing. */
    function progress(a) {
        if (a.left === null) return T('ach.noAo5', 'No 3x3x3 average of 5 yet');
        const time = cs => (cs / 100).toFixed(2);
        if (a.group === 'ao5') return fill(T('ach.ao5Left', 'Your best: {t} · {s} s to go'), { t: root.TimerCore ? root.TimerCore.fmt(a.have) : time(centis(a.have)), s: time(a.left) });
        return fill(T('ach.left', '{have} of {need} · {left} to go'), { have: number(a.have), need: number(a.need), left: number(a.left) });
    }

    /** For the notice under the clock: what a solve of this event gave, or ''. */
    const notice = (before, event) => gained(before, earned(event)).map(name).join(' · ');

    // ---- the list ------------------------------------------------------------
    let dialog = null;

    const button = () => `<button type="button" class="ach-open" data-ach="open">${ICON}<span>${esc(T('ach.title', 'Achievements'))}</span></button>`;

    // The timer listens to the whole page: Space would start it, Escape would
    // close the phone's sheet under this.
    const ours = e => e.stopImmediatePropagation();

    function close() { if (dialog) dialog.close(); }

    function open() {
        const TM = root.TimerModule;
        // Never over a running clock.
        if (dialog || (TM && TM.isBusy())) return;
        const all = list();
        const row = a => `<li class="${a.done ? 'is-done' : ''}">${ICON}<div><strong>${esc(name(a.id))}</strong><span>${esc(how(a))}</span>${a.done ? '' : `<span class="ach-left">${esc(progress(a))}</span>`}</div>${a.done ? `<b class="ach-done">${esc(T('ach.done', 'Done'))}</b>` : ''}</li>`;
        dialog = document.createElement('dialog');
        dialog.className = 'ach-dialog';
        dialog.setAttribute('aria-labelledby', 'ach-title');
        dialog.innerHTML = `<button type="button" class="ach-close" aria-label="${esc(T('aria.close', 'Close'))}">×</button>
            <h2 id="ach-title">${esc(T('ach.title', 'Achievements'))}</h2>
            <p class="ach-count">${esc(fill(T('ach.count', '{n} of {total}'), { n: all.filter(a => a.done).length, total: all.length }))}</p>
            <p class="ach-note">${esc(T('ach.note', 'Worked out on this device, from your times and the cases you marked.'))}</p>
            <ul class="ach-list" tabindex="0" aria-labelledby="ach-title">${all.map(row).join('')}</ul>`;
        dialog.querySelector('.ach-close').addEventListener('click', close);
        // A click outside it lands on the dialog too, as one on its margins does.
        dialog.addEventListener('click', (e) => {
            const box = dialog.getBoundingClientRect();
            const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
            if (e.target === dialog && !inside) close();
        });
        for (const type of ['keydown', 'keyup']) root.addEventListener(type, ours, true);
        dialog.addEventListener('close', () => {
            for (const type of ['keydown', 'keyup']) root.removeEventListener(type, ours, true);
            dialog.remove();
            dialog = null;
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    }

    const api = { ALL, MAX_SHOWN, ICON, check, gained, knownCases, list, earned, name, notice, button, open };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    root.Achievements = api;
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-ach="open"]')) open(); });
    // A physical timer, or a smart cube, can start with the list open.
    document.addEventListener('cs-phase', (e) => { if (e.detail.phase === 'running') close(); });
})(typeof self !== 'undefined' ? self : this);
