/* Tests the times behind an average (timer.js, cube-stats.js, timer-pbs.js).

   An average on the timer opens the solves it is made of: the ones that do
   not count in brackets, as in a competition, and the whole of it can be
   copied as text. What is listed has to be the very solves the number came
   from, whichever average it is.

   Run: node scripts/test_timer_average.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const Stats = require(path.join(ROOT, 'cube-stats.js'));
const P = require(path.join(ROOT, 'timer-pbs.js'));
const Core = require(path.join(ROOT, 'timer-core.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
let made = 0;
const solve = (s) => {
    const [, secs, pen] = /^([\d.]+)?(\+|DNF)?$/.exec(String(s));
    return { time: Math.round(Number(secs || 10) * 1000), penalty: pen === '+' ? '+2' : pen || '', scramble: `R${++made} U`, timestamp: Date.UTC(2026, 0, 1, 12, made) };
};
const solves = (...list) => list.map(solve);
const outOf = (parts) => parts.excluded.map((x, i) => (x ? i : null)).filter(i => i !== null).join();

/* ---- which solves count -------------------------------------------- */
{
    const five = Stats.getAverageParts(solves(12, 9, 15, 11, 13), 5);
    check('an Ao5 leaves out its best and its worst', outOf(five) === '1,2' && five.value === 12000, outOf(five));
    check('it is of the last five', Stats.getAverageParts(solves(1, 12, 9, 15, 11, 13), 5).solves[0].time === 12000);
    check('four solves have none', Stats.getAverageParts(solves(12, 9, 15, 11), 5) === null);
    const dnf = Stats.getAverageParts(solves(12, 9, 'DNF', 11, 13), 5);
    check('a DNF is the worst', outOf(dnf) === '1,2' && dnf.value === 12000, outOf(dnf));
    const two = Stats.getAverageParts(solves(12, 'DNF', 9, 'DNF', 13), 5);
    check('two DNFs: a DNF average, still two left out', two.value === Infinity && two.excluded.filter(Boolean).length === 2 && two.excluded[2], outOf(two));
    check('equal times: still exactly two', Stats.getAverageParts(solves(10, 10, 10, 10, 10), 5).excluded.filter(Boolean).length === 2);
    check('a +2 counts as such', outOf(Stats.getAverageParts(solves('9+', 10, 10.5, 10.8, 10.9), 5)) === '0,1');
    const mean = Stats.getAverageParts(solves(10, 20, 30), 3, true);
    check('a mean of 3 leaves nothing out', outOf(mean) === '' && mean.value === 20000);
    check('a hundred leave out five and five', Stats.getAverageParts(solves(...Array.from({ length: 100 }, (_, i) => 10 + i / 10)), 100).excluded.filter(Boolean).length === 10);
}

/* ---- the listed times make the number, everywhere ------------------- */
{
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const session = (n) => solves(...Array.from({ length: n }, () => {
        const r = random();
        return r < 0.06 ? 'DNF' : (8 + random() * 9).toFixed(2) + (r > 0.94 ? '+' : '');
    }));
    let wrong = [];
    const same = (a, b) => (a === b) || Math.abs(a - b) < 1e-6;
    const fromList = (parts) => {
        const kept = parts.solves.filter((_, i) => !parts.excluded[i]).map(Stats.effectiveMs);
        return kept.reduce((a, b) => a + b, 0) / kept.length;
    };
    for (let round = 0; round < 25; round++) {
        const sessions = [session(140), session(120)].map(list => ({ event: '333', solves: list }));
        for (const mo3 of [false, true]) {
            const pb = P.compute(sessions, '333', mo3);
            for (const [kind, size] of [['ao5', mo3 ? 3 : 5], ['ao12', 12], ['ao100', 100]]) {
                const list = sessions[0].solves;
                const now = Stats.getAverageParts(list, size, mo3);
                if (now.value !== Stats.getAverage(list, size, mo3) || !same(fromList(now), now.value)) wrong.push(`current ${kind}`);
                const best = Stats.getBestAverageAt(list, size, mo3);
                if ((best ? best.value : null) !== Stats.getBestAverage(list, size, mo3)) wrong.push(`best ${kind}`);
                if (best && !same(fromList(Stats.getAverageParts(list.slice(0, best.end), size, mo3)), best.value)) wrong.push(`times of the best ${kind}`);
                const at = P.find(sessions, '333', kind, mo3);
                if ((at ? at.value : null) !== pb[kind]) wrong.push(`record ${kind}`);
                if (at && !same(fromList(Stats.getAverageParts(at.session.solves.slice(0, at.end), at.size, mo3)), pb[kind])) wrong.push(`times of the record ${kind}`);
            }
        }
    }
    check('the times listed always make the number shown', wrong.length === 0, [...new Set(wrong)].join(', '));
    check('no best average where all are DNF', Stats.getBestAverageAt(solves('DNF', 'DNF', 'DNF', 9, 9), 5) === null);
    const other = { event: '222', solves: solves(1, 1, 1, 1, 1) }, mine = { event: '333', solves: solves(9, 9, 9, 9, 9) };
    check('a record is looked for in its own event', P.find([other, mine], '333', 'ao5', false).session === mine);
}

