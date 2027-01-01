/* ============================================================
   CubingHQ — personal bests across every session
   ------------------------------------------------------------
   The timer's session stats are of one session. This is the record
   of an event over all of them: the best single, ao5, ao12 and ao100
   of every session of that event. An average is taken inside one
   session (five solves in a row), never across two, as csTimer
   does: a session is a sitting.

   The averages are the timer's own (cube-stats.js getAverage, on
   each window of the session), so a PB here is always a number the
   session stats also show. Worked out once per event and then kept
   up to date one solve at a time, so a solve stays instant even with
   tens of thousands of solves imported from csTimer.

   No DOM. Exposed as window.TimerPBs, and as a CommonJS module for
   the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const Stats = (typeof module !== 'undefined' && module.exports)
        ? require('./cube-stats.js')
        : root.CubeStats;

    const KINDS = [['single', 1], ['ao5', 5], ['ao12', 12], ['ao100', 100]];
    // 6x6, 7x7 and Clock have a mean of 3 where the others have an ao5; it
    // keeps the ao5's name in the records.
    const sizeOf = (kind, n, mo3) => (mo3 && kind === 'ao5' ? 3 : n);

    const better = (a, b) => a !== null && isFinite(a) && (b === null || a < b);

    /** The best average of n in a row in one list of solves (ms), or null. */
    function bestAverageIn(solves, n, mo3) {
        if (!solves || solves.length < n) return null;
        let best = null;
        for (let end = n; end <= solves.length; end++) {
            const a = Stats.getAverage(solves.slice(end - n, end), n, mo3);
            if (better(a, best)) best = a;
        }
        return best;
    }

    function bestSingleIn(solves) {
        const b = Stats.getBestSingle(solves || []);
        return b === null || !isFinite(b) ? null : b;
    }

    /**
     * The PBs of one event over the given sessions:
     *   { single, ao5, ao12, ao100 }   each ms, or null
     */
    function compute(sessions, event, mo3) {
        const out = { single: null, ao5: null, ao12: null, ao100: null };
        for (const s of sessions || []) {
            if (!s || s.event !== event || !Array.isArray(s.solves)) continue;
            const v = bestSingleIn(s.solves);
            if (better(v, out.single)) out.single = v;
            for (const [k, n] of KINDS.slice(1)) {
                const a = bestAverageIn(s.solves, sizeOf(k, n, mo3), mo3);
                if (better(a, out[k])) out[k] = a;
            }
        }
        return out;
    }

    /**
     * Where the record average of an event is: { session, end, size, value },
     * of the `size` solves of that session before `end`. Null without one.
     */
    function find(sessions, event, kind, mo3) {
        const size = sizeOf(kind, KINDS.find(k => k[0] === kind)[1], mo3);
        let best = null;
        for (const s of sessions || []) {
            if (!s || s.event !== event || !Array.isArray(s.solves)) continue;
            const at = Stats.getBestAverageAt(s.solves, size, mo3);
            if (at && better(at.value, best && best.value)) best = { session: s, size, ...at };
        }
        return best;
    }

    /**
     * After a solve was added at the end of `solves` (a session of the
     * event), what it improved: [{ kind, value, before }], only where
     * there was a record to beat (the first ao5 ever is not a PB yet).
     * `pbs` is updated in place.
     */
    function afterSolve(pbs, solves, mo3) {
        const gained = [];
        const last = solves[solves.length - 1];
        const ms = Stats.effectiveMs(last);
        const take = (kind, value) => {
            if (!better(value, pbs[kind])) return;
            if (pbs[kind] !== null) gained.push({ kind, value, before: pbs[kind] });
            pbs[kind] = value;
        };
        if (ms !== null && isFinite(ms)) take('single', ms);
        for (const [k, size] of KINDS.slice(1)) {
            const n = sizeOf(k, size, mo3);
            if (solves.length < n) continue;
            const a = Stats.getAverage(solves.slice(-n), n, mo3);
            if (a !== null && isFinite(a)) take(k, a);
        }
        return gained;
    }

    /** A cache of PBs per event, rebuilt when something other than a new solve changes. */
    function createCache(getSessions, isMo3) {
        let byEvent = {};
        return {
            get(event) {
                if (!byEvent[event]) byEvent[event] = compute(getSessions(), event, isMo3(event));
                return byEvent[event];
            },
            /** A solve was just added to this session: what it beat. */
            solveAdded(session) {
                const pbs = this.get(session.event);
                return afterSolve(pbs, session.solves, isMo3(session.event));
            },
            /** Where one of the averages is. Looked for when asked: it is rarely needed. */
            find(event, kind) { return find(getSessions(), event, kind, isMo3(event)); },
            /** A solve deleted or edited, a penalty changed, an import: start again. */
            invalidate() { byEvent = {}; },
        };
    }

    const api = { KINDS: KINDS.map(k => k[0]), compute, find, afterSolve, createCache, bestAverageIn };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TimerPBs = api;
})(typeof self !== 'undefined' ? self : this);
