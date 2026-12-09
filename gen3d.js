/* ============================================================
   CubingHQ — Gerar 3D: the page (#gen3d)
   ------------------------------------------------------------
   A real solve made into a vertical video in the style of the record
   clips cubers share: a 3D cube does the moves of the reconstruction
   at their times, with the scramble, inspection, the clock, the
   original footage beside the moves, and the result.

   The solve, on a 3x3, a 4x4 or a Pyraminx, comes from a reconstruction
   (typed, pasted, read from an alg.cubing.net / Twizzle link) or from a
   solve on the virtual cube.
   Its timing can be made exact against the original video: mark where
   the clock starts and stops, then tap along at the start of each step
   (or each move) while it plays, slowed down.

   gen3d-core.js plans the video, gen3d-render.js draws a frame; this
   file holds the form, the preview (any instant, drawn on demand) and
   the export: the same frames drawn in real time on a canvas recorded
   by MediaRecorder. The original video is opened from the device with
   an object URL and never leaves it.
   ============================================================ */
(function () {
    'use strict';

    const Core = window.Gen3DCore;
    const R = window.Gen3DRender;
    const Puzzles = window.Gen3DPuzzles;
    if (!Core || !R || !Puzzles) return;

    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    const KEY = 'cubinghq_gen3d_v1';
    const POSTER = 0.95;   // s: the preview first shows the intro once its title is in
    const TEXT_FIELDS = ['headline', 'result', 'name', 'puzzle', 'comp', 'date', 'detail', 'scrambleNote', 'credit'];
    const OVERLAY = {
        scramble: 'g3d.ov.scramble', inspect: 'g3d.ov.inspect', realTime: 'g3d.ov.realTime', replay: 'g3d.ov.replay',
        slowMo: 'g3d.ov.slowMo', slowMoSerif: 'g3d.ov.slowMoSerif', reconstruction: 'g3d.ov.reconstruction',
    };

    function defaults() {
        return {
            event: '333',
            scramble: Core.DEMO.scramble, solution: Core.DEMO.solution, time: Core.DEMO.time, timeAuto: false,
            headline: 'Demo', result: '', name: 'CubingHQ', puzzle: '', comp: 'cubinghq.online', date: '', detail: '',
            scrambleNote: '', credit: '',
            look: 'mono', replay: 'auto', size: '720', brand: true, footage: true,
        };
    }

    const st = {
        built: false,
        form: defaults(),
        marks: { start: null, end: null, unit: 'steps', times: [], file: null },
        plan: null,
        t: 0,
        playing: false,
        raf: 0,
        last: 0,
        videoUrl: null,
        videoName: '',
        footageReady: false,
        parked: null,
        tap: { on: false, list: [], speed: 0.5 },
        rec: null,
        resultUrl: null,
        rebuildTimer: 0,
        saveTimer: 0,
    };
    let canvas, src, footage;

    // ---- saved state -----------------------------------------------
    function load() {
        try {
            const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
            if (!raw || raw.v !== 1) return;
            if (raw.form && typeof raw.form === 'object') {
                const d = defaults();
                Object.keys(d).forEach(k => { if (typeof raw.form[k] === typeof d[k]) d[k] = raw.form[k]; });
                d.event = Puzzles.get(d.event).id;
                st.form = d;
            }
            const m = raw.marks;
            if (m && typeof m === 'object') {
                st.marks = {
                    start: typeof m.start === 'number' ? m.start : null,
                    end: typeof m.end === 'number' ? m.end : null,
                    unit: m.unit === 'moves' ? 'moves' : 'steps',
                    times: Array.isArray(m.times) ? m.times.filter(x => typeof x === 'number' && x >= 0).slice(0, 1000) : [],
                    file: m.file && typeof m.file.name === 'string' ? { name: m.file.name, size: Number(m.file.size) || 0 } : null,
                };
            }
        } catch (e) { /* nothing saved, or private mode */ }
    }
    function save() {
        clearTimeout(st.saveTimer);
        st.saveTimer = setTimeout(() => {
            try { localStorage.setItem(KEY, JSON.stringify({ v: 1, form: st.form, marks: st.marks })); } catch (e) { /* full, or private mode */ }
        }, 300);
    }

    // ---- the plan ----------------------------------------------------
    function rebuild() {
        clearTimeout(st.rebuildTimer);
        const f = st.form;
        const marks = st.marks.times.length ? { unit: st.marks.unit, times: st.marks.times } : null;
        st.plan = Core.build({ puzzle: f.event, scramble: f.scramble, solution: f.solution, time: f.time, marks, replay: f.replay });
        st.t = Math.min(st.t, Math.max(0, (st.plan.duration || 0) - 0.01));
        renderCheck();
        renderMode();
        renderMarks();
        renderTap();
        renderExport();
        renderClock();
        draw();
    }
    function soon() {
        note('');
        clearTimeout(st.rebuildTimer);
        st.rebuildTimer = setTimeout(rebuild, 220);
        save();
    }

    function shownResult() {
        const f = st.form;
        if (f.result.trim()) return f.result.trim();
        const typed = Core.parseTime(f.time);
        if (typed) return String(f.time).trim().replace(',', '.');
        return st.plan && st.plan.ok ? Core.formatClock(st.plan.T, 2) : '';
    }
    function renderOpts() {
        const f = st.form;
        const strings = {};
        Object.keys(OVERLAY).forEach(k => { strings[k] = T(OVERLAY[k], R.DEFAULT_STRINGS[k]); });
        const text = {};
        TEXT_FIELDS.forEach(k => { text[k] = String(f[k] || '').trim(); });
        text.result = shownResult();
        const useFootage = f.footage && st.footageReady && st.marks.start !== null;
        // An empty title is the puzzle's own name (the renderer's default).
        return { look: f.look, brand: f.brand, puzzle: f.event, text, strings, footage: useFootage ? footage : null };
    }

    function draw() {
        if (!canvas) return;
        R.draw(canvas, st.plan, st.t, renderOpts());
    }

    // ---- the original video beside the moves --------------------------
    /** Keep the footage at the instant the frame shows (it plays only during the solve). */
    function syncFootage(t, playing, plan) {
        const p = plan || st.plan;
        if (!footage || !st.footageReady || st.marks.start === null || !p || !p.ok || !st.form.footage) return;
        const f = Core.frame(p, t);
        const target = Math.max(0, Math.min(footage.duration || 1e9, st.marks.start + (t - p.solveStart)));
        if (f.phase === 'solve' || f.phase === 'hold') {
            st.parked = null;
            if (playing) {
                if (footage.paused) { footage.currentTime = target; footage.play().catch(() => {}); }
                else if (Math.abs(footage.currentTime - target) > 0.3) footage.currentTime = target;
            } else {
                if (!footage.paused) footage.pause();
                if (Math.abs(footage.currentTime - target) > 0.04) footage.currentTime = target;
            }
            return;
        }
        if (!footage.paused) footage.pause();
        // Ready on the solve's first frame.
        if (t < p.solveStart && st.parked !== st.marks.start) { st.parked = st.marks.start; footage.currentTime = st.marks.start; }
    }

    // ---- preview -----------------------------------------------------
    function play() {
        const p = st.plan;
        if (!p || !p.ok || st.rec) return;
        if (st.t >= p.duration - 0.05) st.t = 0;
        st.playing = true;
        st.last = performance.now();
        renderPlay();
        const step = now => {
            if (!st.playing) return;
            const pl = st.plan;
            if (!pl || !pl.ok) { pause(); return; }
            st.t += Math.max(0, now - st.last) / 1000;
            st.last = now;
            if (st.t >= pl.duration) { st.t = pl.duration; pause(); }
            syncFootage(st.t, st.playing);
            draw();
            renderClock();
            if (st.playing) st.raf = requestAnimationFrame(step);
        };
        st.raf = requestAnimationFrame(step);
    }
    function pause() {
        st.playing = false;
        cancelAnimationFrame(st.raf);
        if (footage && !footage.paused) footage.pause();
        renderPlay();
    }
    function seek(t) {
        const p = st.plan;
        if (!p || !p.ok) return;
        st.t = Math.max(0, Math.min(p.duration, t));
        if (st.playing) st.last = performance.now();
        syncFootage(st.t, st.playing);
        draw();
        renderClock();
    }
    const mmss = s => { const v = Math.max(0, Math.floor(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
    function renderClock() {
        const p = st.plan;
        const d = p && p.ok ? p.duration : 0;
        $('g3d-clock').textContent = `${mmss(st.t)} / ${mmss(d)}`;
        const seekEl = $('g3d-seek');
        seekEl.value = d ? Math.round(st.t / d * 1000) : 0;
        seekEl.disabled = !d;
    }
    function renderPlay() {
        const b = $('g3d-play');
        b.textContent = st.playing ? T('g3d.pause', 'Pause') : T('g3d.play', 'Play');
        b.setAttribute('aria-pressed', st.playing ? 'true' : 'false');
        b.disabled = !(st.plan && st.plan.ok) || !!st.rec;
    }

    // ---- what the form says --------------------------------------------
    function errText(e) {
        if (e.code === 'badMove') {
            const where = e.where === 'scramble' ? T('g3d.err.whereScramble', 'scramble') : fill(T('g3d.err.whereLine', 'reconstruction, line {line}'), { line: e.line });
            return fill(T('g3d.err.badMove', 'Not a {puzzle} move: “{token}” ({where})'), { token: e.token, where, puzzle: e.puzzle || '3x3' });
        }
        if (e.code === 'tooLong') return fill(T('g3d.err.tooLong', 'Too many moves (at most {n}).'), { n: Core.MAX_TOTAL });
        return T(`g3d.err.${e.code}`, e.code);
    }
    function renderCheck() {
        const el = $('g3d-check');
        const p = st.plan;
        if (!p) { el.textContent = ''; return; }
        if (!p.ok) {
            el.className = 'g3d-check is-bad';
            el.innerHTML = p.errors.slice(0, 4).map(e => `<span>${esc(errText(e))}</span>`).join('');
            return;
        }
        if (!p.solves) {
            el.className = 'g3d-check is-bad';
            el.innerHTML = `<span>${esc(T('g3d.check.notSolved', 'The reconstruction does not solve the scramble: check both.'))}</span>`;
            return;
        }
        el.className = 'g3d-check is-ok';
        el.innerHTML = `<span>✓ ${esc(fill(T('g3d.check.ok', 'Solves the scramble · {moves} moves · {steps} steps · {tps} TPS'), { moves: p.counts.turns, steps: p.counts.steps, tps: p.tps.toFixed(2) }))}</span>`
            + (p.autoLabels ? `<span class="g3d-sub">${esc(T('g3d.check.auto', 'Steps found from the cube itself (CFOP).'))}</span>` : '');
    }
    function renderMode() {
        const p = st.plan;
        const el = $('g3d-mode');
        if (!p || !p.ok) { el.textContent = ''; return; }
        el.textContent = p.estimated ? T('g3d.mode.noTime', '') : T(`g3d.mode.${p.mode}`, '');
    }
    function renderExport() {
        const p = st.plan;
        const b = $('g3d-export');
        b.disabled = !(p && p.ok && p.solves) || !!st.rec;
        renderPlay();
    }
    function note(text) {
        $('g3d-note').textContent = text || '';
    }

    // ---- the puzzle -----------------------------------------------------
    /**
     * Another puzzle. The example of the one before (or nothing) gives way
     * to the new one's example; a solve of one's own stays, to be checked
     * against the new puzzle's notation. A title that was only the old
     * puzzle's name follows the new one.
     */
    function setEvent(id, keepSolve) {
        const next = Puzzles.get(id).id;
        const f = st.form;
        const prev = f.event;
        if (next === prev) return;
        if (!f.puzzle.trim() || f.puzzle.trim() === Puzzles.get(prev).label) f.puzzle = '';
        const demo = Core.DEMOS[prev] || {};
        const replaceable = (f.scramble === demo.scramble && f.solution === demo.solution) || (!f.scramble.trim() && !f.solution.trim());
        f.event = next;
        if (!keepSolve && replaceable) { setSolve(Core.DEMOS[next]); return; }
        fillInputs();
        save();
        rebuild();
    }
    function renderEvent() {
        const id = st.form.event;
        document.querySelectorAll('#gen3d-view [data-g3d-puzzle]').forEach(b => b.setAttribute('aria-pressed', b.dataset.g3dPuzzle === id ? 'true' : 'false'));
        $('g3d-notation').textContent = T(`g3d.notation.${id}`, '');
        const title = document.querySelector('#gen3d-view [data-field="puzzle"]');
        if (title) title.placeholder = Puzzles.get(id).label;
    }

    // ---- sources -------------------------------------------------------
    function setSolve(s) {
        pause();
        note('');
        st.form.scramble = s.scramble || '';
        st.form.solution = s.solution || '';
        if (s.time !== undefined) { st.form.time = s.time || ''; st.form.timeAuto = false; }
        // Taps belong to the solve they were made for.
        st.marks.times = [];
        st.t = POSTER;
        fillInputs();
        save();
        rebuild();
    }
    function readLink() {
        const raw = $('g3d-link').value.trim();
        const help = $('g3d-link-help');
        help.classList.remove('is-ok', 'is-bad');
        if (!raw) { help.textContent = T('g3d.linkHelp', ''); return; }
        let s = null;
        const vs = /#vsolve\/([A-Za-z0-9_-]{8,})/.exec(raw);
        if (vs && window.VCubeAnalysis) {
            const d = window.VCubeAnalysis.decode(vs[1]);
            if (d) s = Core.fromLog(d.scramble, d.log, d.totalMs);
        }
        if (!s) s = Core.fromLink(raw);
        if (!s || (!s.scramble && !s.solution)) {
            help.textContent = T('g3d.linkBad', 'No scramble or reconstruction found in this link.');
            help.classList.add('is-bad');
            return;
        }
        // A #vsolve/ link is a 3x3 solve; other links say which puzzle (a 3x3 if they do not).
        setEvent(s.puzzle || '333', true);
        if (s.scramble !== st.form.scramble || s.solution !== st.form.solution || (s.time !== undefined && (s.time || '') !== st.form.time)) setSolve(s);
        help.textContent = T('g3d.linkOk', 'Read from the link.');
        help.classList.add('is-ok');
    }
    function fromVcube() {
        const last = window.VCubeReplay && window.VCubeReplay.last ? window.VCubeReplay.last() : null;
        const s = last ? Core.fromLog(last.scramble, last.log, last.totalMs) : null;
        if (!s) { note(T('g3d.fromVcubeNone', 'Solve the virtual cube in free play first.')); return; }
        note('');
        setEvent('333', true);
        setSolve(s);
    }

    // ---- the original video: marks and taps ------------------------------
    function loadVideo(file) {
        if (!file) return;
        stopTap();
        if (st.videoUrl) URL.revokeObjectURL(st.videoUrl);
        st.videoUrl = URL.createObjectURL(file);
        st.footageReady = false;
        st.parked = null;
        src.src = st.videoUrl;
        footage.src = st.videoUrl;
        st.videoName = file.name;
        const sig = { name: file.name, size: file.size };
        const same = st.marks.file && st.marks.file.name === sig.name && st.marks.file.size === sig.size;
        if (!same) st.marks = { start: null, end: null, unit: st.marks.unit, times: [], file: sig };
        $('g3d-video-box').hidden = false;
        renderFile();
        save();
        rebuild();
    }
    /** The chosen file; after a reload, the one the marks were made on (it must be chosen again). */
    function renderFile() {
        const el = $('g3d-file-name');
        if (st.videoUrl) el.textContent = st.videoName || '';
        else if (st.marks.file && st.marks.file.name) el.textContent = fill(T('g3d.reopen', '{name}: choose it again to use it here'), { name: st.marks.file.name });
        else el.textContent = T('g3d.noVideo', 'No video chosen');
    }
    const secs = v => (v === null ? '—' : `${v.toFixed(2)} s`);
    function renderMarks() {
        const el = $('g3d-marks-text');
        if (!el) return;
        const m = st.marks;
        el.textContent = m.start === null ? T('g3d.marksNone', '')
            : fill(T('g3d.marks', 'Start {start} · Stop {end} · {time} s'), { start: secs(m.start), end: secs(m.end), time: m.end !== null ? (m.end - m.start).toFixed(2) : '—' });
    }
    function markStart() {
        const t = Math.round(src.currentTime * 1000) / 1000;
        if (st.marks.start !== t) st.marks.times = [];   // taps count from the start
        st.marks.start = t;
        if (st.marks.end !== null && st.marks.end <= t) st.marks.end = null;
        st.parked = null;
        autoTime();
        save();
        rebuild();
    }
    function markEnd() {
        const t = Math.round(src.currentTime * 1000) / 1000;
        if (st.marks.start === null || t <= st.marks.start) { note(T('g3d.tapNeedStart', 'Mark where the clock starts first.')); return; }
        st.marks.end = t;
        note('');
        autoTime();
        save();
        rebuild();
    }
    /** The time measured on the video, unless one was typed. */
    function autoTime() {
        const m = st.marks;
        if (m.start === null || m.end === null) return;
        if (st.form.time.trim() && !st.form.timeAuto) return;
        st.form.time = (m.end - m.start).toFixed(2);
        st.form.timeAuto = true;
        $('g3d-time').value = st.form.time;
    }

    function tapTotal() {
        const p = st.plan;
        if (!p || !p.ok) return 0;
        return st.marks.unit === 'moves' ? p.counts.solve : p.counts.steps;
    }
    function tapGo() {
        if (!st.videoUrl) return;
        if (st.marks.start === null) { note(T('g3d.tapNeedStart', 'Mark where the clock starts first.')); return; }
        if (!tapTotal()) return;
        pause();
        note('');
        st.tap.on = true;
        st.tap.list = [];
        src.pause();
        src.currentTime = st.marks.start;
        src.playbackRate = st.tap.speed;
        src.play().catch(() => {});
        renderTap();
        const b = $('g3d-tap-btn');
        if (b) b.focus({ preventScroll: true });
    }
    function tapNow() {
        if (!st.tap.on) return;
        const ms = Math.round((src.currentTime - st.marks.start) * 1000);
        if (ms < 0) return;
        st.tap.list.push(ms);
        if (st.tap.list.length >= tapTotal()) stopTap();
        else renderTap();
    }
    function tapUndo() {
        if (!st.tap.on || !st.tap.list.length) return;
        st.tap.list.pop();
        renderTap();
    }
    function stopTap() {
        if (!st.tap.on) return;
        st.tap.on = false;
        src.pause();
        src.playbackRate = 1;
        if (st.tap.list.length) {
            st.marks.times = st.tap.list.slice();
            save();
            rebuild();
        } else renderTap();
    }
    function renderTap() {
        const box = $('g3d-tapper');
        if (!box) return;
        const p = st.plan;
        const total = tapTotal();
        document.querySelectorAll('#g3d-tap [data-unit]').forEach(b => b.setAttribute('aria-pressed', b.dataset.unit === st.marks.unit ? 'true' : 'false'));
        document.querySelectorAll('#g3d-tap [data-speed]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.speed) === st.tap.speed ? 'true' : 'false'));
        $('g3d-tap-go').hidden = st.tap.on;
        $('g3d-tap-go').disabled = !total || st.marks.start === null;
        box.hidden = !st.tap.on;
        if (st.tap.on && p && p.ok) {
            const i = st.tap.list.length;
            let what = '';
            if (st.marks.unit === 'moves') what = p.moveTexts[i] || '';
            else {
                const s = p.steps[i];
                what = s ? `${s.label || fill(T('g3d.step', 'Step {n}'), { n: i + 1 })} — ${s.first}` : '';
            }
            $('g3d-tap-next').textContent = fill(T('g3d.tapNext', 'Next: {what} ({i}/{n})'), { what, i: Math.min(i + 1, total), n: total });
        }
        const status = $('g3d-tap-status');
        const n = st.marks.times.length;
        status.innerHTML = n && !st.tap.on
            ? `${esc(fill(T(`g3d.tapDone.${st.marks.unit}`, '{n} of {total} tapped.'), { n, total }))} <button type="button" class="g3d-link-btn" id="g3d-tap-clear">${esc(T('g3d.tapClear', 'Clear taps'))}</button>`
            : '';
    }

    // ---- export ---------------------------------------------------------
    /** The original video's own size, when it is upright 9:16 like the page (even, for H.264). */
    function sourceSize() {
        if (!st.videoUrl || !src || !src.videoWidth || !src.videoHeight) return null;
        const w = src.videoWidth, h = src.videoHeight;
        if (Math.abs(w / h - 9 / 16) > 0.01 || w < 320) return null;
        return { w: w - (w % 2), h: h - (h % 2) };
    }
    function renderSize() {
        const o = $('g3d-size-source');
        if (!o) return;
        const s = sourceSize();
        o.disabled = !s;
        o.textContent = s ? fill(T('g3d.size.source', 'Same as the original video ({w} × {h})'), s) : T('g3d.size.sourceNone', 'Same as the original video (an upright 9:16 one)');
    }
    function pickType() {
        if (typeof window.MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
        const list = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        for (const t of list) {
            try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) { /* next */ }
        }
        return '';
    }
    function exportVideo() {
        const p = st.plan;
        if (st.rec || !p || !p.ok || !p.solves) return;
        const type = pickType();
        if (type === null) { note(T('g3d.noRecorder', 'This browser cannot record video.')); return; }
        pause();
        stopTap();
        note('');
        const same = st.form.size === 'source' ? sourceSize() : null;
        const w = same ? same.w : st.form.size === '1080' ? 1080 : 720;
        // Recorded from a canvas that is not in the page: a canvas in it,
        // changing every frame, makes the browser composite the whole page
        // again each time, which on a weak device costs most of the frame.
        const out = document.createElement('canvas');
        out.width = w;
        out.height = same ? same.h : Math.round(w * 16 / 9);
        st.parked = null;
        syncFootage(0, false, p);
        // What was asked for when Generate was pressed, for the whole video.
        const look = renderOpts();
        R.draw(out, p, 0, look);
        let stream, rec;
        try {
            stream = out.captureStream(30);
            const opts = { videoBitsPerSecond: w >= 1080 ? 12000000 : 7000000 };
            if (type) opts.mimeType = type;
            rec = new MediaRecorder(stream, opts);
        } catch (e) {
            note(T('g3d.recordError', 'The video could not be recorded.'));
            return;
        }
        const r = { rec, out, stream, chunks: [], raf: 0, t0: 0, pct: -1, cancelled: false, reason: '', type: rec.mimeType || type || 'video/webm', duration: p.duration, plan: p };
        st.rec = r;
        busy(true);
        rec.ondataavailable = e => { if (e.data && e.data.size) r.chunks.push(e.data); };
        rec.onstop = () => finishRec(r);
        rec.onerror = () => { r.cancelled = true; r.reason = T('g3d.recordError', 'The video could not be recorded.'); };
        renderRec(0);
        renderExport();
        rec.start(1000);
        r.t0 = performance.now();
        const tick = now => {
            if (st.rec !== r) return;
            const t = Math.max(0, (now - r.t0) / 1000);
            const tt = Math.min(t, r.duration);
            syncFootage(tt, true, r.plan);
            R.draw(out, r.plan, tt, look);
            // The page itself changes only when the percentage does.
            const pct = Math.floor(tt / r.duration * 100);
            if (pct !== r.pct) { r.pct = pct; renderRec(tt / r.duration); }
            if (t >= r.duration + 0.25) { try { rec.stop(); } catch (e) { finishRec(r); } return; }
            r.raf = requestAnimationFrame(tick);
        };
        r.raf = requestAnimationFrame(tick);
    }
    function cancelRec(reason) {
        const r = st.rec;
        if (!r) return;
        r.cancelled = true;
        r.reason = reason || '';
        try { r.rec.stop(); } catch (e) { finishRec(r); }
    }
    function finishRec(r) {
        if (r.done) return;
        r.done = true;
        cancelAnimationFrame(r.raf);
        if (st.rec === r) st.rec = null;
        busy(false);
        if (!$('gen3d-view').classList.contains('active')) calm(false);
        try { r.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* stopped */ }
        if (footage && !footage.paused) footage.pause();
        st.parked = null;
        $('g3d-rec').hidden = true;
        renderExport();
        if (r.cancelled || !r.chunks.length) { note(r.reason); return; }
        const base = r.type.split(';')[0];
        showResult(new Blob(r.chunks, { type: base }), base);
    }
    /** While a video is recorded the form cannot change under it. */
    function busy(on) {
        const form = document.querySelector('.g3d-form');
        if (form) form.inert = on;
    }
    function renderRec(k) {
        $('g3d-rec').hidden = false;
        $('g3d-result').hidden = true;
        $('g3d-rec-bar').value = Math.max(0, Math.min(1, k));
        const secsLeft = st.rec ? Math.ceil(st.rec.duration) : 0;
        $('g3d-rec-text').textContent = `${fill(T('g3d.exporting', 'Recording the video… {pct}%'), { pct: Math.round(Math.max(0, Math.min(1, k)) * 100) })} ${fill(T('g3d.keepOpen', 'Keep this tab open and in view: the video is recorded in real time ({secs} s).'), { secs: secsLeft })}`;
    }
    function slug(s) {
        return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    }
    function showResult(blob, base) {
        if (st.resultUrl) URL.revokeObjectURL(st.resultUrl);
        st.resultUrl = URL.createObjectURL(blob);
        const ext = /mp4/.test(base) ? 'mp4' : 'webm';
        const name = ['cubinghq-3d', slug(st.form.name), slug(shownResult())].filter(Boolean).join('-') + '.' + ext;
        const v = $('g3d-out');
        v.src = st.resultUrl;
        const a = $('g3d-download');
        a.href = st.resultUrl;
        a.download = name;
        a.dataset.type = ext.toUpperCase();
        a.dataset.size = (blob.size / 1048576).toFixed(1);
        renderDownload();
        $('g3d-result').hidden = false;
    }
    function renderDownload() {
        const a = $('g3d-download');
        if (!a || !a.dataset.type) return;
        const size = (window.AppI18N && /^(pt|es)/.test(window.AppI18N.getLang())) ? a.dataset.size.replace('.', ',') : a.dataset.size;
        a.textContent = fill(T('g3d.download', 'Download ({type}, {size} MB)'), { type: a.dataset.type, size });
    }

    // ---- the form ---------------------------------------------------------
    function fillInputs() {
        const f = st.form;
        $('g3d-scramble').value = f.scramble;
        $('g3d-solution').value = f.solution;
        $('g3d-time').value = f.time;
        document.querySelectorAll('#gen3d-view [data-field]').forEach(el => {
            const k = el.dataset.field;
            if (el.type === 'checkbox') el.checked = !!f[k];
            else el.value = f[k] === undefined ? '' : f[k];
        });
        $('g3d-footage').checked = !!f.footage;
        document.querySelectorAll('#gen3d-view [data-look]').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === f.look ? 'true' : 'false'));
        renderEvent();
    }

    function build() {
        canvas = $('g3d-canvas');
        src = $('g3d-video');
        if (!canvas || !src) return false;
        // The footage drawn into the frames: a second player of the same file,
        // never in the page (so its frames cost no compositing), so marking
        // and tapping never fight with the preview.
        footage = document.createElement('video');
        footage.muted = true;
        footage.playsInline = true;
        footage.preload = 'auto';
        footage.addEventListener('loadeddata', () => { st.footageReady = true; st.parked = null; syncFootage(st.t, false); draw(); });
        footage.addEventListener('seeked', () => { if (!st.playing && !st.rec) draw(); });

        load();
        fillInputs();

        $('g3d-scramble').addEventListener('input', e => { st.form.scramble = e.target.value; soon(); });
        $('g3d-solution').addEventListener('input', e => { st.form.solution = e.target.value; soon(); });
        $('g3d-time').addEventListener('input', e => { st.form.time = e.target.value; st.form.timeAuto = false; soon(); });
        let linkTimer = 0;
        $('g3d-link').addEventListener('input', () => { clearTimeout(linkTimer); linkTimer = setTimeout(readLink, 250); });
        $('g3d-demo').addEventListener('click', () => { $('g3d-link').value = ''; readLink(); setSolve(Core.DEMOS[st.form.event] || Core.DEMO); });
        document.querySelectorAll('#gen3d-view [data-g3d-puzzle]').forEach(b => b.addEventListener('click', () => setEvent(b.dataset.g3dPuzzle)));
        $('g3d-vcube').addEventListener('click', fromVcube);
        $('g3d-clear').addEventListener('click', () => { $('g3d-link').value = ''; readLink(); setSolve({ scramble: '', solution: '', time: '' }); });

        document.querySelectorAll('#gen3d-view [data-field]').forEach(el => {
            el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
                const k = el.dataset.field;
                st.form[k] = el.type === 'checkbox' ? el.checked : el.value;
                save();
                if (k === 'replay') rebuild(); else draw();
            });
        });
        document.querySelectorAll('#gen3d-view [data-look]').forEach(b => b.addEventListener('click', () => {
            st.form.look = b.dataset.look;
            fillInputs();
            save();
            draw();
        }));
        $('g3d-footage').addEventListener('change', e => { st.form.footage = e.target.checked; save(); draw(); });

        $('g3d-file').addEventListener('change', e => loadVideo(e.target.files && e.target.files[0]));
        $('g3d-mark-start').addEventListener('click', markStart);
        $('g3d-mark-end').addEventListener('click', markEnd);
        document.querySelectorAll('#g3d-tap [data-unit]').forEach(b => b.addEventListener('click', () => {
            if (st.tap.on || st.marks.unit === b.dataset.unit) return;
            st.marks.unit = b.dataset.unit;
            st.marks.times = [];
            save();
            rebuild();
        }));
        document.querySelectorAll('#g3d-tap [data-speed]').forEach(b => b.addEventListener('click', () => {
            st.tap.speed = Number(b.dataset.speed);
            if (st.tap.on) src.playbackRate = st.tap.speed;
            renderTap();
        }));
        $('g3d-tap-go').addEventListener('click', tapGo);
        // A tap counts when the finger or button goes down: that is the instant.
        $('g3d-tap-btn').addEventListener('pointerdown', e => { e.preventDefault(); tapNow(); });
        $('g3d-tap-undo').addEventListener('click', tapUndo);
        $('g3d-tap-stop').addEventListener('click', stopTap);
        $('g3d-tap-status').addEventListener('click', e => {
            if (!e.target.closest('#g3d-tap-clear')) return;
            st.marks.times = [];
            save();
            rebuild();
        });
        src.addEventListener('timeupdate', () => {
            if (st.tap.on && st.marks.end !== null && src.currentTime >= st.marks.end + 0.4) stopTap();
        });
        src.addEventListener('ended', stopTap);
        src.addEventListener('loadedmetadata', renderSize);
        document.addEventListener('keydown', e => {
            if (!st.tap.on) return;
            if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) tapNow(); }
            else if (e.key === 'Backspace') { e.preventDefault(); tapUndo(); }
            else if (e.key === 'Escape') stopTap();
        });

        $('g3d-play').addEventListener('click', () => (st.playing ? pause() : play()));
        $('g3d-seek').addEventListener('input', e => {
            const p = st.plan;
            if (p && p.ok) seek(Number(e.target.value) / 1000 * p.duration);
        });
        $('g3d-export').addEventListener('click', exportVideo);
        $('g3d-cancel').addEventListener('click', () => cancelRec(''));
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && st.rec) cancelRec(T('g3d.hiddenStop', 'Recording stopped: the tab was hidden.'));
        });
        document.addEventListener('app-language-changed', () => {
            if (!st.built) return;
            renderFile();
            renderSize();
            renderEvent();
            renderCheck();
            renderMode();
            renderMarks();
            renderTap();
            renderPlay();
            renderDownload();
            readLinkHelpOnly();
            draw();
        });

        window.addEventListener('scroll', queueStick, { passive: true });
        window.addEventListener('resize', queueStick);
        if (window.ResizeObserver) new ResizeObserver(queueStick).observe(document.querySelector('.g3d-form'));

        st.built = true;
        st.t = POSTER;
        renderFile();
        renderSize();
        rebuild();
        // Draw again once the fonts the frames use are in.
        if (document.fonts && document.fonts.load) {
            Promise.all(['900 40px Inter', '800 40px Inter', '600 20px Inter', '700 20px "JetBrains Mono"', '600 20px "JetBrains Mono"', '500 20px "JetBrains Mono"', 'italic 40px "Instrument Serif"']
                .map(f => document.fonts.load(f).catch(() => null))).then(draw);
        }
        return true;
    }
    function readLinkHelpOnly() {
        const help = $('g3d-link-help');
        if (help.classList.contains('is-ok')) help.textContent = T('g3d.linkOk', '');
        else if (help.classList.contains('is-bad')) help.textContent = T('g3d.linkBad', '');
        else help.textContent = T('g3d.linkHelp', '');
    }

    // ---- the preview stays in view while the form scrolls (wide screens) --
    // Not CSS sticky: the body clips overflow-x, which makes it the scroll
    // container a sticky element follows, and the body itself never scrolls.
    const wide = window.matchMedia ? window.matchMedia('(min-width: 960px)') : { matches: false };
    let stickRaf = 0;
    function stick() {
        stickRaf = 0;
        const pv = document.querySelector('.g3d-preview');
        const head = document.querySelector('.g3d-head');
        const form = document.querySelector('.g3d-form');
        if (!pv || !head || !form) return;
        const view = $('gen3d-view');
        if (!wide.matches || !view || !view.classList.contains('active')) { pv.style.transform = ''; return; }
        // Its own place: beside the title, down to the end of the form.
        const top = 80;
        const from = head.getBoundingClientRect().top;
        const room = form.getBoundingClientRect().bottom - from;
        const h = pv.offsetHeight;
        // Taller than the screen (a finished video below it): its bottom stays in view instead.
        const want = h <= innerHeight - top - 12 ? top - from : innerHeight - 12 - h - from;
        const y = Math.max(0, Math.min(want, room - h));
        pv.style.transform = y ? `translateY(${Math.round(y)}px)` : '';
    }
    const queueStick = () => { if (!stickRaf) stickRaf = requestAnimationFrame(stick); };

    // The page's backdrop stands still while this view is open, as on the
    // timer page: frames are drawn in real time, and its moving light and
    // particles take most of a weak device's time for each frame.
    let calmed = false;
    function calm(on) {
        const bg = document.querySelector('.vg-bg');
        if (!bg) return;
        if (on && !bg.classList.contains('vg-calm')) { bg.classList.add('vg-calm'); calmed = true; }
        else if (!on && calmed) { bg.classList.remove('vg-calm'); calmed = false; }
    }

    function open() {
        if (!st.built && !build()) return;
        calm(true);
        draw();
        queueStick();
    }
    function leave() {
        if (!st.rec) calm(false);
        const pv = document.querySelector('.g3d-preview');
        if (pv) pv.style.transform = '';
        pause();
        stopTap();
        if (src && !src.paused) src.pause();
    }

    window.Gen3D = {
        open, leave,
        state: () => st,
        plan: () => st.plan,
        footage: () => footage,
        seek, play, pause,
    };
})();
