/* ============================================================
   CubingHQ — "Today" on the home page
   ------------------------------------------------------------
   For somebody with times on this device: the last session and its
   mean, the daily challenge (to do, or the time done) and today's
   training. Nobody else sees it. It only reads what the timer,
   daily.js and tr-evo.js keep in this browser; nothing is sent.

   A long history takes a moment to read, so that waits until the page
   is drawn. The room for the card is taken before that, by the script
   behind its markup in index.html (HomeToday.reserve), and nothing
   below it moves when the numbers arrive.
   ============================================================ */
(function (root) {
    'use strict';
    const HT = root.HomeToday;
    if (!HT) return;
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    const stored = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } };

    /** The session with the newest solve. The challenge keeps one of its own, which only counts when there is no other. */
    function lastSession(data) {
        const all = Object.entries((data && data.sessions) || {})
            .filter(([, s]) => s && Array.isArray(s.solves) && s.solves.length)
            .map(([id, s]) => ({ id, event: s.event, daily: !!s.daily, solves: s.solves, at: s.solves.reduce((m, x) => Math.max(m, (x && x.timestamp) || 0), 0) }));
        const own = all.filter(s => !s.daily);
        return (own.length ? own : all).reduce((a, b) => (a && a.at >= b.at ? a : b), null);
    }

    let last = null;    // what the card shows of the last session: { id, event, mean }

    function render() {
        const box = $('home-today');
        if (!box || !last) return;
        const info = root.TimerModule && root.TimerModule.EVENT_INFO[last.event];
        $('hd-last').textContent = last.mean === null ? '—' : root.TimerCore.fmt(last.mean);
        $('hd-last-note').textContent = T('today.mean', '{event} · mean').replace('{event}', info ? info.name : last.event);
        $('hd-last-go').setAttribute('href', `timer.html#session/${encodeURIComponent(last.id)}`);

        const todo = T('today.todo', 'Not done yet');
        const done = root.ChqDaily.done();
        $('hd-daily').textContent = done ? root.ChqDaily.fmt(done.time, done.penalty) : todo;
        $('hd-daily-note').textContent = root.ChqDaily.streakText();
        $('hd-daily-go').textContent = done ? T('today.ranking', 'See the ranking') : T('today.do', 'Do it');

        const plan = root.TR.evo.planToday(root.TR.load('plan', null), Date.now());
        $('hd-plan').textContent = plan && plan.done ? T('today.minutes', '{a} of {b} min').replace('{a}', plan.done).replace('{b}', plan.of) : todo;
        $('hd-plan-go').textContent = !plan || !plan.done ? T('today.start', 'Start') : plan.done < plan.of ? T('fight.continue', 'Continue') : T('today.open', 'Open');
        box.dataset.ready = '';
    }

    let waiting = false;
    /** Brings the card up to date, once the page has been drawn. */
    function refresh() {
        if (!$('home-view').classList.contains('active') || !HT.reserve() || waiting) return;
        waiting = true;
        requestAnimationFrame(() => setTimeout(() => {
            waiting = false;
            const s = lastSession(stored('cstimer_data_v2'));
            last = s && { id: s.id, event: s.event, mean: root.CubeStats.getMean(s.solves) };
            if (last) render(); else $('home-today').hidden = true;
        }, 0));
    }
    HT.refresh = refresh;

    // Back from the timer, from another tab, or the next morning. The first
    // time, and from another view, app.js asks (switchView).
    root.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
    document.addEventListener('app-language-changed', render);
})(window);
