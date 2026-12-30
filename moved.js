/* ============================================================
   CubingHQ — the move from cubinghq.online to thecubinghq.com
   ------------------------------------------------------------
   A browser keeps what a site stores (times, algorithms, settings)
   per address, so sending people to the new one with a plain redirect
   would show everyone without an account an empty timer. Instead the
   old address keeps serving the site, and this file, on every page:

   • at the old address, sends the visitor to the same page at the new
     one: straight away when there is nothing to bring, else through
     /move.html, which copies it across (move.js);
   • first asks the new address whether it is there and is this site.
     Offline, or before the new domain works, the old one carries on
     as it always did;
   • at the new address, offers on an empty timer to bring the times.

   So cubinghq.online must NOT be redirected on the server while people
   still have times there: /move.html has to run at that address.

   The decisions are pure and exposed for the tests as ChqMoved.
   ============================================================ */
(function (root) {
    'use strict';

    const OLD_HOSTS = ['www.cubinghq.online', 'cubinghq.online'];
    const OLD = 'https://www.cubinghq.online';
    const NEW = 'https://thecubinghq.com';
    // One of these serves the site and the other redirects to it: a setting
    // in Vercel, not here. Storage and origins belong to the one that serves.
    const NEW_ORIGINS = [NEW, 'https://www.thecubinghq.com'];
    const TIMER_KEY = 'cstimer_data_v2';
    const VCUBE_KEY = 'cubinghq_vcube_times_v1';
    // At the old address: which times were already brought across (mark).
    // At the new one: that they arrived, or that the offer was dismissed.
    const MOVED_KEY = 'chq_moved';
    // Besides the times: what somebody would miss.
    const WORTH = /^(cubinghq_(alg_progress_v1|zb_v1|my_algs_v1|learn_v1|tr_.+)|sc-history|chq_fight_history|chq_auth_token|wca_access_token)$/;

    const parse = raw => { try { return JSON.parse(raw || 'null'); } catch (e) { return null; } };

    /** The times in a { key: value } copy of the storage: how many, and the latest. */
    function times(items) {
        let n = 0, last = 0;
        const t = parse(items[TIMER_KEY]);
        for (const s of Object.values((t && t.sessions) || {})) {
            for (const x of (s && s.solves) || []) { n++; last = Math.max(last, Number(x && x.timestamp) || 0, Number(x && x.editedAt) || 0); }
        }
        const v = parse(items[VCUBE_KEY]);
        for (const x of (v && Array.isArray(v.solves) && v.solves) || []) { n++; last = Math.max(last, Number(x && x.at) || 0, Number(x && x.editedAt) || 0); }
        return { n, last };
    }
    /** Which times these are, to notice new ones made after a copy. */
    function mark(items) { const t = times(items); return `${t.n}.${t.last}`; }
    /** Is there anything here somebody would miss? */
    function worth(items) {
        return times(items).n > 0
            || Object.keys(items).some(k => WORTH.test(k) && items[k] && !['{}', '[]', 'null'].includes(items[k]));
    }

    /** Where a page at the old address goes: null (stay), or a URL (`site`: the new origin that answered). */
    function destination({ path, hash, items, site }) {
        // Back from the WCA's sign-in: app.js reads the token first.
        if (/access_token=/.test(hash)) return null;
        const to = path + hash;
        if (!worth(items) || items[MOVED_KEY] === mark(items)) return (site || NEW) + to;
        return '/move.html#to=' + encodeURIComponent(to);
    }

    /** The page to open at the new address: a path on it and nothing else. */
    function landing(hash, site) {
        const at = site || NEW;
        const m = /[#&]to=([^&]*)/.exec(hash || '');
        try {
            const u = new URL(m ? decodeURIComponent(m[1]) : '/', at);
            if (u.origin === at && u.pathname !== '/move.html') return u.href;
        } catch (e) { /* not a path */ }
        return at + '/';
    }

    const api = { OLD_HOSTS, OLD, NEW, NEW_ORIGINS, TIMER_KEY, VCUBE_KEY, MOVED_KEY, times, mark, worth, destination, landing };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    /** Everything stored here, as { key: value }. */
    function stored() {
        const out = {};
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); } } catch (e) { /* blocked */ }
        return out;
    }
    root.ChqMoved = Object.assign({ stored }, api);

    if (location.pathname === '/move.html') return;

    // ---- at the old address ----------------------------------------------
    if (OLD_HOSTS.includes(location.hostname)) {
        const stop = new AbortController();
        setTimeout(() => stop.abort(), 4000);
        // The one that redirects fails (redirect: 'error'); the one that serves answers.
        const ask = async (site) => {
            const r = await fetch(site + '/manifest.webmanifest', { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: stop.signal });
            if (!r.ok || (await r.json()).short_name !== 'CubingHQ') throw new Error('not this site');
            return site;
        };
        Promise.any(NEW_ORIGINS.map(ask))
            .then((site) => {
                const TM = root.TimerModule;
                if (TM && TM.isBusy && TM.isBusy()) return;     // not in the middle of a solve
                const to = destination({ path: location.pathname + location.search, hash: location.hash, items: stored(), site });
                if (to) location.replace(to);
            })
            .catch(() => { /* offline, or not there yet: stay */ });
        return;
    }

    // ---- at the new address: the offer on an empty timer --------------------
    if (!NEW_ORIGINS.includes(location.origin)) return;
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    function render() {
        const band = document.getElementById('move-band');
        if (!band) return;
        const items = stored();
        band.hidden = !!items[MOVED_KEY] || worth(items);
        band.textContent = '';
        if (band.hidden) return;
        const p = document.createElement('p');
        p.textContent = T('move.band', 'Used CubingHQ at cubinghq.online? Bring your times over.');
        const go = document.createElement('a');
        go.className = 'install-go';
        go.href = OLD + '/move.html#to=' + encodeURIComponent('/timer.html');
        go.textContent = T('move.band.go', 'Bring them');
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'install-x'; x.textContent = '×';
        x.setAttribute('aria-label', T('move.band.no', 'No, thanks'));
        x.addEventListener('click', () => { try { localStorage.setItem(MOVED_KEY, 'no'); } catch (e) { /* private mode */ } band.hidden = true; });
        band.append(p, go, x);
    }
    document.addEventListener('DOMContentLoaded', render);
    document.addEventListener('app-language-changed', render);
    document.addEventListener('cs-timer-saved', render);      // the first solve here: no longer empty
})(typeof self !== 'undefined' ? self : this);
