/* ============================================================
   CubingHQ — the shortest cross, in any colour
   ------------------------------------------------------------
   For a 3x3 scramble, the fewest face turns that solve the cross of
   each colour, held on the bottom, as a CFOP solver plans it in
   inspection: and not one way, every shortest way (up to a limit),
   since the best one to execute is not always the first found.

   How. The four edges of the cross each have 24 places (12 edges,
   two ways round): 24^4 = 331 776 states. One table of every state's
   distance from the solved cross, made once (a breadth-first search,
   a fraction of a second), answers every colour: the cube is first
   turned to put that colour's centre on the bottom (white: z2,
   yellow: nothing, green: x', blue: x, red: z, orange: z'), and the
   edges are counted by where they belong (front, right, back, left
   of the bottom layer), so the goal is the same state every time.
   Then the solutions are walked out of the table, one step closer
   each turn, without two turns of one face in a row and with
   opposite faces in one order only.

   No DOM, no library: vcube-model.js for the cube. Exposed as
   window.CrossSolver, and as a CommonJS module for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const Model = (typeof module !== 'undefined' && module.exports)
        ? require('./vcube-model.js')
        : root.VCubeModel;

    const COLOURS = ['white', 'yellow', 'green', 'blue', 'red', 'orange'];
    const ROTATION = { white: 'z2', yellow: '', green: "x'", blue: 'x', red: 'z', orange: "z'" };
    const FACES = 'URFDLB';
    const MOVES = [];
    FACES.split('').forEach(f => ['', '2', "'"].forEach(s => MOVES.push(f + s)));
    const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

    // The 24 places of an edge: its position and the way its cross
    // colour faces.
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
    // Where the cross edges belong, in this order: front, right, back,
    // left of the bottom layer, cross colour facing down.
    const TARGETS = [[0, -1, 1], [1, -1, 0], [0, -1, -1], [-1, -1, 0]];
    const GOAL = TARGETS.reduce((n, p) => n * 24 + SLOT_INDEX[p.join(',') + '/0,-1,0'], 0);

    let built = null;
    function build() {
        if (built) return built;
        const moveTab = MOVES.map(name => {
            const mv = Model.parseMove(name);
            const R = Model.rotation(mv.axis, mv.q);
            return Int8Array.from(SLOTS.map(s => {
                if (mv.layers.indexOf(s.pos[mv.axis]) === -1) return SLOT_INDEX[s.pos.join(',') + '/' + s.dir.join(',')];
                return SLOT_INDEX[Model.mulVec(R, s.pos).join(',') + '/' + Model.mulVec(R, s.dir).join(',')];
            }));
        });
        const N = 24 * 24 * 24 * 24;
        const dist = new Int8Array(N).fill(-1);
        const queue = new Int32Array(N);
        let head = 0, tail = 0;
        dist[GOAL] = 0; queue[tail++] = GOAL;
        while (head < tail) {
            const s = queue[head++];
            const a = (s / 13824) | 0, b = ((s / 576) | 0) % 24, c = ((s / 24) | 0) % 24, d = s % 24;
            for (let m = 0; m < 18; m++) {
                const t = moveTab[m];
                const n = ((t[a] * 24 + t[b]) * 24 + t[c]) * 24 + t[d];
                if (dist[n] === -1) { dist[n] = dist[s] + 1; queue[tail++] = n; }
            }
        }
        built = { dist, moveTab };
        return built;
    }

    const colourAtPos = (cube, dir) => {
        for (const p of cube.pieces) {
            if (p.pos.filter(v => v).length !== 1) continue;
            const s = p.stickers[0];
            const d = Model.stickerDirection(p, s);
            if (d[0] === dir[0] && d[1] === dir[1] && d[2] === dir[2]) return s.colour;
        }
        return null;
    };

    /** The state of the cross of `colour` once the cube is turned to put it on the bottom. */
    function stateFor(cube, colour) {
        let n = 0;
        for (const t of TARGETS) {
            // The edge that belongs here: the cross colour and the colour
            // of the centre on that side.
            const side = colourAtPos(cube, [t[0], 0, t[2]]);
            const edge = cube.pieces.find(p => p.stickers.length === 2
                && p.stickers.some(s => s.colour === colour) && p.stickers.some(s => s.colour === side));
            const s = edge.stickers.find(x => x.colour === colour);
            n = n * 24 + SLOT_INDEX[edge.pos.join(',') + '/' + Model.stickerDirection(edge, s).join(',')];
        }
        return n;
    }

    /** Every shortest way from a state, up to `limit` of them. */
    function walk(state, limit) {
        const { dist, moveTab } = build();
        const out = [];
        const path = [];
        (function go(s, last, lastFace) {
            if (out.length >= limit) return;
            if (dist[s] === 0) { out.push(path.join(' ')); return; }
            const a = (s / 13824) | 0, b = ((s / 576) | 0) % 24, c = ((s / 24) | 0) % 24, d = s % 24;
            for (let m = 0; m < 18; m++) {
                const face = MOVES[m][0];
                if (face === last) continue;
                // Opposite faces commute: U D and D U are one solution.
                if (OPPOSITE[face] === last && FACES.indexOf(face) < FACES.indexOf(last)) continue;
                const t = moveTab[m];
                const n = ((t[a] * 24 + t[b]) * 24 + t[c]) * 24 + t[d];
                if (dist[n] !== dist[s] - 1) continue;
                path.push(MOVES[m]);
                go(n, face, lastFace);
                path.pop();
                if (out.length >= limit) return;
            }
        })(state, '', '');
        return out;
    }

    /**
     * A scramble → for each colour (in `colours`, all six by default):
     *   { colour, rotation, length, solutions: ["R D2 F'", ...] }
     * sorted from the shortest. Moves after the rotation, as held.
     */
    function solve(scramble, opts = {}) {
        const colours = opts.colours || COLOURS;
        const limit = opts.limit || 6;
        const base = Model.applyAlg(Model.solved(), scramble || '');
        const out = [];
        for (const colour of colours) {
            const cube = JSON.parse(JSON.stringify(base));
            if (ROTATION[colour]) Model.applyAlg(cube, ROTATION[colour]);
            const state = stateFor(cube, colour);
            const solutions = walk(state, limit);
            out.push({ colour, rotation: ROTATION[colour], length: build().dist[state], solutions });
        }
        return out.sort((a, b) => a.length - b.length || COLOURS.indexOf(a.colour) - COLOURS.indexOf(b.colour));
    }

    /** Is the cross of `colour` solved on the bottom of this cube? (For the tests.) */
    function crossSolved(cube, colour) {
        return stateFor(cube, colour) === GOAL && colourAtPos(cube, [0, -1, 0]) === colour;
    }

    const api = { solve, crossSolved, COLOURS, ROTATION, _build: build, _parts: { SLOT_INDEX, SLOTS, TARGETS, GOAL, MOVES, OPPOSITE, FACES, stateFor, colourAtPos } };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    root.CrossSolver = api;

    // ======================================================================
    // The panel under the timer's scramble
    // ======================================================================
    // "Cross" beside the scramble opens it: for the scramble on screen, the
    // shortest cross in each colour (or the one colour chosen), its length,
    // and the moves behind "Show", so the cross can be planned in
    // inspection first and checked after. 3x3 events only.
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const KEY = 'chq_cross_panel';
    const HEX = { white: '#f4f6f5', yellow: '#ffd500', green: '#00b04f', blue: '#1f5fd1', red: '#d8273e', orange: '#ff8c00' };
    const ui = { open: false, colour: 'all', hide: true, shown: {}, scramble: '', event: '333', result: null, solving: false };

    function load() {
        try {
            const v = JSON.parse(localStorage.getItem(KEY) || '{}');
            ui.open = !!v.open;
            if (v.colour === 'all' || COLOURS.includes(v.colour)) ui.colour = v.colour;
            if (typeof v.hide === 'boolean') ui.hide = v.hide;
        } catch (e) { /* private mode */ }
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify({ open: ui.open, colour: ui.colour, hide: ui.hide })); } catch (e) { /* private mode */ } }

    const is3x3 = ev => ev === '333' || ev === '333oh';
    const colourName = c => T('cross.c.' + c, c);

    function compute() {
        ui.result = null;
        ui.shown = {};
        if (!ui.open || !ui.scramble || !is3x3(ui.event) || !root.VCubeModel) return;
        try { ui.result = solve(ui.scramble, { limit: 4 }); } catch (e) { ui.result = null; }
    }

    function render() {
        const box = document.getElementById('cs-cross');
        const btn = document.getElementById('cs-btn-cross');
        if (btn) btn.setAttribute('aria-pressed', ui.open ? 'true' : 'false');
        if (!box) return;
        box.hidden = !ui.open;
        box.classList.toggle('is-solving', ui.solving);
        if (!ui.open) { box.innerHTML = ''; return; }
        const opts = ['all'].concat(COLOURS).map(c => `<option value="${c}"${ui.colour === c ? ' selected' : ''}>${esc(c === 'all' ? T('cross.all', 'All colours') : colourName(c))}</option>`).join('');
        let h = `<div class="cs-cross-head">
                <h3 class="cs-cross-title" id="cs-cross-title">${esc(T('cross.title', 'Shortest cross'))}</h3>
                <label class="cs-cross-pick"><span class="cs-sr">${esc(T('cross.colour', 'Colour'))}</span><select class="cs-input" data-cross="colour">${opts}</select></label>
                <label class="cs-cross-hide"><input type="checkbox" data-cross="hide"${ui.hide ? ' checked' : ''}> ${esc(T('cross.hideOpt', 'Hide the moves until I ask'))}</label>
            </div>`;
        if (!is3x3(ui.event)) h += `<p class="cs-cross-note">${esc(T('cross.only333', 'The cross is worked out for 3x3 only.'))}</p>`;
        else if (!ui.result) h += `<p class="cs-cross-note">${esc(T('cross.waiting', 'Waiting for the scramble…'))}</p>`;
        else {
            const rows = ui.result.filter(r => ui.colour === 'all' || r.colour === ui.colour);
            h += '<ul class="cs-cross-list">';
            for (const r of rows) {
                const open = !ui.hide || ui.shown[r.colour];
                const first = r.solutions[0] || '';
                const moves = (r.rotation ? `<i>${esc(r.rotation)}</i> ` : '') + esc(first);
                h += `<li class="cs-cross-row">
                    <span class="cs-cross-dot" style="--c:${HEX[r.colour]}" aria-hidden="true"></span>
                    <span class="cs-cross-name">${esc(colourName(r.colour))}</span>
                    <span class="cs-cross-len">${esc(T('cross.moves', '{n} moves').replace('{n}', r.length))}</span>
                    ${open
                        ? `<span class="cs-cross-moves">${moves}${r.solutions.length > 1 ? `<small>${esc(T('cross.others', 'also'))}: ${r.solutions.slice(1, 3).map(esc).join(' · ')}</small>` : ''}</span>`
                        : `<button type="button" class="cs-cross-show" data-cross-show="${r.colour}" aria-label="${esc(T('cross.showAria', 'Show the {c} cross').replace('{c}', colourName(r.colour)))}">${esc(T('cross.show', 'Show'))}</button>`}
                </li>`;
            }
            h += '</ul>';
            h += `<p class="cs-cross-note">${esc(T('cross.held', 'Held with the cross on the bottom; the first moves turn the cube there.'))}</p>`;
        }
        box.innerHTML = h;
    }

    document.addEventListener('DOMContentLoaded', () => {
        load();
        const TM = root.TimerModule;
        if (TM && TM.getCurrentScramble) { ui.scramble = TM.getCurrentScramble() || ''; ui.event = TM.getCurrentEvent ? TM.getCurrentEvent() : '333'; }
        compute(); render();
        const btn = document.getElementById('cs-btn-cross');
        if (btn) btn.addEventListener('click', () => { ui.open = !ui.open; save(); compute(); render(); });
        const box = document.getElementById('cs-cross');
        if (!box) return;
        // A tap here is not a tap on the timer.
        ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
        box.addEventListener('click', (e) => {
            const s = e.target.closest('[data-cross-show]');
            if (s) { ui.shown[s.dataset.crossShow] = true; render(); }
        });
        box.addEventListener('change', (e) => {
            const t = e.target;
            if (t.dataset.cross === 'colour') { ui.colour = t.value; save(); render(); }
            if (t.dataset.cross === 'hide') { ui.hide = t.checked; save(); render(); }
        });
    });
    document.addEventListener('cs-scramble-changed', (e) => {
        ui.scramble = (e.detail && e.detail.scramble) || '';
        ui.event = (e.detail && e.detail.event) || '333';
        compute(); render();
    });
    // Out of the way while the clock runs.
    document.addEventListener('cs-phase', (e) => {
        const solving = !!(e.detail && e.detail.phase === 'running');
        if (solving !== ui.solving) { ui.solving = solving; const box = document.getElementById('cs-cross'); if (box) box.classList.toggle('is-solving', solving); }
    });
    document.addEventListener('app-language-changed', render);
})(typeof self !== 'undefined' ? self : this);
