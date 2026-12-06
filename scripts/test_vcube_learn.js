/* Tests the beginner's tutorial logic (vcube-learn.js).

   A hint that does not finish its step, or a practice cube that skips
   ahead or asks for an undone step, would teach the wrong thing. So for
   every step: practice cubes have the earlier steps done and this one
   not, and the hint's moves really finish it — also with the cube held
   another way up or with a slice moved. Then whole solves, from a
   scramble to solved, one step's hint after another.

   Run: node scripts/test_vcube_learn.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'vcube-model.js'));
const L = require(path.join(ROOT, 'vcube-learn.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

// A repeatable random source (mulberry32).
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
const rng = rngFrom(20261204);
const run = (cube, moves) => { for (const m of moves) M.applyMove(cube, m); return cube; };

const STEP_IDS = L.STEPS.map(s => s.id);
check('nine steps, as in the guide: intro, daisy, cross ... twist', STEP_IDS.join(' ') === 'intro daisy cross corners middle ycross yedges yplace twist');
check("the algorithms are the guide's", L.ALG.right === "U R U R' U' y L' U' L U" && L.ALG.left === "U' L' U' L U y' R U R' U'"
    && L.ALG.sune === "R U R' U R U2 R' U" && L.ALG.twist === "R U R' U'");

/* ---- the solved cube and the centres ---- */
{
    const c = M.solved();
    check('a solved cube has every step done', STEP_IDS.slice(1).every(id => L.done(id, c)));
    check('...held upside down too', STEP_IDS.slice(1).every(id => L.done(id, M.applyAlg(M.solved(), 'z2 y'))));
    // r L' is x made of a wide turn and a face turn: the centres move too.
    check('...and turned over with slices (r L\' u D\')', STEP_IDS.slice(1).every(id => L.done(id, M.applyAlg(M.solved(), "r L' u D'"))));
    check('a middle slice alone is not solved', !L.done('cross', M.applyAlg(M.solved(), "z2 M'")));
    check('R undoes the cross', !L.done('cross', M.applyAlg(M.applyAlg(M.solved(), 'z2'), 'R')));
    check('U on top (yellow) keeps the first two layers', L.done('middle', M.applyAlg(M.solved(), 'z2 U')));
    check('...but not the yellow edges', !L.done('yedges', M.applyAlg(M.solved(), 'z2 U')));
    check('firstUndone of a solved cube is none', L.firstUndone(M.solved()) === null);
}

/* ---- moves named for the way the cube is held ---- */
{
    const held = M.applyAlg(M.solved(), 'z2');
    check('held the tutorial way, names stay', L.translate(['R', "U'", 'F2'], L.frame(held)).join(' ') === "R U' F2");
    const turned = M.applyAlg(M.solved(), 'z2 y');
    // y turns the cube like U: the front goes to the left.
    check("after y, the tutorial's F is what is now on the left", L.translate(['F'], L.frame(turned))[0] === 'L');
    check('U U becomes U2, U U\' disappears', L.simplify(['U', 'U', 'R', "R'", 'F']).join(' ') === 'U2 F');
    check('conj turns the algorithm about the top', L.conj("R U R' U'", 1) === "B U B' U'" && L.conj("F R", 3) === 'L F');
}

