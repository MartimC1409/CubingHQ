/* Tests the times of free play on the virtual cube (vcube-times.js).

   The averages are the timer's (cube-stats.js): checked by hand on known
   lists, and against cube-stats.js itself. Then the store: a solve kept,
   one deleted, all deleted, what survives a reload, what a broken or
   foreign entry becomes, the limits on how much is kept. Then the page:
   the panel and the line in index.html, the script after the clock and
   the stats, the clock telling the page a solve is done, and every
   string in both languages.

   Run: node scripts/test_vcube_times.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const VT = require(path.join(ROOT, 'vcube-times.js'));
const Stats = require(path.join(ROOT, 'cube-stats.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function memory() {
    const m = new Map();
    return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: k => { m.delete(k); },
        _m: m,
    };
}
const solve = (ms, extra) => Object.assign({ totalMs: ms, scramble: "R U R' U'", log: [{ move: 'y', ms: 0 }, { move: 'R', ms: 0 }, { move: 'U', ms: ms }], inspectionMs: 1200 }, extra || {});
const fromTimes = ms => ms.map((t, i) => ({ id: String(i), time: t }));

/* ---- the numbers --------------------------------------------------- */
{
    const s = VT.summary([]);
    check('nothing yet: no averages', s.count === 0 && s.ao5 === null && s.ao12 === null && s.best === null && s.mean === null);

    const four = VT.summary(fromTimes([10000, 11000, 12000, 13000]));
    check('four solves: no ao5', four.ao5 === null && four.best === 10000);

    // ao5 leaves out the best and the worst: (11 + 12 + 13) / 3
    const five = VT.summary(fromTimes([10000, 11000, 12000, 13000, 20000]));
    check('ao5 is the mean of the middle three', five.ao5 === 12000, five.ao5);
    check('the mean counts every solve', five.mean === 13200, five.mean);
    check('best single', five.best === 10000);
    check('best ao5 with five solves is the ao5', five.bestAo5 === 12000);
    check('no ao12 with five', five.ao12 === null && five.bestAo12 === null);

    // ao12 leaves out one best and one worst of twelve
    const t12 = [9000, 10000, 10500, 11000, 11500, 12000, 12500, 13000, 13500, 14000, 30000, 8000];
    const s12 = VT.summary(fromTimes(t12));
    const mid = t12.slice().sort((a, b) => a - b).slice(1, -1);
    check('ao12 is the mean of the middle ten', Math.abs(s12.ao12 - mid.reduce((a, b) => a + b, 0) / 10) < 1e-9, s12.ao12);
    check('ao5 is of the last five', s12.ao5 === Stats.getAverage(t12.slice(-5).map(t => ({ time: t, penalty: '' })), 5));

    // The same as the timer, on a long random list
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const many = Array.from({ length: 60 }, () => 6000 + Math.floor(rnd() * 9000));
    const sm = VT.summary(fromTimes(many));
    const solves = many.map(t => ({ time: t, penalty: '' }));
    check('ao5 as the timer', sm.ao5 === Stats.getAverage(solves, 5));
    check('ao12 as the timer', sm.ao12 === Stats.getAverage(solves, 12));
    check('best ao5 as the timer', sm.bestAo5 === Stats.getBestAverage(solves, 5));
    check('best ao12 as the timer', sm.bestAo12 === Stats.getBestAverage(solves, 12));

    const roll = VT.rolling(fromTimes(many));
    check('one row of averages per solve', roll.length === many.length);
    check('no ao5 before the fifth', roll.slice(0, 4).every(r => r.ao5 === null) && roll[4].ao5 !== null);
    check('no ao12 before the twelfth', roll.slice(0, 11).every(r => r.ao12 === null) && roll[11].ao12 !== null);
    let same = true;
    for (let i = 0; i < many.length; i++) {
        const upTo = solves.slice(0, i + 1);
        const a5 = Stats.getAverage(upTo, 5), a12 = Stats.getAverage(upTo, 12);
        if (roll[i].ao5 !== a5 || roll[i].ao12 !== a12) { same = false; break; }
    }
    check('each row: the ao5 and ao12 ending on that solve', same);
}

