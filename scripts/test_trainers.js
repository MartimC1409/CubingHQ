/* Tests the Trainers page (tr-*.js): the logic that decides what is
   asked and what counts as right.

     - stats: means, best, averages of N with DNF, the stats block;
     - scrambles: random moves never turn one face twice in a row,
       simplify merges turns, the net of a solved cube;
     - track the piece: the sticker asked lands where the round says
       (checked again by colours, not by the tagged copy);
     - which colour: the answer is always one of the two choices;
     - edge orientation: 0 on a solved cube, F flips four on F/B,
       half turns and other axes never change the count, always even,
       NISS lines checked on the model;
     - blindfolded: Speffz pieces clockwise, the memo traced from the
       buffer really solves the pieces, parity, pairs off the buffer;
     - follow the moves and time attack: triggers, TPS, the card lit;
     - algorithm sets: COLL from ZBLL (40 cases, each algorithm solves
       its corners and keeps the edges), drill scrambles give their
       case, predict and pre-AUF answers are what the model does;
     - cross inspection: scrambles whose shortest cross is exactly N,
       "as held" moves, proving a cross;
     - texts: every key a trainer uses exists in en, pt and es.

   Run: node scripts/test_trainers.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const TR = require(path.join(ROOT, 'tr-core.js'));
globalThis.TR = TR;
['tr-hub.js', 'tr-track.js', 'tr-color.js', 'tr-eo.js', 'tr-bld.js', 'tr-follow.js', 'tr-algs.js', 'tr-path.js', 'tr-attack.js', 'tr-cross.js', 'tr-fingers.js', 'tr-muscle.js', 'tr-xcross.js', 'tr-metro.js', 'tr-evo.js', 'tr-comp.js', 'tr-league.js']
    .forEach(f => require(path.join(ROOT, f)));
const Core = TR.Core;
const ALGORITHMS = new Function(
    fs.readFileSync(path.join(ROOT, 'algorithms.js'), 'utf8') + '\n'
    + fs.readFileSync(path.join(ROOT, 'algorithms-extra.js'), 'utf8') + '\nreturn ALGORITHMS;')();

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
// Fixed randomness so a failure can be repeated.
let seed = 12345;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
TR.seed(rng);
Math.random = rng;

/* ---- stats ---------------------------------------------------------------------- */
check('mean', TR.mean([1000, 2000, 3000]) === 2000);
check('mean ignores DNF', TR.mean([1000, Infinity, 3000]) === 2000);
check('best', TR.best([3000, 1000, Infinity]) === 1000);
check('ao5 drops best and worst', TR.aoN([5000, 1000, 2000, 3000, 4000], 5) === 3000);
check('ao5 with one DNF counts it as the worst', TR.aoN([Infinity, 1000, 2000, 3000, 4000], 5) === 3000);
check('ao5 with two DNF is DNF', TR.aoN([Infinity, Infinity, 2000, 3000, 4000], 5) === Infinity);
check('ao5 needs five', TR.aoN([1000, 2000], 5) === null);
check('best ao5 over a run', TR.bestAoN([9000, 1000, 1000, 1000, 1000, 1000], 5) === 1000);
check('fmt seconds', TR.fmt(12345) === '12.35' || TR.fmt(12345) === '12.34', TR.fmt(12345));
check('fmt minutes', TR.fmt(83450) === '1:23.45', TR.fmt(83450));
check('stats block shows DNF', /DNF/.test(TR.statsHtml([{ ms: 1, dnf: true }, { ms: 1, dnf: true }, { ms: 2 }, { ms: 3 }, { ms: 4 }])));

/* ---- scrambles and the net ------------------------------------------------------ */
const solvedFaces = TR.faces(TR.wcaSolved());
check('solved net: each face one colour', Object.keys(solvedFaces).every(f => new Set(solvedFaces[f]).size === 1));
check('solved net: WCA colours', solvedFaces.U[4] === 'W' && solvedFaces.F[4] === 'G' && solvedFaces.R[4] === 'R' && solvedFaces.D[4] === 'Y');
let sameFace = 0;
for (let i = 0; i < 300; i++) {
    const m = TR.randomMoves(25).split(' ');
    for (let k = 1; k < m.length; k++) if (m[k][0] === m[k - 1][0]) sameFace++;
}
check('random moves never turn one face twice in a row', sameFace === 0);
check('simplify merges turns', TR.simplify("R R U U' F2 F2 L") === 'R2 L');

