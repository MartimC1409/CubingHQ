/* ============================================================
   CubingHQ — Emerald layer: behaviour
   ------------------------------------------------------------
   Three independent pieces, each safe to fail on its own:

   1. Backdrop   builds the fixed .vg-bg layers (blobs, beam,
                 cube-face floor, rails, particles, grain) on
                 every page that loads this file.
   2. Spotlight  solid buttons light up under the pointer
                 (--mx / --my, read by emerald-ui.css).
   0. Effects    full or reduced (html[data-effects]), chosen in
                 the Theme menu or automatically; see below.
   3. Cubes      home view only: WebGL Rubik's cubes float in
                 the corners, follow the pointer, and every few
                 seconds turn one of their layers — real quarter
                 turns, so they stay legal cubes. three.js is
                 fetched only here, after the page has loaded and
                 the browser is idle, only if WebGL works, and
                 not for reduced motion, Save-Data, a 2G-class
                 connection or a low-end device.
                 On the first visit of a session the home page
                 opens on the vault intro (index.html, CSS § 9):
                 a cube turns in front of two doors, the doors
                 part; these cubes pop in once they are ready.

   Nothing here is needed to use the site: if three.js never
   arrives the CSS cubes in the hero stay, and the intro runs
   and clears itself on its own CSS clock.
   ============================================================ */
