/* Tests what the simulator says against the timer: the difference between
   a round and the recent average of the same event, the attempts of a past
   simulation, and the differences of one event in order.

   The code is taken out of app.js and run with the real tr-comp.js, so a
   change to the shipped files cannot escape this test.

   Run: node scripts/test_sim_compare.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}

/** Pulls a run of source out of app.js, from one text up to another. */
function slice(from, to) {
    const start = SRC.indexOf(from), end = SRC.indexOf(to, start + 1);
    if (start === -1 || end === -1) throw new Error(`not found in app.js: ${start === -1 ? from : to}`);
    return SRC.slice(start, end);
}

// The timer as it is kept on the device; tr-comp.js reads it from there or from TimerModule.
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const Comp = require('../tr-comp.js');

const NOW = Date.parse('2027-01-01T12:00:00Z'), DAY = 864e5;
const solve = (ms, daysAgo, penalty) => ({ time: ms, penalty: penalty || '', timestamp: NOW - daysAgo * DAY });
const timer = (solves, event) => store.set('cstimer_data_v2', JSON.stringify({ sessions: { a: { event: event || '333', solves } } }));
const times = (n, ms, daysAgo) => Array.from({ length: n }, () => solve(ms, daysAgo || 1));

function page(history) {
    const items = [], trend = { innerHTML: '', hidden: true }, empty = { style: {} };
    const list = { querySelectorAll: () => items.map(el => ({ remove() { items.splice(items.indexOf(el), 1); } })), appendChild: el => items.push(el) };
    const box = {
        window: {}, state: { history },
        document: { createElement: () => ({ className: '', innerHTML: '' }) },
        $: q => ({ '#history-list': list, '#history-empty': empty, '#sim-trend': trend }[q]),
        i18nT: (key, fallback) => fallback, getRoundName: n => `Round ${n}`,
        EVENT_NAMES: { '333': '3x3x3', '222': '2x2x2', '333fm': '3x3 FMC', '333bf': '3x3 BLD' },
        esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
        formatTime: require('../record-format.js').formatTime,
    };
    box.window.TR = { comp: Comp };
    vm.createContext(box);
    vm.runInContext(`${slice('    function calculateAverage(solves) {', '    // ========== MANUAL TIMER STATE')}
        ${slice('    // ========== AGAINST THE TIMER ==========', '    // ========== HISTORY ==========')}
        ${slice('    function renderHistory() {', '    function clearHistory() {')}
        this.api = { calculateAverage, againstTimer, timerSentence, renderHistory };`, box);
    return { ...box.api, items, trend };
}
const round = (average, more) => ({ id: NOW, date: new Date(NOW).toISOString(), compName: 'X', event: '333', round: 1, numRounds: 3, average, best: 9, placement: 1, total: 9, solves: [], ...more });
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// ---- the difference -------------------------------------------------------
{
    const P = page([]);
    timer([...times(4, 16000), solve(16250, 1, '+2'), solve(99000, 1, 'DNF')]);          // 16, 16, 16, 16, 18.25: 16.45
    let v = P.againstTimer(round(18.9));
    check('the round less the recent average of the timer, +2 in and DNF out', v && v.usual === 16.45 && v.gap === 2.45, v);
    check('the sentence says both and the difference', P.timerSentence(round(18.9), v, true) === 'You did 18.90. On the timer, your recent average is 16.45: 2.45 s more here.', P.timerSentence(round(18.9), v, true));
    check('faster than the timer is said too', /: 1\.45 s less here/.test(P.timerSentence(round(15), P.againstTimer(round(15)), true)));
    check('and so is the same', /: the same here/.test(P.timerSentence(round(16.45), P.againstTimer(round(16.45)), true)));
    check('a past round says it was', /recent average was 16\.45/.test(P.timerSentence(round(18.9), v, false)));
    check('a minute or more reads as a time', /: 1:03\.55 more here/.test(P.timerSentence(round(80), P.againstTimer(round(80)), true)), P.timerSentence(round(80), P.againstTimer(round(80)), true));
    check('a DNF average shows nothing, before and after storage', [Infinity, null, undefined].every(a => P.againstTimer(round(a)) === null && P.timerSentence(round(a), null, true) === ''));
    check('another event is not compared with this one', P.againstTimer(round(5, { event: '222' })).missing === 5);
    check('FMC is not a time', P.againstTimer(round(30, { event: '333fm' })) === null);
    timer(times(5, 60000), '333bf');
    check('blindfolded, an average against an average', P.againstTimer(round(70, { event: '333bf' })).gap === 10);

    timer(times(3, 16000));
    v = P.againstTimer(round(18.9));
    check('too few: says how many are missing', v.missing === 2 && /2 more 3x3x3 solves/.test(P.timerSentence(round(18.9), v, true)), P.timerSentence(round(18.9), v, true));
    timer(times(4, 16000));
    check('one missing, in the singular', /1 more 3x3x3 solve there/.test(P.timerSentence(round(18.9), P.againstTimer(round(18.9)), true)));
    store.clear();
    check('no timer at all: five missing', P.againstTimer(round(18.9)).missing === 5);

    timer([...times(10, 30000, 9), ...times(50, 16000, 1)]);
    check('recent is the last fifty', P.againstTimer(round(18)).usual === 16);
    timer([...times(5, 20000, 9), ...times(50, 10000, 1)]);
    check('a past round is compared with the timer of that day', P.againstTimer(round(22, { date: new Date(NOW - 5 * DAY).toISOString() })).gap === 2);
    check('what was kept with the round wins over the timer of today', P.againstTimer(round(22, { usual: 21 })).gap === 1);

    timer(times(5, 12000));
    globalThis.TimerModule = { state: { loaded: false, sessions: {} } };
    check('a timer not opened yet is read from the device', P.againstTimer(round(13)).gap === 1);
    globalThis.TimerModule = { state: { loaded: true, sessions: { a: { event: '333', solves: times(5, 11000) } } } };
    check('an open timer is read from the page', P.againstTimer(round(13)).gap === 2);
    delete globalThis.TimerModule;
}

