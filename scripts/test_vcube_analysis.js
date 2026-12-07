/* Tests the analysis of a virtual-cube solve (vcube-analysis.js).

   The phases are found from the cube: on made-up solves whose answer is
   known (an OLL then a PLL, a PLL skip, the same with the cube turned
   over), on whole beginner's-method solves from vcube-learn.js, on a
   solve left half way. Then the times, the tips, and the links.

   Run: node scripts/test_vcube_analysis.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'vcube-model.js'));
const L = require(path.join(ROOT, 'vcube-learn.js'));
const A = require(path.join(ROOT, 'vcube-analysis.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function rngFrom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const rng = rngFrom(4122026);

/** Moves at a steady pace from `at`, `gap` ms apart. */
function timed(alg, at, gap) {
    return alg.trim().split(/\s+/).map((m, i) => ({ move: m, ms: at + i * gap }));
}
const SUNE = "R U R' U R U2 R'";
const TPERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
const ids = r => r.phases.map(p => p.id).join(' ');

/* ---- logs ---- */
{
    const log = A.parseLog("R@0 U'@412 F2@900");
    check('a log is read', log && log.length === 3 && log[1].move === "U'" && log[1].ms === 412);
    check('...and written back the same', A.formatLog(log) === "R@0 U'@412 F2@900");
    check('times going backwards are refused', A.parseLog('R@500 U@100') === null);
    check('a move that is not one is refused', A.parseLog('Q@0') === null);
    check('R R\' and U2 U2 are moves undone; R R is not', A.undoneMoves(A.parseLog("R@0 R'@1 U@2 U2@3 U2@4 F@5 F@6")) === 2);
}

/* ---- an OLL, a pause, a PLL ---- */
{
    const scramble = M.invert(`${SUNE} ${TPERM}`);
    const oll = timed(SUNE, 0, 100);
    const pll = timed(TPERM, 600 + 1500, 100);           // stops for 1.5 s to recognise the PLL
    const r = A.analyze(scramble, oll.concat(pll));
    check('the phases: cross, four pairs, OLL, PLL', ids(r) === 'cross f2l1 f2l2 f2l3 f2l4 oll pll', ids(r));
    check('cross and pairs were already done: skips', r.phases.slice(0, 5).every(p => p.skip && p.count === 0));
    check('the cross is found yellow (the sune turns the white face)', r.crossColour === 'yellow');
    const O = r.phases.find(p => p.id === 'oll'), P = r.phases.find(p => p.id === 'pll');
    check('OLL: 7 moves, ends on its last move', O.count === 7 && O.endMs === 600);
    check('PLL: 14 moves, its recognition is the 1.5 s pause', P.count === 14 && P.recognitionMs === 1500 && P.executionMs === 1300);
    check('complete, 21 moves, the total is the last move', r.complete && r.moves === 21 && r.totalMs === 3400);
    check('the phase times add up to the total', r.phases.reduce((n, p) => n + p.ms, 0) === r.totalMs);
    check('the tip about the pause comes first', r.tips[0] && r.tips[0].key === 'pause' && r.tips[0].phase === 'pll' && r.tips[0].ms === 1500, JSON.stringify(r.tips));
}

/* ---- a PLL skip, also with the cube turned over first ---- */
{
    const r = A.analyze(M.invert(SUNE), timed(SUNE, 300, 120));
    check('PLL skip: the PLL phase has no moves', ids(r) === 'cross f2l1 f2l2 f2l3 f2l4 oll pll' && r.phases[6].skip && r.complete);
    check('...and a tip says so', r.tips.some(t => t.key === 'skip' && t.phase === 'pll'));
    // x2 turns R in place and swaps U and D: the sune is then done on D.
    const turned = [{ move: 'x2', ms: 0 }].concat(timed("R D R' D R D2 R'", 400, 120));
    const t = A.analyze(M.invert(SUNE), turned);
    check('turned over with x2: the same phases', ids(t) === ids(r) && t.complete, ids(t));
    check('...the x2 before the first turn is inspection, not a move nor a rotation of the solve', t.moves === 7 && t.rotations === 0 && t.inspectionRotations === 1);
    const mid = A.analyze(M.invert(SUNE), timed("R U R' U", 0, 120).concat([{ move: 'y', ms: 500 }, { move: "y'", ms: 600 }], timed("R U2 R'", 700, 120)));
    check('rotations during the solve are counted', mid.rotations === 2 && mid.inspectionRotations === 0 && mid.moves === 7);
}

