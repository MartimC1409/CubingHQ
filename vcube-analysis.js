/* ============================================================
   CubingHQ — analysis of a solve on the virtual cube
   ------------------------------------------------------------
   Pure logic, no DOM: vcube-replay.js shows it, and
   scripts/test_vcube_analysis.js checks it.

   A solve is its scramble and every move with the time it was made
   ("R@0 U'@412 ..."). Replaying it on the model, the CFOP milestones
   are found from the cube itself, not from move counts:

     cross   the four edges of one colour solved (any colour: the cross
             is found, not assumed white);
     F2L 1-4 each time one more corner-edge pair of that colour sits
             solved, with the cross still in place;
     OLL     the last layer's colour all on its face;
     PLL     solved.

   Everything is relative to the centres, so turning the whole cube
   (x, y, z) or a slice (M, E, S) is understood.

   For each phase: its time, the pause before its first move (the time
   spent looking for what to do: recognition) and the rest (doing it:
   execution), its moves and turns per second. Then a few tips, as
   keys and numbers for the page to put into words.
   ============================================================ */
(function (root) {
    'use strict';

    const Model = (typeof module !== 'undefined' && module.exports)
        ? require('./vcube-model.js')
        : root.VCubeModel;

    const COLOUR_DIR = {
        white: [0, 1, 0], yellow: [0, -1, 0], green: [0, 0, 1],
        blue: [0, 0, -1], red: [1, 0, 0], orange: [-1, 0, 0],
    };
    const OPPOSITE = { white: 'yellow', yellow: 'white', green: 'blue', blue: 'green', red: 'orange', orange: 'red' };
    // The order a cross is looked for when two finish on the same move.
    const CROSS_ORDER = ['white', 'yellow', 'green', 'blue', 'red', 'orange'];
    // A last layer in one go but longer than this was not an OLL then a
    // PLL skip: it was a beginner's last layer, done in pieces.
    const ONE_LOOK_LL_MAX = 20;

    const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const mulVec = Model.mulVec;

    /** The rotation taking the solved cube's centres to where they are now. */
    function frame(cube) {
        const Q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (const p of cube.pieces) {
            if (p.stickers.length !== 1) continue;
            const a = p.home.findIndex(v => v !== 0);
            const sign = p.home[a];
            for (let i = 0; i < 3; i++) Q[i][a] = p.pos[i] * sign;
        }
        return Q;
    }

    const colours = p => p.stickers.map(s => s.colour);
    const has = (p, c) => colours(p).indexOf(c) !== -1;
    function solvedPiece(p, Q) {
        if (!eq(p.pos, mulVec(Q, p.home))) return false;
        return p.stickers.every(s => eq(mulVec(p.orient, s.normal), mulVec(Q, s.normal)));
    }

    /** The pieces each milestone looks at, for a cross of colour c. */
    function groupsFor(cube, c) {
        const edges = cube.pieces.filter(p => p.stickers.length === 2);
        const cross = edges.filter(p => has(p, c)).map(p => p.id);
        const pairs = cube.pieces.filter(p => p.stickers.length === 3 && has(p, c)).map(corner => {
            const others = colours(corner).filter(x => x !== c);
            const edge = edges.find(e => others.every(x => has(e, x)));
            return [corner.id, edge.id];
        });
        const ll = OPPOSITE[c];
        const llPieces = cube.pieces.filter(p => p.stickers.length > 1 && has(p, ll)).map(p => p.id);
        return { colour: c, ll, cross, pairs, llPieces };
    }

    function crossDone(byId, g, Q) { return g.cross.every(id => solvedPiece(byId[id], Q)); }
    function pairsDone(byId, g, Q) {
        return g.pairs.reduce((n, pr) => n + (solvedPiece(byId[pr[0]], Q) && solvedPiece(byId[pr[1]], Q) ? 1 : 0), 0);
    }
    function llOriented(byId, g, Q) {
        const up = mulVec(Q, COLOUR_DIR[g.ll]);
        return g.llPieces.every(id => {
            const p = byId[id];
            const s = p.stickers.find(t => t.colour === g.ll);
            return eq(mulVec(p.orient, s.normal), up);
        });
    }

    /** "R@0 U'@412" → [{ move, ms }], or null when it is not a solve log. */
    function parseLog(text) {
        const out = [];
        let last = 0;
        for (const tok of String(text || '').trim().split(/\s+/).filter(Boolean)) {
            const m = /^(.+)@(\d+)$/.exec(tok);
            if (!m || !Model.parseMove(m[1])) return null;
            const ms = Number(m[2]);
            if (ms < last) return null;
            last = ms;
            out.push({ move: m[1], ms });
        }
        return out;
    }
    const formatLog = list => list.map(x => `${x.move}@${Math.round(x.ms)}`).join(' ');

    const isRotation = name => /^[xyz]/.test(name);

    /** Pairs of moves that undo each other straight away (R R', U2 U2). */
    function undoneMoves(list) {
        let n = 0;
        for (let i = 1; i < list.length; i++) {
            const a = Model.parseMove(list[i - 1].move), b = Model.parseMove(list[i].move);
            if (!a || !b || a.axis !== b.axis || a.layers.join() !== b.layers.join()) continue;
            if ((((a.q + b.q) % 4) + 4) % 4 === 0) { n++; i++; }
        }
        return n;
    }

    /**
     * @param {string} scramble
     * @param {Array<{move:string, ms:number}>|string} log  ms from the start of the clock
     * @param {{totalMs?: number}} opts  totalMs: the time on the clock (the last move's otherwise)
     */
    function analyze(scramble, log, opts) {
        const list = typeof log === 'string' ? parseLog(log) : log;
        if (!list) return null;
        const cube = Model.applyAlg(Model.solved(), scramble || '');
        const byId = {};
        cube.pieces.forEach(p => { byId[p.id] = p; });
        const totalMs = opts && typeof opts.totalMs === 'number' ? opts.totalMs : (list.length ? list[list.length - 1].ms : 0);
        // Whole-cube turns before the first layer turn are inspection (the
        // clock starts with a layer turn): kept, but not counted as the
        // solve's rotations.
        let lead = list.findIndex(m => !isRotation(m.move));
        if (lead < 0) lead = list.length;
        const solveRotations = (a, b) => list.slice(Math.max(a, lead), b).filter(m => isRotation(m.move)).length;

        const phases = [];
        let g = null;                 // the cross's colour and its pieces, once found
        let stage = 'cross';
        let best = 0;                 // most pairs seen solved so far
        let from = 0;                 // where the current phase's moves start in `list`
        let startMs = 0;

        const close = (id, endIdx, endMs) => {
            const moves = list.slice(from, endIdx);
            const turns = moves.filter(m => !isRotation(m.move));
            const firstMs = moves.length ? moves[0].ms : endMs;
            let longest = 0;
            for (let i = 1; i < moves.length; i++) longest = Math.max(longest, moves[i].ms - moves[i - 1].ms);
            const ms = Math.max(0, endMs - startMs);
            phases.push({
                id,
                startMs, endMs,
                ms,
                recognitionMs: Math.max(0, firstMs - startMs),
                executionMs: Math.max(0, endMs - firstMs),
                from, to: endIdx,
                moves: moves.map(m => m.move),
                count: turns.length,
                rotations: solveRotations(from, endIdx),
                tps: ms > 0 ? Math.round(turns.length / (ms / 1000) * 100) / 100 : 0,
                longestPauseMs: longest,
                skip: turns.length === 0,
            });
            from = endIdx;
            startMs = endMs;
        };

        // Milestones reached after `n` moves (n = 0: the scrambled cube itself).
        const check = (n, ms) => {
            const Q = frame(cube);
            if (stage === 'cross') {
                for (const c of CROSS_ORDER) {
                    const cand = groupsFor(cube, c);
                    if (crossDone(byId, cand, Q)) { g = cand; break; }
                }
                if (!g) return;
                close('cross', n, ms);
                stage = 'f2l';
            }
            if (stage === 'f2l') {
                if (!crossDone(byId, g, Q)) return;
                const k = pairsDone(byId, g, Q);
                while (best < k) { best++; close(`f2l${best}`, n, ms); }
                if (best < 4) return;
                stage = 'oll';
            }
            const f2lIntact = crossDone(byId, g, Q) && pairsDone(byId, g, Q) === 4;
            if (stage === 'oll') {
                if (Model.isSolved(cube)) {
                    // Oriented and permuted on the same move: an OLL with a
                    // PLL skip, or a whole last layer done some other way.
                    const llTurns = list.slice(from, n).filter(m => !isRotation(m.move)).length;
                    if (llTurns > ONE_LOOK_LL_MAX) { close('ll', n, ms); stage = 'done'; return; }
                    close('oll', n, ms);
                    close('pll', n, ms);
                    stage = 'done';
                    return;
                }
                if (f2lIntact && llOriented(byId, g, Q)) { close('oll', n, ms); stage = 'pll'; }
                return;
            }
            if (stage === 'pll' && Model.isSolved(cube)) { close('pll', n, ms); stage = 'done'; }
        };

        check(0, 0);
        for (let i = 0; i < list.length && stage !== 'done'; i++) {
            try { Model.applyMove(cube, list[i].move); } catch (e) { return null; }
            check(i + 1, list[i].ms);
        }
        const complete = stage === 'done';
        // Whatever is left: the phase that was under way, unfinished.
        if (!complete && from < list.length) close(stage === 'f2l' ? `f2l${best + 1}` : stage, list.length, totalMs);

        const turns = list.filter(m => !isRotation(m.move)).length;
        const result = {
            scramble: scramble || '',
            totalMs,
            moves: turns,
            rotations: solveRotations(0, list.length),
            inspectionRotations: lead,
            tps: totalMs > 0 ? Math.round(turns / (totalMs / 1000) * 100) / 100 : 0,
            complete,
            crossColour: g ? g.colour : null,
            phases,
            undone: undoneMoves(list),
            log: list,
        };
        result.tips = tips(result);
        return result;
    }

    /** The phases grouped as a cuber reads them: cross, F2L, OLL, PLL. */
    function summary(result) {
        const groups = [];
        for (const ph of result.phases) {
            const gid = /^f2l/.test(ph.id) ? 'f2l' : ph.id;
            let gr = groups.find(x => x.id === gid);
            if (!gr) { gr = { id: gid, ms: 0, count: 0, recognitionMs: 0, phases: [] }; groups.push(gr); }
            gr.ms += ph.ms;
            gr.count += ph.count;
            gr.recognitionMs += ph.recognitionMs;
            gr.phases.push(ph);
        }
        return groups;
    }

    /**
     * Up to three tips, the most useful first: { key, ...numbers }.
     * The page puts them into words (vcube.tip.<key>).
     */
    function tips(r) {
        const out = [];
        if (!r.complete) out.push({ key: 'incomplete' });
        const groups = summary(r).filter(x => x.ms > 0);
        const total = groups.reduce((n, x) => n + x.ms, 0);
        // The longest stop before a phase after the cross (the cross's own
        // is planning, and on the free clock it starts with the first move).
        const later = r.phases.filter(p => p.id !== 'cross' && !p.skip);
        const pause = later.reduce((b, p) => (!b || p.recognitionMs > b.recognitionMs ? p : b), null);
        if (pause && pause.recognitionMs >= 1000) out.push({ key: /^f2l/.test(pause.id) ? 'pauseF2l' : 'pause', phase: pause.id, ms: pause.recognitionMs });
        const cross = r.phases.find(p => p.id === 'cross');
        if (cross && cross.count > 10) out.push({ key: 'crossLong', n: cross.count });
        if (r.undone > 0) out.push({ key: 'undone', n: r.undone });
        if (r.rotations >= 4) out.push({ key: 'rotations', n: r.rotations });
        const oll = r.phases.find(p => p.id === 'oll'), pll = r.phases.find(p => p.id === 'pll');
        if (oll && oll.skip) out.push({ key: 'skip', phase: 'oll' });
        else if (pll && pll.skip) out.push({ key: 'skip', phase: 'pll' });
        if (total > 0 && groups.length > 1) {
            const big = groups.reduce((b, x) => (x.ms > b.ms ? x : b));
            out.push({ key: 'slowest', phase: big.id, pct: Math.round(big.ms / total * 100) });
        }
        return out.slice(0, 3);
    }

    // ---- links: a solve in the address ---------------------------------
    // #vsolve/<code>: the scramble and the timed moves, nothing else, so a
    // link can be sent to a friend or a coach without an account.
    function b64urlEncode(text) {
        const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text) : Buffer.from(text, 'utf8');
        let bin = '';
        bytes.forEach(b => { bin += String.fromCharCode(b); });
        const b64 = typeof btoa !== 'undefined' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
        return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function b64urlDecode(code) {
        const b64 = String(code).replace(/-/g, '+').replace(/_/g, '/');
        const bin = typeof atob !== 'undefined' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(bytes) : Buffer.from(bytes).toString('utf8');
    }
    /** Times between moves are shorter than times from the start. */
    function encode(solve) {
        let prev = 0;
        const moves = solve.log.map(x => { const d = Math.round(x.ms) - prev; prev = Math.round(x.ms); return `${x.move}${d ? '.' + d.toString(36) : ''}`; }).join(' ');
        return b64urlEncode(JSON.stringify({ s: solve.scramble, m: moves, t: Math.round(solve.totalMs), i: solve.inspectionMs ? Math.round(solve.inspectionMs) : undefined }));
    }
    function decode(code) {
        try {
            const o = JSON.parse(b64urlDecode(code));
            if (!o || typeof o.s !== 'string' || typeof o.m !== 'string' || o.m.length > 20000) return null;
            Model.parseAlg(o.s);
            let t = 0;
            const log = [];
            for (const tok of o.m.trim().split(/\s+/).filter(Boolean)) {
                const m = /^([^.]+)(?:\.([0-9a-z]+))?$/.exec(tok);
                if (!m || !Model.parseMove(m[1])) return null;
                t += m[2] ? parseInt(m[2], 36) : 0;
                log.push({ move: m[1], ms: t });
            }
            if (log.length > 1000) return null;
            const totalMs = Number(o.t);
            return {
                scramble: o.s, log,
                totalMs: isFinite(totalMs) && totalMs >= t ? totalMs : t,
                inspectionMs: isFinite(Number(o.i)) ? Number(o.i) : null,
            };
        } catch (e) { return null; }
    }

    const api = { analyze, summary, tips, parseLog, formatLog, encode, decode, frame, undoneMoves, ONE_LOOK_LL_MAX };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VCubeAnalysis = api;
})(typeof self !== 'undefined' ? self : this);
