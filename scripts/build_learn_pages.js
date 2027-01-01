/* Writes the pages people learn from, as plain HTML with the drawings in
   them: algorithms/*.html and four of the guides.

   The app shows the same things at #tutorial and #algorithms, but a #hash
   is not an address: a search engine sees one page, the home page, with
   none of it. These are real documents that read without JavaScript.

   The words are in learn_pages.js and learn_guides.js (the pages) and
   learn_content.js (the note under each case). The algorithms are the ones the trainer uses.
   Everything else is worked out here on the cube model: the drawing of a
   case, its odds, its length, its mirror. The head, top bar and footer
   are those of guides/index.html, so there is one copy to maintain.

   Run: node scripts/build_learn_pages.js           (write)
        node scripts/build_learn_pages.js --check   (say if a page is stale) */
'use strict';

const fs = require('fs');
const path = require('path');
const Core = require('../zb-core.js');
const Model = require('../vcube-model.js');
const Guide = require('../guide-data.js');
const { OLL_GROUPS, PLL_GROUPS, F2L_GROUPS } = require('./learn_content.js');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DATE = '30 December 2026';
const AUTHOR = 'Martim';
// The site's address, as the guides give it: written in one place less.
const HOST = /<link rel="canonical" href="(https:\/\/[^/]+\/)/.exec(read('guides/index.html'))[1];

