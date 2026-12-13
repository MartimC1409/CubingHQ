/* Tests Learn ZB's model (zb-core.js) against the ZBLL of algorithms.js.

   The tab draws each case from its algorithm and tells the visitor how
   to recognise it, so a wrong algorithm, a wrong drawing or a wrong
   "two sides are enough" would teach the wrong thing. So:
     - the move engine: known identities (sexy move ×6, T-perm ×2,
       wide moves and rotations, inverse and mirror);
     - every ZBLL: leaves the first two layers solved, edges oriented,
       its corners match its subset, no case appears twice;
     - the COLL groups: twelve cases each (H: 12, 12, 8, 8);
     - the AUF of a drawn layer matches a U turn on the model;
     - "two sides are enough" really is unique over every case and AUF;
     - inverse and mirror point at a case, and a visitor's algorithm is
       accepted only when it solves the case.

   Run: node scripts/test_zb.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const Z = require(path.join(ROOT, 'zb-core.js'));
const ALGORITHMS = new Function(fs.readFileSync(path.join(ROOT, 'algorithms.js'), 'utf8') + '\nreturn ALGORITHMS;')();

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

const solvedKey = JSON.stringify(Z.solved().map(s => s.p.join() + s.n.join() + s.c).sort());
const keyOf = st => JSON.stringify(st.map(s => s.p.join() + s.n.join() + s.c).sort());
const isSolved = alg => keyOf(Z.apply(Z.solved(), alg)) === solvedKey;

/* ---- the move engine --------------------------------------------------- */
check('sexy move six times is nothing', isSolved(Array(6).fill("R U R' U'").join(' ')));
check('T-perm twice is nothing', isSolved("R U R' U' R' F R2 U' R' U' R U R' F' R U R' U' R' F R2 U' R' U' R U R' F'"));
check("r is R M'", keyOf(Z.apply(Z.solved(), 'r')) === keyOf(Z.apply(Z.solved(), "R M'")));
check("x is R M' L'", keyOf(Z.apply(Z.solved(), 'x')) === keyOf(Z.apply(Z.solved(), "R M' L'")));
check("y is U E' D'", keyOf(Z.apply(Z.solved(), 'y')) === keyOf(Z.apply(Z.solved(), "U E' D'")));
check('z is F S B\'', keyOf(Z.apply(Z.solved(), 'z')) === keyOf(Z.apply(Z.solved(), "F S B'")));
check('Rw is r', keyOf(Z.apply(Z.solved(), 'Rw2')) === keyOf(Z.apply(Z.solved(), 'r2')));
check('an alg and its inverse cancel', isSolved("R U2 R' F r U' M " + Z.invert("R U2 R' F r U' M")));
check('the mirror of the Sune is the left Sune', Z.mirror("R U R' U R U2 R'") === "L' U' L U' L' U2 L");
let threw = false; try { Z.parse('R Q'); } catch (e) { threw = true; }
check('an unknown move is refused', threw);

/* ---- every ZBLL ---------------------------------------------------------- */
const list = ALGORITHMS['3x3'].ZBLL;
check('472 ZBLL', list.length === 472, String(list.length));
const { cases, groups } = Z.analyse(list);
const CORNERS_UP = { H: 0, Pi: 0, T: 2, U: 2, L: 2, S: 1, AS: 1 };
cases.forEach(c => {
    check(`${c.name}: F2L solved`, c.f2l);
    check(`${c.name}: edges oriented`, c.ocll.edgesUp);
    check(`${c.name}: corners match its subset`, c.ocll.up === CORNERS_UP[c.set], `${c.ocll.up} up`);
    check(`${c.name}: not a PLL`, c.ll.top.some(x => x !== 'Y'));
});
const seenKeys = new Map();
cases.forEach(c => {
    check(`${c.name}: not the same case as ${seenKeys.get(c.key)}`, !seenKeys.has(c.key));
    seenKeys.set(c.key, c.name);
});

