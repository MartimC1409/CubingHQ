/* Tests the days in a row and the calendar of the daily challenge
   (daily.js, /api/auth/daily, home-today.js).

   Days are UTC, like the challenge. Three in a row are 3; a day missed
   starts again at 1; before today's is done, yesterday's row still
   shows; midnight never counts a day twice; a DNF is a day done. Signed
   in, the answer brings the days of the last 60, mine and nobody
   else's. Signed out, this device keeps them. Then the texts.

   Run: node scripts/test_daily_streak.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const D = require(path.join(ROOT, 'daily.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const DAY = 86400000;
const iso = t => new Date(t).toISOString().slice(0, 10);
const row = (last, n) => Array.from({ length: n }, (_, i) => iso(Date.parse(last) - i * DAY));

/* ---- counting ------------------------------------------------------------- */
const streak = D.streak || (() => undefined);
check('nothing done: 0', streak([], '2027-01-01') === 0);
check('three in a row, over the new year: 3', streak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01') === 3);
check("before today's, yesterday's row still shows", streak(['2026-12-30', '2026-12-31'], '2027-01-01') === 2);
check('a day missed: 0 until it is done again', streak(['2026-12-29', '2026-12-30'], '2027-01-01') === 0);
check('...and then 1', streak(['2026-12-29', '2026-12-30', '2027-01-01'], '2027-01-01') === 1);
check('the same day twice counts once', streak(['2026-12-31', '2027-01-01', '2027-01-01'], '2027-01-01') === 2);
check('the day the clocks change is a day like the others', streak(row('2027-03-30', 5), '2027-03-30') === 5);

/* ---- as much of a page as the panel needs ----------------------------------- */
function page(storage, { now = Date.UTC(2027, 0, 1, 12), answer, lang } = {}) {
    const on = {}, asked = [], clock = { now };
    const el = () => ({ hidden: true, innerHTML: '', on: {}, setAttribute() { }, contains: () => false, querySelector: () => null, addEventListener(t, f) { const first = this.on[t]; this.on[t] = first ? (e) => { first(e); f(e); } : f; } });
    const els = { 'cs-daily': el(), 'cs-btn-daily': el() };
    class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
    const w = {
        console, Date: FakeDate, Intl, location: { hash: '' },
        localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
        document: { activeElement: null, getElementById: id => els[id] || null, addEventListener: (t, f) => { on[t] = f; } },
        fetch: async (url, o) => { asked.push({ url, o }); const body = answer ? answer(url, o) : null; return { ok: !!body, json: async () => body || {} }; },
        TimerModule: { startDaily: async () => { }, setDailyPenalty() { } },
    };
    if (lang) w.AppI18N = { t: (k, f) => f, locale: () => lang };
    w.self = w;
    vm.createContext(w);
    vm.runInContext(read('daily.js'), w, { filename: 'daily.js' });
    on.DOMContentLoaded();
    const settle = () => new Promise(r => setTimeout(r, 5));
    const tap = async (attr, value) => {
        els['cs-daily'].on.click({ target: { closest: s => (s.startsWith(`[data-daily${attr}`) ? { dataset: { daily: value, dailyDay: value, dailyMonth: value, dailyPen: value } } : null) } });
        await settle();
    };
    return {
        storage, asked, clock, w,
        html: () => els['cs-daily'].innerHTML,
        async open() { els['cs-btn-daily'].on.click(); await settle(); return this; },
        async solve(time, penalty) {
            await tap('="arm"', 'arm');
            return () => { on['cs-solve-recorded']({ detail: { solve: { time, penalty, scramble: D.scrambleFor(this.armed || D.today(clock.now)) } } }); return settle(); };
        },
        day: date => tap('-day', date), month: n => tap('-month', String(n)), answer: penalty => tap('-pen', penalty),
    };
}
const text = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const doneDays = h => [...h.matchAll(/data-daily-day="([^"]+)"/g)].map(m => m[1]);

(async () => {
    /* ---- signed out: on this device ----------------------------------------- */
    {
        const p = await page({}).open();
        check('nothing done yet: no row and no calendar', !/in a row/.test(p.html()) && !/cs-daily-cal/.test(p.html()));
        await (await p.solve(12340, ''))();
        check('the first: 1 day', /1 day in a row/.test(text(p.html())), text(p.html()));
        p.clock.now += DAY;
        await p.open(); await p.open();
        check("the next day, before today's: still 1", /1 day in a row/.test(text(p.html())));
        await (await p.solve(9000, 'DNF'))();
        check('a DNF is a day done', /2 days in a row/.test(text(p.html())), text(p.html()));
        p.clock.now += DAY;
        await p.open(); await p.open();
        await (await p.solve(10000, '+2'))();
        check('three in a row: 3', /3 days in a row/.test(text(p.html())));
        check('the calendar has the three', doneDays(p.html()).join() === '2027-01-01,2027-01-02,2027-01-03', doneDays(p.html()));
        const n = p.asked.length;
        await p.day('2027-01-01');
        check('a day shows its time', /12\.34/.test(text(p.html())));
        await p.day('2027-01-02');
        check('...or DNF', /DNF/.test(text(p.html())));
        check('signed out, no day is asked of the server', p.asked.length === n && p.asked.every(a => !a.o.headers.Authorization));
        p.clock.now += 2 * DAY;
        await p.open(); await p.open();
        check('a day missed: no row', !/in a row/.test(text(p.html())));
        await (await p.solve(10000, ''))();
        check('...and 1 again', /1 day in a row/.test(text(p.html())));
    }
    {
        // Ready before midnight, solved after it: it is the day it was asked for.
        const p = await page({}, { now: Date.UTC(2027, 0, 1, 23, 59) }).open();
        p.armed = '2027-01-01';
        const stop = await p.solve(12000, '');
        p.clock.now += 2 * 60 * 1000;
        await stop();
        check('midnight in the middle: one day', /1 day in a row/.test(text(p.html())) && doneDays(p.html()).join() === '2027-01-01', doneDays(p.html()));
        p.armed = null;
        await p.open(); await p.open();
        await (await p.solve(11000, ''))();
        check("...and then the new day's: two", /2 days in a row/.test(text(p.html())));
    }
    {
        // The panel asks whether the solve was fine: what is answered is what the day keeps.
        const p = await page({ chq_daily_done: JSON.stringify({ date: '2026-12-31', time: 9870, penalty: '' }) }).open();
        await (await p.solve(12000, ''))();
        check('asked, not answered: the day before is kept and the row goes on', /data-daily-pen/.test(p.html()) && /2 days in a row/.test(text(p.html())), text(p.html()));
        await p.answer('DNF');
        await p.day('2027-01-01');
        check('answered DNF: still a day done, and the calendar says DNF', /2 days in a row/.test(text(p.html())) && /1 January: DNF/.test(text(p.html())), text(p.html()));
        await p.day('2026-12-31');
        check('...and the day before keeps its time', /31 December: 9\.87/.test(text(p.html())), text(p.html()));
    }
    {
        const old = { chq_daily_done: JSON.stringify({ date: '2026-12-31', time: 9870, penalty: '' }) };
        check('what was done before this existed counts', /1 day in a row/.test(text((await page(old).open()).html())));
        const many = Object.fromEntries(row('2026-12-31', 90).map(d => [d, { time: 10000, penalty: '' }]));
        const p = await page({ chq_daily_days: JSON.stringify(many) }).open();
        check('more than it remembers: 60+', /60\+ days in a row/.test(text(p.html())), text(p.html()));
        await (await p.solve(9000, ''))();
        await p.open(); await p.open();
        p.clock.now += DAY; await p.open(); await p.open(); await (await p.solve(9000, ''))();
        const kept = Object.keys(JSON.parse(p.storage.chq_daily_days));
        check('this device keeps the last 60, not more', kept.length <= 61 && !kept.includes('2026-10-15'), kept.length);
        for (const bad of ['{', 'null', '[]', '"x"', '{"zz":1,"2026-12-31":null}']) check(`unreadable (${bad}): the panel still opens`, /cs-daily-scr/.test((await page({ chq_daily_days: bad, chq_daily_done: bad }).open()).html()));
    }

    /* ---- the months ---------------------------------------------------------- */
    {
        const days = JSON.stringify(Object.fromEntries(['2026-11-20', '2026-12-30', '2026-12-31'].map(d => [d, { time: 10000, penalty: '' }])));
        const p = await page({ chq_daily_days: days }).open();
        check('opens on this month', /January 2027/.test(p.html()) && !doneDays(p.html()).length);
        check('...with no next one', /data-daily-month="1"[^>]* disabled/.test(p.html()));
        await p.month(-1);
        check('the one before', /December 2026/.test(p.html()) && doneDays(p.html()).join() === '2026-12-30,2026-12-31');
        check('...has its 31 days, from a Tuesday', (p.html().match(/<li/g) || []).length === 31 && /grid-column-start:\s*2/.test(p.html()));
        await p.month(-1);
        check('as far back as the days go', /November 2026/.test(p.html()) && /data-daily-month="-1"[^>]* disabled/.test(p.html()));
        const br = await page({ chq_daily_days: days }, { lang: 'pt-BR' }).open();
        await br.month(-1);
        check('in Brazil the week starts on Sunday', /grid-column-start:\s*3/.test(br.html()));
    }

    /* ---- signed in: from the account, for this account only -------------------- */
    {
        const answer = url => (/date=2027-01-01$/.test(url) ? { entries: [], count: 0, mine: null, days: ['2026-12-30', '2026-12-31'] } : { entries: [], count: 1, mine: { time: 8000, penalty: '+2', rank: 1 } });
        const p = await page({ chq_auth_token: 'ana' }, { answer }).open();
        check('the days of the account', /2 days in a row/.test(text(p.html())), text(p.html()));
        await p.month(-1); await p.day('2026-12-31');
        check("a day done on another device: its time is asked for and shown", /date=2026-12-31$/.test(p.asked.at(-1).url) && /10\.00\+/.test(text(p.html())), text(p.html()));
        const n = p.asked.length;
        await p.day('2026-12-30'); await p.day('2026-12-31');
        check('...once', p.asked.length === n + 1);
        check('without a connection, the row is still here', /2 days in a row/.test(text((await page(p.storage).open()).html())));
        p.storage.chq_auth_token = 'bruno';
        check("another account does not see it", !/in a row/.test(text((await page(p.storage).open()).html())));
        delete p.storage.chq_auth_token;
        check('...nor anybody signed out', !/in a row/.test(text((await page(p.storage).open()).html())));
    }

    /* ---- the server ------------------------------------------------------------ */
    {
        const tree = {}, asked = [];
        const at = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
        const put = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = n[k] || {}; }); n[ks.at(-1)] = v; };
        let broken = false;
        global.fetch = async (url, o = {}) => {
            const u = new URL(url), p = decodeURIComponent(u.pathname).replace(/\.json$/, '').slice(1), m = o.method || 'GET';
            if (m === 'GET') asked.push(p + decodeURIComponent(u.search));
            if (broken && /\/daily$/.test(p)) return { ok: false, status: 500, text: async () => '' };
            if (m === 'PUT') put(p, JSON.parse(o.body));
            if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(o.body))) put(`${p}/${k}`, v);
            let out = m === 'GET' ? at(p) : { ok: 1 };
            const from = u.searchParams.get('startAt');
            if (out && from) out = Object.fromEntries(Object.entries(out).filter(([k]) => k >= JSON.parse(from)));
            return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
        };
        Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
        const handler = require(path.join(ROOT, 'api/auth/[action].js'));
        const session = require(path.join(ROOT, 'api/_lib/session.js'));
        const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));
        const get = async (date, u) => {
            let out = null; asked.length = 0;
            const res = { statusCode: 0, setHeader() { }, end(b) { out = { status: this.statusCode, body: JSON.parse(b) }; } };
            await handler({ method: 'GET', url: `/api/auth/daily?date=${date}`, query: { action: 'daily', date }, headers: u ? { authorization: `Bearer ${session.issue(u)}` } : {}, socket: {} }, res);
            return out;
        };
        const mk = (email, name) => accounts.create({ email, password: 'a good password', name });
        const ana = await mk('ana@example.com', 'Ana'), bruno = await mk('bruno@example.com', 'Bruno');
        const today = D.today(), ago = n => iso(Date.parse(today) - n * DAY);
        put(`coach/${ana.uid}/daily`, Object.fromEntries([1, 2, 60, 61, 400].map(n => [ago(n), true])));
        const dayReads = () => asked.filter(a => /^coach\/[^/]+\/daily(\?|$)/.test(a));

        let r = await get(today, ana);
        check('signed in: my days, oldest first, the last 60 only', JSON.stringify(r.body.days) === JSON.stringify([ago(60), ago(2), ago(1)]), JSON.stringify(r.body.days));
        check('...one read, and no more than those', dayReads().length === 1 && /orderBy="\$key"&startAt="/.test(dayReads()[0]), dayReads().join());
        r = await get(today, bruno);
        check("another account gets its own, not hers", Array.isArray(r.body.days) && !r.body.days.length);
        r = await get(today);
        check('signed out: no days and no read', r.status === 200 && !('days' in r.body) && !dayReads().length);
        r = await get(ago(30), ana);
        check("the time of an old day: no list again", r.status === 200 && !('days' in r.body) && !dayReads().length);
        broken = true;
        const quiet = console.error; console.error = () => { };
        r = await get(today, ana);
        console.error = quiet;
        check('the days cannot be read: the ranking still comes', r.status === 200 && Array.isArray(r.body.entries) && !('days' in r.body), JSON.stringify(r.body));
    }

    /* ---- the home page and the texts -------------------------------------------- */
    check('the card has room for the row', /id="hd-daily"><\/b><small id="hd-daily-note"><\/small>/.test(read('index.html')));
    {
        const p = page({ chq_daily_done: JSON.stringify({ date: '2026-12-31', time: 9000, penalty: '' }) });
        check('...and says it before the panel is ever opened', p.w.ChqDaily.streakText && p.w.ChqDaily.streakText() === '1 day in a row');
        check('...and nothing when there is none', page({}).w.ChqDaily.streakText && page({}).w.ChqDaily.streakText() === '');
        check('home-today.js shows it', /\$\('hd-daily-note'\)\.textContent = root\.ChqDaily\.streakText\(\)/.test(read('home-today.js')));
    }
    for (const key of ['streak1', 'streak', 'calHint', 'calFailed', 'calLoading', 'calPrev', 'calNext', 'calDone']) {
        const has = f => (read(f).match(new RegExp(`'daily\\.${key}':`, 'g')) || []).length;
        check(`daily.${key} in every language`, has('i18n.js') === 2 && has('i18n-es.js') === 1 && has('i18n-pl.js') === 1, [has('i18n.js'), has('i18n-es.js'), has('i18n-pl.js')].join());
    }
    check('what is kept on the device is in the cookie policy', /chq_daily_days/.test(read('cookies.html')) && /chq_daily_account/.test(read('cookies.html')));
    check('...and goes when the account goes', /SIGN_IN_KEYS\.push\('chq_daily_account'\)/.test(read('account-tools.js')) && /TIME_KEYS\.push\('chq_daily_days', 'chq_daily_done'\)/.test(read('account-tools.js')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
