/* ============================================================
   CubingHQ — "my algorithm", for every 3x3 and 2x2 set
   ------------------------------------------------------------
   One place that knows which algorithm the visitor uses for a case.
   The Algorithms page and the trainers ask it; the Learn ZB page kept
   its own for the 472 ZBLL, so those are read from and written to
   where that page keeps them.

   An algorithm is only used if it solves its case on the cube model
   (zb-core.js), after any AUF. What "solves" means depends on the set:
   OLL leaves the top yellow, COLL the corners done, F2L the first two
   layers, the 2x2 sets the corners, the rest the whole cube.

   Everything stays in this browser. Exposes window.MyAlgs.
   ============================================================ */
(function (root) {
    'use strict';
    const Core = root.ZBCore || (typeof require === 'function' ? require('./zb-core.js') : null);
    if (!Core) return;
    const KEY = 'cubinghq_my_algs_v1';
    const ZB_KEY = 'cubinghq_zb_v1';
    const MAX = 200;
    const SETS = { '3x3': ['F2L', 'OLL', 'PLL', 'COLL', 'ZBLL'], '2x2': null };

    const read = k => { try { return JSON.parse(root.localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } };
    const write = (k, v) => { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full or private */ } };
    const id = (event, set, name) => `${event}|${set}|${name}`;

    /** Can this set have the visitor's own algorithms (is there a model to check them on)? */
    function supports(event, set) { return event in SETS && (!SETS[event] || SETS[event].includes(set)); }

    // ---- does it solve the case? -------------------------------------------------------
    const clone = st => st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
    const AUF = ['', 'U', 'U2', "U'"];
    const TURNS = ['', 'x', 'x2', "x'", 'z', "z'"];
    const isCorner = s => s.p.every(v => v !== 0);
    /** Every face one colour, looking only at the stickers `keep` lets through. */
    function uniform(st, keep) {
        const face = {};
        return st.every(s => { if (!keep(s)) return true; const k = s.n.join(); if (face[k] === undefined) face[k] = s.c; return face[k] === s.c; });
    }
    /** Yellow centre back on top, for algorithms that end with the cube turned. */
    function upright(st) {
        for (const r of TURNS) {
            const c = r ? Core.apply(clone(st), r) : st;
            if (c.some(s => s.c === 'Y' && s.p.join() === '0,1,0' && s.n[1] === 1)) return c;
        }
        return st;
    }
    function goalMet(event, set, st) {
        if (event === '2x2') return AUF.some(a => uniform(a ? Core.apply(clone(st), a) : st, isCorner));
        const c = upright(st);
        if (!Core.f2lSolved(c)) return false;
        if (set === 'F2L') return true;
        const topDone = c.every(s => !(s.p[1] === 1 && s.n[1] === 1) || s.c === 'Y');
        if (set === 'OLL') return topDone;
        if (set === 'COLL') return topDone && AUF.some(a => uniform(a ? Core.apply(clone(c), a) : c, s => isCorner(s) || s.p[1] !== 1));
        return AUF.some(a => uniform(a ? Core.apply(clone(c), a) : c, () => true));
    }
    /** Does `alg` solve the case that `caseAlg` solves? */
    function solves(event, set, caseAlg, alg) {
        let start;
        try { Core.parse(alg); start = Core.caseState(caseAlg); } catch (e) { return false; }
        if (!Core.parse(alg).length) return false;
        return AUF.some(a => goalMet(event, set, Core.apply(a ? Core.apply(clone(start), a) : clone(start), alg)));
    }

    // ---- storage -------------------------------------------------------------------------
    function get(event, set, name) {
        if (event === '3x3' && set === 'ZBLL') {
            const m = (read(ZB_KEY).mine || {})[name];
            return m && m.ok && m.alg ? m.alg : '';
        }
        return read(KEY)[id(event, set, name)] || '';
    }
    /** Keep `alg` for a case ('' goes back to the site's). → 'ok' | 'bad' | 'cleared' */
    function set(event, setName, item, alg) {
        const a = String(alg || '').replace(/[’‘`´]/g, "'").trim().slice(0, MAX);
        if (a && !solves(event, setName, item.siteAlg || item.alg, a)) return 'bad';
        if (event === '3x3' && setName === 'ZBLL') {
            const s = read(ZB_KEY);
            s.mine = s.mine || {};
            s.mine[item.name] = Object.assign({}, s.mine[item.name], { alg: a, ok: !!a });
            write(ZB_KEY, s);
        } else {
            const all = read(KEY);
            if (a) all[id(event, setName, item.name)] = a; else delete all[id(event, setName, item.name)];
            write(KEY, all);
        }
        try { root.dispatchEvent(new root.CustomEvent('my-algs-changed')); } catch (e) { /* no DOM */ }
        return a ? 'ok' : 'cleared';
    }
    const algFor = (event, setName, item) => get(event, setName, item.name) || item.siteAlg || item.alg;

    /** The cases of a trainer set with the visitor's algorithms in place; the site's stays in `siteAlg`. */
    function applyTo(sets) {
        sets.forEach(s => {
            if (!supports(s.event, s.set)) return;
            s.cases.forEach(c => { c.siteAlg = c.siteAlg || c.alg; c.alg = algFor(s.event, s.set, c); c.mine = c.alg !== c.siteAlg; });
        });
        return sets;
    }

    const api = { supports, solves, goalMet, get, set, algFor, applyTo };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.MyAlgs = api;
})(typeof window !== 'undefined' ? window : globalThis);
