/* The tutorial and the algorithm pages say things about the cube: that a
   case shows headlights on the left, that the Sune alone solves seven
   cases, that 1 solve in 54 is a given OLL. This checks each of them on
   the cube model, and that the published pages are the ones the build
   writes.

   Run: node scripts/test_learn_pages.js */
'use strict';

const fs = require('fs');
const path = require('path');
const Core = require('../zb-core.js');
const { CASES, PAGES, GROUPS, keysOf, caseName, sideKinds, angles, upPlaces, pairKey, stale, layerOf } = require('./build_learn_pages.js');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

/* ---- the pages ----------------------------------------------------- */

check('the pages are the ones the build writes (node scripts/build_learn_pages.js)', !stale().length, stale().join(', '));

const published = new Set(['', 'timer.html'].concat(...['.', 'guides', 'algorithms'].map(d => fs.readdirSync(path.join(ROOT, d))
    .filter(f => f.endsWith('.html')).map(f => path.join(d, f).replace(/(^|\/)index\.html$/, '$1')))));
for (const p of PAGES) {
    const html = read(p.file);
    const body = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    check(`${p.file}: one h1`, (body.match(/<h1>/g) || []).length === 1);
    check(`${p.file}: nothing left unfilled`, !/undefined|NaN|\{\{|\}\}|\$\{/.test(body));
    check(`${p.file}: reads without JavaScript`, !/<script/.test(body));
    const ids = [...body.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    check(`${p.file}: no id twice`, new Set(ids).size === ids.length);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
        if (href[0] === '#') check(`${p.file}: ${href} is on the page`, ids.includes(href.slice(1)));
        else if (/^\/(?!#)[^?]*(\.html|\/)$/.test(href)) check(`${p.file}: ${href} exists`, published.has(href.slice(1)));
    }
    for (const m of body.matchAll(/<svg [^>]*>/g)) check(`${p.file}: a drawing says what it shows`, /role="img" aria-label="[^"]{8,}"/.test(m[0]));
}

/* ---- the algorithms solve what is drawn ---------------------------- */

const after = alg => Core.apply(Core.caseState(alg), alg);
const top = ll => ll.top.every(c => c === 'Y');
const flush = ll => ['F', 'R', 'B', 'L'].every(f => new Set(ll.sides[f]).size === 1);
for (const c of Object.values(CASES.OLL)) check(`${c.name} turns the top yellow and keeps two layers`, top(Core.lastLayer(after(c.alg))) && Core.f2lSolved(after(c.alg)));
for (const c of Object.values(CASES.PLL)) check(`${c.name} solves the layer`, flush(Core.lastLayer(after(c.alg))) && Core.f2lSolved(after(c.alg)) && top(c.ll));
for (const c of Object.values(CASES.F2L)) for (const alg of [c.alg].concat(c.alts.slice(0, 2))) check(`${c.name}: ${alg} is an algorithm for it`, pairKey(alg) === c.key);

/* ---- every case is on its page once, and the odds add up ------------ */

for (const set of ['OLL', 'PLL', 'F2L']) {
    const listed = [].concat(...GROUPS[set].map(g => keysOf(set, g).map(k => caseName(set, k))));
    check(`${set}: every case in one group`, listed.length === new Set(listed).size && listed.slice().sort().join() === Object.keys(CASES[set]).sort().join());
}
const ways = (set, names) => names.reduce((n, k) => n + CASES[set][k].ways, 0);
check('the OLL cases and the skip are the 216 ways', ways('OLL', Object.keys(CASES.OLL)) === 215);
check('the PLL cases and the skip are the 72 ways', ways('PLL', Object.keys(CASES.PLL)) === 71);
check('OLL: half as common, as the page says', Object.values(CASES.OLL).filter(c => c.ways === 2).map(c => c.name.slice(4)).join() === '1,21,55,56,57' && CASES.OLL['OLL 20'].ways === 1);
check('PLL: E and Z 1 in 36, H and the N perms 1 in 72, the rest 1 in 18', Object.values(CASES.PLL).every(c => c.ways === ({ E: 2, Z: 2, H: 1, Na: 1, Nb: 1 }[c.name] || 4)));

/* ---- what the notes say ---------------------------------------------- */

const SIDE = { 'in front': 'F', 'at the back': 'B', 'on the left': 'L', 'on the right': 'R' };
const WHERE = '(?:in front|at the back|on the left|on the right)';
/** "bars on the left and on the right" → [['bar', 'L'], ['bar', 'R']] */
function claims(note) {
    const out = [];
    for (const m of note.matchAll(new RegExp(`\\b(headlights|bar|block)s? (${WHERE}(?:(?:, | and )${WHERE})*)`, 'gi'))) {
        for (const w of m[2].match(new RegExp(WHERE, 'g'))) out.push([m[1].toLowerCase(), SIDE[w]]);
    }
    return out;
}
const CORNER = { 'front left': 'FL', 'front right': 'FR', 'back left': 'BL', 'back right': 'BR' };
const EDGE = { 'in front': 'F', 'at the back': 'B', 'on the left': 'L', 'on the right': 'R' };
const NEXT = { front: { FL: 'F', FR: 'F' }, back: { BL: 'B', BR: 'B' }, left: { FL: 'L', BL: 'L' }, right: { FR: 'R', BR: 'R' } };
const CELL = { F: { FL: 0, F: 1, FR: 2 }, R: { FR: 0, R: 1, BR: 2 }, B: { BR: 0, B: 1, BL: 2 }, L: { BL: 0, L: 1, FL: 2 } };

let said = 0;
for (const g of GROUPS.OLL) for (const [k, note] of Object.entries(g.cases)) {
    const c = CASES.OLL['OLL ' + k];
    const yellow = f => c.ll.sides[f].map(x => (x === 'Y' ? 'Y' : '.')).join('');
    const real = { bar: [], headlights: [] };
    ['F', 'R', 'B', 'L'].forEach(f => { if (yellow(f) === 'YYY') real.bar.push(f); if (yellow(f) === 'Y.Y') real.headlights.push(f); });
    const told = claims(note);
    said += told.length;
    // Told all of them, or none of a kind it says is missing.
    for (const kind of ['bar', 'headlights']) {
        const t = told.filter(x => x[0] === kind).map(x => x[1]).sort().join('');
        if (t) check(`OLL ${k}: ${kind} where the note says`, t === real[kind].slice().sort().join(''), `${t} / ${real[kind]}`);
    }
    if (/\bno bar\b/i.test(note)) check(`OLL ${k}: has no bar`, !real.bar.length);
    if (!told.length && real.bar.length + real.headlights.length && !/^(19|29|30)$/.test(k)) check(`OLL ${k}: the note leaves out a bar or headlights`, false, JSON.stringify(real));
    const up = upPlaces(c.ll);
    const cornersUp = up.filter(p => p.length === 2);
    const named = [...note.matchAll(/corner up at the (front|back) (left|right)/gi)].map(m => CORNER[`${m[1]} ${m[2]}`]);
    if (named.length) check(`OLL ${k}: the corners up are the ones named`, named.every(p => cornersUp.includes(p)) && cornersUp.length === named.length, `${named} / ${cornersUp}`);
    if (/no corners up/i.test(note)) check(`OLL ${k}: no corners up`, !cornersUp.length);
    const two = /two (front|back|left|right) corners are up/i.exec(note);
    if (two) check(`OLL ${k}: the two ${two[1]} corners are up`, cornersUp.slice().sort().join() === Object.keys(NEXT[two[1]]).sort().join());
    const edges = new RegExp(`Edges up (${WHERE}) and (${WHERE})`).exec(note);
    if (edges) check(`OLL ${k}: the edges up are the ones named`, up.filter(p => p.length === 1).sort().join() === [EDGE[edges[1]], EDGE[edges[2]]].sort().join());
    const square = /square is at the (front|back) (left|right)/.exec(note);
    if (square) check(`OLL ${k}: the square is there`, [CORNER[`${square[1]} ${square[2]}`]].concat(CORNER[`${square[1]} ${square[2]}`].split('')).every(p => up.includes(p)));
    const loose = /(?:loose|other two) (?:corners|ones)(?: point)?(?: away from each other, one)? to the (front|back|left|right)(?: and| and one)? to the (front|back|left|right)/.exec(note);
    if (loose) {
        const down = Object.values(CORNER).filter(p => !cornersUp.includes(p));
        const at = f => down.filter(p => CELL[f][p] !== undefined && c.ll.sides[f][CELL[f][p]] === 'Y');
        const [a, b] = [loose[1], loose[2]].map(w => w[0].toUpperCase());
        check(`OLL ${k}: the loose corners point there`, at(a).length === 1 && at(b).length === 1 && at(a)[0] !== at(b)[0], loose[0]);
    }
    const points = /front right corner points to the (front|right)/.exec(note);
    if (points) { const f = points[1][0].toUpperCase(); check(`OLL ${k}: the front right corner points there`, c.ll.sides[f][CELL[f].FR] === 'Y'); }
    const atYou = /front (left|right) corner points at you/.exec(note);
    if (atYou) check(`OLL ${k}: that corner faces you`, c.ll.sides.F[atYou[1] === 'left' ? 0 : 2] === 'Y');
}
for (const g of GROUPS.PLL) for (const [k, note] of Object.entries(g.cases)) {
    const kinds = sideKinds(CASES.PLL[k].ll);
    const told = claims(note);
    said += told.length;
    for (const [kind, f] of told) check(`${k}: ${kind} on ${f}`, kinds[f].startsWith(kind), JSON.stringify(kinds));
    const count = kind => Object.values(kinds).filter(x => x.startsWith(kind)).length;
    if (/\bonly block\b|\bsingle block\b/.test(note)) check(`${k}: just one block`, count('block') === 1);
    if (/four blocks/i.test(note)) check(`${k}: four blocks at one end`, Object.values(kinds).every(x => x === (k === 'Na' ? 'block-right' : 'block-left')));
    if (/Headlights on all four sides/.test(note)) check(`${k}: headlights all round`, count('headlights') === 4);
}
check(`the notes make claims to check (${said})`, said >= 60);
const none = Object.values(CASES.PLL).filter(c => Object.values(sideKinds(c.ll)).every(x => x === 'none')).map(c => c.name).join();
check('E is the only PLL with nothing at all', none === 'E', none);
check('F is a bar and nothing else', Object.values(sideKinds(CASES.PLL.F.ll)).sort().join() === 'bar,none,none,none');
// Ends as you look straight at the side: the far end of the back from the left side is its left.
const G = { Ga: ['F', 'block-right'], Gb: ['R', 'block-right'], Gc: ['B', 'block-left'], Gd: ['R', 'block-left'] };
for (const k of Object.keys(G)) { const s = sideKinds(CASES.PLL[k].ll); check(`${k}: headlights left, its block where the note says`, s.L === 'headlights' && s[G[k][0]] === G[k][1]); }
check('Ua goes anticlockwise and Ub clockwise', CASES.PLL.Ua.go.F === 'R' && CASES.PLL.Ub.go.F === 'L');
const N = c => Object.keys(c.go);
check('edges only, corners only', GROUPS.PLL[0].id === 'edges' && ['Ua', 'Ub', 'H', 'Z'].every(k => N(CASES.PLL[k]).every(p => p.length === 1)) && ['Aa', 'Ab', 'E'].every(k => N(CASES.PLL[k]).every(p => p.length === 2)));
check('the G perms move three corners and three edges', Object.keys(G).every(k => N(CASES.PLL[k]).length === 6));
check('29 looks like 42 from above', upPlaces(CASES.OLL['OLL 29'].ll).join() === upPlaces(CASES.OLL['OLL 42'].ll).join());
check('30 looks like 41 turned round', angles(CASES.OLL['OLL 41'].ll).some(l => upPlaces(l).join() === upPlaces(CASES.OLL['OLL 30'].ll).join()));

// Two neighbouring sides are enough for any PLL.
const RING = ['G', 'O', 'B', 'R'];
const owner = {};
let clash = '';
for (const c of Object.values(CASES.PLL)) for (const l of angles(c.ll)) {
    const s = l.sides.F.concat(l.sides.R);
    const key = s.map(x => (RING.indexOf(x) - RING.indexOf(s[0]) + 4) % 4).join('');
    if (owner[key] && owner[key] !== c.name) clash += `${owner[key]}/${c.name} `;
    owner[key] = c.name;
}
check('two sides tell every PLL from the others', !clash, clash);

/* ---- 2-look ------------------------------------------------------------ */

const LINE = "F R U R' U' F'", ELL = "f R U R' U' f'", SUNE = "R U R' U R U2 R'";
const edgesUp = ll => upPlaces(ll).filter(p => p.length === 1).join('');
check('the line is held left to right', edgesUp(layerOf(LINE)) === 'LR');
check('the L is held in front and on the right', edgesUp(layerOf(ELL)) === 'RF');
check('the dot is the line and then the L', edgesUp(layerOf(`${LINE} ${ELL}`)) === '');
check('T has headlights on the left', sideKinds(CASES.PLL.T.ll).L === 'headlights');
/** How many times `alg` is needed, with any turn of the top before each. */
function rounds(start, alg, done) {
    let now = [Core.caseState(start)];
    for (let n = 0; n < 6; n++) {
        if (now.some(s => done(Core.lastLayer(s)))) return n;
        now = [].concat(...now.map(s => ['', 'U ', 'U2 ', "U' "].map(u => Core.apply(s.map(x => ({ p: x.p.slice(), n: x.n.slice(), c: x.c })), u + alg))));
    }
    return Infinity;
}
const sune = ['21', '22', '23', '24', '25', '26', '27'].map(k => rounds(CASES.OLL['OLL ' + k].alg, SUNE, top));
check('the Sune alone solves all seven, in up to three', Math.max(...sune) === 3, sune.join());
const solvedLayer = ll => angles(ll).some(l => top(l) && flush(l));
const ua = CASES.PLL.Ua.alg;
check('Ua twice is Ub, and two of them solve H and Z', ['Ub', 'H', 'Z'].every(k => rounds(CASES.PLL[k].alg, ua, solvedLayer) === 2));
const cornersOk = ll => ['F', 'R', 'B', 'L'].every(f => ll.sides[f][0] === ll.sides[f][2]);
const lights = ll => ['F', 'R', 'B', 'L'].filter(f => ll.sides[f][0] === ll.sides[f][2]).length;
const T = CASES.PLL.T.alg;
check('after a T perm from any side, the diagonal case has headlights', ['', 'U ', 'U2 ', "U' "].every(u => lights(Core.lastLayer(Core.apply(Core.caseState(CASES.PLL.Y.alg), u + T))) === 1));
check('and a second one finishes the corners', rounds(CASES.PLL.Y.alg, T, cornersOk) === 2);

/* ---- F2L ----------------------------------------------------------------- */

const F = n => CASES.F2L['F2L ' + n];
const num = n => +n.match(/\d+$/)[0];
for (let n = 5; n <= 15; n++) {
    const c = F(n), up = p => Object.keys(p.faces).find(k => p.faces[k] === 'up');
    const alike = up(c.pair.corner) === up(c.pair.edge);
    const end = c.alg.split(' ').slice(-3).join(' ');
    check(`F2L ${n}: ${alike ? 'same colour on top ends as 1 or 2' : 'different colours end as 3 or 4'}`, (alike ? ["R U' R'", "F' U F"] : ["F' U' F", "R U R'"]).includes(end), end);
}
check('F2L 16 ends with the insert of 3', F(16).alg.endsWith(F(3).alg));
for (const g of GROUPS.F2L) for (const k of keysOf('F2L', g)) {
    const { corner, edge } = F(k).pair, w = corner.faces.W;
    const ok = { basic: () => corner.y === 1 && edge.y === 1 && w !== 'up', side: () => corner.y === 1 && edge.y === 1 && w !== 'up', up: () => corner.y === 1 && edge.y === 1 && w === 'up',
        corner: () => corner.y === -1 && edge.y === 1 && (w === 'down') === (+k <= 26), edge: () => corner.y === 1 && edge.y === 0 && (edge.faces.G === 'front') === [32, 33, 34].includes(+k), both: () => corner.y === -1 && edge.y === 0 }[g.id]();
    check(`F2L ${k} belongs in "${g.title}"`, ok);
}
check('F2L: the edge touches the corner in 17, 18, 23 and 24 only', [17, 18, 19, 20, 21, 22, 23, 24].every(n => (F(n).pair.edge.x === 1 || F(n).pair.edge.z === 1) === [17, 18, 23, 24].includes(n)));
const twins = Object.values(CASES.F2L).filter(c => c.mirror);
check('F2L: mirrors go both ways', twins.every(c => !CASES.F2L[c.mirror].mirror || CASES.F2L[c.mirror].mirror === c.name));
check('F2L: 31, 32 and 41 are their own mirror, and no other', twins.filter(c => c.mirror === c.name).map(c => num(c.name)).join() === '31,32,41');
check('F2L: 19 pairs on the page', (read('algorithms/f2l.html').match(/\d+ with \d+/g) || []).length === 19);

if (fail) { console.error(`\n${fail} failed, ${pass} passed`); process.exit(1); }
console.log(`learn pages: ${pass} checks passed`);