const SETS = new Function([read('algorithms.js'), read('algorithms-extra.js'), read('f2l-data.js'), 'return ALGORITHMS["3x3"];'].join('\n'))();
const SETUP_TURN = /^y[2']?\s+/;
// A sheet's "y" turns the cube before starting. Here the drawing is turned instead.
const bare = alg => alg.replace(SETUP_TURN, '');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const moves = alg => Core.parse(alg).filter(([f]) => !/[xyz]/.test(f)).length;

/* ---- the cases, worked out -------------------------------------------- */

const SIDES = ['F', 'R', 'B', 'L'];
const RING = ['G', 'O', 'B', 'R'];
const layerOf = alg => Core.lastLayer(Core.caseState(alg));
const angles = ll => [0, 1, 2, 3].map(q => Core.aufLayer(ll, q));
const yellowKey = ll => ll.top.concat(...SIDES.map(f => ll.sides[f])).map(c => (c === 'Y' ? 1 : 0)).join('');

/** Side colours turned round the ring by k: the same case after another last turn of the top. */
const recolour = (ll, k) => {
    const c = x => (RING.includes(x) ? RING[(RING.indexOf(x) + k) % 4] : x);
    return { top: ll.top, sides: Object.fromEntries(SIDES.map(f => [f, ll.sides[f].map(c)])) };
};
// The eight places of the last layer, with the side stickers that name the piece in each.
const PLACES = {
    FL: { xy: [26, 84], s: [['F', 0], ['L', 2]] }, F: { xy: [55, 84], s: [['F', 1]] }, FR: { xy: [84, 84], s: [['F', 2], ['R', 0]] },
    R: { xy: [84, 55], s: [['R', 1]] }, BR: { xy: [84, 26], s: [['R', 2], ['B', 0]] }, B: { xy: [55, 26], s: [['B', 1]] },
    BL: { xy: [26, 26], s: [['B', 2], ['L', 0]] }, L: { xy: [26, 55], s: [['L', 1]] },
};
const HOME = { G: 'F', O: 'R', B: 'B', R: 'L' };
const placeName = fs_ => Object.keys(PLACES).find(k => PLACES[k].s.length === fs_.length && PLACES[k].s.every(([f]) => fs_.includes(f)));
/** Where the piece in each place has to go: { FL: 'BR', ... }, places already right left out. */
function journeys(ll) {
    const out = {};
    for (const [from, p] of Object.entries(PLACES)) {
        const to = placeName(p.s.map(([f, i]) => HOME[ll.sides[f][i]]));
        if (to !== from) out[from] = to;
    }
    return out;
}

const CASES = { OLL: {}, PLL: {}, F2L: {} };
for (const c of SETS.OLL) {
    const alg = bare(c.alg);
    const ll = layerOf(alg);
    CASES.OLL[c.name] = { name: c.name, alg, ll, ways: new Set(angles(ll).map(yellowKey)).size };
}
for (const c of SETS.PLL) {
    const alg = bare(c.alg);
    // Drawn with as many pieces as possible already home, corners first.
    const best = [0, 1, 2, 3].map(k => recolour(layerOf(alg), k)).map(ll => {
        const j = Object.keys(journeys(ll));
        return { ll, moved: j.length, corners: j.filter(x => x.length === 2).length };
    }).sort((a, b) => a.moved - b.moved || a.corners - b.corners)[0];
    // The case looks the same from 4, 2 or 1 of the four angles.
    const rel = ll => { const s = [].concat(...SIDES.map(f => ll.sides[f])); return s.map(x => (RING.indexOf(x) - RING.indexOf(s[0]) + 4) % 4).join(''); };
    CASES.PLL[c.name] = { name: c.name, alg, ll: best.ll, go: journeys(best.ll), ways: new Set(angles(best.ll).map(rel)).size };
}
const WAYS = { OLL: 216, PLL: 72 };
const nameOfOLL = {};
Object.values(CASES.OLL).forEach(c => angles(c.ll).forEach(l => { nameOfOLL[yellowKey(l)] = c.name; }));
Object.values(CASES.OLL).forEach(c => { c.mirror = nameOfOLL[yellowKey(layerOf(Core.mirror(c.alg)))]; });

// F2L: where the corner and the edge of the slot are.
const TO = { '0,1,0': 'up', '0,-1,0': 'down', '0,0,1': 'front', '0,0,-1': 'back', '1,0,0': 'right', '-1,0,0': 'left' };
function pairOf(state) {
    const at = {};
    state.forEach(s => { (at[s.p] = at[s.p] || []).push(s); });
    const find = cols => Object.values(at).find(p => p.length === cols.length && cols.every(c => p.some(s => s.c === c)));
    const say = p => ({ y: p[0].p[1], x: p[0].p[0], z: p[0].p[2], faces: Object.fromEntries(p.map(s => [s.c, TO[s.n]])) });
    return { corner: say(find(['W', 'G', 'O'])), edge: say(find(['G', 'O'])) };
}
/** One key for a case however the top layer is turned. */
const pairKey = alg => ['', 'U', 'U2', "U'"].map(a => JSON.stringify(pairOf(Core.apply(Core.caseState(alg), a)))).sort()[0];
const mirrorF2L = alg => Core.parse(alg).map(([f, q]) => ({ R: 'F', F: 'R', U: 'U' })[f] + (q === 2 ? '2' : q === 1 ? "'" : '')).join(' ');
for (const c of SETS.F2L) CASES.F2L[c.name] = { name: c.name, alg: c.alg, alts: c.alts, pair: pairOf(Core.caseState(c.alg)), key: pairKey(c.alg) };
Object.values(CASES.F2L).forEach(c => {
    if (!/^[RFU2' ]+$/.test(c.alg)) return;
    c.mirror = Object.values(CASES.F2L).find(d => d.key === pairKey(mirrorF2L(c.alg))).name;
});

/* ---- drawing ------------------------------------------------------------ */

// Grouped by colour into one path each, which keeps a page of 57 small.
const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h-${w}z`;
function paths(cells) {
    const by = {};
    cells.forEach(([c, d]) => { (by[c] = by[c] || []).push(d); });
    return Object.keys(by).sort().map(c => `<path class="c${c}" d="${by[c].join('')}"/>`).join('');
}
const svg = (cls, view, label, inside) => `<svg class="${cls}" viewBox="0 0 ${view}" role="img" aria-label="${esc(label)}">${inside}</svg>`;

/** The last layer from above. `keep(colour, part, index)`: false draws it grey. */
function llSvg(ll, label, keep, extra) {
    const cells = [];
    const put = (c, part, i, d) => cells.push([keep(c, part, i) ? c : 'X', d]);
    ll.top.forEach((c, i) => put(c, 'top', i, box(12 + (i % 3) * 29, 12 + Math.floor(i / 3) * 29, 28, 28)));
    for (let i = 0; i < 3; i++) {
        put(ll.sides.F[i], 'side', i, box(12 + i * 29, 101, 28, 7));
        put(ll.sides.R[i], 'side', i, box(101, 12 + (2 - i) * 29, 7, 28));
        put(ll.sides.B[i], 'side', i, box(12 + (2 - i) * 29, 2, 28, 7));
        put(ll.sides.L[i], 'side', i, box(2, 12 + i * 29, 7, 28));
    }
    return svg('cube-ll', '110 110', label, paths(cells) + (extra || ''));
}

function arrow(from, to, both, cls) {
    const [ax, ay] = PLACES[from].xy, [bx, by] = PLACES[to].xy;
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
    const n = v => +v.toFixed(1);
    const head = (x, y, s) => `M${n(x)} ${n(y)}L${n(x - s * 8 * ux - 4.5 * uy)} ${n(y - s * 8 * uy + 4.5 * ux)}L${n(x - s * 8 * ux + 4.5 * uy)} ${n(y - s * 8 * uy - 4.5 * ux)}z`;
    const x1 = ax + ux * 5, y1 = ay + uy * 5, x2 = bx - ux * 5, y2 = by - uy * 5;
    return `<path class="${cls}" d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}${head(x2, y2, 1)}${both ? head(x1, y1, -1) : ''}"/>`;
}
function arrows(go) {
    return Object.keys(go).map(a => {
        const b = go[a], both = go[b] === a;
        return both && a > b ? '' : arrow(a, b, both, a.length === 2 ? 'go' : 'go go-e');
    }).join('');
}

/** Top, front and right, from 27 stickers { U: [9], F: [9], R: [9] }. */
function isoSvg(fc, label) {
    const S = 20, cos = Math.cos(Math.PI / 6);
    const P = (x, y, z) => [(75 + (x - z) * S * cos).toFixed(1), (68 + (x + z) * S * 0.5 - y * S).toFixed(1)].map(Number).join(' ');
    const quad = (...p) => `M${p.join('L')}z`;
    const cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const i = r * 3 + c, a = c - 1.5, b = 1.5 - r, z = r - 1.5, k = 1.5 - c;
        cells.push([fc.U[i], quad(P(a, 1.5, z), P(a + 1, 1.5, z), P(a + 1, 1.5, z + 1), P(a, 1.5, z + 1))]);
        cells.push([fc.F[i], quad(P(a, b, 1.5), P(a + 1, b, 1.5), P(a + 1, b - 1, 1.5), P(a, b - 1, 1.5))]);
        cells.push([fc.R[i], quad(P(1.5, b, k), P(1.5, b, k - 1), P(1.5, b - 1, k - 1), P(1.5, b - 1, k))]);
    }
    return svg('cube-iso', '150 138', label, paths(cells));
}
const SEEN = {
    U: { n: [0, 1, 0], at: (r, c) => [c - 1, 1, r - 1] },
    F: { n: [0, 0, 1], at: (r, c) => [c - 1, 1 - r, 1] },
    R: { n: [1, 0, 0], at: (r, c) => [1, 1 - r, 1 - c] },
};
const NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => [Math.floor(i / 3), i % 3]);
const seen = colour => Object.fromEntries(Object.keys(SEEN).map(f => [f, NINE.map(([r, c]) => colour(SEEN[f].at(r, c), SEEN[f].n))]));
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