/* ---- whole solves with the beginner's method ---- */
{
    let ok = 0, sums = 0, ll = 0, pauses = 0;
    const N = 12;
    for (let i = 0; i < N; i++) {
        const scramble = L.randomTurns(25, rng);
        const cube = M.applyAlg(M.solved(), scramble);
        // The tutorial holds the cube white side down.
        const log = [{ move: 'z2', ms: 0 }];
        let t = 0;
        M.applyMove(cube, 'z2');
        let pairsEndMs = 0;
        for (const s of L.STEPS.slice(1)) {
            const p = L.plan(s.id, cube);
            t += 2000;                                        // a think before each step
            for (const m of p.moves) { t += 150; log.push({ move: m, ms: t }); M.applyMove(cube, m); }
            if (s.id === 'middle') pairsEndMs = t;
        }
        const r = A.analyze(scramble, log);
        if (!r || !r.complete) continue;
        ok++;
        if (r.phases.reduce((n, p) => n + p.ms, 0) === r.totalMs) sums++;
        const f4 = r.phases.find(p => p.id === 'f2l4');
        if (r.phases.some(p => p.id === 'll') || r.phases.some(p => p.id === 'oll')) ll++;
        if (f4 && f4.endMs <= pairsEndMs) pauses++;
    }
    check(`${N} beginner solves: each analysed to the end`, ok === N, `${ok}`);
    check('...the phase times add up to the total', sums === N, `${sums}`);
    check('...a last layer is found', ll === N);
    check('...the four pairs are done by the end of the middle layer', pauses === N, `${pauses}`);
}

/* ---- left half way ---- */
{
    const scramble = M.invert(`${SUNE} ${TPERM}`);
    const r = A.analyze(scramble, timed(SUNE, 0, 100).concat(timed("R U R'", 1000, 100)), { totalMs: 2500 });
    check('not finished: not complete, the last phase runs to the clock', !r.complete && r.phases[r.phases.length - 1].id === 'pll' && r.phases[r.phases.length - 1].endMs === 2500);
    check('...and the first tip says it did not finish', r.tips[0].key === 'incomplete');
}

/* ---- a long stop before a pair, a long cross, moves undone ---- */
{
    const fake = {
        complete: true, undone: 2, rotations: 5,
        phases: [
            { id: 'cross', ms: 4000, count: 12, recognitionMs: 0, skip: false },
            { id: 'f2l1', ms: 3000, count: 8, recognitionMs: 2200, skip: false },
            { id: 'f2l2', ms: 2000, count: 8, recognitionMs: 400, skip: false },
        ],
    };
    const tips = A.tips(fake).map(t => t.key);
    check('tips: the pause before a pair first, then the long cross, then the moves undone', tips.join(' ') === 'pauseF2l crossLong undone', tips.join(' '));
    check('never more than three tips', A.tips(fake).length === 3);
}

/* ---- links ---- */
{
    const log = timed(`${SUNE} ${TPERM}`, 0, 137);
    const code = A.encode({ scramble: M.invert(`${SUNE} ${TPERM}`), log, totalMs: log[log.length - 1].ms, inspectionMs: 4200 });
    check('a link code has only address-safe characters', /^[A-Za-z0-9_-]+$/.test(code));
    const back = A.decode(code);
    check('...and gives back the same solve', back && A.formatLog(back.log) === A.formatLog(log) && back.totalMs === log[log.length - 1].ms && back.inspectionMs === 4200);
    check('a broken code gives nothing', A.decode('not-a-code') === null && A.decode('') === null);
    check('the code for a whole solve is short enough for a link', A.encode({ scramble: L.randomTurns(25, rng), log: timed(L.randomTurns(80, rng), 0, 180), totalMs: 14400 }).length < 1200);
}

/* ---- the page ---- */
{
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const iModel = INDEX.indexOf('src="vcube-model.js'), iA = INDEX.indexOf('src="vcube-analysis.js'), iR = INDEX.indexOf('src="vcube-replay.js');
    check('index.html loads the model, the analysis, then its page', iModel > 0 && iA > iModel && iR > iA);
    const src = fs.existsSync(path.join(ROOT, 'vcube-replay.js')) ? fs.readFileSync(path.join(ROOT, 'vcube-replay.js'), 'utf8') : '';
    const keys = [...new Set((src.match(/'va\.[A-Za-z0-9_.]+'/g) || []).map(s => s.slice(1, -1)))];
    for (const k of ['undoneOne', 'incomplete', 'pause', 'pauseF2l', 'crossLong', 'undone', 'rotations', 'skip', 'slowest']) keys.push(`va.tip.${k}`);
    for (const k of ['cross', 'f2l', 'oll', 'pll', 'll']) keys.push(`va.phase.${k}`);
    const missing = [...new Set(keys)].filter(k => (I18N.split(`'${k}'`).length - 1) !== 2);
    check('every va.* string is in i18n.js twice (EN and PT)', keys.length > 30 && missing.length === 0, missing.join(', '));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
