/* Tests reading a csTimer export (cstimer-import.js) and its place in the
   timer.

   Exports shaped as csTimer writes them, new (properties.sessionData) and
   old (sessionName / sessionScr): every penalty, the timestamps in
   seconds, the order of the sessions, each WCA event and its variants,
   the events the timer has not (left out and counted, never filed under
   another), broken solves and broken files. Then the page: the button,
   the file types, the script before timer.js on both timer pages, and
   the strings in both languages.

   Run: node scripts/test_cstimer_import.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const CI = require(path.join(ROOT, 'cstimer-import.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const throwsWith = (fn, msg) => { try { fn(); return false; } catch (e) { return e.message === msg; } };

// A solve as csTimer writes it: [[penalty, ms], scramble, comment, seconds]
const S = (pen, ms, ts, scr) => [[pen, ms], scr || "R U R' U'", '', ts];

/* ---- a modern export -------------------------------------------- */
{
    const exp = {
        session1: [S(0, 9120, 1700000300), S(2000, 10450, 1700000100), S(-1, 12000, 1700000200)],
        session2: [S(0, 2310, 1700001000)],
        session3: [S(0, 61000, 1700002000)],
        session4: [S(0, 1500, 1700003000)],
        session5: [],
        session6: [S(0, 45000, 1700004000)],
        properties: {
            sessionData: JSON.stringify({
                1: { name: 'Main', opt: {}, rank: 2 },
                2: { name: '2x2', opt: { scrType: '222so' }, rank: 1 },
                3: { name: 'Blind', opt: { scrType: '333ni' }, rank: 3 },
                4: { name: 'PLL practice', opt: { scrType: 'pll' }, rank: 4 },
                5: { name: 'Empty', opt: { scrType: '444wca' }, rank: 5 },
                6: { name: 3, opt: { scrType: 'mgmp' }, rank: 6 },
            }),
        },
    };
    check('recognised as csTimer', CI.isCsTimer(exp));
    const r = CI.parse(JSON.stringify(exp));
    check('sessions in csTimer\'s own order (rank)', r.sessions.map(s => s.name).join('|') === '2x2|Main|3', r.sessions.map(s => s.name).join('|'));
    const main = r.sessions.find(s => s.name === 'Main');
    check('no scramble type means 3x3', main.event === '333');
    check('2x2 random-state is 2x2', r.sessions[0].event === '222');
    check('megaminx', r.sessions.find(s => s.name === '3').event === 'minx');
    check('a number as a name becomes text', r.sessions[2].name === '3');
    check('solves oldest first', main.solves.map(s => s.timestamp).join() === '1700000100000,1700000200000,1700000300000');
    check('timestamps from seconds to milliseconds', main.solves[0].timestamp === 1700000100000);
    check('+2 kept as +2 on the raw time', main.solves[0].penalty === '+2' && main.solves[0].time === 10450);
    check('DNF kept with its time', main.solves[1].penalty === 'DNF' && main.solves[1].time === 12000);
    check('no penalty', main.solves[2].penalty === '' && main.solves[2].time === 9120);
    check('the scramble comes over', main.solves[2].scramble === "R U R' U'");
    check('3BLD left out and counted', r.skipped.some(k => k.name === 'Blind' && k.label === '3BLD' && k.count === 1));
    check('a PLL training set is left out (not filed as 3x3)', r.skipped.some(k => k.name === 'PLL practice' && k.count === 1) && !r.sessions.some(s => s.name === 'PLL practice'));
    check('an empty session is not imported', !r.sessions.some(s => s.name === 'Empty') && !r.skipped.some(k => k.name === 'Empty'));
    check('the total', r.total === 5, r.total);
    check('a key per session, from its number and first solve', main.key === 'cstimer:1:1700000100000');
}

