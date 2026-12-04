/* Tests case training on the virtual cube (vcube-cases.js).

   Every OLL and PLL in algorithms.js: the case set up on the cube is
   not done, and its own algorithm does it — from every side (the random
   U before), and with the cube turned over first. Then what counts as
   done (an OLL left unpermuted, a PLL one AUF away), what does not (a
   broken first two layers), and the verdict on an attempt.

   Run: node scripts/test_vcube_cases.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'vcube-model.js'));
const C = require(path.join(ROOT, 'vcube-cases.js'));
// algorithms.js is a plain script: `const ALGORITHMS = {...}`.
const ALGS = new Function(fs.readFileSync(path.join(ROOT, 'algorithms.js'), 'utf8') + '\nreturn ALGORITHMS;')();

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
const aufInv = ['', "U'", 'U2', 'U'];

for (const set of C.SETS) {
    const list = C.cases(ALGS, set);
    check(`${set}: every case of algorithms.js is there`, list.length === ALGS['3x3'][set].length && list.length >= (set === 'OLL' ? 57 : 21), `${list.length}`);
    check(`${set}: keys are the ones alg-progress.js uses`, list.every(c => c.key === `3x3|${set}|${c.name}`));
    const bad = [];
    for (const c of list) {
        for (let k = 0; k < 4; k++) {
            const cube = C.caseCube(c.alg, k);
            if (C.done(set, cube)) { bad.push(`${c.name}+${k}: already done`); continue; }
            if (!C.f2lDone(cube)) { bad.push(`${c.name}+${k}: first two layers broken`); continue; }
            const after = M.applyAlg(C.copy(cube), `${aufInv[k]} ${c.alg}`.trim());
            if (!C.done(set, after)) bad.push(`${c.name}+${k}: the algorithm does not do it`);
        }
        // Turned over and round first: the algorithm done from the same side still works.
        const turned = M.applyAlg(C.caseCube(c.alg, 0), 'x2 y');
        const back = M.applyAlg(turned, `y' x2 ${c.alg}`);
        if (!C.done(set, back)) bad.push(`${c.name}: not done after turning the cube over and back`);
    }
    check(`${set}: each case, from each side, is set up undone and done by its algorithm`, bad.length === 0, bad.slice(0, 5).join('; '));
}
// The skip is not a case to train.
check('PLL: no case is already solved', C.cases(ALGS, 'PLL').every(c => !M.isSolved(C.caseCube(c.alg, 0))));

/* ---- what counts as done ---- */
{
    const tperm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const c = C.caseCube(tperm, 0);
    check('a PLL case is an OLL done (the top is yellow)', C.ollDone(c));
    check('the PLL is done one AUF away', C.done('PLL', M.applyAlg(C.copy(c), `${tperm} U`)) && C.aufLeft(M.applyAlg(C.copy(c), `${tperm} U`)) !== '');
    check('...and with no AUF left, aufLeft is empty', C.aufLeft(M.applyAlg(C.copy(c), tperm)) === '');
    const sune = "R U R' U R U2 R'";
    const o = C.caseCube(sune, 0);
    check('a sune case is not an OLL done', !C.done('OLL', o));
    check('the sune does it', C.done('OLL', M.applyAlg(C.copy(o), sune)));
    check('the top all yellow but a pair out is not done', !C.done('OLL', M.applyAlg(M.applyAlg(M.solved(), 'z2'), "R U R'")));
    check('the yellow face is found where it is', C.yellowFace(M.applyAlg(M.solved(), 'z2')) === 'U' && C.yellowFace(M.solved()) === 'D' && C.yellowFace(M.applyAlg(M.solved(), 'x')) === 'F');
}

/* ---- the verdict ---- */
{
    const sune = "R U R' U R U2 R'";
    const c = { alg: sune, set: 'OLL' };
    const cube = M.applyAlg(C.caseCube(sune, 0), sune);
    const v = C.judge('OLL', c, cube, sune.split(' '), { shown: 1000, first: 1800, last: 2900 });
    check('right: recognition 0.8 s, execution 1.1 s, 7 moves', v.ok && v.recognitionMs === 800 && v.executionMs === 1100 && v.totalMs === 1900 && v.moves === 7 && v.algMoves === 7 && !v.longWay);
    const long = "U U' R U R' U R U2 R' F F' R R' U4".replace(' U4', '').split(' ');
    const v2 = C.judge('OLL', c, M.applyAlg(C.caseCube(sune, 0), long.join(' ')), long, { shown: 0, first: 100, last: 900 });
    check('right but a long way round', v2.ok && v2.longWay, JSON.stringify(v2));
    const v3 = C.judge('OLL', c, C.caseCube(sune, 0), ['R'], { shown: 0, first: 100, last: 200 });
    check('not done: no time', !v3.ok && v3.totalMs === null);
    check('lost after many more moves than the algorithm', C.lost(c, new Array(15).fill('R')) && !C.lost(c, ['R', 'U']));
    check('turns do not count rotations', C.turns("y x' R U R' D") === 4);
}

/* ---- the page ---- */
{
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const iAlgs = INDEX.indexOf('src="algorithms.js'), iProg = INDEX.indexOf('src="alg-progress.js');
    const iCases = INDEX.indexOf('src="vcube-cases.js'), iUI = INDEX.indexOf('src="vcube-trainer.js');
    check('index.html loads the cases after algorithms.js and the model, then their page after alg-progress.js', iCases > iAlgs && iCases > INDEX.indexOf('src="vcube-model.js') && iUI > iCases && iUI > iProg);
    const src = fs.existsSync(path.join(ROOT, 'vcube-trainer.js')) ? fs.readFileSync(path.join(ROOT, 'vcube-trainer.js'), 'utf8') : '';
    const keys = [...new Set((src.match(/'vc\.[A-Za-z0-9_.]+'/g) || []).map(s => s.slice(1, -1)))].concat('learn.mode.cases');
    const missing = keys.filter(k => (I18N.split(`'${k}'`).length - 1) !== 2);
    check('every vc.* string is in i18n.js twice (EN and PT)', keys.length > 20 && missing.length === 0, missing.join(', '));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
