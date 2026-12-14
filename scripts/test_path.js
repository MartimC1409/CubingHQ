/* Tests the algorithm course (tr-path.js) and the smart cube helper
   (cube-bt.js).

     - smart cube: a simulated cube held yellow on top sends the face
       turns of each case's setup and then of its algorithm (wide
       moves and rotations included): the tracker sees the setup done,
       the start on the first move and the cube solved at the end;
       wrong moves, rotations and re-sync; which help text a phone or
       computer gets;
     - courses: every PLL, OLL, COLL and ZBLL case is in exactly one
       lesson, units end with a checkpoint, ZBLL units share corners;
     - exercises: each new case is met, picked, recognised and built;
       choices hold the answer once; tiles and decoys; judging;
     - score keeping: hearts lost and back with time, streak of days,
       daily XP, case strength and when it is due, practice order,
       skipping ahead.

   Run: node scripts/test_path.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const TR = require(path.join(ROOT, 'tr-core.js'));
globalThis.TR = TR;
['tr-hub.js', 'tr-algs.js', 'tr-path.js'].forEach(f => require(path.join(ROOT, f)));
const BT = require(path.join(ROOT, 'cube-bt.js'));
const Core = TR.Core;
const ALGORITHMS = new Function(
    fs.readFileSync(path.join(ROOT, 'algorithms.js'), 'utf8') + '\n'
    + fs.readFileSync(path.join(ROOT, 'algorithms-extra.js'), 'utf8') + '\nreturn ALGORITHMS;')();
const PA = TR.path;

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
let seed = 4242;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
TR.seed(rng);
Math.random = rng;

/* ---- smart cube --------------------------------------------------------------------- */
const sets = TR.algs.buildSets(ALGORITHMS);
const setOf = id => sets.find(s => s.id === id);
{
    // What a smart cube sends when someone holding it as `held` (yellow on top) does `alg`:
    // its own face turns, found on the model (a wide move is one face turn, a rotation none).
    const FACE = [];
    'URFDLB'.split('').forEach(f => ['', "'", '2'].forEach(s => FACE.push(f + s)));
    const clone = st => st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
    function sends(held, alg) {
        const out = [];
        for (const [f, q] of Core.parse(alg)) {
            const tok = f + (q === 2 ? '2' : q === -1 ? "'" : '');
            const before = BT.normalise(held);
            Core.apply(held, tok);
            const want = BT.keyOf(BT.normalise(held));
            if (want === BT.keyOf(before)) continue;
            const one = FACE.find(m => BT.keyOf(Core.apply(clone(before), m)) === want);
            if (one) { out.push(one); continue; }
            let two = null;
            for (const a of FACE) { for (const b of FACE) if (BT.keyOf(Core.apply(clone(before), a + ' ' + b)) === want) { two = [a, b]; break; } if (two) break; }
            if (!two) throw new Error('no face turns for ' + tok);
            out.push(...two);
        }
        return out;
    }
    const cases = setOf('3x3/PLL').cases.concat(setOf('3x3/OLL').cases, setOf('3x3/COLL').cases, setOf('3x3/ZBLL').cases.filter((c, i) => i % 6 === 0));
    let notReady = 0, notSolved = 0, early = 0, n = 0;
    for (const c of cases) {
        n++;
        const setup = TR.simplify(Core.invert(c.alg));
        const tr = new BT.Tracker(setup);
        const held = Core.solved();
        const ev = sends(held, setup).map(m => tr.feed(m));
        if (tr.phase !== 'ready') { notReady++; continue; }
        if (ev.slice(0, -1).some(e => e !== 'setup')) early++;
        const ev2 = sends(held, c.alg).map(m => tr.feed(m));
        if (tr.phase !== 'done' || ev2[0] !== 'start' || ev2[ev2.length - 1] !== 'solved') notSolved++;
    }
    check(`smart cube: the setup of ${n} cases (held yellow on top) is seen as done`, notReady === 0, notReady + ' not ready');
    check('smart cube: "ready" only after the last setup move', early === 0, String(early));
    check('smart cube: the algorithm (wide moves, rotations) starts and ends the solve', notSolved === 0, notSolved + ' not solved');

    const tr = new BT.Tracker("R U R' U R U2 R'");
    check('smart cube: starts in setup', tr.phase === 'setup' && tr.progress === 0);
    // held R is the cube's own L (the cube is upside down: yellow on top)
    check('smart cube: first setup move counts', tr.feed('L') === 'setup' && tr.progress === 1);
    check('smart cube: a wrong move keeps it in setup', tr.feed('F') === 'setup' && tr.progress === 1);
    tr.feed("F'");
    check('smart cube: undoing it goes back on track', tr.progress === 1 && tr.phase === 'setup');
    check('smart cube: rotations and junk are ignored', tr.feed('x') === 'ignored' && tr.feed('hello') === 'ignored' && tr.feed('') === 'ignored');
    tr.markSolved();
    check('smart cube: re-sync starts the setup again', tr.phase === 'setup' && tr.progress === 0);
    const none = new BT.Tracker('');
    check('smart cube: no setup → ready at once', none.phase === 'ready');
    check('smart cube: then a move starts', none.feed('R') === 'start' && none.phase === 'solving');
    check('smart cube: undoing it solves', none.feed("R'") === 'solved' && none.phase === 'done' && none.solveMoves === 2);
    check('smart cube: solved cube is solved, turned or not', BT.isSolved(Core.solved()) && BT.isSolved(Core.apply(Core.solved(), 'x y')) && !BT.isSolved(Core.apply(Core.solved(), 'R')));
}
{
    const ua = s => ({ userAgent: s, maxTouchPoints: 0 });
    const iphone = BT.platform(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'));
    check('platform: iPhone, no Bluetooth', iphone.os === 'ios' && !iphone.bluetooth);
    const ipad = BT.platform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', maxTouchPoints: 5 });
    check('platform: an iPad that says Macintosh is iOS', ipad.os === 'ios');
    const mac = BT.platform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0', maxTouchPoints: 0, bluetooth: {} });
    check('platform: Chrome on a Mac is a computer with Bluetooth', mac.os === 'desktop' && mac.bluetooth);
    const android = BT.platform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile', bluetooth: {} });
    check('platform: Android with Bluetooth', android.os === 'android' && android.bluetooth);
    const bluefy = BT.platform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Bluefy/4.0', bluetooth: {} });
    check('platform: Bluefy on iPhone has Bluetooth', bluefy.os === 'ios' && bluefy.bluetooth && bluefy.bluefy);
}

{
    const D = BT._dict;
    const en = Object.keys(D.en);
    check('panel texts: pt and es have every en key', en.every(k => k in D.pt && k in D.es), en.filter(k => !(k in D.pt && k in D.es)).join());
    const html = BT.panelHtml();
    check('panel: connect button and help for iOS, Android and computers', /data-cbt="on"/.test(html) && /data-cbt="copy"/.test(html) && (html.match(/class="cbt-os"/g) || []).length === 3);
    let synced = 0;
    const off = BT.onResync(() => { synced++; });
    BT.panelAction('sync', null).then(() => { check('panel: re-sync reaches the trainers listening', synced === 1); off(); });
    const zb = fs.readFileSync(path.join(ROOT, 'zb-learn.js'), 'utf8');
    check('Learn ZB: Execute follows the smart cube (texts in en and pt)', (zb.match(/xCube: '/g) || []).length === 2 && zb.includes('onCubeMove') && zb.includes('panelHtml()'));
}

/* ---- courses ------------------------------------------------------------------------ */
const courses = PA.buildCourses(sets);
const courseOf = id => courses.find(c => c.id === id);
check('courses: PLL, OLL, COLL and ZBLL', courses.map(c => c.id).join() === 'pll,oll,coll,zbll', courses.map(c => c.id).join());
for (const c of courses) {
    const names = c.units.flatMap(u => u.lessons.filter(l => l.kind === 'lesson').flatMap(l => l.cases));
    const all = c.set.cases.map(x => x.name);
    const twice = names.filter((x, i) => names.indexOf(x) !== i);
    check(`courses: ${c.label} — every case in exactly one lesson (${all.length})`, twice.length === 0 && names.length === all.length && all.every(x => names.includes(x)), `${names.length} of ${all.length}, twice: ${twice.slice(0, 3)}`);
    check(`courses: ${c.label} — each unit ends with its checkpoint`, c.units.every(u => u.lessons[u.lessons.length - 1].kind === 'checkpoint' && u.lessons[u.lessons.length - 1].cases.length === u.cases.length));
    const max = c.id === 'zbll' ? 4 : 2;
    check(`courses: ${c.label} — lessons of 1 to ${max} new cases`, c.units.every(u => u.lessons.every(l => l.kind === 'checkpoint' || (l.cases.length >= 1 && l.cases.length <= max))));
    const ids = PA.flat(c).map(l => l.id);
    check(`courses: ${c.label} — lesson ids unique`, new Set(ids).size === ids.length);
}
check('courses: PLL starts with the edge cycles', courseOf('pll').units[0].cases.join() === 'Ua,Ub,H,Z');
check('courses: PLL in five units', courseOf('pll').units.length === 5);
check('courses: OLL starts with the cross cases', courseOf('oll').units[0].cases.join() === ['OLL 21', 'OLL 22', 'OLL 23', 'OLL 24', 'OLL 25', 'OLL 26', 'OLL 27'].join());
{
    const z = courseOf('zbll');
    const bad = z.units.filter(u => new Set(u.cases.map(n => Core.cornerKey(TR.algs.caseLL(z.set.cases.find(c => c.name === n).alg).ll))).size !== 1);
    check('courses: each ZBLL unit is one corner case', bad.length === 0, bad.map(u => u.title).slice(0, 3).join(' | '));
    check('courses: ZBLL units are named after their COLL', z.units.every(u => /^ZBLL (T|U|L|Pi|H|S|AS) · /.test(u.title)), z.units[0].title);
}
check('chunk: 7 by 2 → 2,2,2,1', PA.chunk([1, 2, 3, 4, 5, 6, 7], 2).map(x => x.length).join() === '2,2,2,1');
check('chunk: 10 by 4 → 4,3,3', PA.chunk([...Array(10).keys()], 4).map(x => x.length).join() === '4,3,3');

/* ---- exercises ---------------------------------------------------------------------- */
{
    const short = "R U R' U R U2 R'";
    check('tiles: one per move up to nine', PA.tilesOf(short).join(' ') === short && PA.tilesOf(short).length === 7);
    const long = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const tl = PA.tilesOf(long);
    check('tiles: runs of three when longer', tl.length === 5 && tl.join(' ') === long && tl.every(x => x.split(' ').length <= 3));
    let decoyBad = 0;
    for (let i = 0; i < 50; i++) { const d = PA.decoys(tl, rng); if (d.length !== 2 || d.some(x => tl.includes(x))) decoyBad++; }
    check('tiles: two decoys, never a right tile', decoyBad === 0);

    const C = courseOf('pll');
    const u0 = C.units[0];
    const L = u0.lessons[0];
    const ex = PA.makeExercises(L, { course: C, unitCases: u0.cases, rnd: rng, cube: true });
    check('lesson: starts by meeting the first case', ex[0].type === 'intro' && ex[0].c === L.cases[0]);
    for (const n of L.cases) {
        const types = ex.filter(x => x.c === n).map(x => x.type);
        check(`lesson: ${n} is met, picked, recognised, built and done`, ['intro', 'pick', 'build', 'do'].every(tp => types.includes(tp)) && (types.includes('name') || types.includes('spot')), types.join());
        check(`lesson: ${n} is met before it is asked`, ex.findIndex(x => x.c === n) === ex.findIndex(x => x.c === n && x.type === 'intro'));
    }
    const noCube = PA.makeExercises(L, { course: C, unitCases: u0.cases, rnd: rng, cube: false });
    check('lesson: no cube → no "do it" exercises', noCube.every(x => x.type !== 'do'));
    let optBad = 0, judgeBad = 0;
    for (let i = 0; i < 30; i++) {
        const unit = C.units[i % C.units.length];
        PA.makeExercises(unit.lessons[0], { course: C, unitCases: unit.cases, rnd: rng, cube: false }).forEach(x => {
            if (!x.options) return;
            const want = x.type === 'name' ? 4 : 3;
            if (x.options.length !== want || x.options.filter(o => o === x.c).length !== 1 || new Set(x.options).size !== want) optBad++;
            if (x.type === 'pick' && new Set(x.options.map(o => C.set.cases.find(c => c.name === o).alg)).size !== want) optBad++;
            if (!PA.judge(x, x.c, C)) judgeBad++;
            if (PA.judge(x, x.options.find(o => o !== x.c), C)) judgeBad++;
        });
    }
    check('choices: the answer once, the rest different (4 names, 3 algorithms / pictures)', optBad === 0, String(optBad));
    check('choices: the answer is right and another choice is wrong', judgeBad === 0, String(judgeBad));
    const b = ex.find(x => x.type === 'build');
    check('build: the right tiles in order are right', PA.judge(b, b.tiles.slice(), C));
    check('build: picked from the bank by index', PA.judge(b, b.tiles.map(tile => b.bank[b.bank.indexOf(tile)]), C));
    check('build: out of order is wrong', b.tiles.length < 2 || !PA.judge(b, b.tiles.slice().reverse().concat([]).filter((x, i, a) => a.join() !== b.tiles.join()), C) || b.tiles.slice().reverse().join() === b.tiles.join());
    check('build: missing a tile is wrong', !PA.judge(b, b.tiles.slice(1), C));
    check('build: the bank holds every tile plus two decoys', b.bank.length === b.tiles.length + 2 && b.tiles.every(x => b.bank.includes(x)));

    const cp = u0.lessons[u0.lessons.length - 1];
    const cpx = PA.makeExercises(cp, { course: C, unitCases: u0.cases, rnd: rng, cube: true });
    check('checkpoint: no new cases, at most 12 questions and 2 on the cube', cpx.every(x => x.type !== 'intro') && cpx.filter(x => x.type !== 'do').length <= 12 && cpx.filter(x => x.type === 'do').length <= 2);
    const Z = courseOf('zbll');
    const zx = PA.makeExercises(Z.units[0].lessons[0], { course: Z, unitCases: Z.units[0].cases, rnd: rng, cube: false });
    check('ZBLL: recognised by picture, not by its number', zx.every(x => x.type !== 'name') && zx.some(x => x.type === 'spot'));
    check('ZBLL: lessons bring up to four cases', zx.filter(x => x.type === 'intro').length === Z.units[0].lessons[0].cases.length);
}

/* ---- score keeping ------------------------------------------------------------------ */
{
    const T0 = new Date(2026, 11, 14, 10, 0, 0).getTime();
    const MIN = 60000, DAY = 86400000;
    let p = PA.tidy(null);
    check('start: 5 hearts, goal 20, nothing done', PA.hearts(p, T0).n === 5 && p.goal === 20 && Object.keys(p.done).length === 0);
    PA.loseHeart(p, T0);
    check('hearts: a mistake costs one', PA.hearts(p, T0).n === 4);
    check('hearts: next one in 30 min', Math.round(PA.hearts(p, T0 + 10 * MIN).next / MIN) === 20);
    check('hearts: back after 30 min', PA.hearts(p, T0 + 30 * MIN).n === 5);
    for (let i = 0; i < 6; i++) PA.loseHeart(p, T0 + MIN);
    check('hearts: never below zero', PA.hearts(p, T0 + MIN).n === 0);
    check('hearts: two back after an hour', PA.hearts(p, T0 + 61 * MIN).n === 2);
    PA.gainHeart(p, T0 + 2 * MIN);
    check('hearts: practice gives one', PA.hearts(p, T0 + 2 * MIN).n === 1);
    const q = PA.tidy({ unlimited: true });
    PA.loseHeart(q, T0);
    check('hearts: unlimited never loses', PA.hearts(q, T0).n === 5);

    p = PA.tidy(null);
    PA.addXp(p, 15, T0);
    check('streak: first XP starts it', PA.streak(p, T0) === 1 && PA.xpToday(p, T0) === 15);
    PA.addXp(p, 10, T0 + MIN);
    check('streak: same day stays, XP adds up', PA.streak(p, T0) === 1 && PA.xpToday(p, T0) === 25 && p.xp === 25);
    check('streak: still counts the next day before playing', PA.streak(p, T0 + DAY) === 1);
    PA.addXp(p, 10, T0 + DAY);
    check('streak: next day grows', PA.streak(p, T0 + DAY) === 2 && PA.xpToday(p, T0 + DAY) === 10);
    check('streak: a missed day shows 0', PA.streak(p, T0 + 3 * DAY) === 0);
    PA.addXp(p, 10, T0 + 3 * DAY);
    check('streak: and starts again at 1', PA.streak(p, T0 + 3 * DAY) === 1);
    check('XP: lesson 10, +5 with no mistakes, checkpoint 20, practice 10', PA.lessonXp('lesson', 0) === 15 && PA.lessonXp('lesson', 2) === 10 && PA.lessonXp('checkpoint', 1) === 20 && PA.lessonXp('practice', 0) === 10);

    p = PA.tidy(null);
    let e = PA.caseResult(p, 'k', true, T0);
    check('strength: right → 1, due tomorrow', e.s === 1 && e.due === T0 + DAY);
    PA.caseResult(p, 'k', true, T0); PA.caseResult(p, 'k', true, T0);
    e = PA.caseResult(p, 'k', true, T0);
    check('strength: four right → 4, due in 8 days', e.s === 4 && e.due === T0 + 8 * DAY);
    e = PA.caseResult(p, 'k', false, T0);
    check('strength: wrong → down one', e.s === 3 && e.due === T0 + 4 * DAY);
    for (let i = 0; i < 9; i++) e = PA.caseResult(p, 'k', true, T0);
    check('strength: at most 5 (16 days)', e.s === 5 && e.due === T0 + 16 * DAY);
    PA.meet(p, 'a', T0);
    PA.caseResult(p, 'b', true, T0);
    p.cases.c = { s: 3, due: T0 - DAY };
    // a (just met, due now, strength 0) and c (overdue, 3) are due; b (1) and k (5) are not
    check('practice: due cases first (weakest first), then the rest by strength; unmet never', PA.practicePick(p, ['a', 'b', 'c', 'k', 'never'], T0 + MIN, 5).join() === 'a,c,b,k', PA.practicePick(p, ['a', 'b', 'c', 'k', 'never'], T0 + MIN, 5).join());

    const C = courseOf('oll');
    p = PA.tidy(null);
    check('path: the first lesson is next', PA.nextIndex(C, p) === 0);
    p.done[C.units[0].lessons[0].id] = true;
    check('path: then the second', PA.nextIndex(C, p) === 1);
    const j = PA.jumpLesson(C, p, 3);
    check('skip ahead: tests the cases of the units before', j.kind === 'jump' && j.cases.length === C.units[0].cases.length + C.units[1].cases.length + C.units[2].cases.length);
    PA.markJump(C, p, 3);
    const f = PA.flat(C);
    check('skip ahead: passing it marks them done', PA.nextIndex(C, p) === f.findIndex(l => l.unit === 3));
}

/* ---- the page ---------------------------------------------------------------------- */
{
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const at = f => html.indexOf(`src="${f}?v=`);
    check('page: cube-bt.js after zb-core.js and before the trainers', at('zb-core.js') > 0 && at('cube-bt.js') > at('zb-core.js') && at('cube-bt.js') < at('tr-core.js'));
    check('page: the course after the algorithm sets', at('tr-path.js') > at('tr-algs.js'));
    check('hub: the course is featured in the algorithms category', TR.trainers.some(d => d.id === 'path' && d.cat === 'algs' && d.featured));
    const css = fs.readFileSync(path.join(ROOT, 'trainers.css'), 'utf8');
    check('css: the lesson screen is styled', css.includes('.tp-lesson') && css.includes('.tp-node'));
}

setTimeout(() => {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
}, 0);
