/* Writes f2l-data.js: the 41 F2L cases for the front-right slot, each
   with a few algorithms that are checked on the cube model.

   A case is where the front-right corner and edge are, up to an AUF.
   Well-known algorithms come first (KNOWN, below); the rest are found by
   a search over the short inserts people actually use (R U R', F' U F,
   the sledgehammer and its inverse), so nothing here is trusted: an
   algorithm that does not solve its case, or disturbs the cross or
   another slot, stops the build.

   Run: node scripts/build_f2l.js */
'use strict';
const fs = require('fs');
const path = require('path');
const Core = require('../zb-core.js');

const KNOWN = [
    ["U R U' R'"], ["U' F' U F"], ["F' U' F"], ["R U R'"],
    ["U' R U R' U2 R U' R'"], ["U F' U' F U2 F' U F"], ["U' R U2 R' U2 R U' R'"], ["U F' U2 F U2 F' U F"],
    ["U F' U' F U' F' U' F"], ["U' R U R' U R U R'"], ["U' R U2 R' U F' U' F"], ["U F' U2 F U' R U R'"],
    ["U F' U F U' F' U' F"], ["U' R U' R' U R U R'"], ["R U R' U2 R U' R' U R U' R'"], ["R U' R' U2 F' U' F"],
    ["R U2 R' U' R U R'"], ["F' U2 F U F' U' F"], ["U R U2 R' U R U' R'"], ["U' F' U2 F U' F' U F"],
    ["U2 R U R' U R U' R'"], ["U2 F' U' F U' F' U F"], ["U R U' R' U' R U' R' U R U' R'"], ["U' F' U F U F' U F U' F' U F"],
    ["U' R' F R F' R U R'"], ["U R U' R' U' F' U F"], ["R U' R' U R U' R'"], ["F' U F U' F' U F"],
    ["F' U' F U F' U' F"], ["R U R' U' R U R'"], ["R U' R' U F' U F"], ["U R U' R' U R U' R' U R U' R'"],
    ["U' R U' R' U2 R U' R'"], ["U R U R' U2 R U R'"], ["U' R U R' U F' U' F"], ["U F' U' F U' R U R'"],
    ["R U' R' U2 F' U F U R U' R'"], ["R U R' U2 R U2 R' U R U' R'"], ["R U' R' U' R U R' U2 R U' R'"],
    ["R U' R' U F' U' F U' F' U' F"], ["R U' R' U' R U' R' U F' U' F"],
];

const key3 = v => v.join(',');
const at = (st, p, n) => st.find(s => key3(s.p) === key3(p) && key3(s.n) === key3(n)).c;
const FR = [at(Core.solved(), [0, 0, 1], [0, 0, 1]), at(Core.solved(), [1, 0, 0], [1, 0, 0])];
const D = at(Core.solved(), [0, -1, 0], [0, -1, 0]);
/** Where the two pieces of the slot are, and whether everything else below the last layer is home. */
function read(st) {
    const cubies = {};
    st.forEach(s => { (cubies[key3(s.p)] = cubies[key3(s.p)] || []).push(s); });
    const find = cols => Object.values(cubies).find(c => c.length === cols.length && cols.every(x => c.some(s => s.c === x)));
    const say = c => key3(c[0].p) + '|' + c.slice().sort((a, b) => (a.c < b.c ? -1 : 1)).map(s => s.c + key3(s.n)).join(';');
    const home = Core.solved();
    const rest = home.every(h => h.p[1] === 1 || (h.p[0] === 1 && h.p[2] === 1) || at(st, h.p, h.n) === h.c);
    return { pair: say(find([D].concat(FR))) + '#' + say(find(FR)), rest };
}
const caseOf = alg => Core.apply(Core.solved(), Core.invert(alg));
const canon = st => [0, 1, 2, 3].map(q => { const c = st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c })); if (q) Core.apply(c, ['', 'U', 'U2', "U'"][q]); return read(c).pair; }).sort()[0];
const HOME = read(Core.solved()).pair;
function solves(alg, st) {
    return ['', 'U', 'U2', "U'"].some(a => { const c = st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c })); if (a) Core.apply(c, a); Core.apply(c, alg); const r = read(c); return r.rest && r.pair === HOME; });
}
const len = a => Core.parse(a).length;

