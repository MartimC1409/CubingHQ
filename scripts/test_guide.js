/* Tests the beginner's guide (guide-data.js) against the cube model.

   The guide is for people who know nothing about the cube, so a picture
   that does not do what its text says, or a rule of thumb that is wrong
   ("3 times", "5 times", "the L becomes a line"), would teach the wrong
   thing. So:
     - every 3D picture: the alg finishes its goal, which was not done
       before it (and the picture it starts from is the case it shows);
     - every rule the text states is checked on the model, on many cubes
       where it is a general rule (steps 5 to 8);
     - the whole-cube turns are described the right way round (the PDF
       the guide is based on shows y backwards).

   Run: node scripts/test_guide.js */

'use strict';

const path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'vcube-model.js'));
const L = require(path.join(ROOT, 'vcube-learn.js'));
const G = require(path.join(ROOT, 'guide-data.js'));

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
const cube = alg => G.stateAt(alg);
const after = (setup, alg) => { const c = cube(setup); if (alg) M.applyAlg(c, alg); return c; };
const rep = (a, n) => Array(n).fill(a).join(' ');
const { S, RIGHT, LEFT, FRURUF, SUNE_U, CORNERS, TWIST } = G.ALGS;
const eq = (a, b) => a.join() === b.join();
const find = (c, cols) => c.pieces.find(p => p.stickers.length === cols.length && cols.every(x => p.stickers.some(s => s.colour === x)));
const dirOf = (p, colour) => M.stickerDirection(p, p.stickers.find(s => s.colour === colour));

// ---- every picture ------------------------------------------------------
for (const [id, d] of Object.entries(G.DEMOS)) {
    let ok = true;
    try { G.states(d); } catch (e) { ok = false; }
    check(`${id}: setup and alg parse`, ok);
    if (!ok) continue;
    const list = G.states(d);
    const end = list[list.length - 1];
    if (d.goal) {
        check(`${id}: ${d.goal} once the alg is done`, G.check(d.goal, end));
        if (d.alg) check(`${id}: ${d.goal} not done before`, !G.check(d.goal, list[0]));
    }
    if (d.from) check(`${id}: starts from ${d.from}`, G.check(d.from === 'pattern:' ? 'pattern:' : d.from, list[0]));
    check(`${id}: focus is a list of pieces`, G.focusIds(d).length > 0);
}

// The guide's way of holding the cube: yellow up, green in front, orange right.
const held = cube('z2');
check('hold: yellow on top', M.colourAt(held, 'U', [0, 1, 0]) === 'yellow');
check('hold: green in front', M.colourAt(held, 'F', [0, 0, 1]) === 'green');
check('hold: orange on the right', M.colourAt(held, 'R', [1, 0, 0]) === 'orange');
// Step 2 is held white up, blue in front, orange on the right.
const held2 = cube('y2');
check('step 2 hold: white up, blue front, orange right',
    M.colourAt(held2, 'U', [0, 1, 0]) === 'white' && M.colourAt(held2, 'F', [0, 0, 1]) === 'blue' && M.colourAt(held2, 'R', [1, 0, 0]) === 'orange');

// ---- the daisy cases are the cases the text describes --------------------
{
    let c = cube(G.DEMOS['d-1'].setup);
    let p = find(c, ['white', 'orange']);
    check('daisy 1: white-orange edge front right, white facing front', eq(p.pos, [1, 0, 1]) && eq(dirOf(p, 'white'), [0, 0, 1]));
    c = cube(G.DEMOS['d-2'].setup);
    p = find(c, ['white', 'green']);
    check('daisy 2: white-green edge front right, white facing right', eq(p.pos, [1, 0, 1]) && eq(dirOf(p, 'white'), [1, 0, 0]));
    c = cube(G.DEMOS['d-3'].setup);
    p = c.pieces.find(q => eq(q.pos, [0, 1, 1]));
    check('daisy 3: a white edge on top in front, white facing front', p.stickers.some(s => s.colour === 'white') && eq(dirOf(p, 'white'), [0, 0, 1]));
    c = cube(G.DEMOS['d-4'].setup);
    p = find(c, ['white', 'green']);
    const above = c.pieces.find(q => eq(q.pos, [0, 1, 1]));
    check('daisy 4: white edge at the bottom, white down, a white edge above it',
        eq(p.pos, [0, -1, 1]) && eq(dirOf(p, 'white'), [0, -1, 0]) && above.stickers.some(s => s.colour === 'white'));
}
// Step 2: the blue edge starts under the orange centre and D' takes it under blue.
{
    const c = cube(G.DEMOS['c-one'].setup);
    const p = find(c, ['white', 'blue']);
    check('cross: white-blue edge under the orange centre, white down', eq(p.pos, [1, -1, 0]) && eq(dirOf(p, 'white'), [0, -1, 0]));
    M.applyAlg(c, "D'");
    check("cross: after D' it is under the blue centre", eq(find(c, ['white', 'blue']).pos, [0, -1, 1]));
}

