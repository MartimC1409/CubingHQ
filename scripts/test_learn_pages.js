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
const { CASES, PAGES, GROUPS, keysOf, caseName, sideKinds, angles, upPlaces, pairKey, stale, layerOf, h, order, reach, BROKEN, LUCK } = require('./build_learn_pages.js');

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
        else if (/^\/(?!#)[^?]*(\.html|\/)(#.+)?$/.test(href)) {
            const [to, part] = href.slice(1).split('#');
            check(`${p.file}: ${href} exists`, published.has(to) && (!part || read(to.replace(/(^|\/)$/, '$1index.html')).includes(` id="${part}"`)));
        }
    }
    for (const m of body.matchAll(/<svg [^>]*>/g)) check(`${p.file}: a drawing says what it shows`, /role="img" aria-label="[^"]{8,}"/.test(m[0]));
}

/* ---- every article is signed and dated ------------------------------ */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = d => { const [n, month, year] = d.split(' '); return `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${n.padStart(2, '0')}`; };
const ARTICLES = [].concat(...['guides', 'algorithms'].map(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.html')).map(f => `${d}/${f}`))).filter(f => f !== 'guides/index.html');
check('ten guides and five algorithm pages', ARTICLES.length >= 15);
for (const f of ARTICLES) {
    const html = read(f);
    const line = /<p class="page-meta">By <a href="\/about\.html#author" rel="author">([^<]+)<\/a> · [^<]*published (\d+ \w+ \d{4})(?: · updated (\d+ \w+ \d{4}))?<\/p>/.exec(html);
    check(`${f}: says who wrote it and when`, line);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    check(`${f}: tells search engines once`, blocks.length === 1);
    if (!line || blocks.length !== 1) continue;
    const data = JSON.parse(blocks[0][1]);
    check(`${f}: the same author and dates for both`, data.author.name === line[1] && data.datePublished === day(line[2]) && data.dateModified === day(line[3] || line[2]), blocks[0][1]);
    check(`${f}: the same address and title for both`, html.includes(`<link rel="canonical" href="${data.mainEntityOfPage}">`) && html.includes(`<title>${data.headline.replace(/&/g, '&amp;')} | CubingHQ</title>`), data.headline);
}
check('the About page says who the author is', /<h2 id="author">[^<]*<\/h2>\s*<p>One person: Martim,/.test(read('about.html')));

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

/* ---- the guides: practising, finger tricks, looking after a cube --------- */

const text = f => { const s = read(f); return s.slice(s.indexOf('<main'), s.indexOf('</main>')).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
const practise = text('guides/how-to-practise-speedcubing.html'), fingers = text('guides/finger-tricks.html'), care = text('guides/speedcube-maintenance.html');
const solvedAfter = (alg, n) => { let s = Core.caseState(''); for (let i = 0; i < n; i++) s = Core.apply(s, alg); const t = Core.lastLayer(s); return Core.f2lSolved(s) && top(t) && flush(t); };
check('ten T perms are 140 turns and end solved', /That is 140 turns/.test(practise) && solvedAfter(T, 10) && !solvedAfter(T, 1));
check('thirty-six times the four moves are 144 turns and end solved', solvedAfter("R U R' U'", 36) && !solvedAfter("R U R' U'", 35));
check('28 seconds is 5 turns per second, and 12 for a solve', /Ten in 28 seconds 5 turns per second 12 seconds/.test(practise));
check('the four parts add up to about the 60 turns the test uses', Math.abs(8 + h.f2lTurns + Math.round(h.avg.OLL) + Math.round(h.avg.PLL) - 60) <= 5);
check('the session is 45 minutes', [...read('guides/how-to-practise-speedcubing.html').matchAll(/<tr><td>(\d+) minutes<\/td>/g)].reduce((n, m) => n + +m[1], 0) === 45);

// The averages come from a seeded run: they have to agree with the theory within its noise.
const [five, twelve, hundred] = h.luck.averages;
check('longer averages move less', five.high - five.low > twelve.high - twelve.low && twelve.high - twelve.low > hundred.high - hundred.low);
check('an average of 100 moves like one of 100 solves', Math.abs((hundred.high - hundred.low) / (2 * 1.96 * LUCK.sd / 10) - 1) < 0.06);
check('two seconds either way for an average of five', Math.min(LUCK.mean - five.low, five.high - LUCK.mean) > 2);
// Expected smallest of n normal draws, in standard deviations.
for (const [n, z] of [[10, 1.539], [100, 2.508], [1000, 3.241]]) check(`the best of ${n}`, Math.abs(+h.luck.best[n] - (LUCK.mean - z * LUCK.sd)) <= 0.3, h.luck.best[n]);

const LAST = Object.values(CASES.OLL).concat(Object.values(CASES.PLL));
check('78 last-layer algorithms', LAST.length === 78);
check('the layers add up', Object.values(h.asked.by).reduce((a, b) => a + b, 0) === h.asked.total);
check('four turns out of five are the right side or the top', Math.abs((h.asked.by.R + h.asked.by.U) / h.asked.total - 0.8) < 0.025);
check("U' comes up more than U", h.asked.U["U'"] > h.asked.U.U && h.asked.U.U + h.asked.U["U'"] + h.asked.U.U2 === h.asked.by.U);
for (const [alg, n] of [["R U R' U'", 6], ["L' U' L U", 6], ["R' F R F'", 6], ["R U R' U R U2 R'", 6], [T, 2], [ua, 3], ['R U', 105]]) {
    check(`${alg} is solved again after ${n}`, order(alg) === n && solvedAfter(alg, n));
}
{
    let after_ = 0, back = 0;
    LAST.forEach(c => { const r = Core.parse(c.alg).filter(([f]) => /[Rr]/.test(f)); r.slice(0, -1).forEach(([, q], i) => { if (q === 1) { after_++; if (r[i + 1][1] === -1) back++; } }); });
    check("after an R, R' comes next four times out of five", Math.abs(back / after_ - 0.8) < 0.025, `${back}/${after_}`);
}
check('no OLL needs a fourth hand position', h.reach.OLL[3].length === 0 && h.reach.OLL[1].length + h.reach.OLL[2].length === 57);
check('the G perms and V need a fourth', ['Ga', 'Gb', 'Gc', 'Gd', 'V'].every(k => reach(CASES.PLL[k].alg) === 4));
check('and no other PLL does', Object.values(CASES.PLL).filter(c => reach(c.alg) > 3).length === 5);
// The table of fingers says what the trainer says.
const map = new Function(/const FINGER = (\{[\s\S]*?\});/.exec(read('tr-fingers.js'))[0] + ' return FINGER;')();
const SAYS = { rw: 'Right wrist', lw: 'Left wrist', ri: 'Right index finger', li: 'Left index finger', ri2: 'Right index, then right middle finger', f: 'Right index finger', rt: 'Right thumb', lr: 'Left ring finger', rr: 'Right ring finger', lm2: 'Left ring, then left middle finger' };
for (const k of ['R', 'L', 'U', "U'", 'U2', 'F', "F'", 'D', "D'", "M'", 'M2']) {
    check(`${k}: the same finger as in the trainer`, new RegExp(`<tr><td>(?:<code>[^<]*</code> ?)*<code>${k}</code>(?: ?<code>[^<]*</code>)*</td><td>${SAYS[map[k]]}</td>`).test(read('guides/finger-tricks.html')), map[k]);
}

const known = new Set([].concat(...Object.values(CASES.OLL).map(c => angles(c.ll).map(l => JSON.stringify(l.top.concat(...['F', 'R', 'B', 'L'].map(f => l.sides[f])).map(c => c === 'Y'))))));
const pattern = l => JSON.stringify(l.top.concat(...['F', 'R', 'B', 'L'].map(f => l.sides[f])).map(c => c === 'Y'));
const layers = new Set([].concat(...Object.values(CASES.PLL).map(c => angles(c.ll).map(l => { const s = [].concat(...['F', 'R', 'B', 'L'].map(f => l.sides[f])); return s.map(x => (RING.indexOf(x) - RING.indexOf(s[0]) + 4) % 4).join(''); }))));
const [flipped, twisted, swapped] = BROKEN.map(b => b.ll);
check('the flipped edge and the twisted corner are not OLL cases', !known.has(pattern(flipped)) && !known.has(pattern(twisted)) && !top(flipped) && !top(twisted));
{ const s = [].concat(...['F', 'R', 'B', 'L'].map(f => swapped.sides[f])); check('the swapped edges are not a PLL case', top(swapped) && !flush(swapped) && !layers.has(s.map(x => (RING.indexOf(x) - RING.indexOf(s[0]) + 4) % 4).join(''))); }
const upCount = (c, len) => upPlaces(c.ll).filter(p => p.length === len).length;
const OLLS = Object.values(CASES.OLL);
check('none, two or four yellow edges up, always', OLLS.every(c => [0, 2, 4].includes(upCount(c, 1))));
check('with the cross and unsolved: none, one or two corners up', [...new Set(OLLS.filter(c => upCount(c, 1) === 4).map(c => upCount(c, 2)))].sort().join() === '0,1,2');
check('one in twelve', /one chance in twelve/.test(care) && 3 * 2 * 2 === 12);
check('the counts are on the page', fingers.includes(`${h.asked.total} turns in all`) && fingers.includes(`${h.reach.OLL[1].length} need only two positions`));

if (fail) { console.error(`\n${fail} failed, ${pass} passed`); process.exit(1); }
console.log(`learn pages: ${pass} checks passed`);
