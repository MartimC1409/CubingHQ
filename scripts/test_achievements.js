/* Tests the achievements (timer-achievements.js), in the timer and on the public
   profile (timer.js, profile.js, api/auth/_profile.js).

   Each is worked out from what is already kept, so a thousand old solves
   count at once and a deleted solve takes back what it gave. The timer
   tells of one after the solve, in the PB's own notice. The profile shows
   up to three, only with its switch on, and only while the times still
   give them.

   Run: node scripts/test_achievements.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const A = require(path.join(ROOT, 'timer-achievements.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const TIMER = 'cstimer_data_v2', ALGS = 'cubinghq_alg_progress_v1';
let made = 0;
const solves = (n, secs) => Array.from({ length: n }, () => ({ id: `s${++made}`, time: secs * 1000, penalty: '', timestamp: 1000 + made }));
const timerData = (...lists) => {
    const sessions = Object.fromEntries(lists.map(([event, list], i) => [`x${i}`, { id: `x${i}`, name: 'S', event, solves: list }]));
    return JSON.stringify({ sessions, sessionOrder: Object.keys(sessions), activeSession: 'x0', settings: {} });
};
const ids = list => list.filter(a => a.done).map(a => a.id).join();

const SHARE = '<button>Share</button>';
/** A page with as much as these files need; `files` run in it, in order. */
function page(storage, files, more) {
    const timers = new Map(), on = {};
    let clock = 0, next = 1;
    const notice = { hidden: true, innerHTML: '', insertAdjacentHTML(where, html) { this.innerHTML += html; }, appendChild() { this.innerHTML += SHARE; } };
    // The "Share" of a PB (timer-share.js), as much of it as the notice needs.
    const share = () => ({ addEventListener() { }, insertAdjacentHTML(where, html) { notice.innerHTML = notice.innerHTML.replace(SHARE, html + SHARE); } });
    const window = {
        console, confirm: () => true, alert() { }, performance: { now: () => clock },
        localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: k => { delete storage[k]; } },
        CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
        setTimeout: (fn, ms) => { timers.set(next, { fn, at: clock + (ms || 0) }); return next++; }, clearTimeout: id => timers.delete(id),
        requestAnimationFrame: () => 1, cancelAnimationFrame() { }, addEventListener() { },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
        document: {
            createElement: share, querySelector: sel => (sel === '#timer-view' ? { classList: { contains: c => c === 'active', add() { }, remove() { }, toggle() { } } } : null), querySelectorAll: () => [], getElementById: id => (id === 'cs-pb-toast' ? notice : null),
            addEventListener: (type, fn) => { (on[type] = on[type] || []).push(fn); }, dispatchEvent: e => (on[e.type] || []).forEach(fn => fn(e)),
        },
        ...more,
    };
    window.window = window.self = window;
    vm.createContext(window);
    for (const file of files) vm.runInContext(read(file), window, { filename: file });
    const wait = (ms) => {
        const until = clock + ms;
        for (;;) {
            const [id, t] = [...timers].filter(([, x]) => x.at <= until).sort((a, b) => a[1].at - b[1].at)[0] || [];
            if (!id) break;
            timers.delete(id); clock = t.at; t.fn();
        }
        clock = until;
    };
    const key = k => (on.keydown || []).forEach(fn => fn({ key: k, code: `Digit${k}`, target: {}, preventDefault() { }, stopPropagation() { } }));
    return { window, notice, wait, storage, key, solve(secs) { window.TimerModule.smartStart(); wait(secs * 1000); window.TimerModule.smartStop(); } };
}
const STATS = ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer-achievements.js'];
const words = html => html.replace(/<[^>]*>/g, '').trim();

