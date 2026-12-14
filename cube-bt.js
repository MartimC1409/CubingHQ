/* ============================================================
   CubingHQ — smart cube for the trainers (Bluetooth)
   ------------------------------------------------------------
   One connection that any trainer can listen to (window.CubeBT),
   on top of cubing.js `cubing/bluetooth` (GAN, GoCube / Rubik's
   Connected, Giiker…), the same library the timer's smartcube.js
   loads. If the timer already holds a cube, that one is reused:
   no second pairing.

   Where it works: Web Bluetooth, so Chrome / Edge / Opera on
   Windows, macOS, ChromeOS and Android, over HTTPS. On iPhone and
   iPad no browser has Web Bluetooth (Apple's WebKit rule), so the
   page is opened in a Web Bluetooth browser such as Bluefy.
   platform() says which case this is, for the help text.

   Tracker (pure, no DOM; checked by scripts/test_trainers.js):
   follows the physical cube on the zb-core model from solved, in
   the cube's own centre frame (U white, F green), so holding it any
   way is fine. Given the setup of a case (moves as held, yellow on
   top), it says when the case is set up, when the solve starts (the
   first move after) and when the cube is solved again.
   ============================================================ */
(function (root) {
    'use strict';
    const Core = root.ZBCore || (typeof require === 'function' ? require('./zb-core.js') : null);
    if (!Core) return;

    // ---- the model side ---------------------------------------------------------------
    const clone = st => st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
    const wcaSolved = () => Core.apply(Core.solved(), 'z2');
    const ROTS = [];
    ['', 'x', 'x2', "x'", 'z', "z'"].forEach(a => ['', 'y', 'y2', "y'"].forEach(b => ROTS.push(`${a} ${b}`.trim())));
    const centre = (st, n) => { const s = st.find(x => x.p.join() === n.join() && x.n.join() === n.join()); return s && s.c; };
    /** The same cube turned so that white is up and green in front (the cube's centre frame). */
    function normalise(st) {
        for (const r of ROTS) {
            const s = r ? Core.apply(clone(st), r) : clone(st);
            if (centre(s, [0, 1, 0]) === 'W' && centre(s, [0, 0, 1]) === 'G') return s;
        }
        return st;
    }
    const keyOf = st => st.map(s => s.p.join() + '/' + s.n.join() + s.c).sort().join(';');
    function isSolved(st) {
        const face = {};
        for (const s of st) { const k = s.n.join(); if (face[k] && face[k] !== s.c) return false; face[k] = s.c; }
        return true;
    }

    /** Smart cubes send quarter (or half) face turns; anything else is ignored. */
    const MOVE = /^[URFDLB](2|')?$/;

    class Tracker {
        /** setup: moves as held with yellow on top and green in front ('' = just solve). */
        constructor(setup) {
            this.phys = wcaSolved();
            this.setTarget(setup || '');
        }
        setTarget(setup) {
            this.setup = setup;
            let toks = [];
            try { toks = Core.parse(setup).map(([f, q]) => f + (q === 2 ? '2' : q === -1 ? "'" : '')); } catch (e) { toks = []; }
            this.tokens = toks;
            const st = Core.apply(wcaSolved(), 'z2');
            this.prefix = [keyOf(normalise(st))];
            toks.forEach(t => { Core.apply(st, t); this.prefix.push(keyOf(normalise(st))); });
            this.target = this.prefix[this.prefix.length - 1];
            this.progress = 0;
            this.solveMoves = 0;
            this.phase = toks.length ? 'setup' : 'ready';
            this.sync();
        }
        sync() {
            if (this.phase !== 'setup') return;
            const k = keyOf(this.phys);
            const i = this.prefix.lastIndexOf(k);
            if (i >= 0) this.progress = i;
            if (k === this.target) this.phase = 'ready';
        }
        /** The cube says it is solved now (re-sync). */
        markSolved() { this.phys = wcaSolved(); this.setTarget(this.setup); }
        /** One move from the cube → 'setup' | 'ready' | 'start' | 'move' | 'solved' | 'ignored'. */
        feed(move) {
            const m = String(move || '').trim();
            if (!MOVE.test(m)) return 'ignored';
            Core.apply(this.phys, m);
            if (this.phase === 'setup') { this.sync(); return this.phase === 'ready' ? 'ready' : 'setup'; }
            if (this.phase === 'ready') {
                this.phase = 'solving'; this.solveMoves = 1;
                if (isSolved(this.phys)) { this.phase = 'done'; return 'solved'; }
                return 'start';
            }
            if (this.phase === 'solving') {
                this.solveMoves++;
                if (isSolved(this.phys)) { this.phase = 'done'; return 'solved'; }
                return 'move';
            }
            return 'move';
        }
        solved() { return isSolved(this.phys); }
    }

    // ---- the browser side ---------------------------------------------------------------
    /** 'ios' | 'android' | 'desktop', whether this browser has Web Bluetooth, and a secure page. */
    function platform(nav) {
        const n = nav || (typeof navigator !== 'undefined' ? navigator : {});
        const ua = n.userAgent || '';
        const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints || 0) > 1);
        const android = /Android/.test(ua);
        return {
            os: ios ? 'ios' : android ? 'android' : 'desktop',
            bluetooth: !!(n.bluetooth),
            secure: typeof root.isSecureContext === 'boolean' ? root.isSecureContext : true,
            bluefy: /Bluefy/i.test(ua),
        };
    }

    const CDNS = [
        'https://cdn.cubing.net/v0/js/cubing/bluetooth',
        'https://cdn.jsdelivr.net/npm/cubing@0/bluetooth/+esm',
        'https://esm.sh/cubing@0/bluetooth',
    ];
    const S = { mod: null, puzzle: null, shared: false, connecting: false, name: '', battery: null, moves: new Set(), status: new Set(), unhook: null };
    const emitStatus = () => S.status.forEach(fn => { try { fn(state()); } catch (e) { /* listener */ } });
    const emitMove = m => S.moves.forEach(fn => { try { fn(m); } catch (e) { console.warn('[CubeBT] listener', e); } });
    function state() { return { connected: !!S.puzzle, connecting: S.connecting, name: S.name, battery: S.battery, shared: S.shared }; }

    async function importFirst() {
        let last = null;
        for (const url of CDNS) { try { return await import(url); } catch (e) { last = e; } }
        throw last || new Error('cubing/bluetooth not reachable');
    }
    function hook(puzzle) {
        const fn = e => { const leaf = e && e.latestAlgLeaf; if (leaf) emitMove(leaf.toString()); };
        puzzle.addAlgLeafListener(fn);
        S.unhook = () => { try { puzzle.removeAlgLeafListener && puzzle.removeAlgLeafListener(fn); } catch (e) { /* old cubing.js */ } };
        try { if (typeof puzzle.name === 'function') S.name = puzzle.name() || ''; } catch (e) { S.name = ''; }
    }

    /** Pair a cube (or take the timer's). Throws { code: 'unsupported' | 'cancelled' | 'failed' }. */
    async function connect() {
        if (S.puzzle || S.connecting) return state();
        const timer = root.SmartCube && root.SmartCube.state && root.SmartCube.state.puzzle;
        if (timer) { S.puzzle = timer; S.shared = true; hook(timer); emitStatus(); return state(); }
        if (typeof navigator === 'undefined' || !navigator.bluetooth) { const e = new Error('unsupported'); e.code = 'unsupported'; throw e; }
        S.connecting = true; emitStatus();
        try {
            if (!S.mod) S.mod = await importFirst();
            const puzzle = await S.mod.connectSmartPuzzle();
            S.puzzle = puzzle; S.shared = false;
            hook(puzzle);
            try { if (typeof puzzle.getBattery === 'function') S.battery = await puzzle.getBattery(); } catch (e) { /* not every cube */ }
            if (typeof puzzle.addEventListener === 'function') {
                try { puzzle.addEventListener('disconnect', () => { S.puzzle = null; emitStatus(); }); } catch (e) { /* no event */ }
            }
            return state();
        } catch (e) {
            const err = new Error(e && e.message || 'failed');
            err.code = e && e.name === 'NotFoundError' ? 'cancelled' : 'failed';
            throw err;
        } finally { S.connecting = false; emitStatus(); }
    }
    function disconnect() {
        if (S.unhook) S.unhook();
        if (S.puzzle && !S.shared) { try { S.puzzle.disconnect(); } catch (e) { /* gone */ } }
        S.puzzle = null; S.shared = false; S.name = ''; S.battery = null; S.unhook = null;
        emitStatus();
    }
    /** Listen to moves ('R', "U'", 'F2'…). Returns the function that stops listening. */
    function onMove(fn) { S.moves.add(fn); return () => S.moves.delete(fn); }
    function onStatus(fn) { S.status.add(fn); return () => S.status.delete(fn); }

    const api = { Tracker, platform, normalise, isSolved, keyOf, connect, disconnect, onMove, onStatus, state, _emit: emitMove };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.CubeBT = api;
})(typeof window !== 'undefined' ? window : globalThis);
