/* Tests the coins and the collection (api/_lib/coins.js, /api/auth/coins,
   collection.js).

   Coins come from taking part, as the server already counts it: one daily
   challenge a day, one league a week. Sending the same attempt twice earns
   nothing more; a balance cannot be sent, nor an item given to oneself; of
   two purchases at once with coins for one, one goes through. What is worn
   has to be owned, and the frame shows on the public profile. All of it is
   in the copy of the account's data and goes with the account. Then the
   page: every item drawn and named in every language.

   Run: node scripts/test_coins.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { db, fresh } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const session = require('../api/_lib/session.js');
const accounts = require('../api/_lib/accounts.js');
const coins = require('../api/_lib/coins.js');
const limits = require('../api/_lib/ratelimit.js');
const auth = require('../api/auth/[action].js');
const D = require('../daily.js');
const L = require('../league.js');

const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}

async function call(action, { headers = {}, body, query = '' } = {}) {
    let out = null;
    const sent = {};
    const res = { statusCode: 0, setHeader(k, v) { sent[k.toLowerCase()] = v; }, end(b) { out = b ? JSON.parse(b) : null; } };
    const req = { method: body ? 'POST' : 'GET', url: `/api/auth/${action}${query}`, query: Object.fromEntries(new URLSearchParams(query)), headers, socket: {}, body };
    await auth(req, res);
    return { status: res.statusCode, body: out, headers: sent };
}
async function person(email, name) {
    const u = await accounts.create({ email, password: 'a good password', name });
    await accounts.verifyEmailWithoutMail(u.uid);
    return { uid: u.uid, headers: { authorization: `Bearer ${session.issue(u)}` } };
}
/** That many days of the challenge done, as the server writes them down. */
const days = (uid, n) => rtdb.set(`coach/${uid}/daily`, Object.fromEntries(Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), true])));

