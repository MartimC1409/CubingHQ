/* Tests the rules behind the newer trainers: muscle memory, the smart
   cube's run analysis, "my algorithm", the F2L set and its slots,
   fingertricks, phase times, the weekly diagnosis, plan and goal, the
   metronome, the xcross solver, competition day and podium.
   (Leagues and clubs: test_league.js.)

   Run: node scripts/test_new_features.js */
'use strict';
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const load = f => require(path.join(ROOT, f));
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }
const Core = load('zb-core.js'), TR = load('tr-core.js'), BT = load('cube-bt.js');
const ctx = { console }; vm.createContext(ctx);
vm.runInContext(['algorithms.js', 'algorithms-extra.js', 'f2l-data.js'].filter(f => fs.existsSync(path.join(ROOT, f))).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n') + '\nthis.A = ALGORITHMS;', ctx);
const A = ctx.A;
const Mine = load('my-algs.js'), Run = load('alg-run.js');
const Alg = load('tr-algs.js');

/* ---- F2L and my algorithm ------------------------------------------------- */
{
    const F = A['3x3'].F2L;
    check('F2L: 41 cases, each solved by its algorithm and alternatives', F.length === 41 && F.every(c => [c.alg].concat(c.alts || []).every(a => Mine.solves('3x3', 'F2L', c.alg, a))));
    const sets = TR.algs.buildSets(A), f2l = sets.find(s => s.id === '3x3/F2L');
    check('F2L: a set of its own kind, in its groups', f2l.kind === 'f2l' && new Set(f2l.cases.map(c => c.group)).size === 4);
    // A pair in another slot: the slot the algorithm works in, and the other three left solved.
    const slotOf = alg => { const st = Core.apply(Core.solved(), Core.invert(alg)); const bad = new Set(); st.forEach(s => { if (s.p[1] < 1 && s.p[0] && s.p[2]) { const want = Core.solved().find(x => x.p.join() === s.p.join() && x.n.join() === s.n.join()).c; if (want !== s.c) bad.add(s.p[0] + ',' + s.p[2]); } }); return [...bad].join('|'); };
    const want = { FR: '1,1', FL: '-1,1', BR: '1,-1', BL: '-1,-1' };
    let wrong = 0;
    f2l.cases.forEach(c => { if (/[xyzMESrludfb]/.test(c.alg)) return; for (const s of Object.keys(want)) if (slotOf(TR.algs.forSlot(c.alg, s)) !== want[s]) wrong++; });
    check('F2L: each slot\'s version solves that slot and no other', wrong === 0, wrong);
    const oll = A['3x3'].OLL[20], pll = A['3x3'].PLL[0];
    check('my algorithm: OLL need not solve the cube, PLL must', Mine.solves('3x3', 'OLL', oll.alg, oll.alg) && !Mine.solves('3x3', 'PLL', pll.alg, "R U R' U'"));
    check('my algorithm: after any AUF', Mine.solves('3x3', 'PLL', pll.alg, 'U ' + pll.alg) || Mine.solves('3x3', 'PLL', pll.alg, pll.alg + ' U'));
}
/* ---- muscle memory ----------------------------------------------------------- */
{
    const M = load('tr-muscle.js');
    const alg = "R U R' U' R' F R2 U' R' U' R U R' F'";
    check('muscle: the target is moves over speed, turns of the cube free', M.targetMs(alg, 4) === 3500 && M.targetMs('y ' + alg, 4) === 3500);
    const o = { reps: 5, target: 3500 }, good = { ms: 3000, clean: true, peeked: false, worst: -1 };
    let r = M.blank(), out = [];
    for (let i = 0; i < 5; i++) out.push(M.judge(r, good, o));
    check('muscle: five clean and fast in a row: known', out.join() === 'ok,ok,ok,ok,known');
    r = M.blank(); for (let i = 0; i < 4; i++) M.judge(r, good, o);
    check('muscle: a slip goes back to zero', M.judge(r, { ms: 3000, clean: false, worst: 3 }, o) === 'fail' && r.s === 0 && r.weak[3] === 1);
    r = M.blank(); M.judge(r, good, o);
    check('muscle: a slow one does not add nor take', M.judge(r, Object.assign({}, good, { ms: 5000 }), o) === 'slow' && r.s === 1);
    check('muscle: looking does not count', M.judge(r, Object.assign({}, good, { peeked: true }), o) === 'peek' && r.s === 0);
    check('muscle: the weak move, once it is clear', M.weakSpot({ weak: { 3: 2 } }) === -1 && M.weakSpot({ weak: { 3: 4, 5: 1 } }) === 3 && M.weakSpot({ weak: { 3: 4, 5: 3 } }) === -1);
    const cs = ['a', 'b', 'c', 'd'].map(name => ({ name })), st = { a: 'known', c: 'learning' };
    check('muscle: a few at a time, those in progress first', M.pool(cs, c => st[c.name] || 'new', 2).map(c => c.name).join() === 'c,b');

    // Through the smart cube: the cube's own frame, white up.
    const own = m => ({ R: 'L', L: 'R', U: 'D', D: 'U' }[m[0]] || m[0]) + m.slice(1);
    const feed = (moves, gaps) => { const T = new BT.Tracker(TR.simplify(Core.invert(alg))); TR.simplify(Core.invert(alg)).split(' ').forEach(m => T.feed(own(m))); let last = T.phase, t = 0; const ev = []; moves.forEach((m, i) => { t += gaps && gaps[i] || 200; last = T.feed(own(m)); ev.push({ m: own(m), t }); }); return { last, ev }; };
    let x = feed(alg.split(' '), { 6: 1500 });
    let a = Run.analyse(alg, x.ev);
    check('smart cube: a clean run is seen, and where it stopped', x.last === 'solved' && a.clean && a.worst === 6 && a.tokens[6].pause, a.worst);
    x = feed(alg.split(' ').slice(0, 4).concat("U'", 'U', alg.split(' ').slice(4)));
    a = Run.analyse(alg, x.ev);
    check('smart cube: a wrong move put right is still a slip', x.last === 'solved' && !a.clean);
}
/* ---- fingertricks -------------------------------------------------------------- */
{
    const F = load('tr-fingers.js');
    const toks = new Set(); TR.algs.buildSets(A).filter(s => /^3x3/.test(s.id)).forEach(s => s.cases.forEach(c => Core.parse(c.alg).forEach(([f, q]) => toks.add(f + (q === -1 ? "'" : q === 2 ? '2' : '')))));
    const miss = [...toks].filter(m => { const k = F.fingerOf(m); return !k || TR.t(k) === k; });
    check('fingers: a finger for every move of the sets', !miss.length, miss);
}
/* ---- phases and evolution --------------------------------------------------------- */
{
    const P = load('timer-phases.js');
    check('phases: three marks and the end make four times', P.split([2000, 9000, 11000], 14000).join() === '2000,7000,2000,3000' && P.split([2000, 9000], 14000) === null);
    check('phases: a bounce is not a phase, the fourth press stops', P.takes([], 100) === 'ignore' && P.takes([], 900) === 'mark' && P.takes([900], 1000) === 'ignore' && P.takes([1, 2, 3000], 4000) === 'stop' && P.takes([1, 2, 3000], 3050) === 'ignore');

    const E = load('tr-evo.js'), DAY = 86400000, now = Date.UTC(2026, 11, 26, 12);
    const mk = (ms, ago, phases) => ({ time: ms, penalty: '', timestamp: now - ago * DAY, event: '333', phases });
    const sess = { a: { event: '333', solves: [mk(20000, 1), mk(22000, 2)] }, b: { event: '222', solves: [{ time: 3000, timestamp: now, penalty: '' }] } };
    check('evo: only 3x3, oldest first', E.solvesOf(sess).map(s => s.time).join() === '22000,20000');
    const slowOll = Array.from({ length: 6 }, (_, i) => mk(20000, i, [2600, 10000, 5000, 2400]));
    check('evo: the weak phase is the one over its share', E.week(slowOll, now).phases.weak === 2);
    check('evo: no phase named with too few or when even', E.phases(slowOll.slice(0, 4)).weak === -1 && E.phases(Array.from({ length: 9 }, () => mk(18000, 1, [2340, 9360, 2880, 3420]))).weak === -1);
    for (const m of [15, 30, 60]) for (const w of [-1, 0, 1, 2, 3]) { const p = E.plan(m, w, 18000); check(`plan ${m} min, phase ${w}: adds up, focus first`, p.reduce((s, b) => s + b.min, 0) === m && p.every(b => b.min > 0) && Math.max(...p.map(b => b.min)) === p[1].min, p); }
    // Someone on a power law: 40 s × n^-0.12, 20 solves a day.
    let rnd = 7; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
    const all = []; let n = 0;
    for (let d = 60; d >= 1; d--) for (let i = 0; i < 20; i++) { n++; all.push(mk(40000 * Math.pow(n, -0.12) * (0.94 + 0.12 * r()), d)); }
    const goal = E.forecast(all, 15500, now), truth = Math.pow(40000 / 15500, 1 / 0.12);
    check('goal: a date near the true one', goal.kind === 'date' && goal.early <= goal.date && goal.date <= goal.late && Math.abs(Math.log((goal.N + goal.more) / truth)) < 0.35, [goal.kind, goal.N + goal.more, truth]);
    check('goal: already there, too little, no practice, not improving, too far', E.forecast(all, 30000, now).kind === 'there' && E.forecast(all.slice(0, 40), 15000, now).kind === 'need' && E.forecast(all, 15000, now + 60 * DAY).kind === 'idle'
        && E.forecast(all.map(s => mk(20000 + (s.timestamp / DAY % 7) * 100, (now - s.timestamp) / DAY)), 15000, now).kind === 'flat' && E.forecast(all, 7000, now).kind === 'far');

    const M = load('tr-metro.js');
    let v = 2; for (let i = 0; i < 400; i++) v = M.nextTempo(v, r() < (v < 3 ? 0.9 : 0.2));
    check('metronome: settles where the look-ahead is', v > 2.5 && v < 3.5, v);
    check('metronome: stays in range', M.nextTempo(10, true) === 10 && M.nextTempo(0.8, false) === 0.8);
}
/* ---- xcross ------------------------------------------------------------------------- */
{
    const X = load('xcross-solver.js'), C = load('cross-solver.js'), T = load('tr-xcross.js');
    let bad = 0, shorter = 0;
    for (let i = 0; i < 30; i++) {
        const colour = ['white', 'yellow', 'green', 'red'][i % 4], s = TR.randomMoves(20), x = X.solve(s, { colour });
        x.solutions.forEach(o => { if (o.moves.split(' ').length !== x.length || !X.check(s, colour, o.moves).slots.includes(o.slot)) bad++; });
        if (C.solve(s, { colours: [colour] })[0].length > x.length) shorter++;
    }
    check('xcross: every solution works and has its length', bad === 0, bad);
    check('xcross: never shorter than the cross', shorter === 0);
    const one = "R U R' U'"; // takes the FR pair out: put back in four
    check('xcross: a known one', X.solve(one, { colour: 'yellow', slots: ['FR'] }).length <= 4 && X.check('', 'white', '').slots.length === 4);
    check('xcross: turning the cube is not solving it', X.check('', 'white', 'x').cross === false);
    check('xcross trainer: the length asked for', [3, 5, 7].every(n => X.solve(T.makeScramble(n, 'white'), { colour: 'white', limit: 1 }).length === n));
}
let calendarFeed, podiumPage;
/* ---- competition day and podium --------------------------------------------------------- */
{
    const K = load('tr-comp.js');
    const act = (id, code, s, e, kids) => ({ id, name: code, activityCode: code, startTime: `2027-01-16T${s}:00Z`, endTime: `2027-01-16T${e}:00Z`, childActivities: kids || [] });
    const pb = (event, avg) => [{ eventId: event, best: avg, type: 'average' }];
    const w = { id: 'LisboaOpen2027', name: 'Lisboa Open 2027', events: [{ id: '333' }], schedule: { venues: [{ timezone: 'Europe/Lisbon', rooms: [{ name: 'Sala 1', activities: [act(1, '333-r1', '09:00', '10:00', [act(2, '333-r1-g1', '09:00', '09:30'), act(3, '333-r1-g2', '09:30', '10:00')]), act(4, 'other-lunch', '12:00', '13:00'), act(5, '222-r1', '10:00', '11:00')] }] }] },
        persons: [{ name: 'Eu', wcaId: '2019SILV01', registration: { status: 'accepted', eventIds: ['333'] }, personalBests: pb('333', 1500), assignments: [{ activityId: 3, stationNumber: 4, assignmentCode: 'competitor' }, { activityId: 2, assignmentCode: 'staff-judge' }] },
            { name: 'Sem', wcaId: '2020AAAA01', registration: { status: 'accepted', eventIds: ['333'] }, personalBests: [], assignments: [] },
            { name: 'Fora', wcaId: '2020BBBB01', registration: { status: 'pending', eventIds: ['333'] }, personalBests: pb('333', 500) }]
            .concat(Array.from({ length: 20 }, (_, i) => ({ name: 'P' + i, wcaId: `2018PPPP${10 + i}`, registration: { status: 'accepted', eventIds: ['333'] }, personalBests: pb('333', 1000 + i * 100) }))) };
    const d = K.dayOf(w, '2019SILV01');
    check('day: my tasks in order, with role, group and station', d.groups && d.mine.map(m => `${m.role}${m.group}`).join() === 'judge1,compete2' && d.mine[1].station === 4 && d.mine[0].tz === 'Europe/Lisbon', d.mine);
    check('day: what is on and what is next', K.nextUp(d.mine, Date.parse('2027-01-16T09:10:00Z')).now[0].role === 'judge' && K.nextUp(d.mine, Date.parse('2027-01-16T09:10:00Z')).next.role === 'compete' && K.nextUp(d.mine, Date.parse('2027-01-16T19:00:00Z')).next === null);
    const n = K.dayOf(w, '2018PPPP10');
    check('day: before the groups are out, my events; not registered, the schedule', !n.groups && n.mine.length === 1 && n.mine[0].event === '333' && !K.dayOf(w, '1999XXXX01').registered && K.dayOf(w, '1999XXXX01').all.length === 3);
    const D = load('comp-day.js'), at = Date.parse('2027-01-01T00:00:00Z');
    const cal = K.ics(d, { lang: 'pt', lead: 15, now: at }), whole = K.ics(d, { lang: 'pt', lead: 15, all: true, now: at });
    const count = (s, w) => s.split(w).length - 1;
    check('calendar: my groups, with the warning before each', count(cal, 'BEGIN:VEVENT') === 2 && count(cal, 'TRIGGER:-PT15M') === 2 && /DTSTART:20270116T093000Z/.test(cal) && cal.replace(/\r\n /g, '').includes('SUMMARY:Competes: 3x3 · Ronda 1 · Grupo 2 · Mesa 4'), cal);
    check('calendar: the whole schedule warns only of what is mine', count(whole, 'BEGIN:VEVENT') === 5 && count(whole, 'BEGIN:VALARM') === 2);
    check('calendar: lines of at most 75 bytes, ended as the format asks', [cal, whole].every(c => c.split('\r\n').every(l => !/[\r\n]/.test(l) && Buffer.byteLength(l) <= 75)));
    const uids = s => s.match(/UID:.*/g);
    const moved = JSON.parse(JSON.stringify(w)); moved.schedule.venues[0].rooms[0].activities[0].childActivities[1].startTime = '2027-01-16T09:40:00Z';
    check('calendar: a group that moves is the same entry at another time', uids(K.ics(K.dayOf(moved, '2019SILV01'), { now: at })).join() === uids(cal).join() && new Set(uids(whole)).size === 5);
    const feed = D.feedUrl('x.pt', d, '2019SILV01', { lang: 'pt', lead: 10, all: false });
    check('calendar: the address for the iPhone and for Google', feed === 'webcal://x.pt/api/social/calendar?comp=LisboaOpen2027&id=2019SILV01&lang=pt&lead=10&all=0' && new URL(D.googleFeed(feed)).searchParams.get('cid') === feed);
    check('calendar: one entry for Google', new URL(D.googleEvent(d, d.mine[1], 'en')).searchParams.get('dates') === '20270116T093000Z/20270116T100000Z');
    const R = D.reminders(d, { lang: 'pt', lead: 15, now: Date.parse('2027-01-16T09:10:00Z') });
    check('reminders: only what is still to come, at the time of the warning', R.items.length === 1 && Date.parse(R.items[0].when.replace(' ', 'T')) === Date.parse('2027-01-16T09:15:00Z') && JSON.parse(decodeURIComponent(D.shortcutUrl(R).split('&text=')[1])).items[0].title === R.items[0].title, R);
    calendarFeed = async () => {
        const C = load('api/_lib/comp-calendar.js'), q = (o) => new URLSearchParams(Object.assign({ comp: 'LisboaOpen2027', id: '2019silv01', lang: 'pt', lead: '15' }, o));
        let asked = 0; const ok = async () => { asked++; return { ok: true, status: 200, json: async () => w }; }, down = async () => ({ ok: false, status: 500 });
        const code = async (o, f) => { try { await C.calendar(q(o), { fetch: f }); return 0; } catch (e) { return e.status; } };
        check('calendar feed: the WCA down is an error, not an empty calendar, and is not remembered', await code({}, down) === 503 && await code({}, async () => { throw new Error('x'); }) === 503 && await code({}, async () => ({ ok: false, status: 404 })) === 404);
        const got = await C.calendar(q({}), { fetch: ok, now: at }); await C.calendar(q({ id: '2018PPPP10' }), { fetch: ok, now: at + 1000 });
        check('calendar feed: the same calendar as the page, one question for many phones', got === cal && asked === 1, asked);
        check('calendar feed: asks again after a while', (await C.calendar(q({}), { fetch: ok, now: at + 6 * 60000 })) && asked === 2);
        check('calendar feed: refuses what is not a competition or a WCA ID', await code({ comp: '../users' }, ok) === 400 && await code({ id: 'x' }, ok) === 400);
        check('calendar feed: an odd warning is no warning', !/VALARM/.test(await C.calendar(q({ lead: '-9' }), { fetch: ok, now: at + 6 * 60000 })));
    };
    check('day: competition from an address, competitiongroups.com too', K.compIdOf('https://www.competitiongroups.com/competitions/LisboaOpen2027/persons/3') === 'LisboaOpen2027' && K.compIdOf('https://www.worldcubeassociation.org/competitions/LisboaOpen2027#x') === 'LisboaOpen2027' && K.compIdOf('a b') === '');
    const F = K.field(w, '333', '2019SILV01');
    check('podium: the accepted, without me; who has no average apart', F.list.length === 20 && F.unknown === 1 && F.mine === 15000);
    const fast = K.forecast(F.list, 7000), mid = K.forecast(F.list, 15000 * K.RECORD), slow = K.forecast(F.list, 60000);
    check('podium: far faster wins, far slower is last', fast.win > 0.99 && slow.place === 21 && slow.podium < 1e-6);
    check('podium: in the middle, about sixth', mid.place >= 5 && mid.place <= 7 && mid.low <= mid.place && mid.place <= mid.high && mid.podium < 0.1, mid);
    const need = K.needFor(F.list);
    check('podium: the average it takes gives a coin toss', Math.abs(K.forecast(F.list, need).podium - 0.5) < 0.01, need);
    // The worked-out chances against finals drawn at random.
    let q = 11; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    [11500, 12500, 16000].forEach(u => {
        const N = 40000, seen = new Float64Array(21), p = K.places(F.list, u);
        for (let k = 0; k < N; k++) { const x = Math.log(u) + 0.05 * gauss(); let c = 0; for (const o of F.list) if (Math.log(o.pb * K.RECORD) + 0.05 * gauss() < x) c++; seen[c] += 1 / N; }
        check(`podium: ${u} ms, the same chances as ${N} drawn finals`, Math.max(...p.map((v, i) => Math.abs(v - seen[i]))) < 0.012 && Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-6);
    });
    const crowd = Array.from({ length: 1200 }, (_, i) => ({ pb: 6000 + i * 20 })), t0 = process.hrtime.bigint();
    K.forecast(crowd, 16000); K.needFor(crowd);
    check('podium: 1200 people are worked out at once', Number(process.hrtime.bigint() - t0) / 1e6 < 400);
    // No average but a fast single: a rival, not one of the last.
    const who = (n, single, average) => ({ name: 'P' + n, wcaId: '2018PPPP' + (10 + n), registration: { status: 'accepted', eventIds: ['333', '333bf'] }, personalBests: [{ eventId: '333', type: 'single', best: single }, { eventId: '333bf', type: 'single', best: single * 6 }].concat(average ? [{ eventId: '333', type: 'average', best: average }] : []) });
    const mix = { persons: [who(0, 800), who(1, 1000, 1250), who(2, 1000, 1250), who(3, 1000, 1250), who(4, 1000, 1250), who(5, 1000, 1250)] }, M = K.field(mix, '333', '2018PPPP11');
    check('podium: a fast single without an average counts, by the distance the others have', M.unknown === 0 && M.list[0].name === 'P0' && M.list[0].est && M.list[0].pb === 10000 && M.mine === 12500 && M.inside, M.list[0]);
    check('podium: not registered is told apart', K.field(mix, '333', '2001NONE01').inside === false && K.field(K.slim(mix), '333bf', '2018PPPP11').mine === 60000);
    check('podium: best of three from attempts, DNFs counted', K.bestOfThree([60, 75, 80, 85, 100, null, null, null, null, null]) === 75 && K.bestOfThree([60, 75, 80, 85, 100]) === 75 && K.bestOfThree([60, 75, null, null, null]) === null);
    const S = K.slim(w);
    // The page itself, opened as a visitor does: the sums can be right and the page still not show them.
    podiumPage = async () => {
        const on = {}, parts = {}, keep = { fetch: globalThis.fetch, document: globalThis.document };
        const el = { innerHTML: '', isConnected: true, addEventListener: (k, f) => { (on[k] = on[k] || []).push(f); }, querySelector: q => (q === '[data-out]' && /data-out/.test(el.innerHTML) ? (parts.out = parts.out || { innerHTML: '' }) : null) };
        globalThis.document = { documentElement: { lang: 'en' }, activeElement: null };
        globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => w });
        const fire = (k, target) => (on[k] || []).forEach(f => f({ target, preventDefault() { } })), page = TR.trainers.find(m => m.id === 'podium').mount(el);
        fire('click', { closest: q => (q === '[data-comp]' ? { dataset: { comp: 'LisboaOpen2027' } } : null) });
        await new Promise(r => setTimeout(r, 20));
        const first = (parts.out || {}).innerHTML || '';
        fire('input', { dataset: { usual: '' }, value: '7.00' });
        const typed = (parts.out || {}).innerHTML || '';
        page.leave(); Object.assign(globalThis, keep);
        check('podium page: opens a competition, with its events', /data-ev/.test(el.innerHTML) && /3x3/.test(el.innerHTML) && first.length > 0, el.innerHTML.slice(0, 200));
        check('podium page: the place follows the typing', /pod-h/.test(typed) && /1st/.test(typed), typed.slice(0, 200));
    };
    check('podium: what is kept gives the same field', JSON.stringify(K.field(S, '333', '2019SILV01')) === JSON.stringify(F) && S.persons.length === 22 && !('schedule' in S));
}
calendarFeed().then(podiumPage).then(() => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
