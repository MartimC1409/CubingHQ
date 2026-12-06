/* ============================================================
   CubingHQ — Gerar 3D: the puzzles (3x3, 4x4, Pyraminx)
   ------------------------------------------------------------
   Pure logic, no DOM. Each puzzle reads its notation, keeps a state,
   says when it is solved and gives that state as a snapshot (numbers
   gen3d-render.js draws); gen3d-core.js plans a video with any of them.
   Ids are the WCA event ids.

   333   vcube-model.js, the virtual cube's own model.
   444   the same model on a grid four pieces wide, its coordinates
         doubled so that they stay whole (-3, -1, 1, 3), with big-cube
         notation as WCA scrambles and reconstruction sites write it:
         R (the outer layer), Rw or r (two), 3Rw or 3r (three), 2R (the
         second layer alone), 2-3r (a range), M E S (the inner layers),
         x y z. A turn of every layer is a rotation.
   pyram the Pyraminx as 36 stickers on a regular tetrahedron, held as
         WCA scrambles it: yellow at the bottom, green in front, red on
         the left, blue on the right. U L R B turn the two layers at a
         vertex, u l r b its tip, a third of a turn clockwise as seen
         from that vertex; [U], Uv or y turn the whole puzzle.

   A move is { name, axis, layers, q, rot }: for the cubes axis 0/1/2
   (x/y/z), layers the coordinates it turns on that axis and q its
   quarter turns (+ anticlockwise from the + end; R2' is -R2, drawn the
   other way, same result); for the Pyraminx axis a vertex (0-3: U L R
   B), layers the height above which stickers turn and q its thirds of
   a turn (±1). `unit` is the angle of one q.

   Exposes window.Gen3DPuzzles (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    const isNode = typeof module !== 'undefined' && module.exports;
    const Model = isNode ? require('./vcube-model.js') : root.VCubeModel;

    /** '', "'", '2', "2'" or "'2" → turns clockwise (2' is two the other way). */
    function turnsOf(suffix) {
        if (!suffix) return 1;
        if (suffix === "'") return -1;
        return /'/.test(suffix) ? -2 : 2;
    }

    /** Pieces as 12 numbers each (position, orientation), by id. */
    function snapCube(cube) {
        const a = new Int8Array(cube.pieces.length * 12);
        for (const p of cube.pieces) {
            const o = p.id * 12;
            a[o] = p.pos[0]; a[o + 1] = p.pos[1]; a[o + 2] = p.pos[2];
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) a[o + 3 + r * 3 + c] = p.orient[r][c];
        }
        return a;
    }

    // ---- 3x3 ------------------------------------------------------------
    const P333 = {
        id: '333', label: '3x3', kind: 'cube', N: 3, scale: 1, unit: Math.PI / 2,
        parseMove(token) {
            const mv = Model.parseMove(token);
            if (!mv) return null;
            const q = /2'$|'2$/.test(mv.name) ? -mv.q : mv.q;
            return { name: mv.name, axis: mv.axis, layers: mv.layers, q, rot: /^[xyz]/.test(mv.name) };
        },
        solved: () => Model.solved(),
        apply: (cube, mv) => Model.applyMove(cube, mv),
        isSolved: cube => Model.isSolved(cube),
        snapshot: snapCube,
    };

    // ---- NxN (4x4) --------------------------------------------------------
    const FACE = { R: [0, 1], L: [0, -1], U: [1, 1], D: [1, -1], F: [2, 1], B: [2, -1] };
    const SLICE_OF = { M: 'L', E: 'D', S: 'F' };
    const ROT_OF = { x: 'R', y: 'U', z: 'F' };
    const DIR_FACE = { '1,0,0': 'R', '-1,0,0': 'L', '0,1,0': 'U', '0,-1,0': 'D', '0,0,1': 'F', '0,0,-1': 'B' };

    function bigCube(N, id, label) {
        const max = N - 1;     // the outer coordinate on the doubled grid
        /** Layer k (1 = outer) counted from a face, as a coordinate on its axis. */
        const coord = (face, k) => FACE[face][1] * (N + 1 - 2 * k);
        const num = s => (s === undefined ? null : Number(s));

        function parseMove(token) {
            const s = String(token || '').trim();
            let m, face, from, to, suffix, rot = false;
            if ((m = /^(?:(\d)(?:-(\d))?)?([URFDLB])(w?)(2'?|'2?|')?$/.exec(s))) {
                const a = num(m[1]), b = num(m[2]);
                face = m[3];
                suffix = m[5];
                if (b !== null) { from = a; to = b; }               // 2-3R, 2-3Rw: a range
                else if (m[4]) { from = 1; to = a === null ? 2 : a; }   // Rw, 3Rw: from the outside in
                else { from = to = a === null ? 1 : a; }          // R, 2R: one layer
            } else if ((m = /^(?:(\d)(?:-(\d))?)?([urfdlb])(2'?|'2?|')?$/.exec(s))) {
                const a = num(m[1]), b = num(m[2]);
                face = m[3].toUpperCase();
                suffix = m[4];
                if (b !== null) { from = a; to = b; } else { from = 1; to = a === null ? 2 : a; }   // r, 3r, 2-3r
            } else if ((m = /^([MES])(2'?|'2?|')?$/.exec(s))) {
                face = SLICE_OF[m[1]]; from = 2; to = N - 1; suffix = m[2];
            } else if ((m = /^([xyz])(2'?|'2?|')?$/.exec(s))) {
                face = ROT_OF[m[1]]; from = 1; to = N; suffix = m[2]; rot = true;
            } else return null;
            if (!(from >= 1 && from <= to && to <= N)) return null;
            const layers = [];
            for (let k = from; k <= to; k++) layers.push(coord(face, k));
            const [axis, sign] = FACE[face];
            return { name: s, axis, layers, q: -sign * turnsOf(suffix), rot: rot || layers.length === N };
        }

        function solved() {
            const pieces = [];
            for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
                const p = [2 * i - max, 2 * j - max, 2 * k - max];
                if (Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])) !== max) continue;   // inside: never seen
                const stickers = [];
                for (let a = 0; a < 3; a++) {
                    if (Math.abs(p[a]) !== max) continue;
                    const n = [0, 0, 0];
                    n[a] = Math.sign(p[a]);
                    stickers.push({ normal: n, colour: Model.FACE_COLOURS[DIR_FACE[n.join(',')]] });
                }
                pieces.push({ id: pieces.length, home: p.slice(), pos: p.slice(), orient: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], stickers });
            }
            return { pieces };
        }

        return {
            id, label, kind: 'cube', N, scale: 0.5, unit: Math.PI / 2,
            parseMove, solved,
            // The 3x3 model turns any pieces whose coordinate is in `layers`.
            apply: (cube, mv) => Model.applyMove(cube, mv),
            isSolved: cube => Model.isSolved(cube),
            snapshot: snapCube,
        };
    }

    // ---- Pyraminx -----------------------------------------------------------
    function pyraminx() {
        const r = Math.sqrt(8) / 3, h = Math.sqrt(3) / 2;
        // The vertices, on the unit sphere: U at the top, L and R in front, B behind.
        const V = [[0, 1, 0], [-r * h, -1 / 3, r / 2], [r * h, -1 / 3, r / 2], [0, -1 / 3, -r]];
        const COLOURS = ['green', 'red', 'blue', 'yellow'];
        // Each face by its corners, and the vertex it looks away from.
        const FACES = [
            { name: 'F', corners: [0, 1, 2], away: 3 },
            { name: 'L', corners: [0, 3, 1], away: 2 },
            { name: 'R', corners: [0, 2, 3], away: 1 },
            { name: 'D', corners: [1, 3, 2], away: 0 },
        ].map((f, i) => Object.assign(f, { colour: COLOURS[i], normal: V[f.away].map(x => -x) }));
        // A layer is what lies above a plane across a vertex's axis: the
        // faces are 1/3 below the centre, the vertices 1 above it, the cuts
        // at a third and two thirds of the way down.
        const TIP = 5 / 9, TWO = 1 / 9, ALL = -2;

        // Nine triangles a face, as a grid of thirds: six point the way the
        // face does, three the other way.
        const stickers = [];
        FACES.forEach((f, fi) => {
            const [A, B, C] = f.corners.map(i => V[i]);
            const P = (i, j) => [0, 1, 2].map(k => A[k] + (B[k] - A[k]) * i / 3 + (C[k] - A[k]) * j / 3);
            const add = tri => stickers.push({ face: fi, tri, c: [0, 1, 2].map(k => (tri[0][k] + tri[1][k] + tri[2][k]) / 3) });
            for (let i = 0; i < 3; i++) for (let j = 0; i + j < 3; j++) {
                add([P(i, j), P(i + 1, j), P(i, j + 1)]);
                if (i + j < 2) add([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
            }
        });

        /** Rotation by `ang` about the unit vector `v` (Rodrigues), as a function. */
        function rotator(v, ang) {
            const c = Math.cos(ang), s = Math.sin(ang), k = 1 - c;
            const [x, y, z] = v;
            const m = [
                [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
                [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
                [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
            ];
            return p => [0, 1, 2].map(i => m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2]);
        }
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

        // A move as a permutation of the stickers: where each one goes.
        const perms = {};
        function permOf(axis, cut, q) {
            const key = `${axis}:${cut}:${q}`;
            if (perms[key]) return perms[key];
            const rot = rotator(V[axis], q * 2 * Math.PI / 3);
            const to = new Int8Array(36);
            stickers.forEach((s, i) => {
                if (dot(s.c, V[axis]) <= cut) { to[i] = i; return; }
                const p = rot(s.c);
                let best = -1, bd = Infinity;
                stickers.forEach((t, j) => {
                    const d = (t.c[0] - p[0]) ** 2 + (t.c[1] - p[1]) ** 2 + (t.c[2] - p[2]) ** 2;
                    if (d < bd) { bd = d; best = j; }
                });
                to[i] = best;
            });
            perms[key] = to;
            return to;
        }

        const VERTEX = { U: 0, L: 1, R: 2, B: 3 };
        function parseMove(token) {
            const s = String(token || '').trim();
            let m, axis, cut, suffix, rot = false;
            if ((m = /^\[([ULRB])\]('|2'?|'2)?$/.exec(s)) || (m = /^\[([ULRB])('|2'?|'2)?\]$/.exec(s)) || (m = /^([ULRB])v('|2'?|'2)?$/.exec(s))) {
                axis = VERTEX[m[1]]; cut = ALL; suffix = m[2]; rot = true;
            } else if ((m = /^y('|2'?|'2)?$/.exec(s))) {
                axis = 0; cut = ALL; suffix = m[1]; rot = true;
            } else if ((m = /^([ULRB])('|2'?|'2)?$/.exec(s))) {
                axis = VERTEX[m[1]]; cut = TWO; suffix = m[2];
            } else if ((m = /^([ulrb])('|2'?|'2)?$/.exec(s))) {
                axis = VERTEX[m[1].toUpperCase()]; cut = TIP; suffix = m[2];
            } else return null;
            // Clockwise from the vertex is negative about its axis; two thirds
            // one way are one the other way.
            const n = (((-turnsOf(suffix)) % 3) + 3) % 3;
            return { name: s, axis, layers: cut, q: n === 1 ? 1 : -1, rot, tip: cut === TIP };
        }

        function solved() {
            return { st: Int8Array.from(stickers, s => s.face) };
        }
        function apply(state, mv) {
            const to = permOf(mv.axis, mv.layers, mv.q);
            const next = new Int8Array(36);
            for (let i = 0; i < 36; i++) next[to[i]] = state.st[i];
            state.st = next;
            return state;
        }
        function isSolved(state) {
            for (let f = 0; f < 4; f++) for (let i = 1; i < 9; i++) if (state.st[f * 9 + i] !== state.st[f * 9]) return false;
            return true;
        }

        return {
            id: 'pyram', label: 'Pyraminx', kind: 'pyra', unit: 2 * Math.PI / 3,
            parseMove, solved, apply, isSolved,
            snapshot: state => Int8Array.from(state.st),
            geometry: { V, faces: FACES, stickers, colours: COLOURS, TIP, TWO, ALL },
        };
    }

    const LIST = [P333, bigCube(4, '444', '4x4'), pyraminx()];
    const BY_ID = {};
    LIST.forEach(p => { BY_ID[p.id] = p; });

    /** A puzzle by id, or from what links and people call it ("4x4x4", "pyraminx"). */
    function get(id) {
        if (BY_ID[id]) return BY_ID[id];
        const s = String(id || '').toLowerCase().replace(/[\s_-]/g, '');
        if (/^(4|4x4|4x4x4|444|four)$/.test(s)) return BY_ID['444'];
        if (/^(pyram|pyra|pyraminx|py)$/.test(s)) return BY_ID.pyram;
        return BY_ID['333'];
    }
    /** The id a link's "puzzle" parameter names, or null. */
    function idFrom(name) {
        const s = String(name || '').toLowerCase().replace(/[\s_-]/g, '');
        if (!s) return null;
        if (/^(3|3x3|3x3x3|333)$/.test(s)) return '333';
        if (/^(4|4x4|4x4x4|444)$/.test(s)) return '444';
        if (/^(pyram|pyra|pyraminx)$/.test(s)) return 'pyram';
        return null;
    }

    const api = { get, idFrom, list: LIST.map(p => p.id), turnsOf };
    LIST.forEach(p => { api[p.id] = p; });
    if (isNode) module.exports = api;
    else root.Gen3DPuzzles = api;
})(typeof self !== 'undefined' ? self : this);