(async () => {
    fresh();
    limits._reset();
    const ana = await person('ana@example.com', 'Ana'), rui = await person('rui@example.com', 'Rui');
    const today = D.today(), week = L.weekOf();
    const mine = async who => (await call('coins', who)).body.me;
    const buy = (who, id, more) => call('coins', { headers: who.headers, body: { buy: id, ...more } });
    const wear = (who, slot, id) => call('coins', { headers: who.headers, body: { wear: { slot, id } } });
    const cheap = coins.ITEMS.reduce((a, b) => (a.price <= b.price ? a : b));

    /* ---- what there is ------------------------------------------------ */
    let r = await call('coins');
    check('anyone can see what there is', r.status === 200 && r.body.items.length >= 8 && r.body.items.length <= 12 && r.body.me === null, r.body);
    check('...cube themes and profile frames', ['cube', 'frame'].every(slot => r.body.items.some(i => i.slot === slot)) && r.body.items.every(i => /^(cube|frame)$/.test(i.slot) && Number.isInteger(i.price) && i.price > 0));
    check('...each with a name of its own', new Set(r.body.items.map(i => i.id)).size === r.body.items.length);
    check('a new account starts with nothing', (await mine(ana)).balance === 0 && !(await mine(ana)).items.length);
    check('buying needs a sign-in', (await call('coins', { body: { buy: cheap.id } })).status === 401);

    /* ---- earning ------------------------------------------------------- */
    const attempt = { headers: ana.headers, body: { date: today, time: 12000, penalty: '' } };
    r = await call('daily', attempt);
    check('the daily challenge says what it earned', r.status === 200 && r.body.coins === coins.EARN.daily, r.body);
    check('...and it is there', (await mine(ana)).balance === 10, await mine(ana));
    r = await call('daily', attempt);
    check('the same attempt again earns nothing', r.status === 409 && !('coins' in r.body) && (await mine(ana)).balance === 10);
    await Promise.all([1, 2, 3].map(() => call('daily', { headers: rui.headers, body: attempt.body })));
    check('...nor the same one three times at once', (await mine(rui)).balance === 10, await mine(rui));

    const solves = Array.from({ length: 5 }, () => ({ time: 15000, penalty: '' }));
    r = await call('league', { headers: ana.headers, body: { week, solves } });
    check('a week of the league earns its own', r.status === 200 && r.body.coins === 50 && (await mine(ana)).balance === 60, r.body);
    r = await call('league', { headers: ana.headers, body: { week, solves } });
    check('...once', r.status === 409 && (await mine(ana)).balance === 60);
    r = await call('league', { headers: rui.headers, body: { week, solves: solves.map(() => ({ time: 90000, penalty: 'DNF' })) } });
    check('a slow week or a DNF earns the same: it is for taking part', r.body.coins === 50 && (await mine(rui)).balance === 60, r.body);

    /* ---- what a browser cannot do ------------------------------------------ */
    for (const body of [{ balance: 9999 }, { items: { aurora: true } }, { earn: 'daily' }, { buy: 'nope' }, { buy: '__proto__' }, { buy: ['x'] }, {}]) {
        r = await call('coins', { headers: ana.headers, body });
        check(`refused: ${JSON.stringify(body)}`, r.status >= 400 && r.status < 500, r);
    }
    r = await buy(ana, 'aurora', { price: 0, balance: 9999 });
    check('a price of its own does not count', r.status === 409 && r.body.error.code === 'too_few_coins', r.body);
    check('nobody wears what they do not have', (await wear(ana, 'frame', 'aurora')).status === 403);
    r = await mine(ana);
    check('...and nothing changed', r.balance === 60 && !r.items.length && !r.on.frame && !r.on.cube, r);

    /* ---- buying ------------------------------------------------------------- */
    await days(ana.uid, 20);
    const before = (await mine(ana)).balance;
    r = await buy(ana, cheap.id);
    check('bought, and paid for', r.status === 200 && r.body.me.balance === before - cheap.price && r.body.me.items.includes(cheap.id), r.body);
    check('...and on at once', r.body.me.on[cheap.slot] === cheap.id, r.body.me);
    r = await buy(ana, cheap.id);
    check('the same one again costs nothing', r.status === 200 && r.body.me.balance === before - cheap.price && r.body.me.items.length === 1, r.body);

    // Coins for one of two, both asked for at the same moment.
    const [one, two] = coins.ITEMS.filter(i => i.price >= 120 && i.price <= 150);
    await rtdb.del(`coach/${rui.uid}/league`);
    await days(rui.uid, 15);
    let meeting = 0, open;
    const both = new Promise(done => { open = done; });
    // Both have read the wallet before either writes it.
    db.before = async (method, where) => { if (method === 'PUT' && where.includes('/coins')) { if (++meeting === 2) open(); await both; } };
    const got = await Promise.all([buy(rui, one.id), buy(rui, two.id)]);
    db.before = null;
    check('two purchases at once, coins for one: one goes through', got.map(x => x.status).sort().join() === '200,409' && meeting >= 2, got.map(x => x.body));
    r = await mine(rui);
    check('...one item, and no debt', r.items.length === 1 && r.balance === 150 - coins.ITEMS.find(i => i.id === r.items[0]).price, r);

    /* ---- wearing ---------------------------------------------------------------- */
    await days(ana.uid, 120);
    const frame = coins.ITEMS.find(i => i.slot === 'frame'), cube = coins.ITEMS.find(i => i.slot === 'cube');
    await buy(ana, frame.id);
    await buy(ana, cube.id);
    check('a frame does not go on the cube', (await wear(ana, 'cube', frame.id)).status === 403);
    r = await wear(ana, 'cube', null);
    check('taken off, and still owned', r.status === 200 && r.body.me.on.cube === null && r.body.me.items.includes(cube.id), r.body);
    r = await wear(ana, 'cube', cube.id);
    check('put on again, for nothing', r.status === 200 && r.body.me.on.cube === cube.id && r.body.me.on.frame === frame.id, r.body);
    check('no other place to wear things', (await wear(ana, 'hat', null)).status === 400 && (await wear(ana, '__proto__', null)).status === 400);

    await call('profile', { headers: ana.headers, body: { enabled: true, handle: 'ana' } });
    r = await call('profile', { query: '?u=ana' });
    check('the public profile has the frame', r.body.profile.frame === frame.id, r.body);
    check('...and nothing else of the collection', !/balance|"items"|coins/.test(JSON.stringify(r.body)), r.body);
    await wear(ana, 'frame', null);
    check('...until it is taken off', (await call('profile', { query: '?u=ana' })).body.profile.frame === null);

    /* ---- the account's data ------------------------------------------------------- */
    r = await call('export', ana);
    const copy = r.body.coins;
    check('the copy has the balance, the items and when each coin came', copy && copy.balance === (await mine(ana)).balance && copy.items[frame.id].paid === frame.price && copy.items[frame.id].at > 0 && copy.earned.length === 121 && copy.earned.some(e => e.from === 'league' && e.when === week && e.coins === 50), copy && { ...copy, earned: copy.earned.length });
    check('...once, not among what the retired coach left', !(r.body.retiredAiCoach || {}).coins);
    r = await call('delete-account', { headers: ana.headers, body: { password: 'a good password' } });
    check('deleting the account takes them', r.status === 200 && (await rtdb.get(`coach/${ana.uid}`)) === null, r.body);
    r = await buy(ana, cheap.id);
    check('...and nothing is bought for it again', r.status === 401 && (await rtdb.get(`coach/${ana.uid}`)) === null, r.body);

    db.down = true;
    console.error = (log => (...a) => (/^\[/.test(String(a[0])) ? undefined : log(...a)))(console.error);
    r = await call('coins', rui);
    db.down = false;
    check('with the database away it says so', r.status === 503 && r.body.error.code === 'storage', r.body);

    /* ---- the page --------------------------------------------------------------------- */
    const css = read('emerald-ui.css'), html = read('index.html'), page = read('collection.js');
    for (const { id, slot } of coins.ITEMS) check(`${id} is drawn`, css.includes(slot === 'cube' ? `[data-cube-theme="${id}"]` : `.pf-frame-${id}`));
    const words = { en: read('i18n.js').split('addDict(')[0], es: read('i18n-es.js'), pl: read('i18n-pl.js') };
    const keys = [...new Set([...page.matchAll(/T\('(col\.[\w.]+)'/g)].map(m => m[1]).concat([...html.matchAll(/"(col\.[\w.]+)"/g)].map(m => m[1]), coins.ITEMS.map(i => `col.i.${i.id}`)))];
    for (const [lang, text] of Object.entries(words)) {
        // English and Portuguese share a file.
        const missing = keys.filter(k => text.split(`'${k}':`).length - 1 < (lang === 'en' ? 2 : 1));
        check(`every text of the page in ${lang === 'en' ? 'en and pt' : lang}`, keys.length > 20 && !missing.length, missing);
    }
    check('...and Brazilian Portuguese has its own where they differ', /'col\.signin': "Entre na sua conta/.test(read('i18n-pt-br.js')));
    check('the account has a way in', /id="account-collection"[^>]*href="#collection"/.test(html) && /id="collection-view"/.test(html));
    check('the policy says what is kept', /coins/i.test(read('privacy.html')));
    check('...and what stays on the device', read('cookies.html').includes(/THEME_KEY = '(\w+)'/.exec(page)[1]));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