/* ---- track the piece ------------------------------------------------------------ */
{
    const T = TR.track;
    const colourKey = (st, k) => {
        const [p, n] = k.split('|').map(x => x.split(',').map(Number));
        const here = st.filter(s => s.p.join() === p.join());
        const own = here.find(s => s.n.join() === n.join());
        return here.map(s => s.c).sort().join('') + ':' + own.c;
    };
    let bad = 0, nulls = 0;
    for (let i = 0; i < 200; i++) {
        const type = ['corner', 'edge'][i % 2];
        const from = TR.pick(T.topKeys(type));
        const r = T.makeRound(from, { len: 1 + (i % 12), every: i % 3 === 0 });
        if (!r) { nulls++; continue; }
        const before = colourKey(TR.wcaSolved(), from);
        const after = colourKey(Core.apply(TR.wcaSolved(), r.moves), r.to);
        if (before !== after) bad++;
        if (T.judge(r, r.to) !== 'ok') bad++;
    }
    check('track: every round gets made', nulls === 0, nulls + ' null');
    check('track: the sticker ends where the round says', bad === 0, bad + ' bad');
    check('track: F2L list has 12 insertions', T.F2L_DEFAULT.length === 12);
}

/* ---- which colour --------------------------------------------------------------- */
{
    const C = TR.color;
    let bad = 0;
    for (let i = 0; i < 300; i++) {
        const r = C.makeRound({ mode: i % 3 ? 'corner' : 'centres', orient: 'all', hide: 'random', noTop: i % 2 === 0 });
        if (!r || !r.choices.includes(r.answer) || r.choices[0] === r.choices[1]) bad++;
    }
    check('colour: the answer is one of two different choices', bad === 0, bad + ' bad');
    check('colour: 24 orientations', new Set(C.ORIENT.all).size === 24);
}

/* ---- edge orientation ----------------------------------------------------------- */
{
    const E = TR.eo;
    check('EO: solved has none bad', ['FB', 'UD', 'RL'].every(a => E.badEdges(TR.wcaSolved(), a) === 0));
    check('EO: F flips four on F/B', E.badEdges(TR.scrambled('F'), 'FB') === 4);
    check('EO: U flips four on U/D', E.badEdges(TR.scrambled('U'), 'UD') === 4);
    check('EO: R flips four on R/L', E.badEdges(TR.scrambled('R'), 'RL') === 4);
    check('EO: R keeps F/B', E.badEdges(TR.scrambled('R'), 'FB') === 0);
    let odd = 0, moved = 0;
    for (let i = 0; i < 150; i++) {
        const s = TR.randomMoves(20);
        for (const a of ['FB', 'UD', 'RL']) {
            const n = E.badEdges(TR.scrambled(s), a);
            if (n % 2) odd++;
            const keep = { FB: ['R', 'U', 'L', 'D', 'F2', 'B2'], UD: ['R', 'F', 'L', 'B', 'U2', 'D2'], RL: ['U', 'F', 'D', 'B', 'R2', 'L2'] }[a];
            if (E.badEdges(TR.scrambled(s + ' ' + TR.pick(keep)), a) !== n) moved++;
        }
    }
    check('EO: always an even count', odd === 0);
    check('EO: only quarter turns of the axis faces change it', moved === 0, moved + ' changed');
    check('EO: undoing the last F orients F/B', E.eoAxes('R U F', "F'").axes.includes('FB'));
    check('EO: NISS on the inverse', E.eoAxes('F', '(F)').axes.includes('FB'));
    check('EO: one bracket only', E.parseLine('R (U) (F)').error === 'eo.oneInv');
    check('EO: a bad line is caught', E.eoAxes('R U F', 'R').axes.length === 0);
}