// ---- step 3: how many times, by where the white faces ---------------------
{
    const want = { 1: [1, 0, 0], 3: [0, 1, 0], 5: [0, 0, 1] };
    for (const n of [1, 3, 5]) {
        const c = cube(`z2 ${M.invert(rep(S, n))}`);
        const p = find(c, ['white', 'green', 'orange']);
        check(`first layer: ${n} times when white faces ${want[n]}`, eq(p.pos, [1, 1, 1]) && eq(dirOf(p, 'white'), want[n]));
        M.applyAlg(c, rep(S, n));
        check(`first layer: ${n} times finishes it`, L.done('corners', c));
    }
    // Stuck corner: one R U R' U' brings it to the top.
    for (const k of [2, 4]) {
        const c = cube(`z2 ${rep(S, k)}`);
        M.applyAlg(c, S);
        check(`first layer: a stuck corner comes up after one R U R' U' (${k})`, eq(find(c, ['white', 'green', 'orange']).pos, [1, 1, 1]));
    }
}

// ---- general rules, on many last layers ------------------------------------
const LL = [FRURUF, SUNE_U, CORNERS, 'U', "U'", 'U2', "R U2 R' U' R U' R'", "F U R U' R' F'", "R U R' U' R' F R F'", "r U R' U' r' F R F'"];
function randomLL(rnd, pool) {
    const n = 1 + Math.floor(rnd() * 7), seq = [];
    for (let i = 0; i < n; i++) seq.push(pool[Math.floor(rnd() * pool.length)]);
    return 'z2 ' + seq.join(' ');
}
{
    // Step 5: line → cross, L (back left) → line, dot → L. Always from F R U R' U' F'.
    const rnd = rngFrom(51);
    const seen = {};
    for (let i = 0; i < 3000; i++) {
        const s = randomLL(rnd, LL);
        const c = cube(s);
        const from = G.yellowPattern(c);
        M.applyAlg(c, FRURUF);
        (seen[from] = seen[from] || new Set()).add(G.yellowPattern(c));
    }
    check('yellow cross: a horizontal line becomes the cross', seen.RL && [...seen.RL].join() === 'BRFL');
    check('yellow cross: an L at back left becomes a horizontal line', seen.BL && [...seen.BL].join() === 'RL');
    check('yellow cross: a dot becomes an L', seen[''] && [...seen['']].every(p => p.length === 2 && p !== 'RL' && p !== 'BF'));
}
{
    // Step 6: turning the top always gets at least two edges matched; with
    // two side by side at back and right, the sequence matches all four.
    const rnd = rngFrom(61);
    const pool = [SUNE_U, CORNERS, 'U', "U'", 'U2', "R U2 R' U' R U' R'"];
    let atLeastTwo = true, adjOk = true, tested = 0;
    for (let i = 0; i < 2000; i++) {
        const s = randomLL(rnd, pool);
        if (!L.done('ycross', cube(s))) continue;
        tested++;
        const best = Math.max(...['', 'U', 'U2', "U'"].map(u => G.matchedEdges(after(s, u)).length));
        if (best < 2) atLeastTwo = false;
        for (const u of ['', 'U', 'U2', "U'"]) for (const y of ['', 'y', 'y2', "y'"]) {
            const t = after(s, [u, y].filter(Boolean).join(' '));
            if (G.matchedEdges(t) !== 'BR') continue;
            M.applyAlg(t, SUNE_U);
            if (!L.done('yedges', t)) adjOk = false;
        }
    }
    check('yellow edges: tested many cubes', tested > 500, String(tested));
    check('yellow edges: always at least two matched after turning the top', atLeastTwo);
    check('yellow edges: back and right matched → one sequence matches all four', adjOk);
}
{
    // Step 7: the corner at front right stays; with one in place, at most two
    // sequences; with none, one sequence gives one in place.
    const CP = [[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]];
    const centreAt = (c, pos) => c.pieces.find(p => eq(p.pos, pos)).stickers[0].colour;
    const inPlace = c => CP.filter(pos => {
        const p = c.pieces.find(q => eq(q.pos, pos));
        const cols = p.stickers.map(s => s.colour).sort().join();
        return cols === [[pos[0], 0, 0], [0, pos[1], 0], [0, 0, pos[2]]].map(q => centreAt(c, q)).sort().join();
    });
    const rnd = rngFrom(71);
    const pool = [CORNERS, SUNE_U, 'U2', "R' F R' B2 R F' R' B2 R2"];
    let ok = true, tested = 0, neverTwoOrThree = true;
    for (let i = 0; i < 2000; i++) {
        let s = randomLL(rnd, pool);
        const u = ['', 'U', 'U2', "U'"].find(x => L.done('yedges', after(s, x)));
        if (u === undefined) continue;
        if (u) s += ' ' + u;
        let c = cube(s);
        tested++;
        const n0 = inPlace(c).length;
        if (n0 === 2 || n0 === 3) neverTwoOrThree = false;
        let algs = 0;
        while (inPlace(c).length < 4 && algs < 4) {
            if (inPlace(c).length) {
                // Hold the cube so a corner in place is at front right.
                const turned = r => { const t = JSON.parse(JSON.stringify(c)); if (r) M.applyAlg(t, r); return t; };
                const y = ['', 'y', 'y2', "y'"].find(r => inPlace(turned(r)).some(pos => eq(pos, [1, 1, 1])));
                if (y) M.applyAlg(c, y);
            }
            const keep = c.pieces.find(p => eq(p.pos, [1, 1, 1])).id;
            M.applyAlg(c, CORNERS);
            if (n0 && !eq(c.pieces.find(p => p.id === keep).pos, [1, 1, 1])) ok = false;
            if (!L.done('yedges', c)) ok = false;
            algs++;
        }
        if (!L.done('yplace', c) || algs > (n0 ? 2 : 3)) ok = false;
    }
    check('yellow corners: tested many cubes', tested > 300, String(tested));
    check('yellow corners: never two or three in place', neverTwoOrThree);
    check('yellow corners: the procedure places all four and keeps the edges', ok);
}
{
    // Step 8: 2 times for yellow on the right, 4 for yellow in front; then D.
    const twistedAt = c => { const p = c.pieces.find(q => eq(q.pos, [1, -1, 1])); return dirOf(p, 'yellow'); };
    const r = cube(rep(S, 4));
    check('turn corners: yellow on the right needs 2', eq(twistedAt(r), [1, 0, 0]) && M.isSolved(after(rep(S, 4), rep(S, 2))));
    const f = cube(rep(S, 2));
    check('turn corners: yellow in front needs 4', eq(twistedAt(f), [0, 0, 1]) && M.isSolved(after(rep(S, 2), rep(S, 4))));
    const rnd = rngFrom(81);
    const Ds = ['', 'D', 'D2', "D'"];
    const undo = x => (x === "D'" ? 'D' : x === 'D' ? "D'" : x);
    let ok = true, counts = new Set(), tested = 0;
    for (let i = 0; i < 2000; i++) {
        const parts = [];
        const k = 1 + Math.floor(rnd() * 3);
        for (let j = 0; j < k; j++) {
            const a = Ds[Math.floor(rnd() * 4)], b = Ds[1 + Math.floor(rnd() * 3)];
            parts.push([a, rep(S, 2), b, rep(S, 4), undo(b), undo(a)].filter(Boolean).join(' '));
        }
        parts.push(Ds[Math.floor(rnd() * 4)]);
        const c = cube(parts.filter(Boolean).join(' '));
        if (!L.done('yplace', c)) continue;      // only cubes this step starts from
        tested++;
        for (let corner = 0; corner < 4; corner++) {
            // Follow this corner: it leaves the bottom during the sequence.
            const id = c.pieces.find(q => eq(q.pos, [1, -1, 1])).id;
            const down = () => { const p = c.pieces.find(q => q.id === id); return eq(p.pos, [1, -1, 1]) && eq(dirOf(p, 'yellow'), [0, -1, 0]); };
            let n = 0;
            while (!down() && n < 6) { M.applyAlg(c, S); n++; }
            counts.add(n);
            if (corner < 3) M.applyAlg(c, 'D');
        }
        let d = 0;
        while (!M.isSolved(c) && d < 4) { M.applyAlg(c, 'D'); d++; }
        if (!M.isSolved(c)) ok = false;
    }
    check('turn corners: tested many cubes', tested > 100, String(tested));
    check('turn corners: always 0, 2 or 4 times', [...counts].every(n => n === 0 || n === 2 || n === 4), [...counts].join());
    check('turn corners: the cube is solved at the end', ok);
    check("turn corners: the PDF's example solves", M.isSolved(after(M.invert(TWIST), TWIST)));
}

