/* Tests the personal bests over every session (timer-pbs.js) and their
   place in the timer.

   The records against the timer's own session stats (cube-stats.js) on
   random sessions with +2s and DNFs; an average never spanning two
   sessions; other events left out; what one more solve beats, and what
   it does not (the first ao5 ever, a DNF, a tie); which events are a
   mean of 3, in the timer and in the profile; the cache; and a
   session of thirty thousand solves (a csTimer import) staying quick.
   Then the page: the script order, the notice, the setting, the
   strings.

   Run: node scripts/test_timer_pbs.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const P = require(path.join(ROOT, 'timer-pbs.js'));
const Stats = require(path.join(ROOT, 'cube-stats.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const solve = (ms, pen) => ({ time: ms, penalty: pen || '' });
const randomSession = (event, n) => ({
    event,
    solves: Array.from({ length: n }, () => solve(7000 + Math.floor(rnd() * 8000), rnd() < 0.05 ? 'DNF' : rnd() < 0.08 ? '+2' : '')),
});
const num = v => (v === null || !isFinite(v) ? null : v);

/* ---- the records match the session stats ------------------------ */
{
    const sessions = [randomSession('333', 140), randomSession('333', 60), randomSession('222', 50), randomSession('333', 3)];
    const pb = P.compute(sessions, '333', false);
    const own = sessions.filter(s => s.event === '333');
    const bestOf = f => own.map(f).filter(v => v !== null).reduce((a, b) => (a === null || b < a ? b : a), null);
    check('single = the best single of any 3x3 session', pb.single === bestOf(s => num(Stats.getBestSingle(s.solves))));
    for (const [k, n] of [['ao5', 5], ['ao12', 12], ['ao100', 100]]) {
        check(`${k} = the best ${k} of any 3x3 session (as the session stats)`, pb[k] === bestOf(s => num(Stats.getBestAverage(s.solves, n))), `${pb[k]} vs ${bestOf(s => num(Stats.getBestAverage(s.solves, n)))}`);
    }
    const two = P.compute(sessions, '222', false);
    check('another event has its own records', two.single === num(Stats.getBestSingle(sessions[2].solves)));
    check('an event with no sessions has none', JSON.stringify(P.compute(sessions, 'clock', true)) === '{"single":null,"ao5":null,"ao12":null,"ao100":null}');
}

/* ---- an average stays inside one session --------------------------- */
{
    // Two sessions of three fast solves each: six fast solves in all,
    // but never five in a row in one session, so no ao5.
    const a = { event: '333', solves: [solve(5000), solve(5000), solve(5000)] };
    const b = { event: '333', solves: [solve(5000), solve(5000), solve(5000)] };
    const pb = P.compute([a, b], '333', false);
    check('no ao5 across two sessions', pb.ao5 === null && pb.single === 5000);
}

/* ---- DNFs and penalties ------------------------------------------ */
{
    const s = { event: '333', solves: [solve(6000, 'DNF'), solve(9000, '+2'), solve(10000), solve(12000), solve(13000), solve(14000)] };
    const pb = P.compute([s], '333', false);
    check('a DNF is never the best single', pb.single === 10000, pb.single);
    check('+2 counts as two seconds more', P.compute([{ event: '333', solves: [solve(9000, '+2')] }], '333', false).single === 11000);
    const dnfs = { event: '333', solves: [solve(9000, 'DNF'), solve(9000, 'DNF'), solve(9000), solve(9000), solve(9000)] };
    check('two DNFs in an ao5: no ao5', P.compute([dnfs], '333', false).ao5 === null);
}

/* ---- what one more solve beats ---------------------------------------- */
{
    const s = { event: '333', solves: [solve(10000), solve(11000), solve(12000), solve(10500)] };
    const pb = P.compute([s], '333', false);
    s.solves.push(solve(9000));
    const g1 = P.afterSolve(pb, s.solves, false);
    check('a faster single is a PB, with the one it beat', g1.length === 1 && g1[0].kind === 'single' && g1[0].value === 9000 && g1[0].before === 10000, JSON.stringify(g1));
    check('the first ao5 ever is recorded but not celebrated', pb.ao5 !== null && !g1.some(g => g.kind === 'ao5'));
    s.solves.push(solve(9000));
    const g2 = P.afterSolve(pb, s.solves, false);
    check('a tie is not a PB', !g2.some(g => g.kind === 'single'));
    check('a better ao5 is a PB', g2.some(g => g.kind === 'ao5' && g.before !== null && g.value < g.before), JSON.stringify(g2));
    const before = JSON.stringify(pb);
    s.solves.push(solve(5000, 'DNF'));
    const g3 = P.afterSolve(pb, s.solves, false);
    check('a DNF beats nothing', g3.filter(g => g.kind === 'single').length === 0);
    check('a slow solve changes nothing', (() => { const pb2 = JSON.parse(before); s.solves.push(solve(30000)); return P.afterSolve(pb2, s.solves, false).length === 0; })());
}