(function () {
    'use strict';

    const doc = document;
    const root = doc.documentElement;
    const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
    const reduced = mq('(prefers-reduced-motion: reduce)');
    const coarse = mq('(pointer: coarse)');
    const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';

    /* ---------------------------------------------------------
       0. Effects: full or reduced
       html[data-effects="full" | "lite"]. The Theme menu offers
       Automatic, Reduced and Full (sc-effects). Automatic picks
       reduced for a modest computer — four threads or fewer, 4 GB
       of memory or less, reduced motion, Save-Data — and for one
       that was measured not keeping up (below, sc-effects-auto,
       remembered for two weeks). Reduced keeps the look and drops
       what the graphics card pays for every frame: the moving,
       blurred light behind the page, the grain, the particles,
       frosted glass and the WebGL cubes (emerald-ui.css § 11b).
       --------------------------------------------------------- */
    const FX_KEY = 'sc-effects';
    const FX_AUTO_KEY = 'sc-effects-auto';
    const FX_CHOICES = ['auto', 'lite', 'full'];
    const FX_REMEMBER = 14 * 24 * 60 * 60 * 1000;
    const store = {
        get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
        set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    };
    function fxChoice() {
        const v = store.get(FX_KEY);
        return FX_CHOICES.indexOf(v) !== -1 ? v : 'auto';
    }
    function modestDevice() {
        const c = navigator.connection || {};
        if (reduced || c.saveData) return true;
        if (navigator.deviceMemory && navigator.deviceMemory <= 4) return true;
        if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) return true;
        const slowAt = Number(store.get(FX_AUTO_KEY)) || 0;
        return Date.now() - slowAt < FX_REMEMBER;
    }
    function fxEffective() {
        const c = fxChoice();
        return c === 'auto' ? (modestDevice() ? 'lite' : 'full') : c;
    }
    function fxApply() {
        const fx = fxEffective();
        if (root.getAttribute('data-effects') !== fx) {
            root.setAttribute('data-effects', fx);
            doc.dispatchEvent(new CustomEvent('app-effects-changed', { detail: { effects: fx, choice: fxChoice() } }));
        }
        return fx;
    }
    fxApply();
    window.ChqEffects = {
        choice: fxChoice,
        effective: () => root.getAttribute('data-effects') || fxEffective(),
        set(choice) {
            if (FX_CHOICES.indexOf(choice) === -1) return;
            store.set(FX_KEY, choice);
            fxApply();
        },
    };

    // Automatic, still full: watch a few seconds of frames once the page
    // has settled. If the typical frame misses the 50 fps mark, this
    // computer pays too much for the effects; reduce them now and on the
    // next visits.
    function watchFrames() {
        if (fxChoice() !== 'auto' || fxEffective() !== 'full' || !window.requestAnimationFrame) return;
        const gaps = [];
        let last = 0, until = 0;
        const step = (t) => {
            if (fxChoice() !== 'auto' || root.getAttribute('data-effects') !== 'full') return;
            if (doc.hidden) { last = 0; requestAnimationFrame(step); return; }
            if (!until) until = t + 3000;
            if (last) gaps.push(t - last);
            last = t;
            if (t < until) { requestAnimationFrame(step); return; }
            if (gaps.length < 30) return;
            gaps.sort((a, b) => a - b);
            const median = gaps[Math.floor(gaps.length / 2)];
            const slow = gaps.filter(g => g > 34).length / gaps.length;
            if (median > 20 || slow > 0.2) {
                store.set(FX_AUTO_KEY, String(Date.now()));
                fxApply();
            }
        };
        const start = () => setTimeout(() => requestAnimationFrame(step), 1500);
        if (doc.readyState === 'complete') start();
        else window.addEventListener('load', start, { once: true });
    }

    /* ---------------------------------------------------------
       1. Backdrop
       --------------------------------------------------------- */
    function buildBackdrop() {
        if (!doc.body || doc.querySelector('.vg-bg')) return;
        const bg = doc.createElement('div');
        bg.className = 'vg-bg';
        if (root.hasAttribute('data-vg-calm')) bg.classList.add('vg-calm');
        bg.setAttribute('aria-hidden', 'true');
        bg.innerHTML =
            '<div class="vg-bl vg-b1"></div><div class="vg-bl vg-b2"></div>' +
            '<div class="vg-bl vg-b3"></div><div class="vg-bl vg-b4"></div>' +
            '<div class="vg-beam"></div><div class="vg-floor"></div><div class="vg-col"></div>' +
            '<div class="vg-tiles"></div><div class="vg-rails"></div>' +
            '<div class="vg-up"></div><div class="vg-up2"></div><div class="vg-noise"></div>';
        doc.body.insertBefore(bg, doc.body.firstChild);
    }

    /* ---------------------------------------------------------
       2. Pointer spotlight on solid buttons
       --------------------------------------------------------- */
    const SOLID = '.vg-solid, .btn-primary, .btn-accent, .lu-btn-default';
    function initSpotlight() {
        doc.addEventListener('pointermove', (e) => {
            const el = e.target && e.target.closest ? e.target.closest(SOLID) : null;
            if (!el) return;
            const r = el.getBoundingClientRect();
            el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
            el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
        }, { passive: true });
    }

    /* ---------------------------------------------------------
       Navbar fit (desktop)
       Labels only when the whole labelled row clears the brand.
       Measured rather than guessed from the viewport width: the row's
       width depends on the language, the font that actually loaded
       and whether someone is signed in. Sets html.vg-nav-roomy, which
       emerald-ui.css § 6b reads.
       --------------------------------------------------------- */
    function initNavFit() {
        const links = doc.getElementById('nav-links');
        const brand = doc.querySelector('.nav-brand');
        if (!links || !brand) return;
        const desk = window.matchMedia ? window.matchMedia('(min-width: 851px)') : null;
        const GAP = 24;   // clear space kept between the brand and the row
        // Where the row actually starts: its first visible button. The
        // container's own box is no guide — it can be wider than what
        // it holds.
        const rowLeft = () => {
            let left = Infinity;
            for (const el of links.children) {
                if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
                const r = el.getBoundingClientRect();
                if (r.width) left = Math.min(left, r.left);
            }
            return left;
        };
        let raf = 0;
        const check = () => {
            raf = 0;
            if (!desk || !desk.matches) { root.classList.remove('vg-nav-roomy'); return; }
            root.classList.add('vg-nav-roomy');   // measure with labels shown
            const fits = rowLeft() >= brand.getBoundingClientRect().right + GAP;
            if (!fits) root.classList.remove('vg-nav-roomy');
        };
        const queue = () => { if (!raf) raf = requestAnimationFrame(check); };
        check();
        window.addEventListener('resize', queue, { passive: true });
        if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(queue);
        // The row changes size with the language, the font that loads,
        // and buttons appearing on sign-in; re-measure whenever it does.
        // Settles in one extra frame at most: a check ends either where
        // it started (no change to report) or labelled and fitting.
        if (window.ResizeObserver) new ResizeObserver(queue).observe(links);
        new MutationObserver(queue).observe(links, {
            subtree: true, childList: true, characterData: true,
            attributes: true, attributeFilter: ['style', 'hidden', 'class'],
        });
    }

    /* ---------------------------------------------------------
       Intro staging
       The intro is pure CSS, timed from --vg-go (seconds after its
       animations start; .15s by default). This reads that same
       clock — the doors' animation start time — so the stage
       classes land exactly when the doors move, moves them along,
       and lets a tap or a key skip straight to the doors parting.
       --------------------------------------------------------- */
    const DOORS = 0.7;       // doors start to part, after go
    const POP = 0.95;        // corner cubes pop in
    const DONE = 1.0;        // canvas drops back behind the page
    const GONE = 1.6;        // doors fully off screen
    const SETTLED = 2.1;     // hero has finished rising

    const now = () => performance.now() / 1000;
    function introActive() { return root.classList.contains('vg-intro'); }
    function goTime() {
        const v = parseFloat(getComputedStyle(root).getPropertyValue('--vg-go'));
        return isFinite(v) ? v : 0.35;
    }

    // Seconds on the intro's CSS clock, or null with no intro.
    let introStart = null;   // ms, document timeline
    function introClock() {
        if (introStart === null) {
            const door = doc.querySelector('#vg-intro .vg-l');
            const a = door && door.getAnimations ? door.getAnimations()[0] : null;
            if (a && a.startTime != null) introStart = a.startTime;
            // Not started (or no Web Animations API): navigation start
            // is the nearest stand-in.
            else return performance.now() / 1000;
        }
        return (performance.now() - introStart) / 1000;
    }
    /** Seconds since "go" on the intro clock; Infinity once it is over. */
    function sinceGo() {
        if (!introActive()) return Infinity;
        return introClock() - goTime();
    }

    function initIntroStaging() {
        const intro = doc.getElementById('vg-intro');
        if (!intro || !introActive()) return;

        const skip = () => {
            if (sinceGo() >= DOORS) return;
            // Move "go" back so that the doors part right now; every
            // timed part of the intro follows the same property.
            root.style.setProperty('--vg-go', `${(introClock() - DOORS).toFixed(3)}s`);
        };
        const onKey = (e) => { if (e.key !== 'Tab') skip(); };
        intro.addEventListener('pointerdown', skip);
        doc.addEventListener('keydown', onKey);

        const timer = setInterval(() => {
            const e = sinceGo();
            if (e >= DOORS) root.classList.add('vg-intro-open');
            if (e >= DONE) root.classList.add('vg-intro-done');
            if (e >= GONE && intro.isConnected) {
                intro.remove();
                doc.removeEventListener('keydown', onKey);
            }
            if (e >= SETTLED) {
                clearInterval(timer);
                root.classList.remove('vg-intro', 'vg-intro-open', 'vg-intro-done');
            }
        }, 60);
    }

    /* ---------------------------------------------------------
       3. WebGL cubes
       --------------------------------------------------------- */
    function webglOk() {
        try {
            const c = doc.createElement('canvas');
            const gl = window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'));
            if (!gl) return false;
            // Drawn by the processor, not a graphics card: far too dear for decoration.
            const info = gl.getExtension('WEBGL_debug_renderer_info');
            const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '') : '';
            const lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
            return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
        } catch (e) { return false; }
    }

    function loadThree() {
        if (window.THREE) return Promise.resolve(window.THREE);
        return new Promise((resolve, reject) => {
            let s = doc.getElementById('vg-three');
            if (!s) {
                s = doc.createElement('script');
                s.id = 'vg-three';
                s.src = THREE_URL;
                s.async = true;
                doc.head.appendChild(s);
            }
            s.addEventListener('load', () => (window.THREE ? resolve(window.THREE) : reject(new Error('no THREE'))));
            s.addEventListener('error', () => reject(new Error('three.js failed to load')));
        });
    }

    // WCA colour scheme (sRGB; converted to linear where it is used,
    // since the renderer outputs sRGB).
    const STICKER = {
        U: 0xf3f3ee, D: 0xffd200, F: 0x00a24a,
        B: 0x0047b3, R: 0xc4122f, L: 0xff6a00,
    };

    function cssColour(name, fallback) {
        const v = getComputedStyle(root).getPropertyValue(name).trim();
        return v || fallback;
    }

    function startCubes(THREE, homeView) {
        const canvas = doc.createElement('canvas');
        canvas.id = 'vg-gl';
        canvas.setAttribute('aria-hidden', 'true');
        const bg = doc.querySelector('.vg-bg');
        if (bg && bg.nextSibling) doc.body.insertBefore(canvas, bg.nextSibling);
        else doc.body.insertBefore(canvas, doc.body.firstChild);

        let rn;
        try {
            rn = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
        } catch (e) {
            canvas.remove();
            return;
        }
        // Decoration behind the page: 1.5x is sharp enough, and a 2x canvas
        // costs the graphics card four times the pixels of 1x.
        rn.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.5));
        rn.toneMapping = THREE.ACESFilmicToneMapping;
        rn.toneMappingExposure = 0.86;
        rn.outputEncoding = THREE.sRGBEncoding;

        let dead = false;
        canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            dead = true;
            canvas.remove();
            root.classList.remove('vg-gl');
        }, false);

        const scene = new THREE.Scene();
        const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
        cam.position.set(0, 0, 24);

        /* ---- environment for real reflections on the plastic ---- */
        const accent = new THREE.Color(cssColour('--vg-a', '#28e39a'));
        const accent2 = new THREE.Color(cssColour('--vg-a2', '#9bffd9'));
        function envTexture() {
            const es = new THREE.Scene();
            es.add(new THREE.Mesh(new THREE.BoxGeometry(60, 60, 60),
                new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: 0x05100c })));
            [
                [accent2, 2.4, [-14, 10, 10], [16, 10]],
                [new THREE.Color(0x58d6ff), 1.3, [16, 4, -10], [14, 14]],
                [new THREE.Color(0xffffff), 2.2, [0, 18, 4], [22, 8]],
                [accent, 1.4, [10, -12, 12], [12, 10]],
            ].forEach(([c, k, p, sz]) => {
                const m = new THREE.Mesh(new THREE.PlaneGeometry(sz[0], sz[1]),
                    new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(k) }));
                m.position.set(p[0], p[1], p[2]);
                m.lookAt(0, 0, 0);
                es.add(m);
            });
            const pm = new THREE.PMREMGenerator(rn);
            const t = pm.fromScene(es, 0.03).texture;
            pm.dispose();
            return t;
        }
        scene.environment = envTexture();

        /* ---- light: warm key from top left, cool fill, accent rims ---- */
        scene.add(new THREE.AmbientLight(0x1a2d26, 0.35));
        const key = new THREE.DirectionalLight(0xfff3e2, 2.2);
        key.position.set(-9, 13, 11);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xcfe3ff, 0.55);
        fill.position.set(10, 2, 8);
        scene.add(fill);
        const rim = new THREE.DirectionalLight(accent, 1.6);
        rim.position.set(8, -1, -7);
        scene.add(rim);
        const rim2 = new THREE.DirectionalLight(0x4bb6ff, 0.8);
        rim2.position.set(-9, -4, -6);
        scene.add(rim2);

        doc.addEventListener('app-theme-changed', () => {
            rim.color.set(cssColour('--vg-a', '#28e39a'));
        });

        /* ---- geometry ---- */
        // A box with every edge rounded: push each vertex out from the
        // nearest point of a smaller inner box. Normals are set from the
        // same offset so the rounding shades smoothly across face seams.
        function roundedBox(size, radius, seg) {
            const g = new THREE.BoxGeometry(size, size, size, seg, seg, seg);
            const pos = g.attributes.position;
            const nor = g.attributes.normal;
            const inner = size / 2 - radius;
            const v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
            const clamp = (x) => Math.max(-inner, Math.min(inner, x));
            for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i);
                c.set(clamp(v.x), clamp(v.y), clamp(v.z));
                n.subVectors(v, c);
                if (n.lengthSq() < 1e-10) n.fromBufferAttribute(nor, i);
                n.normalize();
                v.copy(c).addScaledVector(n, radius);
                pos.setXYZ(i, v.x, v.y, v.z);
                nor.setXYZ(i, n.x, n.y, n.z);
            }
            return g;
        }
        function roundedSquare(w, r) {
            const s = new THREE.Shape();
            const h = w / 2;
            s.moveTo(-h + r, -h);
            s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r);
            s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h);
            s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r);
            s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
            return new THREE.ShapeGeometry(s, 6);
        }

        const CUBIE = 0.94;
        const bodyGeo = roundedBox(CUBIE, 0.11, 5);
        const stickerGeo = roundedSquare(0.8, 0.13).toNonIndexed();
        const bodyMat = new THREE.MeshPhysicalMaterial({
            color: 0x0b0d0c, roughness: 0.45, metalness: 0,
            clearcoat: 0.45, clearcoatRoughness: 0.4, envMapIntensity: 0.55,
        });
        bodyMat.color.convertSRGBToLinear();
        // Matte-ish stickers: a glossy coat mirrors the white light
        // panel and washes the colours out to pastel.
        const stickerMat = new THREE.MeshPhysicalMaterial({
            vertexColors: true, roughness: 0.42, metalness: 0,
            clearcoat: 0.35, clearcoatRoughness: 0.32, envMapIntensity: 0.28,
        });

        // Outward faces of a cubie at grid position (x, y, z), each with
        // the rotation that turns a +Z-facing sticker onto that face.
        const FACE_DIRS = [
            ['R', 'x', 1, [0, Math.PI / 2, 0]], ['L', 'x', -1, [0, -Math.PI / 2, 0]],
            ['U', 'y', 1, [-Math.PI / 2, 0, 0]], ['D', 'y', -1, [Math.PI / 2, 0, 0]],
            ['F', 'z', 1, [0, 0, 0]], ['B', 'z', -1, [0, Math.PI, 0]],
        ];

        // All of a cubie's stickers in one geometry (vertex colours), so
        // a cube is 52 draw calls rather than 80.
        function stickersFor(p) {
            const parts = [];
            const m = new THREE.Matrix4(), e = new THREE.Euler(), off = new THREE.Vector3();
            for (const [face, axis, sign, rot] of FACE_DIRS) {
                if (p[axis] !== sign) continue;
                const g = stickerGeo.clone();
                e.set(rot[0], rot[1], rot[2]);
                off.set(0, 0, 0);
                off[axis] = sign * (CUBIE / 2 + 0.004);
                m.makeRotationFromEuler(e).setPosition(off);
                g.applyMatrix4(m);
                const col = new THREE.Color(STICKER[face]).convertSRGBToLinear();
                const n = g.attributes.position.count;
                const colours = new Float32Array(n * 3);
                for (let i = 0; i < n; i++) col.toArray(colours, i * 3);
                g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
                parts.push(g);
            }
            const total = parts.reduce((a, g) => a + g.attributes.position.count, 0);
            const P = new Float32Array(total * 3), N = new Float32Array(total * 3), C = new Float32Array(total * 3);
            let o = 0;
            for (const g of parts) {
                P.set(g.attributes.position.array, o * 3);
                N.set(g.attributes.normal.array, o * 3);
                C.set(g.attributes.color.array, o * 3);
                o += g.attributes.position.count;
                g.dispose();
            }
            const merged = new THREE.BufferGeometry();
            merged.setAttribute('position', new THREE.BufferAttribute(P, 3));
            merged.setAttribute('normal', new THREE.BufferAttribute(N, 3));
            merged.setAttribute('color', new THREE.BufferAttribute(C, 3));
            return merged;
        }

        // 26 sticker sets, one per cubie position, shared by every cube.
        const stickerSets = new Map();
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
            if (!x && !y && !z) continue;
            stickerSets.set(`${x},${y},${z}`, stickersFor({ x, y, z }));
        }

        /* ---- cubes and quarter turns ---- */
        const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
        const AXIS_NAMES = ['x', 'y', 'z'];
        const snapM = new THREE.Matrix4();

        function snap(c) {
            c.position.set(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.position.z));
            snapM.makeRotationFromQuaternion(c.quaternion);
            const el = snapM.elements;
            for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) el[i] = Math.round(el[i]);
            c.quaternion.setFromRotationMatrix(snapM);
        }

        function layer(cube, axis, index) {
            return cube.userData.cubies.filter((c) => Math.round(c.position[axis]) === index);
        }

        function turnNow(cube, axis, index, dir) {
            const q = new THREE.Quaternion().setFromAxisAngle(AXES[axis], dir * Math.PI / 2);
            for (const c of layer(cube, axis, index)) {
                c.position.applyQuaternion(q);
                c.quaternion.premultiply(q);
                snap(c);
            }
        }

        function randomMove() {
            return [AXIS_NAMES[(Math.random() * 3) | 0], ((Math.random() * 3) | 0) - 1, Math.random() < 0.5 ? 1 : -1];
        }

        function makeCube() {
            const cube = new THREE.Group();
            const cubies = [];
            for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
                if (!x && !y && !z) continue;
                const c = new THREE.Group();
                c.add(new THREE.Mesh(bodyGeo, bodyMat));
                c.add(new THREE.Mesh(stickerSets.get(`${x},${y},${z}`), stickerMat));
                c.position.set(x, y, z);
                cube.add(c);
                cubies.push(c);
            }
            cube.userData = { cubies, turn: null, next: 0 };
            // A real scramble, so what you see is a legal cube state.
            for (let i = 0; i < 22; i++) turnNow(cube, ...randomMove());
            return cube;
        }

        // Animated quarter turn: each cubie keeps where it started and
        // is placed by the eased rotation every frame, then snapped.
        const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
        const qTmp = new THREE.Quaternion();
        function startTurn(cube, move, dur) {
            const [axis, index, dir] = move;
            cube.userData.turn = {
                axis, dir, t0: now(), dur,
                members: layer(cube, axis, index).map((c) => ({ c, p: c.position.clone(), q: c.quaternion.clone() })),
            };
        }
        function stepTurn(cube, t) {
            const tr = cube.userData.turn;
            if (!tr) return false;
            const k = Math.min(1, (t - tr.t0) / tr.dur);
            qTmp.setFromAxisAngle(AXES[tr.axis], tr.dir * (Math.PI / 2) * ease(k));
            for (const m of tr.members) {
                m.c.position.copy(m.p).applyQuaternion(qTmp);
                m.c.quaternion.copy(m.q).premultiply(qTmp);
            }
            if (k >= 1) {
                tr.members.forEach((m) => snap(m.c));
                cube.userData.turn = null;
            }
            return true;
        }

        /* ---- placement: fractions of the visible half-extent at each depth ----
           d: one centred column; m: a phone; w: the wide hero (two
           columns from 1000px), where the words fill the left and the
           stage the right, so the cubes keep to the screen's edges. */
        const BASE = 0.8;
        const WIDE = 1000;
        const defs = [
            { d: [-0.84, -0.40, -1, 1.00], m: [-0.96, -0.60, -1.5, 0.62], w: [-1.00, -0.50, -1, 0.80], rx: 0.52, ry: -0.62, rz: -0.08 },
            { d: [0.86, 0.44, -4, 0.84], m: [0.98, 0.62, -3.5, 0.50], w: [1.00, 0.50, -4, 0.72], rx: 0.46, ry: 0.68, rz: 0.10 },
            { d: [0.80, -0.72, -8, 0.62], m: [0.92, -0.86, -7, 0.40], w: [0.96, -0.80, -8, 0.50], rx: 0.58, ry: 0.42, rz: 0.06 },
            { d: [-0.82, 0.70, -9, 0.54], m: [-0.92, 0.84, -8, 0.34], w: [-0.97, 0.84, -9, 0.44], rx: 0.40, ry: -0.70, rz: -0.07 },
        ];
        const cubes = defs.map((d, i) => {
            const c = makeCube();
            c.rotation.set(d.rx, d.ry, d.rz);
            c.userData.ph = i * 2.3;
            c.userData.s = 1;
            c.userData.next = 0;
            c.scale.setScalar(0.001);
            scene.add(c);
            return c;
        });

        function fit() {
            const w = window.innerWidth, h = window.innerHeight;
            rn.setSize(w, h, false);
            cam.aspect = w / h;
            cam.updateProjectionMatrix();
            const mob = w < 760;
            cubes.forEach((g, i) => {
                const a = mob ? defs[i].m : w >= WIDE ? defs[i].w : defs[i].d;
                const dist = cam.position.z - a[2];
                const hh = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
                const hw = hh * cam.aspect;
                g.position.set(a[0] * hw, a[1] * hh, a[2]);
                g.userData.y0 = a[1] * hh;
                g.userData.s = a[3] * BASE;
                if (introDone) g.scale.setScalar(g.userData.s);
            });
        }

        let introDone = false;
        fit();
        window.addEventListener('resize', fit, { passive: true });
        rn.compile(scene, cam);
        rn.render(scene, cam);
        root.classList.add('vg-gl');

        // No intro this visit, or three.js arrived after the doors had
        // parted: the corner cubes pop in from now rather than on cue.
        const lateStart = sinceGo() > POP ? now() : 0;

        /* ---- pointer / tilt parallax ---- */
        let tx = 0, ty = 0, px = 0, py = 0;
        window.addEventListener('pointermove', (e) => {
            tx = e.clientX / window.innerWidth - 0.5;
            ty = e.clientY / window.innerHeight - 0.5;
        }, { passive: true });
        window.addEventListener('deviceorientation', (e) => {
            if (e.gamma == null) return;
            tx = Math.max(-0.5, Math.min(0.5, e.gamma / 50));
            ty = Math.max(-0.5, Math.min(0.5, (e.beta - 45) / 50));
        }, { passive: true });

        /* ---- fade with scroll; hide off the home view ---- */
        const onScroll = () => {
            const k = Math.min(1, (window.scrollY || 0) / (window.innerHeight * 1.1));
            canvas.style.setProperty('--vg-gl-o', String(1 - k * 0.7));
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();

        // Drawn only while the home view shows, its hero is on screen and
        // effects are full: scrolled down to the tools, nothing is drawn.
        const hero = homeView.querySelector('.vg-hero') || homeView;
        let heroSeen = true;
        const homeActive = () => heroSeen && root.getAttribute('data-effects') !== 'lite' &&
            homeView.classList.contains('active') && getComputedStyle(homeView).display !== 'none';
        let running = false;
        function setActive(on) {
            canvas.classList.toggle('vg-off', !on);
            if (on && !running && !dead) { running = true; requestAnimationFrame(loop); }
            if (!on) running = false;
        }
        new MutationObserver(() => setActive(homeActive()))
            .observe(homeView, { attributes: true, attributeFilter: ['class', 'style'] });
        if (window.IntersectionObserver) {
            new IntersectionObserver((entries) => {
                heroSeen = entries[entries.length - 1].isIntersecting;
                setActive(homeActive());
            }).observe(hero);
        }
        doc.addEventListener('app-effects-changed', () => {
            if (dead) return;
            if (root.getAttribute('data-effects') !== 'lite') { setActive(homeActive()); return; }
            // Reduced: let the graphics card go entirely.
            setActive(false);
            dead = true;
            try { rn.dispose(); rn.forceContextLoss(); } catch (e) { /* already gone */ }
            canvas.remove();
            root.classList.remove('vg-gl');
            // Full again later: build them afresh (three.js is already here).
            const again = () => {
                if (root.getAttribute('data-effects') === 'lite') return;
                doc.removeEventListener('app-effects-changed', again);
                initCubes();
            };
            doc.addEventListener('app-effects-changed', again);
        });

        /* ---- the loop ---- */
        const back = (x) => { const c = 1.70158, k = c + 1; return 1 + k * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
        // 30 frames a second: the cubes sway and turn slowly, and a
        // 120 or 144 Hz screen would otherwise draw them four times over.
        const STEP = 33;
        let last = 0;

        // Automatic effects: the cubes ask for 30 frames a second. If this
        // computer manages fewer than 20 once they settle, or drawing one
        // costs more than ~6 ms of its processor, they cost more than they
        // give here: reduce the effects, and remember it (§ 0).
        let costSum = 0, costN = 0, firstMs = 0;
        function loop(ms) {
            if (!running || dead) return;
            requestAnimationFrame(loop);
            // A hidden tab or a long gap is not this computer being slow.
            if (doc.hidden || ms - last > 1000) { costN = 0; costSum = 0; }
            if (doc.hidden) return;
            if (ms - last < STEP - 2) return;
            last = ms;
            const t0 = performance.now();
            const t = now();
            px += (tx - px) * 0.045;
            py += (ty - py) * 0.045;

            cubes.forEach((g, i) => {
                const d = defs[i];
                g.rotation.y = d.ry + Math.sin(t * 0.18 + g.userData.ph) * 0.08;
                g.rotation.x = d.rx + Math.sin(t * 0.14 + g.userData.ph) * 0.05;
                g.position.y = g.userData.y0 + Math.sin(t * 0.26 + g.userData.ph) * 0.13;
                if (introDone && !stepTurn(g, t) && t > g.userData.next) {
                    startTurn(g, randomMove(), 0.42);
                    g.userData.next = t + 1.8 + Math.random() * 3.2;
                }
            });
            cam.position.x = px * 1.6;
            cam.position.y = -py * 1.1;
            cam.lookAt(0, 0, 0);

            if (!introDone) {
                // On cue as the doors part, or straight away if late.
                const p = lateStart ? (t - lateStart) + POP : sinceGo();
                cubes.forEach((g, i) => {
                    const q = Math.min(1, Math.max(0, (p - POP - i * 0.08) / 0.55));
                    g.scale.setScalar(Math.max(0.001, g.userData.s * back(q)));
                });
                if (p > POP + 1) {
                    introDone = true;
                    cubes.forEach((g) => { g.scale.setScalar(g.userData.s); g.userData.next = t + Math.random() * 1.5; });
                }
            }
            rn.render(scene, cam);
            if (introDone && costN < 60 && fxChoice() === 'auto') {
                if (!costN) firstMs = ms;
                costSum += performance.now() - t0;
                if (++costN === 60 && (costSum / costN > 6 || (ms - firstMs) / 59 > 50)) {
                    store.set(FX_AUTO_KEY, String(Date.now()));
                    fxApply();
                }
            }
        }

        setActive(homeActive());
    }

    // The WebGL cubes are decoration, so they wait their turn and stay away
    // from devices and connections that would pay most for them.
    function cubesWelcome() {
        const c = navigator.connection || {};
        if (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')) return false;
        if (navigator.deviceMemory && navigator.deviceMemory < 4) return false;
        if (navigator.hardwareConcurrency && navigator.hardwareConcurrency < 4) return false;
        return true;
    }

    // After the page has loaded and the browser has a quiet moment: three.js
    // is ~150 KB and building the scene is real work, and neither should
    // compete with the page itself for the network or the main thread.
    function whenIdleAfterLoad(fn) {
        const idle = () => (window.requestIdleCallback
            ? window.requestIdleCallback(fn, { timeout: 1500 })
            : setTimeout(fn, 200));
        if (doc.readyState === 'complete') idle();
        else window.addEventListener('load', idle, { once: true });
    }

    function initCubes() {
        const homeView = doc.getElementById('home-view');
        if (!homeView || reduced || !cubesWelcome()) return;
        if (root.getAttribute('data-effects') === 'lite') {
            // Switched to full later (the Theme menu): start them then.
            const later = () => {
                if (root.getAttribute('data-effects') === 'lite') return;
                doc.removeEventListener('app-effects-changed', later);
                initCubes();
            };
            doc.addEventListener('app-effects-changed', later);
            return;
        }
        if (!webglOk()) return;
        let started = false;
        const begin = () => {
            if (started) return;
            started = true;
            whenIdleAfterLoad(() => loadThree()
                .then((THREE) => startCubes(THREE, homeView))
                .catch(() => { /* the CSS cubes in the hero stay */ }));
        };
        // Arriving on another view (a deep link), wait until home shows.
        if (homeView.classList.contains('active') && !doc.getElementById('boot-view-style')) begin();
        else {
            const mo = new MutationObserver(() => {
                if (homeView.classList.contains('active') && !doc.getElementById('boot-view-style')) {
                    mo.disconnect();
                    begin();
                }
            });
            mo.observe(homeView, { attributes: true, attributeFilter: ['class'] });
            mo.observe(doc.head, { childList: true });
        }
    }

    /* ---------------------------------------------------------
       Text-page tables on phones
       The tables in Privacy, Cookies, About and the guides were a
       min-width of 460-500px inside a 312px column, so they scrolled
       sideways. Below 600px emerald-ui.css lays each row out as a
       small card; this copies every column heading onto its cells so
       a card can still say which value is which.
       --------------------------------------------------------- */
    function labelPageTables() {
        doc.querySelectorAll('table.page-table').forEach((table) => {
            const head = table.tHead && table.tHead.rows[0];
            if (!head) return;
            const labels = [];
            Array.prototype.forEach.call(head.cells, (cell) => {
                for (let i = 0; i < (cell.colSpan || 1); i++) labels.push(cell.textContent.trim());
            });
            Array.prototype.forEach.call(table.tBodies, (body) => {
                Array.prototype.forEach.call(body.rows, (row) => {
                    let col = 0;
                    Array.prototype.forEach.call(row.cells, (cell) => {
                        if (labels[col] && !cell.hasAttribute('data-label')) cell.setAttribute('data-label', labels[col]);
                        col += cell.colSpan || 1;
                    });
                });
            });
            table.classList.add('vg-stack');
        });
    }

    /* --------------------------------------------------------- */
    function init() {
        buildBackdrop();
        initSpotlight();
        try { initNavFit(); } catch (e) { /* the icon-only bar is the fallback */ }
        try { labelPageTables(); } catch (e) { /* the cards just lose their labels */ }
        try { initIntroStaging(); } catch (e) { /* the inline failsafe still clears it */ }
        try { initCubes(); } catch (e) { /* decoration only */ }
        try { watchFrames(); } catch (e) { /* effects stay as they are */ }
    }

    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
    else init();
})();