/* ---- the text that is copied ---------------------------------------- */
const timer = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
const cut = (name, end) => { const from = timer.indexOf(`function ${name}(`); return from === -1 ? '' : timer.slice(from, timer.indexOf(end, from) + end.length); };
{
    const source = cut('averageTime', '\n    }\n') + cut('averageText', '\n    }\n');
    check('found what writes the text', source.length > 100);
    const text = (title, when, parts) => new Function('effectiveMs', 'fmt', `${source}; return averageText;`)(Stats.effectiveMs, Core.fmt)(title, when, parts);
    const list = solves(12, '9+', 'DNF', 10, 13);
    const lines = text('3x3x3 · Best Ao5: 12.00', '1 Jan 2026', Stats.getAverageParts(list, 5)).split('\n');
    check('it starts with the average and its date', lines[0] === '3x3x3 · Best Ao5: 12.00' && lines[1] === '1 Jan 2026', lines.slice(0, 2).join(' / '));
    const rows = lines.slice(3);
    check('it has every time, those that do not count in brackets',
        rows.map(r => r.split(/\s+/)[1]).join(' ') === '12.00 11.00+ (DNF) (10.00) 13.00', rows.join(' / '));
    check('...and its scramble', rows.length === 5 && rows.every((r, i) => r.endsWith(list[i].scramble)));
    delete list[0].scramble;
    check('a solve kept without its scramble is just its time', text('t', '', Stats.getAverageParts(list, 5)).split('\n')[2] === '1. 12.00');
}

/* ---- what can be opened ---------------------------------------------- */
{
    const from = timer.indexOf('function renderStatsPanel()');
    const source = timer.slice(from, timer.indexOf('// The records of this event over every session', from));
    const draw = (list) => {
        const el = { innerHTML: '' };
        const env = {
            ...Stats, $: () => el, getSession: () => ({ event: '333', solves: list }), EVENT_INFO: { 333: { format: 'ao5' } },
            sessionLabel: () => '', publishHeadlineStats() { }, pbBlock: () => '', T: (key, fallback) => fallback, fmt: Core.fmt, fmtMean: Core.fmt,
        };
        new Function(...Object.keys(env), `${source}; renderStatsPanel();`)(...Object.values(env));
        return (el.innerHTML.match(/data-avg="[^"]*"/g) || []).join(' ');
    };
    check('both averages of a row that has them can be opened', draw(solves(9, 9, 9, 9, 9)) === 'data-avg="current ao5" data-avg="best ao5"', draw(solves(9, 9, 9, 9, 9)));
    check('a DNF average too', draw(solves(9, 9, 9, 'DNF', 'DNF')) === 'data-avg="current ao5"', draw(solves(9, 9, 9, 'DNF', 'DNF')));
    check('a dash cannot', draw(solves(9)) === '');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
