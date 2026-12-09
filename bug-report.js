/* ============================================================
   CubingHQ — "Report a problem"
   ------------------------------------------------------------
   A footer entry on every app page opens a short form: what kind of
   problem, what happened, and an email if the person wants a reply.
   It goes to /api/auth/report (kind "bug") with the details that
   make a problem reproducible — the page, the browser, the screen
   and window size, the language and theme, and the last few script
   errors on the page — all listed in the form before sending, so
   nothing is sent unseen. No address bar query or token is ever
   included: only the path and a plain view name like #records.

   The pure helpers (browserName, pageOf, context) are exported for
   the tests.
   ============================================================ */
(function (root) {
    'use strict';

    /** "Chrome 131 · Windows", from a user agent string. */
    function browserName(ua) {
        ua = String(ua || '');
        const v = (re) => { const m = re.exec(ua); return m ? m[1].split('.')[0] : ''; };
        let b = 'Browser';
        if (/Edg\//.test(ua)) b = `Edge ${v(/Edg\/([\d.]+)/)}`;
        else if (/OPR\//.test(ua)) b = `Opera ${v(/OPR\/([\d.]+)/)}`;
        else if (/SamsungBrowser\//.test(ua)) b = `Samsung Internet ${v(/SamsungBrowser\/([\d.]+)/)}`;
        else if (/FxiOS\//.test(ua)) b = `Firefox ${v(/FxiOS\/([\d.]+)/)}`;
        else if (/Firefox\//.test(ua)) b = `Firefox ${v(/Firefox\/([\d.]+)/)}`;
        else if (/CriOS\//.test(ua)) b = `Chrome ${v(/CriOS\/([\d.]+)/)}`;
        else if (/Chrome\//.test(ua)) b = `Chrome ${v(/Chrome\/([\d.]+)/)}`;
        else if (/Version\/[\d.]+.*Safari\//.test(ua)) b = `Safari ${v(/Version\/([\d.]+)/)}`;
        let os = '';
        if (/iPhone|iPod/.test(ua)) os = 'iPhone';
        else if (/iPad/.test(ua)) os = 'iPad';
        else if (/Android/.test(ua)) os = 'Android';
        else if (/Windows/.test(ua)) os = 'Windows';
        else if (/CrOS/.test(ua)) os = 'ChromeOS';
        else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
        else if (/Linux/.test(ua)) os = 'Linux';
        return os ? `${b.trim()} · ${os}` : b.trim();
    }

    /** The path and a plain view name, never a query or a token in the hash. */
    function pageOf(loc) {
        const path = /^\/[A-Za-z0-9_./-]{0,100}$/.test(loc.pathname || '') ? loc.pathname : '/';
        const hash = /^#[A-Za-z0-9_/-]{1,40}$/.test(loc.hash || '') ? loc.hash : '';
        return path + hash;
    }

    function context(env) {
        const s = env.screen || {};
        const dpr = env.dpr && env.dpr !== 1 ? `@${Math.round(env.dpr * 100) / 100}` : '';
        return {
            page: pageOf(env.location || {}),
            lang: env.lang || '',
            theme: env.theme === 'light' ? 'light' : 'dark',
            browser: browserName(env.ua),
            ua: String(env.ua || '').slice(0, 300),
            screen: s.width ? `${s.width}x${s.height}${dpr}` : '',
            viewport: env.vw ? `${env.vw}x${env.vh}` : '',
            online: env.online !== false,
            standalone: !!env.standalone,
            errors: (env.errors || []).slice(-5).map(e => ({ msg: String(e.msg || '').slice(0, 200), src: String(e.src || '').slice(0, 80), line: e.line || 0 })),
        };
    }

    const api = { browserName, pageOf, context };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    let modal = null, opener = null, ctx = null;

    function token() { try { return localStorage.getItem('chq_auth_token') || localStorage.getItem('wca_access_token'); } catch (e) { return null; } }

    function current() {
        return context({
            location: root.location,
            lang: root.AppI18N ? root.AppI18N.getLang() : (document.documentElement.lang || ''),
            theme: document.documentElement.getAttribute('data-theme'),
            ua: navigator.userAgent,
            screen: root.screen, dpr: root.devicePixelRatio,
            vw: root.innerWidth, vh: root.innerHeight,
            online: navigator.onLine,
            standalone: (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true,
            errors: root.ChqErrors ? root.ChqErrors.recent() : [],
        });
    }

    const X = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    function build() {
        modal = document.createElement('div');
        modal.id = 'bug-modal';
        modal.className = 'modal auth-modal';
        modal.style.display = 'none';
        modal.innerHTML = `
        <div class="lu-dialog lu-appear-zoom del-dialog bug-dialog" role="dialog" aria-modal="true" aria-labelledby="bug-title" tabindex="-1">
            <button type="button" id="bug-close" class="lu-dialog-close" data-i18n-aria="aria.close" aria-label="Close">${X}</button>
            <h2 id="bug-title" class="lu-dialog-title" data-i18n="bug.title">Report a problem</h2>
            <p class="bug-intro" data-i18n="bug.intro">Something broken, wrong or missing? Tell us: it goes straight to the people who run CubingHQ.</p>
            <fieldset class="pf-show report-reasons">
                <legend data-i18n="bug.kind">What kind of problem?</legend>
                <label><input type="radio" name="bug-reason" value="broken"> <span data-i18n="bug.k.broken">Something does not work</span></label>
                <label><input type="radio" name="bug-reason" value="wrong"> <span data-i18n="bug.k.wrong">Wrong information or translation</span></label>
                <label><input type="radio" name="bug-reason" value="idea"> <span data-i18n="bug.k.idea">An idea or suggestion</span></label>
                <label><input type="radio" name="bug-reason" value="other"> <span data-i18n="bug.k.other">Something else</span></label>
            </fieldset>
            <label class="pf-label" for="bug-details" data-i18n="bug.details">What happened? What did you do, and what did you expect?</label>
            <textarea id="bug-details" class="pf-input pf-bio-input" maxlength="2000" rows="4"></textarea>
            <label class="pf-label" for="bug-email" data-i18n="bug.email">Your email, if you would like a reply (optional)</label>
            <input id="bug-email" class="pf-input" type="email" maxlength="120" autocomplete="email" inputmode="email">
            <details class="bug-ctx">
                <summary data-i18n="bug.ctx">Also sent, to help us find it</summary>
                <dl id="bug-ctx-list"></dl>
            </details>
            <p id="bug-msg" class="pf-msg" role="status" aria-live="polite"></p>
            <div class="pf-dialog-actions">
                <button type="button" id="bug-send" class="lu-btn lu-btn-default lu-dialog-cta" data-i18n="bug.send">Send</button>
                <button type="button" id="bug-cancel" class="lu-btn lu-btn-ghost" data-i18n="safety.cancel">Cancel</button>
            </div>
        </div>`;
        document.body.appendChild(modal);
        if (root.AppI18N) root.AppI18N.apply(modal);
        $('bug-close').addEventListener('click', close);
        $('bug-cancel').addEventListener('click', close);
        $('bug-send').addEventListener('click', send);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        modal.addEventListener('change', (e) => { if (e.target.name === 'bug-reason') say(''); });
        $('bug-details').addEventListener('input', () => say(''));
        $('bug-email').addEventListener('input', () => say(''));
    }

    function renderContext() {
        const dl = $('bug-ctx-list');
        if (!dl || !ctx) return;
        const rows = [
            [T('bug.ctx.page', 'Page'), ctx.page],
            [T('bug.ctx.browser', 'Browser'), ctx.browser],
            [T('bug.ctx.screen', 'Screen and window'), `${ctx.screen} · ${ctx.viewport}`],
            [T('bug.ctx.lang', 'Language and theme'), `${ctx.lang} · ${ctx.theme}`],
            [T('bug.ctx.errors', 'Recent errors on this page'), ctx.errors.length ? ctx.errors.map(e => `${e.msg}${e.src ? ` (${e.src}:${e.line})` : ''}`).join('\n') : T('bug.ctx.none', 'none')],
        ];
        dl.innerHTML = '';
        for (const [k, v] of rows) {
            const dt = document.createElement('dt'); dt.textContent = k;
            const dd = document.createElement('dd'); dd.textContent = v;
            dl.append(dt, dd);
        }
    }

    function open() {
        if (!modal) build();
        opener = document.activeElement;
        ctx = current();
        modal.querySelectorAll('input[name="bug-reason"]').forEach(r => { r.checked = false; });
        $('bug-details').value = '';
        say('');
        $('bug-send').disabled = false;
        renderContext();
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const first = modal.querySelector('input[name="bug-reason"]');
        if (first) first.focus();
    }
    function close() {
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (opener && document.contains(opener)) opener.focus();
    }
    function say(text, bad) { const el = $('bug-msg'); if (el) { el.textContent = text; el.classList.toggle('is-bad', !!bad); } }

    async function send() {
        const reason = (modal.querySelector('input[name="bug-reason"]:checked') || {}).value;
        const details = $('bug-details').value.trim();
        const email = $('bug-email').value.trim();
        if (!reason) { say(T('bug.needKind', 'Choose what kind of problem it is.'), true); return; }
        if (details.length < 5) { say(T('bug.needDetails', 'Tell us what happened.'), true); $('bug-details').focus(); return; }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say(T('bug.badEmail', 'That email does not look right.'), true); $('bug-email').focus(); return; }
        const btn = $('bug-send');
        btn.disabled = true;
        say(T('safety.sending', 'Sending…'));
        try {
            const tok = token();
            const res = await fetch('/api/auth/report', {
                method: 'POST',
                headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: `Bearer ${tok}` } : {}),
                body: JSON.stringify({ kind: 'bug', reason, details, email, context: ctx }),
            });
            if (!res.ok) throw new Error(String(res.status));
            say(T('bug.thanks', 'Thank you! We got it.'));
            setTimeout(close, 1600);
        } catch (e) {
            say(T('bug.failed', 'It could not be sent just now. Try again, or write to us from the contact page.'), true);
            btn.disabled = false;
        }
    }

    document.addEventListener('click', (e) => {
        const t = e.target.closest && e.target.closest('[data-bug-report]');
        if (t) { e.preventDefault(); open(); }
    });
    document.addEventListener('app-language-changed', () => { if (modal && modal.style.display !== 'none') renderContext(); });
    root.ChqBugReport = Object.assign({}, api, { open });
})(typeof self !== 'undefined' ? self : this);
