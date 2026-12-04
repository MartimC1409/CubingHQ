/* ============================================================
   CubingHQ — case training on the virtual cube: the logic
   ------------------------------------------------------------
   Pure, no DOM: vcube-trainer.js runs it on the page, and
   scripts/test_vcube_cases.js checks it.

   A case is an OLL or a PLL from algorithms.js, keyed the way
   alg-progress.js keys it ("3x3|OLL|OLL 21"). It is set up the way the
   algorithm sheets show it, yellow on top and green in front (z2 from
   the white-top cube), then turned by a random U so it has to be
   recognised from any side: the cube is put straight into that state,
   so its scramble is never seen.

   The attempt is right when the case is done, whatever moves did it:
     OLL  the first two layers in place and the top all yellow;
     PLL  solved, or one turn of the top away from it (the last AUF).
   Everything is relative to the centres, so turning the cube over
   (x, y, z) to do the algorithm from another side is fine.
   ============================================================ */
(function (root) {
    'use strict';

    const Model = (typeof module !== 'undefined' && module.exports)
        ? require('./vcube-model.js')
        : root.VCubeModel;

    const SETS = ['OLL', 'PLL'];
    const HOLD = 'z2';                               // yellow on top, green in front
    const AUF = ['', 'U', 'U2', "U'"];
    const DIR_FACE = { '1,0,0': 'R', '-1,0,0': 'L', '0,1,0': 'U', '0,-1,0': 'D', '0,0,1': 'F', '0,0,-1': 'B' };
    const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

    /** The cases of a set, from algorithms.js's data: [{ key, name, alg }]. */
    function cases(algorithms, set) {
        const list = algorithms && algorithms['3x3'] && algorithms['3x3'][set];
        if (!Array.isArray(list)) return [];
        return list.filter(c => {
            try { Model.parseAlg(c.alg); return true; } catch (e) { return false; }
        }).map(c => ({ key: `3x3|${set}|${c.name}`, name: c.name, alg: c.alg, set }));
    }

    /** The case on the cube, from the solved cube, turned by `auf` (0-3). */
    function caseCube(alg, auf) {
        const c = Model.applyAlg(Model.solved(), HOLD);
        Model.applyAlg(c, Model.invert(alg));
        if (auf) Model.applyAlg(c, AUF[auf % 4]);
        return c;
    }

    /** Where the centres are: the rotation from the solved cube. */
    function frame(cube) {
        const Q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (const p of cube.pieces) {
            if (p.stickers.length !== 1) continue;
            const a = p.home.findIndex(v => v !== 0);
            for (let i = 0; i < 3; i++) Q[i][a] = p.pos[i] * p.home[a];
        }
        return Q;
    }
    const hasYellow = p => p.stickers.some(s => s.colour === 'yellow');
    function solvedPiece(p, Q) {
        if (!eq(p.pos, Model.mulVec(Q, p.home))) return false;
        return p.stickers.every(s => eq(Model.mulVec(p.orient, s.normal), Model.mulVec(Q, s.normal)));
    }

    /** The first two layers in place (every piece without yellow solved). */
    function f2lDone(cube, Q) {
        const F = Q || frame(cube);
        return cube.pieces.every(p => p.stickers.length === 1 || hasYellow(p) || solvedPiece(p, F));
    }
    /** OLL done: the first two layers, and every yellow sticker on the yellow face. */
    function ollDone(cube) {
        const Q = frame(cube);
        if (!f2lDone(cube, Q)) return false;
        const up = Model.mulVec(Q, [0, -1, 0]);          // yellow's home is D
        return cube.pieces.filter(p => p.stickers.length > 1 && hasYellow(p)).every(p => {
            const s = p.stickers.find(t => t.colour === 'yellow');
            return eq(Model.mulVec(p.orient, s.normal), up);
        });
    }
    /** The face (R, U...) the yellow centre is on now. */
    function yellowFace(cube) {
        return DIR_FACE[Model.mulVec(frame(cube), [0, -1, 0]).join(',')];
    }
    /** Solved, or one turn of the yellow face from it: '', "U", "U2"... or null. */
    function aufLeft(cube) {
        if (Model.isSolved(cube)) return '';
        const f = yellowFace(cube);
        for (const s of ['', '2', "'"]) {
            const c = Model.applyAlg(copy(cube), f + s);
            if (Model.isSolved(c)) return f + s;
        }
        return null;
    }
    function pllDone(cube) { return aufLeft(cube) !== null; }
    function done(set, cube) { return set === 'OLL' ? ollDone(cube) : pllDone(cube); }

    function copy(cube) {
        return { pieces: cube.pieces.map(p => ({ id: p.id, home: p.home, stickers: p.stickers, pos: p.pos.slice(), orient: p.orient.map(r => r.slice()) })) };
    }

    /** Turns of an algorithm, not counting whole-cube rotations. */
    function turns(alg) {
        const list = Array.isArray(alg) ? alg : Model.parseAlg(alg).map(m => m.name);
        return list.filter(m => !/^[xyz]/.test(m)).length;
    }

    /**
     * How an attempt went. `moves`: the names turned; `times`: when the
     * case appeared, the first move, the last move (ms, any clock).
     */
    function judge(set, c, cube, moves, times) {
        const ok = done(set, cube);
        const recognitionMs = times.first !== null && times.first !== undefined ? Math.max(0, times.first - times.shown) : null;
        const executionMs = ok && recognitionMs !== null ? Math.max(0, times.last - times.first) : null;
        const n = turns(moves);
        const target = turns(c.alg);
        return {
            ok,
            recognitionMs,
            executionMs,
            totalMs: ok && recognitionMs !== null ? recognitionMs + executionMs : null,
            moves: n,
            algMoves: target,
            // Right, but by a longer way than the algorithm (a few extra
            // turns of the top are fine).
            longWay: ok && n > target + 4,
            auf: set === 'PLL' && ok ? aufLeft(cube) : '',
        };
    }

    /** Lost: well past the algorithm's length and still not done. */
    function lost(c, moves) { return turns(moves) >= turns(c.alg) + 8; }

    const api = { SETS, HOLD, cases, caseCube, done, ollDone, pllDone, aufLeft, f2lDone, yellowFace, turns, judge, lost, copy };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VCubeCases = api;
})(typeof self !== 'undefined' ? self : this);