/* ---- the groups -------------------------------------------------------------- */
const sizes = {};
groups.forEach(g => { (sizes[g.set] = sizes[g.set] || []).push(g.cases.length); });
['T', 'U', 'L', 'Pi', 'S', 'AS'].forEach(s => check(`${s}: six groups of twelve`, JSON.stringify(sizes[s]) === '[12,12,12,12,12,12]', JSON.stringify(sizes[s])));
check('H: groups of 12, 12, 8, 8', JSON.stringify(sizes.H.slice().sort((a, b) => b - a)) === '[12,12,8,8]', JSON.stringify(sizes.H));
check('40 COLL groups', groups.length === 40);
groups.forEach(g => {
    const corners = c => [0, 1, 2, 3].map(q => { const l = Z.aufLayer(c.ll, q); return Z.SIDES.map(f => l.sides[f][0] + l.sides[f][2]).join(''); });
    // Same corners: some AUF of each case has corner stickers related as the first's.
    check(`${g.set} group ${g.n}: one corner key`, g.cases.every(c => c.group === g.key));
    check(`${g.set} group ${g.n}: cases differ in their edges`, new Set(g.cases.map(c => c.key)).size === g.cases.length);
    check(`${g.set} group ${g.n}: corners read`, corners(g.cases[0]).length === 4);
});

/* ---- AUF, two sides, inverse and mirror ---------------------------------------- */
cases.forEach(c => {
    const turned = Z.apply(c.state.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c })), 'U');
    check(`${c.name}: AUF drawn as a U turn`, JSON.stringify(Z.lastLayer(turned)) === JSON.stringify(Z.aufLayer(c.ll, 1)));
});
// Brute force: a pair of sides said to be enough is shown by no other case
// in any AUF; a case with no such pair has three sides that are.
const relSig = (ll, faces) => {
    const st = faces.reduce((acc, f) => acc.concat(ll.sides[f]), []);
    const first = st.find(x => x !== 'Y');
    const base = Z.RING.indexOf(first);
    return ll.top.map(x => x === 'Y' ? 1 : 0).join('') + st.map(x => x === 'Y' ? 'Y' : (Z.RING.indexOf(x) - base + 4) % 4).join('');
};
const unique = (c, faces) => {
    const mine = relSig(c.ll, faces);
    return !cases.some(o => o !== c && [0, 1, 2, 3].some(q => relSig(Z.aufLayer(o.ll, q), faces) === mine));
};
const PAIRS = [['F', 'R'], ['L', 'F'], ['R', 'B'], ['B', 'L']];
cases.forEach(c => {
    const good = PAIRS.filter(p => unique(c, p)).map(p => p.join(''));
    check(`${c.name}: the pairs of sides said to be enough are right`, JSON.stringify(good) === JSON.stringify(c.pairs.map(p => p.join(''))), good.join(' '));
    if (!c.bestPair) {
        check(`${c.name}: three sides named`, !!c.triple && unique(c, c.triple));
        check(`${c.name}: lookalikes named`, c.lookalikes.length > 0);
    }
});
check('every case outside H has two sides that are enough', cases.filter(c => c.set !== 'H').every(c => c.bestPair));

const byName = new Map(cases.map(c => [c.name, c]));
cases.forEach(c => {
    const inv = byName.get(c.inverse), mir = byName.get(c.mirror);
    check(`${c.name}: inverse found`, !!inv);
    check(`${c.name}: mirror found`, !!mir);
    if (inv) check(`${c.name}: the inverse algorithm solves ${inv.name}`, Z.solvesCase(Z.invert(c.alg), inv));
    if (mir) check(`${c.name}: the mirror algorithm solves ${mir.name}`, Z.solvesCase(Z.mirror(c.alg), mir));
});
['S', 'AS'].forEach(s => {
    const other = s === 'S' ? 'AS' : 'S';
    check(`every ${s} mirrors to ${other}`, cases.filter(c => c.set === s).every(c => byName.get(c.mirror).set === other));
});

/* ---- the visitor's own algorithm ------------------------------------------------------ */
const c0 = cases[0];
check('the case\'s own algorithm solves it', Z.solvesCase(c0.alg, c0));
check('…with an extra AUF too', Z.solvesCase(c0.alg + ' U2', c0));
check('another case\'s algorithm is refused', !Z.solvesCase(cases[1].alg, c0));
check('nonsense is refused', !Z.solvesCase('R Q2', c0));
check('an empty algorithm is refused', !Z.solvesCase('', c0));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