/* ---- how they are written ---------------------------------------- */
{
    check('single is cut to the hundredth', VT.fmtSingle(9876) === '9.87');
    check('average is rounded to the hundredth', VT.fmtAvg(9876) === '9.88');
    check('a minute and more', VT.fmtSingle(83456) === '1:23.45');
    check('nothing to show is a dash', VT.fmtSingle(null) === '—' && VT.fmtAvg(null) === '—');
    check('rounding up across a second', VT.fmtAvg(9996) === '10.00');
}

/* ---- the store ----------------------------------------------------- */
{
    const mem = memory();
    const st = VT.createStore(mem);
    check('empty at first', st.list().length === 0);
    const a = st.add(solve(9120), 1000);
    const b = st.add(solve(10450), 2000);
    const c = st.add(solve(8730), 3000);
    check('three kept, oldest first', st.list().map(s => s.time).join() === '9120,10450,8730');
    check('each has its own id', new Set([a.id, b.id, c.id]).size === 3);
    check('moves count layer turns, not cube turns', a.moves === 2, a.moves);
    check('the moves and the scramble are kept for the analysis', a.log.length === 3 && a.scramble === "R U R' U'" && a.inspectionMs === 1200);

    // A reload: a new store on the same storage
    const again = VT.createStore(mem);
    check('kept after a reload', again.list().map(s => s.id).join() === [a.id, b.id, c.id].join());

    check('delete one', again.remove(b.id) === true && again.list().map(s => s.time).join() === '9120,8730');
    check('deleting one that is not there changes nothing', again.remove('nope') === false && again.list().length === 2);
    check('the deletion is saved', VT.createStore(mem).list().length === 2);
    check('get by id', again.get(c.id).time === 8730 && again.get(b.id) === null);

    again.clear(5000);
    check('delete all', again.list().length === 0);
    check('...and nothing left after a reload', VT.createStore(mem).list().length === 0);
    check('...but when it happened is kept, for the account sync', JSON.parse(mem.getItem(VT.STORAGE_KEY)).clearedAt === 5000);
}