function f2lSvg(c, label) {
    const st = Core.caseState(c.alg);
    const last = {};
    st.forEach(s => { if (s.c === 'Y') last[s.p] = true; });
    return isoSvg(seen((p, n) => (last[p] && p.filter(v => v).length > 1 ? 'X' : st.find(s => same(s.p, p) && same(s.n, n)).c)), label);
}
const LETTER = { white: 'W', yellow: 'Y', green: 'G', blue: 'B', red: 'R', orange: 'O' };
function demoSvg(cube, ids, label) {
    return isoSvg(seen((p, n) => {
        const piece = cube.pieces.find(q => same(q.pos, p));
        const s = piece.stickers.find(x => same(Model.stickerDirection(piece, x), n));
        return ids.includes(piece.id) ? LETTER[s.colour] : 'X';
    }), label);
}

/* ---- words from the model ------------------------------------------------ */

const PLACE_WORD = { FL: 'front left', F: 'front', FR: 'front right', R: 'right', BR: 'back right', B: 'back', BL: 'back left', L: 'left' };
const TOP_PLACE = ['BL', 'B', 'BR', 'L', null, 'R', 'FL', 'F', 'FR'];
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const upPlaces = ll => TOP_PLACE.filter((p, i) => p && ll.top[i] === 'Y');

