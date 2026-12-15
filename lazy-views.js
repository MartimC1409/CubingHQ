/* ============================================================
   CubingHQ — pages whose scripts load when they are opened
   ------------------------------------------------------------
   Every view's code used to load and run on every visit, the Trainers
   and Gerar 3D scripts included, even for someone who only opened the
   timer. Those scripts now sit in index.html inside
   <template id="lazy-NAME">: a template's scripts are neither fetched
   nor run, but the tags stay where they were, so version_assets.js keeps
   their ?v= hashes right and the order is still written in one place.

   LazyViews.load(name) adds them to the page the first time the view
   opens: all downloaded at once, run in order (async = false), and the
   promise settles after the last one. app.js waits for it before
   calling the view's open().

   Offline: once the page is idle, the files are fetched (not run), so
   the service worker keeps a copy as it did when they loaded up front.
   ============================================================ */
(function () {
    'use strict';
    const loading = {};

    /** The script URLs of a lazy group, in page order. */
    function srcs(name) {
        const tpl = document.getElementById('lazy-' + name);
        if (!tpl || !tpl.content) return [];
        return Array.from(tpl.content.querySelectorAll('script[src]')).map(s => s.getAttribute('src'));
    }

    /** Load a group once; resolves when all its scripts have run. */
    function load(name) {
        if (loading[name]) return loading[name];
        const list = srcs(name);
        loading[name] = new Promise((resolve, reject) => {
            if (!list.length) { resolve(); return; }
            list.forEach((src, i) => {
                const s = document.createElement('script');
                s.src = src;
                s.async = false;   // dynamic scripts run in the order they were added
                s.onerror = () => { delete loading[name]; reject(new Error('Could not load ' + src)); };
                if (i === list.length - 1) s.onload = () => resolve();
                document.body.appendChild(s);
            });
        });
        return loading[name];
    }

    const loaded = name => !!loading[name];

    /** Download (not run) every group while the page is idle, for offline use. */
    function prefetch() {
        document.querySelectorAll('template[id^="lazy-"]').forEach(tpl => {
            srcs(tpl.id.slice(5)).forEach(u => { try { fetch(u).catch(() => {}); } catch (e) { /* no fetch */ } });
        });
    }
    // A file:// page (tests, local preview) has no cache to fill.
    if (location.protocol !== 'file:') {
        window.addEventListener('load', () => {
            const idle = window.requestIdleCallback || (fn => setTimeout(fn, 3000));
            idle(prefetch, { timeout: 8000 });
        });
    }

    window.LazyViews = { load, loaded, srcs };
})();
