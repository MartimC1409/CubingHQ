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

    const api = { scrambleFor, today, effective };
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
        ui.done = done;
        try { localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch (e) { /* private mode */ }
    }
    function fmt(ms, pen) {
        if (pen === 'DNF') return 'DNF';
        const v = effective(ms, pen);
        const cs = Math.floor(v / 10), s = Math.floor(cs / 100), c = String(cs % 100).padStart(2, '0');
        return (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`) + (pen === '+2' ? '+' : '');
    }

    // For the card on the home page (home-today.js): today's attempt on this
    // device, and its time written as it is here.
    api.done = () => { ui.date = today(); return doneLocally(); };
    api.fmt = fmt;

    async function loadBoard() {
        ui.loading = true; render();
        try {
            const tok = token();
            const res = await fetch(`/api/auth/daily?date=${ui.date}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
            const j = await res.json();
            if (!res.ok) throw new Error('x');
            ui.board = j;
            ui.mine = j.mine || null;
        } catch (e) { ui.board = { error: true }; }
        ui.loading = false; render();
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
        box.innerHTML = h;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const btn = $('cs-btn-daily');
        const box = $('cs-daily');
        if (!btn || !box) return;
        btn.addEventListener('click', () => { ui.open = !ui.open; if (ui.open) { ui.date = today(); loadBoard(); } render(); });
        ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
        box.addEventListener('click', (e) => {
            if (e.target.closest('[data-daily="arm"]')) arm();
            const pen = e.target.closest('[data-daily-pen]');
            if (pen) answer(pen.dataset.dailyPen);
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
