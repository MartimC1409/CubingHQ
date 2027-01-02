/* ============================================================
   CubingHQ — the daily challenge
   ------------------------------------------------------------
   One 3x3 scramble a day, the same for everyone (the day is UTC),
   made from the date itself: the browser and the server work out the
   same one without storing it, and nobody can know tomorrow's before
   it is tomorrow anywhere. Twenty random moves, not a random state:
   a fair race between people doing the same scramble, which is all a
   daily challenge needs.

   On the timer, "Daily challenge" loads it into a session of its own;
   the first solve of it counts (one attempt a day, as in competition)
   and goes to the day's ranking (/api/auth/daily), once the panel has
   asked whether it was fine, a +2 or a DNF: what was sent cannot be
   changed. Signed out, it can still be done, just not ranked.

   The panel also shows the days in a row and a calendar of the days
   done, 60 back: signed in, the server says which (and the time of one,
   when it is tapped); what was done here is kept on this device.

   The pure part is exposed as window.ChqDaily (and module.exports).
   ============================================================ */
(function (root) {
    'use strict';

    // ---- the day's scramble -------------------------------------------
    function seedOf(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }
    function rng(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const AXIS = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
    /** "2026-12-09" → the day's scramble. */
    function scrambleFor(date) {
        const r = rng(seedOf(`cubinghq-daily-${date}`));
        const out = [];
        let last = '', last2 = '';
        while (out.length < 20) {
            const f = 'URFDLB'[Math.floor(r() * 6)];
            if (f === last) continue;
            // R L R: three on one axis is two of them, really.
            if (last && last2 && AXIS[f] === AXIS[last] && AXIS[f] === AXIS[last2]) continue;
            last2 = last; last = f;
            out.push(f + ['', "'", '2'][Math.floor(r() * 3)]);
        }
        return out.join(' ');
    }
    const today = (now) => new Date(now || Date.now()).toISOString().slice(0, 10);
    /** What a result counts for: ms, Infinity for a DNF. */
    const effective = (time, penalty) => (penalty === 'DNF' ? Infinity : Number(time) + (penalty === '+2' ? 2000 : 0));

    // ---- the days done ------------------------------------------------
    const DATE = /^\d{4}-\d{2}-\d{2}$/;
    const DAYS_MAX = 60;
    const daysBefore = (date, n) => today(Date.parse(date) - n * 86400000);
    /** The oldest day remembered: today and the 60 before it. */
    const since = (now) => daysBefore(today(now), DAYS_MAX);
    /** Days in a row up to `date`, or up to the day before while that one is still to be done. */
    function streak(days, date) {
        const done = new Set(days);
        let n = 0, day = done.has(date) ? date : daysBefore(date, 1);
        while (done.has(day)) { n++; day = daysBefore(day, 1); }
        return n;
    }

    const api = { scrambleFor, today, effective, since, streak };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    root.ChqDaily = api;

    // ======================================================================
    // The panel on the timer
    // ======================================================================
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    const DONE_KEY = 'chq_daily_done';
    const ui = { open: false, armed: false, date: today(), board: null, mine: null, done: null, loading: false, msg: '' };

    function token() { try { return localStorage.getItem('chq_auth_token') || localStorage.getItem('wca_access_token'); } catch (e) { return null; } }
    // Today's attempt: { date, time, penalty }, with `ask` until the panel's question is answered.
    function doneLocally() {
        let d = null;
        try { d = JSON.parse(localStorage.getItem(DONE_KEY)); } catch (e) { /* private mode */ }
        return [d, ui.done].find(x => x && x.date === ui.date) || null;
    }
    function keep(done) {
        // The last day goes with the others before this one takes its place.
        store(DAYS_KEY, localDays());
        ui.done = done;
        try { localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch (e) { /* private mode */ }
    }
    function fmt(ms, pen) {
        if (pen === 'DNF') return 'DNF';
        const v = effective(ms, pen);
        const cs = Math.floor(v / 10), s = Math.floor(cs / 100), c = String(cs % 100).padStart(2, '0');
        return (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`) + (pen === '+2' ? '+' : '');
    }

    // ---- the days done: here, and on the account ----
    const DAYS_KEY = 'chq_daily_days';          // { date: { time, penalty } }: done on this device
    const ACCOUNT_KEY = 'chq_daily_account';    // { by, days: [date] }: what the server said, for that sign-in
    const cal = { month: null, day: null, times: {} };
    function stored(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }
    function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode, or full */ } }
    const signIn = () => seedOf(token() || '').toString(36);
    function localDays() {
        const out = {}, from = since(), last = stored(DONE_KEY), now = ui.done || {};
        for (const [date, d] of Object.entries(stored(DAYS_KEY)).concat([[now.date, now], [last.date, last]])) {
            if (d && DATE.test(date) && date >= from) out[date] = { time: d.time, penalty: d.penalty || '' };
        }
        return out;
    }
    /** Every day done, by date; null where the time is not on this device. */
    function allDays() {
        const out = {}, account = stored(ACCOUNT_KEY), from = since();
        if (token() && account.by === signIn() && Array.isArray(account.days)) account.days.forEach((d) => { if (d >= from) out[d] = null; });
        return Object.assign(out, localDays());
    }
    function streakText() {
        const n = streak(Object.keys(allDays()), today());
        if (!n) return '';
        return n === 1 ? T('daily.streak1', '1 day in a row') : T('daily.streak', '{n} days in a row').replace('{n}', n < DAYS_MAX ? n : `${DAYS_MAX}+`);
    }

    // For the card on the home page (home-today.js): today's attempt on this
    // device, and its time written as it is here.
    api.done = () => { ui.date = today(); return doneLocally(); };
    api.fmt = fmt;
    api.streakText = streakText;

    async function loadBoard() {
        ui.loading = true; render();
        try {
            const tok = token();
            const res = await fetch(`/api/auth/daily?date=${ui.date}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
            const j = await res.json();
            if (!res.ok) throw new Error('x');
            ui.board = j;
            ui.mine = j.mine || null;
            if (tok && Array.isArray(j.days)) store(ACCOUNT_KEY, { by: signIn(), days: j.days });
        } catch (e) { ui.board = { error: true }; }
        ui.loading = false; render();
    }

    /** The time of a day done on another device. */
    async function loadDay(date) {
        const by = signIn();
        cal.times[date] = { loading: true };
        try {
            const res = await fetch(`/api/auth/daily?date=${date}`, { headers: { Authorization: `Bearer ${token()}` } });
            const { mine } = await res.json();
            cal.times[date] = res.ok && mine && by === signIn() ? { time: mine.time, penalty: mine.penalty } : null;
        } catch (e) { cal.times[date] = null; }
        render();
    }

    async function submit(solve) {
        keep({ date: ui.date, time: solve.time, penalty: solve.penalty || '' });
        if (!token()) { ui.msg = T('daily.signinToRank', 'Done! Sign in to be in the day\'s ranking next time.'); render(); return; }
        try {
            const res = await fetch('/api/auth/daily', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ date: ui.date, time: solve.time, penalty: solve.penalty || '' }),
            });
            const j = await res.json().catch(() => null);
            if (!res.ok) {
                ui.msg = j && j.error && j.error.code === 'email_unverified' ? T('verify.needed', 'Confirm your email address first: follow the link we sent you (you can ask for a new one from your account).')
                    : j && j.error && j.error.code === 'already' ? T('daily.already', 'You already did today\'s challenge. Your first attempt is the one that counts.')
                        : T('daily.failed', 'Your time could not be sent just now.');
            } else ui.msg = T('daily.sent', 'In the ranking!');
            if (res.ok && j && j.coins) ui.msg += ` ${T('col.won', '+{n} coins for your collection.').replace('{n}', j.coins)}`;
        } catch (e) { ui.msg = T('daily.failed', 'Your time could not be sent just now.'); }
        loadBoard();
    }

    /** The question is answered: with a penalty, or '' for the time as it stands. */
    function answer(penalty) {
        const done = doneLocally();
        if (!done || !done.ask) return;
        const solve = { time: done.time, penalty: penalty || done.penalty };
        ui.msg = '';
        submit(solve);
        root.TimerModule.setDailyPenalty({ scramble: scrambleFor(ui.date), ...solve });
    }

    // Load the day's scramble into the challenge's own session.
    async function arm() {
        const TM = root.TimerModule;
        if (!TM || !TM.startDaily) return;
        await TM.startDaily(scrambleFor(ui.date), T('daily.session', 'Daily challenge'));
        ui.armed = true;
        ui.msg = T('daily.armed', 'Ready: today\'s scramble is loaded. Your next solve is your attempt.');
        render();
    }

    // ---- the calendar ----
    const locale = () => (root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : 'en-GB');
    const say = (date, options) => new Date(`${date}T00:00:00Z`).toLocaleDateString(locale(), Object.assign({ timeZone: 'UTC' }, options));
    const monthFrom = (month, n) => { const d = new Date(`${month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return today(d).slice(0, 7); };
    const shownMonth = () => cal.month || today().slice(0, 7);

    function calendar() {
        const days = allDays(), now = today(), month = shownMonth();
        const dates = Object.keys(days).sort();
        if (!dates.length) return '';
        const first = `${month}-01`, count = new Date(Date.parse(monthFrom(month, 1)) - 1).getUTCDate();
        // The week starts on Monday, but on Sunday in Brazil.
        const start = locale() === 'pt-BR' ? 0 : 1;
        const offset = (new Date(first).getUTCDay() - start + 7) % 7;
        const nav = (n, key, text, off) => `<button type="button" class="cs-daily-nav" data-daily-month="${n}" aria-label="${esc(T(key, text))}"${off ? ' disabled' : ''}>${n < 0 ? '‹' : '›'}</button>`;
        let h = `<div class="cs-daily-cal"><div class="cs-daily-cal-head">${nav(-1, 'daily.calPrev', 'Previous month', month <= dates[0].slice(0, 7))}
            <h4 class="cs-daily-month" aria-live="polite">${esc(say(first, { month: 'long', year: 'numeric' }))}</h4>${nav(1, 'daily.calNext', 'Next month', month >= now.slice(0, 7))}</div>
            <div class="cs-daily-week" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map(i => `<span>${esc(say(`2023-01-0${1 + start + i}`, { weekday: 'narrow' }))}</span>`).join('')}</div><ol class="cs-daily-days">`;
        for (let i = 1; i <= count; i++) {
            const date = `${month}-${String(i).padStart(2, '0')}`;
            h += `<li${i === 1 ? ` style="grid-column-start: ${offset + 1}"` : ''}${date === now ? ' class="is-today" aria-current="date"' : ''}>${date in days
                ? `<button type="button" data-daily-day="${date}" aria-pressed="${cal.day === date}" aria-label="${esc(T('daily.calDone', '{date}: done').replace('{date}', say(date, { day: 'numeric', month: 'long' })))}">${i}</button>`
                : `<span>${i}</span>`}</li>`;
        }
        let said = T('daily.calHint', 'Choose a day to see your time.');
        if (cal.day in days) {
            const d = days[cal.day] || cal.times[cal.day];
            said = !d ? T('daily.calFailed', 'The time of that day could not be loaded just now.')
                : d.loading ? T('daily.calLoading', 'Loading…') : `${say(cal.day, { day: 'numeric', month: 'long' })}: ${fmt(d.time, d.penalty)}`;
        }
        return `${h}</ol><p class="cs-cross-note" role="status">${esc(said)}</p></div>`;
    }
    function pickDay(date) {
        cal.day = date;
        if (!allDays()[date] && !cal.times[date]) loadDay(date);
        render();
    }

    function render() {
        const box = $('cs-daily');
        const btn = $('cs-btn-daily');
        if (btn) btn.setAttribute('aria-pressed', ui.open ? 'true' : 'false');
        if (!box) return;
        box.hidden = !ui.open;
        if (!ui.open) { box.innerHTML = ''; return; }
        const done = doneLocally() || (ui.mine ? { time: ui.mine.time, penalty: ui.mine.penalty } : null);
        let h = `<div class="cs-cross-head"><h3 class="cs-cross-title" id="cs-daily-title">${esc(T('daily.title', 'Daily challenge'))} · ${esc(ui.date)}</h3></div>
            <p class="cs-daily-scr">${esc(scrambleFor(ui.date))}</p>
            <p class="cs-cross-note">${esc(T('daily.rules', 'The same 3x3 scramble for everyone today. One attempt: your first solve counts.'))}</p>`;
        if (done) h += `<p class="cs-daily-mine">${esc(T('daily.yours', 'Your time today'))}: <b>${esc(fmt(done.time, done.penalty))}</b>${ui.mine && ui.mine.rank ? ` · ${esc(T('daily.rank', '#{n} of {m}').replace('{n}', ui.mine.rank).replace('{m}', ui.board && ui.board.count || ui.mine.rank))}` : ''}</p>`;
        else if (!ui.armed) h += `<button type="button" class="cs-btn-primary cs-daily-go" data-daily="arm">${esc(T('daily.go', 'Do today\'s challenge'))}</button>`;
        if (done && done.ask) h += `<p class="cs-daily-msg" role="status">${esc(T('daily.ask', 'Was the solve fine? Choose, and your time counts.'))}</p>
            <div class="cs-daily-ask">${['', '+2', 'DNF'].filter(p => !p || p !== done.penalty).map(p => `<button type="button" class="${p ? 'cs-btn-secondary' : 'cs-btn-primary'}" data-daily-pen="${p}">${p || esc(T('daily.fine', 'Fine'))}</button>`).join('')}</div>`;
        const row = streakText();
        if (row) h += `<p class="cs-daily-streak">${esc(row)}</p>`;
        if (!token()) h += `<p class="cs-cross-note">${esc(T('daily.signin', 'Sign in to be in the ranking.'))}</p>`;
        if (ui.msg) h += `<p class="cs-daily-msg" role="status">${esc(ui.msg)}</p>`;
        if (ui.loading) h += `<p class="cs-cross-note">${esc(T('daily.loading', 'Loading the ranking…'))}</p>`;
        else if (ui.board && !ui.board.error) {
            const rows = ui.board.entries || [];
            h += rows.length
                ? `<ol class="cs-daily-board">${rows.slice(0, 10).map(e => `<li${e.me ? ' class="is-me"' : ''}><span class="cs-daily-n">${e.rank}</span><span class="cs-daily-name">${esc(e.name)}</span><b>${esc(fmt(e.time, e.penalty))}</b></li>`).join('')}</ol>
                   <p class="cs-cross-note">${esc(T('daily.count', '{n} people today').replace('{n}', ui.board.count))}</p>`
                : `<p class="cs-cross-note">${esc(T('daily.first', 'Nobody yet today: be the first.'))}</p>`;
        }
        h += calendar();
        // Drawn again, the calendar keeps the keyboard where it was.
        const at = box.contains(document.activeElement) ? document.activeElement.dataset : {};
        box.innerHTML = h;
        const back = at.dailyDay ? box.querySelector(`[data-daily-day="${at.dailyDay}"]`)
            : at.dailyMonth ? box.querySelector(`[data-daily-month="${at.dailyMonth}"]:not([disabled])`) || box.querySelector('[data-daily-month]:not([disabled])') : null;
        if (back) back.focus({ preventScroll: true });
        // On a short screen the panel scrolls: the question has to be in sight.
        const ask = box.querySelector('.cs-daily-ask');
        if (ask) box.scrollTop += Math.max(0, ask.getBoundingClientRect().bottom + 8 - box.getBoundingClientRect().bottom);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const btn = $('cs-btn-daily');
        const box = $('cs-daily');
        if (!btn || !box) return;
        btn.addEventListener('click', () => { ui.open = !ui.open; if (ui.open) { ui.date = today(); Object.assign(cal, { month: null, day: null, times: {} }); loadBoard(); } render(); });
        ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
        box.addEventListener('click', (e) => {
            if (e.target.closest('[data-daily="arm"]')) arm();
            const pen = e.target.closest('[data-daily-pen]');
            if (pen) answer(pen.dataset.dailyPen);
        });
        box.addEventListener('click', (e) => {
            const day = e.target.closest('[data-daily-day]'), month = e.target.closest('[data-daily-month]');
            if (day) pickDay(day.dataset.dailyDay);
            if (month) { cal.month = monthFrom(shownMonth(), Number(month.dataset.dailyMonth)); cal.day = null; render(); }
        });
        // timer.html#daily opens it.
        if (/^#daily$/.test(location.hash)) { ui.open = true; loadBoard(); render(); }
    });
    // The attempt: the first solve recorded after arming, in the challenge's session.
    document.addEventListener('cs-solve-recorded', (e) => {
        // On to another solve without answering: the attempt goes as it is marked.
        if (!ui.armed) { answer(''); return; }
        const d = e.detail || {};
        if (!d.solve || d.solve.scramble !== scrambleFor(ui.date)) return;
        ui.armed = false;
        if (d.solve.penalty === 'DNF') { submit(d.solve); return; }
        keep({ date: ui.date, time: d.solve.time, penalty: d.solve.penalty || '', ask: true });
        ui.open = true;
        ui.msg = '';
        render();
    });
    // A +2 or a DNF marked on the timer itself, before the answer.
    document.addEventListener('cs-solve-penalty', (e) => {
        const { solve } = e.detail, done = doneLocally();
        if (!done || !done.ask || solve.time !== done.time || solve.scramble !== scrambleFor(ui.date)) return;
        keep({ ...done, penalty: solve.penalty });
        render();
    });
    // Another scramble on screen: the next solve is not the attempt any more,
    // and the button that brings the day's scramble back is needed again.
    document.addEventListener('cs-scramble-changed', (e) => {
        if (!ui.armed || !e.detail || e.detail.scramble === scrambleFor(ui.date)) return;
        ui.armed = false;
        ui.msg = '';
        render();
    });
    document.addEventListener('app-language-changed', render);
})(typeof self !== 'undefined' ? self : this);