/* ---- which events are a mean of 3 ----------------------------------- */
{
    // The timer and the public profile each say it; both have to say the same.
    const timer = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
    const formats = [...timer.matchAll(/^ +'(\w+)': +\{ name: .*\bformat: '(\w+)'/gm)];
    const list = (/const MO3 = new Set\(\[([^\]]*)\]\)/.exec(fs.readFileSync(path.join(ROOT, 'profile.js'), 'utf8')) || ['', ''])[1];
    const inTimer = formats.filter(f => f[2] === 'mo3').map(f => f[1]).join();
    const inProfile = (list.match(/\w+/g) || []).join();
    check('every event of the timer has a format', formats.length === 12, formats.length);
    check('only 6x6 and 7x7 are a mean of 3 in the timer', inTimer === '666,777', inTimer);
    check('...and in the public profile', inProfile === '666,777', inProfile);
    const clock = [10000, 20000, 30000, 40000, 90000].map(ms => solve(ms));
    const mo3 = inTimer.split(',').includes('clock');
    check('Clock leaves out the best and the worst', P.compute([{ event: 'clock', solves: clock }], 'clock', mo3).ao5 === 30000);
    clock[4] = solve(90000, 'DNF');
    check('...so one DNF does not spoil its ao5', P.compute([{ event: 'clock', solves: clock }], 'clock', mo3).ao5 === 30000);
}

/* ---- the cache ------------------------------------------------------ */
{
    const sessions = [{ event: '333', solves: [solve(10000), solve(11000)] }];
    let builds = 0;
    const cache = P.createCache(() => { builds++; return sessions; }, () => false);
    check('built on first use', cache.get('333').single === 10000 && builds === 1);
    cache.get('333');
    check('then kept', builds === 1);
    // As the timer does it: the records before the solve, then the solve.
    cache.get('333');
    sessions[0].solves.push(solve(9500));
    const g = cache.solveAdded(sessions[0]);
    check('a new solve updates it without a rebuild', g.length === 1 && cache.get('333').single === 9500 && builds === 1);
    sessions[0].solves.splice(2, 1);
    cache.invalidate();
    check('after a deletion it is built again', cache.get('333').single === 10000 && builds === 2);
}

/* ---- big sessions stay quick ---------------------------------------- */
{
    const big = [randomSession('333', 30000)];
    const t0 = Date.now();
    const pb = P.compute(big, '333', false);
    const ms = Date.now() - t0;
    check('thirty thousand solves: records in well under two seconds', ms < 2000 && pb.ao100 !== null, `${ms} ms`);
    const t1 = Date.now();
    big[0].solves.push(solve(1000));
    const g = P.afterSolve(pb, big[0].solves, false);
    check('...and one more solve is checked at once', Date.now() - t1 < 50 && g.some(x => x.kind === 'single'));
}

/* ---- the pages ------------------------------------------------------ */
{
    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const iS = html.indexOf('src="cube-stats.js'), iP = html.indexOf('src="timer-pbs.js'), iT = html.indexOf('src="timer.js');
        check(`${page}: timer-pbs.js after the stats, before the timer`, iS > 0 && iP > iS && iT > iP);
        check(`${page}: the notice under the clock`, /id="cs-pb-toast" role="status" aria-live="polite" hidden/.test(html));
        check(`${page}: the setting`, html.includes('id="cs-setting-pb-notice"'));
    }
    const timer = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
    check('the records before the solve, then the solve', /pbCache\.get\(sess\.event\);[^\n]*\n\s*sess\.solves\.push\(solve\);\n\s*if \(pbCache\) showNewPB\(pbCache\.solveAdded\(sess\)\);/.test(timer));
    for (const fn of ['deleteLastSolve', 'deleteSolveById', 'setSolveTime', 'setSolvePenalty', 'markLastSolvePenalty', 'clearCurrentSession', 'deleteSession']) {
        const body = timer.slice(timer.indexOf(`function ${fn}(`), timer.indexOf('\n    }\n', timer.indexOf(`function ${fn}(`)));
        check(`${fn} starts the records again`, body.includes('pbsChanged()'));
    }
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set((timer.match(/T\('pb\.[\w.]+'/g) || []).map(k => k.slice(3, -1)))].concat(['timer.set.pbNotice']);
    check('the records have their strings', keys.length >= 6, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
