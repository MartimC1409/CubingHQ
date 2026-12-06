/* ============================================================
   CubingHQ — Gerar 3D: drawing one frame
   ------------------------------------------------------------
   Draws one instant of a gen3d-core.js plan on a canvas: the cube in
   3D (drawn here in perspective, because CSS 3D cannot be recorded),
   the timer on its mat, and the text of the moment, in one of two
   looks:
     mono   boxed and monospaced, the move under way in a black box;
     serif  open, large serif type, the move under way underlined.
   Everything is laid out on a 1080 × 1920 page and scaled to the
   canvas, so the preview and the exported video are the same picture.

   The cubes (3x3, 4x4): every piece is a black block with a rounded
   tile on each of its coloured faces. Pieces are painted back to
   front: in slabs along the axis of the turn under way (the slab
   farthest from the eye first), and inside a slab by distance from
   the eye. For equal cubes on a grid that order is exact, so no depth
   buffer is needed.

   The Pyraminx: a black tetrahedron with a rounded triangle on each of
   its 36 stickers. A turn splits it in two along the plane of the cut,
   each half convex: the half beyond that plane from the eye is drawn
   first, and in each half only the faces turned to the eye, with the
   cut's own face in black.
   ============================================================ */
(function () {
    'use strict';

    const Model = window.VCubeModel;
    const Core = window.Gen3DCore;
    const Puzzles = window.Gen3DPuzzles;
    if (!Model || !Core || !Puzzles) return;

    const W = 1080, H = 1920;
    const DEG = Math.PI / 180;

    // ---- look ---------------------------------------------------------
    const STICKER = {
        white: [238, 240, 243], yellow: [246, 221, 108], green: [108, 210, 136],
        blue: [74, 137, 242], red: [241, 92, 76], orange: [255, 158, 88],
    };
    const BODY = [20, 21, 26];
    const CREAM = '#efe9da', INK = '#121212', FADED = '#9c978b';
    const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const SERIF = 'Georgia, "Times New Roman", "Noto Serif", serif';
    const ITALIC = '"Instrument Serif", Georgia, "Times New Roman", serif';
    const LIGHT = norm([-0.45, 0.75, 0.55]);

    // Where the cube sits in each look (page units; a piece is `unit` wide).
    const LOOK = {
        mono: { cy: 1010, unit: 116, solveUnit: 158, replayUnit: 168, finalCx: 540, finalCy: 1150, finalUnit: 112 },
        serif: { cy: 1010, unit: 116, solveUnit: 164, replayUnit: 172, finalCx: 790, finalCy: 800, finalUnit: 76 },
    };

    const DEFAULT_STRINGS = {
        scramble: 'SCRAMBLE', inspect: 'INSPECTION', realTime: 'REAL TIME', replay: 'REPLAY',
        slowMo: '{n}× SLOW MOTION', reconstruction: 'RECONSTRUCTION', slowMoSerif: '{n}× slow motion',
    };

    // ---- maths --------------------------------------------------------
    function norm(v) { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; }
    function rot(axis, a) {
        const c = Math.cos(a), s = Math.sin(a);
        if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
        if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
        return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
    }
    const mul = Model.mulMat, mulV = Model.mulVec;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const clamp = (x, a, b) => Math.min(b === undefined ? 1 : b, Math.max(a === undefined ? 0 : a, x));
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = k => k * k * (3 - 2 * k);
    const easeOut = k => 1 - Math.pow(1 - k, 3);
    const easeOutBack = k => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
    const rgb = (c, k, a) => `rgba(${Math.round(clamp(c[0] * k, 0, 255))},${Math.round(clamp(c[1] * k, 0, 255))},${Math.round(clamp(c[2] * k, 0, 255))},${a === undefined ? 1 : a})`;

    // ---- the puzzles -----------------------------------------------------
    // What drawing each needs, made once: a cube's pieces (each one's
    // stickers by the direction they face when solved), its grid and the
    // size of a piece on it; the Pyraminx's stickers. `zoom` makes every
    // puzzle about as big on the page as the 3x3.
    const KITS = {};
    function kit(id) {
        const P = Puzzles.get(id);
        if (KITS[P.id]) return KITS[P.id];
        const K = { P, kind: P.kind, idle: P.snapshot(P.solved()) };
        if (P.kind === 'cube') {
            const pieces = P.solved().pieces;
            K.count = pieces.length;
            K.s = P.scale;
            K.pieces = pieces.map(p => {
                const st = {};
                p.stickers.forEach(x => { st[x.normal.join(',')] = x.colour; });
                return st;
            });
            K.coords = [];
            for (let i = 0; i < P.N; i++) K.coords.push(2 * i - (P.N - 1));
            if (P.N === 3) K.coords = [-1, 0, 1];
            K.zoom = 3 / P.N;
            K.yaw = -35 * DEG; K.pitch = 26 * DEG;
            K.shadowY = 2.75; K.shadowR = 2.3;
        } else {
            K.geo = P.geometry;
            K.zoom = 2.2;
            K.yaw = -32 * DEG; K.pitch = 13 * DEG;
            K.shadowY = 1.15; K.shadowR = 1.35;
        }
        KITS[P.id] = K;
        return K;
    }
    // The six faces of a piece: the direction each faces, and two axes along it.
    const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(d => {
        const i = d.findIndex(v => v !== 0);
        const a = [0, 0, 0], b = [0, 0, 0];
        a[(i + 1) % 3] = 1;
        b[(i + 2) % 3] = 1;
        return { d, key: d.join(','), a, b };
    });
    // A rounded tile's outline on its face (face coordinates, half size 0.5).
    const TILE = (() => {
        const hs = 0.462, r = 0.17, k = hs - r, pts = [];
        [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].forEach(([sx, sy, a0]) => {
            for (let i = 0; i <= 5; i++) {
                const a = (a0 + i * 18) * DEG;
                pts.push([sx * k + Math.cos(a) * r, sy * k + Math.sin(a) * r]);
            }
        });
        return pts;
    })();

    function project(p, cam) {
        const s = cam.D / (cam.D - p[2]);
        return [cam.cx + p[0] * cam.unit * s, cam.cy - p[1] * cam.unit * s];
    }

    /** A cube (3x3 or 4x4) for a state (an index into plan.states) and a turn under way. */
    function drawCube(ctx, snap, turn, cam, K) {
        const V = cam.V, gs = K.s;
        const Rt = turn ? rot(turn.axis, turn.angle) : null;
        const eye = [0, 0, cam.D];
        const list = [];
        for (let id = 0; id < K.count; id++) {
            const o = id * 12;
            const grid = [snap[o], snap[o + 1], snap[o + 2]];
            const pos = [grid[0] * gs, grid[1] * gs, grid[2] * gs];
            const orient = [[snap[o + 3], snap[o + 4], snap[o + 5]], [snap[o + 6], snap[o + 7], snap[o + 8]], [snap[o + 9], snap[o + 10], snap[o + 11]]];
            const turning = turn && turn.layers.indexOf(grid[turn.axis]) !== -1;
            const M = mul(V, turning ? mul(Rt, orient) : orient);
            const c = mulV(V, turning ? mulV(Rt, pos) : pos);
            const dx = c[0], dy = c[1], dz = cam.D - c[2];
            list.push({ id, M, c, slab: grid[turn ? turn.axis : 0], dist: dx * dx + dy * dy + dz * dz });
        }
        // The slabs along the turn's axis, the farthest from the eye first.
        const axis = turn ? turn.axis : 0;
        const camModel = [V[2][0] * cam.D, V[2][1] * cam.D, V[2][2] * cam.D];   // Vᵀ·eye
        const k = camModel[axis];
        const slabs = K.coords.slice().sort((a, b) => Math.abs(k - b * gs) - Math.abs(k - a * gs));
        list.sort((a, b) => (slabs.indexOf(a.slab) - slabs.indexOf(b.slab)) || (b.dist - a.dist));

        ctx.lineJoin = 'round';
        for (const pc of list) {
            for (const f of DIRS) {
                const n = mulV(pc.M, f.d);
                const fc = [pc.c[0] + n[0] * 0.5, pc.c[1] + n[1] * 0.5, pc.c[2] + n[2] * 0.5];
                if (dot(n, [eye[0] - fc[0], eye[1] - fc[1], eye[2] - fc[2]]) <= 0) continue;
                const a = mulV(pc.M, f.a), b = mulV(pc.M, f.b);
                const light = Math.max(0, dot(n, LIGHT));
                // The block's face, black.
                ctx.beginPath();
                for (const [u, v] of [[0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]]) {
                    const p = project([fc[0] + a[0] * u + b[0] * v, fc[1] + a[1] * u + b[1] * v, fc[2] + a[2] * u + b[2] * v], cam);
                    ctx.lineTo(p[0], p[1]);
                }
                ctx.closePath();
                const body = rgb(BODY, 0.75 + 0.6 * light);
                ctx.fillStyle = body;
                ctx.strokeStyle = body;
                ctx.lineWidth = 1.4;
                ctx.fill();
                ctx.stroke();
                const colour = K.pieces[pc.id][f.key];
                if (!colour) continue;
                // Its tile: rounded, lit from above left, a soft sheen across it.
                ctx.beginPath();
                for (const [u, v] of TILE) {
                    const p = project([fc[0] + a[0] * u + b[0] * v, fc[1] + a[1] * u + b[1] * v, fc[2] + a[2] * u + b[2] * v], cam);
                    ctx.lineTo(p[0], p[1]);
                }
                ctx.closePath();
                const base = STICKER[colour];
                const kf = 0.72 + 0.36 * light;
                let lp = [LIGHT[0] - n[0] * dot(LIGHT, n), LIGHT[1] - n[1] * dot(LIGHT, n), LIGHT[2] - n[2] * dot(LIGHT, n)];
                if (Math.hypot(lp[0], lp[1], lp[2]) < 0.05) lp = b;
                lp = norm(lp);
                const g0 = project([fc[0] + lp[0] * 0.45, fc[1] + lp[1] * 0.45, fc[2] + lp[2] * 0.45], cam);
                const g1 = project([fc[0] - lp[0] * 0.45, fc[1] - lp[1] * 0.45, fc[2] - lp[2] * 0.45], cam);
                const grad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
                grad.addColorStop(0, rgb(base, kf + 0.16));
                grad.addColorStop(0.55, rgb(base, kf));
                grad.addColorStop(1, rgb(base, kf - 0.12));
                ctx.fillStyle = grad;
                ctx.fill();
            }
        }
    }


    /** Rotation about a unit vector (Rodrigues), as a matrix. */
    function rotAbout(v, a) {
        const c = Math.cos(a), sn = Math.sin(a), k = 1 - c, [x, y, z] = v;
        return [
            [c + x * x * k, x * y * k - z * sn, x * z * k + y * sn],
            [y * x * k + z * sn, c + y * y * k, y * z * k - x * sn],
            [z * x * k - y * sn, z * y * k + x * sn, c + z * z * k],
        ];
    }
    const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

    /** A polygon (model points) in view space: rotated by R (or not), then by the camera. */
    function poly(ctx, pts, R, cam) {
        ctx.beginPath();
        for (const q of pts) {
            const p = project(mulV(cam.V, R ? mulV(R, q) : q), cam);
            ctx.lineTo(p[0], p[1]);
        }
        ctx.closePath();
    }

    /** A sticker: its triangle shrunk towards its middle, corners rounded. */
    function triTile(ctx, tri, R, cam) {
        const c = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3, (tri[0][2] + tri[1][2] + tri[2][2]) / 3];
        const pts = tri.map(q => project(mulV(cam.V, R ? mulV(R, lerp3(c, q, 0.9)) : lerp3(c, q, 0.9)), cam));
        const area = Math.abs((pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1])) / 2;
        if (area < 1.5) return false;           // edge on: nothing to see
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
            const a = pts[i], b = pts[(i + 1) % 3], n = pts[(i + 2) % 3];
            if (i === 0) ctx.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
            // Round corner b, never further along its sides than they allow
            // (a sharp corner seen at a slant would throw the arc far away).
            const la = Math.hypot(a[0] - b[0], a[1] - b[1]), ln = Math.hypot(n[0] - b[0], n[1] - b[1]);
            const cos = ((a[0] - b[0]) * (n[0] - b[0]) + (a[1] - b[1]) * (n[1] - b[1])) / (la * ln || 1);
            const tanHalf = Math.tan(Math.acos(Math.max(-1, Math.min(1, cos))) / 2);
            const r = Math.min(Math.min(la, ln) * 0.07 * 1.8, tanHalf * Math.min(la, ln) * 0.45);
            ctx.arcTo(b[0], b[1], (b[0] + n[0]) / 2, (b[1] + n[1]) / 2, Math.max(0, r));
        }
        ctx.closePath();
        return true;
    }

    /** The Pyraminx for a state (36 colours) and a turn under way. */
    function drawPyra(ctx, snap, turn, cam, K) {
        const G = K.geo;
        const eyeModel = [cam.V[2][0] * cam.D, cam.V[2][1] * cam.D, cam.V[2][2] * cam.D];   // Vᵀ·eye
        const facing = (n, p, R) => {
            const nn = R ? mulV(R, n) : n, pp = R ? mulV(R, p) : p;
            return dot(nn, [eyeModel[0] - pp[0], eyeModel[1] - pp[1], eyeModel[2] - pp[2]]) > 0;
        };
        ctx.lineJoin = 'round';
        const body = (n, R) => rgb(BODY, 0.75 + 0.6 * Math.max(0, dot(mulV(cam.V, R ? mulV(R, n) : n), LIGHT)));
        const fillBody = (pts, n, R) => {
            poly(ctx, pts, R, cam);
            const b = body(n, R);
            ctx.fillStyle = b; ctx.strokeStyle = b; ctx.lineWidth = 1.4;
            ctx.fill(); ctx.stroke();
        };
        const tiles = (list, n, R) => {
            const nv = mulV(cam.V, R ? mulV(R, n) : n);
            const light = Math.max(0, dot(nv, LIGHT));
            const kf = 0.74 + 0.36 * light;
            for (const i of list) {
                if (!triTile(ctx, G.stickers[i].tri, R, cam)) continue;
                const base = STICKER[G.colours[snap[i]]];
                // A soft sheen across the face, lit from above.
                const tri = G.stickers[i].tri;
                const top = tri.reduce((a, q) => (q[1] > a[1] ? q : a));
                const bot = tri.reduce((a, q) => (q[1] < a[1] ? q : a));
                const g0 = project(mulV(cam.V, R ? mulV(R, top) : top), cam);
                const g1 = project(mulV(cam.V, R ? mulV(R, bot) : bot), cam);
                const grad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
                grad.addColorStop(0, rgb(base, kf + 0.14));
                grad.addColorStop(1, rgb(base, kf - 0.1));
                ctx.fillStyle = grad;
                ctx.fill();
            }
        };
        const byFace = [0, 1, 2, 3].map(f => G.stickers.map((x, i) => i).filter(i => G.stickers[i].face === f));
        const corners = G.faces.map(f => f.corners.map(i => G.V[i]));
        // No turn, or the whole puzzle turning: one convex body.
        if (!turn || turn.layers < -1) {
            const R = turn ? rotAbout(G.V[turn.axis], turn.angle) : null;
            G.faces.forEach((f, fi) => {
                if (!facing(f.normal, corners[fi][0], R)) return;
                fillBody(corners[fi], f.normal, R);
                tiles(byFace[fi], f.normal, R);
            });
            return;
        }
        // Two halves along the cut: the one with the vertex turns.
        const vi = turn.axis, v = G.V[vi], h = turn.layers;
        const R = rotAbout(v, turn.angle);
        const t = 3 * (1 - h) / 4;                   // how far down each edge from the vertex the cut is
        const others = [0, 1, 2, 3].filter(i => i !== vi);
        const cutPts = others.map(i => lerp3(v, G.V[i], t));
        const cutAt = i => cutPts[others.indexOf(i)];
        const above = i => dot(G.stickers[i].c, v) > h;
        const half = turning => {
            const Rh = turning ? R : null;
            G.faces.forEach((f, fi) => {
                const cs = f.corners;
                const has = cs.indexOf(vi);
                let pts;
                if (has === -1) { if (turning) return; pts = corners[fi]; }     // the face across from the vertex
                else {
                    // The face's corners from the vertex round: the part above the cut is a
                    // triangle at the vertex, the rest a band.
                    const a = cs[(has + 1) % 3], b = cs[(has + 2) % 3];
                    pts = turning ? [v, cutAt(a), cutAt(b)] : [cutAt(a), G.V[a], G.V[b], cutAt(b)];
                }
                if (!facing(f.normal, pts[0], Rh)) return;
                fillBody(pts, f.normal, Rh);
                tiles(byFace[fi].filter(i => above(i) === turning), f.normal, Rh);
            });
            // The face the cut leaves: black.
            const n = turning ? v.map(x => -x) : v;
            if (facing(n, cutPts[0], Rh)) {
                poly(ctx, cutPts, Rh, cam);
                ctx.fillStyle = rgb(BODY, 0.55);
                ctx.fill();
            }
        };
        // The half beyond the cut's plane from the eye first.
        const eyeAbove = dot(eyeModel, v) > h;
        if (eyeAbove) { half(false); half(true); } else { half(true); half(false); }
    }

    // ---- the camera ---------------------------------------------------
    function camera(f, look, t, K) {
        const L = LOOK[look];
        const yaw0 = K.yaw, pitch0 = K.pitch;
        let cx = 540, cy = L.cy, unit = L.unit, yaw = yaw0, pitch = pitch0;
        const sway = Math.sin(t * 0.9) * 3 * DEG;
        const bob = Math.sin(t * 1.4) * 7;
        switch (f.phase) {
            case 'intro': {
                const k = clamp((f.local - 0.25) / 0.9);
                unit *= 0.12 + 0.88 * easeOutBack(k);
                yaw = yaw0 - (1 - easeOut(clamp(f.local / 1.7))) * 220 * DEG + sway;
                break;
            }
            case 'scramble':
                yaw = yaw0 + smooth(f.p) * 2 * Math.PI + sway;
                pitch = pitch0 + Math.sin(f.p * Math.PI * 2) * 9 * DEG;
                break;
            case 'inspect': unit *= 1 + 0.06 * smooth(f.p); yaw += sway; break;
            case 'solve': unit = lerp(L.unit * 1.06, L.solveUnit, smooth(clamp(f.local / 0.5))); yaw += sway; break;
            case 'hold': unit = lerp(L.solveUnit, L.unit * 1.15, smooth(f.p)); yaw += sway; break;
            case 'replay': unit = L.replayUnit; cy += 40; yaw += sway; break;
            case 'final': cx = L.finalCx; cy = L.finalCy; unit = L.finalUnit; yaw = yaw0 + f.local * 0.55; break;
            default: yaw = yaw0 + t * 0.4; break;
        }
        // The camera's distance is in pieces of a 3x3: a puzzle's own zoom keeps the perspective.
        return { cx, cy: cy + bob, unit: unit * K.zoom, D: 9 / K.zoom, V: mul(rot(0, pitch), rot(1, yaw)) };
    }

    function drawShadow(ctx, cam, K) {
        const x = cam.cx, y = cam.cy + cam.unit * K.shadowY, rx = cam.unit * K.shadowR, ry = cam.unit * K.shadowR * 0.18;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, 'rgba(6,16,58,0.38)');
        g.addColorStop(1, 'rgba(6,16,58,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // ---- background and the timer's mat (drawn once a size) -------------
    let bgCache = null;
    function background(scale) {
        const w = Math.round(W * scale), h = Math.round(H * scale);
        if (bgCache && bgCache.width === w && bgCache.height === h) return bgCache;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d');
        g.scale(scale, scale);
        const lin = g.createLinearGradient(0, 0, 0, H);
        lin.addColorStop(0, '#8098cf');
        lin.addColorStop(0.16, '#4c7fdb');
        lin.addColorStop(0.5, '#2c67db');
        lin.addColorStop(1, '#1b4dbd');
        g.fillStyle = lin;
        g.fillRect(0, 0, W, H);
        const glow = g.createRadialGradient(540, 780, 40, 540, 780, 900);
        glow.addColorStop(0, 'rgba(255,255,255,0.13)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, W, H);
        const vig = g.createRadialGradient(540, 960, 500, 540, 960, 1250);
        vig.addColorStop(0, 'rgba(4,10,48,0)');
        vig.addColorStop(1, 'rgba(4,10,48,0.32)');
        g.fillStyle = vig;
        g.fillRect(0, 0, W, H);
        // A little grain, so the blue reads as a surface.
        const n = document.createElement('canvas');
        n.width = n.height = 96;
        const ng = n.getContext('2d');
        const img = ng.createImageData(96, 96);
        let seed = 7;
        for (let i = 0; i < img.data.length; i += 4) {
            seed = (seed * 16807) % 2147483647;
            const v = seed % 255;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
            img.data[i + 3] = 14;
        }
        ng.putImageData(img, 0, 0);
        g.fillStyle = g.createPattern(n, 'repeat');
        g.fillRect(0, 0, W, H);
        drawMat(g);
        bgCache = c;
        return c;
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    const TIMER = { cx: 540, cy: 1648, lcdW: 330, lcdH: 118 };

    /** The mat and the timer's body: a curved band, two hand pads, a silver case. */
    function drawMat(g) {
        // The band.
        g.save();
        g.beginPath();
        g.moveTo(-40, 1560);
        g.quadraticCurveTo(540, 1700, 1120, 1560);
        g.lineTo(1120, 1770);
        g.quadraticCurveTo(540, 1910, -40, 1770);
        g.closePath();
        const band = g.createLinearGradient(0, 1560, 0, 1860);
        band.addColorStop(0, '#203a78');
        band.addColorStop(1, '#0f2052');
        g.fillStyle = band;
        g.shadowColor = 'rgba(0,8,40,0.45)';
        g.shadowBlur = 30;
        g.shadowOffsetY = 12;
        g.fill();
        g.restore();
        g.save();
        g.clip();
        g.strokeStyle = 'rgba(140,180,255,0.10)';
        g.lineWidth = 2;
        for (let i = -8; i < 40; i++) {
            g.beginPath();
            g.moveTo(i * 34, 1540);
            g.lineTo(i * 34 - 160, 1900);
            g.stroke();
        }
        g.restore();
        g.strokeStyle = 'rgba(10,18,50,0.9)';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(-40, 1560);
        g.quadraticCurveTo(540, 1700, 1120, 1560);
        g.stroke();
        // The hand pads.
        for (const x of [128, 952]) {
            const y = 1668;
            const pad = g.createRadialGradient(x - 14, y - 16, 6, x, y, 74);
            pad.addColorStop(0, '#f7efd6');
            pad.addColorStop(1, '#d9c99c');
            g.fillStyle = pad;
            g.beginPath();
            g.arc(x, y, 70, 0, Math.PI * 2);
            g.fill();
            g.strokeStyle = 'rgba(20,24,40,0.55)';
            g.lineWidth = 4;
            g.stroke();
            // A palm.
            g.fillStyle = 'rgba(70,64,40,0.55)';
            roundRect(g, x - 22, y - 4, 44, 40, 16);
            g.fill();
            for (let i = 0; i < 4; i++) {
                roundRect(g, x - 22 + i * 12, y - 36 + Math.abs(i - 1.5) * 5, 9, 36, 4.5);
                g.fill();
            }
            roundRect(g, x + (x < 540 ? 22 : -34), y - 2, 12, 26, 6);
            g.fill();
        }
        // The case.
        const cx = TIMER.cx, cy = TIMER.cy;
        g.save();
        g.beginPath();
        g.moveTo(cx - 300, cy - 70);
        g.quadraticCurveTo(cx, cy - 40, cx + 300, cy - 70);
        g.quadraticCurveTo(cx + 330, cy - 66, cx + 322, cy - 30);
        g.lineTo(cx + 250, cy + 92);
        g.quadraticCurveTo(cx, cy + 150, cx - 250, cy + 92);
        g.lineTo(cx - 322, cy - 30);
        g.quadraticCurveTo(cx - 330, cy - 66, cx - 300, cy - 70);
        g.closePath();
        const metal = g.createLinearGradient(cx - 300, cy - 80, cx + 300, cy + 140);
        metal.addColorStop(0, '#eef0f3');
        metal.addColorStop(0.45, '#b9bec6');
        metal.addColorStop(1, '#8b929c');
        g.fillStyle = metal;
        g.shadowColor = 'rgba(0,6,30,0.5)';
        g.shadowBlur = 22;
        g.shadowOffsetY = 10;
        g.fill();
        g.restore();
        g.strokeStyle = '#23272e';
        g.lineWidth = 7;
        g.stroke();
        // The display's window.
        const x0 = cx - TIMER.lcdW / 2, y0 = cy - TIMER.lcdH / 2 - 8;
        g.fillStyle = '#2a2e34';
        roundRect(g, x0 - 12, y0 - 12, TIMER.lcdW + 24, TIMER.lcdH + 24, 22);
        g.fill();
        const lcd = g.createLinearGradient(0, y0, 0, y0 + TIMER.lcdH);
        lcd.addColorStop(0, '#b9c3aa');
        lcd.addColorStop(1, '#9ea98f');
        g.fillStyle = lcd;
        roundRect(g, x0, y0, TIMER.lcdW, TIMER.lcdH, 14);
        g.fill();
        // Two round buttons.
        for (const [x, y, ring] of [[cx - 222, cy + 40, '#d8433b'], [cx + 222, cy + 40, '#e0b33a']]) {
            g.fillStyle = '#e9ecef';
            g.beginPath(); g.arc(x, y, 22, 0, Math.PI * 2); g.fill();
            g.strokeStyle = ring; g.lineWidth = 5;
            g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.stroke();
        }
    }

    // A seven-segment display: segments a..g of each digit.
    const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
    function segPath(ctx, s, x, y, w, h, t) {
        const m = h / 2;
        const H2 = (x1, y1, x2) => { ctx.moveTo(x1 + t / 2, y1); ctx.lineTo(x1 + t, y1 - t / 2); ctx.lineTo(x2 - t, y1 - t / 2); ctx.lineTo(x2 - t / 2, y1); ctx.lineTo(x2 - t, y1 + t / 2); ctx.lineTo(x1 + t, y1 + t / 2); ctx.closePath(); };
        const V2 = (x1, y1, y2) => { ctx.moveTo(x1, y1 + t / 2); ctx.lineTo(x1 + t / 2, y1 + t); ctx.lineTo(x1 + t / 2, y2 - t); ctx.lineTo(x1, y2 - t / 2); ctx.lineTo(x1 - t / 2, y2 - t); ctx.lineTo(x1 - t / 2, y1 + t); ctx.closePath(); };
        if (s === 'a') H2(x, y, x + w);
        if (s === 'g') H2(x, y + m, x + w);
        if (s === 'd') H2(x, y + h, x + w);
        if (s === 'f') V2(x, y, y + m);
        if (s === 'e') V2(x, y + m, y + h);
        if (s === 'b') V2(x + w, y, y + m);
        if (s === 'c') V2(x + w, y + m, y + h);
    }
    function drawDigits(ctx, text, running) {
        const cx = TIMER.cx, cy = TIMER.cy - 8;
        const h = 74, w = 38, t = 9, gap = 14;
        const chars = String(text).split('');
        const widthOf = ch => (ch === '.' || ch === ':' ? 14 : w + gap);
        const total = chars.reduce((s, ch) => s + widthOf(ch), 0) - gap;
        let x = cx - total / 2;
        const y = cy - h / 2;
        ctx.save();
        ctx.transform(1, 0, -0.08, 1, cy * 0.08, 0);       // a slight italic, as LCDs have
        for (const ch of chars) {
            if (ch === '.' || ch === ':') {
                ctx.fillStyle = '#1e241b';
                if (ch === '.') { ctx.beginPath(); ctx.arc(x + 3, y + h, 5, 0, Math.PI * 2); ctx.fill(); }
                else { [y + h * 0.3, y + h * 0.72].forEach(yy => { ctx.beginPath(); ctx.arc(x + 3, yy, 5, 0, Math.PI * 2); ctx.fill(); }); }
                x += widthOf(ch);
                continue;
            }
            const on = SEG[ch] || '';
            for (const s of 'abcdefg') {
                ctx.beginPath();
                segPath(ctx, s, x, y, w, h, t);
                ctx.fillStyle = on.indexOf(s) !== -1 ? '#1e241b' : 'rgba(30,36,27,0.07)';
                ctx.fill();
            }
            x += widthOf(ch);
        }
        ctx.restore();
        // The two lights: green while the clock runs.
        ctx.fillStyle = running ? '#3be07a' : '#2c4f39';
        ctx.beginPath(); ctx.arc(cx - 200, cy - 32, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = running ? '#5a2523' : '#e2453c';
        ctx.beginPath(); ctx.arc(cx - 200, cy - 4, 9, 0, Math.PI * 2); ctx.fill();
    }

    // ---- text helpers --------------------------------------------------
    /** Text with letter spacing (drawn a character at a time, everywhere). */
    function tracked(ctx, text, x, y, spacing, align) {
        const chars = String(text).split('');
        const width = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + spacing * Math.max(0, chars.length - 1);
        let px = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
        const prev = ctx.textAlign;
        ctx.textAlign = 'left';
        for (const ch of chars) { ctx.fillText(ch, px, y); px += ctx.measureText(ch).width + spacing; }
        ctx.textAlign = prev;
        return width;
    }
    const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
    const pad2 = n => (n < 10 ? '0' + n : String(n));

    /** Tokens wrapped to a width: [{ i, x, line, w }] and the line count. */
    function wrap(ctx, texts, maxW, sepAt, gapScale) {
        const space = ctx.measureText(' ').width * (gapScale || 1);
        const out = [];
        let x = 0, line = 0;
        texts.forEach((txt, i) => {
            const w = ctx.measureText(txt).width;
            const extra = sepAt && sepAt(i) ? ctx.measureText('|').width + space : 0;
            if (x > 0 && x + extra + w > maxW) { x = 0; line++; }
            const sx = x > 0 && extra ? x : null;
            if (x > 0) x += extra;
            out.push({ i, x, line, w, sep: sx });
            x += w + space;
        });
        return { items: out, lines: line + 1 };
    }

    /** The window of lines to show so that `line` is in it (one line of context above). */
    function windowFrom(line, lines, visible) {
        return Math.max(0, Math.min(Math.max(0, lines - visible), line - 1));
    }

    function upper(s) { return String(s || '').toLocaleUpperCase(); }

    // ---- the mono look -------------------------------------------------
    const BOX = { x: 72, y: 128, w: 936, head: 58 };

    function monoHead(ctx, y, title, sub, right) {
        ctx.fillStyle = INK;
        ctx.fillRect(BOX.x, y, BOX.w, BOX.head);
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 29px ${SANS}`;
        ctx.textBaseline = 'alphabetic';
        const tw = tracked(ctx, title, BOX.x + 22, y + 39, 2.5);
        if (sub) {
            ctx.font = `600 19px ${MONO}`;
            ctx.fillStyle = '#b8b2a5';
            ctx.fillText(upper(sub), BOX.x + 22 + tw + 18, y + 37, BOX.w - tw - 230);
        }
        if (right) {
            ctx.font = `700 21px ${MONO}`;
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'right';
            ctx.fillText(right, BOX.x + BOX.w - 22, y + 37);
            ctx.textAlign = 'left';
        }
    }
    function monoBody(ctx, y, h) {
        ctx.fillStyle = CREAM;
        ctx.fillRect(BOX.x, y, BOX.w, h);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(BOX.x, y - BOX.head, BOX.w, h + BOX.head);
    }

    /** Monospaced tokens in a box area, the current one inverted; returns nothing. */
    function monoTokens(ctx, texts, hi, area, size, lineH, visible, mark) {
        ctx.font = `700 ${size}px ${MONO}`;
        const lay = wrap(ctx, texts, area.w);
        const cur = hi >= 0 ? lay.items[hi] : null;
        const first = windowFrom(cur ? cur.line : 0, lay.lines, visible);
        ctx.save();
        ctx.beginPath();
        ctx.rect(area.x - 8, area.y - 4, area.w + 16, visible * lineH + 4);
        ctx.clip();
        for (const it of lay.items) {
            const row = it.line - first;
            if (row < 0 || row >= visible) continue;
            const x = area.x + it.x, y = area.y + row * lineH;
            const done = hi >= 0 && it.i < hi;
            if (it.i === hi) {
                ctx.fillStyle = INK;
                ctx.fillRect(x - 6, y + 2, it.w + 12, lineH - 6);
                ctx.fillStyle = CREAM;
            } else {
                ctx.fillStyle = done ? FADED : (mark && mark(it.i) ? '#55524b' : INK);
            }
            ctx.fillText(texts[it.i], x, y + lineH * 0.74);
        }
        ctx.restore();
    }

    function footageRect(ctx, video, x, y, w, h) {
        ctx.fillStyle = '#1b1c20';
        ctx.fillRect(x, y, w, h);
        if (video && video.readyState >= 2 && video.videoWidth) {
            const vw = video.videoWidth, vh = video.videoHeight;
            const s = Math.max(w / vw, h / vh);
            const sw = w / s, sh = h / s;
            try { ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, x, y, w, h); } catch (e) { /* not drawable yet */ }
        }
        brackets(ctx, x + 10, y + 10, w - 20, h - 20, 18, 'rgba(255,255,255,0.9)', 3);
    }
    function brackets(ctx, x, y, w, h, len, colour, lw) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = lw;
        ctx.beginPath();
        [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([px, py, sx, sy]) => {
            ctx.moveTo(px, py + sy * len); ctx.lineTo(px, py); ctx.lineTo(px + sx * len, py);
        });
        ctx.stroke();
    }

    function monoOverlay(ctx, plan, f, o) {
        const S = o.strings, txt = o.text;
        const scr = plan.scrambleTokens.map(x => x.text);
        const sol = plan.solutionTokens.map(x => x.text);
        const y = BOX.y, body = y + BOX.head;
        if (f.phase === 'scramble') {
            monoHead(ctx, y, S.scramble, '', `${pad2(Math.max(0, f.hi + 1))}/${pad2(scr.length)}`);
            const h = 176;
            monoBody(ctx, body, h);
            monoTokens(ctx, scr, f.hi, { x: BOX.x + 24, y: body + 16, w: BOX.w - 48 }, 40, 56, 2);
            monoFoot(ctx, txt.scrambleNote, body + h - 18);
            return;
        }
        if (f.phase === 'inspect') {
            const ni = plan.counts.inspection;
            monoHead(ctx, y, S.inspect, '', ni ? `${Math.max(0, f.hi + 1)}/${ni}` : '');
            const h = 176;
            monoBody(ctx, body, h);
            monoTokens(ctx, sol, f.hi, { x: BOX.x + 24, y: body + 16, w: BOX.w - 48 }, 34, 50, 2, i => i >= ni);
            monoFoot(ctx, txt.credit, body + h - 18);
            return;
        }
        if (f.phase === 'solve' || f.phase === 'hold') {
            const step = f.step >= 0 ? plan.displaySteps[f.step] : null;
            monoHead(ctx, y, S.realTime, step && !step.inspection ? step.label : '', `T+${Core.formatClock(f.timerMs, 3)}`);
            const video = o.footage;
            const h = video ? 290 : 250;
            monoBody(ctx, body, h);
            if (video) {
                footageRect(ctx, video, BOX.x + 16, body + 16, 400, 225);
                monoTokens(ctx, sol, f.hi, { x: BOX.x + 436, y: body + 14, w: BOX.w - 456 }, 25, 37, 6);
            } else {
                monoTokens(ctx, sol, f.hi, { x: BOX.x + 24, y: body + 14, w: BOX.w - 48 }, 31, 46, 4);
            }
            monoFoot(ctx, txt.credit, body + h - 18);
            return;
        }
        if (f.phase === 'replay') {
            const step = f.step >= 0 ? plan.displaySteps[f.step] : null;
            monoHead(ctx, y, S.replay, fill(S.slowMo, { n: plan.factor }) + (step && step.label && !step.inspection ? ` · ${step.label}` : ''), `T+${Core.formatClock(f.timerMs, 3)}`);
            const h = 86;
            monoBody(ctx, body, h);
            monoTokens(ctx, sol, f.hi, { x: BOX.x + 24, y: body + 14, w: BOX.w - 48 }, 34, 56, 1);
            brackets(ctx, 96, 560, 888, 900, 54, 'rgba(255,255,255,0.85)', 5);
            return;
        }
    }
    function monoFoot(ctx, text, y) {
        if (!text) return;
        ctx.font = `600 17px ${MONO}`;
        ctx.fillStyle = '#5d594f';
        ctx.fillText(upper(text), BOX.x + 24, y, BOX.w - 48);
    }

    /** The big name of the puzzle ("3x3", "PYRAMINX"), white and heavy. */
    function bigTitle(ctx, name, cx, baseline, size, alpha) {
        const text = /\dx\d/i.test(name) ? name : upper(name);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${size}px ${SANS}`;
        ctx.fillStyle = '#f4efe3';
        ctx.textAlign = 'center';
        let s = size;
        while (ctx.measureText(text).width > 980 && s > 80) { s -= 10; ctx.font = `900 ${s}px ${SANS}`; }
        tracked(ctx, text, cx, baseline, -s * 0.03, 'center');
        ctx.restore();
    }

    function headlineLines(text) {
        const words = upper(text).split(/\s+/).filter(Boolean);
        if (words.length < 2) return [words.join(' ')];
        const half = Math.ceil(words.length / 2);
        return [words.slice(0, half).join(' '), words.slice(half).join(' ')];
    }

    function monoCard(ctx, plan, o, k) {
        const txt = o.text;
        const x = BOX.x, y = 150, w = BOX.w, h = 300;
        ctx.save();
        ctx.globalAlpha = k;
        ctx.translate(0, (1 - k) * -30);
        ctx.fillStyle = INK;
        ctx.fillRect(x, y, w, h);
        const result = txt.result || Core.formatClock(plan.T, 2);
        let rs = 150;
        ctx.font = `900 ${rs}px ${SANS}`;
        const lines = headlineLines(txt.headline);
        ctx.font = `900 64px ${SANS}`;
        const hw = Math.max(...lines.map(l => ctx.measureText(l).width), 0);
        ctx.font = `900 ${rs}px ${SANS}`;
        while (ctx.measureText(result).width > w - 84 - hw && rs > 60) { rs -= 6; ctx.font = `900 ${rs}px ${SANS}`; }
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'right';
        ctx.fillText(result, x + w - 28, y + 165);
        ctx.textAlign = 'left';
        ctx.font = `900 64px ${SANS}`;
        lines.forEach((l, i) => ctx.fillText(l, x + 28, y + (lines.length === 1 ? 128 : 92 + i * 62), w * 0.5));
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(x + 28, y + 192, w - 56, 2);
        ctx.font = `700 24px ${MONO}`;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(upper(txt.name), x + 28, y + 234, w * 0.45);
        const right = [txt.comp, txt.date].filter(Boolean).map(upper).join(' · ');
        ctx.font = `500 19px ${MONO}`;
        ctx.fillStyle = '#d2d2d2';
        ctx.textAlign = 'right';
        ctx.fillText(right, x + w - 28, y + 233, w * 0.5);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#9a9a9a';
        ctx.fillText(upper(txt.detail), x + 28, y + 270, w - 56);
        ctx.restore();
    }

    function monoIntro(ctx, plan, f, o) {
        const t = f.local;
        const inA = easeOut(clamp(t / 0.45)), inB = easeOut(clamp((t - 0.1) / 0.45));
        const out = smooth(clamp((t - 1.0) / 0.45));
        const reveal = smooth(clamp((t - 0.35) / 0.5));
        const fade = 1 - smooth(clamp((t - 1.45) / 0.35));
        bigTitle(ctx, o.text.puzzle, 540, 700, 300, fade * reveal);
        ctx.fillStyle = CREAM;
        const wA = 760, wB = 560;
        ctx.fillRect(lerp(-wA, 72, inA) + out * 1100, 190, wA, 150);
        ctx.fillRect(lerp(-wB, 72, inB) + out * 1100, 360, wB, 70);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.fillStyle = INK;
        ctx.font = `900 54px ${SANS}`;
        const lines = headlineLines(o.text.headline);
        const ax = lerp(-wA, 72, inA) + out * 1100;
        lines.forEach((l, i) => ctx.fillText(l, ax + 30, 252 + i * 58, wA - 60));
        ctx.font = `700 24px ${MONO}`;
        ctx.fillText(upper(o.text.name), lerp(-wB, 72, inB) + out * 1100 + 30, 404, wB - 60);
        ctx.restore();
    }

    // ---- the serif look -------------------------------------------------
    const SX = 96, SW = 888;

    function serifHead(ctx, left, label, right, y) {
        ctx.fillStyle = 'rgba(244,241,234,0.88)';
        ctx.font = `600 21px ${SANS}`;
        const lw = tracked(ctx, left, SX, y, 6);
        if (label) {
            ctx.font = `italic 36px ${ITALIC}`;
            ctx.fillText(label, SX + lw + 20, y + 1, SW - lw - 200);
        }
        if (right) {
            ctx.font = `600 21px ${SANS}`;
            tracked(ctx, right, SX + SW, y, 4, 'right');
        }
        ctx.fillStyle = 'rgba(244,241,234,0.35)';
        ctx.fillRect(SX, y + 16, SW, 1.5);
    }

    /** Serif tokens, a grid of `cols` for the scramble, wrapped for the solve. */
    function serifTokens(ctx, plan, texts, hi, y, size, lineH, visible, grid) {
        ctx.font = `${size}px ${SERIF}`;
        let items, lines;
        if (grid) {
            const cols = 7, cw = SW / cols;
            items = texts.map((t, i) => ({ i, x: (i % cols) * cw, line: Math.floor(i / cols), w: ctx.measureText(t).width }));
            lines = Math.ceil(texts.length / cols);
        } else {
            const steps = plan.solutionTokens;
            const lay = wrap(ctx, texts, SW, i => i > 0 && steps[i].step !== steps[i - 1].step, 1.9);
            items = lay.items; lines = lay.lines;
        }
        const cur = hi >= 0 ? items[hi] : null;
        const first = windowFrom(cur ? cur.line : 0, lines, visible);
        for (const it of items) {
            const row = it.line - first;
            if (row < 0 || row >= visible) continue;
            const x = SX + it.x, by = y + row * lineH;
            if (it.sep !== null && it.sep !== undefined) {
                ctx.fillStyle = 'rgba(244,241,234,0.28)';
                ctx.fillText('|', SX + it.sep, by);
            }
            const lit = hi >= 0 && it.i <= hi;
            ctx.fillStyle = lit ? 'rgba(248,246,240,1)' : 'rgba(244,241,234,0.4)';
            ctx.fillText(texts[it.i], x, by);
            if (it.i === hi) {
                ctx.fillStyle = '#8ff0b4';
                ctx.fillRect(x, by + size * 0.16, it.w, Math.max(3, size * 0.05));
            }
        }
    }

    function serifOverlay(ctx, plan, f, o) {
        const S = o.strings;
        const scr = plan.scrambleTokens.map(x => x.text);
        const sol = plan.solutionTokens.map(x => x.text);
        if (f.phase === 'scramble') {
            serifHead(ctx, S.scramble, '', `${pad2(Math.max(0, f.hi + 1))} / ${pad2(scr.length)}`, 232);
            serifTokens(ctx, plan, scr, f.hi, 330, 70, 90, 3, true);
            return;
        }
        const step = f.step >= 0 ? plan.displaySteps[f.step] : null;
        const label = step ? step.label : '';
        if (f.phase === 'inspect' || f.phase === 'solve' || f.phase === 'hold') {
            const right = f.phase === 'inspect' ? '' : `${pad2(Math.max(0, f.hi + 1))} / ${pad2(sol.length)}`;
            serifHead(ctx, f.phase === 'inspect' ? S.inspect : S.reconstruction, label, right, 232);
            serifTokens(ctx, plan, sol, f.hi, 320, 50, 66, 4, false);
            if (o.footage && f.phase !== 'inspect') {
                footageRect(ctx, o.footage, SX + SW - 330, 1250, 330, 186);
            }
            return;
        }
        if (f.phase === 'replay') {
            serifHead(ctx, S.replay, fill(S.slowMoSerif, { n: plan.factor }), `T+${Core.formatClock(f.timerMs, 2)}`, 232);
            serifTokens(ctx, plan, sol, f.hi, 320, 50, 66, 3, false);
        }
    }

    function serifCard(ctx, plan, o, k) {
        const txt = o.text;
        ctx.save();
        ctx.globalAlpha = k;
        ctx.translate(0, (1 - k) * 24);
        const result = txt.result || Core.formatClock(plan.T, 2);
        let size = 250;
        ctx.font = `${size}px ${SERIF}`;
        while (ctx.measureText(result).width > SW - 70 && size > 90) { size -= 10; ctx.font = `${size}px ${SERIF}`; }
        ctx.fillStyle = '#f7f4ec';
        const rw = ctx.measureText(result).width;
        ctx.fillText(result, SX - 6, 520);
        ctx.font = `${Math.round(size * 0.24)}px ${SERIF}`;
        ctx.fillText('s', SX + rw + 6, 520 - size * 0.5);
        ctx.font = `italic 74px ${ITALIC}`;
        ctx.fillText(txt.headline || '', SX, 618, SW);
        ctx.fillStyle = 'rgba(247,244,236,0.5)';
        ctx.fillRect(SX, 652, 240, 2);
        ctx.fillStyle = 'rgba(247,244,236,0.92)';
        ctx.font = `600 23px ${SANS}`;
        tracked(ctx, upper(txt.name), SX, 712, 6);
        ctx.font = `italic 36px ${ITALIC}`;
        [txt.comp, txt.date, txt.detail].filter(Boolean).forEach((l, i) => ctx.fillText(l, SX, 768 + i * 46, 470));
        ctx.restore();
    }

    function serifIntro(ctx, plan, f, o) {
        const t = f.local;
        const a = smooth(clamp((t - 0.2) / 0.5)) * (1 - smooth(clamp((t - 1.4) / 0.4)));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = '#f7f4ec';
        ctx.font = `600 23px ${SANS}`;
        tracked(ctx, upper(o.text.headline), 540, 300 - (1 - a) * 10, 7, 'center');
        ctx.font = `italic 230px ${ITALIC}`;
        ctx.textAlign = 'center';
        ctx.fillText(o.text.puzzle, 540, 560 + (1 - a) * 20);
        ctx.textAlign = 'left';
        ctx.restore();
    }

    // ---- the brand -------------------------------------------------------
    const LOGO = ['#FF6B35', '#F7C948', '#2ECC71', '#E74C3C', null, '#3498DB', '#9B59B6', '#1ABC9C', '#FF6B35'];
    function brand(ctx) {
        const x = 72, y = 58, s = 11, g = 3;
        ctx.save();
        ctx.globalAlpha = 0.92;
        LOGO.forEach((c, i) => {
            ctx.fillStyle = c || 'rgba(255,255,255,0.25)';
            roundRect(ctx, x + (i % 3) * (s + g), y + Math.floor(i / 3) * (s + g), s, s, 2.5);
            ctx.fill();
        });
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 27px ${SANS}`;
        ctx.fillText('CubingHQ', x + 3 * (s + g) + 10, y + 32);
        ctx.restore();
    }

    // ---- one frame ---------------------------------------------------------
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {object} plan   from Gen3DCore.build
     * @param {number} t      seconds into the video
     * @param {object} o      { look: 'mono'|'serif', text: {...}, strings: {...},
     *                          footage: <video> or null, brand: bool }
     */
    function draw(canvas, plan, t, o) {
        const ctx = canvas.getContext('2d');
        const scale = canvas.width / W;
        const opts = Object.assign({ look: 'mono', text: {}, brand: true }, o || {});
        opts.strings = Object.assign({}, DEFAULT_STRINGS, opts.strings || {});
        const look = LOOK[opts.look] ? opts.look : 'mono';
        const K = kit(plan && plan.puzzle ? plan.puzzle : opts.puzzle);
        opts.text = Object.assign({}, opts.text, { puzzle: (opts.text && opts.text.puzzle) || K.P.label });
        const f = Core.frame(plan, t);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(background(scale), 0, 0);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';

        const finalK = f.phase === 'final' ? smooth(clamp((f.local - 0.15) / 0.5)) : 0;
        if (f.phase === 'final' && look === 'mono') bigTitle(ctx, opts.text.puzzle, 540, 950, 330, finalK);
        if (f.phase === 'intro' && look === 'mono') monoIntro(ctx, plan, f, opts);
        if (f.phase === 'intro' && look === 'serif') serifIntro(ctx, plan, f, opts);

        const cam = camera(f, look, t, K);
        drawShadow(ctx, cam, K);
        const states = plan && plan.ok ? plan.states : [K.idle];
        const snap = states[Math.min(f.state, states.length - 1)];
        if (K.kind === 'pyra') drawPyra(ctx, snap, f.turn, cam, K);
        else drawCube(ctx, snap, f.turn, cam, K);

        drawDigits(ctx, Core.formatClock(f.timerMs, look === 'serif' ? 2 : 3), f.running);

        if (plan && plan.ok) {
            if (look === 'mono') {
                monoOverlay(ctx, plan, f, opts);
                if (f.phase === 'final') monoCard(ctx, plan, opts, finalK);
            } else {
                serifOverlay(ctx, plan, f, opts);
                if (f.phase === 'final') serifCard(ctx, plan, opts, finalK);
            }
        }
        if (f.fade > 0) {
            ctx.fillStyle = `rgba(255,255,255,${(f.fade * 0.55).toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);
        }
        if (opts.brand) brand(ctx);
        return f;
    }

    window.Gen3DRender = { W, H, draw, DEFAULT_STRINGS, LOOKS: Object.keys(LOOK) };
})();
