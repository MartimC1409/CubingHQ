/* Tests Gerar 3D's timeline (gen3d-core.js): a solve as a video.

   The promise of the feature is that the 3D cube does exactly the
   solve of the original: so every state a frame shows is checked
   against the model replaying the scramble and the moves so far, at
   the time each move ends. Then the notation (as reconstruction sites
   write it), the three ways of timing the moves, the phases of the
   video, the clock, and the sources (a virtual cube solve, a link).

   Run: node scripts/test_gen3d.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'vcube-model.js'));
const G = require(path.join(ROOT, 'gen3d-core.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
const near = (a, b, e) => Math.abs(a - b) <= (e === undefined ? 1e-6 : e);

/** A snapshot (12 numbers a piece) back into a cube the model can judge. */
function cubeOf(snap) {
    const c = M.solved();
    for (const p of c.pieces) {
        const o = p.id * 12;
        p.pos = [snap[o], snap[o + 1], snap[o + 2]];
        p.orient = [[snap[o + 3], snap[o + 4], snap[o + 5]], [snap[o + 6], snap[o + 7], snap[o + 8]], [snap[o + 9], snap[o + 10], snap[o + 11]]];
    }
    return c;
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/* ---- notation ------------------------------------------------------ */
{
    const t = G.tokenize("R U’ F2' L'2 Rw r2 M2' x2' (R U R' U')2 . | D@120");
    const names = t.moves.map(m => m.text);
    check('notation: typographic primes, R2\', L\'2, wide, slices, rotations', names.slice(0, 8).join(' ') === "R U' F2' L'2 Rw r2 M2' x2'", names.join(' '));
    check('notation: (…)2 is repeated', names.slice(8, 16).join(' ') === "R U R' U' R U R' U'", names.join(' '));
    check('notation: pause marks and separators are skipped, @ms is the time', names.length === 17 && t.moves[16].text === 'D' && t.moves[16].ms === 120 && t.bad.length === 0, JSON.stringify(t.bad));
    check('notation: R2\' turns the other way to R2 (same result)', G.animQ(t.moves[2]) === -G.animQ(G.tokenize('F2').moves[0]));
    const bad = G.tokenize('R Q 3Rw U');
    check('notation: what is not a 3x3 move is reported', bad.bad.join(' ') === 'Q 3Rw' && bad.moves.length === 2);

    const sol = G.parseSolution("z2 // inspection\nR U R' // cross\n// pair 1\nU R U' R'\n\nF R // pair 2 // xcross\nR Q");
    check('steps: one a line, named after //', sol.steps.map(s => s.label).join('|') === 'inspection|cross|pair 1|pair 2 // xcross|', JSON.stringify(sol.steps.map(s => s.label)));
    check('steps: a line with only a comment names the next line', sol.steps[2].moves.length === 4 && sol.steps[2].line === 4);
    check('steps: a bad move is reported with its line', sol.bad.length === 1 && sol.bad[0].token === 'Q' && sol.bad[0].line === 7);
    check('scramble: comments are dropped', G.parseScramble("R U // the scramble\nF2 /* x */ D").moves.length === 4);

    check('time: 6.92, 6,92, 1:02.34, 0.70', G.parseTime('6.92') === 6920 && G.parseTime('6,92') === 6920 && G.parseTime('1:02.34') === 62340 && G.parseTime('0.70') === 700);
    check('time: nonsense is null', G.parseTime('abc') === null && G.parseTime('') === null && G.parseTime('0') === null);
    check('clock: 3 and 2 decimals, minutes', G.formatClock(6920, 3) === '6.920' && G.formatClock(6929, 2) === '6.92' && G.formatClock(62345, 3) === '1:02.345' && G.formatClock(0, 3) === '0.000');
}

/* ---- the demo: an exact, labelled plan ----------------------------- */
const demo = G.build(G.DEMO);
{
    check('demo: builds, and the reconstruction solves the scramble', demo.ok && demo.solves, JSON.stringify(demo.errors));
    check('demo: y\' is done in inspection, 7 timed steps', demo.counts.inspection === 1 && demo.counts.steps === 7 && demo.steps[0].label === 'cross' && demo.steps[6].label === 'PLL');
    check('demo: spread evenly over 6.92 s', demo.mode === 'even' && demo.T === 6920);
    check('demo: no slow replay for a 6.9 s solve', demo.factor === 0 && !demo.phases.some(p => p.id === 'replay'));
    check('demo: the phases in order, back to back',
        demo.phases.map(p => p.id).join(' ') === 'intro scramble inspect solve hold final' &&
        demo.phases.every((p, i) => i === 0 || near(p.start, demo.phases[i - 1].end)) && near(demo.duration, demo.phases[demo.phases.length - 1].end));
    check('demo: the reconstruction shown as written, inspection first', demo.solutionTokens.length === 57 && demo.solutionTokens[0].text === "y'" && demo.displaySteps[0].inspection && demo.displaySteps[0].label === 'inspection');
}

/* ---- the cube is the model's, move by move, on time ----------------- */
function checkIdentical(plan, scramble, label) {
    const ph = id => plan.phases.find(p => p.id === id);
    const cube = M.solved();
    const moves = G.parseScramble(scramble).moves.map(m => m.mv);
    let ok = true, why = '';
    // Before anything: solved.
    if (!same(plan.states[G.frame(plan, 0.1).state], plan.states[0])) { ok = false; why = 'intro not solved'; }
    plan.main.forEach((m, i) => {
        if (!ok) return;
        M.applyMove(cube, i < moves.length ? moves[i] : M.parseMove(m.list === 'solution' ? plan.solutionTokens[m.idx].text : ''));
        const f = G.frame(plan, m.start + m.dur + 1e-4);
        const next = plan.main[i + 1];
        if (next && next.start <= m.start + m.dur + 1e-4) return;   // the next has begun: checked with it
        if (f.state !== m.g + 1 || f.turn) { ok = false; why = `move ${i}: state ${f.state}, want ${m.g + 1}`; return; }
        const want = cubeOf(plan.states[m.g + 1]);
        if (!cube.pieces.every((p, k) => same(p.pos, want.pieces[k].pos) && p.orient.every((r, j) => same(r, want.pieces[k].orient[j])))) { ok = false; why = `move ${i}: the cube differs from the model`; }
    });
    check(`${label}: every frame's cube is the model's after the moves so far`, ok, why);
    const end = G.frame(plan, ph('hold').end - 0.01);
    check(`${label}: solved when the clock stops`, M.isSolved(cubeOf(plan.states[end.state])) && !end.turn);
    // Moves never overlap, and keep to their phase.
    let order = true;
    plan.main.forEach((m, i) => {
        const next = plan.main[i + 1];
        if (next && next.start < m.start + m.dur - 1e-9) order = false;
        const phase = m.list === 'scramble' ? 'scramble' : (m.idx < plan.counts.inspection ? 'inspect' : 'solve');
        const p = ph(phase);
        if (m.start < p.start - 1e-9 || (phase !== 'solve' && m.start + m.dur > p.end + 1e-9)) order = false;
    });
    check(`${label}: moves in order, one at a time, inside their phase`, order);
}
checkIdentical(demo, G.DEMO.scramble, 'demo');

{
    // The clock.
    const s = demo.phases.find(p => p.id === 'solve');
    check('clock: 0 before the solve', G.frame(demo, s.start - 0.2).timerMs === 0 && !G.frame(demo, s.start - 0.2).running);
    check('clock: runs in real time during it', near(G.frame(demo, s.start + 1).timerMs, 1000, 1) && G.frame(demo, s.start + 1).running);
    check('clock: stops at the result, and stays', G.frame(demo, s.end + 0.3).timerMs === 6920 && !G.frame(demo, s.end + 0.3).running && G.frame(demo, demo.duration - 0.1).timerMs === 6920);
    // What is marked.
    const m5 = demo.main[5];
    const f5 = G.frame(demo, m5.start + m5.dur / 2);
    check('scramble: the move under way is marked, the count beside it', f5.phase === 'scramble' && f5.list === 'scramble' && f5.hi === 5 && f5.turn && f5.turn.axis === m5.axis);
    const k = demo.counts.scramble + demo.counts.inspection + 10;
    const mv = demo.main[k];
    const fk = G.frame(demo, mv.start + 0.001);
    check('solve: the move under way is marked in the reconstruction', fk.phase === 'solve' && fk.list === 'solution' && fk.hi === mv.idx && demo.solutionTokens[fk.hi].text === G.parseSolution(G.DEMO.solution).steps.flatMap(st => st.moves)[mv.idx].text);
    check('solve: its step is the one shown', demo.displaySteps[fk.step].from <= fk.hi && fk.hi < demo.displaySteps[fk.step].to);
    const before = G.frame(demo, s.start + 0.01);
    check('solve: nothing marked before its first move (inspection done)', before.hi === -1 && before.state === demo.counts.scramble + demo.counts.inspection);
}

/* ---- timing: exact, steps, even -------------------------------------- */
{
    const sol = "y y' // insp\nR@0 U@200 R'@450 U'@600 // a\nF@900 R'@1100 F'@1500 R@1900 // b";
    const p = G.build({ scramble: "R' F R F' U R U' R'", solution: sol });
    const s = p.phases.find(x => x.id === 'solve');
    const starts = p.main.filter(m => m.list === 'solution' && m.idx >= p.counts.inspection).map(m => Math.round((m.start - s.start) * 1000));
    check('exact (@ms): each move starts at its time', p.mode === 'exact' && starts.join(',') === '0,200,450,600,900,1100,1500,1900', starts.join(','));
    check('exact (@ms): no result given → the last move\'s time', p.T === 1900 && !p.estimated);
    check('exact (@ms): a typed result longer than the moves is kept', G.build({ scramble: "R' F R F' U R U' R'", solution: sol, time: '2.05' }).T === 2050);
    check('exact (@ms): it solves', p.solves);
    checkIdentical(p, "R' F R F' U R U' R'", 'exact');

    const tapped = G.build({ scramble: "R' F R F' U R U' R'", solution: "R U R' U' F R' F' R", time: '3.00', marks: { unit: 'moves', times: [100, 300, 700, 800, 1500, 1700, 2200, 2600] } });
    const ts = tapped.phases.find(x => x.id === 'solve');
    check('exact (taps, one a move): each move at its tap', tapped.mode === 'exact' && tapped.main.filter(m => m.list === 'solution').map(m => Math.round((m.start - ts.start) * 1000)).join(',') === '100,300,700,800,1500,1700,2200,2600');
    const fewer = G.build({ scramble: "R' F R F' U R U' R'", solution: "R U R' U' F R' F' R", time: '3.00', marks: { unit: 'moves', times: [100, 300, 700] } });
    const fs2 = fewer.main.filter(m => m.list === 'solution');
    check('exact (taps): moves not tapped share the rest of the clock', fewer.mode === 'exact' && fs2.length === 8 && fs2.every((m, i) => i === 0 || m.start > fs2[i - 1].start) && fs2[7].start + fs2[7].dur <= fewer.phases.find(x => x.id === 'solve').end + 1e-9);

    const st = G.build({ scramble: "R' F R F' U R U' R'", solution: "R U R' U' // one\nF R' F' R // two", time: '4.00', marks: { unit: 'steps', times: [300, 2500] } });
    const ss = st.phases.find(x => x.id === 'solve').start;
    const sm = st.main.filter(m => m.list === 'solution').map(m => ({ a: (m.start - ss) * 1000, b: (m.start + m.dur - ss) * 1000 }));
    check('steps (taps): each step\'s moves inside its own window', st.mode === 'steps' && sm.slice(0, 4).every(x => x.a >= 300 - 1e-6 && x.b <= 2500 + 1e-6) && sm.slice(4).every(x => x.a >= 2500 - 1e-6 && x.b <= 4000 + 1e-6), JSON.stringify(sm));

    const ev = G.build({ scramble: "R' F R F' U R U' R'", solution: "R U R' U' // one\nF R' F' R // two", time: '2.00' });
    const es = ev.phases.find(x => x.id === 'solve');
    const em = ev.main.filter(m => m.list === 'solution');
    const gapIn = em[2].start - (em[1].start + em[1].dur), gapStep = em[4].start - (em[3].start + em[3].dur);
    check('even: within the clock, a longer pause where a step starts', ev.mode === 'even' && em[0].start > es.start && em[7].start + em[7].dur < es.end && gapStep > gapIn * 1.5);
    check('even: half turns take longer than quarter turns', G.turnMs(G.tokenize('R2').moves[0]) > G.turnMs(G.tokenize('R').moves[0]));

    const nt = G.build({ scramble: 'R U', solution: "U' R'" });
    check('no result: estimated, and said so', nt.ok && nt.estimated && nt.warnings.some(w => w.code === 'noTime') && nt.T === 250);
}

/* ---- slow replay ------------------------------------------------------ */
{
    check('replay: slower the shorter the solve', G.autoReplay(700) === 16 && G.autoReplay(2516) === 4 && G.autoReplay(5000) === 2 && G.autoReplay(6920) === 0);
    const p = G.build({ scramble: G.DEMO.scramble, solution: G.DEMO.solution, time: '2.50' });
    const r = p.phases.find(x => x.id === 'replay');
    check('replay: a 2.5 s solve gets a 4× replay after the hold', p.factor === 4 && r && p.phases[p.phases.indexOf(r) - 1].id === 'hold');
    const first = p.replay[0], last = p.replay[p.replay.length - 1];
    const sMain = p.main.filter(m => m.list === 'solution' && m.idx >= p.counts.inspection);
    check('replay: the same moves at 4× their times', p.replay.length === sMain.length &&
        near((last.start - first.start), (sMain[sMain.length - 1].start - sMain[0].start) * 4, 1e-6));
    const f0 = G.frame(p, p.replayStart - 0.1);
    check('replay: starts again from the scrambled cube', f0.phase === 'replay' && f0.state === p.counts.scramble + p.counts.inspection);
    const fe = G.frame(p, r.end - 0.05);
    check('replay: ends solved, the clock at the result', M.isSolved(cubeOf(p.states[fe.state])) && fe.timerMs === 2500);
    const fm = G.frame(p, p.replayStart + 1.0);
    check('replay: its clock runs 4× slower', near(fm.timerMs, 250, 1));
    check('replay: can be turned off', !G.build({ scramble: G.DEMO.scramble, solution: G.DEMO.solution, time: '2.50', replay: 0 }).phases.some(x => x.id === 'replay'));
    check('replay: or forced', G.build({ scramble: G.DEMO.scramble, solution: G.DEMO.solution, replay: 2 }).factor === 2);
}

/* ---- steps named from the cube ---------------------------------------- */
{
    const bare = G.DEMO.solution.replace(/ \/\/.*$/gm, '').replace(/\n/g, ' ');
    const p = G.build({ scramble: G.DEMO.scramble, solution: bare, time: '6.92' });
    check('no names: a CFOP solve is split and named from the cube itself', p.autoLabels && p.steps.map(s => s.label).join(',') === 'Cross,F2L 1,F2L 2,F2L 3,F2L 4,OLL,PLL', p.steps.map(s => s.label).join(','));
    check('...the y\' before the first turn still done in inspection', p.counts.inspection === 1);
}

/* ---- wrong input ---------------------------------------------------------- */
{
    const wrong = G.build({ scramble: G.DEMO.scramble, solution: "R U R' U'" });
    check('a reconstruction that does not solve: built, but said so', wrong.ok && !wrong.solves && wrong.warnings.some(w => w.code === 'notSolved'));
    check('no scramble', G.build({ scramble: '', solution: 'R' }).errors.some(e => e.code === 'noScramble'));
    check('no reconstruction', G.build({ scramble: 'R', solution: '// just a note' }).errors.some(e => e.code === 'noSolution'));
    check('only rotations: nothing to solve', G.build({ scramble: 'R', solution: 'x y' }).errors.some(e => e.code === 'noSolution'));
    check('a bad move, with where it is', G.build({ scramble: 'R', solution: "R'\nR Kx" }).errors.some(e => e.code === 'badMove' && e.token === 'Kx' && e.line === 2));
    check('too long', G.build({ scramble: 'R '.repeat(500), solution: 'R '.repeat(400) }).errors.some(e => e.code === 'tooLong'));
    check('a plan with errors still gives a frame', G.frame(G.build({}), 3).phase === 'idle');
}

/* ---- sources ----------------------------------------------------------------- */
{
    const A = require(path.join(ROOT, 'vcube-analysis.js'));
    const moves = G.parseSolution(G.DEMO.solution).steps.flatMap(s => s.moves).map(m => m.text);
    const log = moves.map((m, i) => ({ move: m, ms: i * 120 + (i > 30 ? 400 : 0) }));
    const src = G.fromLog(G.DEMO.scramble, log, log[log.length - 1].ms);
    check('virtual cube: a solve becomes a timed reconstruction, its steps named', /\/\/ Cross/.test(src.solution) && /\/\/ PLL/.test(src.solution) && /@\d+/.test(src.solution) && src.time === (Math.floor(log[log.length - 1].ms / 10) / 100).toFixed(2));
    const p = G.build({ scramble: src.scramble, solution: src.solution, time: src.time });
    check('virtual cube: the video keeps every move\'s time', p.ok && p.solves && p.mode === 'exact' && p.T === log[log.length - 1].ms);
    const code = A.encode({ scramble: G.DEMO.scramble, log, totalMs: log[log.length - 1].ms });
    const back = A.decode(code);
    check('virtual cube: a #vsolve/ link works the same', back && G.fromLog(back.scramble, back.log, back.totalMs).solution === src.solution);

    const acn = G.fromLink("https://alg.cubing.net/?setup=R_U-_F2&alg=y-_%2F%2F_inspection%0AR_U_R-_%2F%2F_cross&type=reconstruction");
    check('link: alg.cubing.net (spaces as _, primes as -)', acn && acn.scramble === "R U' F2" && acn.solution === "y' // inspection\nR U R' // cross", JSON.stringify(acn));
    const tw = G.fromLink('https://alpha.twizzle.net/edit/?setup-alg=R+U%27&alg=U+R%27+%2F%2F+cross');
    check('link: Twizzle', tw && tw.scramble === "R U'" && tw.solution === "U R' // cross");
    check('link: anything else is not one', G.fromLink('hello') === null && G.fromLink('javascript:alert(1)') === null && G.fromLink('https://example.com/') === null);
}

/* ---- the page ------------------------------------------------------------------ */
{
    const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
    const INDEX = read('index.html'), TIMER = read('timer.html'), APP = read('app.js'), I18N = read('i18n.js');
    const SRC = fs.existsSync(path.join(ROOT, 'gen3d.js')) ? read('gen3d.js') : '';
    const at = s => INDEX.indexOf(s);
    check('index.html has the view and its preview canvas', /<section id="gen3d-view" class="view"/.test(INDEX) && /id="g3d-canvas"/.test(INDEX));
    check('index.html loads the model and the analysis, then the timeline, the drawing and the page, all before app.js',
        at('src="vcube-model.js') > 0 && at('src="vcube-analysis.js') < at('src="gen3d-core.js') && at('src="vcube-model.js') < at('src="gen3d-core.js')
        && at('src="gen3d-core.js') < at('src="gen3d-render.js') && at('src="gen3d-render.js') < at('src="gen3d.js') && at('src="gen3d.js') < at('src="app.js'));
    check('#gen3d opens it: the boot router and app.js both route it, and app.js opens and leaves it',
        /'#gen3d':\s*'gen3d'/.test(INDEX) && /'gen3d':\s*'#gen3d'/.test(APP) && /'#gen3d':\s*'gen3d'/.test(APP) && /Gen3D\.open\(\)/.test(APP) && /Gen3D\.leave\(\)/.test(APP));
    check('its nav button is on both pages, and the timer page sends it to #gen3d',
        /id="nav-generate-btn"/.test(INDEX) && /id="nav-generate-btn"/.test(TIMER) && /'nav-generate-btn':\s*'index\.html#gen3d'/.test(TIMER));
    const ids = [...new Set((SRC.match(/\$\('([A-Za-z0-9-]+)'\)/g) || []).map(x => x.slice(3, -2)))];
    const noId = ids.filter(id => !INDEX.includes(`id="${id}"`));
    check('every element gen3d.js looks up is in the view', ids.length > 30 && noId.length === 0, noId.join(', '));
    const keys = new Set();
    (SRC.match(/'g3d\.[A-Za-z0-9_.]+'/g) || []).forEach(x => keys.add(x.slice(1, -1)));
    (INDEX.match(/data-i18n(?:-[a-z]+)?="(?:g3d|gen3d|nav\.gen3d)[^"]*"/g) || []).forEach(x => keys.add(x.split('"')[1]));
    // Built at run time from a code, a mode or a unit.
    ['noScramble', 'noSolution'].forEach(c => keys.add('g3d.err.' + c));
    ['exact', 'steps', 'even'].forEach(m => keys.add('g3d.mode.' + m));
    ['steps', 'moves'].forEach(u => keys.add('g3d.tapDone.' + u));
    const missing = [...keys].filter(k => (I18N.split(`'${k}'`).length - 1) !== 2);
    check('every Gerar 3D string is in i18n.js twice (EN and PT)', keys.size > 90 && missing.length === 0, missing.join(', '));
    const all = SRC + read('gen3d-render.js') + read('gen3d-core.js');
    check('it sends nothing anywhere: no fetch, no request, no upload', !/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|FormData/.test(all));
    check('no third-party image, font file or script is loaded by it', !/https?:\/\/(?!alg\.cubing\.net|alpha\.twizzle\.net|cubedb\.net)[a-z0-9.-]+\.[a-z]{2,}\/[^\s'"]*\.(?:png|jpe?g|gif|webp|svg|woff2?|js)\b/i.test(all));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
