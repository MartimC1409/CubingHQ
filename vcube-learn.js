/* ============================================================
   CubingHQ — learning to solve on the virtual cube (logic)
   ------------------------------------------------------------
   The beginner's method, layer by layer, with white at the bottom
   and yellow on top:

     intro     the faces and the moves R, U, F
     cross     the white cross
     corners   the white corners          R U R' U'
     middle    the middle layer           U R U' R' U' F' U F
     ycross    the yellow cross           F R U R' U' F'
     yedges    the yellow edges           R U R' U R U2 R'
     yplace    the yellow corners placed  U R U' L' U R' U' L
     twist     the yellow corners turned  R' D' R D

   For each step this knows when it is done, makes a cube to practise
   it on, and works out the moves that finish it (the hint). Pure, no
   DOM: vcube-tutor.js shows it, scripts/test_vcube_learn.js checks it.

   Everything is measured against the centres, not the way the cube is
   held: turned over with x, y, z, or with slices moved, a piece is in
   place when it sits where the centres say it belongs. Hints are worked
   out with the cube held the tutorial's way (white down, green in
   front) and then named for the way it is held now.

   Exposes window.VCubeLearn (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    const Model = root.VCubeModel || (typeof require === 'function' ? require('./vcube-model.js') : null);
    if (!Model) return;

    const { mulMat, mulVec } = Model;
    const T_FRAME = Model.rotation(2, 2);           // z2: white down, green in front
    const FACE_DIR = { R: [1, 0, 0], L: [-1, 0, 0], U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1] };
    const DIR_FACE = {};
    Object.keys(FACE_DIR).forEach(f => { DIR_FACE[FACE_DIR[f].join(',')] = f; });

    const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const transpose = m => [[m[0][0], m[1][0], m[2][0]], [m[0][1], m[1][1], m[2][1]], [m[0][2], m[1][2], m[2][2]]];

    function copy(cube) {
        return {
            pieces: cube.pieces.map(p => ({
                id: p.id, home: p.home, stickers: p.stickers,
                pos: p.pos.slice(), orient: p.orient.map(r => r.slice()),
            })),
        };
    }

    /** A string that is the same for two cubes exactly when they are. */
    function key(cube) {
        return cube.pieces.map(p => p.pos.join(',') + ':' + p.orient[0].join(',') + ';' + p.orient[1].join(',')).join('|');
    }

    // ---- where the centres are ----------------------------------------
    /** The rotation that takes the solved cube's centres to where they are now. */
    function frame(cube) {
        const Q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (const p of cube.pieces) {
            const nz = p.home.filter(v => v !== 0).length;
            if (nz !== 1) continue;
            const a = p.home.findIndex(v => v !== 0);
            const sign = p.home[a];
            for (let i = 0; i < 3; i++) Q[i][a] = p.pos[i] * sign;
        }
        return Q;
    }

    /** The same cube turned so its centres sit the tutorial's way. */
    function normalised(cube, Q) {
        const N = mulMat(T_FRAME, transpose(Q || frame(cube)));
        const c = copy(cube);
        for (const p of c.pieces) {
            p.pos = mulVec(N, p.pos);
            p.orient = mulMat(N, p.orient);
        }
        return c;
    }

    // ---- pieces --------------------------------------------------------
    const colours = p => p.stickers.map(s => s.colour);
    const has = (p, c) => colours(p).indexOf(c) !== -1;
    const isEdge = p => p.stickers.length === 2;
    const isCorner = p => p.stickers.length === 3;
    const GROUPS = {
        whiteEdges: p => isEdge(p) && has(p, 'white'),
        whiteCorners: p => isCorner(p) && has(p, 'white'),
        midEdges: p => isEdge(p) && !has(p, 'white') && !has(p, 'yellow'),
        yEdges: p => isEdge(p) && has(p, 'yellow'),
        yCorners: p => isCorner(p) && has(p, 'yellow'),
    };
    const group = (cube, g) => cube.pieces.filter(GROUPS[g]);

    function placed(p, Q) { return eq(p.pos, mulVec(Q, p.home)); }
    function solvedPiece(p, Q) {
        if (!placed(p, Q)) return false;
        return p.stickers.every(s => eq(mulVec(p.orient, s.normal), mulVec(Q, s.normal)));
    }
    function facesYellowUp(p, Q) {
        const s = p.stickers.find(t => t.colour === 'yellow');
        return eq(mulVec(p.orient, s.normal), mulVec(Q, [0, -1, 0]));
    }
    const count = (list, f) => list.reduce((n, p) => n + (f(p) ? 1 : 0), 0);

    // ---- what each step asks for --------------------------------------
    const GOALS = {
        cross(c, Q) { return group(c, 'whiteEdges').every(p => solvedPiece(p, Q)); },
        corners(c, Q) { return GOALS.cross(c, Q) && group(c, 'whiteCorners').every(p => solvedPiece(p, Q)); },
        middle(c, Q) { return GOALS.corners(c, Q) && group(c, 'midEdges').every(p => solvedPiece(p, Q)); },
        ycross(c, Q) { return GOALS.middle(c, Q) && group(c, 'yEdges').every(p => facesYellowUp(p, Q)); },
        yedges(c, Q) { return GOALS.middle(c, Q) && group(c, 'yEdges').every(p => solvedPiece(p, Q)); },
        yplace(c, Q) { return GOALS.yedges(c, Q) && group(c, 'yCorners').every(p => placed(p, Q)); },
        twist(c) { return Model.isSolved(c); },
    };

    const STEPS = [
        { id: 'intro', needs: null },
        { id: 'cross', needs: null, alg: '' },
        { id: 'corners', needs: 'cross', alg: "R U R' U'" },
        { id: 'middle', needs: 'corners', alg: "U R U' R' U' F' U F", alg2: "U' L' U L U F U' F'" },
        { id: 'ycross', needs: 'middle', alg: "F R U R' U' F'" },
        { id: 'yedges', needs: 'ycross', alg: "R U R' U R U2 R'" },
        { id: 'yplace', needs: 'yedges', alg: "U R U' L' U R' U' L" },
        { id: 'twist', needs: 'yplace', alg: "R' D' R D" },
    ];
    const STEP = {};
    STEPS.forEach((s, i) => { STEP[s.id] = Object.assign({ index: i }, s); });

    /** Is this step done on this cube? */
    function done(stepId, cube) {
        const g = GOALS[stepId];
        return g ? g(cube, frame(cube)) : false;
    }

    /** The first step, in order, that this cube has not done yet. */
    function firstUndone(cube) {
        const Q = frame(cube);
        for (const s of STEPS) if (GOALS[s.id] && !GOALS[s.id](cube, Q)) return s.id;
        return null;
    }

    /**
     * The pieces that matter in a step (the rest can be dimmed): the
     * centres, what is done already and what this step places. Null when
     * everything matters.
     */
    function focusIds(stepId, cube) {
        const groups = { cross: ['whiteEdges'], corners: ['whiteEdges', 'whiteCorners'], middle: ['whiteEdges', 'whiteCorners', 'midEdges'] }[stepId];
        if (!groups) return null;
        return cube.pieces.filter(p => p.stickers.length === 1 || groups.some(g => GROUPS[g](p))).map(p => p.id);
    }

    // ---- move strings ---------------------------------------------------
    const AUF = ['', 'U', "U'", 'U2'];
    const RING = ['F', 'R', 'B', 'L'];            // the side faces, left to right, seen from the top
    /** The same algorithm with the cube turned k quarter turns about U (y). */
    function conj(alg, k) {
        return alg.replace(/[FRBL]/g, ch => RING[(RING.indexOf(ch) + k) % 4]);
    }
    const repeat = (alg, n) => Array(n).fill(alg).join(' ');
    const tokens = s => String(s || '').trim().split(/\s+/).filter(Boolean);
    const quarter = t => (/2/.test(t) ? 2 : /'/.test(t) ? 3 : 1);

    /** Join and tidy: U U' disappears, U U becomes U2. */
    function simplify(list) {
        const out = [];
        for (const t of list) {
            const last = out[out.length - 1];
            if (last && last[0] === t[0] && /^[URFDLB]/.test(t)) {
                const q = (quarter(last) + quarter(t)) % 4;
                out.pop();
                if (q) out.push(last[0] + ['', '', '2', "'"][q]);
            } else out.push(t);
        }
        return out;
    }
    const join = (...parts) => simplify(parts.flatMap(tokens));

    /** Names in the tutorial's hold → names for the cube held as Q says. */
    function translate(list, Q) {
        const M = mulMat(Q, transpose(T_FRAME));
        return list.map(t => {
            const dir = FACE_DIR[t[0]];
            if (!dir) return t;
            return DIR_FACE[mulVec(M, dir).join(',')] + t.slice(1);
        });
    }

    const apply = (cube, list) => { for (const t of list) Model.applyMove(cube, t); return cube; };

    // ---- the white cross: a full search -----------------------------------
    // Each white edge is one of 24 (place, way round); four of them make
    // 24^4 states. A table of every state's distance from the cross, made
    // once on the first hint, gives the shortest way there.
    let crossTable = null;
    const FACE_MOVES = [];
    'URFDLB'.split('').forEach(f => ['', "'", '2'].forEach(s => FACE_MOVES.push(f + s)));
    const SLOTS = [];
    const SLOT_INDEX = {};
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
        const pos = [x, y, z];
        if (pos.filter(v => v).length !== 2) continue;
        for (let a = 0; a < 3; a++) {
            if (!pos[a]) continue;
            const dir = [0, 0, 0];
            dir[a] = pos[a];
            SLOT_INDEX[pos.join(',') + '/' + dir.join(',')] = SLOTS.length;
            SLOTS.push({ pos, dir });
        }
    }
    function whiteSlot(p) {
        const s = p.stickers.find(t => t.colour === 'white');
        return SLOT_INDEX[p.pos.join(',') + '/' + mulVec(p.orient, s.normal).join(',')];
    }
    function crossState(cube) {
        return group(cube, 'whiteEdges').reduce((n, p) => n * 24 + whiteSlot(p), 0);
    }
    function buildCross() {
        const moveTab = FACE_MOVES.map(name => {
            const mv = Model.parseMove(name);
            const R = Model.rotation(mv.axis, mv.q);
            return SLOTS.map(s => {
                if (mv.layers.indexOf(s.pos[mv.axis]) === -1) return SLOT_INDEX[s.pos.join(',') + '/' + s.dir.join(',')];
                return SLOT_INDEX[mulVec(R, s.pos).join(',') + '/' + mulVec(R, s.dir).join(',')];
            });
        });
        const N = 24 * 24 * 24 * 24;
        const dist = new Int8Array(N).fill(-1);
        const goal = crossState(Model.applyAlg(Model.solved(), 'z2'));
        const queue = new Int32Array(N);
        let head = 0, tail = 0;
        dist[goal] = 0;
        queue[tail++] = goal;
        while (head < tail) {
            const s = queue[head++];
            const d = [Math.floor(s / 13824), Math.floor(s / 576) % 24, Math.floor(s / 24) % 24, s % 24];
            for (const tab of moveTab) {
                const n = ((tab[d[0]] * 24 + tab[d[1]]) * 24 + tab[d[2]]) * 24 + tab[d[3]];
                if (dist[n] === -1) { dist[n] = dist[s] + 1; queue[tail++] = n; }
            }
        }
        crossTable = { dist, moveTab };
    }
    function solveCross(norm) {
        if (!crossTable) buildCross();
        const { dist, moveTab } = crossTable;
        let s = crossState(norm);
        const out = [];
        while (dist[s] > 0 && out.length < 12) {
            const d = [Math.floor(s / 13824), Math.floor(s / 576) % 24, Math.floor(s / 24) % 24, s % 24];
            for (let m = 0; m < moveTab.length; m++) {
                const tab = moveTab[m];
                const n = ((tab[d[0]] * 24 + tab[d[1]]) * 24 + tab[d[2]]) * 24 + tab[d[3]];
                if (dist[n] === dist[s] - 1) { out.push(FACE_MOVES[m]); s = n; break; }
            }
        }
        return out;
    }

    // ---- the other steps: the step's algorithm, from the right side ------
    /**
     * One piece at a time: the shortest candidate (turn the top, then the
     * algorithm on one of the four sides) that puts one more in place. If
     * none does, a piece is stuck in the wrong slot: the algorithm once on
     * that side takes it out.
     */
    function greedy(norm, cands, outs, score, keep, goal, groupName) {
        const T = T_FRAME;
        const out = [];
        for (let round = 0; round < 16 && !goal(norm, T); round++) {
            const s0 = score(norm);
            let best = null;
            for (const cand of cands) {
                const c2 = apply(copy(norm), cand);
                if (!keep(c2, T)) continue;
                if (score(c2) > s0 && (!best || cand.length < best.length)) best = cand;
            }
            if (!best) {
                for (const cand of outs) {
                    const c2 = apply(copy(norm), cand);
                    if (keep(c2, T) && takesOut(norm, c2, groupName)) { best = cand; break; }
                }
            }
            if (!best) break;
            apply(norm, best);
            out.push(...best);
        }
        return simplify(out);
    }
    // Took one of the step's pieces that sat in a wrong slot (below the top
    // layer, not solved) up to the top layer.
    function takesOut(before, after, groupName) {
        const T = T_FRAME;
        const stuck = group(before, groupName).filter(p => p.pos[1] < 1 && !solvedPiece(p, T)).map(p => p.id);
        return stuck.some(id => after.pieces[id].pos[1] === 1);
    }

    /** The shortest list of moves made of up to `depth` candidates that reaches the goal. */
    function search(norm, cands, depth, goal, tails) {
        const T = T_FRAME;
        const ends = tails || [[]];
        let level = [{ cube: norm, moves: [] }];
        for (let d = 0; d <= depth; d++) {
            let found = null;
            for (const node of level) {
                for (const t of ends) {
                    const c2 = t.length ? apply(copy(node.cube), t) : node.cube;
                    if (goal(c2, T)) {
                        const m = simplify(node.moves.concat(t));
                        if (!found || m.length < found.length) found = m;
                    }
                }
            }
            if (found) return found;
            if (d === depth) break;
            const next = [];
            for (const node of level) {
                for (const cand of cands) next.push({ cube: apply(copy(node.cube), cand), moves: node.moves.concat(cand) });
            }
            level = next;
        }
        return null;
    }

    const ALG = {
        trigger: "R U R' U'",
        right: "U R U' R' U' F' U F",
        left: "U' L' U L U F U' F'",
        ycross: "F R U R' U' F'",
        sune: "R U R' U R U2 R'",
        niklas: "U R U' L' U R' U' L",
        twist: "R' D' R D",
    };
    const sides = alg => [0, 1, 2, 3].map(k => conj(alg, k));
    const withAuf = list => AUF.flatMap(a => list.map(x => join(a, x)));

    const PLANNERS = {
        cross(norm) { return solveCross(norm); },
        corners(norm) {
            const cands = [];
            for (const a of AUF) for (const s of sides(ALG.trigger)) for (let r = 1; r <= 5; r++) cands.push(join(a, repeat(s, r)));
            const score = c => count(group(c, 'whiteCorners'), p => solvedPiece(p, T_FRAME));
            return greedy(norm, cands, sides(ALG.trigger).map(tokens), score, GOALS.cross, GOALS.corners, 'whiteCorners');
        },
        middle(norm) {
            const ins = sides(ALG.right).concat(sides(ALG.left));
            const score = c => count(group(c, 'midEdges'), p => solvedPiece(p, T_FRAME));
            return greedy(norm, withAuf(ins), ins.map(tokens), score, GOALS.corners, GOALS.middle, 'midEdges');
        },
        ycross(norm) { return search(norm, withAuf([ALG.ycross]), 3, GOALS.ycross); },
        yedges(norm) { return search(norm, withAuf([ALG.sune]), 3, GOALS.yedges, AUF.map(tokens)); },
        yplace(norm) { return search(norm, sides(ALG.niklas).map(tokens), 3, GOALS.yplace); },
        twist(norm) {
            // The corner at the front right of the top: R' D' R D until its
            // yellow is on top, then the next corner, then the top in line.
            const T = T_FRAME;
            const out = [];
            for (let i = 0; i < 4; i++) {
                // Follow the piece: halfway through, another one passes the spot.
                const id = norm.pieces.find(q => eq(q.pos, [1, 1, 1])).id;
                for (let n = 0; n < 6; n++) {
                    const p = norm.pieces[id];
                    if (!has(p, 'yellow') || (eq(p.pos, [1, 1, 1]) && facesYellowUp(p, T))) break;
                    apply(norm, tokens(ALG.twist));
                    out.push(...tokens(ALG.twist));
                }
                apply(norm, ['U']);
                out.push('U');
            }
            for (const a of AUF) {
                if (Model.isSolved(apply(copy(norm), tokens(a)))) { out.push(...tokens(a)); break; }
            }
            return simplify(out);
        },
    };

    /**
     * The moves that finish `stepId` from this cube, named for the way it
     * is held, or null when there is no way from here (an earlier step is
     * undone). `ok` says the moves really end with the step done.
     */
    function plan(stepId, cube) {
        const planner = PLANNERS[stepId];
        if (!planner) return null;
        const Q = frame(cube);
        const step = STEP[stepId];
        if (step.needs && !GOALS[step.needs](cube, Q) && stepId !== 'twist') return null;
        if (GOALS[stepId](cube, Q)) return { moves: [], ok: true };
        const raw = planner(normalised(cube, Q));
        if (!raw) return null;
        const moves = translate(raw, Q);
        const ok = GOALS[stepId](apply(copy(cube), moves), Q);
        return ok ? { moves, ok } : null;
    }

    /** The intro's moves, named for the way the cube is held. */
    function introMoves(cube) {
        return translate(['R', "R'", 'U', "U'", 'F', "F'"], frame(cube));
    }

    // ---- cubes to practise on -------------------------------------------
    function rand(rng, n) { return Math.floor((rng || Math.random)() * n); }
    function pick(rng, list) { return list[rand(rng, list.length)]; }

    function randomTurns(n, rng) {
        const out = [];
        let last = -1;
        while (out.length < n) {
            const f = rand(rng, 6);
            if (last >= 0 && f >> 1 === last >> 1) continue;
            last = f;
            out.push('UDRLFB'[f] + pick(rng, ['', "'", '2']));
        }
        return out.join(' ');
    }

    const LL_MIX = [ALG.ycross, Model.invert(ALG.ycross), ALG.sune, Model.invert(ALG.sune), ALG.niklas,
        "R U' R U R U R U' R' U' R2", "R U R' U' R' F R2 U' R' U' R U R' F'", 'U', "U'", 'U2'];

    /**
     * A cube on which the earlier steps are done and this one is not,
     * held the tutorial's way. `scramble` is a random-state scramble to
     * start the cross from, when the page has one.
     */
    function practiceCube(stepId, rng, scramble) {
        const base = () => Model.applyAlg(Model.solved(), 'z2');
        for (let tries = 0; tries < 60; tries++) {
            let c = base();
            if (stepId === 'intro') return c;
            if (stepId === 'cross') {
                Model.applyAlg(c, tries === 0 && scramble ? scramble : randomTurns(25, rng));
            } else if (stepId === 'corners') {
                const parts = [];
                for (let i = 0; i < 10; i++) {
                    const x = pick(rng, ['R', "R'", 'L', "L'", 'F', "F'", 'B', "B'"]);
                    parts.push(x, pick(rng, ['U', "U'", 'U2']), Model.invert(x));
                }
                Model.applyAlg(c, parts.join(' '));
            } else if (stepId === 'middle') {
                const ins = sides(ALG.right).concat(sides(ALG.left), AUF.slice(1));
                const parts = [];
                for (let i = 0; i < 9; i++) parts.push(pick(rng, ins));
                Model.applyAlg(c, parts.join(' '));
            } else {
                const parts = [];
                for (let i = 0; i < 9; i++) parts.push(pick(rng, LL_MIX));
                Model.applyAlg(c, parts.join(' '));
                // Then the beginner's own steps up to this one.
                for (const s of ['ycross', 'yedges', 'yplace']) {
                    if (s === stepId) break;
                    const p = plan(s, c);
                    if (!p) { c = null; break; }
                    apply(c, p.moves);
                }
                if (!c) continue;
                if (stepId === 'twist' && !GOALS.yplace(c, frame(c))) continue;
            }
            const need = STEP[stepId].needs;
            const Q = frame(c);
            if ((!need || GOALS[need](c, Q)) && !GOALS[stepId](c, Q)) return c;
        }
        return null;
    }

    const api = {
        STEPS, ALG, T_FRAME,
        frame, normalised, copy, key, done, firstUndone, focusIds, plan, introMoves, practiceCube,
        translate, simplify, conj, randomTurns,
        _solveCross: solveCross,
    };
    root.VCubeLearn = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