/* ---- blindfolded ---------------------------------------------------------------- */
{
    const B = TR.bld;
    const L = i => B.SPEFFZ[i];
    const piece = i => B.pieceStickers('c', i).map(L).join('');
    // Speffz corners, clockwise from the U/D sticker
    const want = ['AER', 'BQN', 'CMJ', 'DIF', 'UGL', 'VKP', 'WOT', 'XSH'];
    check('BLD: corners clockwise in Speffz', want.every(w => piece(B.SPEFFZ.indexOf(w[0])) === w), want.map(w => piece(B.SPEFFZ.indexOf(w[0]))).join(' '));
    check('BLD: UF edge is C and I', B.pieceStickers('e', 2).map(L).join('') === 'CI');
    check('BLD: solved maps to itself', B.locationMap(TR.wcaSolved(), 'c').every((v, i) => v === i) && B.locationMap(TR.wcaSolved(), 'e').every((v, i) => v === i));
    check('BLD: U from UF buffer is B A D', B.memo('U', B.BUFFERS['3style']).e.targets.map(L).join('') === 'BAD');
    let bad = 0, parityBad = 0;
    for (let i = 0; i < 300; i++) {
        const s = TR.randomMoves(20);
        for (const buf of ['3style', 'op']) {
            const m = B.memo(s, B.BUFFERS[buf]);
            for (const kind of ['c', 'e']) {
                const b = B.BUFFERS[buf][kind];
                const bp = B.ST[kind][b].p.join();
                // the swaps leave every piece but the buffer's solved
                if (!m[kind].at.every((v, j) => v === j || B.ST[kind][j].p.join() === bp)) bad++;
            }
            // corner and edge parities always agree on a real cube
            if ((m.c.targets.length % 2) !== (m.e.targets.length % 2)) parityBad++;
        }
    }
    check('BLD: the memo solves every piece but the buffer', bad === 0, bad + ' bad');
    check('BLD: corner and edge parity agree', parityBad === 0, parityBad + ' bad');
    let pairBad = 0;
    for (let i = 0; i < 200; i++) {
        const [a, b] = B.randomPair('c', 2);
        const pa = B.ST.c[a].p.join(), pb = B.ST.c[b].p.join(), buf = B.ST.c[2].p.join();
        if (pa === pb || pa === buf || pb === buf) pairBad++;
    }
    check('BLD: a pair never touches the buffer or one piece twice', pairBad === 0);
    const fc = B.pieceFaces('c', 2);
    check('BLD: the piece is drawn with its sticker on top', fc.U[8] === 'W' && fc.R[0] === 'R' && fc.F[2] === 'G');
    const picks = {};
    for (let i = 0; i < 2000; i++) { const x = B.pickSticker(['c'], { c5: { n: 10, miss: 10, ms: 50000 } }, true); picks[x.id] = (picks[x.id] || 0) + 1; }
    check('BLD: a missed letter comes up more often', picks.c5 > 2000 / 24 * 2, String(picks.c5));
}

/* ---- follow the moves, time attack ---------------------------------------------- */
{
    const F = TR.follow;
    const list = F.parseTriggers(F.DEFAULT_TRIGGERS).list;
    check('follow: default triggers parse', list && list.length >= 10);
    check('follow: a bad line is caught', F.parseTriggers("R U R' U'\nR X").error === 2);
    let repeat = 0;
    for (let i = 0; i < 100; i++) { const r = F.makeRun(list, 8); for (let k = 1; k < r.parts.length; k++) if (r.parts[k] === r.parts[k - 1]) repeat++; if (r.count !== Core.parse(r.moves).length) repeat++; }
    check('follow: runs never repeat a trigger straight away', repeat === 0);
    const tps = F.tpsStats([{ ms: 2000, moves: 10 }, { ms: 1000, moves: 8, dnf: true }, { ms: 1000, moves: 6 }]);
    check('follow: TPS overall leaves DNF out', Math.abs(tps.all - 16 / 3) < 1e-9);
    check('follow: best TPS', tps.best === 6);

    const A = TR.attack;
    check('attack: first card at 0', A.currentIndex([1000, 2000, 1000], 0) === 0);
    check('attack: second card until its target', A.currentIndex([1000, 2000, 1000], 2999) === 1);
    check('attack: third card after', A.currentIndex([1000, 2000, 1000], 3000) === 2);
    check('attack: past the end', A.currentIndex([1000, 2000, 1000], 9000) === 3);
    check('attack: list key depends on order', A.listKey('s', ['a', 'b']) !== A.listKey('s', ['b', 'a']));
}