/* ---- penalties ------------------------------------------------------ */
{
    const mem = memory();
    const st = VT.createStore(mem);
    const ids = [9000, 10000, 11000, 12000, 13000].map((t, i) => st.add(solve(t), 1000 + i).id);
    check('+2', st.setPenalty(ids[0], '+2') && st.get(ids[0]).penalty === '+2' && st.get(ids[0]).editedAt > 0);
    check('a +2 counts two seconds more', VT.effective(st.get(ids[0])) === 11000);
    check('written as "11.00+"', VT.fmtSolve(st.get(ids[0])) === '11.00+');
    st.setPenalty(ids[1], 'DNF');
    check('a DNF is written DNF', VT.fmtSolve(st.get(ids[1])) === 'DNF');
    const s = VT.summary(st.list());
    check('a DNF is out of the best single', s.best === 11000, s.best);
    check('...and out of the mean', s.mean === (11000 + 11000 + 12000 + 13000) / 4, s.mean);
    check('one DNF in an ao5 is left out', s.ao5 === 12000, s.ao5);
    st.setPenalty(ids[2], 'DNF');
    check('two DNFs make the ao5 a DNF', VT.summary(st.list()).ao5 === Infinity && VT.fmtAvg(Infinity) === 'DNF');
    check('the rolling ao5 too', VT.rolling(st.list())[4].ao5 === Infinity);
    st.setPenalty(ids[2], '');
    check('back to OK', !st.get(ids[2]).penalty);
    check('a made-up penalty is refused', st.setPenalty(ids[3], '+4') === false);
    check('penalties survive a reload', VT.createStore(mem).get(ids[0]).penalty === '+2' && VT.createStore(mem).get(ids[1]).penalty === 'DNF');
    st.remove(ids[4]);
    check('a deletion is remembered for the sync', st.snapshot().deleted.includes(ids[4]));
    st.replace({ solves: st.snapshot().solves.concat([{ id: 'other', time: 8000, at: 999 }]), deleted: ['x'], clearedAt: 7 });
    check('replace puts back a merged list, oldest first', st.list()[0].id === 'other' && st.snapshot().clearedAt === 7);
}
{
    // What is not a solve is not kept
    const st = VT.createStore(memory());
    check('no time: not kept', st.add({ scramble: 'R', log: [] }) === null);
    check('zero: not kept', st.add(solve(0)) === null);
    check('over an hour: not kept', st.add(solve(60 * 60 * 1000 + 1)) === null);
    check('nothing: not kept', st.add(null) === null);
    check('none of those in the list', st.list().length === 0);
}
{
    // A broken or foreign entry in the storage
    const mem = memory();
    mem.setItem(VT.STORAGE_KEY, '{not json');
    check('broken storage reads as empty', VT.createStore(mem).list().length === 0);
    mem.setItem(VT.STORAGE_KEY, JSON.stringify({ v: 1, solves: [
        { id: 'a', time: 9000, at: 1 },
        { id: 'b', time: 'x' },
        { time: 9500 },
        { id: 'c', time: 8000, log: [{ move: 'R', ms: 0 }, { move: 3 }] },
        null,
    ] }));
    const l = VT.createStore(mem).list();
    check('only the real solves survive', l.map(s => s.id).join() === 'a,c', l.map(s => s.id).join());
    check('a broken move log is dropped, the time kept', l[1].time === 8000 && !l[1].log);
}
{
    // Limits: the oldest go first; only the newest keep their moves
    const mem = memory();
    const st = VT.createStore(mem);
    for (let i = 0; i < VT.MAX_SOLVES + 5; i++) st.add(solve(5000 + i), 1000 + i);
    const l = st.list();
    check('no more than the limit', l.length === VT.MAX_SOLVES, l.length);
    check('the oldest went first', l[0].time === 5005 && l[l.length - 1].time === 5000 + VT.MAX_SOLVES + 4);
    check('only the newest keep their moves', l.filter(s => s.log).length === VT.MAX_LOGS && !!l[l.length - 1].log && !l[0].log);
}
{
    // A full storage: the times are kept without their moves
    let calls = 0;
    const full = memory();
    const setItem = full.setItem;
    full.setItem = (k, v) => { calls++; if (String(v).includes('"log"')) throw new Error('QuotaExceededError'); setItem(k, v); };
    const st = VT.createStore(full);
    st.add(solve(9000));
    const saved = JSON.parse(full.getItem(VT.STORAGE_KEY));
    check('full storage: the time is still saved', saved && saved.solves.length === 1 && saved.solves[0].time === 9000 && !saved.solves[0].log, calls);
}

/* ---- the page ------------------------------------------------------ */
{
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('the panel is in the virtual cube view', /<div class="vcube-stage">[\s\S]*?<section class="vs-panel" id="vs-panel"/.test(INDEX));
    check('...and the line under the clock', INDEX.includes('<div class="vs-strip" id="vs-strip" hidden></div>'));
    const iStats = INDEX.indexOf('src="cube-stats.js'), iReplay = INDEX.indexOf('src="vcube-replay.js'), iTimes = INDEX.indexOf('src="vcube-times.js');
    check('the script loads after the stats and the clock', iStats > 0 && iReplay > 0 && iTimes > iReplay && iTimes > iStats);

    const replay = fs.readFileSync(path.join(ROOT, 'vcube-replay.js'), 'utf8');
    check('the clock says when a solve is done', /dispatchEvent\(new CustomEvent\('vcube-solve-done', \{ detail: st\.last \}\)\)/.test(replay));
    const src = fs.readFileSync(path.join(ROOT, 'vcube-times.js'), 'utf8');
    check('...and the times listen for it', src.includes("addEventListener('vcube-solve-done'"));
    check('delete all asks first', /confirm\(/.test(src));

    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set((src.match(/T\('vs\.[\w.]+'/g) || []).map(k => k.slice(3, -1)))];
    check('the page has strings', keys.length >= 12, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
