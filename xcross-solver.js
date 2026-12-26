/* ============================================================
   CubingHQ — the shortest xcross of a 3x3 scramble
   ------------------------------------------------------------
   An xcross is the cross with one F2L pair already in its slot. This
   finds the shortest ones by iterative deepening: every length in turn
   until one works, so the first found is as short as they come.

   What makes it quick is knowing how far a position is at least. The
   whole cross has its table already (cross-solver.js). For each slot
   there are two more, over the pair's corner and edge with two of the
   cross edges (24⁴ states each): a position is at least as far as the
   largest of the three says. A slot's tables are built the first time
   it is asked for (tens of milliseconds) and kept.

   Moves are given as held: cross on the bottom, after the rotation in
   the answer. Checked by scripts/test_new_features.js.
   Exposes window.XCrossSolver.
   ============================================================ */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports;
    const Model = node ? require('./vcube-model.js') : root.VCubeModel;
    const Cross = node ? require('./cross-solver.js') : root.CrossSolver;
    if (!Model || !Cross) return;
    const { SLOT_INDEX, SLOTS, TARGETS, GOAL, MOVES, OPPOSITE, FACES, stateFor, colourAtPos } = Cross._parts;

    // The 24 places of a corner: where it is and the way its cross colour faces.
    const CORNERS = [], CORNER_INDEX = {};
    for (let i = 0; i < 8; i++) {
        const pos = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
        for (let a = 0; a < 3; a++) { const dir = [0, 0, 0]; dir[a] = pos[a]; CORNER_INDEX[pos.join() + '/' + dir.join()] = CORNERS.length; CORNERS.push({ pos, dir }); }
    }
    // Slots by their place on the cube as held; the pair's edge is followed by its x-side sticker.
    const PAIRS = { FR: [1, 1], FL: [-1, 1], BR: [1, -1], BL: [-1, -1] };
    const goalOf = s => { const [x, z] = PAIRS[s]; return { c: CORNER_INDEX[`${x},-1,${z}/0,-1,0`], e: SLOT_INDEX[`${x},0,${z}/${x},0,0`] }; };
    const crossGoal = TARGETS.map(p => SLOT_INDEX[p.join(',') + '/0,-1,0']);

    let cornerTab = null;
    function corners() {
        if (cornerTab) return cornerTab;
        cornerTab = MOVES.map(name => {
            const mv = Model.parseMove(name), R = Model.rotation(mv.axis, mv.q);
            return Int8Array.from(CORNERS.map(s => (mv.layers.indexOf(s.pos[mv.axis]) === -1 ? CORNER_INDEX[s.pos.join() + '/' + s.dir.join()]
                : CORNER_INDEX[Model.mulVec(R, s.pos).join() + '/' + Model.mulVec(R, s.dir).join()])));
        });
        return cornerTab;
    }
    const tables = {};
    /** Distances over (corner, edge, two cross edges): `which` 0 is front and right, 1 back and left. */
    function table(slot, which) {
        const id = slot + which;
        if (tables[id]) return tables[id];
        const E = Cross._build().moveTab, C = corners(), g = goalOf(slot);
        const N = 24 * 24 * 24 * 24, dist = new Int8Array(N).fill(-1), queue = new Int32Array(N);
        let head = 0, tail = 0;
        const start = ((g.c * 24 + g.e) * 24 + crossGoal[which * 2]) * 24 + crossGoal[which * 2 + 1];
        dist[start] = 0; queue[tail++] = start;
        while (head < tail) {
            const s = queue[head++], a = (s / 13824) | 0, b = ((s / 576) | 0) % 24, c = ((s / 24) | 0) % 24, d = s % 24;
            for (let m = 0; m < 18; m++) {
                const t = E[m], n = ((C[m][a] * 24 + t[b]) * 24 + t[c]) * 24 + t[d];
                if (dist[n] === -1) { dist[n] = dist[s] + 1; queue[tail++] = n; }
            }
        }
        return (tables[id] = dist);
    }

    /** Where the pair of `slot` is on this cube (already turned to put the cross colour down). */
    function pairState(cube, colour, slot) {
        const [x, z] = PAIRS[slot];
        const cx = colourAtPos(cube, [x, 0, 0]), cz = colourAtPos(cube, [0, 0, z]);
        const piece = cols => cube.pieces.find(p => p.stickers.length === cols.length && cols.every(c => p.stickers.some(s => s.colour === c)));
        const at = (p, col) => p.pos.join() + '/' + Model.stickerDirection(p, p.stickers.find(s => s.colour === col)).join();
        return { c: CORNER_INDEX[at(piece([colour, cx, cz]), colour)], e: SLOT_INDEX[at(piece([cx, cz]), cx)] };
    }

    function walk(st, slot, depth, limit) {
        const { dist, moveTab: E } = Cross._build(), C = corners(), T0 = table(slot, 0), T1 = table(slot, 1), g = goalOf(slot);
        const out = [], path = [];
        (function go(x0, x1, x2, x3, c, e, left, last) {
            const pre = (c * 24 + e) * 576;
            if (dist[((x0 * 24 + x1) * 24 + x2) * 24 + x3] > left || T0[pre + x0 * 24 + x1] > left || T1[pre + x2 * 24 + x3] > left) return;
            if (!left) { if (c === g.c && e === g.e) out.push(path.join(' ')); return; }
            for (let m = 0; m < 18; m++) {
                const f = MOVES[m][0];
                if (f === last || (OPPOSITE[f] === last && FACES.indexOf(f) < FACES.indexOf(last))) continue;
                const t = E[m];
                path.push(MOVES[m]);
                go(t[x0], t[x1], t[x2], t[x3], C[m][c], t[e], left - 1, f);
                path.pop();
                if (out.length >= limit) return;
            }
        })(...st.x, st.c, st.e, depth, '');
        return out;
    }

    /**
     * scramble, { colour: 'white', slots: ['FR', ...], limit } →
     * { colour, rotation, length, solutions: [{ slot, moves }] }, all of the shortest length.
     */
    function solve(scramble, opts) {
        const o = Object.assign({ colour: 'white', slots: Object.keys(PAIRS), limit: 4 }, opts);
        const rotation = Cross.ROTATION[o.colour];
        const cube = Model.applyAlg(Model.solved(), scramble || '');
        if (rotation) Model.applyAlg(cube, rotation);
        const s = stateFor(cube, o.colour);
        const x = [(s / 13824) | 0, ((s / 576) | 0) % 24, ((s / 24) | 0) % 24, s % 24];
        const starts = o.slots.map(slot => Object.assign({ slot, x }, pairState(cube, o.colour, slot)));
        for (let d = Cross._build().dist[s]; d <= 12; d++) {
            const found = [];
            for (const st of starts) walk(st, st.slot, d, o.limit).forEach(moves => found.push({ slot: st.slot, moves }));
            if (found.length) return { colour: o.colour, rotation, length: d, solutions: found };
        }
        return null;
    }
    /** Which slots are solved, with the cross, after `held` moves done as held? → [] when not even the cross. */
    function check(scramble, colour, held) {
        const cube = Model.applyAlg(Model.solved(), scramble || '');
        if (Cross.ROTATION[colour]) Model.applyAlg(cube, Cross.ROTATION[colour]);
        Model.applyAlg(cube, held || '');
        // Measured against the centres as held: a rotation in the moves is not an xcross.
        if (colourAtPos(cube, [0, -1, 0]) !== colour || stateFor(cube, colour) !== GOAL) return { cross: false, slots: [] };
        return { cross: true, slots: Object.keys(PAIRS).filter(k => { const p = pairState(cube, colour, k), g = goalOf(k); return p.c === g.c && p.e === g.e; }) };
    }

    const api = { solve, check, SLOTS: Object.keys(PAIRS) };
    if (node) module.exports = api;
    root.XCrossSolver = api;
})(typeof window !== 'undefined' ? window : globalThis);
