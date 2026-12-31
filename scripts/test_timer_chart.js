/* Tests the chart of the session on the timer (timer-chart.js) and its way
   to the weekly diagnosis: too few times give a sentence and not an empty
   chart, a DNF is marked and never stretches the scale, the Ao12 line is
   the Ao12 of the stats, a very long session is joined into few points,
   nothing is drawn while the panel is closed, and the link is for 3x3.

   Run: node scripts/test_timer_chart.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const Stats = require(path.join(ROOT, 'cube-stats.js'));
const C = require(path.join(ROOT, 'timer-chart.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const solves = (...secs) => secs.map(s => (s === 'DNF' ? { time: 900000, penalty: 'DNF' } : { time: s * 1000, penalty: '' }));
const many = (n, f) => solves(...Array.from({ length: n }, (_, i) => f(i)));

/* ---- the points ------------------------------------------------------ */
{
    check('eleven solves: one is missing', C.missing(many(11, () => 10)) === 1);
    check('an empty session: twelve are missing', C.missing([]) === 12);
    check('twelve solves: nothing is missing', C.missing(many(12, () => 10)) === 0);
    check('twelve DNFs have nothing to draw yet', C.missing(many(12, () => 'DNF')) === 1);

    const list = many(30, i => (i === 20 ? 'DNF' : 10 + i % 5));
    list[3].penalty = '+2';
    const m = C.model(list, false);
    check('a point per solve', m.size === 1 && m.points.length === 30);
    check('a +2 counts', m.points[3].ms === 15000, m.points[3].ms);
    check('a DNF is marked, without a time', m.points[20].dnf === 1 && m.points[20].ms === null);
    check('...and does not stretch the scale', m.hi === 15000 && m.lo === 10000, `${m.lo} ${m.hi}`);
    check('no Ao12 before the twelfth solve', m.points[10].ao12 === null && m.points[11].ao12 !== null);
    check('the line is the Ao12 of the stats, at every solve', m.points.every((p, i) => p.ao12 === Stats.getAverage(list.slice(0, i + 1), 12)));

    const two = C.model(many(30, i => (i === 14 || i === 15 ? 'DNF' : 10)), false);
    check('an Ao12 that is a DNF leaves a gap', two.points[16].ao12 === Infinity && isFinite(two.hi));
    check('the line is in two pieces then', (C.draw(two, k => k).match(/class="cs-chart-line" d="([^"]*)"/)[1].match(/M/g) || []).length === 2);
    const mo3 = many(12, i => i + 1);
    check('6x6, 7x7 and Clock use the plain mean the stats show', C.model(mo3, true).points[11].ao12 === Stats.getAverage(mo3, 12, true));
}

/* ---- a very long session --------------------------------------------- */
{
    const list = many(10000, i => (i % 50 === 0 ? 'DNF' : 10 + i % 7));
    const t0 = process.hrtime.bigint();
    const m = C.model(list, false), svg = C.draw(m, k => k);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    check('few points', m.points.length <= 120 && m.size === 84, `${m.points.length} of ${m.size}`);
    check('every solve is in one of them', m.points.reduce((n, p) => n + p.to - p.from + 1, 0) === 10000);
    check('no DNF is lost', m.points.reduce((n, p) => n + p.dnf, 0) === 200);
    check('...the last ends in the last Ao12', m.points.at(-1).ao12 === Stats.getAverage(list, 12));
    check('a small drawing', svg.length < 60000, svg.length);
    check('quick', ms < 100, `${ms.toFixed(1)} ms`);
}

/* ---- the drawing ----------------------------------------------------- */
{
    const svg = C.draw(C.model(many(20, i => (i === 5 ? 'DNF' : 12)), false), k => k);
    check('equal times still have a scale', !/NaN|Infinity/.test(svg));
    check('19 times and one DNF', (svg.match(/class="cs-chart-dot"/g) || []).length === 19 && (svg.match(/class="cs-chart-dnf"/g) || []).length === 1);
    check('it has a name for screen readers', /role="img" aria-label="chart\.title"/.test(svg));
    const odd = C.draw(C.model(many(12, i => (i === 3 ? 4000 : 0.5)), false), k => k);
    check('very short and very long times do too', !/NaN|Infinity/.test(odd) && (odd.match(/class="cs-chart-grid"/g) || []).length <= 8, (odd.match(/class="cs-chart-grid"/g) || []).length);
}

/* ---- on the page ----------------------------------------------------- */
{
    const on = {}, el = (more) => ({ innerHTML: '', hidden: false, on: {}, addEventListener(t, f) { this.on[t] = f; }, scrollIntoView() { this.seen = true; }, ...more });
    const els = { 'cs-chart': el({ open: false }), 'cs-chart-body': el(), 'cs-chart-week': el({ hidden: true }) };
    let session = { event: '333', solves: many(20, () => 10) };
    const window = {
        CubeStats: Stats, TimerCore: require(path.join(ROOT, 'timer-core.js')),
        TimerModule: { getSession: () => session, EVENT_INFO: { 333: { format: 'ao5' }, 666: { format: 'mo3' } } },
        document: { getElementById: id => els[id] || null, addEventListener: (t, f) => { on[t] = f; } },
    };
    window.window = window;
    vm.runInNewContext(read('timer-chart.js'), window);
    const body = els['cs-chart-body'], week = els['cs-chart-week'];
    on['cs-stats-updated']();
    check('closed: a solve draws nothing', body.innerHTML === '');
    els['cs-chart'].open = true;
    els['cs-chart'].on.toggle();
    check('opening it draws', /<svg/.test(body.innerHTML));
    check('...and brings it into view', els['cs-chart'].seen === true);
    check('3x3 links to the weekly diagnosis', week.hidden === false);
    session = { event: '666', solves: many(5, () => 100) };
    on['cs-stats-updated']();
    check('few times: a sentence and no chart', !/<svg/.test(body.innerHTML) && /\b7\b/.test(body.innerHTML), body.innerHTML);
    check('no link outside 3x3', week.hidden === true);

    const html = read('timer.html');
    const at = (s) => html.indexOf(s);
    check('the panel is under the stats, in the same card', at('id="cs-chart"') > at('id="cs-stats-summary"') && at('id="cs-chart"') < at('class="cstimer-center"'));
    check('the script comes after the timer and before it starts', at('src="timer-chart.js') > at('src="timer.js') && at('src="timer-chart.js') < at('src="smartcube.js'));
}

/* ---- the way to the diagnosis ---------------------------------------- */
{
    const id = /href="index\.html#trainers\/([a-z0-9_]+)" id="cs-chart-week"/.exec(read('timer.html'));
    check('the link names a trainer', !!id);
    check('...that exists', !!id && new RegExp(`TR\\.register\\(\\{ id: '${id[1]}'`).test(read('tr-evo.js')));
    const route = /const trainer = (\/.+\/)\.exec\(hash\);\s+if \(trainer\) \{([^}]+)\}/.exec(read('app.js'));
    check('app.js opens it', !!route && /switchView\('trainers', false\)/.test(route[2]) && /openTrainer\(trainer\[1\]\)/.test(route[2]));
    check('...at that address', !!route && !!id && vm.runInNewContext(route[1]).exec(`#trainers/${id[1]}`)[1] === id[1]);
    check('the page does not flash Home first', /\/\^#trainers\\\/\/\.test\(hash\)\) view = 'trainers'/.test(read('index.html')));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
