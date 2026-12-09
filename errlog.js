/* ============================================================
   CubingHQ — script errors, reported automatically
   ------------------------------------------------------------
   Loaded first on the app pages, so it sees errors from everything
   after it. An uncaught error or unhandled promise rejection in one
   of the site's own files is sent to /api/auth/errors, where the
   same error from many visitors is counted once and the people who
   run the site get a daily summary.

   What is sent: the message, the file (with its version) and line,
   a short stack, the page path and view, the language and the
   browser's user agent. Nothing about the person — no account, no
   address-bar query or token, nothing typed.

   What is not: errors from browser extensions or other sites' scripts
   (their messages are hidden from us anyway), network hiccups, and
   the harmless "ResizeObserver loop" warning. At most five reports
   leave a page, and the same error only once.

   The last few errors are kept for "Report a problem"
   (ChqErrors.recent()). Pure helpers are exported for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const NOISE = /ResizeObserver loop|^Script error\.?$|Failed to fetch|NetworkError|Load failed|network error|AbortError|The operation was aborted|aborted a request|The user aborted|Non-Error promise rejection captured/i;
    const FOREIGN = /(chrome|moz|safari|safari-web)-extension:|^webkit-masked-url:/;

    /** "https://site/app.js?v=ab12cd34" → "app.js@ab12cd34"; another site → "". */
    function fileOf(url, origin) {
        url = String(url || '');
        if (!url || FOREIGN.test(url)) return '';
        let u;
        try { u = new URL(url, origin); } catch (e) { return ''; }
        if (u.origin !== origin) return '';
        const v = /(?:^|&)v=([0-9a-f]{6,12})/.exec(u.search.slice(1));
        const path = u.pathname.replace(/^\//, '') || 'index.html';
        return (path + (v ? '@' + v[1] : '')).slice(0, 100);
    }

    /** A stack with the site's origin and versions shortened, foreign frames kept as "…". */
    function cleanStack(stack, origin) {
        return String(stack || '').split('\n').slice(0, 10).map((line) => {
            const o = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return line.replace(new RegExp(o + '/([^?\\s:)]*)(\\?v=([0-9a-f]{6,12}))?', 'g'), (m, p, q, v) => (p || 'index.html') + (v ? '@' + v : ''))
                .replace(/https?:\/\/[^\s)]+/g, '…').trim().slice(0, 200);
        }).filter(Boolean).join('\n').slice(0, 1500);
    }

    function pageOf(loc) {
        const path = /^\/[A-Za-z0-9_./-]{0,100}$/.test(loc.pathname || '') ? loc.pathname : '/';
        const hash = /^#[A-Za-z0-9_/-]{1,40}$/.test(loc.hash || '') ? loc.hash : '';
        return path + hash;
    }

    /**
     * One report from an error event's parts, or null when it is not ours
     * to report (noise, or another site's script).
     */
    function normalize(parts, env) {
        const err = parts.error;
        let msg = String((err && err.message) || parts.message || (typeof err === 'string' ? err : '') || '').trim();
        if (err && err.name && err.name !== 'Error' && msg && msg.indexOf(err.name) !== 0) msg = `${err.name}: ${msg}`;
        if (!msg || NOISE.test(msg)) return null;
        const stack = cleanStack(err && err.stack, env.origin);
        let src = fileOf(parts.filename, env.origin), line = parts.lineno || 0, col = parts.colno || 0;
        if (!src && stack) {
            // A rejection has no file of its own: use the first frame in our files.
            const m = /([A-Za-z0-9_./-]+\.js(?:@[0-9a-f]{6,12})?):(\d+):(\d+)/.exec(stack);
            if (m) { src = m[1]; line = +m[2]; col = +m[3]; }
        }
        if (!src) return null;
        return {
            kind: parts.kind === 'rejection' ? 'rejection' : 'error',
            msg: msg.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 300), src, line, col, stack,
            page: pageOf(env.location || {}), lang: String(env.lang || '').slice(0, 8), ua: String(env.ua || '').slice(0, 200),
        };
    }

    const api = { normalize, fileOf, cleanStack, pageOf, NOISE };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    const MAX_SENT = 5;
    const recentList = [];
    const seen = new Set();
    let queue = [], sent = 0, timer = null;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';

    function flush() {
        timer = null;
        if (!queue.length) return;
        const batch = queue.splice(0, MAX_SENT - sent);
        queue = [];
        sent += batch.length;
        if (local || !batch.length) return;
        try {
            fetch('/api/auth/errors', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ errors: batch }) }).catch(() => {});
        } catch (e) { /* never let reporting throw */ }
    }

    function capture(parts) {
        try {
            const r = normalize(parts, { origin: location.origin, location, lang: document.documentElement.lang, ua: navigator.userAgent });
            if (!r) return;
            recentList.push({ msg: r.msg, src: r.src, line: r.line, at: Date.now() });
            if (recentList.length > 5) recentList.shift();
            const sig = `${r.msg}|${r.src}|${r.line}`;
            if (seen.has(sig) || sent + queue.length >= MAX_SENT) return;
            seen.add(sig);
            queue.push(r);
            if (!timer) timer = setTimeout(flush, 1500);
        } catch (e) { /* never let reporting throw */ }
    }

    root.addEventListener('error', (e) => {
        // Only script errors: a failed image or script load has no message.
        if (!e || (!e.message && !e.error)) return;
        capture({ kind: 'error', message: e.message, filename: e.filename, lineno: e.lineno, colno: e.colno, error: e.error });
    });
    root.addEventListener('unhandledrejection', (e) => {
        const reason = e && e.reason;
        capture({ kind: 'rejection', error: reason instanceof Error ? reason : null, message: reason instanceof Error ? '' : (typeof reason === 'string' ? reason : '') });
    });
    root.addEventListener('pagehide', flush);

    root.ChqErrors = Object.assign({}, api, { recent: () => recentList.slice(), capture });
})(typeof self !== 'undefined' ? self : this);
