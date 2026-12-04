/* ============================================================
   CubingHQ — progress on algorithm cases
   ------------------------------------------------------------
   Remembers, per case, whether the visitor knows it, is learning
   it, or has not started, plus their last few trainer times. The
   algorithm browser shows it ("OLL: 34/57 known") and the trainer
   uses it to deal the weak cases more often.

   Everything stays in this browser's localStorage, like the timer's
   sessions. Nothing is sent anywhere.

   A case is identified by event, set and name — "3x3|OLL|OLL 21".
   Names are unique inside a set (scripts/test_alg_progress.js checks
   it), and the key does not depend on the subgroup a set is split
   into on screen, so ZBLL U 1 is the same case whether it is opened
   from "U" or from "All".

   Exposes window.AlgProgress (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    const STORAGE_KEY = 'cubinghq_alg_progress_v1';
    const STATUSES = ['new', 'learning', 'known'];
    const KEEP_TIMES = 10;      // trainer times kept per case
    const RECENT = 5;           // ...of which the average uses the last five
    const MAX_MS = 10 * 60 * 1000;

    // How often each status is dealt, before speed is taken into account.
    // A case being learnt comes up most; a known one still comes up, so it
    // is not forgotten.
    const BASE_WEIGHT = { new: 3, learning: 4, known: 1 };

    function memoryStorage() {
        const m = new Map();
        return {
            getItem: k => (m.has(k) ? m.get(k) : null),
            setItem: (k, v) => { m.set(k, String(v)); },
            removeItem: k => { m.delete(k); },
        };
    }

    function create(storage) {
        let store = storage || null;
        if (!store) {
            try { store = root.localStorage; store.getItem(STORAGE_KEY); } catch (e) { store = null; }
        }
        if (!store) store = memoryStorage();

        let data = null;

        function blank() { return { v: 1, cases: {}, prefs: {} }; }

        function load() {
            if (data) return data;
            let parsed = null;
            try { parsed = JSON.parse(store.getItem(STORAGE_KEY) || 'null'); } catch (e) { parsed = null; }
            data = blank();
            if (parsed && typeof parsed === 'object' && parsed.v === 1) {
                if (parsed.cases && typeof parsed.cases === 'object') {
                    for (const [k, e] of Object.entries(parsed.cases)) {
                        const clean = sanitise(e);
                        if (clean) data.cases[k] = clean;
                    }
                }
                if (parsed.prefs && typeof parsed.prefs === 'object') data.prefs = Object.assign({}, parsed.prefs);
            }
            return data;
        }

        function sanitise(e) {
            if (!e || typeof e !== 'object') return null;
            const out = {};
            if (e.s === 'learning' || e.s === 'known') out.s = e.s;
            if (Array.isArray(e.t)) {
                const t = e.t.filter(x => Number.isFinite(x) && x > 0 && x <= MAX_MS).slice(-KEEP_TIMES);
                if (t.length) out.t = t;
            }
            if (Number.isFinite(e.n) && e.n > 0) out.n = Math.floor(e.n);
            if (Number.isFinite(e.p) && e.p > 0) out.p = e.p;
            return Object.keys(out).length ? out : null;
        }

        function save() {
            try { store.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* full or blocked: keep it for this visit */ }
            if (root && typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
                try { root.dispatchEvent(new root.CustomEvent('alg-progress-changed')); } catch (e) { /* no DOM */ }
            }
        }

        function entry(k) { return load().cases[k] || null; }

        function tidy(k) {
            const e = data.cases[k];
            if (e && !e.s && !e.t && !e.n) delete data.cases[k];
        }

        function key(event, set, name) {
            return `${event}|${set}|${name}`;
        }

        function status(k) {
            const e = entry(k);
            return (e && e.s) || 'new';
        }

        function setStatus(k, s) {
            if (STATUSES.indexOf(s) < 0) return status(k);
            load();
            const e = data.cases[k] || (data.cases[k] = {});
            if (s === 'new') delete e.s; else e.s = s;
            tidy(k);
            save();
            return s;
        }

        /** new → learning → known → new */
        function cycle(k) {
            const next = STATUSES[(STATUSES.indexOf(status(k)) + 1) % STATUSES.length];
            return setStatus(k, next);
        }

        /** One trainer time for a case. Returns false for a time that cannot be real. */
        function record(k, ms, now) {
            if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_MS) return false;
            load();
            const e = data.cases[k] || (data.cases[k] = {});
            e.t = (e.t || []).concat(Math.round(ms)).slice(-KEEP_TIMES);
            e.n = (e.n || 0) + 1;
            e.p = Number.isFinite(now) ? now : Date.now();
            save();
            return true;
        }

        function stats(k) {
            const e = entry(k) || {};
            const t = e.t || [];
            const recent = t.slice(-RECENT);
            return {
                status: e.s || 'new',
                count: e.n || 0,
                average: recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null,
                best: t.length ? Math.min.apply(null, t) : null,
                last: e.p || null,
            };
        }

        function summary(keys) {
            const out = { total: 0, new: 0, learning: 0, known: 0 };
            for (const k of keys) {
                out.total++;
                out[status(k)]++;
            }
            return out;
        }

        /** Forget status and times for these cases (one set's "reset"). */
        function reset(keys) {
            load();
            let n = 0;
            for (const k of keys) if (data.cases[k]) { delete data.cases[k]; n++; }
            if (n) save();
            return n;
        }

        function pref(name, fallback) {
            const p = load().prefs;
            return Object.prototype.hasOwnProperty.call(p, name) ? p[name] : fallback;
        }

        function setPref(name, value) {
            load().prefs[name] = value;
            save();
        }

        /* Weights for dealing cases in the trainer. A case's weight is its
           status weight, times how slow it is against the other cases being
           practised (its recent average over their median, between 0.5 and
           2.5), times 1.5 if it has never been timed. */
        function weights(keys) {
            const avgs = keys.map(k => stats(k).average);
            const known = avgs.filter(a => a !== null).sort((a, b) => a - b);
            const median = known.length ? known[Math.floor((known.length - 1) / 2)] : null;
            return keys.map((k, i) => {
                const st = stats(k);
                let w = BASE_WEIGHT[st.status];
                if (avgs[i] !== null && median) w *= Math.min(2.5, Math.max(0.5, avgs[i] / median));
                if (!st.count) w *= 1.5;
                return w;
            });
        }

        /**
         * The next case to deal. With `weighted` false every case is equally
         * likely, as the trainer always did. The case just dealt is not dealt
         * again straight away unless it is the only one.
         */
        function pick(keys, opts) {
            const o = opts || {};
            const rng = typeof o.rng === 'function' ? o.rng : Math.random;
            if (!keys.length) return -1;
            if (keys.length === 1) return 0;
            const w = o.weighted === false ? keys.map(() => 1) : weights(keys);
            if (o.avoid !== undefined && o.avoid !== null) {
                const j = keys.indexOf(o.avoid);
                if (j >= 0) w[j] = 0;
            }
            const total = w.reduce((a, b) => a + b, 0);
            if (!(total > 0)) return Math.floor(rng() * keys.length);
            let r = rng() * total;
            for (let i = 0; i < w.length; i++) {
                r -= w[i];
                if (r < 0) return i;
            }
            return w.length - 1;
        }

        /** Drop the cached copy (another tab wrote to storage). */
        function reload() { data = null; }

        return { STATUSES, STORAGE_KEY, key, status, setStatus, cycle, record, stats, summary, reset, pref, setPref, weights, pick, reload };
    }

    const api = create();
    api.create = create;
    if (root && typeof root.addEventListener === 'function') {
        root.addEventListener('storage', e => { if (!e || e.key === STORAGE_KEY) api.reload(); });
    }
    root.AlgProgress = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