/* ---- every step: practice cubes and hints ---- */
const N = 60;
for (const id of STEP_IDS.slice(1)) {
    const step = L.STEPS.find(s => s.id === id);
    let made = 0, rightStart = 0, solved = 0, kept = 0, longest = 0;
    for (let i = 0; i < N; i++) {
        const c = L.practiceCube(id, rng);
        if (!c) continue;
        made++;
        if ((!step.needs || L.done(step.needs, c)) && !L.done(id, c)) rightStart++;
        const p = L.plan(id, c);
        if (!p) continue;
        longest = Math.max(longest, p.moves.length);
        const after = run(L.copy(c), p.moves);
        if (L.done(id, after)) solved++;
        if (!step.needs || L.done(step.needs, after)) kept++;
    }
    check(`${id}: ${N} practice cubes made`, made === N, `${made}`);
    check(`${id}: each starts with the earlier steps done and this one not`, rightStart === made, `${rightStart}/${made}`);
    check(`${id}: the hint finishes the step every time`, solved === made, `${solved}/${made}`);
    check(`${id}: ...and leaves the earlier steps done`, kept === made, `${kept}/${made}`);
    check(`${id}: hints are not absurdly long`, longest <= 90, `${longest}`);
}
check('the daisy hint is short (a full search: at most 8 moves)', (() => {
    for (let i = 0; i < 40; i++) {
        const p = L.plan('daisy', L.practiceCube('daisy', rng));
        if (!p || p.moves.length > 8) return false;
    }
    return true;
})());
// The guide's cross: white on top, only D and the four half turns.
check('the cross hint, white on top: only D turns and F2 R2 B2 L2', (() => {
    for (let i = 0; i < 40; i++) {
        const c = L.practiceCube('cross', rng);
        if (M.colourAt(c, 'U', [0, 1, 0]) !== 'white') return false;
        const p = L.plan('cross', c);
        if (!p || !p.moves.every(m => /^D['2]?$|^[FRBL]2$/.test(m))) return false;
        if (p.moves.filter(m => /2$/.test(m) && m[0] !== 'D').length > 4) return false;
    }
    return true;
})());
check('the last step, white on top: only R U R\' U\' and D turns', (() => {
    for (let i = 0; i < 20; i++) {
        const c = L.practiceCube('twist', rng);
        const p = L.plan('twist', c);
        if (!p || M.colourAt(c, 'U', [0, 1, 0]) !== 'white') return false;
        const rest = p.moves.join(' ').replace(/R U R' U'/g, '').replace(/D['2]?/g, '').trim();
        if (rest) return false;
    }
    return true;
})());
check('the middle-layer hint uses y, as in the guide', (() => {
    for (let i = 0; i < 20; i++) {
        const p = L.plan('middle', L.practiceCube('middle', rng));
        if (p && p.moves.some(m => /^y/.test(m))) return true;
    }
    return false;
})());

/* ---- held another way: hints still finish the step ---- */
for (const hold of ['y', "x'", 'z y2', "r L'", "u D' f B'"]) {
    let ok = true;
    for (const id of ['daisy', 'cross', 'corners', 'middle', 'ycross', 'yedges', 'yplace', 'twist']) {
        for (let i = 0; i < 8; i++) {
            const c = M.applyAlg(L.practiceCube(id, rng), hold);
            const p = L.plan(id, c);
            if (!p || !L.done(id, run(L.copy(c), p.moves))) { ok = false; break; }
        }
    }
    check(`after ${hold}, every step's hint still finishes it`, ok);
}

/* ---- an undone earlier step: no hint ---- */
{
    const c = L.practiceCube('middle', rng);
    M.applyAlg(c, 'R');                              // breaks the white corners
    check('no hint for the middle layer when the white layer is undone', L.plan('middle', c) === null);
}

/* ---- a whole solve, step by step, from a scramble ---- */
{
    let ok = 0;
    const SOLVES = 25;
    for (let i = 0; i < SOLVES; i++) {
        const c = M.applyAlg(M.applyAlg(M.solved(), 'z2'), L.randomTurns(25, rng));
        let good = true;
        for (const id of STEP_IDS.slice(1)) {
            const p = L.plan(id, c);
            if (!p) { good = false; break; }
            run(c, p.moves);
            if (!L.done(id, c)) { good = false; break; }
        }
        if (good && M.isSolved(c)) ok++;
    }
    check(`${SOLVES} scrambles solved from start to end by the hints alone`, ok === SOLVES, `${ok}`);
}

/* ---- the twist step, half done ---- */
{
    // Halfway through R U R' U' the top is broken; the hint from the
    // start of the step still finishes it when followed from there.
    const c = L.practiceCube('twist', rng);
    const p = L.plan('twist', c);
    const half = run(L.copy(c), p.moves.slice(0, 4));
    check('after part of the twist step, the rest of the hint still solves', M.isSolved(run(half, p.moves.slice(4))));
}

/* ---- intro ---- */
{
    const c = L.practiceCube('intro', rng);
    check('the intro cube is solved, white down', M.isSolved(c) && M.colourAt(c, 'D', [0, -1, 0]) === 'white');
    check("the intro's moves: R R' U U' F F'", L.introMoves(c).join(' ') === "R R' U U' F F'");
}

/* ---- the page ---- */
{
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const iModel = INDEX.indexOf('src="vcube-model.js');
    const iLearn = INDEX.indexOf('src="vcube-learn.js');
    const iTutor = INDEX.indexOf('src="vcube-tutor.js');
    check('index.html loads the model, then the logic, then the tutor', iModel > 0 && iLearn > iModel && iTutor > iLearn);
    const keys = [...new Set(((fs.existsSync(path.join(ROOT, 'vcube-tutor.js')) ? fs.readFileSync(path.join(ROOT, 'vcube-tutor.js'), 'utf8') : '').match(/'learn\.[A-Za-z0-9_.]+'/g) || []).map(s => s.slice(1, -1)))];
    for (const id of STEP_IDS) keys.push(`learn.${id}.title`, `learn.${id}.do`, `learn.${id}.more`);
    const missing = [...new Set(keys)].filter(k => (I18N.split(`'${k}'`).length - 1) !== 2);
    check('every learn.* string is in i18n.js twice (EN and PT)', missing.length === 0, missing.join(', '));

    // Duels (vcube-duel.js): after the fight engine and the tutor; its strings in both languages.
    const iDuel = INDEX.indexOf('src="vcube-duel.js');
    check('index.html loads the duel after the fight engine and the tutor', iDuel > iTutor && iDuel > INDEX.indexOf('src="fight-transport.js'));
    const DUEL = fs.readFileSync(path.join(ROOT, 'vcube-duel.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'vcube-tutor.js'), 'utf8');
    const dkeys = [...new Set((DUEL.match(/'duel\.[A-Za-z0-9_.]+'/g) || []).map(s => s.slice(1, -1)))].concat('learn.mode.duel');
    const dmissing = dkeys.filter(k => (I18N.split(`'${k}'`).length - 1) !== 2);
    check('every duel.* string is in i18n.js twice (EN and PT)', dkeys.length > 40 && dmissing.length === 0, dmissing.join(', '));
    check('the router opens #vduel/ invite links', /#vduel\\\//.test(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8')) && /vduel/.test(INDEX));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
