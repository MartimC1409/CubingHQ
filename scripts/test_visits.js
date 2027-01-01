/* Tests which pages people are on and which are opened the most: what a
   page says of itself (presence.js), what the server keeps of it
   (api/_lib/online.js, api/_lib/visits.js) and what the panel is told
   (/api/admin/online, /api/admin/visits). Run: node scripts/test_visits.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { clock, db, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const visits = require('../api/_lib/visits.js');
const auth = require('../api/auth/[action].js');
const { htmlFiles } = require('./version_assets.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb|presence|online|visits)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const SECOND = 1000, MINUTE = 60 * SECOND, DAY = 24 * 60 * MINUTE;
const idOf = (n) => String(n).padStart(32, '0');
async function say(body, ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0') {
    const res = { setHeader() { }, end() { } };
    await auth({ method: 'POST', url: '/api/auth/presence', query: {}, socket: {}, body, headers: { 'x-forwarded-for': '203.0.113.7', 'user-agent': ua, 'x-vercel-ip-country': 'PT' } }, res);
    return res.statusCode;
}

/** presence.js in a page of its own, with a clock that is moved by hand. */
function openPage(pathname, hash = '') {
    const sent = [], on = {}, timers = new Map(), location = { hostname: 'www.thecubinghq.com', protocol: 'https:', pathname, hash };
    let now = 0, next = 1;
    const listen = (type, fn) => { (on[type] = on[type] || []).push(fn); };
    const document = { visibilityState: 'visible', addEventListener: listen };
    vm.runInNewContext(read('presence.js'), {
        document, window: { addEventListener: listen }, location, navigator: {}, crypto: globalThis.crypto, Uint8Array,
        setTimeout: (fn, ms) => { timers.set(next, { fn, at: now + ms }); return next++; }, clearTimeout: (id) => timers.delete(id),
        fetch: async (url, options) => { sent.push(JSON.parse(options.body)); },
    });
    const fire = (type) => (on[type] || []).forEach(fn => fn({}));
    return {
        sent,
        go(to) { location.hash = to; fire('hashchange'); },
        see(yes) { document.visibilityState = yes ? 'visible' : 'hidden'; fire('visibilitychange'); },
        pass(ms) {
            for (const end = now + ms; ;) {
                const [id, due] = [...timers].sort(([, a], [, b]) => a.at - b.at)[0] || [];
                if (!due || due.at > end) { now = end; return; }
                now = due.at; timers.delete(id); due.fn();
            }
        },
    };
}
/** What a page opened at an address says it is. */
function said(pathname, hash) {
    const p = openPage(pathname, hash);
    p.pass(2 * SECOND);
    return p.sent[0].page;
}

