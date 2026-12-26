/* ============================================================
   CubingHQ — the beginner's guide: a small 3D cube that shows moves
   ------------------------------------------------------------
   Each picture in the guide is one of these: a 3x3 drawn in
   perspective on a canvas (many fit on one page, which CSS 3D with
   26 pieces each would not), under it the moves as chips and the
   controls (back, play/pause, forward, start again). Drag the cube to
   look at it from another side; double-click puts it back.

   Pieces that do not matter in a step are grey, as in the PDF the
   guide is based on. Pieces are painted back to front: in slabs along
   the axis of the turn under way (the farthest slab first), inside a
   slab by distance from the eye — exact for equal cubes on a grid.

   Nothing runs while a picture is off screen, and the first frame is
   drawn only when it scrolls into view.

   Exposes window.GuideCube.
   ============================================================ */
(function () {
    'use strict';

    const Model = window.VCubeModel;
    const Data = window.GuideData;
    if (!Model || !Data) return;
    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);

    // ---- look ------------------------------------------------------------
    const COLOURS = {
        white: [246, 247, 249], yellow: [255, 213, 0], green: [0, 168, 84],
        blue: [20, 92, 214], red: [204, 30, 52], orange: [255, 112, 20],
    };
    const GREY = [150, 154, 162];
    const BODY = [22, 23, 28];
    const LIGHT = norm([-0.35, 0.8, 0.5]);
    const DEG = Math.PI / 180;
    const VIEW = { yaw: -35 * DEG, pitch: 27 * DEG };

    function norm(v) { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; }
    function rot(axis, a) {
        const c = Math.cos(a), s = Math.sin(a);
        if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
        if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
        return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
    }
    const mul = Model.mulMat, mulV = Model.mulVec;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const rgb = (c, k) => `rgb(${Math.min(255, Math.round(c[0] * k))},${Math.min(255, Math.round(c[1] * k))},${Math.min(255, Math.round(c[2] * k))})`;
    const ease = k => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
    const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(d => {
        const i = d.findIndex(v => v !== 0);
        const a = [0, 0, 0], b = [0, 0, 0];
        a[(i + 1) % 3] = 1;
        b[(i + 2) % 3] = 1;
        return { d, key: d.join(','), a, b };
    });
    // A rounded tile on a face (face coordinates, half size 0.5).
    const TILE = (() => {
        const hs = 0.44, r = 0.13, k = hs - r, pts = [];
        [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].forEach(([sx, sy, a0]) => {
            for (let i = 0; i <= 4; i++) {
                const a = (a0 + i * 22.5) * DEG;
                pts.push([sx * k + Math.cos(a) * r, sy * k + Math.sin(a) * r]);
            }
        });
        return pts;
    })();
    const SQUARE = [[0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];

    // Each piece's stickers by the direction they face when solved.
    const STICKERS = Model.solved().pieces.map(p => {
        const st = {};
        p.stickers.forEach(s => { st[s.normal.join(',')] = s.colour; });
        return st;
    });

    /**
     * Draw a cube state on a canvas.
     *   cube   a VCubeModel cube
     *   turn   null or { axis, layers, angle } (radians), the turn under way
     *   o      { yaw, pitch, focus: Set of piece ids in colour (null = all) }
     */
    function draw(canvas, cube, turn, o) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width, h = canvas.height;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const V = mul(rot(0, o.pitch), rot(1, o.yaw));
        const D = 13;
        const unit = Math.min(w, h) / 5.6;
        const cx = w / 2, cy = h / 2 + unit * 0.05;
        const project = p => { const s = D / (D - p[2]); return [cx + p[0] * unit * s, cy - p[1] * unit * s]; };
        const Rt = turn ? rot(turn.axis, turn.angle) : null;
        const list = cube.pieces.map(p => {
            const turning = turn && turn.layers.indexOf(p.pos[turn.axis]) !== -1;
            const M = mul(V, turning ? mul(Rt, p.orient) : p.orient);
            const c = mulV(V, turning ? mulV(Rt, p.pos) : p.pos);
            const dz = D - c[2];
            return { p, M, c, slab: p.pos[turn ? turn.axis : 0], dist: c[0] * c[0] + c[1] * c[1] + dz * dz };
        });
        const axis = turn ? turn.axis : 0;
        const k = V[2][axis] * D;                              // the eye, along the axis, in cube space
        const slabs = [-1, 0, 1].sort((a, b) => Math.abs(k - b) - Math.abs(k - a));
        list.sort((a, b) => (slabs.indexOf(a.slab) - slabs.indexOf(b.slab)) || (b.dist - a.dist));

        ctx.lineJoin = 'round';
        const eye = [0, 0, D];
        for (const pc of list) {
            const lit = !o.focus || o.focus.has(pc.p.id);
            for (const f of DIRS) {
                const n = mulV(pc.M, f.d);
                const fc = [pc.c[0] + n[0] * 0.5, pc.c[1] + n[1] * 0.5, pc.c[2] + n[2] * 0.5];
                if (dot(n, [eye[0] - fc[0], eye[1] - fc[1], eye[2] - fc[2]]) <= 0) continue;
                const a = mulV(pc.M, f.a), b = mulV(pc.M, f.b);
                const light = Math.max(0, dot(n, LIGHT));
                const at = (u, v) => project([fc[0] + a[0] * u + b[0] * v, fc[1] + a[1] * u + b[1] * v, fc[2] + a[2] * u + b[2] * v]);
                ctx.beginPath();
                for (const [u, v] of SQUARE) { const q = at(u, v); ctx.lineTo(q[0], q[1]); }
                ctx.closePath();
                const body = rgb(BODY, 0.8 + 0.5 * light);
                ctx.fillStyle = body;
                ctx.strokeStyle = body;
                ctx.lineWidth = 1;
                ctx.fill();
                ctx.stroke();
                const colour = STICKERS[pc.p.id][f.key];
                if (!colour) continue;
                ctx.beginPath();
                for (const [u, v] of TILE) { const q = at(u, v); ctx.lineTo(q[0], q[1]); }
                ctx.closePath();
                ctx.fillStyle = rgb(lit ? COLOURS[colour] : GREY, 0.74 + 0.32 * light);
                ctx.fill();
            }
        }
    }

    // ---- a picture with its controls --------------------------------------
    const ICON = {
        start: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
        prev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
        next: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
        play: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
        pause: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
    };
    const players = [];
    let visibility = null;

    function el(tag, cls, html) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html !== undefined) e.innerHTML = html;
        return e;
    }

    /**
     * A picture: the cube after `demo.setup`, playing `demo.alg`.
     *   o.small   no controls, no chips (the summary)
     *   o.label   the canvas's accessible name
     *   o.speed   1 is the guide's own pace, 0.25 a quarter of it (P.speed changes it later)
     *   o.loop    start again at the end
     *   o.onMove  (index) called as each move starts
     */
    function create(demo, o) {
        o = o || {};
        const root = el('div', 'gc' + (o.small ? ' gc-small' : ''));
        const stage = el('div', 'gc-stage');
        const canvas = el('canvas', 'gc-canvas');
        canvas.setAttribute('role', 'img');
        stage.appendChild(canvas);
        root.appendChild(stage);
        const P = {
            root, canvas, demo,
            speed: o.speed || 1, loop: !!o.loop, onMove: o.onMove || null,
            states: [], moves: [], idx: 0, anim: null, playing: false,
            yaw: VIEW.yaw, pitch: VIEW.pitch, seen: false, drawn: false,
            focus: new Set(Data.focusIds(demo)),
        };
        if (demo.focus === 'all') P.focus = null;
        if (!o.small) {
            P.chips = el('div', 'gc-moves');
            root.appendChild(P.chips);
            P.controls = el('div', 'gc-controls');
            P.btn = {};
            [['start', 'tut.ctl.start', 'Start again'], ['prev', 'tut.ctl.prev', 'Previous move'],
                ['play', 'tut.ctl.play', 'Play'], ['next', 'tut.ctl.next', 'Next move']].forEach(([id, key, f]) => {
                const b = el('button', 'gc-btn gc-' + id, ICON[id]);
                b.type = 'button';
                b.dataset.key = key;
                b.dataset.fallback = f;
                P.btn[id] = b;
                P.controls.appendChild(b);
            });
            P.count = el('span', 'gc-count');
            P.controls.appendChild(P.count);
            root.appendChild(P.controls);
            P.btn.start.addEventListener('click', () => { stop(P); P.idx = 0; P.anim = null; render(P); });
            P.btn.prev.addEventListener('click', () => back(P));
            P.btn.next.addEventListener('click', () => forward(P, false));
            P.btn.play.addEventListener('click', () => (P.playing ? stop(P) : play(P)));
        }
        setAlg(P, demo.alg || '', demo.setup);
        bindDrag(P);
        label(P, o.label || '');
        players.push(P);
        if (!visibility && 'IntersectionObserver' in window) {
            visibility = new IntersectionObserver(entries => {
                for (const e of entries) {
                    const p = players.find(x => x.root === e.target);
                    if (!p) continue;
                    p.seen = e.isIntersecting;
                    if (p.seen && !p.drawn) render(p);
                    if (!p.seen && p.playing) stop(p);
                }
            }, { rootMargin: '120px' });
        }
        if (visibility) visibility.observe(root);
        else P.seen = true;
        if (window.ResizeObserver) new ResizeObserver(() => { if (P.seen || P.drawn) render(P); }).observe(stage);
        return P;
    }

    /** Show other moves from another start (the move explorers). */
    function setAlg(P, alg, setup) {
        if (P.btn) stop(P);
        if (setup !== undefined) P.demo = Object.assign({}, P.demo, { setup });
        P.demo = Object.assign({}, P.demo, { alg });
        P.states = Data.states(P.demo);
        P.moves = Model.parseAlg(alg);
        P.idx = 0;
        P.anim = null;
        if (P.chips) {
            P.chips.innerHTML = '';
            P.chips.hidden = !P.moves.length;
            P.moves.forEach((m, i) => {
                const c = el('button', 'gc-chip');
                c.type = 'button';
                c.textContent = m.name;
                c.addEventListener('click', () => { stop(P); P.idx = i; P.anim = null; forward(P, false); });
                P.chips.appendChild(c);
            });
        }
        if (P.controls) P.controls.hidden = !P.moves.length;
        render(P);
    }

    function label(P, text) {
        P.canvas.setAttribute('aria-label', text);
        if (P.btn) {
            Object.values(P.btn).forEach(b => {
                const t = T(b.dataset.key, b.dataset.fallback);
                b.setAttribute('aria-label', t);
                b.title = t;
            });
            setPlayIcon(P);
        }
    }
    function setPlayIcon(P) {
        if (!P.btn) return;
        P.btn.play.innerHTML = P.playing ? ICON.pause : ICON.play;
        const t = P.playing ? T('tut.ctl.pause', 'Pause') : T('tut.ctl.play', 'Play');
        P.btn.play.setAttribute('aria-label', t);
        P.btn.play.title = t;
        P.btn.play.setAttribute('aria-pressed', P.playing ? 'true' : 'false');
    }

    // ---- playing ------------------------------------------------------------
    function duration(m) {
        if (calm()) return 0;
        const whole = m.layers.length === 3;
        const base = whole ? 620 : 430;
        return Math.abs(m.q) === 2 ? base * 1.45 : base;
    }
    /** Turn the move after the current state; with `go`, keep going. */
    function forward(P, go) {
        if (P.anim) { finish(P); if (!go) return; }
        if (P.idx >= P.moves.length) {
            if (go && P.loop && P.moves.length) {
                P.wait = setTimeout(() => { P.wait = null; if (P.playing) { P.idx = 0; render(P); forward(P, true); } }, 700);
            } else if (go) stop(P);
            return;
        }
        P.anim = { from: P.idx, dir: 1, t0: performance.now(), ms: duration(P.moves[P.idx]) / (P.speed || 1) };
        if (P.onMove) P.onMove(P.idx);
        loop(P);
    }
    function back(P) {
        stop(P);
        if (P.anim) { P.anim = null; render(P); return; }
        if (P.idx <= 0) return;
        P.idx--;
        P.anim = { from: P.idx, dir: -1, t0: performance.now(), ms: duration(P.moves[P.idx]) * 0.7 };
        loop(P);
    }
    function play(P) {
        if (!P.moves.length) return;
        if (P.idx >= P.moves.length && !P.anim) P.idx = 0;
        P.playing = true;
        setPlayIcon(P);
        if (!P.anim) {
            render(P);
            P.wait = setTimeout(() => { P.wait = null; if (P.playing) forward(P, true); }, calm() ? 0 : 250);
        }
    }
    function stop(P) {
        P.playing = false;
        if (P.wait) { clearTimeout(P.wait); P.wait = null; }
        setPlayIcon(P);
    }
    function finish(P) {
        const a = P.anim;
        P.anim = null;
        if (a && a.dir === 1) P.idx = a.from + 1;
        render(P);
    }
    function loop(P) {
        if (P.raf) return;
        const tick = now => {
            P.raf = null;
            const a = P.anim;
            if (!a) return;
            const k = a.ms ? Math.min(1, (now - a.t0) / a.ms) : 1;
            if (k >= 1) {
                finish(P);
                if (P.playing) {
                    if (P.idx >= P.moves.length && !P.loop) { stop(P); return; }
                    P.wait = setTimeout(() => { P.wait = null; if (P.playing) forward(P, true); }, calm() ? 0 : 130);
                }
                return;
            }
            render(P, k);
            P.raf = requestAnimationFrame(tick);
        };
        P.raf = requestAnimationFrame(tick);
    }

    function render(P, k) {
        const canvas = P.canvas;
        const r = canvas.parentNode.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const size = Math.max(60, Math.round(Math.min(r.width || 200, r.height || r.width || 200) * dpr));
        if (canvas.width !== size || canvas.height !== size) { canvas.width = size; canvas.height = size; }
        const a = P.anim;
        let cube = P.states[P.idx], turn = null;
        if (a) {
            const m = P.moves[a.from];
            cube = P.states[a.from];
            const e = ease(k || 0);
            const f = a.dir === 1 ? e : 1 - e;
            turn = { axis: m.axis, layers: m.layers, angle: m.q * 90 * DEG * f };
        }
        draw(canvas, cube, turn, { yaw: P.yaw, pitch: P.pitch, focus: P.focus });
        P.drawn = true;
        if (P.chips) {
            const now = a ? a.from : -1;
            const done = a ? (a.dir === 1 ? a.from : a.from) : P.idx;
            Array.from(P.chips.children).forEach((c, i) => {
                c.classList.toggle('is-now', i === now);
                c.classList.toggle('is-done', i < done && i !== now);
            });
        }
        if (P.count) P.count.textContent = `${a && a.dir === 1 ? a.from + 1 : P.idx} / ${P.moves.length}`;
    }

    // ---- looking around -------------------------------------------------------
    function bindDrag(P) {
        const c = P.canvas;
        let drag = null;
        c.addEventListener('pointerdown', e => {
            drag = { x: e.clientX, y: e.clientY, yaw: P.yaw, pitch: P.pitch, id: e.pointerId };
            try { c.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
        });
        c.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.id) return;
            P.yaw = drag.yaw + (e.clientX - drag.x) * 0.012;
            if (e.pointerType !== 'touch') {
                P.pitch = Math.max(-80 * DEG, Math.min(80 * DEG, drag.pitch + (e.clientY - drag.y) * 0.012));
            }
            if (!P.anim) render(P);
        });
        const end = () => { drag = null; };
        c.addEventListener('pointerup', end);
        c.addEventListener('pointercancel', end);
        c.addEventListener('dblclick', () => { P.yaw = VIEW.yaw; P.pitch = VIEW.pitch; if (!P.anim) render(P); });
    }

    /** Re-label every picture after a language change. */
    function relabel(fn) { players.forEach(P => label(P, fn(P))); }
    /** Stop every picture (the guide was left). */
    function stopAll() { players.forEach(P => { stop(P); if (P.anim) finish(P); }); }

    window.GuideCube = { create, setAlg, play, stop, draw, relabel, stopAll, label, _players: players };
})();
