/* ============================================================
   CubingHQ — "Install the app"
   ------------------------------------------------------------
   The site is already an installable web app (manifest, service
   worker, icons) but never offered it. Now:

   • where the browser can install it (Chrome, Edge, Android), it
     says so with its own event (beforeinstallprompt); a footer entry
     and, from the second visit, a small band at the bottom offer it,
     and "Install" opens the browser's own prompt;
   • on an iPhone or iPad, which has no such prompt, the same places
     explain how: Share, then Add to Home Screen;
   • once installed (or opened as the app), nothing is offered.

   The band can be dismissed and then stays away for a month. The
   pure decision is exposed for the tests as ChqInstall.decide.
   ============================================================ */
(function (root) {
    'use strict';

    const VISITS_KEY = 'chq_visits';
    const DISMISS_KEY = 'chq_install_dismissed';
    const MONTH = 30 * 24 * 60 * 60 * 1000;

    /**
     * What to offer: 'prompt' (the browser can install), 'ios' (explain),
     * or null. And whether the band may show.
     */
    function decide({ standalone, canPrompt, ios, visits, dismissedAt, now }) {
        if (standalone) return { offer: null, band: false };
        const offer = canPrompt ? 'prompt' : ios ? 'ios' : null;
        const quiet = dismissedAt && now - dismissedAt < MONTH;
        return { offer, band: !!offer && visits >= 2 && !quiet };
    }

    const api = { decide, MONTH };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    let deferred = null;
    let explained = false;

    const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
    const standalone = () => (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    function state() {
        return decide({
            standalone: standalone(), canPrompt: !!deferred, ios: ios(),
            visits: Number(read(VISITS_KEY)) || 0, dismissedAt: Number(read(DISMISS_KEY)) || 0, now: Date.now(),
        });
    }

    function render() {
        const s = state();
        const link = $('install-link');
        if (link) link.hidden = !s.offer;
        const band = $('install-band');
        if (!band) return;
        band.hidden = !s.band && !explained;
        if (band.hidden) return;
        const text = explained || s.offer === 'ios'
            ? T('install.ios', 'To install: tap Share, then "Add to Home Screen".')
            : T('install.text', 'Install CubingHQ: it opens like an app, full screen, and the timer works offline.');
        band.innerHTML = '';
        const p = document.createElement('p');
        p.textContent = text;
        band.appendChild(p);
        if (s.offer === 'prompt' && !explained) {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'install-go'; b.textContent = T('install.go', 'Install');
            b.addEventListener('click', install);
            band.appendChild(b);
        }
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'install-x'; x.textContent = '×';
        x.setAttribute('aria-label', T('install.dismiss', 'Not now'));
        x.addEventListener('click', () => { write(DISMISS_KEY, String(Date.now())); explained = false; render(); });
        band.appendChild(x);
    }

    async function install() {
        if (deferred) {
            const e = deferred;
            deferred = null;
            try { e.prompt(); await e.userChoice; } catch (err) { /* closed */ }
            render();
            return;
        }
        // No prompt to open (an iPhone): say how, in the band.
        explained = true;
        render();
    }

    root.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; render(); });
    root.addEventListener('appinstalled', () => { deferred = null; explained = false; render(); });
    document.addEventListener('DOMContentLoaded', () => {
        // A visit is a page load in a new browser session.
        try {
            if (!sessionStorage.getItem('chq_visit_counted')) {
                sessionStorage.setItem('chq_visit_counted', '1');
                write(VISITS_KEY, String((Number(read(VISITS_KEY)) || 0) + 1));
            }
        } catch (e) { /* private mode */ }
        const link = $('install-link');
        if (link) link.addEventListener('click', install);
        render();
    });
    document.addEventListener('app-language-changed', render);
    root.ChqInstall = Object.assign({}, api, { install, render });
})(typeof self !== 'undefined' ? self : this);