(async () => {
    /* ---- what a page says it is ---------------------------------------------- */
    for (const [pathname, hash, page] of [
        ['/', '', '/'], ['/index.html', '', '/'], ['/', '#home', '/'], ['/timer.html', '', '/timer.html'], ['/timer.html', '#stats', '/timer.html'],
        ['/', '#news/records/333/single/world', '/#news'], ['/', '#trainers/week', '/#trainers'], ['/', '#history', '/#simulation'],
    ]) check(`${pathname}${hash} is ${page}`, said(pathname, hash) === page, said(pathname, hash));
    for (const [hash, page] of [['#fight/K7P4QX', '/#fights'], ['#vduel/K7P4QX', '/#vcube'], ['#vsolve/abcDEF123456', '/#vcube'], ['#u/rita_silva', '/#u'],
        ['#reset_uid=acct_1&reset_token=s3cret', '/'], ['#verify_uid=acct_1&verify_token=s3cret', '/'], ['#access_token=s3cret&expires_in=7200', '/']]) {
        check(`${hash} says nothing of who or of what room`, said('/', hash) === page, said('/', hash));
    }

    let p = openPage('/', '#news');
    p.pass(3 * MINUTE);
    check('it is opened once, however long it stays', p.sent.length === 3 && p.sent.filter(s => s.opened).length === 1 && p.sent[0].opened === true, p.sent);
    p.see(false); p.see(true); p.pass(2 * SECOND);
    check('back from another tab it is there again, and not opened again', p.sent.at(-1).page === '/#news' && !p.sent.at(-1).opened, p.sent.at(-1));
    let before = p.sent.length;
    p.go('#news/records'); p.pass(2 * SECOND);
    check('a filter of the same page is not another page', p.sent.length === before);
    p.go('#sor'); p.go('#records'); p.pass(2 * SECOND);
    check('another view is another page, and one passed through is not', p.sent.length === before + 1 && p.sent.at(-1).page === '/#records' && p.sent.at(-1).opened === true, p.sent.slice(before));
    p.pass(MINUTE);
    check('and it goes on once a minute', p.sent.length === before + 2 && !p.sent.at(-1).opened);
    p.see(false);
    before = p.sent.length;
    p.go('#news'); p.pass(5 * MINUTE);
    check('out of sight nothing is said', p.sent.length === before);

    /* ---- the list of pages ------------------------------------------------------ */
    const pages = htmlFiles().filter(f => !/^admin/.test(f) && f !== 'move.html');
    const lost = pages.filter(f => !visits.pageOf(said(`/${f}`)));
    check('every page of the site is in the list', pages.length > 20 && !lost.length, lost);
    const [, routes] = /const HASH_TO_VIEW = \{([\s\S]*?)\};/.exec(read('app.js')), hashes = [...routes.matchAll(/'(#[a-z0-9]+)'/g)].map(m => m[1]);
    const gone = hashes.filter(hash => !visits.pageOf(said('/', hash)));
    check('and every view of the home page', hashes.length > 15 && !gone.length, gone);
    check('each with a name and a key of its own', [0, 1, 2].every(i => new Set(visits.PAGES.map(row => row[i])).size === visits.PAGES.length) && visits.PAGES.every(([key]) => /^[a-z0-9-]+$/.test(key)));
    check('with or without the end of the address', visits.pageOf('/guides') === 'guides' && visits.pageOf('/guides/index.html') === 'guides');

    /* ---- the server ---------------------------------------------------------------- */
    fresh();
    const today = visits.dateOf(Date.now()), kept = async () => (await rtdb.get('coach/_visits')) || {};
    await say({ id: idOf(1), page: '/timer.html', opened: true });
    await say({ id: idOf(1), page: '/timer.html' });
    check('opened once is one visit', JSON.stringify(await kept()) === JSON.stringify({ [today]: { timer: 1 } }), await kept());
    check('and the row says which page', (await rtdb.get(`coach/_online/${idOf(1)}`)).page === 'timer');
    await Promise.all(Array.from({ length: 20 }, (_, i) => say({ id: idOf(i + 2), page: '/#news', opened: true })));
    check('twenty at the same time are twenty', (await kept())[today].news === 20, await kept());
    for (const page of ['/nada.html', '../accounts', '/#nada', 'timer', '__proto__', { a: 1 }, ['/'], null, 7]) {
        check(`${JSON.stringify(page)} is not counted, and is answered the same`, await say({ id: idOf(50), page, opened: true }) === 200 && !('page' in await rtdb.get(`coach/_online/${idOf(50)}`)));
    }
    await say({ id: idOf(51), page: '/timer.html', opened: 'sim' });
    await say({ id: 'abc', page: '/timer.html', opened: true });
    await say({ id: idOf(52), page: '/timer.html', opened: true }, 'Mozilla/5.0 (compatible; Googlebot/2.1)');
    await say({ id: idOf(1), page: '/timer.html', opened: true, gone: true });
    check('nor is what a page would not say, nor a robot', JSON.stringify((await kept())[today]) === JSON.stringify({ timer: 1, news: 20 }), await kept());
    check('only numbers are kept', Object.values((await kept())[today]).every(Number.isInteger) && !/0{20}|203\.0|PT/.test(JSON.stringify(await kept())));
    db.down = true;
    check('with the database down the page is told nothing', await say({ id: idOf(3), page: '/', opened: true }) === 200);
    db.down = false;

    /* ---- the panel -------------------------------------------------------------------- */
    fresh();
    check('only for who is in', (await call('visits', { method: 'GET' })).status === 401);
    let cookie = await signIn();
    const ask = async (what) => (await call(what, { method: 'GET', cookie })).body;
    let most = await ask('visits');
    check('no visits is an empty answer', most.since === null && most.periods.map(x => x.days).join() === '1,7,30' && most.periods.every(x => !x.pages.length), most);
    const say2 = async (n, page) => say({ id: idOf(n), ...(page && { page, opened: true }) });
    await say2(1, '/timer.html'); await say2(2, '/timer.html'); await say2(3, '/#news'); await say2(4);
    const now = await ask('online');
    check('where they are: most people first, those not known last', now.pages.map(x => `${x.name} ${x.people}`).join() === 'Timer 2,Notícias 1,null 1', now.pages);
    check('and by country as before', now.total === 4 && now.countries[0].people === 4);
    const first = visits.dateOf(Date.now());
    clock.advance(8 * DAY);
    cookie = await signIn();
    for (const n of [5, 6, 7]) await say2(n, '/#news');
    await say2(8, '/');
    most = await ask('visits');
    const list = (days) => most.periods.find(x => x.days === days).pages.map(x => `${x.name} ${x.visits}`).join();
    check('today and the last 7 days leave out what is older', list(1) === 'Notícias 3,Página inicial 1' && list(7) === list(1), most);
    check('the last 30 add it up, most visited first', list(30) === 'Notícias 4,Timer 2,Página inicial 1' && most.since === first, most);
    await rtdb.set(`coach/_visits/${visits.dateOf(Date.now())}/old-page`, 99);
    check('a page that is no longer in the list is left out', !/99/.test(JSON.stringify(await ask('visits'))));
    clock.advance(25 * DAY);
    await visits.prune();
    check('what is too old to be shown is deleted', Object.keys(await kept()).length === 1 && !(first in await kept()), await kept());
    check('by the daily run', /visits\.js'\)\.prune\(\)/.test(read('api/auth/_alerts.js')));

    check('the privacy policy says so', /which page it is[\s\S]*how many times each page is opened each day: a total/.test(read('privacy.html')) && !/never your IP address, your account or which page/.test(read('privacy.html')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
