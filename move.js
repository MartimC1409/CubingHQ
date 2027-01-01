/* ============================================================
   CubingHQ — /move.html: carrying the data to thecubinghq.com
   ------------------------------------------------------------
   One page, two parts, by the address it is opened at.

   At cubinghq.online it sends: "Bring everything" opens this same page
   at the new address in a small window and hands it what this browser
   keeps, with postMessage. Each side checks the other's origin, so no
   other site can read the data or push its own in. A window, because
   browsers give a framed page a storage of its own, and because an
   address has no room for thousands of solves. Nothing goes through a
   server, and nothing is deleted at the old address.

   At thecubinghq.com it receives: what arrives is joined with what is
   already there (solve by solve, with the account sync's own merge), so
   doing it twice changes nothing. All of it is written or none of it.

   When the window cannot work (a blocked pop-up, an iPhone app, another
   device), the same data goes in a file, without the sign-in.

   The merge is pure and exposed for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const node = typeof module !== 'undefined' && module.exports;
    const M = node ? require('./moved.js') : root.ChqMoved;
    const Sync = node ? require('./sync.js') : root.ChqSync;

    // What is ours to carry (never what ads or analytics stored)...
    const OURS = /^(chq_|cubinghq_|cstimer_|sc-|sc_|sor-|battle_uid$|wca_access_token$)/;
    // ...except what belongs to this address: the cookie answer (asked
    // again), the sync's and the theme's notes (rebuilt), visits and one-off markers.
    const STAYS = ['sc-consent', 'chq_sync_seen', 'sc-prefs', 'chq_visits', 'chq_install_dismissed', 'chq_wca_link_intent', 'chq_last_room_created', M.MOVED_KEY];
    const ACCOUNT = ['chq_auth_token', 'wca_access_token', 'chq_nav_profile', 'chq_profile_handle', 'chq_profile_published'];
    const HISTORY = { 'sc-history': 'id', chq_fight_history: 'at' };
    const HISTORY_MAX = 50;          // app.js and fight-ui.js keep 50
    const VCUBE_MAX = 1000, VCUBE_LOGS = 200;     // vcube-times.js

    const parse = raw => { try { return JSON.parse(raw); } catch (e) { return undefined; } };
    const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);

    /** What of a { key: value } storage goes across. */
    function pack(items, { signIn = true } = {}) {
        const out = {};
        for (const [k, v] of Object.entries(items || {})) {
            if (typeof v !== 'string' || !OURS.test(k) || STAYS.includes(k)) continue;
            if (!signIn && ACCOUNT.includes(k)) continue;
            out[k] = v;
        }
        return out;
    }

    // ---- joining two copies of one entry: `a` is here, `b` arrives -----------
    function mergeTimer(a, b) {
        if (!plain(b) || !plain(b.sessions)) return a;
        if (!plain(a) || !plain(a.sessions)) return b;
        const count = d => Object.values(d.sessions).reduce((n, s) => n + ((s && s.solves) || []).length, 0);
        const used = count(a) > 0;
        const sessions = Object.assign({}, a.sessions);
        for (const [id, s] of Object.entries(b.sessions)) if (s) sessions[id] = sessions[id] ? Sync.mergeSession(sessions[id], s) : s;
        // The empty session a new timer starts with is not needed any more.
        for (const [id, s] of Object.entries(a.sessions)) {
            if (!((s && s.solves) || []).length && !(s && s.updatedAt) && !b.sessions[id] && Object.keys(b.sessions).length) delete sessions[id];
        }
        const order = [...new Set([...(a.sessionOrder || []), ...(b.sessionOrder || []), ...Object.keys(sessions)])].filter(id => sessions[id]);
        const active = [used ? a.activeSession : b.activeSession, a.activeSession, b.activeSession, order[0]].find(id => sessions[id]);
        return Object.assign({}, b, a, {
            sessions, sessionOrder: order, activeSession: active,
            settings: used ? Object.assign({}, b.settings, a.settings) : Object.assign({}, a.settings, b.settings),
        });
    }
    function mergeVcube(a, b) {
        if (!plain(b) || !Array.isArray(b.solves)) return a;
        if (!plain(a) || !Array.isArray(a.solves)) return b;
        const deleted = [...new Set([...(a.deleted || []), ...(b.deleted || [])])];
        const clearedAt = Math.max(Number(a.clearedAt) || 0, Number(b.clearedAt) || 0);
        const solves = Sync.mergeSolves(a.solves, b.solves, deleted, clearedAt, 'at').slice(-VCUBE_MAX)
            .map((s, i, all) => { if (i >= all.length - VCUBE_LOGS || !s.log) return s; const c = Object.assign({}, s); delete c.log; return c; });
        return { v: 1, solves, deleted, clearedAt };
    }
    function mergeHistory(a, b, key) {
        const seen = new Set();
        return [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]
            .filter(x => plain(x) && !seen.has(x.id) && seen.add(x.id))
            .sort((x, y) => (Number(y[key]) || 0) - (Number(x[key]) || 0)).slice(0, HISTORY_MAX);
    }
    /** A practised case on both sides: the side with more practice. */
    function mergeProgress(a, b) {
        if (!plain(b) || !plain(b.cases)) return a;
        if (!plain(a) || !plain(a.cases)) return b;
        const cases = Object.assign({}, b.cases, a.cases);
        for (const k of Object.keys(a.cases)) if (plain(b.cases[k]) && (Number(b.cases[k].n) || 0) > (Number((a.cases[k] || {}).n) || 0)) cases[k] = b.cases[k];
        // The date of each mark goes with the mark that stays.
        const changed = Object.assign({}, b.changed, a.changed);
        for (const k of Object.keys(cases)) changed[k] = ((cases[k] === a.cases[k] ? a : b).changed || {})[k];
        return Object.assign({}, b, a, { cases, changed, prefs: Object.assign({}, b.prefs, a.prefs) });
    }
    /** Anything else: what is missing here is filled in; of two lists, the longer. */
    function fill(a, b) {
        if (a === undefined || a === null) return b;
        if (Array.isArray(a) && Array.isArray(b)) return b.length > a.length ? b : a;
        if (!plain(a) || !plain(b)) return a;
        const out = Object.assign({}, a);
        for (const k of Object.keys(b)) out[k] = Object.prototype.hasOwnProperty.call(a, k) ? fill(a[k], b[k]) : b[k];
        return out;
    }

    /**
     * What to write here, given what is here and what arrives: only the
     * entries that change.
     */
    function merge(here, arriving) {
        const come = pack(arriving);
        const out = {};
        // Nothing of anyone's here yet: all of it as it was, settings too.
        const fresh = !M.worth(here);
        const signedIn = !!(here.chq_auth_token || here.wca_access_token);
        for (const [k, theirs] of Object.entries(come)) {
            if (signedIn && ACCOUNT.includes(k)) continue;
            const mine = here[k];
            let v = theirs;
            if (mine !== undefined && mine !== null && !fresh) {
                const a = parse(mine), b = parse(theirs);
                const joined = b === undefined ? a
                    : k === M.TIMER_KEY ? mergeTimer(a, b)
                        : k === M.VCUBE_KEY ? mergeVcube(a, b)
                            : k === 'cubinghq_alg_progress_v1' ? mergeProgress(a, b)
                                : HISTORY[k] ? mergeHistory(a, b, HISTORY[k])
                                    : a === undefined ? undefined : fill(a, b);
                v = joined === undefined || joined === a ? mine : JSON.stringify(joined);
            }
            if (v !== mine) out[k] = v;
        }
        return out;
    }

    /** Write all of it, or (no room) leave everything as it was. */
    function commit(store, changes) {
        const before = {};
        try {
            for (const [k, v] of Object.entries(changes)) { before[k] = store.getItem(k); store.setItem(k, v); }
            return true;
        } catch (e) {
            for (const k of Object.keys(before)) store.removeItem(k);
            for (const [k, v] of Object.entries(before)) if (v !== null) store.setItem(k, v);
            return false;
        }
    }

    const FILE_APP = 'cubinghq-move';
    const toFile = items => JSON.stringify({ app: FILE_APP, v: 1, items: pack(items, { signIn: false }) });
    /** The entries of a file, or null when it is not one of ours. */
    function fromFile(text) {
        const f = parse(text);
        return plain(f) && f.app === FILE_APP && plain(f.items) ? pack(f.items, { signIn: false }) : null;
    }

    const api = { pack, merge, commit, toFile, fromFile };
    if (node) { module.exports = api; return; }
    root.ChqMove = api;

    // ======================================================================
    // The page
    // ======================================================================
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    const sending = M.OLD_HOSTS.includes(location.hostname);
    const fromOpener = !sending && !!root.opener && /^#in\b/.test(location.hash);
    const count = n => Number(n).toLocaleString(root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : 'en');
    let status = null;           // { key, fallback, n, bad }

    function say(key, fallback, o) { status = key ? Object.assign({ key, fallback }, o) : null; drawStatus(); }
    function drawStatus() {
        const el = $('move-status');
        el.textContent = status ? T(status.key, status.fallback).replace('{n}', count(status.n || 0)) : '';
        el.classList.toggle('is-bad', !!(status && status.bad));
    }

    // The videos of the visitor's own hands (tr-fingers.js) are in IndexedDB.
    function hands(mode, fn) {
        return new Promise((ok, no) => {
            if (!root.indexedDB) { ok([]); return; }
            const r = root.indexedDB.open('cubinghq_hands', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('v');
            r.onerror = () => no(r.error);
            r.onsuccess = () => {
                const db = r.result, tx = db.transaction('v', mode), out = [];
                fn(tx.objectStore('v'), out);
                tx.oncomplete = () => { db.close(); ok(out); };
                tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
            };
        });
    }
    const readHands = () => hands('readonly', (s, out) => {
        s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out.push({ id: c.key, blob: c.value }); c.continue(); } };
    });
    const writeHands = list => hands('readwrite', (s) => {
        for (const h of list) if (h && h.blob instanceof Blob) s.getKey(h.id).onsuccess = (e) => { if (e.target.result === undefined) s.put(h.blob, h.id); };
    });

    // ---- at the old address -----------------------------------------------------
    function send() {
        const button = $('move-go');
        // In the click itself, or the browser blocks it.
        const lang = root.AppI18N ? root.AppI18N.getLang() : 'en';
        const win = root.open(`${M.NEW}/move.html#in&lang=${lang}`, 'chq-move', 'popup,width=460,height=420');
        if (!win) { say('move.blocked', 'The window did not open or did not answer. Allow pop-ups for this page and try again, or use a file.', { bad: true }); return; }
        button.disabled = true;
        say('move.working', 'Copying…');
        const items = M.stored();
        let site = '';           // the new origin that answered, once it has
        const end = () => { root.removeEventListener('message', hear); clearTimeout(late); button.disabled = false; };
        const late = setTimeout(() => {
            end();
            say('move.blocked', 'The window did not open or did not answer. Allow pop-ups for this page and try again, or use a file.', { bad: true });
        }, 20000);
        async function hear(e) {
            if (!M.NEW_ORIGINS.includes(e.origin) || e.source !== win || !e.data || e.data.chq !== 'move') return;
            if (e.data.step === 'ready' && !site) {
                site = e.origin;
                clearTimeout(late);      // it is there: from here, however long it takes
                let videos = [];
                try { videos = await readHands(); } catch (err) { /* the times matter more */ }
                win.postMessage({ chq: 'move', step: 'data', items: pack(items), videos }, site);
            }
            if (e.data.step === 'done' && e.origin === site) {
                end();
                if (!e.data.ok) { say('move.full', 'This browser has no room for it at the new address. Nothing was changed; use a file, or make room and try again.', { bad: true }); return; }
                try { localStorage.setItem(M.MOVED_KEY, M.mark(items)); } catch (err) { /* asked again next time */ }
                say('move.done', 'Done. Opening thecubinghq.com…');
                location.replace(M.landing(location.hash, site));
            }
        }
        root.addEventListener('message', hear);
    }
    function saveFile() {
        const url = URL.createObjectURL(new Blob([toFile(M.stored())], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = 'cubinghq-move.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    // ---- at the new address -----------------------------------------------------
    /** Join what arrived with what is here. → was there room? */
    function take(items) {
        const ok = commit(localStorage, merge(M.stored(), items));
        if (ok) try { localStorage.setItem(M.MOVED_KEY, 'in'); } catch (e) { /* only the offer on the timer */ }
        return ok;
    }
    function arrived() {
        $('move-choices').hidden = true;
        $('move-open').hidden = false;
        say('move.in.done', 'Done. Times now at this address: {n}.', { n: M.times(M.stored()).n });
    }
    function receive() {
        say('move.in.waiting', 'Receiving your data…');
        const late = setTimeout(() => say('move.in.late', 'Nothing arrived. Close this window and try again.', { bad: true }), 20000);
        let busy = false;
        root.addEventListener('message', async (e) => {
            if (e.source !== root.opener || !M.OLD_HOSTS.some(h => e.origin === 'https://' + h)) return;
            if (!e.data || e.data.chq !== 'move' || e.data.step !== 'data' || !plain(e.data.items) || busy) return;
            busy = true;
            clearTimeout(late);
            const ok = take(e.data.items);
            if (ok) {
                try { await writeHands(Array.isArray(e.data.videos) ? e.data.videos : []); } catch (err) { /* no room for the videos: the rest is in */ }
                arrived();
            } else say('move.in.full', 'This browser has no room for it here. Nothing was changed.', { bad: true });
            e.source.postMessage({ chq: 'move', step: 'done', ok }, e.origin);
            if (ok) root.close();
        });
        // No secrets in this one: it only says that the page is listening.
        root.opener.postMessage({ chq: 'move', step: 'ready' }, '*');
    }
    async function openFile(input) {
        const file = input.files && input.files[0];
        input.value = '';
        if (!file) return;
        const items = fromFile(await file.text());
        if (!items) { say('move.in.badFile', 'That is not a file saved at cubinghq.online.', { bad: true }); return; }
        if (take(items)) arrived();
        else say('move.in.full', 'This browser has no room for it here. Nothing was changed.', { bad: true });
    }

    document.addEventListener('app-language-changed', () => { drawStatus(); drawFound(); });
    function drawFound() {
        if (!sending) return;
        const items = M.stored(), n = M.times(items).n;
        $('move-found').textContent = n ? T('move.found', 'Times in this browser: {n}').replace('{n}', count(n)) : '';
    }
    document.addEventListener('DOMContentLoaded', () => {
        if (sending) {
            const any = M.worth(M.stored());
            $('move-out').hidden = !any;
            $('move-none').hidden = any;
            const app = (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
            $('move-app').hidden = !app;
            for (const a of document.querySelectorAll('[data-move-skip]')) a.href = M.landing(location.hash);
            $('move-go').addEventListener('click', send);
            $('move-save').addEventListener('click', saveFile);
            drawFound();
            return;
        }
        $('move-in').hidden = false;
        $('move-browser').href = `${M.OLD}/move.html#to=${encodeURIComponent('/timer.html')}`;
        $('move-file').addEventListener('change', e => openFile(e.target));
        if (fromOpener) {
            const lang = /[&]lang=([A-Za-z-]+)/.exec(location.hash);
            const saved = M.stored().chq_lang;
            if (!saved && lang && root.AppI18N && lang[1] !== root.AppI18N.getLang()) root.AppI18N.setLang(lang[1]);
            $('move-choices').hidden = true;
            receive();
        }
    });
})(typeof self !== 'undefined' ? self : this);