const label = {
    OLL: c => `${c.name} from above. Yellow on top at the centre${upPlaces(c.ll).length ? ', ' + list(upPlaces(c.ll).map(p => PLACE_WORD[p])) : ' only'}.`,
    PLL: c => `${c.name} perm from above. ${Object.keys(c.go).filter(a => !(c.go[c.go[a]] === a && a > c.go[a])).map(a => `${PLACE_WORD[a]} ${c.go[c.go[a]] === a ? 'swaps with' : 'goes to'} ${PLACE_WORD[c.go[a]]}`).join(', ')}.`,
};
function whereF2L(c) {
    const side = p => (p.z === 1 ? 'in front' : p.z === -1 ? 'at the back' : p.x === 1 ? 'on the right' : 'on the left');
    const face = { up: 'up', down: 'down', front: 'to the front', right: 'to the right' };
    const { corner, edge } = c.pair;
    const up = Object.keys(edge.faces).find(k => edge.faces[k] === 'up');
    const colour = { G: 'green', O: 'orange' };
    const cornerText = `Corner ${corner.y === 1 ? 'above the slot' : 'in the slot'}, white facing ${face[corner.faces.W]}.`;
    const edgeText = edge.y === 1 ? `Edge on top ${side(edge)}, ${colour[up]} up.`
        : `Edge in the slot, ${edge.faces.G === 'front' ? 'the right way round' : 'flipped'}.`;
    return `${cornerText} ${edgeText}`;
}
const odds = (set, c) => { const g = WAYS[set] / c.ways; return `1 in ${g}`; };
const percent = x => (x * 100 >= 10 ? Math.round(x * 100) : (x * 100).toFixed(1).replace(/\.0$/, '')) + '%';

/** What each side of a PLL shows. */
function sideKinds(ll) {
    return Object.fromEntries(SIDES.map(f => {
        const [a, e, b] = ll.sides[f];
        return [f, a === e && e === b ? 'bar' : a === b ? 'headlights' : a === e ? 'block-left' : e === b ? 'block-right' : 'none'];
    }));
}

/* ---- what the pages call --------------------------------------------------- */

const GROUPS = { OLL: OLL_GROUPS, PLL: PLL_GROUPS, F2L: F2L_GROUPS };
const caseName = (set, k) => (set === 'PLL' ? k : `${set} ${k}`);
const F2L_KEYS = g => Array.from({ length: g.to - g.from + 1 }, (_, i) => String(g.from + i));
const keysOf = (set, g) => (set === 'F2L' ? F2L_KEYS(g) : Object.keys(g.cases));
// Object keys that are numbers come out sorted, so the order of learning is given here.
const ORDER = { cross: ['27', '26', '21', '22', '23', '24', '25'], p: ['43', '44', '31', '32'], square: ['5', '6'] };
const ordered = (set, g) => (set === 'OLL' && ORDER[g.id]) || keysOf(set, g);
const noteOf = (set, name) => {
    const k = name.replace(/^OLL /, '');
    return GROUPS[set].map(g => g.cases[k]).find(Boolean);
};

const card = ({ id, drawing, title, meta, alg, alts, note }) => `<article class="case"${id ? ` id="${id}"` : ''}>
            ${drawing}
            <div class="case-text">
                <h3>${title}${meta ? ` <span class="case-meta">${meta}</span>` : ''}</h3>
                <p class="case-alg">{{${alg}}}</p>${(alts || []).map(a => `
                <p class="case-alt">or {{${a}}}</p>`).join('')}
                <p>${note}</p>
            </div>
        </article>`;

const average = set => { const c = Object.values(CASES[set]); return (c.reduce((n, x) => n + moves(x.alg), 0) / c.length).toFixed(1); };
const groupShare = (set, g) => keysOf(set, g).reduce((n, k) => n + CASES[set][caseName(set, k)].ways, 0) / WAYS[set];

