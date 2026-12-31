/* Tests the mean of 3 of the timer: 6x6, 7x7 and Clock.

   Their first average was worked out over the last five solves and only
   named Mean-3, so three solves showed a dash and five showed the mean
   of the five. It is the mean of the last three, in the session stats,
   in the records over every session and in the notice of a new one.

   Run: node scripts/test_timer_mean3.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const Stats = require(path.join(ROOT, 'cube-stats.js'));
const P = require(path.join(ROOT, 'timer-pbs.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const solves = (...secs) => secs.map(s => (s === 'DNF' ? { time: 1000, penalty: 'DNF' } : { time: s * 1000, penalty: '' }));
const two = (ms) => (ms === null ? null : ms === Infinity ? 'DNF' : (ms / 1000).toFixed(2));

/* ---- the session stats, as the timer draws them -------------------- */
const timer = read('timer.js');
const from = timer.indexOf('function renderStatsPanel()');
const source = timer.slice(from, timer.indexOf('// The records of this event over every session', from));
check('found the stats panel renderer', from !== -1 && source.length > 200);

/** The first row of the averages, and what the phone's card is told. */
function panel(event, list) {
    const el = { innerHTML: '' };
    let told = null;
    const env = {
        ...Stats, $: () => el, getSession: () => ({ event, solves: list }),
        EVENT_INFO: { 333: { format: 'ao5' }, 666: { format: 'mo3' }, 777: { format: 'mo3' } },
        isMo3Event: (ev) => ev === '666' || ev === '777',
        sessionLabel: () => '', publishHeadlineStats: (s) => { told = s; }, pbBlock: () => '',
        T: (key, fallback) => fallback, fmt: two, fmtMean: two,
    };
    new Function(...Object.keys(env), `${source}; renderStatsPanel();`)(...Object.values(env));
    const row = /<tbody><tr><th scope="row">([^<]*)<\/th><td[^>]*>([^<]*)<\/td><td[^>]*>([^<]*)<\/td>/.exec(el.innerHTML.replace(/<tbody>\s+/, '<tbody>'));
    return { row: row ? row.slice(1).join(' ') : null, told };
}
for (const ev of ['666', '777']) {
    const at = (...secs) => panel(ev, solves(...secs)).row;
    check(`${ev}: two solves have no mean yet`, at(10, 20) === 'Mean-3 — —', at(10, 20));
    check(`${ev}: three solves have their mean`, at(10, 20, 30) === 'Mean-3 20.00 20.00', at(10, 20, 30));
    check(`${ev}: five solves use the last three, and keep the best`, at(10, 20, 30, 40, 90) === 'Mean-3 53.33 20.00', at(10, 20, 30, 40, 90));
    check(`${ev}: a DNF in the last three is a DNF`, at(10, 20, 30, 'DNF') === 'Mean-3 DNF 20.00', at(10, 20, 30, 'DNF'));
    check(`${ev}: a DNF before them does not count`, at('DNF', 10, 20, 30) === 'Mean-3 20.00 20.00', at('DNF', 10, 20, 30));
}
const big = panel('666', solves(10, 20, 30)).told, small = panel('333', solves(10, 20, 30, 40, 90)).told;
check('the card on the phone gets the same mean, by its name', big.ao5 === '20.00' && big.avgLabel === 'Mean-3', JSON.stringify(big));
check('3x3 is still an average of five', small.ao5 === '30.00' && small.avgLabel === 'Ao5', JSON.stringify(small));
check('...that needs five', panel('333', solves(10, 20, 30)).row === 'Ao5 — —');

/* ---- the records over every session -------------------------------- */
{
    const s = { event: '666', solves: solves(10, 20, 30) };
    const pb = P.compute([s], '666', true);
    check('the record of three solves is their mean', pb.ao5 === 20000, pb.ao5);
    s.solves.push(...solves(40));
    check('a slower mean beats nothing', P.afterSolve(pb, s.solves, true).length === 0 && pb.ao5 === 20000, pb.ao5);
    s.solves.push(...solves(12), ...solves(5));
    const gained = P.afterSolve(pb, s.solves, true).find(g => g.kind === 'ao5');
    check('a faster one is the new record', !!gained && gained.value === 19000 && gained.before === 20000, JSON.stringify(gained));
    check('...the same one as counting it all again', P.compute([s], '666', true).ao5 === pb.ao5);
    const apart = [{ event: '666', solves: solves(10, 20) }, { event: '666', solves: solves(30) }];
    check('no mean across two sessions', P.compute(apart, '666', true).ao5 === null);
    check('3x3 records still need five', P.compute([{ event: '333', solves: solves(10, 20, 30) }], '333', false).ao5 === null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
