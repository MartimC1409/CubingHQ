/* ============================================================
   CubingHQ — public profiles
   ------------------------------------------------------------
   #u/<handle>: a cuber's page. Their picture, name and a short bio;
   their records on CubingHQ (the timer's, per event, over every
   session, and the virtual cube's); and, with a WCA ID linked, their
   official WCA results, read from the WCA's own API. Off until the
   person switches it on (Account → Public profile), with a handle of
   their choosing and a choice of what to show. The records on the
   page are kept up to date after each sync with the account.

   The server side is /api/auth/profile (api/auth/_profile.js).
   Exposed as window.CubingProfile.
   ============================================================ */
(function (root) {
    'use strict';

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);

    const WCA_API = 'https://www.worldcubeassociation.org/api/v0';
    const TIMER_EVENTS = ['333', '222', '444', '555', '666', '777', '333oh', 'pyram', 'skewb', 'sq1', 'minx', 'clock'];
    const MO3 = new Set(['666', '777', 'clock']);
    const EVENT_NAMES = {
        '333': '3x3x3', '222': '2x2x2', '444': '4x4x4', '555': '5x5x5', '666': '6x6x6', '777': '7x7x7',
        '333oh': '3x3 OH', 'pyram': 'Pyraminx', 'skewb': 'Skewb', 'sq1': 'Square-1', 'minx': 'Megaminx', 'clock': 'Clock',
        '333bf': '3BLD', '333fm': 'FMC', '444bf': '4BLD', '555bf': '5BLD', '333mbf': 'MBLD', '333ft': '3x3 feet',
    };
    const WCA_ORDER = ['333', '222', '444', '555', '666', '777', '333bf', '333fm', '333oh', 'clock', 'minx', 'pyram', 'skewb', 'sq1', '444bf', '555bf', '333mbf'];
    const HANDLE_KEY = 'chq_profile_handle';
    const PUBLISHED_KEY = 'chq_profile_published';

    // ---- who is signed in --------------------------------------------
    function token() {
        try {
            const t = localStorage.getItem('chq_auth_token');
            if (t) {
                const c = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                if (c && c.exp > Date.now()) return t;
            }
            return localStorage.getItem('wca_access_token') || null;
        } catch (e) { return null; }
    }

    async function api(method, query, body) {
        const tok = token();
        const res = await fetch('/api/auth/profile' + (query || ''), {
            method,
            headers: Object.assign({}, tok ? { Authorization: `Bearer ${tok}` } : {}, body ? { 'Content-Type': 'application/json' } : {}),
            body: body ? JSON.stringify(body) : undefined,
        });
        let json = null;
        try { json = await res.json(); } catch (e) { /* none */ }
        if (!res.ok) {
            const e = new Error((json && json.error && json.error.message) || `HTTP ${res.status}`);
            e.status = res.status; e.code = json && json.error && json.error.code;
            throw e;
        }
        return json;
    }

    // ---- the records, from the times on this device ------------------
    function vcubeStats() {
        const VT = root.VCubeTimes;
        let list = null;
        if (VT && VT.store) list = VT.store.list();
        else {
            try { const d = JSON.parse(localStorage.getItem('cubinghq_vcube_times_v1') || 'null'); list = d && Array.isArray(d.solves) ? d.solves : []; } catch (e) { list = []; }
        }
        const S = root.CubeStats;
        if (!list.length || !S) return null;
        const solves = list.map(s => ({ time: s.time, penalty: s.penalty || '' }));
        const num = v => (v === null || v === undefined || !isFinite(v) ? null : v);
        return { best: num(S.getBestSingle(solves)), ao5: num(S.getBestAverage(solves, 5)), ao12: num(S.getBestAverage(solves, 12)), solves: list.length };
    }

    function computeStats() {
        const P = root.TimerPBs;
        let data = null;
        try { data = JSON.parse(localStorage.getItem('cstimer_data_v2') || 'null'); } catch (e) { data = null; }
        const sessions = data && data.sessions ? Object.values(data.sessions) : [];
        const timer = {};
        if (P) {
            for (const ev of TIMER_EVENTS) {
                const own = sessions.filter(s => s && s.event === ev);
                const n = own.reduce((a, s) => a + ((s.solves || []).length), 0);
                if (!n) continue;
                timer[ev] = Object.assign(P.compute(own, ev, MO3.has(ev)), { solves: n });
            }
        }
        return { timer, vcube: vcubeStats() };
    }

    /** Of the achievements picked for the page, those the times here no longer give. */
    function lostOf(picked) {
        const A = root.Achievements;
        if (!A || !picked.length) return [];
        const earned = A.earned();
        return picked.filter(id => !earned.includes(id));
    }

    // After a sync, the page shows the records as they are now (at most
    // every ten minutes, and only with a profile switched on).
    async function publishStats(force) {
        let handle = null, last = 0;
        try { handle = localStorage.getItem(HANDLE_KEY); last = Number(localStorage.getItem(PUBLISHED_KEY)) || 0; } catch (e) { return; }
        if (!handle || !token()) return;
        if (!force && Date.now() - last < 10 * 60 * 1000) return;
        try {
            const stats = computeStats();
            const { profile } = await api('POST', '', { statsOnly: true, stats });
            // An achievement whose solve was deleted leaves the page, and comes back with it.
            if (profile && profile.show && profile.show.achievements) {
                const lost = lostOf(profile.achievements || []);
                if (lost.join() !== (profile.lost || []).join()) await api('POST', '', { statsOnly: true, stats, lost });
            }
            localStorage.setItem(PUBLISHED_KEY, String(Date.now()));
        } catch (e) { /* next time */ }
    }

    // ---- formatting ---------------------------------------------------
    function fmt(ms) {
        if (ms === null || ms === undefined || !isFinite(ms)) return '—';
        const cs = Math.round(ms / 10);
        const s = Math.floor(cs / 100), c = String(cs % 100).padStart(2, '0');
        return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`;
    }
    function initials(name) {
        const parts = String(name || '?').trim().split(/\s+/);
        return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
    }
    const lang = () => (root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : 'en');

    // ---- the page -------------------------------------------------------
    const view = { handle: null, data: null, wca: null, error: null, loading: false };

    async function show(handle) {
        view.handle = handle;
        view.data = null; view.wca = null; view.error = null; view.loading = true;
        render();
        try {
            const r = await api('GET', '?u=' + encodeURIComponent(handle));
            if (view.handle !== handle) return;
            view.data = r.profile;
        } catch (e) {
            if (view.handle !== handle) return;
            view.error = e.status === 404 ? 'missing' : 'failed';
        }
        view.loading = false;
        render();
        if (view.data && view.data.wcaId) loadWca(view.data.wcaId, handle);
        document.title = view.data ? `${view.data.name} (@${view.data.handle}) — CubingHQ` : 'CubingHQ';
    }

    async function loadWca(id, handle) {
        try {
            const res = await fetch(`${WCA_API}/persons/${encodeURIComponent(id)}`);
            if (!res.ok) throw new Error('wca');
            const j = await res.json();
            if (view.handle !== handle) return;
            view.wca = { records: j.personal_records || {}, name: j.person && j.person.name, country: j.person && j.person.country_iso2 };
        } catch (e) { if (view.handle === handle) view.wca = { error: true }; }
        render();
    }

    function wcaText(ev, value, isAverage) {
        const RF = root.RecordFormat;
        if (RF && RF.text) { try { return RF.text(ev, value, isAverage); } catch (e) { /* below */ } }
        return ev === '333fm' && !isAverage ? String(value) : fmt(value * 10);
    }

    function render() {
        const box = $('pf-root');
        if (!box) return;
        if (view.loading) { box.innerHTML = `<p class="pf-note" role="status">${esc(T('pf.loading', 'Loading the profile…'))}</p>`; return; }
        if (view.error) {
            box.innerHTML = `<div class="pf-empty"><h1 class="pf-empty-title">${esc(view.error === 'missing' ? T('pf.missing', 'This profile does not exist, or is not public.') : T('pf.failed', 'The profile could not be loaded just now.'))}</h1>
                <a class="btn btn-secondary" href="#home">${esc(T('pf.home', 'Back to the start'))}</a></div>`;
            return;
        }
        const p = view.data;
        if (!p) return;
        const mine = (() => { try { return localStorage.getItem(HANDLE_KEY) === p.handle && !!token(); } catch (e) { return false; } })();
        const since = p.since ? new Date(p.since).toLocaleDateString(lang(), { month: 'long', year: 'numeric' }) : '';
        const avatar = p.avatar
            ? `<img class="pf-avatar" src="${esc(p.avatar)}" alt="" width="96" height="96">`
            : `<span class="pf-avatar pf-avatar-ini" aria-hidden="true">${esc(initials(p.name))}</span>`;
        // A frame from the collection (collection.js).
        const framed = p.frame ? `<span class="pf-frame pf-frame-${esc(p.frame)}">${avatar}</span>` : avatar;
        let h = `<header class="pf-head">
                ${framed}
                <div class="pf-who">
                    <h1 class="pf-name" id="pf-name">${esc(p.name)}</h1>
                    <p class="pf-handle">@${esc(p.handle)}</p>
                    ${p.bio ? `<p class="pf-bio">${esc(p.bio)}</p>` : ''}
                    <p class="pf-chips">
                        ${since ? `<span class="pf-chip">${esc(fill(T('pf.since', 'On CubingHQ since {d}'), { d: since }))}</span>` : ''}
                        ${p.wcaId ? `<a class="pf-chip pf-chip-link" href="https://www.worldcubeassociation.org/persons/${esc(p.wcaId)}" target="_blank" rel="noopener">WCA ${esc(p.wcaId)} ↗</a>` : ''}
                    </p>
                </div>
                <div class="pf-actions">
                    <button type="button" class="btn btn-primary pf-share" data-pf="share">${esc(T('pf.share', 'Share'))}</button>
                    ${mine ? `<button type="button" class="btn btn-secondary" data-pf="edit">${esc(T('pf.edit', 'Edit profile'))}</button>` : ''}
                    ${mine ? `<a class="btn btn-secondary" href="#collection">${esc(T('col.title', 'Collection'))}</a>` : ''}
                </div>
            </header>
            <p class="pf-copied" id="pf-copied" role="status" aria-live="polite"></p>`;

        h += achievementsSection(p, mine);

        const evs = TIMER_EVENTS.filter(ev => p.stats && p.stats.timer && p.stats.timer[ev]);
        const vc = p.stats && p.stats.vcube;
        if (evs.length || vc) {
            h += `<section class="pf-sec" aria-labelledby="pf-chq"><h2 class="pf-sec-title" id="pf-chq">${esc(T('pf.chq', 'Records on CubingHQ'))}</h2>
                <p class="pf-note">${esc(T('pf.chqNote', 'From their solves on the CubingHQ timer, over every session: not official results.'))}</p>
                <div class="pf-grid">`;
            for (const ev of evs) {
                const r = p.stats.timer[ev];
                const avg = MO3.has(ev) ? 'Mo3' : 'Ao5';
                h += `<article class="pf-card"><h3>${esc(EVENT_NAMES[ev] || ev)}</h3>
                    <dl><div class="pf-main"><dt>${esc(T('pb.single', 'Single'))}</dt><dd>${fmt(r.single)}</dd></div>
                    <div><dt>${avg}</dt><dd>${fmt(r.ao5)}</dd></div><div><dt>Ao12</dt><dd>${fmt(r.ao12)}</dd></div><div><dt>Ao100</dt><dd>${fmt(r.ao100)}</dd></div></dl>
                    <p class="pf-count">${esc(fill(T('pf.solves', '{n} solves'), { n: Number(r.solves).toLocaleString(lang()) }))}</p></article>`;
            }
            if (vc) {
                h += `<article class="pf-card pf-card-vc"><h3>${esc(T('pf.vcube', 'Virtual cube'))}</h3>
                    <dl><div class="pf-main"><dt>${esc(T('pb.single', 'Single'))}</dt><dd>${fmt(vc.best)}</dd></div>
                    <div><dt>Ao5</dt><dd>${fmt(vc.ao5)}</dd></div><div><dt>Ao12</dt><dd>${fmt(vc.ao12)}</dd></div></dl>
                    <p class="pf-count">${esc(fill(T('pf.solves', '{n} solves'), { n: Number(vc.solves).toLocaleString(lang()) }))}</p></article>`;
            }
            h += '</div></section>';
        }

        if (p.wcaId) {
            h += `<section class="pf-sec" aria-labelledby="pf-wca"><h2 class="pf-sec-title" id="pf-wca">${esc(T('pf.wca', 'Official WCA results'))}</h2>`;
            if (!view.wca) h += `<p class="pf-note" role="status">${esc(T('pf.wcaLoading', 'Reading the WCA results…'))}</p>`;
            else if (view.wca.error) h += `<p class="pf-note">${esc(T('pf.wcaFailed', 'The WCA could not be reached just now.'))} <a href="https://www.worldcubeassociation.org/persons/${esc(p.wcaId)}" target="_blank" rel="noopener">${esc(T('pf.wcaOpen', 'See them on the WCA'))} ↗</a></p>`;
            else {
                const rows = WCA_ORDER.filter(ev => view.wca.records[ev]);
                if (!rows.length) h += `<p class="pf-note">${esc(T('pf.wcaNone', 'No official results yet.'))}</p>`;
                else {
                    h += `<div class="pf-table-wrap"><table class="pf-table"><thead><tr><th scope="col">${esc(T('pf.event', 'Event'))}</th><th scope="col">${esc(T('pb.single', 'Single'))}</th><th scope="col">NR</th><th scope="col">${esc(T('pf.average', 'Average'))}</th><th scope="col">NR</th></tr></thead><tbody>`;
                    for (const ev of rows) {
                        const r = view.wca.records[ev];
                        const s = r.single, a = r.average;
                        h += `<tr><th scope="row">${esc(EVENT_NAMES[ev] || ev)}</th>
                            <td>${s ? esc(wcaText(ev, s.best, false)) : '—'}</td><td class="pf-rank">${s && s.country_rank ? s.country_rank : ''}</td>
                            <td>${a ? esc(wcaText(ev, a.best, true)) : '—'}</td><td class="pf-rank">${a && a.country_rank ? a.country_rank : ''}</td></tr>`;
                    }
                    h += `</tbody></table></div><p class="pf-note"><a href="https://www.worldcubeassociation.org/persons/${esc(p.wcaId)}" target="_blank" rel="noopener">${esc(T('pf.wcaOpen', 'See them on the WCA'))} ↗</a></p>`;
                }
            }
            h += '</section>';
        }
        if (!evs.length && !vc && !p.wcaId && !(p.achievements || []).length) h += `<p class="pf-note pf-quiet">${esc(T('pf.nothing', 'Nothing to show yet.'))}</p>`;
        if (!mine && root.ChqSafety) h += `<p class="pf-report"><button type="button" class="pf-report-btn" data-pf="report">${esc(T('safety.reportProfile', 'Report this profile'))}</button></p>`;
        box.innerHTML = h;
    }

    /** The ones they picked. On their own page, also the way to all of them. */
    function achievementsSection(p, mine) {
        const A = root.Achievements;
        const shown = A ? (p.achievements || []).filter(id => A.name(id)) : [];
        if (!A || (!shown.length && !mine)) return '';
        const note = shown.length ? T('ach.pubNote', 'From their times on the CubingHQ timer and the cases they marked as known: not verified.')
            : T('ach.mineNone', 'Only you see this. To show up to three achievements here, pick them in “Edit profile”.');
        return `<section class="pf-sec" aria-labelledby="pf-ach"><h2 class="pf-sec-title" id="pf-ach">${esc(T('ach.title', 'Achievements'))}</h2>
            <p class="pf-note">${esc(note)}</p>
            ${shown.length ? `<ul class="pf-ach">${shown.map(id => `<li>${A.ICON}<span>${esc(A.name(id))}</span></li>`).join('')}</ul>` : ''}
            ${mine ? `<button type="button" class="btn btn-secondary btn-sm" data-ach="open">${esc(T('ach.all', 'See all my achievements'))}</button>` : ''}</section>`;
    }

    async function share() {
        const p = view.data;
        if (!p) return;
        const url = `${location.origin}${location.pathname}#u/${p.handle}`;
        const text = fill(T('pf.shareText', '{name} on CubingHQ'), { name: p.name });
        if (navigator.share) { try { await navigator.share({ title: text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(url); } catch (e) { /* shown below anyway */ }
        const el = $('pf-copied');
        if (el) el.textContent = fill(T('pf.copied', 'Link copied: {url}'), { url });
    }

    // ---- the settings ---------------------------------------------------
    let opener = null;
    async function openSettings() {
        const modal = $('profile-modal');
        if (!modal) return;
        opener = document.activeElement;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        setMsg(T('pf.set.loading', 'Loading…'));
        const dialog = modal.querySelector('.lu-dialog');
        if (dialog) dialog.focus();
        try {
            const r = await api('GET', '');
            fillForm(r.profile);
            setMsg('');
        } catch (e) {
            fillForm(null);
            setMsg(e.status === 401 ? T('pf.set.signin', 'Sign in to have a public profile.') : T('pf.set.failed', 'Your profile settings could not be loaded. Try again shortly.'), true);
        }
    }
    function closeSettings() {
        const modal = $('profile-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (opener && document.contains(opener)) opener.focus();
    }
    function fillForm(p) {
        const on = !!(p && p.enabled);
        $('pf-enabled').checked = on;
        $('pf-handle').value = (p && p.handle) || suggestHandle();
        $('pf-bio').value = (p && p.bio) || '';
        const show = (p && p.show) || {};
        $('pf-show-timer').checked = show.timer !== false;
        $('pf-show-vcube').checked = show.vcube !== false;
        $('pf-show-wca').checked = show.wca !== false;
        $('pf-show-ach').checked = show.achievements === true;
        fillPicks((p && p.achievements) || []);
        syncForm();
        try { if (on) localStorage.setItem(HANDLE_KEY, p.handle); else localStorage.removeItem(HANDLE_KEY); } catch (e) { /* private mode */ }
    }
    /** Those there are to pick, and any picked before that the times here do not give now. */
    function fillPicks(picked) {
        const A = root.Achievements, box = $('pf-ach-picks');
        if (!A) return;
        const can = A.list().filter(a => a.done || picked.includes(a.id));
        box.innerHTML = can.map(a => `<label><input type="checkbox" value="${a.id}"${picked.includes(a.id) ? ' checked' : ''}> <span>${esc(A.name(a.id))}</span></label>`).join('')
            || `<p class="pf-hint">${esc(T('pf.set.achNone', 'None yet. The timer shows how much is missing for each.'))}</p>`;
    }
    /** Switched off, not even the ones ticked leave the device. */
    const picks = () => (!$('pf-show-ach').checked ? [] : [...$('pf-ach-picks').querySelectorAll('input:checked')].map(i => i.value));
    function suggestHandle() {
        try {
            const prof = JSON.parse(localStorage.getItem('chq_nav_profile') || 'null');
            const n = String((prof && prof.name) || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 16);
            // "Cuber" is what an account without a name is called: not an address of its own.
            return n.length >= 3 && n !== 'cuber' ? n : '';
        } catch (e) { return ''; }
    }
    function syncForm() {
        const on = $('pf-enabled').checked;
        $('pf-fields').hidden = !on;
        $('pf-ach-picks').hidden = !$('pf-show-ach').checked;
        const full = root.Achievements && picks().length >= root.Achievements.MAX_SHOWN;
        for (const i of $('pf-ach-picks').querySelectorAll('input')) i.disabled = full && !i.checked;
        const h = $('pf-handle').value.trim().toLowerCase();
        const link = $('pf-open');
        if (link) { link.hidden = !on || !/^[a-z0-9_-]{3,20}$/.test(h); link.href = `#u/${h}`; }
        const url = $('pf-url');
        if (url) url.textContent = `${location.host}/#u/${h || '…'}`;
    }
    function setMsg(text, bad) {
        const el = $('pf-msg');
        if (!el) return;
        el.textContent = text || '';
        el.classList.toggle('is-bad', !!bad);
    }
    async function save() {
        const on = $('pf-enabled').checked;
        const handle = $('pf-handle').value.trim().toLowerCase();
        if (on && !/^[a-z0-9_-]{3,20}$/.test(handle)) { setMsg(T('pf.set.badHandle', 'The address is 3 to 20 letters, digits, _ or -.'), true); $('pf-handle').focus(); return; }
        const btn = $('pf-save');
        btn.disabled = true;
        setMsg(T('pf.set.saving', 'Saving…'));
        try {
            const r = await api('POST', '', {
                enabled: on, handle, bio: $('pf-bio').value,
                show: { timer: $('pf-show-timer').checked, vcube: $('pf-show-vcube').checked, wca: $('pf-show-wca').checked, achievements: $('pf-show-ach').checked },
                achievements: picks(), lost: lostOf(picks()),
                stats: on ? computeStats() : undefined,
            });
            fillForm(r.profile);
            try { localStorage.setItem(PUBLISHED_KEY, String(Date.now())); } catch (e) { /* private mode */ }
            setMsg(on ? T('pf.set.saved', 'Saved. Your profile is public.') : T('pf.set.off', 'Saved. You have no public profile.'));
            if (view.handle && r.profile && view.handle === r.profile.handle) show(view.handle);
        } catch (e) {
            setMsg(e.code === 'email_unverified' ? T('verify.needed', 'Confirm your email address first: follow the link we sent you (you can ask for a new one from your account).')
                : e.code === 'handle_taken' ? T('pf.set.taken', 'That address is taken. Try another.')
                : e.status === 401 ? T('pf.set.signin', 'Sign in to have a public profile.')
                    : T('pf.set.failed', 'Your profile settings could not be saved. Try again shortly.'), true);
        }
        btn.disabled = false;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const root2 = $('pf-root');
        if (root2) root2.addEventListener('click', (e) => {
            const b = e.target.closest('[data-pf]');
            if (!b) return;
            if (b.dataset.pf === 'share') share();
            else if (b.dataset.pf === 'edit') openSettings();
            else if (b.dataset.pf === 'report' && root.ChqSafety && view.data) root.ChqSafety.report({ kind: 'profile', target: { handle: view.data.handle, name: view.data.name } });
        });
        const acct = $('account-profile');
        if (acct) acct.addEventListener('click', () => { const c = $('account-close'); if (c) c.click(); openSettings(); });
        const modal = $('profile-modal');
        if (modal) {
            modal.addEventListener('click', (e) => { if (e.target === modal) closeSettings(); });
            modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSettings(); });
            $('profile-close').addEventListener('click', closeSettings);
            $('pf-enabled').addEventListener('change', syncForm);
            $('pf-show-ach').addEventListener('change', syncForm);
            $('pf-ach-picks').addEventListener('change', syncForm);
            $('pf-handle').addEventListener('input', syncForm);
            $('pf-save').addEventListener('click', save);
            $('pf-open').addEventListener('click', closeSettings);
        }
    });
    document.addEventListener('app-language-changed', () => { if (view.data || view.error) render(); });
    root.addEventListener('chq-sync-status', (e) => { if (e.detail && e.detail.status === 'synced') publishStats(false); });

    root.CubingProfile = { show, openSettings, computeStats, publishStats };
})(typeof self !== 'undefined' ? self : this);
