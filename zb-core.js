/* ============================================================
   CubingHQ — ZBLL: the cases, worked out from their algorithms
   ------------------------------------------------------------
   Pure model, no DOM: zb-learn.js draws it, scripts/test_zb.js
   checks it against every ZBLL in algorithms.js.

   Each case is the state its algorithm solves: a solved cube with
   the algorithm undone. From that state this file reads

     - the last layer as it is held before the algorithm (its top
       face and the top row of the four sides), to draw it;
     - its COLL group: the cases whose corners are the same, up to
       an AUF. There are twelve ZBLL per COLL (eight or twelve in H),
       and learning them a group at a time is the usual way;
     - how to tell it apart: what each side shows (headlights, a
       block, a bar) and whether two sides (front and right, or
       left and front) are enough to know which case it is, among
       every ZBLL and every AUF of it.

   Colours: the case is drawn the way algorithm sheets are, yellow
   on top and green in front. Side colours are compared by their
   place around the cube (F R B L), so "opposite" and "adjacent"
   do not depend on the scheme.

   Exposes window.ZBCore (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    // Yellow top, green front (the usual LL sheet orientation).
    const FACE_COLOUR = { U: 'Y', D: 'W', F: 'G', R: 'O', B: 'B', L: 'R' };
    const NORMAL = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
    // Side colours in order around the cube, so a difference of 2 is opposite.
    const RING = ['G', 'O', 'B', 'R'];

    // Axis (0 x, 1 y, 2 z), quarter turns (positive = anticlockwise seen
    // from the + end) and which layers turn.
    const MOVES = {
        R: [0, -1, p => p[0] === 1], L: [0, 1, p => p[0] === -1], M: [0, 1, p => p[0] === 0],
        U: [1, -1, p => p[1] === 1], D: [1, 1, p => p[1] === -1], E: [1, 1, p => p[1] === 0],
        F: [2, -1, p => p[2] === 1], B: [2, 1, p => p[2] === -1], S: [2, -1, p => p[2] === 0],
        r: [0, -1, p => p[0] >= 0], l: [0, 1, p => p[0] <= 0],
        u: [1, -1, p => p[1] >= 0], d: [1, 1, p => p[1] <= 0],
        f: [2, -1, p => p[2] >= 0], b: [2, 1, p => p[2] <= 0],
        x: [0, -1, () => true], y: [1, -1, () => true], z: [2, -1, () => true],
    };

    function rot(v, axis, q) {
        let [x, y, z] = v;
        const n = ((q % 4) + 4) % 4;
        for (let i = 0; i < n; i++) {
            if (axis === 0) [y, z] = [-z, y];
            else if (axis === 1) [x, z] = [z, -x];
            else [x, y] = [-y, x];
        }
        return [x, y, z];
    }

    /** "R U' r2 y" → [['R', -1], ...]. Unknown tokens throw. */
    function parse(alg) {
        const out = [];
        String(alg || '').replace(/[()[\]]/g, ' ').trim().split(/\s+/).filter(Boolean).forEach(tok => {
            const m = /^([RLUDFBMESrludfbxyz])(w?)(2|'|2'|)$/.exec(tok);
            if (!m) throw new Error('Unknown move: ' + tok);
            let face = m[1];
            if (m[2]) face = face.toLowerCase();
            const q = m[3] === "'" ? -1 : m[3] ? 2 : 1;
            out.push([face, q]);
        });
        return out;
    }

    const fmt = ([f, q]) => f + (q === -1 ? "'" : q === 2 ? '2' : '');
    function invert(alg) {
        return parse(alg).reverse().map(([f, q]) => fmt([f, q === 2 ? 2 : -q])).join(' ');
    }

    /** A solved cube: 54 stickers with a position, a normal and a colour. */
    function solved() {
        const st = [];
        Object.keys(NORMAL).forEach(face => {
            const n = NORMAL[face];
            const ax = n.findIndex(v => v !== 0);
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                const p = [0, 0, 0];
                p[ax] = n[ax];
                const others = [0, 1, 2].filter(i => i !== ax);
                p[others[0]] = a; p[others[1]] = b;
                st.push({ p, n: n.slice(), c: FACE_COLOUR[face] });
            }
        });
        return st;
    }

    function turn(state, face, q) {
        const [axis, dir, inLayer] = MOVES[face];
        state.forEach(s => {
            if (!inLayer(s.p)) return;
            s.p = rot(s.p, axis, dir * q);
            s.n = rot(s.n, axis, dir * q);
        });
        return state;
    }

    function apply(state, alg) {
        parse(alg).forEach(([f, q]) => turn(state, f, q));
        return state;
    }

    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    function at(state, p, n) {
        const s = state.find(s => same(s.p, p) && same(s.n, n));
        return s ? s.c : null;
    }

    /** Turn the whole cube so that yellow is on top again (keeps the y it is held with). */
    function yellowUp(state) {
        const tries = ['', 'x', "x'", 'x2', 'z', "z'"];
        for (const t of tries) {
            const c = apply(state.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c })), t);
            if (at(c, [0, 1, 0], [0, 1, 0]) === 'Y') return c;
        }
        return state;
    }

    /** The case an algorithm solves, held as the algorithm starts. */
    function caseState(alg) {
        return yellowUp(apply(solved(), invert(alg)));
    }

    // Top row of each side, read from outside, left to right.
    const SIDE_CELLS = {
        F: { n: [0, 0, 1], cells: [[-1, 1, 1], [0, 1, 1], [1, 1, 1]] },
        R: { n: [1, 0, 0], cells: [[1, 1, 1], [1, 1, 0], [1, 1, -1]] },
        B: { n: [0, 0, -1], cells: [[1, 1, -1], [0, 1, -1], [-1, 1, -1]] },
        L: { n: [-1, 0, 0], cells: [[-1, 1, -1], [-1, 1, 0], [-1, 1, 1]] },
    };
    const SIDES = ['F', 'R', 'B', 'L'];

    /** The last layer: top (rows back→front, left→right) and the sides. */
    function lastLayer(state) {
        const top = [];
        for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) top.push(at(state, [x, 1, z], [0, 1, 0]));
        const sides = {};
        SIDES.forEach(f => { sides[f] = SIDE_CELLS[f].cells.map(p => at(state, p, SIDE_CELLS[f].n)); });
        return { top, sides };
    }

    /** True when everything below the last layer matches its centre. */
    function f2lSolved(state) {
        const centre = {};
        state.forEach(s => {
            const k = s.n.join();
            if (s.p.filter(v => v === 0).length === 2) centre[k] = s.c;
        });
        return state.every(s => s.p[1] === 1 || s.c === centre[s.n.join()]);
    }

    /** The layer after an AUF: U turns of the top layer, q quarter turns. */
    function aufLayer(ll, q) {
        const n = ((q % 4) + 4) % 4;
        let { top, sides } = ll;
        for (let i = 0; i < n; i++) {
            // U clockwise: the front row goes to the left side, etc.
            const t = top;
            top = [t[6], t[3], t[0], t[7], t[4], t[1], t[8], t[5], t[2]];
            sides = { F: sides.R, R: sides.B, B: sides.L, L: sides.F };
        }
        return { top, sides };
    }

    const ringIdx = c => RING.indexOf(c);
    /** 0 same, 2 opposite, 1 / 3 adjacent (to the right / left round the ring), -1 yellow involved. */
    function relation(a, b) {
        const i = ringIdx(a), j = ringIdx(b);
        if (i < 0 || j < 0) return -1;
        return ((j - i) % 4 + 4) % 4;
    }

    // Colours renamed by their place relative to the first side colour met,
    // so two layers that differ only by the colour scheme turned give the
    // same key. Yellow stays Y.
    function relKey(stickers) {
        const first = stickers.find(c => c !== 'Y');
        const base = first ? ringIdx(first) : 0;
        return stickers.map(c => c === 'Y' ? 'Y' : String(((ringIdx(c) - base) % 4 + 4) % 4)).join('');
    }

    const yellowMask = top => top.map(c => c === 'Y' ? '1' : '0').join('');

    /** What a pair of sides shows (with where yellow is on top). */
    function pairKey(ll, a, b) {
        return yellowMask(ll.top) + '|' + relKey(ll.sides[a].concat(ll.sides[b]));
    }

    /** The corners only, the same for every case of one COLL, up to AUF. */
    function cornerKey(ll) {
        const keys = [0, 1, 2, 3].map(q => {
            const l = aufLayer(ll, q);
            const corners = [];
            SIDES.forEach(f => { corners.push(l.sides[f][0], l.sides[f][2]); });
            return yellowMask(l.top) + '|' + relKey(corners);
        });
        return keys.sort()[0];
    }

    /** The whole layer, the same for one case in any AUF and colour scheme turn. */
    function fullKey(ll) {
        return [0, 1, 2, 3].map(q => {
            const l = aufLayer(ll, q);
            return yellowMask(l.top) + '|' + relKey(SIDES.reduce((a, f) => a.concat(l.sides[f]), []).concat(l.top));
        }).sort()[0];
    }

    // The algorithm seen in a mirror held to the R face: R ↔ L, and every
    // turn the other way round, except about the x axis: R becomes L' (the
    // same way round in space), so x and M stay as they are.
    const MIRROR = { R: 'L', L: 'R', r: 'l', l: 'r' };
    function mirror(alg) {
        return parse(alg).map(([f, q]) => {
            const g = MIRROR[f] || f;
            const keep = f === 'x' || f === 'M';
            return fmt([g, q === 2 || keep ? q : -q]);
        }).join(' ');
    }

    /** Oriented corners on top → the OCLL subset (H, Pi, T, U, L, S, AS). */
    function ocllOf(ll) {
        const t = ll.top;
        const up = [t[0], t[2], t[6], t[8]].filter(c => c === 'Y').length;
        const edgesUp = [t[1], t[3], t[5], t[7]].every(c => c === 'Y');
        return { up, edgesUp };
    }

    /** One side, described: what to look for on it. */
    function describeSide(row) {
        const [a, e, b] = row;
        const ya = a === 'Y', yb = b === 'Y';
        if (ya && yb) return { kind: 'twoYellow', edge: null };
        if (ya || yb) {
            const c = ya ? b : a;
            const r = relation(c, e);
            return { kind: r === 0 ? (ya ? 'blockRight' : 'blockLeft') : 'oneYellow', rel: r, side: ya ? 'right' : 'left' };
        }
        if (a === e && e === b) return { kind: 'bar' };
        if (a === b) return { kind: 'headlights', rel: relation(a, e) };
        if (a === e) return { kind: 'blockLeft', rel: relation(b, a) };
        if (e === b) return { kind: 'blockRight', rel: relation(a, b) };
        return { kind: 'none', rel: relation(a, b) };
    }

    /**
     * Every case of a list of {name, alg}: its layer, subset, COLL group
     * and how it is recognised. The list is the ZBLL set of algorithms.js.
     */
    function analyse(list) {
        const cases = list.map((item, i) => {
            const state = caseState(item.alg);
            const ll = lastLayer(state);
            const m = /^ZBLL (\w+) (\d+)$/.exec(item.name) || [];
            return {
                i, name: item.name, alg: item.alg, set: m[1] || '', num: +(m[2] || 0),
                state, ll, f2l: f2lSolved(state), ocll: ocllOf(ll),
                group: cornerKey(ll), key: fullKey(ll), moves: parse(item.alg).filter(([f]) => !/[xyz]/.test(f)).length,
            };
        });

        // The case the inverse solves, and the one the mirror solves: an
        // algorithm learnt gives these two almost for free.
        const byKey = new Map(cases.map(c => [c.key, c]));
        const caseOf = alg => { try { return byKey.get(fullKey(lastLayer(caseState(alg)))) || null; } catch (e) { return null; } };
        cases.forEach(c => {
            const inv = caseOf(invert(c.alg)), mir = caseOf(mirror(c.alg));
            c.inverse = inv ? inv.name : null;
            c.mirror = mir ? mir.name : null;
        });

        // What a set of adjacent sides shows, for every case in every AUF.
        // A case can be looked at from any side (the AUF comes after), so
        // for each case: which pairs of sides are enough on their own, and
        // if none is, which three.
        const PAIRS = [['F', 'R'], ['L', 'F'], ['R', 'B'], ['B', 'L']];
        const TRIPLES = [['L', 'F', 'R'], ['F', 'R', 'B'], ['B', 'L', 'F'], ['R', 'B', 'L']];
        const index = new Map();
        const look = (ll, faces) => yellowMask(ll.top) + '|' + relKey(faces.reduce((a, f) => a.concat(ll.sides[f]), []));
        cases.forEach(c => {
            for (let q = 0; q < 4; q++) {
                const l = aufLayer(c.ll, q);
                // Seen from the front, every view is (F R) or (L F R) of some AUF.
                [['F', 'R'], ['L', 'F', 'R']].forEach(faces => {
                    const k = faces.length + look(l, faces);
                    if (!index.has(k)) index.set(k, new Set());
                    index.get(k).add(c.i);
                });
            }
        });
        // A run of sides starting at F, R, B or L is the (F R) or (L F R)
        // view of the layer after that many AUFs.
        const START = { F: 0, R: 1, B: 2, L: 3 };
        const others = (c, faces) => {
            const q = faces.length === 2 ? START[faces[0]] : (START[faces[0]] + 1) % 4;
            const view = faces.length === 2 ? ['F', 'R'] : ['L', 'F', 'R'];
            return [...index.get(view.length + look(aufLayer(c.ll, q), view))].filter(j => j !== c.i);
        };
        cases.forEach(c => {
            c.pairs = PAIRS.filter(p => others(c, p).length === 0);
            c.bestPair = c.pairs[0] || null;
            c.twoSide = { FR: c.pairs.some(p => p[0] === 'F' && p[1] === 'R'), LF: c.pairs.some(p => p[0] === 'L' && p[1] === 'F'), any: c.pairs.length > 0 };
            if (c.bestPair) {
                c.triple = null;
                c.lookalikes = [];
            } else {
                c.triple = TRIPLES.find(t => others(c, t).length === 0) || null;
                const fewest = PAIRS.map(p => others(c, p)).sort((a, b) => a.length - b.length)[0];
                c.lookalikes = fewest.map(j => cases[j].name);
                c.lookPair = PAIRS.find(p => others(c, p).length === fewest.length);
            }
            c.sideInfo = {};
            SIDES.forEach(f => { c.sideInfo[f] = describeSide(c.ll.sides[f]); });
        });

        // COLL groups inside each subset, numbered in the order of the cases.
        const groups = [];
        const bySet = {};
        cases.forEach(c => {
            const sk = c.set;
            bySet[sk] = bySet[sk] || new Map();
            const m = bySet[sk];
            if (!m.has(c.group)) {
                const g = { set: sk, n: m.size + 1, key: c.group, cases: [] };
                m.set(c.group, g);
                groups.push(g);
            }
            const g = m.get(c.group);
            g.cases.push(c);
            c.groupN = g.n;
        });
        groups.forEach(g => {
            const first = g.cases[0];
            g.corners = {};
            SIDES.forEach(f => {
                const [a, , b] = first.ll.sides[f];
                g.corners[f] = a === 'Y' || b === 'Y' ? 'yellow' : a === b ? 'headlights' : relation(a, b) === 2 ? 'opposite' : 'adjacent';
            });
        });
        return { cases, groups, byKey };
    }

    /**
     * Does an algorithm solve a case (up to a last AUF)? For the visitor's
     * own choice of algorithm: it is kept only if it does.
     */
    function solvesCase(alg, c) {
        let state;
        try { state = caseState(alg); } catch (e) { return false; }
        return f2lSolved(state) && fullKey(lastLayer(state)) === c.key;
    }

    const api = {
        FACE_COLOUR, RING, SIDES, parse, invert, solved, apply, caseState, lastLayer, aufLayer,
        f2lSolved, relation, describeSide, cornerKey, fullKey, mirror, ocllOf, analyse, solvesCase,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.ZBCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
