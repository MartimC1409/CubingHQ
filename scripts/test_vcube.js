/* Tests the virtual cube's model (vcube-model.js).

   The model is the whole game logic: if a move turns the wrong way or a
   piece lands in the wrong place, the cube on screen is wrong and "solved"
   never comes. So these checks use identities every cuber knows — a move
   four times is nothing, the sexy move six times is nothing, a T-perm
   twice is nothing but once is not — plus where specific stickers go.

   Checked against cubing.js once, when written (Dec 2026): for 300 random
   algorithms with face, wide and slice moves and rotations, the number of
   repetitions that solves the cube is the same in both.

   Run: node scripts/test_vcube.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'vcube-model.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
const after = alg => M.applyAlg(M.solved(), alg);
const solvedBy = alg => M.isSolved(after(alg));
const times = (alg, n) => Array(n).fill(alg).join(' ');

/* ---- the solved cube ---- */
{
    const c = M.solved();
    check('26 pieces', c.pieces.length === 26);
    check('54 stickers', c.pieces.reduce((n, p) => n + p.stickers.length, 0) === 54);
    check('a new cube is solved', M.isSolved(c));
    check('white on top, green in front', M.colourAt(c, 'U', [0, 1, 0]) === 'white' && M.colourAt(c, 'F', [0, 0, 1]) === 'green');
    check('red on the right', M.colourAt(c, 'R', [1, 0, 0]) === 'red');
}

/* ---- every move, four times, is nothing; once is something ---- */
for (const m of ['R', 'L', 'U', 'D', 'F', 'B', 'M', 'E', 'S', 'r', 'l', 'u', 'd', 'f', 'b', 'Rw', 'Uw', 'Fw']) {
    check(`${m} x4 = solved`, solvedBy(times(m, 4)));
    check(`${m} once is not solved`, !solvedBy(m));
    check(`${m} ${m}' = solved`, solvedBy(`${m} ${m}'`));
    check(`${m}2 = ${m} ${m}`, JSON.stringify(after(`${m}2`).pieces.map(p => p.pos)) === JSON.stringify(after(`${m} ${m}`).pieces.map(p => p.pos)));
}
for (const r of ['x', 'y', 'z', "x'", 'y2']) check(`a rotation (${r}) leaves the cube solved`, solvedBy(r));

/* ---- which way the faces turn ---- */
{
    // R: the front of the right layer goes up.
    check('R takes the front-right column to the top', M.colourAt(after('R'), 'U', [1, 1, 0]) === 'green');
    check("R' takes it down", M.colourAt(after("R'"), 'D', [1, -1, 0]) === 'green');
    // U: the front of the top layer goes left.
    check('U takes the front of the top layer to the left', M.colourAt(after('U'), 'L', [-1, 1, 0]) === 'green');
    // F: the top of the front layer goes right.
    check('F takes the top of the front layer to the right', M.colourAt(after('F'), 'R', [1, 0, 1]) === 'white');
    // L follows... the top of the left layer goes to the front.
    check('L takes the top of the left layer to the front', M.colourAt(after('L'), 'F', [-1, 0, 1]) === 'white');
    check('D takes the front of the bottom layer to the right', M.colourAt(after('D'), 'R', [1, -1, 0]) === 'green');
    check('B takes the top of the back layer to the left', M.colourAt(after('B'), 'L', [-1, 0, -1]) === 'white');
    // Slices follow their faces: M like L, E like D, S like F.
    check('M moves like L', M.colourAt(after('M'), 'F', [0, 0, 1]) === 'white');
    check('E moves like D', M.colourAt(after('E'), 'R', [1, 0, 0]) === 'green');
    check('S moves like F', M.colourAt(after('S'), 'R', [1, 0, 0]) === 'white');
    // Rotations follow R, U, F.
    check('x turns the cube like R', M.colourAt(after('x'), 'U', [0, 1, 0]) === 'green');
    check('y turns the cube like U', M.colourAt(after('y'), 'F', [0, 0, 1]) === 'red');
    check('z turns the cube like F', M.colourAt(after('z'), 'R', [1, 0, 0]) === 'white');
    check('r = R M\'', JSON.stringify(after('r').pieces) === JSON.stringify(after("R M'").pieces));
    check('x = R M\' L\'', JSON.stringify(after('x').pieces) === JSON.stringify(after("R M' L'").pieces));
}