const h = {
    date: DATE,
    by: `By <a href="/about.html#author" rel="author">${AUTHOR}</a>`,
    count: Object.fromEntries(Object.keys(CASES).map(s => [s, Object.keys(CASES[s]).length])),
    avg: { OLL: average('OLL'), PLL: average('PLL'), F2L: average('F2L') },
    skip: { OLL: 216, PLL: 72 },
    moves: (set, name) => moves(CASES[set][name].alg),
    share: (set, names) => percent(names.reduce((n, k) => n + CASES[set][k].ways, 0) / WAYS[set]),

    case(set, name, opts) {
        const o = opts || {};
        const c = CASES[set][name];
        const n = `${moves(c.alg)} moves`;
        if (set === 'F2L') return card({ id: name.toLowerCase().replace(' ', '-'), drawing: f2lSvg(c, `${name}. ${whereF2L(c)}`), title: name, meta: n, alg: c.alg, alts: c.alts.slice(0, 2), note: whereF2L(c) });
        const keep = set === 'OLL' ? x => x === 'Y' : () => true;
        return card({
            id: o.title ? '' : (set === 'PLL' ? 'pll-' : '') + name.toLowerCase().replace(' ', '-'),
            drawing: llSvg(c.ll, label[set](c), keep, set === 'PLL' ? arrows(c.go) : ''),
            title: o.title || (set === 'PLL' ? name + ' perm' : name),
            meta: o.odds === false || o.title ? n : `${n} · ${odds(set, c)}`,
            alg: c.alg,
            note: o.note || noteOf(set, name),
        });
    },
    edgeCase(title, kind, note, alg, chance) {
        const ll = layerOf(alg);
        const edge = (c, part, i) => c === 'Y' && (part === 'side' ? i === 1 : i % 2 === 1 || i === 4);
        return card({ drawing: llSvg(ll, `${title}: the yellow edges from above`, edge), title, meta: `${moves(alg)} moves · ${chance}`, alg, note });
    },
    groups: set => GROUPS[set].map(g => `<h2 id="${g.id}">${g.title}</h2>

    <p>${g.intro}</p>

    <div class="case-grid">
        ${ordered(set, g).map(k => h.case(set, caseName(set, k))).join('\n        ')}
    </div>`).join('\n\n    '),
    toc: set => `<nav class="page-toc" aria-label="Groups">
        ${GROUPS[set].map(g => `<a href="#${g.id}">${g.title.replace(/:.*$/, '')}</a>`).join('\n        ')}
    </nav>`,
    groupTable: set => `<div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Group</th><th>Cases</th><th>Share of solves</th></tr>
        ${GROUPS[set].map(g => `<tr><td><a href="#${g.id}">${g.title}</a></td><td>${keysOf(set, g).join(', ')}</td><td>${percent(groupShare(set, g))}</td></tr>`).join('\n        ')}
    </table>
    </div>`,
    pllTable() {
        const rows = {};
        Object.values(CASES.PLL).forEach(c => {
            const k = Object.values(sideKinds(c.ll));
            const bar = k.filter(x => x === 'bar').length, lights = k.filter(x => x === 'headlights').length;
            (rows[`${bar}|${lights}`] = rows[`${bar}|${lights}`] || []).push(c.name);
        });
        const say = { '0|4': 'Headlights on all four sides', '1|3': 'A bar, and headlights on the other three sides', '1|0': 'A bar, and no headlights', '0|1': 'Headlights on one side only', '0|0': 'No headlights and no bar' };
        if (Object.keys(rows).sort().join() !== Object.keys(say).sort().join()) throw new Error('PLL table: ' + Object.keys(rows));
        return `<div class="page-table-scroll">
    <table class="page-table">
        <tr><th>What the four sides show</th><th>It is one of</th></tr>
        ${Object.keys(say).map(k => `<tr><td>${say[k]}</td><td>${rows[k].map(n => `<a href="#pll-${n.toLowerCase()}">${n}</a>`).join(', ')}</td></tr>`).join('\n        ')}
    </table>
    </div>`;
    },
    mirrorPairs(set) {
        const num = n => +n.match(/\d+$/)[0];
        return list(Object.values(CASES[set]).filter(c => c.mirror && num(c.mirror) > num(c.name)).map(c => `${num(c.name)} with ${num(c.mirror)}`));
    },
    f2lPairs: () => h.mirrorPairs('F2L'),
    demos(items) {
        return `<div class="step-grid">
        ${items.map(([id, caption]) => {
            const d = Guide.DEMOS[id], ids = Guide.focusIds(d), st = Guide.states(d);
            const plain = caption.replace(/<[^>]+>/g, '').replace(/\{\{|\}\}/g, '');
            const one = demoSvg(st[0], ids, d.alg ? `Before: ${plain}` : plain);
            const two = d.alg ? `<span class="step-arrow" aria-hidden="true">→</span>${demoSvg(st[st.length - 1], ids, 'After the moves')}` : '';
            const alg = d.alg && !caption.includes('{{') ? `<p class="case-alg">{{${d.alg}}}</p>` : '';
            return `<figure class="step${d.alg ? '' : ' step--one'}"><div class="step-cubes">${one}${two}</div><figcaption>${alg}<p>${caption}</p></figcaption></figure>`;
        }).join('\n        ')}
    </div>`;
    },
};