// ---- a past simulation ----------------------------------------------------
{
    timer(times(5, 16000));
    const solves = [{ time: 12.34, penalty: 'none', result: 12.34 }, { time: 13, penalty: '+2', result: 15 }, { time: 0, penalty: 'dnf', result: Infinity }, { time: 20, penalty: 'none', result: 20 }, { time: 18, penalty: 'none', result: 18 }];
    const kept = JSON.parse(JSON.stringify([round(17.67, { solves }), round(Infinity, { solves }), round(17, { solves: undefined }), round(17, { compName: '<b>', solves })]));
    const P = page(kept);
    P.renderHistory();
    const html = P.items.map(i => i.innerHTML), list = html[0].slice(html[0].indexOf('<details'));
    check('every simulation is on the list', html.length === 4);
    check('its attempts are there, in order, with +2 and DNF', /12\.34 .*15\.00 \(\+2\) .*DNF .*20\.00 .*18\.00/.test(text(list)), text(list));
    check('...and nothing is null, NaN or Infinity', !/null|NaN|Infinity|undefined/.test(html.join('')));
    check('the difference is on the card', /recent average was 16\.00: 1\.67 s more here/.test(text(html[0])), text(html[0]));
    check('a DNF average has the attempts and no difference', /<details/.test(html[1]) && !/recent average/.test(html[1]));
    check('one kept without its attempts still shows', /17\.00/.test(html[2]) && !/<details/.test(html[2]));
    check('the name cannot carry markup', !/<b>/.test(html[3]));
}

// ---- in order -------------------------------------------------------------
{
    const at = (n, average, usual, more) => round(average, { id: NOW - n * DAY, date: new Date(NOW - n * DAY).toISOString(), usual, ...more });
    store.clear();
    let P = page([at(1, 17, 16), at(2, 18, 16)]);
    P.renderHistory();
    check('two rounds are not a trend', P.trend.hidden && P.trend.innerHTML === '');
    P = page([at(1, 15.5, 16), at(2, 18, 16), at(3, null, 16), at(4, 9, 9, { event: '222' }), at(5, 19, 16)]);
    P.renderHistory();
    check('three are, oldest first, without the DNF and the other event', !P.trend.hidden && /3x3x3/.test(P.trend.innerHTML) && !/2x2x2/.test(P.trend.innerHTML) && /\+3\.00 s → \+2\.00 s → −0\.50 s/.test(text(P.trend.innerHTML)), P.trend.innerHTML);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