// ---- the second layer: both sequences insert, whatever the top looks like --
{
    const rnd = rngFrom(41);
    let ok = true;
    for (let i = 0; i < 200; i++) {
        const top = randomLL(rnd, [SUNE_U, CORNERS, 'U', "U'"]).slice(3);
        const r = cube(`z2 ${M.invert(RIGHT)} ${top}`);
        const l = cube(`z2 ${M.invert(LEFT)} ${top}`);
        // Bring the edge back to the front with U (the top was mixed after).
        const fix = (c, alg) => ['', 'U', 'U2', "U'"].some(u => { const t = JSON.parse(JSON.stringify(c)); if (u) M.applyAlg(t, u); M.applyAlg(t, alg); return L.done('middle', t); });
        if (!fix(r, RIGHT) || !fix(l, LEFT)) ok = false;
    }
    check('second layer: right and left sequences insert the edge', ok);
}

// ---- whole-cube turns: which way --------------------------------------------
{
    // x: the front goes up. y: the right comes to the front (the front goes
    // left). z: the top goes right.
    const c = cube('');
    const front = M.colourAt(c, 'F', [0, 0, 1]), right = M.colourAt(c, 'R', [1, 0, 0]), top = M.colourAt(c, 'U', [0, 1, 0]);
    check('x: the front goes up', M.colourAt(after('', 'x'), 'U', [0, 1, 0]) === front);
    check('y: the right comes to the front', M.colourAt(after('', 'y'), 'F', [0, 0, 1]) === right);
    check('y: the front goes to the left', M.colourAt(after('', 'y'), 'L', [-1, 0, 0]) === front);
    check('z: the top goes right', M.colourAt(after('', 'z'), 'R', [1, 0, 0]) === top);
    // R turns the right column up (the front sticker goes to the top), L down.
    check('R: the front-right column goes up', M.colourAt(after('', 'R'), 'U', [1, 1, 1]) === front);
    check('L: the front-left column goes down', M.colourAt(after('', 'L'), 'D', [-1, -1, 1]) === front);
}