/* ---- the numbers in the guides ---------------------------------------------- */

const LAST = Object.values(CASES.OLL).concat(Object.values(CASES.PLL));
const stickers = st => st.map(x => `${x.p}|${x.n}|${x.c}`).sort().join(';');
/** How many times a sequence is done before the cube is solved again. */
function order(alg) {
    const start = stickers(Core.caseState(''));
    let st = Core.caseState('');
    for (let n = 1; n < 2000; n++) { st = Core.apply(st, alg); if (stickers(st) === start) return n; }
    throw new Error('never solved: ' + alg);
}
const within = triggers => LAST.filter(c => triggers.some(t => ` ${c.alg} `.includes(` ${t} `))).length;
/** Positions the right hand goes through if it never lets go: one step per R, two either way for R2. */
function reach(alg) {
    let at = [[0, 0, 0]];
    for (const [f, q] of Core.parse(alg)) {
        if (!/[Rr]/.test(f)) continue;
        at = [].concat(...at.map(([p, lo, hi]) => (q === 2 ? [2, -2] : [q]).map(d => [p + d, Math.min(lo, p + d), Math.max(hi, p + d)])));
    }
    return Math.min(...at.map(([, lo, hi]) => hi - lo)) + 1;
}

// A solver who never improves: mean 20 s, normal spread. Seeded, so every build says the same.
const LUCK = { mean: 20, sd: 2.4, seed: 7 };
function luck() {
    let a = LUCK.seed;
    const random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const solve = m => m + LUCK.sd * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    // As the WCA and the timer do it: the best and worst 5% left out, at least one of each.
    const averageOf = (n, m) => { const t = Array.from({ length: n }, () => solve(m)).sort((x, y) => x - y), k = Math.ceil(n / 20); return t.slice(k, n - k).reduce((x, y) => x + y, 0) / (n - 2 * k); };
    const averages = [[5, 60000], [12, 40000], [100, 8000]].map(([n, times]) => {
        const old = Array.from({ length: times }, () => averageOf(n, LUCK.mean));
        const worse = old.filter(x => averageOf(n, LUCK.mean - 1) > x).length / times;
        old.sort((x, y) => x - y);
        return { n, low: old[Math.floor(times * 0.025)], high: old[Math.floor(times * 0.975)], worse };
    });
    const best = {};
    for (const [n, times] of [[10, 20000], [100, 6000], [1000, 800]]) {
        let sum = 0;
        for (let i = 0; i < times; i++) { let b = Infinity; for (let j = 0; j < n; j++) b = Math.min(b, solve(LUCK.mean)); sum += b; }
        best[n] = sum / times;
    }
    return { averages, best };
}

/** A solved last layer with one thing wrong that no turn can cause. */
const solvedLayer = () => { const ll = layerOf(''); return { top: ll.top.slice(), sides: Object.fromEntries(SIDES.map(f => [f, ll.sides[f].slice()])) }; };
const BROKEN = [
    ['One edge flipped', 'The front edge shows yellow in front instead of on top.', 'Take that edge out, turn it round and press it back in.', ll => { ll.sides.F[1] = 'Y'; ll.top[7] = 'G'; }],
    ['One corner twisted', 'The front right corner is in its place, turned a third.', 'Twist it back with your fingers. On most cubes nothing has to come out.', ll => { ll.top[8] = 'G'; ll.sides.R[0] = 'Y'; ll.sides.F[2] = 'O'; }],
    ['Two pieces swapped', 'The front and right edges are in each other\'s place. It can also be two corners.', 'Take the two pieces out and exchange them.', ll => { ll.sides.F[1] = 'O'; ll.sides.R[1] = 'G'; }],
].map(([title, what, fix, spoil]) => { const ll = solvedLayer(); spoil(ll); return { title, what, fix, ll }; });

