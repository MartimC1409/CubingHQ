/* ============================================================
   CubingHQ — Trainers: what every trainer shares
   ------------------------------------------------------------
   The Trainers page (#trainers, tr-hub.js) hosts one small module
   per trainer (tr-*.js). This file is what they have in common:

     - texts: each module brings its own, in en, pt and es (pt-BR
       reads pt), through TR.text(); the page language decides;
       Polish has a file of its own, tr-pl.js;
     - the cube: the sticker model of zb-core.js, held the WCA way
       (white on top, green in front) for scrambles, read face by
       face, drawn as a net, a top view or a corner in 3D;
     - statistics: mean, best, aoN as the WCA counts it, standard
       deviation;
     - a timer driven by Space or a tap;
     - small storage helpers (localStorage, per trainer).

   Pure parts (stats, faces, scrambles) are checked by
   scripts/test_trainers.js. Exposes window.TR (module.exports too).
   ============================================================ */
(function (root) {
    'use strict';

    const Core = root.ZBCore || (typeof require === 'function' ? require('./zb-core.js') : null);

    // ---- texts --------------------------------------------------------------
    const DICT = { en: {}, pt: {}, es: {} };
    function text(dicts) { Object.keys(dicts).forEach(l => Object.assign(DICT[l] = DICT[l] || {}, dicts[l])); }
    function lang() {
        const b = root.AppI18N && root.AppI18N.base ? root.AppI18N.base() : 'en';
        return DICT[b] ? b : 'en';
    }
    function t(key, vars) {
        let s = DICT[lang()][key];
        if (s === undefined) s = DICT.en[key];
        if (s === undefined) return key;
        if (vars && typeof s === 'string') Object.keys(vars).forEach(v => { s = s.split('{' + v + '}').join(vars[v]); });
        return s;
    }
    // A language with its own file is fetched only by the people who choose it. The
    // page names the file, so scripts/version_assets.js keeps its version current.
    const asked = {};
    function fetchTexts() {
        const l = root.AppI18N && root.AppI18N.base ? root.AppI18N.base() : 'en';
        const link = document.querySelector(`link[rel="x-chq-trainers"][hreflang="${l}"]`);
        if (!link || asked[l]) return;
        asked[l] = true;
        const s = document.createElement('script');
        s.src = link.getAttribute('href');
        s.onload = () => document.dispatchEvent(new CustomEvent('trainer-texts-loaded'));
        s.onerror = () => { asked[l] = false; s.remove(); };
        document.head.appendChild(s);
    }
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ---- statistics ---------------------------------------------------------
    // Times in ms; a DNF is Infinity.
    const finite = xs => xs.filter(x => Number.isFinite(x));
    function mean(xs) { const f = finite(xs); return f.length ? f.reduce((a, b) => a + b, 0) / f.length : null; }
    function best(xs) { const f = finite(xs); return f.length ? Math.min(...f) : null; }
    /** Average of n as the WCA counts it: drop the best and worst 5 % (one each for 5 and 12). */
    function aoN(xs, n) {
        if (xs.length < n) return null;
        const w = xs.slice(0, n).slice().sort((a, b) => a - b);
        const cut = n <= 12 ? 1 : Math.ceil(n * 0.05);
        const mid = w.slice(cut, n - cut);
        if (mid.some(x => !Number.isFinite(x))) return Infinity;
        return mid.reduce((a, b) => a + b, 0) / mid.length;
    }
    /** Best aoN over the whole list (newest first). */
    function bestAoN(xs, n) {
        let b = null;
        for (let i = 0; i + n <= xs.length; i++) {
            const a = aoN(xs.slice(i), n);
            if (a !== null && (b === null || a < b)) b = a;
        }
        return b;
    }
    function sd(xs) {
        const f = finite(xs);
        if (f.length < 2) return null;
        const m = mean(f);
        return Math.sqrt(f.reduce((a, x) => a + (x - m) * (x - m), 0) / (f.length - 1));
    }
    function fmt(ms) {
        if (ms === null || ms === undefined) return '—';
        if (!Number.isFinite(ms)) return 'DNF';
        const s = ms / 1000;
        if (s < 60) return s.toFixed(2);
        const m = Math.floor(s / 60);
        return m + ':' + (s - m * 60).toFixed(2).padStart(5, '0');
    }
    /** The usual stats block: mean, best, ao5, ao12, ao100 (current and best). */
    function summary(xs) {
        return {
            count: xs.length, mean: mean(xs), best: best(xs), sd: sd(xs),
            ao5: aoN(xs, 5), ao12: aoN(xs, 12), ao100: aoN(xs, 100),
            bestAo5: bestAoN(xs, 5), bestAo12: bestAoN(xs, 12), bestAo100: bestAoN(xs, 100),
        };
    }

    /** Stats block for timed trainers. entries: [{ ms, dnf }], newest first. */
    function statsHtml(entries) {
        const sum = summary(entries.map(x => (x.dnf ? Infinity : x.ms)));
        const cell = (k, v) => `<div><span>${esc(t(k))}</span><b>${v == null ? '—' : (Number.isFinite(v) ? fmt(v) : 'DNF')}</b></div>`;
        return `<div class="tr-stats">${cell('tr.mean', sum.mean)}${cell('tr.best', sum.best)}${cell('tr.ao5', sum.ao5)}${cell('tr.ao12', sum.ao12)}${cell('tr.ao100', sum.ao100)}</div>`;
    }
    text({
        en: { 'tr.mean': 'Mean', 'tr.best': 'Best', 'tr.ao5': 'ao5', 'tr.ao12': 'ao12', 'tr.ao100': 'ao100' },
        pt: { 'tr.mean': 'Média', 'tr.best': 'Melhor', 'tr.ao5': 'ao5', 'tr.ao12': 'ao12', 'tr.ao100': 'ao100' },
        es: { 'tr.mean': 'Media', 'tr.best': 'Mejor', 'tr.ao5': 'ao5', 'tr.ao12': 'ao12', 'tr.ao100': 'ao100' },
    });

    // ---- randomness ---------------------------------------------------------
    let rand = Math.random;
    function seed(fn) { rand = fn || Math.random; }
    const pick = list => list[Math.floor(rand() * list.length)];
    function shuffle(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }

    // ---- the cube --------------------------------------------------------------
    // zb-core's solved cube has yellow on top; a z2 holds it the WCA way.
    const clone = st => st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
    function wcaSolved() { return Core.apply(Core.solved(), 'z2'); }
    function scrambled(alg) { return Core.apply(wcaSolved(), alg); }

    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    function at(state, p, n) { const s = state.find(x => same(x.p, p) && same(x.n, n)); return s ? s.c : null; }

    // Each face read as on a net: 9 stickers, rows top to bottom, left to right.
    const FACE_READ = {
        U: { n: [0, 1, 0], cell: (r, c) => [c - 1, 1, r - 1] },
        D: { n: [0, -1, 0], cell: (r, c) => [c - 1, -1, 1 - r] },
        F: { n: [0, 0, 1], cell: (r, c) => [c - 1, 1 - r, 1] },
        B: { n: [0, 0, -1], cell: (r, c) => [1 - c, 1 - r, -1] },
        R: { n: [1, 0, 0], cell: (r, c) => [1, 1 - r, 1 - c] },
        L: { n: [-1, 0, 0], cell: (r, c) => [-1, 1 - r, c - 1] },
    };
    function faces(state) {
        const out = {};
        Object.keys(FACE_READ).forEach(f => {
            const fr = FACE_READ[f];
            out[f] = [];
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[f].push(at(state, fr.cell(r, c), fr.n));
        });
        return out;
    }

    // Random-move scrambles: no face twice in a row, no A B A on one axis.
    const AXIS = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
    function randomMoves(n, opts) {
        const facesAllowed = (opts && opts.faces) || 'URFDLB';
        const out = [];
        let last = null, prev = null;
        while (out.length < n) {
            const f = pick(facesAllowed.split(''));
            if (f === last) continue;
            if (last && prev && AXIS[f] === AXIS[last] && AXIS[last] === AXIS[prev]) continue;
            if (last && AXIS[f] === AXIS[last] && f === prev) continue;
            out.push(f + pick(['', "'", '2']));
            prev = last; last = f;
        }
        return out.join(' ');
    }

    /** Cancel and merge turns of one face that come together ("R R'" → "", "R R" → "R2"). */
    function simplify(alg) {
        const out = [];
        Core.parse(alg).forEach(([f, q]) => {
            const top = out[out.length - 1];
            if (top && top[0] === f) {
                const nq = ((top[1] + q) % 4 + 4) % 4;
                if (nq === 0) out.pop(); else top[1] = nq === 3 ? -1 : nq;
            } else out.push([f, q === 3 ? -1 : q]);
        });
        return out.map(([f, q]) => f + (q === -1 ? "'" : q === 2 ? '2' : '')).join(' ');
    }

    // ---- drawing ---------------------------------------------------------------
    const HEX = { W: '#ffffff', Y: '#ffd500', G: '#00a651', B: '#1f5fd6', R: '#d62a2a', O: '#ff7a00', X: '#3a4440', K: '#1a1f1d' };
    const cellsvg = (x, y, w, h, c, extra) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${HEX[c] || HEX.X}"${extra || ''}/>`;

    /** The cube unfolded: U on top, L F R B across, D below. */
    function netSvg(fc, label) {
        const s = 11, g = 1, face = 3 * s + 2 * g + 4;
        const pos = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
        let out = '';
        Object.keys(pos).forEach(f => {
            const [fx, fy] = pos[f];
            fc[f].forEach((c, i) => { out += cellsvg(fx * face + (i % 3) * (s + g), fy * face + Math.floor(i / 3) * (s + g), s, s, c); });
        });
        return `<svg class="tr-svg tr-net" viewBox="0 0 ${4 * face} ${3 * face}" role="img" aria-label="${esc(label || '')}">${out}</svg>`;
    }

    /** Three faces in 3D (U, F, R), isometric. `mask` greys stickers out: (face, i) → bool. */
    function isoSvg(fc, label, mask) {
        const S = 20, cx = 75, cy = 70;
        const cos = Math.cos(Math.PI / 6), sin = 0.5;
        // Unit vectors on screen for +x (right), +z (front), -y (down).
        const vx = [S * cos, S * sin], vz = [-S * cos, S * sin], vy = [0, -S];
        const P = (x, y, z) => [cx + x * vx[0] + z * vz[0] + y * vy[0], cy + x * vx[1] + z * vz[1] + y * vy[1]];
        const poly = (pts, c) => `<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="${HEX[c] || HEX.X}" stroke="${HEX.K}" stroke-width="1.6" stroke-linejoin="round"/>`;
        let out = '';
        const col = (f, i) => (mask && mask(f, i) ? 'X' : fc[f][i]);
        // U: rows from back to front (z -1.5..1.5), cols left to right.
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            const x0 = c - 1.5, z0 = r - 1.5;
            out += poly([P(x0, 1.5, z0), P(x0 + 1, 1.5, z0), P(x0 + 1, 1.5, z0 + 1), P(x0, 1.5, z0 + 1)], col('U', r * 3 + c));
        }
        // F: z = 1.5, rows top→bottom, cols x left→right.
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            const x0 = c - 1.5, y0 = 1.5 - r;
            out += poly([P(x0, y0, 1.5), P(x0 + 1, y0, 1.5), P(x0 + 1, y0 - 1, 1.5), P(x0, y0 - 1, 1.5)], col('F', r * 3 + c));
        }
        // R: x = 1.5, cols z from front (1.5) to back.
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            const z0 = 1.5 - c, y0 = 1.5 - r;
            out += poly([P(1.5, y0, z0), P(1.5, y0, z0 - 1), P(1.5, y0 - 1, z0 - 1), P(1.5, y0 - 1, z0)], col('R', r * 3 + c));
        }
        return `<svg class="tr-svg tr-iso" viewBox="0 0 150 150" role="img" aria-label="${esc(label || '')}">${out}</svg>`;
    }

    /** The last layer from above, sides folded out ({ top[9], sides {F,R,B,L}[3] } as zb-core gives it). */
    function llSvg(ll, label, mask) {
        const col = (c, part, i) => (mask && mask(part, i) ? 'X' : c);
        const cell = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${HEX[c] || HEX.X}"/>`;
        let out = '';
        ll.top.forEach((c, i) => { out += cell(12 + (i % 3) * 29, 12 + Math.floor(i / 3) * 29, 28, 28, col(c, 'top', i)); });
        for (let i = 0; i < 3; i++) {
            out += cell(12 + i * 29, 101, 28, 7, col(ll.sides.F[i], 'side', i));
            out += cell(101, 12 + (2 - i) * 29, 7, 28, col(ll.sides.R[i], 'side', i));
            out += cell(12 + (2 - i) * 29, 2, 28, 7, col(ll.sides.B[i], 'side', i));
            out += cell(2, 12 + i * 29, 7, 28, col(ll.sides.L[i], 'side', i));
        }
        return `<svg class="tr-svg tr-ll" viewBox="0 0 110 110" role="img" aria-label="${esc(label || '')}">${out}</svg>`;
    }

    // ---- timer ----------------------------------------------------------------
    /**
     * A Space / tap timer. opts: { el (shows the time), onStart, onStop(ms),
     * canStart() }. Space or a tap on `pad` starts it; any key or tap stops it.
     * Returns { running(), start(), end(), stop(), destroy() }.
     */
    function timer(opts) {
        let start = 0, raf = 0, on = false;
        const show = ms => { if (opts.el) opts.el.textContent = fmt(ms); };
        function begin() {
            if (opts.canStart && !opts.canStart()) return;
            on = true; start = performance.now();
            if (opts.onStart) opts.onStart();
            const tick = () => { if (!on) return; show(performance.now() - start); raf = requestAnimationFrame(tick); };
            raf = requestAnimationFrame(tick);
        }
        function end() {
            if (!on) return;
            on = false; cancelAnimationFrame(raf);
            const ms = performance.now() - start;
            show(ms);
            if (opts.onStop) opts.onStop(ms);
        }
        function key(e) {
            if (!opts.active || !opts.active()) return;
            if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (on) { e.preventDefault(); end(); return; }
            if (e.key === ' ' && !e.repeat) { e.preventDefault(); begin(); }
        }
        function tap(e) { e.preventDefault(); if (on) end(); else begin(); }
        document.addEventListener('keydown', key);
        if (opts.pad) opts.pad.addEventListener('click', tap);
        return {
            running: () => on,
            // a smart cube starts and stops it on its own
            start: begin, end,
            stop: () => { on = false; cancelAnimationFrame(raf); },
            destroy: () => { on = false; cancelAnimationFrame(raf); document.removeEventListener('keydown', key); if (opts.pad) opts.pad.removeEventListener('click', tap); },
        };
    }

    // ---- storage ----------------------------------------------------------------
    const PREFIX = 'cubinghq_tr_';
    function load(id, fallback) {
        try { const v = JSON.parse(localStorage.getItem(PREFIX + id) || 'null'); return v === null ? fallback : v; } catch (e) { return fallback; }
    }
    function save(id, value) { try { localStorage.setItem(PREFIX + id, JSON.stringify(value)); } catch (e) { /* full or private */ } }

    /** Is this element on screen in the Trainers page (so keys are for it)? */
    function visible(el) {
        if (!el || !el.isConnected) return false;
        const view = document.getElementById('trainers-view');
        return !view || view.classList.contains('active');
    }

    // ---- registry ---------------------------------------------------------------------
    const trainers = [];
    function register(def) { trainers.push(def); }

    const api = {
        text, t, lang, esc, mean, best, aoN, bestAoN, sd, fmt, summary, statsHtml, seed, pick, shuffle,
        clone, wcaSolved, scrambled, faces, FACE_READ, randomMoves, simplify, netSvg, isoSvg, llSvg, HEX,
        timer, load, save, register, trainers, visible, Core, _dict: DICT,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.TR = api;
    if (typeof document !== 'undefined') {
        document.addEventListener('app-language-changed', fetchTexts);
        fetchTexts();
    }
})(typeof window !== 'undefined' ? window : globalThis);