(async () => {
    /* ---- the twelve ------------------------------------------------------ */
    const none = { solves: 0, events: 0, ao5: null, oll: 0, pll: 0 };
    check('twelve of them, each with its own id', A.ALL.length === 12 && new Set(A.ALL.map(a => a.id)).size === 12);
    check('nobody starts with one', ids(A.check(none)) === '');
    const at = (more, id) => A.check({ ...none, ...more }).find(a => a.id === id);
    check('100 solves, not 99', at({ solves: 100 }, 'solves100').done && !at({ solves: 99 }, 'solves100').done && at({ solves: 99 }, 'solves100').left === 1);
    check('without an average nothing is said to be missing', at({}, 'sub20').left === null);
    check('20.00 is not under 20, and 19.99 is', !at({ ao5: 20000 }, 'sub20').done && at({ ao5: 20000 }, 'sub20').left === 1 && at({ ao5: 19990 }, 'sub20').done);
    check('19.996, which the timer writes as 20.00, is not either', !at({ ao5: 19996 }, 'sub20').done);
    check('1.35 s from 21.34', at({ ao5: 21340 }, 'sub20').left === 135, at({ ao5: 21340 }, 'sub20').left);
    check('five events, not four', at({ events: 5 }, 'events5').done && !at({ events: 4 }, 'events5').done);
    check('a first average of 9 tells only of the hardest', A.gained([], ['sub60', 'sub45', 'sub30', 'sub20', 'sub15', 'sub10']).join() === 'sub10');
    check('...and of each kind once', A.gained(['solves100'], ['solves100', 'solves1000', 'sub60', 'sub45']).join() === 'solves1000,sub45');

    const ALGORITHMS = new Function(`${read('algorithms.js')}; return ALGORITHMS;`)();
    for (const id of ['oll', 'pll']) check(`${id}: as many cases as there are`, ALGORITHMS['3x3'][id.toUpperCase()].length === A.ALL.find(a => a.id === id).need);
    const algs = (set, n) => ({ v: 1, cases: Object.fromEntries(ALGORITHMS['3x3'][set].slice(0, n).map(c => [`3x3|${set}|${c.name}`, { s: 'known' }])) });
    check('only known cases of the set count', A.knownCases({ cases: { '3x3|PLL|Aa': { s: 'known' }, '3x3|PLL|Ab': { s: 'learning' }, '3x3|PLL|E': { t: [1000] }, '3x3|OLL|OLL 1': { s: 'known' }, '4x4|PLL|x': { s: 'known' } } }, 'PLL') === 1);

    /* ---- from what is already kept ----------------------------------------- */
    {
        const p = page({ [TIMER]: timerData(['333', solves(900, 25)], ['222', solves(100, 5)], ['pyram', []]), [ALGS]: JSON.stringify(algs('PLL', 21)) }, STATS);
        check('a thousand old solves, without opening the timer', ids(p.window.Achievements.list()) === 'solves100,solves1000,sub60,sub45,sub30,pll', ids(p.window.Achievements.list()));
        check('a session with nothing in it is not an event', p.window.Achievements.list().find(a => a.id === 'events5').have === 2);
        const empty = page({}, STATS), bad = page({ [TIMER]: '{oops', [ALGS]: '[]' }, STATS);
        check('a browser with nothing, or with junk', ids(empty.window.Achievements.list()) === '' && ids(bad.window.Achievements.list()) === '');
        const fast2x2 = page({ [TIMER]: timerData(['222', solves(20, 4)]) }, STATS);
        check('a 2x2x2 average is not a 3x3x3 one', ids(fast2x2.window.Achievements.list()) === '');
    }

    /* ---- in the timer ------------------------------------------------------- */
    {
        const open = async (data) => { const p = page({ [TIMER]: data }, [...STATS, 'timer.js']); await p.window.TimerModule.init(); return p; };
        let p = await open(timerData(['333', solves(4, 19)]));
        const now = () => ids(p.window.Achievements.list());
        check('no notice for what was there', p.notice.hidden && now() === '');
        p.window.TimerModule.smartStart();
        check('nothing during the solve', p.notice.hidden);
        p.wait(19000); p.window.TimerModule.smartStop();
        check('after it, one notice, of the hardest', !p.notice.hidden && words(p.notice.innerHTML) === 'Achievement: Sub-20 average of 5', words(p.notice.innerHTML));
        check('...and the list has them', now() === 'sub60,sub45,sub30,sub20', now());
        p.wait(100);
        p.solve(19);
        check('not told again', p.notice.hidden);
        p.wait(100);
        p.solve(18);
        check('a PB without one is as it was', !p.notice.hidden && /^New PB!/.test(words(p.notice.innerHTML)) && !/Achievement/.test(p.notice.innerHTML), words(p.notice.innerHTML));
        p.wait(8000);
        check('it goes by itself', p.notice.hidden);

        p = await open(timerData(['333', [...solves(2, 25), ...solves(3, 19)]]));
        p.solve(14);
        check('a PB and an achievement share a notice', /^New PB!.*Achievement: Sub-20 average of 5$/.test(words(p.notice.innerHTML)), words(p.notice.innerHTML));

        // The same notice with the "Share" of the PB, and after a penalty.
        const sharing = async (data) => { const q = page({ [TIMER]: data }, [...STATS, 'timer.js'], { TimerShare: { prepare() { } } }); await q.window.TimerModule.init(); return q; };
        p = await sharing(timerData(['333', [...solves(2, 25), ...solves(3, 19)]]));
        p.solve(14); p.wait(100);
        const both = /^New PB!.*Achievement: Sub-20 average of 5Share$/;
        check('the achievement goes before "Share"', both.test(words(p.notice.innerHTML)), words(p.notice.innerHTML));
        p.key('2');
        check('+2, still a PB: the notice keeps the achievement', !p.notice.hidden && both.test(words(p.notice.innerHTML)) && /16\.00/.test(p.notice.innerHTML), words(p.notice.innerHTML));
        p.wait(8000);
        check('...and goes by itself', p.notice.hidden);

        p = await sharing(timerData(['333', [...solves(1, 15), ...solves(1, 19), ...solves(1, 20.5), ...solves(1, 25)]]));
        p.solve(19); p.wait(100);
        check('only an achievement: nothing to share', words(p.notice.innerHTML) === 'Achievement: Sub-20 average of 5', words(p.notice.innerHTML));
        p.key('2');
        check('+2 that takes it away: told of the one that is left', !p.notice.hidden && words(p.notice.innerHTML) === 'Achievement: Sub-30 average of 5' && now() === 'sub60,sub45,sub30', words(p.notice.innerHTML));
        p.key('1');
        check('...and right again', words(p.notice.innerHTML) === 'Achievement: Sub-20 average of 5', words(p.notice.innerHTML));
        p.key('3');
        p.wait(8000);
        check('it goes by itself too', p.notice.hidden);

        p = await open(timerData(['222', solves(99, 30)], ['333', solves(5, 9)]));
        p.solve(5);
        check('a solve of another event tells of its own only', /Achievement: Sub/.test(p.notice.innerHTML) === false, words(p.notice.innerHTML));

        p = await open(timerData(['333', solves(99, 70)]));
        p.solve(70);
        check('the hundredth solve', words(p.notice.innerHTML) === 'Achievement: 100 solves', words(p.notice.innerHTML));
        const list = p.window.TimerModule.state.sessions.x0.solves;
        check('...is in the list', now() === 'solves100');
        list.pop();
        check('...and deleted, no longer', now() === '');

        p = await open(timerData(['333', solves(99, 70)]));
        p.window.TimerModule.state.settings.pbNotice = false;
        p.solve(70);
        check('told not to, it says nothing', p.notice.hidden && now() === 'solves100');
    }
    {
        // Deleting for real, with the timer's own code: the records start again.
        const timer = read('timer.js');
        const body = timer.slice(timer.indexOf('function deleteSolveById('), timer.indexOf('\n    }\n', timer.indexOf('function deleteSolveById(')));
        check('a deletion starts the records the list reads again', body.includes('pbsChanged()') && /getRecords: \(event\) => \(pbCache \? pbCache\.get\(event\) : null\)/.test(timer));
        check('the button is under the personal bests', /window\.Achievements \? window\.Achievements\.button\(\) : ''/.test(timer) && A.button().includes('data-ach="open"'));
    }

    /* ---- on the server --------------------------------------------------------- */
    const tree = {};
    const keys = p => p.split('/').filter(Boolean);
    const getAt = p => keys(p).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
    const setAt = (p, v) => { const ks = keys(p), last = ks.pop(); let n = tree; for (const k of ks) n = n[k] = n[k] || {}; if (v === null) delete n[last]; else n[last] = v; };
    global.fetch = async (url, { method = 'GET', body } = {}) => {
        const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
        if (method === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(body))) setAt(`${p}/${k}`, v);
        if (method === 'PUT') setAt(p, JSON.parse(body));
        if (method === 'DELETE') setAt(p, null);
        const out = method === 'GET' ? getAt(p) : { ok: 1 };
        return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
    };
    Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
    const handler = require(path.join(ROOT, 'api/auth/[action].js'));
    const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));
    check('the server has the same ids', require(path.join(ROOT, 'api/auth/_profile.js'))._internal.ACHIEVEMENTS.join() === A.ALL.map(a => a.id).join());
    const ana = await accounts.create({ email: 'ana@example.com', password: 'a good password', name: 'Ana' });
    await accounts.verifyEmailWithoutMail(ana.uid);
    const token = require(path.join(ROOT, 'api/_lib/session.js')).issue(ana);
    const call = async (method, body, query = '') => {
        let out = null;
        const res = { setHeader() { }, end(b) { out = JSON.parse(b); } };
        await handler({ method, url: `/api/auth/profile${query}`, headers: { authorization: `Bearer ${token}` }, socket: {}, query: Object.fromEntries(new URLSearchParams(query)), body, async *[Symbol.asyncIterator]() { } }, res);
        return out.profile;
    };
    const shown = async () => (await call('GET', undefined, '?u=ana_s')).achievements.join();
    const save = more => call('POST', { enabled: true, handle: 'ana_s', ...more });

    await save({});
    check('a profile from before shows none', await shown() === '');
    let mine = await save({ achievements: ['sub20', 'pll'] });
    check('without the switch none is shown, or even kept', await shown() === '' && !mine.achievements.length);
    await save({ show: { achievements: true }, achievements: ['pll', 'sub20', '<b>', 'sub20', 7] });
    check('with it, those picked, and nothing that is not one', await shown() === 'sub20,pll', await shown());
    await save({ show: { achievements: true }, achievements: A.ALL.map(a => a.id) });
    check('three at the most', (await shown()).split(',').length === 3);
    await save({ show: { achievements: true }, achievements: 'sub20' });
    check('something else than a list is none', await shown() === '');
    await save({ show: { achievements: true }, achievements: ['sub20', 'pll'] });
    await save({ show: { achievements: false }, achievements: ['sub20', 'pll'] });
    check('switched off again, nothing', await shown() === '');

    /* ---- and kept true after each sync ------------------------------------------ */
    await save({ show: { achievements: true }, achievements: ['solves100', 'sub20'] });
    const claims = Buffer.from(JSON.stringify({ exp: Date.now() + 1e9 })).toString('base64');
    let asked = 0;
    const publish = async (data) => {
        asked = 0;
        const p = page({ [TIMER]: data, chq_profile_handle: 'ana_s', chq_auth_token: `x.${claims}.x` }, [...STATS, 'profile.js'], {
            atob: s => Buffer.from(s, 'base64').toString(), location: {},
            fetch: async (url, { method, body }) => { asked++; const profile = await call(method, JSON.parse(body)); return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify({ profile })) }; },
        });
        await p.window.CubingProfile.publishStats(true);
    };
    await publish(timerData(['333', solves(100, 19)]));
    check('the times give both: both stay, in one request', await shown() === 'solves100,sub20' && asked === 1, `${await shown()} ${asked}`);
    await publish(timerData(['333', solves(99, 19)]));
    check('one solve deleted: that one goes', await shown() === 'sub20', await shown());
    await publish(timerData(['333', solves(99, 19)]));
    check('...and nothing more is asked while it stays so', asked === 1, asked);
    await publish(timerData(['333', solves(100, 19)]));
    check('...and back with it', await shown() === 'solves100,sub20', await shown());

    /* ---- the pages and the words ---------------------------------------------------- */
    for (const file of ['index.html', 'timer.html']) {
        const html = read(file), i = name => html.indexOf(`src="${name}?v=`);
        check(`${file}: after the records, before the timer and the profile`, i('timer-pbs.js') > 0 && i('timer-achievements.js') > i('timer-pbs.js') && i('timer.js') > i('timer-achievements.js') && i('profile.js') > i('timer-achievements.js'));
    }
    check('the switch starts off', /<input type="checkbox" id="pf-show-ach">/.test(read('index.html')));
    const used = [...new Set((read('timer-achievements.js') + read('profile.js') + read('timer.js') + read('index.html')).match(/(?<=['"])(?:ach\.\w+|pf\.set\.(?:showAch|achNone))(?=['"])/g))];
    check('the words are found', used.length >= 20, used.length);
    const I18N = read('i18n.js');
    for (const key of used) {
        check(`${key} in English and Portuguese`, I18N.split(`'${key}':`).length === 3);
        for (const file of ['i18n-es.js', 'i18n-pl.js']) check(`${key} in ${file}`, read(file).includes(`'${key}':`));
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