const row = cells => `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
const rows = r => r.map(row).join('\n        ');
const cell = n => n.toFixed(1).replace(/\.0$/, '');
Object.assign(h, {
    order, within,
    alg: (set, name) => CASES[set][name].alg,
    run: (name, times) => moves(CASES.PLL[name].alg) * times,
    speeds: (name, times, tps) => rows(tps.map(v => [`Ten in ${cell(h.run(name, times) / v)} seconds`, `${v} turns per second`, `${cell(60 / v)} seconds`])),
    f2lTurns: Math.round(4 * average('F2L')),
    phases(tps) {
        const time = n => `${cell(n / tps)} seconds`;
        return rows([
            ['Cross', '8', time(8), 'You are not planning all of it during inspection'],
            ['F2L, four pairs', String(h.f2lTurns), time(h.f2lTurns), 'You stop between pairs to look for the next one'],
            ['OLL', String(Math.round(h.avg.OLL)), time(Math.round(h.avg.OLL)), 'You are slow to recognise the case, or do it in two looks'],
            ['PLL', String(Math.round(h.avg.PLL)), time(Math.round(h.avg.PLL)), 'The same. Look at two sides, not four.'],
        ]);
    },
    loops: list_ => rows(list_.map(([alg, what]) => { const n = order(alg); return [`<span class="case-alg">{{${alg}}}</span>`, `${n}&nbsp;times`, String(n * moves(alg)), what]; })),
    asked: (() => {
        const by = {}, U = { U: 0, "U'": 0, U2: 0 };
        let total = 0;
        LAST.forEach(c => Core.parse(c.alg).forEach(([f, q]) => {
            if (/[xyz]/.test(f)) return;
            const k = { R: 'R', r: 'R', U: 'U', F: 'F', f: 'F', D: 'D', M: 'M', S: 'M' }[f];
            if (!k) throw new Error('turn not counted: ' + f);
            by[k] = (by[k] || 0) + 1; total++;
            if (f === 'U') U[q === 2 ? 'U2' : q === 1 ? 'U' : "U'"]++;
        }));
        const say = { R: 'Right side, alone or with the middle ({{R}}, {{r}})', U: 'Top ({{U}})', F: 'Front, alone or with the middle ({{F}}, {{f}})', D: 'Bottom ({{D}})', M: 'Only a middle slice ({{M}}, {{S}})' };
        return { by, U, total, rows: rows(Object.keys(say).map(k => [say[k], String(by[k]), percent(by[k] / total)])) };
    })(),
    reach: (() => {
        const OLL = { 1: [], 2: [], 3: [] };
        Object.values(CASES.OLL).forEach(c => OLL[reach(c.alg) - 1].push(c.name));
        const cross = keysOf('OLL', OLL_GROUPS.find(g => g.id === 'cross')).filter(k => OLL[1].includes('OLL ' + k)).sort((x, y) => x - y);
        return { OLL, cross: list(cross.map(k => `<a href="/algorithms/oll.html#oll-${k}">${k}</a>`)) };
    })(),
    broken: () => BROKEN.map(b => `<article class="case">
            ${llSvg(b.ll, `${b.title}. ${b.what}`, () => true)}
            <div class="case-text">
                <h3>${b.title}</h3>
                <p>${b.what}</p>
                <p>${b.fix}</p>
            </div>
        </article>`).join('\n        '),
});
// Worked out when a page asks for it, once.
let lucky;
Object.defineProperty(h, 'luck', { enumerable: true, get() {
    if (lucky) return lucky;
    const { averages, best } = luck();
    lucky = {
        averages, sd: LUCK.sd,
        rows: rows(averages.map(x => [`${x.n} solves`, `${x.low.toFixed(1)} and ${x.high.toFixed(1)} seconds`, x.worse < 0.01 ? 'under 1%' : `about ${Math.round(x.worse * 100)}%`])),
        best: Object.fromEntries(Object.entries(best).map(([n, v]) => [n, String(Math.round(v * 2) / 2)])),
    };
    return lucky;
} });

/* ---- the page -------------------------------------------------------------- */

// With a <thead>, emerald-ui.js names each cell after its column on a phone.
const tables = html => html.replace(/(<table class="page-table">\s*)(<tr><th>[\s\S]*?<\/tr>)([\s\S]*?)(\s*<\/table>)/g, '$1<thead>$2</thead><tbody>$3</tbody>$4');
const algs = html => html.replace(/\{\{([^}]+)\}\}/g, (_, a) => `<code>${a}</code>`);

// The bar comes lit for the guides; the algorithm pages light their own item.
function lit(head, from, to) {
    const on = id => `class="nav-btn active" aria-current="page" id="${id}"`, off = id => `class="nav-btn" id="${id}"`;
    if (!head.includes(on(from)) || !head.includes(off(to))) throw new Error('the bar has no ' + from + ' or ' + to);
    return head.replace(on(from), off(from)).replace(off(to), on(to));
}

function render(page) {
    const shell = read('guides/index.html');
    const url = HOST + page.file.replace(/index\.html$/, '');
    const start = shell.indexOf('<main'), end = shell.indexOf('</main>');
    if (start < 0 || end < 0) throw new Error('guides/index.html has no <main>');
    const set = (html, re, value) => { if (!re.test(html)) throw new Error('head: ' + re); return html.replace(re, (_, a, b) => a + value + b); };
    let head = shell.slice(0, start);
    head = set(head, /(<title>)[^<]*(<\/title>)/, esc(page.title) + ' | CubingHQ');
    head = set(head, /(<meta name="description" content=")[^"]*(">)/, esc(page.description));
    head = set(head, /(<link rel="canonical" href=")[^"]*(">)/, url);
    head = set(head, /(<meta property="og:title" content=")[^"]*(">)/, esc(page.title));
    head = set(head, /(<meta property="og:description" content=")[^"]*(">)/, esc(page.ogDescription));
    head = set(head, /(<meta property="og:type" content=")[^"]*(">)/, 'article');
    head = set(head, /(<meta property="og:url" content=")[^"]*(">)/, url);
    head = head.replace('</head>', () => facts({ title: page.title, description: page.description, url, published: page.date || DATE }) + '</head>');
    const algorithms = page.file.startsWith('algorithms/');
    if (algorithms) head = lit(head, 'nav-guides-btn', 'nav-algorithms-btn');
    const wrap = algorithms ? 'page-wrap page-wrap--ref' : 'page-wrap';
    return `${head.replace('<html', '<!-- Written by scripts/build_learn_pages.js: edit scripts/learn_pages.js, learn_guides.js or learn_content.js, not this file. -->\n<html')}<main id="main" lang="en" class="${wrap}">
    <p class="page-crumb">${page.crumb}</p>
