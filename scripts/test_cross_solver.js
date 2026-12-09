/* Tests the shortest cross (cross-solver.js).

   On 200 random scrambles, for every colour: each solution given, done
   on the cube after the scramble and the rotation, solves that cross
   on the bottom; it has exactly the length given; and no shorter one
   exists (checked by an independent search to one move fewer on a
   sample). No cross ever needs more than 8 turns, the known maximum.
   The rotations put each colour on the bottom. A solved cube's
   yellow cross needs nothing. Solutions do not repeat a face, nor
   list "D U" and "U D" both. Then the page.

   Run: node scripts/test_cross_solver.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'cross-solver.js'));
const M = require(path.join(ROOT, 'vcube-model.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
let seed = 2024;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function scramble(n) {
    const out = [];
    let last = '';
    while (out.length < n) {
        const f = 'URFDLB'[Math.floor(rnd() * 6)];
        if (f === last) continue;
        last = f;
        out.push(f + ['', "'", '2'][Math.floor(rnd() * 3)]);
    }
    return out.join(' ');
}
const cubeAfter = (...algs) => { const c = M.solved(); for (const a of algs) if (a) M.applyAlg(c, a); return c; };

/* ---- the rotations -------------------------------------------------- */
for (const colour of C.COLOURS) {
    const c = cubeAfter(C.ROTATION[colour]);
    check(`${colour}: the rotation puts it on the bottom`, M.colourAt(c, 'D', [0, -1, 0]) === colour, M.colourAt(c, 'D', [0, -1, 0]));
}
check('a solved cube: the yellow cross needs nothing', C.solve('').find(r => r.colour === 'yellow').length === 0);
check('...and the white one is there too, once turned over', C.solve('').find(r => r.colour === 'white').length === 0);

/* ---- every solution works, and is as long as said -------------------- */
let maxLen = 0, checked = 0, bad = [];
const scrambles = Array.from({ length: 200 }, () => scramble(22));
for (const scr of scrambles) {
    for (const r of C.solve(scr, { limit: 4 })) {
        maxLen = Math.max(maxLen, r.length);
        for (const sol of r.solutions) {
            checked++;
            const c = cubeAfter(scr, r.rotation, sol);
            const len = sol ? sol.split(' ').length : 0;
            if (!C.crossSolved(c, r.colour) || len !== r.length) bad.push(`${scr} / ${r.colour}: ${sol}`);
            const faces = sol.split(' ').map(m => m[0]);
            for (let i = 1; i < faces.length; i++) if (faces[i] === faces[i - 1]) bad.push(`repeats a face: ${sol}`);
        }
        if (!r.solutions.length) bad.push(`${scr} / ${r.colour}: no solution`);
    }
}
check(`${checked} solutions on 200 scrambles: each solves its cross, at its length`, bad.length === 0, bad.slice(0, 3).join(' || '));
check('no cross needs more than 8 turns', maxLen <= 8, maxLen);
check('the solutions come shortest first', C.solve(scrambles[0]).every((r, i, a) => i === 0 || a[i - 1].length <= r.length));

/* ---- nothing shorter exists (an independent search) ------------------ */
const MOVES = [];
'URFDLB'.split('').forEach(f => ['', "'", '2'].forEach(s => MOVES.push(f + s)));
function existsWithin(start, colour, depth) {
    // Depth-first over all sequences of up to `depth` moves.
    const seen = new Set();
    function go(cube, d, last) {
        if (C.crossSolved(cube, colour)) return true;
        if (d === 0) return false;
        for (const m of MOVES) {
            if (m[0] === last) continue;
            const c = JSON.parse(JSON.stringify(cube));
            M.applyMove(c, m);
            const k = JSON.stringify(c.pieces.map(p => p.pos.concat(p.orient.flat())));
            if (seen.has(k + d)) continue;
            seen.add(k + d);
            if (go(c, d - 1, m[0])) return true;
        }
        return false;
    }
    return go(start, depth, '');
}
let optimalOk = true, sampled = 0;
for (const scr of scrambles.slice(0, 6)) {
    for (const r of C.solve(scr, { colours: ['white', 'yellow'] })) {
        if (r.length > 5) continue;           // keep the brute force quick
        sampled++;
        const start = cubeAfter(scr, r.rotation);
        if (r.length > 0 && existsWithin(start, r.colour, r.length - 1)) optimalOk = false;
    }
}
check(`no shorter cross than the one given (independent search, ${sampled} cases)`, optimalOk && sampled > 0, sampled);

/* ---- U D and D U are one ----------------------------------------------- */
{
    const all = C.solve("U D R2", { colours: ['yellow'], limit: 50 })[0].solutions;
    check('opposite faces in one order only', !all.some(s => /D\S* U/.test(s) && all.includes(s.replace(/(D\S*) (U\S*)/, '$2 $1'))));
}

/* ---- the page -------------------------------------------------------- */
for (const page of ['index.html', 'timer.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    const iM = html.indexOf('src="vcube-model.js'), iC = html.indexOf('src="cross-solver.js');
    check(`${page}: the model before the solver`, iM > 0 && iC > iM);
    check(`${page}: the button and the panel`, html.includes('id="cs-btn-cross"') && html.includes('id="cs-cross"'));
}
const SRC = fs.readFileSync(path.join(ROOT, 'cross-solver.js'), 'utf8');
const TIMER = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
check('the timer says when the scramble changes', TIMER.includes("new CustomEvent('cs-scramble-changed'"));
const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
const keys = [...new Set((SRC.match(/T\('cross\.[\w.]+'/g) || []).map(k => k.slice(3, -1)).concat(C.COLOURS.map(c => 'cross.c.' + c), ['cross.btn', 'cross.tip']))];
for (const k of keys.filter(k => !k.endsWith('.'))) {
    const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
    check(`${k} in English and Portuguese`, n === 2, n);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
