/* Tests progress on algorithm cases (alg-progress.js) and how the
   algorithms view uses it.

   The module remembers, per case, "not learnt / learning / known" and
   the last trainer times, in localStorage. The browser shows a set's
   progress and the trainer deals the weak cases more often. These
   checks cover the storage (it survives a reload, shrugs off junk,
   works without localStorage), the dealing (weights follow status and
   speed, never the same case twice running) and that every case can
   be told apart by its key.

   Run: node scripts/test_alg_progress.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const P = require(path.join(ROOT, 'alg-progress.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

function fakeStorage(initial) {
    const m = new Map(Object.entries(initial || {}));
    return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: k => { m.delete(k); },
        raw: m,
    };
}

/* ---- keys ---- */
{
    const A = P.create(fakeStorage());
    check('a key is event, set and name', A.key('3x3', 'OLL', 'OLL 21') === '3x3|OLL|OLL 21');

    // Every case in the database has its own key: names are unique inside
    // a set, across the subgroups the set is split into on screen.
    const ALGORITHMS = new Function(
        fs.readFileSync(path.join(ROOT, 'algorithms.js'), 'utf8') + ';' +
        fs.readFileSync(path.join(ROOT, 'algorithms-extra.js'), 'utf8') + '; return ALGORITHMS;')();
    const seen = new Set();
    let dup = '';
    let total = 0;
    for (const [ev, sets] of Object.entries(ALGORITHMS)) {
        for (const [set, data] of Object.entries(sets)) {
            const list = Array.isArray(data) ? data : Object.values(data).flat();
            for (const c of list) {
                const k = A.key(ev, set, c.name);
                if (seen.has(k)) dup = dup || k;
                seen.add(k);
                total++;
            }
        }
    }
    check('no two cases share a key', !dup, dup);
    check('...over the whole database', total > 700, String(total));
}

/* ---- status ---- */
{
    const st = fakeStorage();
    const A = P.create(st);
    const k = A.key('3x3', 'PLL', 'Aa');
    check('a case starts as not learnt', A.status(k) === 'new');
    check('cycling goes to learning', A.cycle(k) === 'learning' && A.status(k) === 'learning');
    check('...then known', A.cycle(k) === 'known');
    check('...then back to not learnt', A.cycle(k) === 'new');
    check('an unknown status is refused', A.setStatus(k, 'mastered') === 'new' && A.status(k) === 'new');
    A.setStatus(k, 'known');
    check('a status survives a reload', P.create(st).status(k) === 'known');
    A.setStatus(k, 'new');
    check('a case back to "not learnt" with no times leaves nothing behind',
        !JSON.parse(st.getItem(P.STORAGE_KEY)).cases[k]);
}

/* ---- times ---- */
{
    const st = fakeStorage();
    const A = P.create(st);
    const k = A.key('3x3', 'OLL', 'OLL 1');
    check('no times, no average', A.stats(k).average === null && A.stats(k).count === 0);
    [3000, 2000, 1000].forEach(ms => A.record(k, ms, 1));
    let s = A.stats(k);
    check('the average is of the recorded times', Math.abs(s.average - 2000) < 1e-9, String(s.average));
    check('best and count follow', s.best === 1000 && s.count === 3);
    check('a time recorded keeps the status', A.status(k) === 'new');
    for (let i = 0; i < 12; i++) A.record(k, 500, 2);
    s = A.stats(k);
    check('the average is of the last five', s.average === 500);
    check('the count is of every time', s.count === 15);
    check('only the last ten are kept', JSON.parse(st.getItem(P.STORAGE_KEY)).cases[k].t.length === 10);
    check('a negative time is refused', A.record(k, -5) === false);
    check('NaN is refused', A.record(k, NaN) === false);
    check('an hour-long "solve" is refused', A.record(k, 3600 * 1000) === false);
    check('...and none of them counted', A.stats(k).count === 15);
}

/* ---- summary and reset ---- */
{
    const A = P.create(fakeStorage());
    const keys = ['a', 'b', 'c', 'd'].map(n => A.key('3x3', 'PLL', n));
    A.setStatus(keys[0], 'known');
    A.setStatus(keys[1], 'known');
    A.setStatus(keys[2], 'learning');
    const s = A.summary(keys);
    check('summary counts each status', s.total === 4 && s.known === 2 && s.learning === 1 && s.new === 1, JSON.stringify(s));
    const other = A.key('3x3', 'OLL', 'OLL 1');
    A.setStatus(other, 'known');
    check('reset forgets the cases it is given', A.reset(keys) === 3 && A.summary(keys).known === 0);
    check('...and nothing else', A.status(other) === 'known');
}

