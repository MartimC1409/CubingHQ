/* ============================================================
   CubingHQ — the times on the account
   ------------------------------------------------------------
   Signed in, the timer's sessions and the virtual cube's times are
   kept on the account too (api/auth/_sync.js), so they are the same
   on every device the person signs in on. Signed out, nothing leaves
   the browser, as before.

   How. The server keeps, per session, the solves in parts of a
   thousand and an index entry with a version (a fingerprint of the
   session's content). A sync:
     1. reads the index;
     2. for each session whose version changed since this device last
        saw it, fetches its parts and merges them into what is here;
     3. writes the sessions whose content here differs from what the
        account has: parts first, the index last, so another device
        never reads an index that points at parts not yet written.

   Merging is solve by solve, by id: everything either side has, an
   edit (+2, DNF, a corrected time) winning by when it was made, and
   what was deleted staying deleted: the ids of deleted solves travel
   with the session, and "clear session" travels as the moment it was
   done. A session deleted on one device is deleted on the others
   unless it changed there since, in which case it comes back.

   The marks on algorithm cases (alg-progress.js: known, learning, not
   learnt) go too, all together in one list: for each case the later
   mark wins, and a reset is a mark like any other. Nothing is ever
   taken as deleted because it is missing here.

   The theme and the accent colour (theme.js) follow the account as well,
   each on its own in the index: the later change wins. A choice from
   before they were dated does not replace one made on another device,
   and the first time an account is used in a browser, what the account
   has wins. "Only on this device" leaves that device out of it.

   It runs a few seconds after a change, when the page is put away,
   on load, and on "Sync now". Moves of virtual-cube solves (for the
   analysis) stay on the device that made them.

   The merge is pure and tested (scripts/test_sync.js, with a fake
   server and two devices). Exposed as window.ChqSync, and as a
   CommonJS module for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const CHUNK = 1000;
    const MAX_TOMB = 2000;
    const BATCH_BYTES = 700 * 1024;

    // ---- pure: fingerprints and merging ---------------------------------
    function hash(str) {
        let h = 5381;
        for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
        return (h >>> 0).toString(36);
    }

    const tsOf = (s, key) => Number(s[key]) || 0;

    /** What identifies a set of solves' content (not its moves). */
    function fingerprint(meta, solves, tsKey) {
        let edits = 0, times = 0;
        for (const s of solves) { edits += Number(s.editedAt) || 0; times += (Number(s.time) || 0) + (s.penalty === 'DNF' ? 7 : s.penalty === '+2' ? 3 : 0); }
        const last = solves.length ? solves[solves.length - 1].id : '';
        return hash([solves.length, last, edits, times, tsKey, meta.name || '', meta.event || '',
            (meta.deletedIds || []).length, meta.clearedAt || 0, meta.updatedAt || 0].join('|'));
    }

    /**
     * Two lists of solves → one: by id, the later edit winning (a tie keeps
     * the first, which is this device's and may carry the moves), without
     * what was deleted, oldest first. "Clear session" takes what was there
     * at that moment: a solve imported after it (addedAt) stays, however
     * long ago it was done.
     */
    function mergeSolves(a, b, deletedIds, clearedAt, tsKey) {
        const gone = new Set(deletedIds || []);
        const byId = new Map();
        for (const list of [a || [], b || []]) {
            for (const s of list) {
                if (!s || !s.id || gone.has(s.id)) continue;
                if (clearedAt && tsOf(s, tsKey) && Math.max(tsOf(s, tsKey), tsOf(s, 'addedAt')) <= clearedAt) continue;
                const have = byId.get(s.id);
                if (!have || (Number(s.editedAt) || 0) > (Number(have.editedAt) || 0)) byId.set(s.id, s);
            }
        }
        return [...byId.values()].sort((x, y) => (tsOf(x, tsKey) - tsOf(y, tsKey)) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    }

    const unionIds = (a, b) => [...new Set([...(a || []), ...(b || [])])].sort().slice(-MAX_TOMB);

    /** A session here and the account's → one. The name and event of the later edit. */
    function mergeSession(local, remote) {
        if (!local) return Object.assign({}, remote, { solves: mergeSolves([], remote.solves, remote.deletedIds, remote.clearedAt, 'timestamp') });
        const meta = (Number(remote.updatedAt) || 0) > (Number(local.updatedAt) || 0) ? remote : local;
        const deletedIds = unionIds(local.deletedIds, remote.deletedIds);
        const clearedAt = Math.max(Number(local.clearedAt) || 0, Number(remote.clearedAt) || 0);
        const out = Object.assign({}, local, {
            name: meta.name, event: meta.event, updatedAt: Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0),
            deletedIds, clearedAt,
            solves: mergeSolves(local.solves, remote.solves, deletedIds, clearedAt, 'timestamp'),
        });
        if (!out.updatedAt) delete out.updatedAt;
        if (!out.clearedAt) delete out.clearedAt;
        if (!out.deletedIds.length) delete out.deletedIds;
        if (remote.importKey && !out.importKey) out.importKey = remote.importKey;
        return out;
    }

    // The marks on algorithm cases: { k: case, s: status, c: when it changed }.
    // The same checks as the server's, or the two would never agree.
    const MARKS = ['new', 'learning', 'known'];
    const CASE = /^[^|]{1,20}\|[^|]{1,40}\|[^|]{1,60}$/;
    const markOk = m => !!m && CASE.test(m.k) && MARKS.includes(m.s);

    /**
     * Two lists of marks → one: the later one of each case. At the same
     * moment (marks from before they were dated have none), the one further
     * on, so both devices choose the same.
     */
    function mergeMarks(a, b) {
        const byCase = new Map();
        for (const m of [...a, ...b].filter(markOk)) {
            const have = byCase.get(m.k);
            if (!have || m.c > have.c || (m.c === have.c && MARKS.indexOf(m.s) > MARKS.indexOf(have.s))) byCase.set(m.k, { k: m.k, s: m.s, c: m.c });
        }
        return [...byCase.values()].sort((x, y) => (x.k < y.k ? -1 : 1));
    }
    const marksFp = list => hash(JSON.stringify(list.map(m => [m.k, m.s, m.c])));

    const timerFp = s => fingerprint(s, s.solves || [], 'timestamp');
    const stripTimer = s => {
        const o = { id: s.id, time: s.time };
        for (const k of ['penalty', 'scramble', 'event', 'timestamp', 'editedAt', 'addedAt', 'comment']) if (s[k] !== undefined && s[k] !== '') o[k] = s[k];
        return o;
    };
    const stripVcube = s => {
        const o = { id: s.id, time: s.time, at: s.at };
        for (const k of ['penalty', 'scramble', 'editedAt', 'moves', 'inspectionMs']) if (s[k] !== undefined && s[k] !== '') o[k] = s[k];
        return o;
    };
    const chunks = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

    /**
     * One sync. Every outside thing is passed in, so the tests run it
     * against a fake server and fake devices:
     *   api:    { index(), part(name), post({parts, index}) }
     *   timer:  { read() → {sessions, sessionOrder} | null, write(data) } | null
     *   vcube:  { read() → {solves, deleted, clearedAt} | null, write(data) } | null
     *   algs:   { read() → marks, write(marks) } | null
     *   prefs:  { read() → {name: {v, at}} | null (kept to this device), write(changes) } | null
     *   seen:   what this device last synced { timer: {sid: v}, vcube: v }
     * Returns { pulled, pushed }.
     */
    async function run({ api, timer, vcube, algs, prefs, seen }) {
        seen.timer = seen.timer || {};
        const index = (await api.index()) || {};
        const remoteT = index.timer || {};
        const pulled = {}, pushedT = {};
        let pulledV = null;
        let changedT = false;

        // 1. what changed elsewhere
        const before = timer ? timer.read() : null;
        if (before) {
            for (const [sid, r] of Object.entries(remoteT)) {
                if (!r || r.deleted) continue;
                const local = before.sessions[sid];
                // Nothing new from elsewhere (and if it is gone here, that
                // is a deletion to send, below, not a session to fetch).
                if (r.v === seen.timer[sid]) continue;
                if (local && r.v === timerFp(local)) { seen.timer[sid] = r.v; continue; }
                const solves = [];
                for (let i = 0; i < (r.chunks || 0); i++) solves.push(...((await api.part(`t_${sid}_${i}`)) || []));
                pulled[sid] = { id: sid, name: r.name, event: r.event, createdAt: r.createdAt, updatedAt: r.updatedAt, importKey: r.importKey, deletedIds: r.deletedIds, clearedAt: r.clearedAt, solves, v: r.v };
            }
        }
        const rv = index.vcube;
        let vcubeRemote = null;
        if (vcube && rv && !rv.deleted && rv.v !== seen.vcube) {
            const solves = [];
            for (let i = 0; i < (rv.chunks || 0); i++) solves.push(...((await api.part(`v_${i}`)) || []));
            vcubeRemote = { solves, deletedIds: rv.deletedIds || [], clearedAt: rv.clearedAt || 0, v: rv.v };
        }

        // The marks: compared with what is here, not with what was last seen,
        // so a browser that lost them gets them back.
        const ra = index.algs;
        let algsRemote = null;
        if (algs && ra && ra.v !== marksFp(mergeMarks(algs.read(), []))) {
            algsRemote = [];
            for (let i = 0; i < (ra.chunks || 0); i++) algsRemote.push(...((await api.part(`a_${i}`)) || []));
        }

        // 2. merge into what is here NOW (a solve made while the parts
        //    were downloading is not lost), and write it here at once.
        const parts = {}, idx = {};
        const pendingSeen = {};
        if (timer) {
            const data = timer.read();
            if (data) {
                for (const [sid, r] of Object.entries(remoteT)) {
                    if (!r || !r.deleted) continue;
                    const local = data.sessions[sid];
                    // Deleted elsewhere: here too, unless it changed here since.
                    if (local && seen.timer[sid] && timerFp(local) === seen.timer[sid]) {
                        delete data.sessions[sid];
                        data.sessionOrder = data.sessionOrder.filter(x => x !== sid);
                        changedT = true;
                    }
                    if (!data.sessions[sid]) delete seen.timer[sid];
                }
                for (const [sid, rs] of Object.entries(pulled)) {
                    data.sessions[sid] = mergeSession(data.sessions[sid], rs);
                    if (!data.sessionOrder.includes(sid)) data.sessionOrder.push(sid);
                    seen.timer[sid] = rs.v;
                    changedT = true;
                }
                // A new device starts with an empty session of its own; once
                // the account's sessions are here, it is not needed.
                if (Object.keys(pulled).length) {
                    for (const [sid, s] of Object.entries(data.sessions)) {
                        if (pulled[sid] || (s.solves || []).length || seen.timer[sid] || remoteT[sid]) continue;
                        delete data.sessions[sid];
                        data.sessionOrder = data.sessionOrder.filter(x => x !== sid);
                        changedT = true;
                    }
                }
                // Deleted here since the last sync: deleted on the account.
                for (const sid of Object.keys(seen.timer)) {
                    if (data.sessions[sid]) continue;
                    const r = remoteT[sid];
                    if (r && !r.deleted) {
                        idx[`timer/${sid}`] = { deleted: Date.now(), v: 'deleted' };
                        for (let i = 0; i < (r.chunks || 0); i++) parts[`t_${sid}_${i}`] = null;
                    }
                    delete seen.timer[sid];
                }
                // What the account does not have yet.
                for (const [sid, s] of Object.entries(data.sessions)) {
                    const v = timerFp(s);
                    const r = remoteT[sid];
                    if (r && !r.deleted && r.v === v) { seen.timer[sid] = v; continue; }
                    // A session goes to the account with its first solve.
                    if (!(s.solves || []).length && !r && !seen.timer[sid]) continue;
                    const cs = chunks((s.solves || []).map(stripTimer), CHUNK);
                    cs.forEach((c, i) => { parts[`t_${sid}_${i}`] = c; });
                    for (let i = cs.length; i < ((r && r.chunks) || 0); i++) parts[`t_${sid}_${i}`] = null;
                    idx[`timer/${sid}`] = {
                        v, name: s.name || '', event: s.event || '333', createdAt: s.createdAt || 0, updatedAt: s.updatedAt || 0,
                        importKey: s.importKey || undefined, chunks: cs.length, count: (s.solves || []).length,
                        deletedIds: s.deletedIds || [], clearedAt: s.clearedAt || 0,
                    };
                    pendingSeen[sid] = v;
                    pushedT[sid] = true;
                }
                if (JSON.stringify(index.order || []) !== JSON.stringify(data.sessionOrder)) idx.order = data.sessionOrder.slice();
                if (changedT) timer.write(data);
            }
        }
        let pendingV = null;
        if (vcube) {
            const here = vcube.read();
            if (here) {
                let merged = here;
                if (vcubeRemote) {
                    const deleted = unionIds(here.deleted, vcubeRemote.deletedIds);
                    const clearedAt = Math.max(here.clearedAt || 0, vcubeRemote.clearedAt || 0);
                    merged = { solves: mergeSolves(here.solves, vcubeRemote.solves, deleted, clearedAt, 'at'), deleted, clearedAt };
                    vcube.write(merged);
                    seen.vcube = vcubeRemote.v;
                    pulledV = true;
                }
                const meta = { deletedIds: merged.deleted, clearedAt: merged.clearedAt };
                const v = fingerprint(meta, merged.solves, 'at');
                if (!(rv && rv.v === v)) {
                    const cs = chunks(merged.solves.map(stripVcube), CHUNK);
                    cs.forEach((c, i) => { parts[`v_${i}`] = c; });
                    for (let i = cs.length; i < ((rv && rv.chunks) || 0); i++) parts[`v_${i}`] = null;
                    idx.vcube = { v, chunks: cs.length, count: merged.solves.length, deletedIds: merged.deleted || [], clearedAt: merged.clearedAt || 0 };
                    pendingV = v;
                } else seen.vcube = v;
            }
        }

        let pushedA = false;
        if (algs) {
            const here = mergeMarks(algs.read(), []);
            const merged = algsRemote ? mergeMarks(here, algsRemote) : here;
            const v = marksFp(merged);
            if (v !== marksFp(here)) algs.write(merged);
            if (ra ? ra.v !== v : merged.length) {
                const cs = chunks(merged, CHUNK);
                cs.forEach((c, i) => { parts[`a_${i}`] = c; });
                for (let i = cs.length; i < ((ra && ra.chunks) || 0); i++) parts[`a_${i}`] = null;
                idx.algs = { v, chunks: cs.length, count: merged.length };
                pushedA = true;
            }
        }

        const chosen = prefs ? prefs.read() : null;
        if (chosen) {
            const remote = index.prefs || {}, take = {};
            for (const [name, p] of Object.entries(chosen)) {
                const r = remote[name];
                // A date from before this account was used here is not its.
                const at = r && !seen.prefs && p.at > 0 ? -1 : p.at;
                if (r && (r.at > at || (r.at === at && at > 0 && r.v !== p.v))) take[name] = r;
                else if (p.v && (!r || at > r.at)) idx[`prefs/${name}`] = { v: p.v, at: Math.max(0, p.at) };
            }
            if (Object.keys(take).length) prefs.write(take);
            seen.prefs = true;
        }

        // 3. write: parts in batches, the index with the last one.
        const names = Object.keys(parts);
        if (names.length || Object.keys(idx).length) {
            let batch = {}, size = 0;
            for (const name of names) {
                const bytes = JSON.stringify(parts[name]).length + name.length + 8;
                if (size && size + bytes > BATCH_BYTES) { await api.post({ parts: batch }); batch = {}; size = 0; }
                batch[name] = parts[name];
                size += bytes;
            }
            await api.post({ parts: batch, index: idx });
            Object.assign(seen.timer, pendingSeen);
            if (pendingV) seen.vcube = pendingV;
        }
        return { pulled: Object.keys(pulled).length + (pulledV ? 1 : 0) + (algsRemote ? 1 : 0), pushed: Object.keys(pushedT).length + (pendingV ? 1 : 0) + (pushedA ? 1 : 0) };
    }

    const api = { run, mergeSolves, mergeSession, fingerprint, timerFp, CHUNK };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    // /move.html only needs the merging (move.js), not a sync of its own.
    if (document.documentElement.hasAttribute('data-no-sync')) { root.ChqSync = api; return; }

    // ======================================================================
    // The page
    // ======================================================================
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const TOKEN_KEY = 'chq_auth_token';
    const WCA_KEY = 'wca_access_token';
    const SEEN_KEY = 'chq_sync_seen';
    const TIMER_KEY = 'cstimer_data_v2';
    const $ = id => document.getElementById(id);

    const st = { busy: false, again: false, timerId: 0, status: 'idle', at: 0, error: '' };

    function token() {
        let t = null;
        try { t = localStorage.getItem(TOKEN_KEY); } catch (e) { /* private mode */ }
        if (t) {
            try {
                const claims = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                if (claims && claims.exp > Date.now()) return { token: t, uid: claims.uid };
            } catch (e) { /* not ours */ }
        }
        try { t = localStorage.getItem(WCA_KEY); } catch (e) { t = null; }
        return t ? { token: t, uid: 'wca:' + hash(t) } : null;
    }
    function signedIn() { return !!token(); }

    function loadSeen(uid) {
        try {
            const all = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
            // Another account on this browser starts from nothing.
            return all.uid === uid ? all : { uid, timer: {} };
        } catch (e) { return { uid, timer: {} }; }
    }
    function saveSeen(seen) { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) { /* full */ } }

    function http(tok) {
        const call = async (method, query, body) => {
            const res = await fetch('/api/auth/sync' + (query || ''), {
                method,
                headers: Object.assign({ Authorization: `Bearer ${tok}` }, body ? { 'Content-Type': 'application/json' } : {}),
                body: body ? JSON.stringify(body) : undefined,
            });
            let json = null;
            try { json = await res.json(); } catch (e) { /* none */ }
            if (!res.ok) { const e = new Error((json && json.error && json.error.message) || `HTTP ${res.status}`); e.status = res.status; throw e; }
            return json;
        };
        return {
            index: async () => (await call('GET')).index,
            part: async (name) => (await call('GET', '?part=' + encodeURIComponent(name))).part,
            post: async (body) => call('POST', '', body),
        };
    }

    // The timer: through TimerModule when it is running on this page, else
    // straight from its storage.
    function timerIO() {
        const TM = root.TimerModule;
        if (TM && TM.state && TM.state.loaded && TM.getSyncData) {
            return { read: () => TM.getSyncData(), write: (d) => TM.applySyncData(d) };
        }
        return {
            read: () => {
                try {
                    const d = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
                    return d && d.sessions ? { sessions: d.sessions, sessionOrder: d.sessionOrder || Object.keys(d.sessions) } : { sessions: {}, sessionOrder: [] };
                } catch (e) { return null; }
            },
            write: (d) => {
                try {
                    const cur = JSON.parse(localStorage.getItem(TIMER_KEY) || '{}') || {};
                    cur.sessions = d.sessions;
                    cur.sessionOrder = d.sessionOrder;
                    if (!cur.activeSession || !d.sessions[cur.activeSession]) cur.activeSession = d.sessionOrder[0] || null;
                    localStorage.setItem(TIMER_KEY, JSON.stringify(cur));
                } catch (e) { /* full */ }
            },
        };
    }
    function vcubeIO() {
        const VT = root.VCubeTimes;
        if (VT && VT.store) {
            return {
                read: () => VT.store.snapshot(),
                write: (d) => { VT.store.replace({ solves: d.solves, deleted: d.deleted, clearedAt: d.clearedAt }); root.dispatchEvent(new CustomEvent('vcube-times-synced')); },
            };
        }
        return null;
    }

    // Only the pages with the algorithms have them (not timer.html).
    function algsIO() {
        const P = root.AlgProgress;
        return P ? { read: () => P.marks(), write: list => P.applyMarks(list) } : null;
    }

    function prefsIO() { return root.AppTheme ? root.AppTheme.prefs : null; }

    async function sync() {
        const who = token();
        if (!who) { setStatus('signedOut'); return; }
        if (st.busy) { st.again = true; return; }
        const TM = root.TimerModule;
        if (TM && TM.isBusy && TM.isBusy()) { schedule(4000); return; }     // not in the middle of a solve
        st.busy = true;
        setStatus('syncing');
        const seen = loadSeen(who.uid);
        try {
            await run({ api: http(who.token), timer: timerIO(), vcube: vcubeIO(), algs: algsIO(), prefs: prefsIO(), seen });
            saveSeen(seen);
            st.at = Date.now();
            setStatus('synced');
        } catch (e) {
            st.error = e && e.status === 401 ? 'signin' : e && e.status === 503 ? 'unavailable' : 'failed';
            setStatus('error');
        } finally {
            st.busy = false;
            if (st.again) { st.again = false; schedule(1500); }
        }
    }

    // The earliest pending sync wins: a save right after load must not
    // push the first sync (the one that brings the account's times) back.
    function schedule(ms) {
        const due = Date.now() + ms;
        if (st.timerId && st.dueAt <= due) return;
        clearTimeout(st.timerId);
        st.dueAt = due;
        st.timerId = setTimeout(() => { st.timerId = 0; sync(); }, ms);
    }

    function setStatus(s) { st.status = s; render(); }
    function render() {
        const el = $('cs-sync-status');
        const text = {
            signedOut: T('sync.signedOut', 'Kept on this device. Sign in to keep your times on your account too, and see them on your other devices.'),
            idle: T('sync.on', 'Kept on this device and on your account.'),
            syncing: T('sync.syncing', 'Syncing with your account…'),
            synced: T('sync.synced', 'Kept on this device and on your account · synced at {t}').replace('{t}', new Date(st.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
            error: st.error === 'signin' ? T('sync.signin', 'Sign in again to keep syncing. Your times are safe on this device.')
                : st.error === 'unavailable' ? T('sync.unavailable', 'Your account cannot be reached just now. Your times are safe on this device.')
                    : T('sync.failed', 'Could not sync just now; it will try again.'),
        }[st.status] || '';
        if (el) { el.textContent = text; el.dataset.state = st.status; }
        const btn = $('cs-sync-now');
        if (btn) { btn.hidden = st.status === 'signedOut'; btn.disabled = st.status === 'syncing'; }
        root.dispatchEvent(new CustomEvent('chq-sync-status', { detail: { status: st.status, signedIn: st.status !== 'signedOut' } }));
    }

    document.addEventListener('app-language-changed', render);
    document.addEventListener('DOMContentLoaded', () => {
        render();
        setStatus(signedIn() ? 'idle' : 'signedOut');
        if (signedIn()) schedule(1500);
        const btn = $('cs-sync-now');
        if (btn) btn.addEventListener('click', () => sync());
    });
    // A change here: sync a few seconds later (one sync for a burst).
    document.addEventListener('cs-timer-saved', () => { if (signedIn()) schedule(5000); });
    root.addEventListener('vcube-times-changed', () => { if (signedIn()) schedule(5000); });
    root.addEventListener('alg-progress-changed', (e) => { if (e.detail && e.detail.marks && signedIn()) schedule(5000); });
    // Back from "Only on this device": the account's look, without the wait.
    document.addEventListener('app-prefs-changed', (e) => { if (signedIn()) schedule(e.detail.joined ? 200 : 5000); });
    // Put away: sync now, it may be a while.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && signedIn() && st.timerId) sync(); });
    // Signed in or out in another tab, or here (app.js writes the token).
    root.addEventListener('storage', (e) => { if (e.key === TOKEN_KEY || e.key === WCA_KEY) { setStatus(signedIn() ? 'idle' : 'signedOut'); if (signedIn()) schedule(500); } });
    root.addEventListener('focus', () => { if (signedIn() && st.status === 'signedOut') { setStatus('idle'); schedule(500); } });

    root.ChqSync = Object.assign({}, api, { sync, signedIn, status: () => st.status });
})(typeof self !== 'undefined' ? self : this);