${tables(algs(page.body(page.date ? Object.create(h, { date: { value: page.date } }) : h)))}
${shell.slice(end)}`;
}

// Who wrote it and when, as the page says it, in the form search engines read.
const iso = d => { const [day, month, year] = d.split(' '); return `${year}-${String(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].indexOf(month) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`; };
function facts({ title, description, url, published, modified }) {
    const data = {
        '@context': 'https://schema.org', '@type': 'Article', headline: title, description, inLanguage: 'en', mainEntityOfPage: url,
        datePublished: iso(published), dateModified: iso(modified || published),
        author: { '@type': 'Person', name: AUTHOR, url: `${HOST}about.html#author` },
        publisher: { '@type': 'Organization', name: 'CubingHQ', url: HOST },
    };
    return `    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n`;
}

const PAGES = require('./learn_pages.js').concat(require('./learn_guides.js'));
// version_assets.js owns the ?v= numbers, so they do not make a page stale.
const unversioned = s => s.replace(/\?v=[A-Za-z0-9]+"/g, '"');
function stale() {
    return PAGES.filter(p => {
        const f = path.join(ROOT, p.file);
        return !fs.existsSync(f) || unversioned(fs.readFileSync(f, 'utf8')) !== unversioned(render(p));
    }).map(p => p.file);
}

if (require.main === module) {
    if (process.argv.includes('--check')) {
        const old = stale();
        console.log(old.length ? `STALE ${old.join(', ')}\n\nrun: node scripts/build_learn_pages.js` : 'every page is up to date');
        process.exit(old.length ? 1 : 0);
    }
    for (const p of PAGES) {
        const html = render(p);
        fs.mkdirSync(path.dirname(path.join(ROOT, p.file)), { recursive: true });
        fs.writeFileSync(path.join(ROOT, p.file), html);
        const words = html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
        console.log(`${p.file}: ${words} words, ${Math.round(html.length / 1024)} KB`);
    }
}

module.exports = { CASES, PAGES, GROUPS, keysOf, caseName, sideKinds, angles, upPlaces, pairKey, moves, render, stale, WAYS, bare, layerOf, h, order, reach, BROKEN, LUCK, facts };