/* ---- identities ---- */
{
    check('sexy move x6 = solved', solvedBy(times("R U R' U'", 6)));
    check('...x5 is not', !solvedBy(times("R U R' U'", 5)));
    const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
    check('T-perm is not solved', !solvedBy(T));
    check('T-perm twice = solved', solvedBy(`${T} ${T}`));
    const H = 'M2 U M2 U2 M2 U M2';
    check('H-perm (slices) twice = solved', solvedBy(`${H} ${H}`) && !solvedBy(H));
    const Ua = "M2 U M U2 M' U M2";
    check('Ua-perm (slices) x3 = solved', solvedBy(times(Ua, 3)) && !solvedBy(Ua));
    const superflip = "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2";
    check('superflip is not solved, twice is', !solvedBy(superflip) && solvedBy(`${superflip} ${superflip}`));
    check('an algorithm then its inverse = solved', solvedBy(`${T} ${M.invert(T)}`));
    check('a rotation in the middle does not matter', solvedBy("R U R' U' y R' F R F' y' x x'") === solvedBy("R U R' U' y R' F R F' y'"));
    check('a scramble solved by its inverse, held another way up', solvedBy(`${superflip} ${M.invert(superflip)} x y2`));
}

/* ---- notation ---- */
{
    check("parses R, U', F2, F2', Rw, x", ['R', "U'", 'F2', "F2'", 'Rw', 'x'].every(t => M.parseMove(t)));
    check('refuses words, Mw and 3x3-only junk', ['Q', 'Mw', 'R3', '', '2R'].every(t => !M.parseMove(t)));
    let threw = false;
    try { M.parseAlg('R U banana'); } catch (e) { threw = true; }
    check('an algorithm with a non-move throws', threw);
    check('parentheses are ignored', solvedBy("(R U R' U') (R U R' U') (R U R' U') (R U R' U') (R U R' U') (R U R' U')"));
    check("inverse of R U2 F' is F U2 R'", M.invert("R U2 F'") === "F U2 R'");
}

/* ---- naming a dragged turn ---- */
{
    check('the right layer anticlockwise is R\'', M.moveFor(0, 1, 1) === "R'");
    check('...clockwise is R', M.moveFor(0, 1, -1) === 'R');
    check('the left layer, +90° about x, is L', M.moveFor(0, -1, 1) === 'L');
    check('the middle of x, +90°, is M', M.moveFor(0, 0, 1) === 'M');
    check('the top, -90° about y, is U', M.moveFor(1, 1, -1) === 'U');
    check('the equator, +90°, is E', M.moveFor(1, 0, 1) === 'E');
    check('the front, -90° about z, is F', M.moveFor(2, 1, -1) === 'F');
    check('the standing slice, -90°, is S', M.moveFor(2, 0, -1) === 'S');
    check('the back, +90°, is B', M.moveFor(2, -1, 1) === 'B');
    // Every name it gives turns the layer it was asked to.
    let ok = true;
    for (let axis = 0; axis < 3; axis++) for (const layer of [-1, 0, 1]) for (const sign of [-1, 1]) {
        const mv = M.parseMove(M.moveFor(axis, layer, sign));
        if (!mv || mv.axis !== axis || mv.layers.length !== 1 || mv.layers[0] !== layer || mv.q !== sign) ok = false;
    }
    check('every dragged turn names the layer and direction it was', ok);
}

/* ---- the page ---- */
{
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const iModel = INDEX.indexOf('src="vcube-model.js');
    const iView = INDEX.indexOf('src="vcube.js');
    check('index.html loads the model, then the view', iModel > 0 && iView > iModel);
    check('the view exists', INDEX.includes('id="vcube-view"'));
    check('#vcube is routed by app.js', /'#vcube': 'vcube'/.test(APP) && /'vcube': '#vcube'/.test(APP));
    check('...and by the boot router', /'#vcube': 'vcube'/.test(INDEX));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
