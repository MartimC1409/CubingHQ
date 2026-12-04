/* ============================================================
   CubingHQ — the virtual cube's state (3x3)
   ------------------------------------------------------------
   Pure model, no DOM: vcube.js draws it, scripts/test_vcube.js
   checks it.

   The cube is its 26 visible pieces. Each has a position on the
   grid {-1, 0, 1}^3 and an orientation (a 3x3 rotation matrix of
   whole numbers), and carries the stickers it was born with, each
   a colour and the direction it faced when solved. A move turns
   the pieces of some layers 90° about an axis: their positions and
   orientations are multiplied by the same rotation.

   Axes: +x is R, +y is U, +z is F. A positive angle is
   anticlockwise looking from the + end of the axis, so R, U and F
   (clockwise from their own side) are -90°.

   Colours follow the WCA scrambling orientation: white on U, green
   on F, red on R, yellow on D, orange on L, blue on B.

   Exposes window.VCubeModel (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    const FACE_COLOURS = { U: 'white', D: 'yellow', F: 'green', B: 'blue', R: 'red', L: 'orange' };
    // The face a direction points to.
    const DIR_FACE = { '1,0,0': 'R', '-1,0,0': 'L', '0,1,0': 'U', '0,-1,0': 'D', '0,0,1': 'F', '0,0,-1': 'B' };

    const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

    /** Rotation by q quarter turns (positive = anticlockwise) about axis 0/1/2. */
    function rotation(axis, q) {
        const n = ((q % 4) + 4) % 4;
        const c = [1, 0, -1, 0][n];
        const s = [0, 1, 0, -1][n];
        if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
        if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
        return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
    }

    function mulMat(a, b) {
        const r = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
            r[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
        }
        return r;
    }

    function mulVec(m, v) {
        return [
            m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
            m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
            m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
        ];
    }

    function solved() {
        const pieces = [];
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
            if (!x && !y && !z) continue;
            const stickers = [];
            const p = [x, y, z];
            for (let a = 0; a < 3; a++) {
                if (!p[a]) continue;
                const n = [0, 0, 0];
                n[a] = p[a];
                stickers.push({ normal: n, colour: FACE_COLOURS[DIR_FACE[n.join(',')]] });
            }
            pieces.push({ id: pieces.length, home: p.slice(), pos: p.slice(), orient: I3.map(r => r.slice()), stickers });
        }
        return { pieces };
    }

    // ---- notation ---------------------------------------------------
    // Each move: the axis, the layers it turns (as coordinates on that
    // axis) and the quarter turns of its clockwise sense.
    const MOVES = {
        R: [0, [1], -1], L: [0, [-1], 1], M: [0, [0], 1],
        U: [1, [1], -1], D: [1, [-1], 1], E: [1, [0], 1],
        F: [2, [1], -1], B: [2, [-1], 1], S: [2, [0], -1],
        r: [0, [0, 1], -1], l: [0, [-1, 0], 1],
        u: [1, [0, 1], -1], d: [1, [-1, 0], 1],
        f: [2, [0, 1], -1], b: [2, [-1, 0], 1],
        x: [0, [-1, 0, 1], -1], y: [1, [-1, 0, 1], -1], z: [2, [-1, 0, 1], -1],
    };
    const WIDE = { Rw: 'r', Lw: 'l', Uw: 'u', Dw: 'd', Fw: 'f', Bw: 'b' };

    /** "R", "U'", "F2", "Rw'", "x2'"... → { axis, layers, q, name } or null. */
    function parseMove(token) {
        const m = /^([URFDLBMESxyz]w?|[urfdlb])(2'?|'2?|')?$/.exec(String(token || '').trim());
        if (!m) return null;
        let base = m[1];
        if (WIDE[base]) base = WIDE[base];
        else if (/w$/.test(base)) return null;          // Mw, xw: not moves
        const def = MOVES[base];
        if (!def) return null;
        const suffix = m[2] || '';
        let turns = 1;
        if (suffix.indexOf('2') !== -1) turns = 2;
        else if (suffix === "'") turns = -1;
        return { axis: def[0], layers: def[1], q: def[2] * turns, name: m[1] + suffix };
    }

    /** Split an algorithm into moves; throws on anything that is not one. */
    function parseAlg(alg) {
        const tokens = String(alg || '').replace(/[()]/g, ' ').trim().split(/\s+/).filter(Boolean);
        return tokens.map(t => {
            const mv = parseMove(t);
            if (!mv) throw new Error(`Not a 3x3 move: ${t}`);
            return mv;
        });
    }

    /** Turn the pieces of mv.layers about mv.axis. Changes `cube`. */
    function applyMove(cube, mv) {
        const move = typeof mv === 'string' ? parseMove(mv) : mv;
        if (!move) throw new Error(`Not a 3x3 move: ${mv}`);
        const R = rotation(move.axis, move.q);
        for (const p of cube.pieces) {
            if (move.layers.indexOf(p.pos[move.axis]) === -1) continue;
            p.pos = mulVec(R, p.pos);
            p.orient = mulMat(R, p.orient);
        }
        return cube;
    }

    function applyAlg(cube, alg) {
        for (const mv of parseAlg(alg)) applyMove(cube, mv);
        return cube;
    }

    /** Where a sticker faces now. */
    function stickerDirection(piece, sticker) {
        return mulVec(piece.orient, sticker.normal);
    }

    /**
     * Solved: every face of the cube shows one colour. Holding the cube
     * another way up (x, y, z) does not unsolve it.
     */
    function isSolved(cube) {
        const seen = {};
        for (const p of cube.pieces) {
            for (const s of p.stickers) {
                const k = stickerDirection(p, s).join(',');
                if (seen[k] === undefined) seen[k] = s.colour;
                else if (seen[k] !== s.colour) return false;
            }
        }
        return true;
    }

    /** The colour at a position on a face ("F", [1, 1, 1]), for the tests. */
    function colourAt(cube, face, pos) {
        const dir = Object.keys(DIR_FACE).find(k => DIR_FACE[k] === face).split(',').map(Number);
        for (const p of cube.pieces) {
            if (p.pos[0] !== pos[0] || p.pos[1] !== pos[1] || p.pos[2] !== pos[2]) continue;
            for (const s of p.stickers) {
                const d = stickerDirection(p, s);
                if (d[0] === dir[0] && d[1] === dir[1] && d[2] === dir[2]) return s.colour;
            }
        }
        return null;
    }

    /**
     * The move that turns the layer at `layer` on `axis` by `sign` quarter
     * turns (+1 anticlockwise from the + end). The name is the one a
     * cuber would write: R / R', L / L', M / M', and so on.
     */
    function moveFor(axis, layer, sign) {
        const NAMES = [['L', 'M', 'R'], ['D', 'E', 'U'], ['B', 'S', 'F']];
        const name = NAMES[axis][layer + 1];
        const cw = MOVES[name][2];
        return sign === cw ? name : name + "'";
    }

    /** The inverse of an algorithm: reversed, each move undone. */
    function invert(alg) {
        return parseAlg(alg).reverse().map(m => {
            if (/2'?$/.test(m.name)) return m.name.replace(/'$/, '');
            return /'$/.test(m.name) ? m.name.slice(0, -1) : m.name + "'";
        }).join(' ');
    }

    const api = { solved, parseMove, parseAlg, applyMove, applyAlg, isSolved, colourAt, stickerDirection, moveFor, invert, rotation, mulMat, mulVec, FACE_COLOURS };
    root.VCubeModel = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