/* ---- algorithm sets -------------------------------------------------------------- */
{
    const G = TR.algs;
    const sets = G.buildSets(ALGORITHMS);
    const byId = id => sets.find(s => s.id === id);
    check('algs: OLL, PLL, COLL, ZBLL and 2x2 sets', ['3x3/OLL', '3x3/PLL', '3x3/COLL', '3x3/ZBLL'].every(byId) && sets.some(s => s.event === '2x2'));
    const coll = byId('3x3/COLL');
    check('algs: COLL has 40 cases', coll.cases.length === 40, String(coll.cases.length));
    const groups = {};
    coll.cases.forEach(c => { groups[c.group] = (groups[c.group] || 0) + 1; });
    check('algs: six COLL per corner set, four for H', ['T', 'U', 'L', 'Pi', 'S', 'AS'].every(g => groups[g] === 6) && groups.H === 4, JSON.stringify(groups));
    let collBad = 0;
    coll.cases.forEach(c => {
        const x = G.caseLL(c.alg);
        if (!Core.f2lSolved(x.state) || !G.edgesSolved(x.ll)) collBad++;
        // the algorithm, on its corners with any edge cycle, leaves only an edge PLL
        const after = Core.apply(G.caseLL(c.alg + " R2 U R U R' U' R' U' R' U R'").state, c.alg);
        const ll = Core.lastLayer(after);
        if (!Core.f2lSolved(after) || ll.top.some(s => s !== 'Y') || ['F', 'R', 'B', 'L'].some(f => ll.sides[f][0] !== ll.sides[f][2])) collBad++;
    });
    check('algs: each COLL algorithm solves its corners and keeps the edges', collBad === 0, collBad + ' bad');
    check('algs: COLL keys are new to the set', new Set(coll.cases.map(c => c.name)).size === 40);

    let setupBad = 0;
    for (const id of ['3x3/OLL', '3x3/PLL', '3x3/ZBLL']) {
        for (let i = 0; i < 40; i++) {
            const c = TR.pick(byId(id).cases);
            const scr = G.setup(c.alg, true);
            const shown = G.caseLL(Core.invert(scr)).ll;
            if (Core.fullKey(shown) !== Core.fullKey(G.caseLL(c.alg).ll)) setupBad++;
        }
    }
    check('algs: a drill scramble gives its case (any AUF)', setupBad === 0, setupBad + ' bad');

    const P = byId('3x3/PLL').cases;
    const ep = P.filter(x => /^(Ua|Ub|H|Z)$/.test(x.name));
    let predBad = 0;
    for (const [id, list] of [['3x3/OLL', P], ['3x3/COLL', ep]]) {
        for (let i = 0; i < 120; i++) {
            const c = TR.pick(byId(id).cases);
            const nx = i % 10 === 0 ? null : TR.pick(list);
            const pre = i % 4;
            const st = G.predictLL(c.alg, nx ? nx.alg : '', pre).state;
            const after = Core.apply(st, c.alg);
            const right = G.whichPLL(c.alg, nx ? nx.alg : '', pre, list);
            const want = right === 'skip' ? Core.fullKey(Core.lastLayer(Core.solved())) : Core.fullKey(G.caseLL(list.find(x => x.name === right).alg).ll);
            if (!Core.f2lSolved(after) || Core.fullKey(Core.lastLayer(after)) !== want) predBad++;
            if (nx && right !== nx.name && right !== 'skip') predBad++;
        }
    }
    check('algs: predict names the PLL the algorithm really leaves', predBad === 0, predBad + ' bad');

    let aufBad = 0;
    const AUF = ['', 'U', 'U2', "U'"];
    for (const c of P) {
        for (let q = 0; q < 4; q++) {
            const base = G.caseLL(c.alg);
            const answers = G.aufAnswers(base.ll, q);
            if (!answers.includes((4 - q) % 4)) aufBad++;
            for (const a of answers) {
                const fin = Core.apply(Core.apply(G.caseLL(c.alg).state, AUF[q]), AUF[a] + ' ' + c.alg);
                const ll = Core.lastLayer(fin);
                if (!Core.f2lSolved(fin) || !['F', 'R', 'B', 'L'].every(f => new Set(ll.sides[f]).size === 1)) aufBad++;
            }
        }
    }
    check('algs: every pre-AUF accepted solves the PLL', aufBad === 0, aufBad + ' bad');
    check('algs: the cache hands out copies', (() => { const a = G.caseLL("R U R' U'"); Core.apply(a.state, 'U'); return Core.fullKey(Core.lastLayer(G.caseLL("R U R' U'").state)) === Core.fullKey(G.caseLL("R U R' U'").ll); })());
}

