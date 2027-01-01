/* ============================================================
   CubingHQ — somebody is here
   ------------------------------------------------------------
   On every page. While the page is open and in sight it says so once a
   minute to /api/auth/presence, and once more when it goes out of sight,
   so that the admin panel can show how many people are on the site now,
   on which pages, and which pages are opened the most.

   What is sent is which page it is and a random number made for that one
   look at it. Of what comes after the # only the word that names a view of
   the home page goes: never a room, a person or a token. The number is
   never stored on the device and the next look has another, so it says
   nothing about who it is or where they have been. The server adds the
   country the request came from (api/_lib/online.js, api/_lib/visits.js).
   ============================================================ */
(function () {
    'use strict';

    const EVERY_MS = 60 * 1000;
    // Long enough for the page to have what it needs first.
    const FIRST_MS = 1500;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:' || navigator.webdriver) return;

    // Other ways into the same view: app.js takes them there.
    const SAME = new Map([['home', ''], ['history', 'simulation'], ['fight', 'fights'], ['vduel', 'vcube'], ['vsolve', 'vcube']]);

    let id = null, timer = null, told = null;

    /** '/timer.html', or '/#news' for a view of the home page. */
    function page() {
        const path = location.pathname.replace(/\/index\.html$/, '/');
        const [, word = ''] = (path === '/' && /^#([a-z0-9]+)(?:\/|$)/.exec(location.hash)) || [];
        const view = SAME.has(word) ? SAME.get(word) : word;
        return view ? `/#${view}` : path;
    }

    function tell(body) {
        try {
            fetch('/api/auth/presence', { method: 'POST', keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { /* offline: nobody is counted */ });
        } catch (e) { /* never in the way of the page */ }
    }
    function beat() {
        if (!id) id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
        const now = page();
        // Back from another tab is the same page, not one more.
        tell({ id, page: now, ...(now !== told && { opened: true }) });
        told = now;
        timer = setTimeout(beat, EVERY_MS);
    }
    function arrive() {
        if (timer === null && document.visibilityState === 'visible') timer = setTimeout(beat, FIRST_MS);
    }
    function leave() {
        clearTimeout(timer);
        timer = null;
        // Gone before it was ever counted: nothing to take back.
        if (id) tell({ id, gone: true });
        id = null;
    }

    document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? arrive() : leave()));
    window.addEventListener('hashchange', () => {
        if (timer === null || page() === told) return;
        clearTimeout(timer);
        timer = setTimeout(beat, FIRST_MS);
    });
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', arrive);
    arrive();
})();