/* ---- an old export ------------------------------------------------ */
{
    const exp = {
        session1: [S(0, 8000, 1500000000)],
        session2: [S(0, 30000, 1500000100)],
        properties: {
            sessionName: JSON.stringify({ 1: 'Old main', 2: 'Old OH' }),
            sessionScr: JSON.stringify({ 1: '333', 2: '333oh' }),
        },
    };
    const r = CI.parse(exp);
    check('old names', r.sessions.map(s => s.name).join('|') === 'Old main|Old OH');
    check('old scramble types: OH', r.sessions[1].event === '333oh');
    check('no properties at all still reads', CI.parse({ session1: [S(0, 9000, 1)] }).sessions[0].name === '1');
}

/* ---- every WCA event of the timer ---------------------------------- */
{
    const want = { '333': '333', '222so': '222', '444wca': '444', '555wca': '555', '666wca': '666', '777wca': '777', '333oh': '333oh', pyrso: 'pyram', skbso: 'skewb', sqrs: 'sq1', mgmp: 'minx', clkwca: 'clock' };
    for (const [t, e] of Object.entries(want)) check(`${t} → ${e}`, CI.eventFor(t) === e, CI.eventFor(t));
    for (const t of ['333ni', '444bld', '555bld', 'r3ni', '333fm', 'oll', 'zbll', 'cross', 'nonsense']) check(`${t} is left out`, CI.eventFor(t) === null);
}

/* ---- single solves -------------------------------------------------- */
{
    check('+4 is a +2 with two seconds more on the time', (s => s.penalty === '+2' && s.time === 11000)(CI.solveFrom([[4000, 9000], 'R', '', 1])));
    check('a DNF with no time still counts', CI.solveFrom([[-1, 0], 'R', '', 1]).penalty === 'DNF');
    check('a zero that is not a DNF is not a solve', CI.solveFrom([[0, 0], 'R', '', 1]) === null);
    check('an odd penalty is not a solve', CI.solveFrom([[1500, 9000], 'R', '', 1]) === null);
    check('a negative time is not a solve', CI.solveFrom([[0, -5], 'R', '', 1]) === null);
    check('not an array', CI.solveFrom('x') === null && CI.solveFrom([5]) === null);
    check('a timestamp already in ms stays', CI.solveFrom([[0, 9000], 'R', '', 1700000000000]).timestamp === 1700000000000);
    check('no timestamp is 0', CI.solveFrom([[0, 9000], 'R']).timestamp === 0);
    const r = CI.parse({ session1: [S(0, 9000, 5), 'junk', [[0]], S(0, 9100, 6)] });
    check('broken solves are dropped, the rest kept', r.total === 2);
}

/* ---- broken files --------------------------------------------------- */
{
    check('not JSON', throwsWith(() => CI.parse('{oops'), 'not-json'));
    check('a CubingHQ backup is not a csTimer export', !CI.isCsTimer({ sessions: {}, sessionOrder: [] }) && throwsWith(() => CI.parse({ sessions: {} }), 'not-cstimer'));
    check('an array is not an export', !CI.isCsTimer([]));
    check('broken sessionData does not stop it', CI.parse({ session1: [S(0, 9000, 1)], properties: { sessionData: '{nope' } }).total === 1);
}

/* ---- the pages ---------------------------------------------------- */
{
    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        check(`${page}: the csTimer button`, html.includes('id="cs-btn-import-cstimer"'));
        check(`${page}: the file picker takes csTimer's .txt`, /id="cs-import-file" accept="[^"]*\.txt/.test(html));
        const iC = html.indexOf('src="cstimer-import.js'), iT = html.indexOf('src="timer.js');
        check(`${page}: the reader loads before timer.js`, iC > 0 && iT > iC);
    }
    const timer = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
    check('the timer hands csTimer files to the reader', /CsTimerImport\.isCsTimer\(data\)/.test(timer) && /function importCsTimer/.test(timer));
    check('it adds sessions, never replaces them, without asking first', /if \(!confirm\(msg\)\) return;/.test(timer));
    check('if the storage is full nothing is imported', /timer\.cst\.full/.test(timer) && /TSTATE\.sessions = b\.sessions/.test(timer));

    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set((timer.match(/T\('timer\.cst\.[\w.]+'/g) || []).map(k => k.slice(3, -1)))].concat(['timer.cst.btn', 'timer.cst.how']);
    check('the import has its strings', keys.length >= 9, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