/* ---- cross inspection ----------------------------------------------------------- */
{
    const X = TR.cross;
    const VM = require(path.join(ROOT, 'vcube-model.js'));
    const Solver = require(path.join(ROOT, 'cross-solver.js'));
    let holdBad = 0;
    for (const c of Solver.COLOURS) {
        const rot = Solver.ROTATION[c];
        for (let i = 0; i < 20; i++) {
            const m = TR.randomMoves(6);
            const a = VM.applyAlg(VM.solved(), (rot ? rot + ' ' : '') + m + (rot ? ' ' + Core.invert(rot) : ''));
            const b = VM.applyAlg(VM.solved(), X.unhold(m, rot));
            if (JSON.stringify(a) !== JSON.stringify(b)) holdBad++;
        }
    }
    check('cross: moves as held map back to the scramble frame', holdBad === 0, holdBad + ' bad');
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
        const r = X.makeScramble(n, ['white']);
        check(`cross: white in exactly ${n}`, r && X.crossLength(r.scramble, ['white']) === n);
    }
    const any = X.makeScramble(3, X.coloursFor('any'));
    check('cross: any colour, best is exactly 3', any && X.crossLength(any.scramble, Solver.COLOURS) === 3);
    const sol = Solver.solve(any.scramble, { colours: Solver.COLOURS, limit: 1 })[0];
    check('cross: proving with a shortest cross works', X.check(any.scramble, sol.colour, sol.solutions[0]).solved === true);
    check('cross: a wrong cross is not solved', X.check(any.scramble, sol.colour, 'R').solved === false);
}

/* ---- texts ------------------------------------------------------------------------ */
{
    const D = TR._dict;
    const used = new Set();
    fs.readdirSync(ROOT).filter(f => /^tr-.*\.js$/.test(f)).forEach(f => {
        const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
        for (const m of src.matchAll(/\bt\('([a-z][\w.]*)'/g)) if (!m[1].endsWith('.')) used.add(m[1]);
    });
    TR.trainers.forEach(d => { used.add(d.title); used.add(d.desc); });
    const missing = [];
    used.forEach(k => ['en', 'pt', 'es'].forEach(l => { if (!(k in D[l])) missing.push(l + ':' + k); }));
    check('texts: every key used exists in en, pt and es', missing.length === 0, missing.slice(0, 10).join(', '));
    const enKeys = Object.keys(D.en);
    const onlyEn = enKeys.filter(k => !(k in D.pt) || !(k in D.es));
    check('texts: pt and es have every en key', onlyEn.length === 0, onlyEn.slice(0, 10).join(', '));
    check('texts: ten trainers registered', TR.trainers.length >= 10, String(TR.trainers.length));
    check('texts: trainer ids are unique', new Set(TR.trainers.map(d => d.id)).size === TR.trainers.length);
}

/* ---- the page ---------------------------------------------------------------------- */
{
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const order = ['tr-core.js', 'tr-hub.js', 'tr-track.js', 'tr-color.js', 'tr-eo.js', 'tr-bld.js', 'tr-follow.js', 'tr-algs.js', 'tr-fingers.js', 'tr-muscle.js', 'tr-path.js', 'tr-attack.js', 'tr-cross.js', 'tr-xcross.js', 'tr-metro.js', 'tr-evo.js', 'tr-comp.js', 'tr-league.js']
        .map(f => html.indexOf(`src="${f}?v=`));
    check('page: every trainer script is loaded', order.every(i => i > 0));
    check('page: in order (core first, algs before attack)', order.every((v, i) => i === 0 || v > order[i - 1]));
    check('page: cross-solver loads before the cross trainer', html.indexOf('src="cross-solver.js') < order[order.length - 1]);
    check('page: algorithms load before the trainers', html.indexOf('src="algorithms.js') < order[0]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
