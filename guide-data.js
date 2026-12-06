/* ============================================================
   CubingHQ — the beginner's guide: what each 3D picture shows
   ------------------------------------------------------------
   The guide (guide.js) teaches the 3x3 layer by layer in eight steps,
   with yellow on top (as in the PDF it is based on):

     1 daisy      white edges round the yellow centre   R / F' / F U' R
     2 cross      white cross, sides matched             D, then F2
     3 corners    first layer                            R U R' U'
     4 middle     second layer                           U R U R' U' y L' U' L U
                                                         U' L' U' L U y' R U R' U'
     5 ycross     yellow cross                           F R U R' U' F'
     6 yedges     yellow edges matched                   R U R' U R U2 R' U
     7 yplace     yellow corners in place                U R U' L' U R' U' L
     8 twist      yellow corners turned (white on top)   R U R' U', then D

   Every picture is a real cube: `setup` is applied to a solved cube
   (hidden), then the player animates `alg`. `focus` says which pieces
   keep their colours (the rest are grey, as in the PDF), and `goal`
   is what must be true once `alg` is done — and not before.
   scripts/test_guide.js checks every one against vcube-model.js.

   The model has white on U and green on F; "z2" first holds it the
   guide's way (yellow up, green in front, orange on the right).

   Exposes window.GuideData (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    const Model = root.VCubeModel || (typeof require === 'function' ? require('./vcube-model.js') : null);
    if (!Model) return;
    const inv = Model.invert;

    const S = "R U R' U'";                                  // steps 3 and 8
    const RIGHT = "U R U R' U' y L' U' L U";                // step 4, edge to the right
    const LEFT = "U' L' U' L U y' R U R' U'";               // step 4, edge to the left
    const FRURUF = "F R U R' U' F'";                        // step 5
    const SUNE_U = "R U R' U R U2 R' U";                    // step 6
    const CORNERS = "U R U' L' U R' U' L";                  // step 7
    const rep = (a, n) => Array(n).fill(a).join(' ');
    const TWIST = `${rep(S, 2)} D ${rep(S, 4)} D'`;         // step 8, the PDF's example
    const TWIST_START = inv(TWIST);                         // white on top, two corners to turn

    const ALGS = { S, RIGHT, LEFT, FRURUF, SUNE_U, CORNERS, TWIST };

    // ---- the pictures ---------------------------------------------------
    // focus: all | centres | edges | corners | daisy | layer1 | f2l
    const DEMOS = {
        // Before starting
        'p-centres': { setup: 'z2', alg: '', focus: 'centres' },
        'p-edges': { setup: 'z2', alg: '', focus: 'edges' },
        'p-corners': { setup: 'z2', alg: '', focus: 'corners' },
        'hold': { setup: 'z2', alg: '', focus: 'all' },

        // 1 · the daisy (yellow up)
        'd-goal': { setup: 'z2 F2 R2 B2 L2', alg: '', focus: 'daisy', goal: 'daisy' },
        'd-1': { setup: 'z2 F2 B2 L2 R', alg: 'R', focus: 'daisy', goal: 'daisy' },
        'd-2': { setup: "z2 R2 B2 L2 F'", alg: "F'", focus: 'daisy', goal: 'daisy' },
        'd-3': { setup: `z2 F2 R2 B2 L2 ${inv("F U' R")}`, alg: "F U' R", focus: 'daisy', goal: 'daisy' },
        'd-4': { setup: 'z2 R2 B2 L2 U', alg: "U' F2", focus: 'daisy', goal: 'daisy' },

        // 2 · the white cross (white up, blue in front)
        'c-one': { setup: 'y2 F2 B2 L2 D', alg: "D' F2", focus: 'daisy', goal: 'edge:blue' },
        'c-all': { setup: 'y2 F2 B2 L2 D', alg: "D' F2 L2 B2", focus: 'daisy', goal: 'cross' },
        'c-flip': { setup: 'y2', alg: 'z2', focus: 'daisy', goal: 'crossDown' },

        // 3 · the first layer (white down)
        'f-1': { setup: `z2 ${inv(S)}`, alg: S, focus: 'layer1', goal: 'corners' },
        'f-3': { setup: `z2 ${inv(rep(S, 3))}`, alg: rep(S, 3), focus: 'layer1', goal: 'corners' },
        'f-5': { setup: `z2 ${inv(rep(S, 5))}`, alg: rep(S, 5), focus: 'layer1', goal: 'corners' },
        'f-above': { setup: `z2 ${inv('U ' + S)}`, alg: `U ${S}`, focus: 'layer1', goal: 'corners' },
        'f-stuck': { setup: `z2 ${rep(S, 4)}`, alg: rep(S, 2), focus: 'layer1', goal: 'corners' },
        'f-goal': { setup: 'z2', alg: '', focus: 'layer1' },

        // 4 · the second layer
        'm-right': { setup: `z2 ${inv(RIGHT)}`, alg: RIGHT, focus: 'f2l', goal: 'middle' },
        'm-left': { setup: `z2 ${inv(LEFT)}`, alg: LEFT, focus: 'f2l', goal: 'middle' },
        'm-flip': { setup: `z2 ${inv('y ' + LEFT)} U ${RIGHT} y'`, alg: `${RIGHT} y' U ${RIGHT}`, focus: 'f2l', goal: 'middle' },
        'm-goal': { setup: 'z2', alg: '', focus: 'f2l' },

        // 5 · the yellow cross
        'y-dot': { setup: `z2 ${inv(`${FRURUF} U2 ${FRURUF} ${FRURUF}`)}`, alg: `${FRURUF} U2`, focus: 'all', goal: 'pattern:BL', from: 'pattern:' },
        'y-l': { setup: `z2 ${inv(FRURUF)} ${inv(FRURUF)}`, alg: FRURUF, focus: 'all', goal: 'pattern:RL', from: 'pattern:BL' },
        'y-line': { setup: `z2 ${inv(FRURUF)}`, alg: FRURUF, focus: 'all', goal: 'ycross', from: 'pattern:RL' },

        // 6 · the yellow edges
        'e-adj': { setup: `z2 ${inv(SUNE_U)}`, alg: SUNE_U, focus: 'all', goal: 'yedges', from: 'edges:BR' },
        'e-opp': { setup: `z2 ${inv(`${SUNE_U} U y ${SUNE_U}`)}`, alg: `${SUNE_U} U y ${SUNE_U}`, focus: 'all', goal: 'yedges', from: 'edges:RL' },

        // 7 · the yellow corners in place
        'k-one': { setup: `z2 ${inv(CORNERS)}`, alg: CORNERS, focus: 'all', goal: 'yplace' },
        'k-none': { setup: `z2 ${inv(`${CORNERS} y ${CORNERS}`)}`, alg: `${CORNERS} y ${CORNERS}`, focus: 'all', goal: 'yplace' },

        // 8 · the yellow corners turned (white on top from here)
        't-flip': { setup: `${TWIST_START} z2`, alg: 'z2', focus: 'all', goal: 'whiteUp' },
        't-right': { setup: TWIST_START, alg: '', focus: 'all', goal: 'twist:right' },
        't-front': { setup: `${TWIST_START} ${rep(S, 2)} D`, alg: '', focus: 'all', goal: 'twist:front' },
        't-ex': { setup: TWIST_START, alg: TWIST, focus: 'all', goal: 'solved' },
    };

    // The faces and moves for "Reading the moves" (each from a solved cube).
    const MOVE_GROUPS = [
        ['R', "R'", 'R2'], ['L', "L'", 'L2'], ['U', "U'", 'U2'],
        ['D', "D'", 'D2'], ['F', "F'", 'F2'], ['B', "B'", 'B2'],
    ];
    const ROTATIONS = [['x', "x'", 'x2'], ['y', "y'", 'y2'], ['z', "z'", 'z2']];

    // The quick summary: step, picture, algorithm.
    const SUMMARY = [
        { step: 1, demo: 'd-goal', alg: "R · F' · F U' R" },
        { step: 2, demo: 'c-all', alg: 'D · F2' },
        { step: 3, demo: 'f-1', alg: S },
        { step: 4, demo: 'm-right', alg: RIGHT },
        { step: 4, demo: 'm-left', alg: LEFT, key: 'left' },
        { step: 5, demo: 'y-line', alg: FRURUF },
        { step: 6, demo: 'e-adj', alg: SUNE_U },
        { step: 7, demo: 'k-one', alg: CORNERS },
        { step: 8, demo: 't-right', alg: S },
    ];

    // ---- states -----------------------------------------------------------
    function stateAt(setup) {
        const c = Model.solved();
        if (setup) Model.applyAlg(c, setup);
        return c;
    }
    /** The cube after setup and then each move of alg: [start, after 1, ...]. */
    function states(demo) {
        const c = stateAt(demo.setup);
        const out = [clone(c)];
        for (const mv of Model.parseAlg(demo.alg || '')) {
            Model.applyMove(c, mv);
            out.push(clone(c));
        }
        return out;
    }
    function clone(c) {
        return { pieces: c.pieces.map(p => ({ id: p.id, home: p.home, stickers: p.stickers, pos: p.pos.slice(), orient: p.orient.map(r => r.slice()) })) };
    }
    const tokens = alg => Model.parseAlg(alg || '').map(m => m.name);

    // ---- which pieces keep their colours --------------------------------
    const colours = p => p.stickers.map(s => s.colour);
    const has = (p, c) => colours(p).indexOf(c) !== -1;
    const FOCUS = {
        all: () => true,
        centres: p => p.stickers.length === 1,
        edges: p => p.stickers.length === 2,
        corners: p => p.stickers.length === 3,
        daisy: p => p.stickers.length === 1 || (p.stickers.length === 2 && has(p, 'white')),
        layer1: p => p.stickers.length === 1 || has(p, 'white'),
        f2l: p => p.stickers.length === 1 || !has(p, 'yellow'),
    };
    function focusIds(demo) {
        const f = FOCUS[demo.focus] || FOCUS.all;
        return Model.solved().pieces.filter(f).map(p => p.id);
    }

    // ---- goals (measured against the centres, however the cube is held) --
    const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const dirOf = (p, colour) => Model.stickerDirection(p, p.stickers.find(s => s.colour === colour));
    const centreDir = (c, colour) => dirOf(c.pieces.find(p => p.stickers.length === 1 && p.stickers[0].colour === colour), colour);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const find = (c, list) => c.pieces.find(p => p.stickers.length === list.length && list.every(x => has(p, x)));
    /** Every sticker of the piece faces the centre of its colour. */
    const pieceSolved = (c, p) => p.stickers.every(s => eq(Model.stickerDirection(p, s), centreDir(c, s.colour)));

    // The four edge places on top, by the face they touch (as the cube is held now).
    const TOP_EDGE = { B: [0, 1, -1], R: [1, 1, 0], F: [0, 1, 1], L: [-1, 1, 0] };
    const SIDE_DIR = { B: [0, 0, -1], R: [1, 0, 0], F: [0, 0, 1], L: [-1, 0, 0] };
    const pieceAt = (c, pos) => c.pieces.find(p => eq(p.pos, pos));
    /** Which top edges show yellow on top: "BL", "RL", "" (a dot)... */
    function yellowPattern(c) {
        return Object.keys(TOP_EDGE).filter(k => Model.colourAt(c, 'U', TOP_EDGE[k]) === 'yellow').join('');
    }
    /** Which top edges match the centre beside them. */
    function matchedEdges(c) {
        return Object.keys(TOP_EDGE).filter(k => {
            const centre = pieceAt(c, SIDE_DIR[k]).stickers[0].colour;
            const side = { B: 'B', R: 'R', F: 'F', L: 'L' }[k];
            return Model.colourAt(c, side, TOP_EDGE[k]) === centre;
        }).join('');
    }

    function check(goal, c) {
        const learnDone = id => (root.VCubeLearn || (typeof require === 'function' ? require('./vcube-learn.js') : null)).done(id, c);
        if (goal === 'daisy') {
            const Y = centreDir(c, 'yellow');
            return c.pieces.filter(p => p.stickers.length === 2 && has(p, 'white'))
                .every(p => dot(p.pos, Y) === 1 && eq(dirOf(p, 'white'), Y));
        }
        if (/^edge:/.test(goal)) return pieceSolved(c, find(c, ['white', goal.slice(5)]));
        if (goal === 'cross') return learnDone('cross');
        if (goal === 'crossDown') return learnDone('cross') && eq(centreDir(c, 'white'), [0, -1, 0]);
        if (goal === 'whiteUp') return eq(centreDir(c, 'white'), [0, 1, 0]);
        if (['corners', 'middle', 'ycross', 'yedges', 'yplace'].indexOf(goal) !== -1) return learnDone(goal);
        if (/^pattern:/.test(goal)) return learnDone('middle') && yellowPattern(c) === goal.slice(8);
        if (/^edges:/.test(goal)) return learnDone('ycross') && matchedEdges(c) === goal.slice(6);
        if (/^twist:/.test(goal)) {
            // White on top, the corner down at front right shows yellow to the right / front.
            const p = pieceAt(c, [1, -1, 1]);
            return eq(centreDir(c, 'white'), [0, 1, 0]) && has(p, 'yellow') &&
                eq(dirOf(p, 'yellow'), goal === 'twist:right' ? [1, 0, 0] : [0, 0, 1]);
        }
        if (goal === 'solved') return Model.isSolved(c);
        throw new Error('Unknown goal: ' + goal);
    }

    const api = { ALGS, DEMOS, MOVE_GROUPS, ROTATIONS, SUMMARY, states, stateAt, tokens, focusIds, check, yellowPattern, matchedEdges };
    root.GuideData = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