// ---- moves for the explorers parse ------------------------------------------
for (const g of G.MOVE_GROUPS.concat(G.ROTATIONS)) for (const m of g) check(`move ${m} parses`, !!M.parseMove(m));
for (const row of G.SUMMARY) check(`summary ${row.demo} is a picture`, !!G.DEMOS[row.demo]);

// ---- every text the page uses exists in English and in Portuguese ------------
{
    const fs = require('fs');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const split = I18N.indexOf('\n        pt: {');
    const keysIn = block => new Set([...block.matchAll(/^\s+'([^']+)':/gm)].map(m => m[1]));
    const EN = keysIn(I18N.slice(0, split)), PT = keysIn(I18N.slice(split));
    const used = new Set();
    for (const f of ['guide.js', 'guide-cube.js', 'index.html']) {
        const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
        for (const m of src.matchAll(/['"](tut\.[A-Za-z0-9.]+)['"]/g)) used.add(m[1]);
    }
    // Keys built from parts.
    global.window = undefined;
    const vm = require('vm');
    const sandbox = { window: { GuideData: G, GuideCube: {}, AppI18N: null }, document: { addEventListener() {} } };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'guide.js'), 'utf8'), sandbox);
    const CONTENT = sandbox.window.Guide.CONTENT;
    CONTENT.forEach(s => used.add(`tut.toc.${s.id}`));
    G.SUMMARY.forEach((r, i) => { used.add(`tut.sum.${i}`); used.add(`tut.sum.${i}.sub`); });
    'RLUDFB'.split('').forEach(f => { used.add('tut.tbl.l' + f); used.add('tut.tbl.m' + f); used.add('tut.face.' + f); });
    'xyz'.split('').forEach(f => used.add('tut.face.' + f));
    ['dot', 'l', 'line', 'cross'].forEach(p => used.add('tut.pat.' + p));
    (function walk(o) {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === 'object') return Object.values(o).forEach(walk);
        if (typeof o === 'string' && /^tut\./.test(o)) used.add(o);
    })(CONTENT);
    check('found the texts the guide uses', used.size > 150, String(used.size));
    for (const k of used) {
        if (/\.$/.test(k) || k === 'tut.tbl.l' || k === 'tut.tbl.m') continue;      // prefixes, completed in code
        check(`${k} in English`, EN.has(k));
        check(`${k} in Portuguese`, PT.has(k));
    }
    check('nav.tutorial in both', EN.has('nav.tutorial') && PT.has('nav.tutorial'));
    // A {{...}} in a text must be moves.
    for (const block of [I18N.slice(0, split), I18N.slice(split)]) {
        for (const m of block.matchAll(/'(tut\.[^']+)': "((?:[^"\\]|\\.)*)"/g)) {
            for (const a of m[2].matchAll(/\{\{([^}]+)\}\}/g)) {
                let ok = true;
                try { M.parseAlg(a[1]); } catch (e) { ok = false; }
                check(`${m[1]}: {{${a[1]}}} are moves`, ok);
            }
        }
    }
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
