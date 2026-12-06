/* ============================================================
   CubingHQ — Gerar 3D: a solve as a video timeline
   ------------------------------------------------------------
   Pure logic, no DOM: gen3d.js shows it (drawn by gen3d-render.js)
   and scripts/test_gen3d.js checks it.

   In: a scramble and a reconstruction, written the way cubesolv.es
   and reco.nz write them (one step a line, its name after //), the
   time on the clock, and how the moves are timed:
     exact  every move has its time: "R@0 U'@412" (a solve on the
            virtual cube), or one tap a move along the original video;
     steps  each step's start tapped along the original video, its
            moves spread over it;
     even   only the result: the moves spread over it, with a pause
            where each step starts.
   Out: the video's phases — the title, the scramble, inspection, the
   solve in real time, a slow replay for short solves, the result —
   and, for any instant, everything one frame shows: the cube (a state
   and the turn under way), the clock, the move to highlight.

   Nothing about the puzzle is guessed: every state is its model's
   (gen3d-puzzles.js: the 3x3, the 4x4, the Pyraminx) after the
   scramble and the moves so far, and the plan says whether the
   reconstruction really solves the scramble.
   ============================================================ */
(function (root) {
    'use strict';

    const isNode = typeof module !== 'undefined' && module.exports;
    const Model = isNode ? require('./vcube-model.js') : root.VCubeModel;
    const Analysis = isNode ? require('./vcube-analysis.js') : root.VCubeAnalysis;
    const Puzzles = isNode ? require('./gen3d-puzzles.js') : root.Gen3DPuzzles;
    const P333 = Puzzles['333'];

    const MAX_TOTAL = 800;          // moves, scramble and solution together
    const MAX_REPEAT = 9;           // (R U R' U')9 at most
    const MAX_SOLVE_MS = 10 * 60 * 1000;

    // The video's pace, in seconds.
    const PACE = {
        intro: 1.8,
        scrambleLead: 0.45, scrambleTail: 0.55, scrambleMove: 0.2, scrambleMin: 2.4, scrambleMax: 5.5,
        inspect: 1.4, inspectRot: 0.5,
        hold: 1.2,
        replayLead: 0.8, replayTail: 0.6,
        final: 4.2,
    };
    // In move weights: before the first move, before each later step, after the last.
    const FIRST_LEAD = 0.8, STEP_PAUSE = 1.6, TAIL = 0.5;

    const isRotation = m => !!m.mv.rot;

    // ---- notation ---------------------------------------------------
    // Typographic apostrophes and backticks are primes too.
    const QUOTES = /[‘’ʼ′`´]/g;
    const SKIP = /^[.|/–—-]+$/;          // pause marks and separators

    /** One line of moves → { moves: [{ text, name, mv, ms }], bad: [token] }. */
    function tokenize(line, puzzle) {
        const P = puzzle || P333;
        let s = String(line || '').replace(QUOTES, "'");
        // (A B)2 → A B A B, innermost first.
        for (let guard = 0; guard < 50 && /\(([^()]*)\)/.test(s); guard++) {
            s = s.replace(/\(([^()]*)\)\s*(\d*)/, (all, inner, n) => {
                const k = Math.min(MAX_REPEAT, Math.max(1, parseInt(n || '1', 10) || 1));
                return ` ${Array(k).fill(inner).join(' ')} `;
            });
        }
        const moves = [], bad = [];
        for (const tok of s.split(/[\s,;]+/).filter(Boolean)) {
            if (SKIP.test(tok)) continue;
            const at = /^(.*?)@(\d+(?:\.\d+)?)$/.exec(tok);
            const text = at ? at[1] : tok;
            const mv = P.parseMove(text);
            if (!mv) { bad.push(tok); continue; }
            moves.push({ text, name: mv.name, mv, ms: at ? Math.round(Number(at[2])) : null });
        }
        return { moves, bad };
    }

    function stripBlockComments(text) {
        return String(text || '').replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, ' ');
    }

    /** A scramble: moves only, comments dropped. */
    function parseScramble(text, puzzle) {
        const out = { moves: [], bad: [] };
        stripBlockComments(text).split('\n').forEach(line => {
            const c = line.indexOf('//');
            const r = tokenize(c === -1 ? line : line.slice(0, c), puzzle);
            out.moves.push(...r.moves);
            out.bad.push(...r.bad);
        });
        return out;
    }

    /**
     * A reconstruction: its steps, one a line, each named by the comment
     * after its moves ("U R U' R' // pair 1"). A line holding only a
     * comment names the moves on the next line.
     */
    function parseSolution(text, puzzle) {
        const steps = [], bad = [];
        let pending = '';
        stripBlockComments(text).split('\n').forEach((raw, i) => {
            const c = raw.indexOf('//');
            const label = c === -1 ? '' : raw.slice(c + 2).replace(/^\/+/, '').trim();
            const r = tokenize(c === -1 ? raw : raw.slice(0, c), puzzle);
            r.bad.forEach(token => bad.push({ token, line: i + 1 }));
            if (!r.moves.length) { if (label) pending = label; return; }
            steps.push({ label: label || pending, line: i + 1, moves: r.moves });
            pending = '';
        });
        return { steps, bad };
    }

    /** "6.92", "6,92", "1:02.34" → ms, or null. */
    function parseTime(text) {
        const m = /^\s*(?:(\d{1,2}):)?(\d{1,3}(?:[.,]\d{1,3})?)\s*s?\s*$/.exec(String(text == null ? '' : text));
        if (!m) return null;
        const ms = Math.round(((m[1] ? Number(m[1]) * 60 : 0) + Number(m[2].replace(',', '.'))) * 1000);
        return ms > 0 && ms <= MAX_SOLVE_MS ? ms : null;
    }

    /** The clock: 6.920, 1:02.340 (decimals: 2 or 3). */
    function formatClock(ms, decimals) {
        const d = decimals === 2 ? 2 : 3;
        const unit = d === 2 ? 10 : 1;
        const v = Math.max(0, Math.floor((ms || 0) / unit + 1e-6)) * unit;
        const min = Math.floor(v / 60000);
        const sec = (v - min * 60000) / 1000;
        const s = sec.toFixed(d);
        return min ? `${min}:${sec < 10 ? '0' : ''}${s}` : s;
    }

    // ---- the puzzle -------------------------------------------------
    /** A turn's quarter turns (thirds, on the Pyraminx) as it is seen: R2' goes the other way to R2. */
    function animQ(m) { return m.mv.q; }

    // ---- steps named from the cube itself ---------------------------
    const PHASE_LABEL = { cross: 'Cross', f2l1: 'F2L 1', f2l2: 'F2L 2', f2l3: 'F2L 3', f2l4: 'F2L 4', oll: 'OLL', pll: 'PLL', ll: 'LL' };

    /** A CFOP solve with no names: its steps, found as the analysis finds them. */
    function autoSteps(scrambleText, flat) {
        if (!Analysis || !flat.length) return null;
        let r = null;
        try { r = Analysis.analyze(scrambleText, flat.map((m, i) => ({ move: m.name, ms: i }))); } catch (e) { r = null; }
        if (!r || !r.complete) return null;
        const steps = r.phases.filter(p => p.to > p.from).map(p => ({ label: PHASE_LABEL[p.id] || p.id, line: 0, moves: flat.slice(p.from, p.to), auto: true }));
        return steps.length ? steps : null;
    }

    /** Rotations before the first turn are done in inspection. */
    function splitInspection(steps) {
        const inspection = [];
        const out = [];
        let leading = true;
        for (const st of steps) {
            if (!leading) { out.push(st); continue; }
            let k = 0;
            while (k < st.moves.length && isRotation(st.moves[k])) k++;
            inspection.push(...st.moves.slice(0, k));
            if (k === st.moves.length) continue;
            leading = false;
            out.push(k ? Object.assign({}, st, { moves: st.moves.slice(k) }) : st);
        }
        return { inspection, steps: out };
    }

    // ---- timing -----------------------------------------------------
    /** How long a turn takes on a real puzzle, ms (a Pyraminx tip is a flick). */
    function turnMs(m) {
        const half = Math.abs(m.mv.q) === 2;
        if (m.mv.tip) return 85;
        return isRotation(m) ? (half ? 300 : 210) : (half ? 170 : 120);
    }
    /** Its share of the time when the moves are spread. */
    function weight(m) {
        if (isRotation(m)) return 1.3;
        if (m.mv.tip) return 0.7;
        return Math.abs(m.mv.q) === 2 ? 1.45 : 1;
    }

    /**
     * Items over [a, b] (ms): moves ({ m }) and pauses ({ pause: w }).
     * Each move gets a slot as long as its weight and is done by the
     * slot's end. Pushes { start, dur } for each move to `out`.
     */
    function spread(items, a, b, out) {
        const W = items.reduce((s, it) => s + (it.m ? weight(it.m) : it.pause), 0);
        const unit = W > 0 ? Math.max(0, b - a) / W : 0;
        let x = a;
        for (const it of items) {
            if (!it.m) { x += it.pause * unit; continue; }
            const len = weight(it.m) * unit;
            const dur = Math.max(1, Math.min(turnMs(it.m), len * 0.9));
            out.push({ start: x + len - dur, dur });
            x += len;
        }
    }

    /** Steps over [a, b], a pause before each one after the first. */
    function stepItems(steps, firstLead) {
        const items = [{ pause: firstLead }];
        steps.forEach((s, j) => {
            if (j) items.push({ pause: STEP_PAUSE });
            s.moves.forEach(m => items.push({ m }));
        });
        items.push({ pause: TAIL });
        return items;
    }

    /** Times that only go forwards, at least `gap` apart. */
    function forwards(list, gap) {
        let prev = -Infinity;
        return list.map(t => (prev = Math.max(Number(t) || 0, prev + gap)));
    }

    /**
     * When each move of the solve happens, from the start of the clock.
     * Returns { times: [{ start, dur }], T, mode }.
     */
    function schedule(steps, T, timing) {
        const moves = [].concat(...steps.map(s => s.moves));
        const n = moves.length;
        const out = [];
        const marks = timing.marks && Array.isArray(timing.marks.times) ? timing.marks.times.filter(x => isFinite(x)) : [];

        // Exact: every move's start known (taps, else the text's @ms).
        let exact = null;
        if (timing.marks && timing.marks.unit === 'moves' && marks.length) {
            exact = forwards(marks.slice(0, n), 12);
            if (exact.length < n) {
                // The moves not tapped share what is left of the clock.
                const from = exact[exact.length - 1] + turnMs(moves[exact.length - 1]);
                const rest = [];
                spread(moves.slice(exact.length).map(m => ({ m })).concat([{ pause: TAIL }]), from, Math.max(T, from + 200 * (n - exact.length)), rest);
                exact = exact.concat(rest.map(r => r.start));
            }
        } else if (n && moves.every(m => m.ms !== null)) {
            exact = forwards(moves.map(m => m.ms), 12);
        }
        if (exact) {
            const last = exact[n - 1] || 0;
            T = Math.max(T || 0, last);
            for (let i = 0; i < n; i++) {
                const gap = i + 1 < n ? exact[i + 1] - exact[i] : turnMs(moves[i]);
                out.push({ start: exact[i], dur: Math.max(10, Math.min(turnMs(moves[i]), gap * 0.95)) });
            }
            return { times: out, T, mode: 'exact' };
        }

        if (timing.marks && timing.marks.unit === 'steps' && marks.length) {
            const S = forwards(marks.slice(0, steps.length), 0).map(t => Math.min(Math.max(0, t), T));
            const m = S.length;
            for (let j = 0; j < m - 1; j++) {
                const items = [{ pause: 0.6 }];
                steps[j].moves.forEach(mv => items.push({ m: mv }));
                spread(items, S[j], S[j + 1], out);
            }
            spread(stepItems(steps.slice(m - 1), 0.6), S[m - 1], T, out);
            return { times: out, T, mode: 'steps' };
        }

        spread(stepItems(steps, FIRST_LEAD), 0, T, out);
        return { times: out, T, mode: 'even' };
    }

    /** Slow motion for short solves: so the replay lasts about 6 s or more. */
    function autoReplay(T) {
        if (!(T > 0) || T >= 6000) return 0;
        for (const f of [2, 4, 8, 16]) if (T * f >= 6000) return f;
        return 16;
    }

    // ---- the plan ---------------------------------------------------
    /**
     * @param {object} input
     *   scramble, solution  text
     *   time               the clock's result ("6.92"), or timeMs
     *   marks              { unit: 'steps'|'moves', times: [ms from the clock's start] }
     *   replay             'auto' (default), 0, 2, 4, 8 or 16
     *   puzzle             '333' (default), '444' or 'pyram'
     */
    function build(input) {
        const inp = input || {};
        const P = Puzzles.get(inp.puzzle);
        const errors = [], warnings = [];
        const scr = parseScramble(inp.scramble, P);
        scr.bad.forEach(token => errors.push({ code: 'badMove', where: 'scramble', token, puzzle: P.label }));
        const sol = parseSolution(inp.solution, P);
        sol.bad.forEach(b => errors.push({ code: 'badMove', where: 'solution', token: b.token, line: b.line, puzzle: P.label }));
        const flat = [].concat(...sol.steps.map(s => s.moves));
        if (!scr.moves.length) errors.push({ code: 'noScramble' });
        if (!flat.length) errors.push({ code: 'noSolution' });
        if (scr.moves.length + flat.length > MAX_TOTAL) errors.push({ code: 'tooLong' });
        if (errors.length) return { ok: false, errors, warnings, duration: 0, phases: [], puzzle: P.id };

        // Steps: as written, or (a 3x3) found from the cube when none is named.
        const scrambleText = scr.moves.map(m => m.name).join(' ');
        let steps = sol.steps;
        let autoLabels = false;
        if (!steps.some(s => s.label) && P.id === '333') {
            const auto = autoSteps(scrambleText, flat);
            if (auto) { steps = auto; autoLabels = true; }
        }
        const split = splitInspection(steps);
        const insp = split.inspection;
        const solveSteps = split.steps;
        const solveMoves = [].concat(...solveSteps.map(s => s.moves));
        if (!solveMoves.length) return { ok: false, errors: [{ code: 'noSolution' }], warnings, duration: 0, phases: [], puzzle: P.id };

        // Every state, and whether it ends solved.
        const all = scr.moves.concat(insp, solveMoves);
        const cube = P.solved();
        const states = [P.snapshot(cube)];
        for (const m of all) { P.apply(cube, m.mv); states.push(P.snapshot(cube)); }
        const solves = P.isSolved(cube);
        if (!solves) warnings.push({ code: 'notSolved' });

        // The clock's result.
        let T = typeof inp.timeMs === 'number' && inp.timeMs > 0 ? Math.round(inp.timeMs) : parseTime(inp.time);
        const turns = solveMoves.filter(m => !isRotation(m)).length;
        const exactText = solveMoves.every(m => m.ms !== null);
        const hasMarks = inp.marks && Array.isArray(inp.marks.times) && inp.marks.times.length > 0;
        let estimated = false;
        if (!T && !exactText) {
            T = Math.round(turns / 8 * 1000);   // 8 turns a second
            estimated = true;
            warnings.push({ code: 'noTime' });
        }
        const sched = schedule(solveSteps, T || 0, { marks: hasMarks ? inp.marks : null });
        T = Math.max(1, Math.round(sched.T));

        // The phases.
        const phases = [];
        let t = 0;
        const add = (id, len) => { phases.push({ id, start: t, end: t + len }); t += len; };
        const ns = scr.moves.length, ni = insp.length;
        const main = [];
        const tokenOf = g => (g < ns ? { list: 'scramble', idx: g } : { list: 'solution', idx: g - ns });
        const push = (g, m, start, dur) => main.push(Object.assign({ g, start, dur, axis: m.mv.axis, layers: m.mv.layers, q: animQ(m) }, tokenOf(g)));

        add('intro', PACE.intro);
        const body = Math.min(PACE.scrambleMax, Math.max(PACE.scrambleMin, ns * PACE.scrambleMove));
        const per = body / ns;
        const s0 = t + PACE.scrambleLead;
        scr.moves.forEach((m, i) => push(i, m, s0 + i * per, Math.min(0.16, per * 0.85)));
        add('scramble', PACE.scrambleLead + body + PACE.scrambleTail);
        const i0 = t + 0.45;
        insp.forEach((m, j) => push(ns + j, m, i0 + j * PACE.inspectRot, 0.38));
        add('inspect', PACE.inspect + ni * PACE.inspectRot);
        const solveStart = t;
        solveMoves.forEach((m, k) => push(ns + ni + k, m, solveStart + sched.times[k].start / 1000, sched.times[k].dur / 1000));
        add('solve', T / 1000);
        add('hold', PACE.hold);

        const want = inp.replay === undefined || inp.replay === 'auto' ? autoReplay(T) : Number(inp.replay) || 0;
        const factor = [2, 4, 8, 16].indexOf(want) !== -1 ? want : 0;
        const replay = [];
        let replayStart = null;
        if (factor) {
            replayStart = t + PACE.replayLead;
            solveMoves.forEach((m, k) => replay.push(Object.assign({
                g: ns + ni + k, start: replayStart + sched.times[k].start * factor / 1000,
                dur: Math.min(0.5, sched.times[k].dur * factor / 1000), axis: m.mv.axis, layers: m.mv.layers, q: animQ(m),
            }, tokenOf(ns + ni + k))));
            add('replay', PACE.replayLead + T * factor / 1000 + PACE.replayTail);
        }
        add('final', PACE.final);

        // What the overlays show: the scramble, and the reconstruction as
        // written (inspection first), split in its steps.
        const displaySteps = [];
        const solutionTokens = [];
        if (ni) {
            displaySteps.push({ label: autoLabels ? '' : (steps[0] && steps[0].moves.every(m => isRotation(m)) ? steps[0].label : ''), from: 0, to: ni, inspection: true });
            insp.forEach(m => solutionTokens.push({ text: m.text, step: 0 }));
        }
        solveSteps.forEach(s => {
            const from = solutionTokens.length;
            s.moves.forEach(m => solutionTokens.push({ text: m.text, step: displaySteps.length }));
            displaySteps.push({ label: s.label || '', from, to: solutionTokens.length, inspection: false });
        });

        return {
            ok: true, errors, warnings,
            puzzle: P.id, unit: P.unit,
            solves, autoLabels, estimated,
            mode: sched.mode,
            T, factor,
            phases, duration: t,
            solveStart, replayStart,
            counts: { scramble: ns, inspection: ni, solve: solveMoves.length, turns, steps: solveSteps.length },
            tps: Math.round(turns / (T / 1000) * 100) / 100,
            scrambleTokens: scr.moves.map(m => ({ text: m.text })),
            solutionTokens, displaySteps,
            steps: solveSteps.map(s => ({ label: s.label || '', moves: s.moves.length, turns: s.moves.filter(m => !isRotation(m)).length, first: s.moves[0].text })),
            moveTexts: solveMoves.map(m => m.text),
            moveKinds: solveMoves.map(m => (isRotation(m) ? 'rot' : m.mv.tip ? 'tip' : 'turn')),
            moveWeights: solveMoves.map(weight),
            main, replay, states,
            scrambleText,
        };
    }

    // ---- one instant ------------------------------------------------
    function phaseAt(plan, t) {
        const ph = plan.phases;
        for (let i = 0; i < ph.length; i++) if (t < ph[i].end) return i;
        return ph.length - 1;
    }
    /** The last move in `list` started by `t` (they are in order), or -1. */
    function lastStarted(list, t) {
        let lo = 0, hi = list.length - 1, ans = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (list[mid].start <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
        }
        return ans;
    }
    const ease = f => (f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2);

    /** Where the puzzle is: { state, turn } from a list of timed moves (`unit`: one q's angle). */
    function cubeFrom(list, t, before, unit) {
        const i = lastStarted(list, t);
        if (i === -1) return { state: before, turn: null, current: -1 };
        const m = list[i];
        const f = (t - m.start) / m.dur;
        if (f >= 1) return { state: m.g + 1, turn: null, current: i };
        return { state: m.g, turn: { axis: m.axis, layers: m.layers, angle: m.q * (unit || Math.PI / 2) * ease(Math.max(0, f)) }, current: i };
    }

    /**
     * Everything one frame shows at `t` seconds.
     * phase, local (s into it), p (0..1), state (moves done: an index
     * into plan.states), turn ({ axis, layers, angle } or null), timerMs,
     * running, list ('scramble' | 'solution' | null) and hi (the token
     * to mark, -1 none), step (display step, -1 none), fade (0..1).
     */
    function frame(plan, tIn) {
        if (!plan || !plan.ok) return { phase: 'idle', local: 0, p: 0, state: 0, turn: null, timerMs: 0, running: false, list: null, hi: -1, step: -1, fade: 0 };
        const t = Math.max(0, Math.min(tIn, plan.duration - 1e-6));
        const pi = phaseAt(plan, t);
        const ph = plan.phases[pi];
        const local = t - ph.start;
        const out = {
            phase: ph.id, local, p: (ph.end - ph.start) > 0 ? local / (ph.end - ph.start) : 1,
            state: 0, turn: null, timerMs: 0, running: false, list: null, hi: -1, step: -1, fade: 0,
        };
        const ns = plan.counts.scramble, ni = plan.counts.inspection;
        const N = plan.states.length - 1;
        const stepOf = idx => (idx < 0 ? -1 : plan.solutionTokens[Math.min(idx, plan.solutionTokens.length - 1)].step);

        if (ph.id === 'intro') return out;
        if (ph.id === 'final') {
            out.state = N;
            out.timerMs = plan.T;
            out.fade = Math.max(0, 1 - local / 0.3);
            return out;
        }
        if (ph.id === 'hold') {
            // The last turn may still be finishing as the clock stops.
            const c = cubeFrom(plan.main, t, 0, plan.unit);
            out.state = c.state; out.turn = c.turn;
            out.timerMs = plan.T;
            out.list = 'solution';
            out.hi = plan.solutionTokens.length - 1;
            out.step = stepOf(out.hi);
            return out;
        }
        if (ph.id === 'replay') {
            const c = cubeFrom(plan.replay, t, ns + ni, plan.unit);
            out.state = c.state; out.turn = c.turn;
            out.list = 'solution';
            out.hi = c.current === -1 ? -1 : plan.replay[c.current].idx;
            out.step = c.current === -1 ? stepOf(ni) : stepOf(out.hi);
            const into = (t - plan.replayStart) * 1000 / plan.factor;
            out.timerMs = Math.max(0, Math.min(plan.T, into));
            out.running = into > 0 && into < plan.T;
            out.fade = Math.max(0, 1 - local / 0.35);
            return out;
        }
        const c = cubeFrom(plan.main, t, 0, plan.unit);
        out.state = c.state; out.turn = c.turn;
        const cur = c.current === -1 ? null : plan.main[c.current];
        if (ph.id === 'scramble') {
            out.list = 'scramble';
            out.hi = cur && cur.list === 'scramble' ? cur.idx : -1;
            if (local < 0.3) out.fade = 1 - local / 0.3;
            return out;
        }
        out.list = 'solution';
        out.hi = cur && cur.list === 'solution' ? cur.idx : -1;
        if (ph.id === 'inspect') {
            out.step = ni ? 0 : -1;
            return out;
        }
        // The solve, in real time: nothing marked before its first move.
        if (out.hi < ni) out.hi = -1;
        out.timerMs = Math.min(plan.T, (t - plan.solveStart) * 1000);
        out.running = true;
        out.step = out.hi >= ni ? stepOf(out.hi) : stepOf(ni);
        return out;
    }

    // ---- sources ----------------------------------------------------
    /**
     * A solve on the virtual cube (vcube-replay.js's last(), or a
     * #vsolve/ link decoded) as a scramble and a timed reconstruction,
     * its steps named.
     */
    function fromLog(scramble, log, totalMs) {
        const list = (log || []).filter(x => x && Model.parseMove(x.move));
        if (!list.length) return null;
        let lines = null;
        if (Analysis) {
            let r = null;
            try { r = Analysis.analyze(scramble, list, { totalMs }); } catch (e) { r = null; }
            if (r && r.complete) {
                lines = r.phases.filter(p => p.to > p.from).map(p => `${Analysis.formatLog(list.slice(p.from, p.to))} // ${PHASE_LABEL[p.id] || p.id}`);
            }
        }
        if (!lines) lines = [Analysis ? Analysis.formatLog(list) : list.map(x => `${x.move}@${Math.round(x.ms)}`).join(' ')];
        const T = Math.max(totalMs || 0, list[list.length - 1].ms);
        return { scramble: String(scramble || ''), solution: lines.join('\n'), time: (Math.floor(T / 10) / 100).toFixed(2), timeMs: T };
    }

    /**
     * A reconstruction link: alg.cubing.net and cubedb.net (spaces as _,
     * primes as -) or Twizzle (setup-alg, alg), and the puzzle it names.
     * Read from the link alone, nothing is fetched.
     * → { scramble, solution, time, puzzle } or null.
     */
    function fromLink(text) {
        let url;
        try { url = new URL(String(text || '').trim()); } catch (e) { return null; }
        if (!/^https?:$/.test(url.protocol)) return null;
        const q = url.searchParams;
        const alg = q.get('alg');
        const setup = q.get('setup') || q.get('setup-alg') || q.get('scramble');
        if (!alg && !setup) return null;
        const acn = /(^|\.)(alg\.cubing\.net|cubedb\.net)$/.test(url.hostname);
        // A range (2-3r) keeps its dash: only a dash after a move is a prime.
        const dec = v => (v == null ? '' : (acn ? v.replace(/_/g, ' ').replace(/(\d)-(\d)/g, '$1~$2').replace(/-/g, "'").replace(/~/g, '-') : v));
        const time = parseTime(q.get('time') || '');
        const puzzle = Puzzles.idFrom(q.get('puzzle') || q.get('event') || '') || '333';
        return { scramble: dec(setup).trim(), solution: dec(alg).trim(), time: time ? (time / 1000).toFixed(2) : '', puzzle };
    }

    // ---- an example -------------------------------------------------
    // A CFOP solve made for the page, so the preview is never empty. Its
    // scramble is the solve undone (so it solves it, by construction).
    const DEMO = {
        scramble: "U' L F U' F' U F U F2 L' F U F U' F' L U F U' F' L' B U' B' U' B U B' U2 F' U2 F U' F' U' F U B' U B U2 B' U' B F U' F' U F U F' U' D2 L' F D'",
        solution: [
            "y' // inspection",
            "D R' F D2 // cross",
            "U R U' R' U' R U R' // pair 1",
            "L' U L U2 L' U' L // pair 2",
            "U' R' U R U R' U2 R // pair 3",
            "U2 L U' L' U L U L' // pair 4",
            "F R U R' U' F' // OLL",
            "R U R' U' R' F R2 U' R' U' R U R' F' U // PLL",
        ].join('\n'),
        time: '6.92',
    };

    // A 4x4 (reduction) and a Pyraminx solve made the same way: each
    // scramble is its solve undone.
    const DEMO_444 = {
        scramble: "R U' R' U F U R U R' D' U R U' R' D R U' R' U R F U R U' R' F' U2 R U R2 U R U' L' U' L F U' R' U R U' F' Uw' R U R' Uw D' R U R' D 2L' U2 2L 3r U' r' U r Uw2 l U2 l' U r2 U' r",
        solution: [
            "r' U r2 U' l U2 l' Uw2 // centres",
            "r' U' r U 3r' 2L' U2 2L // last centres",
            "D' R U' R' D Uw' R U' R' Uw // edges",
            "F U R' U' R U F' // cross",
            "L' U L U R' U' R2 U' R' U2 F R U R' U' F' // F2L",
            "R' U' R U R' D' R U R' U' D R U' R' U' F' U' R U R' // last layer",
        ].join('\n'),
        time: '15.84',
    };
    const DEMO_PYRAM = {
        scramble: "R U R' U' R U R' U L R' L' R b' r' u",
        solution: [
            "u' r b // tips",
            "R' L R L' U' // V",
            "R U' R' U R U' R' // last layer",
        ].join('\n'),
        time: '1.84',
    };
    const DEMOS = { '333': DEMO, '444': DEMO_444, pyram: DEMO_PYRAM };

    const api = {
        PACE, MAX_TOTAL, DEMO, DEMOS,
        tokenize, parseScramble, parseSolution, parseTime, formatClock,
        splitInspection, schedule, autoReplay, turnMs, build, frame, fromLog, fromLink, animQ,
    };
    if (isNode) module.exports = api;
    else root.Gen3DCore = api;
})(typeof self !== 'undefined' ? self : this);