/* ---- damaged or missing storage ---- */
{
    const junk = fakeStorage({ [P.STORAGE_KEY]: '{not json' });
    const A = P.create(junk);
    check('unreadable storage reads as no progress', A.status('x|y|z') === 'new');
    A.setStatus('x|y|z', 'known');
    check('...and is replaced on the next save', JSON.parse(junk.getItem(P.STORAGE_KEY)).cases['x|y|z'].s === 'known');

    const odd = fakeStorage({ [P.STORAGE_KEY]: JSON.stringify({ v: 1, cases: {
        good: { s: 'known', t: [1000, 'x', -3, 2000], n: 2 },
        bad: { s: 'wizard' },
        nul: null,
    } }) });
    const B = P.create(odd);
    check('valid fields of a stored case are kept', B.status('good') === 'known' && B.stats('good').average === 1500);
    check('a stored status that does not exist is dropped', B.status('bad') === 'new');

    const newer = fakeStorage({ [P.STORAGE_KEY]: JSON.stringify({ v: 2, cases: { a: { s: 'known' } } }) });
    check('a format this code does not know is not misread', P.create(newer).status('a') === 'new');

    const broken = {
        getItem: () => { throw new Error('blocked'); },
        setItem: () => { throw new Error('blocked'); },
    };
    const C = P.create(broken);
    let threw = false;
    try { C.setStatus('k', 'learning'); C.record('k', 1000); } catch (e) { threw = true; }
    check('blocked storage does not throw', !threw);
    check('...and the visit still remembers', C.status('k') === 'learning' && C.stats('k').count === 1);
}

/* ---- dealing cases ---- */
{
    const A = P.create(fakeStorage());
    const keys = ['n', 'l', 'k'].map(n => A.key('3x3', 'PLL', n));
    A.setStatus(keys[1], 'learning');
    A.setStatus(keys[2], 'known');
    let w = A.weights(keys);
    check('untimed: learning > not learnt > known', w[1] > w[0] && w[0] > w[2], w.join(','));

    // Speed: two learning cases, one twice as slow as the other.
    const B = P.create(fakeStorage());
    const two = ['fast', 'slow', 'mid'].map(n => B.key('3x3', 'OLL', n));
    two.forEach(k => B.setStatus(k, 'learning'));
    [1000, 1000].forEach(ms => B.record(two[0], ms));
    [3000, 3000].forEach(ms => B.record(two[1], ms));
    [2000, 2000].forEach(ms => B.record(two[2], ms));
    w = B.weights(two);
    check('a slower case is dealt more often', w[1] > w[2] && w[2] > w[0], w.join(','));
    check('...but never more than 2.5x its status weight', w[1] <= 4 * 2.5 && w[0] >= 4 * 0.5, w.join(','));

    // Never the same case twice running.
    let repeat = false;
    let last = null;
    // mulberry32: a seeded generator, so the counts below are the same every run.
    let seed = 12345;
    const rng = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 500; i++) {
        const j = A.pick(keys, { rng, avoid: last });
        if (keys[j] === last) repeat = true;
        last = keys[j];
    }
    check('the case just dealt is not dealt again', !repeat);
    check('a single case is always dealt', A.pick([keys[0]], { avoid: keys[0] }) === 0);
    check('no cases, nothing dealt', A.pick([], {}) === -1);

    // Over many deals, the learning case comes up most and the known one least.
    const counts = [0, 0, 0];
    for (let i = 0; i < 6000; i++) counts[A.pick(keys, { rng })]++;
    check('dealt by weight: learning most, known least', counts[1] > counts[0] && counts[0] > counts[2], counts.join(','));

    const flat = [0, 0, 0];
    for (let i = 0; i < 6000; i++) flat[A.pick(keys, { rng, weighted: false })]++;
    check('unweighted: every case about as often', flat.every(c => c > 1700 && c < 2300), flat.join(','));
}

/* ---- preferences ---- */
{
    const st = fakeStorage();
    const A = P.create(st);
    check('a preference defaults', A.pref('weakFirst', true) === true);
    A.setPref('weakFirst', false);
    check('...and is remembered', P.create(st).pref('weakFirst', true) === false);
}

/* ---- the page ---- */
{
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const iProg = INDEX.indexOf('src="alg-progress.js');
    const iApp = INDEX.indexOf('src="app.js');
    check('index.html loads alg-progress.js before app.js', iProg > 0 && iProg < iApp);
    check('the trainer deals through AlgProgress.pick', /AlgProg(?:ress)?\.pick\(/.test(APP));
    check('the trainer records each time', /AlgProg(?:ress)?\.record\(/.test(APP));
    // The panel and the grid are drawn by renderAlgorithms, which the
    // language handler reaches through cs-algorithms-relabel; the trainer's
    // last-case box is redrawn there too.
    const relabel = APP.slice(APP.indexOf("document.addEventListener('cs-algorithms-relabel'"));
    check('a language change redraws the trainer\'s last case', /renderLastCase\(\)/.test(relabel.slice(0, 1500)));
    check('renderAlgorithms draws the progress panel', /_algProgCtx = \{[^}]*\};\s*renderAlgProgress\(\);/.test(APP));
    check('the trainer labels are translatable', ['algs.exit', 'algs.hint', 'algs.skip', 'algs.redo'].every(k => INDEX.includes(`data-i18n="${k}"`)));
    check('"Solving..." is translated', !/textContent = 'Solving\.\.\.'/.test(APP));

    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = new Set((INDEX.match(/data-i18n(?:-aria|-title)?="(algs\.prog\.[a-zA-Z]+)"/g) || []).map(m => m.split('"')[1]));
    (APP.match(/'algs\.prog\.[a-zA-Z]+'/g) || []).forEach(m => keys.add(m.slice(1, -1)));
    for (const st of ['new', 'learning', 'known']) keys.add(`algs.prog.${st}`);
    const missing = [...keys].filter(k => (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length !== 2);
    check('every progress string is in English and Portuguese', keys.size > 15 && !missing.length, missing.join(', '));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
