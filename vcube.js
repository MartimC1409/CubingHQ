/* ============================================================
   CubingHQ — the virtual cube (view and controls)
   ------------------------------------------------------------
   Draws vcube-model.js as a 3D cube made of plain elements with
   CSS 3D transforms: no library and no canvas. Every sticker is an
   element, so the browser itself says which one a finger or the
   mouse went down on, which is what makes turning by touch reliable.

   Controls
     - Drag a sticker: its layer turns the way you dragged (one quarter
       turn per drag). The two layers through a sticker are the two
       axes along the face; the one whose motion on screen best matches
       the drag wins.
     - Drag anywhere else on the stage: turn the whole view.
     - Keyboard: csTimer's virtual cube keys (I = R, K = R', J = U,
       F = U', ...), from generateCubeKeyMapping in csTimer's
       src/js/twisty/twistynnn.js.

   Built the first time the view opens (window.VCube.open()).
   ============================================================ */
(function () {
    'use strict';

    const Model = window.VCubeModel;
    if (!Model) return;
    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);

    // ---- keys -------------------------------------------------------
    // Letters by the character typed (as csTimer, which reads keyCode);
    // punctuation and digits by position (e.code), since their characters
    // move around between keyboard layouts.
    const KEY_LETTERS = {
        i: 'R', k: "R'", w: 'B', o: "B'", s: 'D', l: "D'", d: 'L', e: "L'",
        j: 'U', f: "U'", h: 'F', g: "F'",
        u: 'r', m: "r'", v: 'l', r: "l'",
        t: 'x', y: 'x', n: "x'", b: "x'", ';': 'y', a: "y'", p: 'z', q: "z'",
        z: 'd', c: "u'", x: "M'",
    };
    const KEY_CODES = {
        Semicolon: 'y', Comma: 'u', Period: "M'", Slash: "d'",
        Digit5: 'M', Digit6: 'M', Digit1: "S'", Digit0: 'S', Digit2: 'E', Digit9: "E'",
    };
    // For the key list on the page: [key label, move].
    const KEY_LIST = [
        ['I', 'R'], ['K', "R'"], ['D', 'L'], ['E', "L'"], ['J', 'U'], ['F', "U'"],
        ['S', 'D'], ['L', "D'"], ['H', 'F'], ['G', "F'"], ['W', 'B'], ['O', "B'"],
        ['U', 'r'], ['M', "r'"], ['V', 'l'], ['R', "l'"], [',', 'u'], ['C', "u'"], ['Z', 'd'], ['/', "d'"],
        ['5 / 6', 'M'], ['X / .', "M'"], ['2', 'E'], ['9', "E'"], ['0', 'S'], ['1', "S'"],
        ['T / Y', 'x'], ['B / N', "x'"], [';', 'y'], ['A', "y'"], ['P', 'z'], ['Q', "z'"],
    ];

    // ---- 3D maths (floats, cube coordinates: x right, y up, z front) ----
    function rotFloat(axis, rad) {
        const c = Math.cos(rad), s = Math.sin(rad);
        if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
        if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
        return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
    }
    const mul = Model.mulMat;
    const mulV = Model.mulVec;
    function cross(a, b) {
        return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    }
    /** CSS matrix3d for rotation R (cube coords) and translation t, CSS y down. */
    function cssMatrix(R, t) {
        // F R F with F = diag(1, -1, 1): flip y in and out.
        const f = [1, -1, 1];
        const m = (i, j) => f[i] * R[i][j] * f[j];
        const tx = t ? t[0] : 0, ty = t ? -t[1] : 0, tz = t ? t[2] : 0;
        const n = v => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6));
        return `matrix3d(${n(m(0, 0))},${n(m(1, 0))},${n(m(2, 0))},0,${n(m(0, 1))},${n(m(1, 1))},${n(m(2, 1))},0,${n(m(0, 2))},${n(m(1, 2))},${n(m(2, 2))},0,${n(tx)},${n(ty)},${n(tz)},1)`;
    }

    // A piece's six faces: their direction in the piece and the CSS that puts
    // a square there.
    const FACES = [
        { n: [1, 0, 0], css: 'rotateY(90deg)' },
        { n: [-1, 0, 0], css: 'rotateY(-90deg)' },
        { n: [0, 1, 0], css: 'rotateX(90deg)' },
        { n: [0, -1, 0], css: 'rotateX(-90deg)' },
        { n: [0, 0, 1], css: '' },
        { n: [0, 0, -1], css: 'rotateY(180deg)' },
    ];

    // A fixed view, straight at the front and 45 degrees from above: the top
    // and the front face, as a cube is held. The cube itself turns (x, y),
    // not the view.
    const DEFAULT_VIEW = () => rotFloat(0, 45 * Math.PI / 180);
    // The camera is close: 2 * sqrt(2) cube widths from the centre, i.e.
    // 6 * sqrt(2) pieces. From there the eye looks steeply enough through
    // the gaps of the hollow cube to see the bottom layer from inside:
    // between the front's middle and bottom rows, the bottom sticker of the
    // DF edge (and of the DFL and DFR corners); between its top and middle
    // rows, the D centre and, at the sides, the DL and DR edges. From
    // further away those gaps show the D centre and the black between
    // stickers instead, and a cross on the bottom cannot be checked.
    const EYE = 6 * Math.SQRT2;

    const st = {
        built: false,
        cube: null,
        view: DEFAULT_VIEW(),
        size: 60,
        els: [],            // piece id -> element
        queue: [],
        anim: null,
        moves: 0,
        scrambled: false,
        scramble: '',
        solvedShown: false,
        busyScramble: false,
    };

    let scene, cubeEl, statusEl, scrambleEl;

    function $(id) { return document.getElementById(id); }

    // ---- drawing ----------------------------------------------------
    function build() {
        scene = $('vcube-scene');
        statusEl = $('vcube-status');
        scrambleEl = $('vcube-scramble');
        if (!scene) return false;
        st.cube = Model.solved();
        cubeEl = document.createElement('div');
        cubeEl.className = 'vc-cube';
        st.els = st.cube.pieces.map(p => {
            const el = document.createElement('div');
            el.className = 'vc-piece';
            el.dataset.piece = p.id;
            // Hollow: no body, only the stickers, floating where the faces
            // are. Each sticker shows from both sides, so the far ones are
            // seen through the gaps, from inside. Behind each sticker an
            // invisible square, seen from the front only, takes the drags.
            for (const face of FACES) {
                const sticker = p.stickers.find(s => s.normal.join(',') === face.n.join(','));
                if (!sticker) continue;
                const place = `${face.css} translateZ(calc(var(--vc-s) / 2))`;
                const f = document.createElement('div');
                f.className = 'vc-face vc-outer';
                f.dataset.n = face.n.join(',');
                f.style.transform = place;
                const s = document.createElement('div');
                s.className = `vc-sticker vc-${sticker.colour}`;
                s.style.transform = place;
                el.appendChild(s);
                el.appendChild(f);
            }
            cubeEl.appendChild(el);
            return el;
        });
        scene.appendChild(cubeEl);
        bindPointer();
        renderKeyList();
        resize();
        if (window.ResizeObserver) new ResizeObserver(resize).observe(scene);
        st.built = true;
        return true;
    }

    function resize() {
        if (!scene) return;
        const w = scene.clientWidth || 300;
        const h = scene.clientHeight || 300;
        // Seen from there, the cube is 4 pieces wide at its nearest edge (the
        // front of the top face) and 4.25 tall, centred.
        st.size = Math.max(28, Math.floor(Math.min(w / 4.8, h / 4.9)));
        scene.style.setProperty('--vc-s', st.size + 'px');
        scene.style.perspective = Math.round(st.size * EYE) + 'px';
        renderAll();
    }

    function pieceTransform(p, extra) {
        const R = extra ? mul(extra, p.orient) : p.orient;
        const pos = p.pos.map(v => v * st.size);
        return cssMatrix(R, extra ? mulV(extra, pos) : pos);
    }

    function renderAll() {
        if (!cubeEl) return;
        cubeEl.style.transform = cssMatrix(st.view);
        for (const p of st.cube.pieces) st.els[p.id].style.transform = pieceTransform(p);
    }

    // ---- turning ----------------------------------------------------
    // 0: a turn is done at once, with no animation. Demonstrations (Show,
    // a case's solution, a replay) set a duration while they play.
    let BASE_MS = 0;

    /** Queue a move. `source` (user, show, undo) goes out with the move's event. */
    function turn(name, source) {
        const mv = Model.parseMove(name);
        if (!mv) return false;
        mv.source = source || 'user';
        st.queue.push(mv);
        // Typing ahead: the more is waiting, the quicker each one goes.
        if (st.anim && st.queue.length > 2) finishAnim();
        if (!st.anim) nextAnim();
        return true;
    }

    function nextAnim() {
        const mv = st.queue.shift();
        if (!mv) return;
        const pieces = st.cube.pieces.filter(p => mv.layers.indexOf(p.pos[mv.axis]) !== -1);
        const dur = (Math.abs(mv.q) === 2 ? 1.5 : 1) * BASE_MS / (1 + st.queue.length);
        if (pv) renderAll();                 // a wiggling layer goes back first
        st.anim = { mv, pieces, start: performance.now(), dur };
        if (dur <= 0) { finishAnim(); return; }
        requestAnimationFrame(step);
    }

    function step(now) {
        const a = st.anim;
        if (!a) return;
        const p = Math.min(1, (now - a.start) / a.dur);
        if (p >= 1) { finishAnim(); return; }
        const e = 1 - Math.pow(1 - p, 3);
        const R = rotFloat(a.mv.axis, a.mv.q * e * Math.PI / 2);
        for (const piece of a.pieces) st.els[piece.id].style.transform = pieceTransform(piece, R);
        requestAnimationFrame(step);
    }

    function finishAnim() {
        const a = st.anim;
        if (!a) return;
        st.anim = null;
        Model.applyMove(st.cube, a.mv);
        for (const piece of a.pieces) st.els[piece.id].style.transform = pieceTransform(piece);
        // Rotations of the whole cube are not moves.
        if (!(a.mv.layers.length === 3)) st.moves++;
        afterMove();
        // For the tutor (vcube-tutor.js): every move, once it is on the model.
        document.dispatchEvent(new CustomEvent('vcube-move', { detail: { name: a.mv.name, source: a.mv.source || 'user' } }));
        if (st.queue.length) nextAnim();
    }

    function afterMove() {
        if (st.scrambled && !st.solvedShown && Model.isSolved(st.cube)) {
            st.solvedShown = true;
            st.scrambled = false;
        }
        renderStatus();
    }

    function renderStatus() {
        if (!statusEl) return;
        let text;
        if (st.solvedShown) {
            text = T('vcube.solved', 'Solved in {n} moves!').replace('{n}', st.moves);
            statusEl.dataset.state = 'solved';
        } else {
            text = T('vcube.moves', 'Moves: {n}').replace('{n}', st.moves);
            statusEl.dataset.state = st.scrambled ? 'solving' : 'idle';
        }
        statusEl.textContent = text;
        if (scrambleEl) {
            scrambleEl.textContent = st.scramble;
            scrambleEl.hidden = !st.scramble;
        }
    }

    function reset() {
        st.queue = [];
        st.anim = null;
        st.cube = Model.solved();
        st.moves = 0;
        st.scrambled = false;
        st.solvedShown = false;
        st.scramble = '';
        renderAll();
        renderStatus();
    }

    async function scramble() {
        if (st.busyScramble) return;
        st.busyScramble = true;
        const btn = $('vcube-scramble-btn');
        if (btn) btn.disabled = true;
        if (statusEl) statusEl.textContent = T('vcube.generating', 'Generating a scramble…');
        let alg = '';
        try {
            alg = window.ScrambleEngine ? await window.ScrambleEngine.get('333') : '';
        } catch (e) { alg = ''; }
        let cube = Model.solved();
        try { Model.applyAlg(cube, alg); } catch (e) { alg = ''; }
        if (!alg) {
            // No scramble program: 25 random face turns, no axis twice running.
            const faces = 'RLUDFB';
            const out = [];
            let last = -1;
            while (out.length < 25) {
                const i = Math.floor(Math.random() * 6);
                if (i >> 1 === last >> 1 && last >= 0) continue;
                last = i;
                out.push(faces[i] + ['', "'", '2'][Math.floor(Math.random() * 3)]);
            }
            alg = out.join(' ');
            cube = Model.applyAlg(Model.solved(), alg);
        }
        st.queue = [];
        st.anim = null;
        st.cube = cube;
        st.moves = 0;
        st.scrambled = true;
        st.solvedShown = false;
        st.scramble = alg;
        st.busyScramble = false;
        if (btn) btn.disabled = false;
        renderAll();
        renderStatus();
        // For the solve's clock and analysis (vcube-replay.js).
        document.dispatchEvent(new CustomEvent('vcube-scrambled', { detail: { scramble: alg } }));
    }

    // ---- pointer ----------------------------------------------------
    function bindPointer() {
        let drag = null;

        scene.addEventListener('pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            const face = e.target.closest('.vc-face.vc-outer');
            const pieceEl = face && face.closest('.vc-piece');
            drag = {
                id: e.pointerId,
                x: e.clientX, y: e.clientY,
                mode: pieceEl ? 'turn' : 'view',
                piece: pieceEl ? Number(pieceEl.dataset.piece) : -1,
                normal: face ? face.dataset.n.split(',').map(Number) : null,
                done: false,
            };
            try { scene.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
            e.preventDefault();
        });

        scene.addEventListener('pointermove', (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            if (drag.done || st.locked) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            if (Math.hypot(dx, dy) < Math.max(10, st.size * 0.3)) return;
            drag.done = true;
            if (drag.mode === 'view') {
                // Beside the cube: turn the whole cube the way of the drag
                // (right: the front goes right, y'; up: the front goes up, x).
                turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "y'" : 'y') : (dy < 0 ? 'x' : "x'"));
                return;
            }
            const name = moveForDrag(drag.piece, drag.normal, dx, dy);
            if (name) {
                if (window.VCube && typeof window.VCube._onDrag === 'function') window.VCube._onDrag(name);
                turn(name);
            }
        });

        const end = (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            drag = null;
        };
        scene.addEventListener('pointerup', end);
        scene.addEventListener('pointercancel', end);
    }

    /**
     * The layer turn a drag on a sticker asks for. The sticker lies on two
     * layers (one per axis along its face); turning either moves it along
     * the face in a known direction, which the view puts somewhere on
     * screen. The axis whose direction lines up best with the drag wins,
     * and the drag's sense gives the turn's.
     */
    function moveForDrag(pieceId, localNormal, dx, dy) {
        // During an animation the model is a move behind; use it as it will be.
        while (st.anim) finishAnim();
        const piece = st.cube.pieces[pieceId];
        if (!piece) return null;
        const n = mulV(piece.orient, localNormal);
        const normalAxis = n.findIndex(v => v !== 0);
        const len = Math.hypot(dx, dy);
        let best = null;
        for (let axis = 0; axis < 3; axis++) {
            if (axis === normalAxis) continue;
            const a = [0, 0, 0];
            a[axis] = 1;
            // On the face, a turn about `a` moves the sticker along a x n
            // (the piece's own position would add a component out of the
            // face, which on screen points anywhere).
            const v = mulV(st.view, cross(a, n));
            const sx = v[0], sy = -v[1];
            const sl = Math.hypot(sx, sy);
            if (sl < 1e-6) continue;
            const cos = (sx * dx + sy * dy) / (sl * len);
            if (!best || Math.abs(cos) > Math.abs(best.cos)) best = { axis, cos };
        }
        if (!best || Math.abs(best.cos) < 0.35) return null;
        return Model.moveFor(best.axis, piece.pos[best.axis], best.cos > 0 ? 1 : -1);
    }

    // ---- for the tutor: a cube to start from, hints, focus ------------
    /** Put this cube on screen as it is, with nothing queued. */
    function setCube(cube) {
        if (!st.built && !build()) return;
        st.queue = [];
        st.anim = null;
        st.cube = cube;
        st.moves = 0;
        st.scrambled = false;
        st.solvedShown = false;
        st.scramble = '';
        renderAll();
        renderStatus();
    }

    // The next move of a hint: its layer is outlined and wiggles a little
    // the way it should turn, over and over, until it is turned.
    let pv = null;
    const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function preview(name) {
        pv = null;
        st.els.forEach(el => el.classList.remove('vc-hint'));
        if (st.built) renderAll();
        const mv = name ? Model.parseMove(name) : null;
        if (!mv || !st.built) return;
        pv = { mv, t0: performance.now(), ids: '' };
        requestAnimationFrame(previewStep);
    }
    function previewStep(now) {
        const p = pv;
        if (!p) return;
        if (!st.anim && !st.queue.length) {
            const pieces = st.cube.pieces.filter(q => p.mv.layers.indexOf(q.pos[p.mv.axis]) !== -1);
            const ids = pieces.map(q => q.id).join(',');
            if (ids !== p.ids) {
                p.ids = ids;
                st.els.forEach((el, i) => el.classList.toggle('vc-hint', pieces.some(q => q.id === i)));
            }
            if (!calm()) {
                const t = ((now - p.t0) % 1500) / 1500;
                const bump = t < 0.45 ? Math.sin(t / 0.45 * Math.PI) : 0;
                const R = rotFloat(p.mv.axis, Math.sign(p.mv.q) * bump * 20 * Math.PI / 180);
                for (const q of pieces) st.els[q.id].style.transform = pieceTransform(q, R);
            }
        }
        requestAnimationFrame(previewStep);
    }

    /** Dim every piece but these (ids), or none (null). */
    function focus(ids) {
        st.els.forEach((el, i) => el.classList.toggle('vc-dim', !!ids && ids.indexOf(i) === -1));
    }

    // ---- keyboard ---------------------------------------------------
    function isOpen() {
        const v = $('vcube-view');
        return !!(v && v.classList.contains('active'));
    }

    function onKey(e) {
        if (!st.built || !isOpen()) return;
        if (e.key === 'Escape') { showKeys(false); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (t && t.closest && t.closest('[role="dialog"]:not(#vcube-keys-panel)')) return;
        const name = KEY_CODES[e.code] || KEY_LETTERS[(e.key || '').toLowerCase()];
        if (!name) return;
        e.preventDefault();
        if (e.repeat || st.locked) return;
        turn(name);
    }

    function renderKeyList() {
        const box = $('vcube-keylist');
        if (!box) return;
        box.textContent = '';
        for (const [key, move] of KEY_LIST) {
            const row = document.createElement('div');
            row.className = 'vc-key';
            const k = document.createElement('kbd');
            k.textContent = key;
            const m = document.createElement('span');
            m.textContent = move;
            row.append(k, m);
            box.appendChild(row);
        }
    }

    // ---- no page scroll while the cube is open -----------------------
    // The view is sized to the space between the header and the bottom of
    // the screen (above the tab bar on phones), and the page is locked, so
    // no drag, wheel or swipe scrolls it: every gesture is for the cube.
    // The fixed bars the view must stay clear of: the header at the top
    // and, on phones, the tab bar at the bottom.
    function insets() {
        let top = 0, bottom = window.innerHeight;
        document.querySelectorAll('.navbar, #nav-links').forEach(el => {
            const cs = getComputedStyle(el);
            if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') return;
            const r = el.getBoundingClientRect();
            if (!r.height) return;
            if (r.top > window.innerHeight / 2) bottom = Math.min(bottom, r.top);
            else top = Math.max(top, r.bottom);
        });
        return { top, bottom };
    }

    // While locked the view is pinned between the bars (position: fixed in
    // the CSS), so nothing above it, and no late layout shift, can push it
    // down or make the page longer than the screen.
    function fit() {
        const view = $('vcube-view');
        if (!view || !view.classList.contains('active')) return;
        const box = view.querySelector('.vcube-container');
        if (window.scrollY) window.scrollTo(0, 0);
        const ins = insets();
        box.style.top = Math.round(ins.top) + 'px';
        box.style.bottom = Math.round(window.innerHeight - ins.bottom) + 'px';
        resize();
    }

    function setLock(on) {
        document.documentElement.classList.toggle('vcube-lock', on);
        if (on) {
            fit();
            // Once more after the bars have settled (fonts, the phone tab bar).
            requestAnimationFrame(fit);
            setTimeout(fit, 400);
        }
        else {
            const box = document.querySelector('#vcube-view .vcube-container');
            if (box) { box.style.top = ''; box.style.bottom = ''; }
            showKeys(false);
        }
    }

    function showKeys(on) {
        const panel = $('vcube-keys-panel');
        const btn = $('vcube-keys-btn');
        if (!panel) return;
        panel.hidden = !on;
        if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) { const c = $('vcube-keys-close'); if (c) c.focus(); }
        else if (btn && document.activeElement && panel.contains(document.activeElement)) btn.focus();
    }

    // ---- wiring -----------------------------------------------------
    function open() {
        if (!st.built && !build()) return;
        setLock(true);
        renderStatus();
    }

    document.addEventListener('keydown', onKey);
    document.addEventListener('app-language-changed', () => { if (st.built) renderStatus(); });
    document.addEventListener('DOMContentLoaded', () => {
        const sb = $('vcube-scramble-btn');
        if (sb) sb.addEventListener('click', () => { if (!st.built) build(); scramble(); });
        const rb = $('vcube-reset-btn');
        if (rb) rb.addEventListener('click', () => { if (!st.built) build(); reset(); });
        const kb = $('vcube-keys-btn');
        if (kb) kb.addEventListener('click', () => showKeys($('vcube-keys-panel').hidden));
        const kc = $('vcube-keys-close');
        if (kc) kc.addEventListener('click', () => showKeys(false));
        // Locked while the view is shown, released when another view opens.
        const view = $('vcube-view');
        if (view && window.MutationObserver) {
            new MutationObserver(() => {
                const on = view.classList.contains('active');
                if (on !== document.documentElement.classList.contains('vcube-lock')) {
                    if (on && !st.built) open(); else setLock(on);
                }
            }).observe(view, { attributes: true, attributeFilter: ['class'] });
        }
    });
    window.addEventListener('resize', () => { if (document.documentElement.classList.contains('vcube-lock')) fit(); });

    window.VCube = {
        open,
        turn,
        reset,
        scramble,
        // For tests: the model as it stands once the queue has run.
        state() {
            while (st.anim) finishAnim();
            return { solved: Model.isSolved(st.cube), moves: st.moves, scrambled: st.scrambled, solvedShown: st.solvedShown, cube: st.cube };
        },
        /** The same without finishing a turn under way: safe to call every frame. */
        info() { return { scrambled: st.scrambled, solvedShown: st.solvedShown, scramble: st.scramble, moves: st.moves, busy: !!st.anim || st.queue.length > 0 }; },
        setCube,
        preview,
        focus,
        /** While locked, drags and keys do not turn. */
        lock(on) { st.locked = !!on; },
        /** The cube as it stands once every queued move is done. */
        cube() { while (st.anim) finishAnim(); return st.cube; },
        isOpen,
        // For tests, and for showing a hint slowly.
        _setTurnMs(ms) { BASE_MS = ms; },
    };
})();