// Every algorithm made of up to four inserts with a U turn before each.
const INSERTS = ["R U R'", "R U' R'", "R U2 R'", "F' U F", "F' U' F", "F' U2 F", "R' F R F'", "F R' F' R"];
const AUF = ['', 'U ', "U' ", 'U2 '];
const found = new Map();
(function grow(alg, depth) {
    if (alg) {
        const st = caseOf(alg);
        const r = read(st);
        if (r.pair !== HOME) { const k = canon(st); if (!found.has(k)) found.set(k, []); found.get(k).push(alg); }
    }
    if (depth === 4) return;
    for (const u of alg ? AUF : AUF) for (const i of INSERTS) {
        if (alg && !u && alg.split(' ').pop()[0] === i[0]) continue;
        grow((alg ? alg + ' ' : '') + u + i, depth + 1);
    }
})('', depth0());
function depth0() { return 1; }

const taken = new Map();
const slots = new Array(41).fill(null);
KNOWN.forEach(([alg], i) => {
    const st = caseOf(alg);
    if (!read(st).rest) { console.log('disturbs others', i + 1, alg); return; }
    const k = canon(st);
    if (k === canon(Core.solved())) { console.log('no case', i + 1); return; }
    if (taken.has(k)) { console.log('same case', i + 1, 'as', taken.get(k)); return; }
    taken.set(k, i + 1); slots[i] = { k, alg };
});
const missing = [...found.keys()].filter(k => !taken.has(k));
console.log('cases found', found.size, 'known', taken.size, 'missing', missing.length);
slots.forEach((s, i) => { if (!s) { const k = missing.shift(); if (k) slots[i] = { k, alg: null }; } });

const cost = a => len(a) + 0.6 * (a.match(/F/g) || []).length + (/F R' F' R|R' F R F'/.test(a) ? 0.5 : 0);
const GROUPS = { cUeU: 'Both in the top layer', cUeS: 'Edge in the slot', cSeU: 'Corner in the slot', cSeS: 'Both in the slot' };
const out = slots.map((s, i) => {
    const algs = (found.get(s.k) || []).slice().sort((a, b) => cost(a) - cost(b));
    const list = [];
    const seen = new Set();
    // an alternative is another idea, not the same one with another AUF
    for (const a of (s.alg ? [s.alg] : []).concat(algs)) {
        const id = a.replace(/^U[2']? /, '');
        if (seen.has(id)) continue;
        seen.add(id); list.push(a);
        if (list.length === 4) break;
    }
    const st = caseOf(list[0]);
    for (const a of list) if (!solves(a, st)) throw new Error(`F2L ${i + 1}: ${a} does not solve it`);
    const [c, e] = read(st).pair.split('#').map(x => +x.split('|')[0].split(',')[1]);
    const group = GROUPS[(c === 1 ? 'cU' : 'cS') + (e === 1 ? 'eU' : 'eS')];
    return { name: `F2L ${i + 1}`, alg: list[0], alts: list.slice(1), group };
});
if (new Set(out.map(o => canon(caseOf(o.alg)))).size !== 41) throw new Error('not 41 different cases');
fs.writeFileSync(path.join(__dirname, '..', 'f2l-data.js'), `/* The 41 F2L cases, front-right slot. Written by scripts/build_f2l.js,
   which checks every algorithm on the cube model: do not edit by hand. */
if (typeof ALGORITHMS !== 'undefined' && ALGORITHMS['3x3']) ALGORITHMS['3x3'].F2L = [
${out.map(o => '    ' + JSON.stringify(o)).join(',\n')}
];
`);
const g = {}; out.forEach(o => { g[o.group] = (g[o.group] || 0) + 1; }); console.log(g);
