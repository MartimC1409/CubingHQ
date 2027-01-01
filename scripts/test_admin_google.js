/* Tests the statistics from Google: the way there and back, what is kept
   of it, the numbers AdSense and Search Console give, and what is said
   when one of them gives none.

   Run: node scripts/test_admin_google.js */
'use strict';

const { google, clock, fresh, call, signIn, OWNER, HOST } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { hasSecret } = require('../api/admin/_change-schema.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
const logged = [];
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? logged.push(args.join(' ')) : log(...args)))(console.error);

const MINUTE = 60 * 1000;
const near = (a, b) => Math.abs(a - b) < 1e-9;
let cookie;
const get = (days) => call('google', { method: 'GET', cookie, query: days ? `?days=${days}` : '' });
const post = (action, body) => call(action, { cookie, body });
const ready = async () => { fresh(); cookie = await signIn(); };
async function connect(scopes) {
    const { url } = (await post('google-start')).body;
    return post('google-finish', google.agree(url, scopes));
}
const dateIn = (timeZone, back = 0) => new Date(Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(Date.now())) - back * 86400000).toISOString().slice(0, 10);

(async () => {
    /* ---- there and back ------------------------------------------------------ */
    await ready();
    let r = await get();
    check('before it is connected it says so and asks Google nothing', r.status === 200 && JSON.stringify(r.body) === '{"connected":false}' && !google.asked.length, r.body);

    r = await post('google-start');
    const url = new URL(r.body.url), q = url.searchParams;
    check('it goes to Google', url.origin + url.pathname === 'https://accounts.google.com/o/oauth2/v2/auth' && q.get('client_id') === google.ID && q.get('response_type') === 'code', r.body);
    check('to read, and nothing more', q.get('scope') === Object.values(google.SCOPES).join(' ') && q.get('scope').split(' ').every(s => s.endsWith('.readonly')));
    check('for good, and back to the panel', q.get('access_type') === 'offline' && q.get('prompt') === 'consent' && q.get('redirect_uri') === `https://${HOST}/admin/`);
    check('the secret stays here', !r.text.includes(google.SECRET));

    const back = google.agree(r.body.url);
    for (const [what, body] of [
        ['no state', { code: back.code }], ['no code', { state: back.state }], ['a state that is not one', { ...back, state: 'x' }], ['a code with a line in it', { ...back, code: 'a\nb' }],
    ]) check(`${what} is refused`, (await post('google-finish', body)).status === 400);
    const forged = back.state.slice(0, -1) + (back.state.endsWith('A') ? 'B' : 'A');
    for (const [what, state] of [['a forged state', forged], ['a state given more time', back.state.replace(/^\d{13}/, d => String(Number(d) + 1))]]) {
        r = await post('google-finish', { ...back, state });
        check(`${what} is refused`, r.status === 409 && r.body.error.code === 'bad_state', r.body);
    }
    const mine = cookie;
    cookie = await signIn();
    r = await post('google-finish', back);
    check('and so is one from another session', r.status === 409 && r.body.error.code === 'bad_state');
    cookie = mine;
    check('none of which reached Google or was kept', !google.asked.length && !(await rtdb.get('coach/_admin/google')));

    r = await post('google-finish', back);
    check('the right one connects', r.status === 200 && r.body.adsense === true && r.body.search === true, r.body);
    const row = await rtdb.get('coach/_admin/google');
    check('what is kept is the way in, who made it and when', Object.keys(row).sort().join() === 'adsense,at,refresh,search,uid' && google.refresh.has(row.refresh) && row.uid === OWNER);
    r = await post('google-finish', back);
    check('the same code does not work twice', r.status === 409 && /já foi usado/.test(r.body.error.message), r.body);
    check('and did not spoil the connection', (await rtdb.get('coach/_admin/google')).refresh === row.refresh);
    r = await call('settings', { method: 'GET', cookie });
    check('the settings say what is connected, and no secret', r.body.google.connection.adsense === true && r.body.google.connection.search === true && ![google.SECRET, google.ID, row.refresh].some(x => r.text.includes(x)), r.body.google);
    check('it is in the activity log', (await call('audit', { method: 'GET', cookie })).body.entries.some(e => e.action === 'google-connect' && e.target === 'adsense, search'));

    const late = google.agree((await post('google-start')).body.url);
    clock.advance(16 * MINUTE);
    check('it has to be done in 15 minutes', (await post('google-finish', late)).body.error.code === 'bad_state');
    r = await post('google-start');
    check('connecting asks for the password again', r.status === 403 && r.body.error.code === 'password_needed', r.body);

    /* ---- AdSense ---------------------------------------------------------------- */
    await ready();
    await connect();
    google.alerts = [{ name: 'x', severity: 'SEVERE', type: 'payment-hold', message: 'Os pagamentos est&atilde;o <b>retidos</b>. <a href="javascript:alert(1)">Ver &amp; resolver</a>' }];
    google.quiet = new Set([dateIn('Europe/Lisbon', 3)]);
    r = await get(7);
    const a = r.body.adsense;
    check('seven whole days, up to yesterday', a.dates.length === 7 && a.dates[6] === dateIn('Europe/Lisbon', 1) && a.dates[0] === dateIn('Europe/Lisbon', 7), a.dates);
    check('a day with nothing is a zero in its place', a.earnings.join() === '0.05,0.05,0.05,0.05,0,0.05,0.05' && a.views[4] === 0, a.earnings);
    check('the sum is of those days and no others', near(a.now.earnings, 0.3) && a.now.views === 1200 && a.now.clicks === 12 && near(a.before.earnings, 0.35), [a.now, a.before]);
    check('today and yesterday apart', a.today === 0.05 && a.yesterday === 0.05 && a.currency === 'EUR');
    const today = dateIn('Europe/Lisbon'), quietIn = (prefix) => [...google.quiet].filter(d => d.startsWith(prefix)).length;
    const monthBefore = new Date(Date.parse(`${today.slice(0, 7)}-01`) - 86400000).toISOString().slice(0, 10);
    check('this month and the one before, whole', near(a.month, 0.05 * (Number(today.slice(8)) - quietIn(today.slice(0, 7)))) && near(a.monthBefore, 0.05 * (Number(monthBefore.slice(8)) - quietIn(monthBefore.slice(0, 7)))), [today, a.month, a.monthBefore]);
    check('what is to be paid, and the last that was', a.unpaid === '€12.34' && a.paid.amount === '€80.00' && a.paid.date === '2026-11-21', [a.unpaid, a.paid]);
    check('the site is in there, with how it stands', a.sites[0].domain === 'thecubinghq.com' && a.sites[0].state === 'READY');
    check('an alert is its words', a.alerts[0].severity === 'SEVERE' && !/[<>]/.test(a.alerts[0].text) && a.alerts[0].text.endsWith('Ver & resolver'), a.alerts);
    check('pages, countries and devices', a.pages.length === 3 && a.pages[0].name === 'https://www.thecubinghq.com/' && a.pages[0].views === 600 && a.countries[0].name === 'Portugal' && a.devices.length === 2, a.pages);

    /* ---- Search Console ------------------------------------------------------------ */
    const s = r.body.search, last = dateIn('America/Los_Angeles', 3);
    check('it ends at the last day that is settled', s.dates.length === 7 && s.dates[6] === last && s.property === google.PROPERTY, [s.dates, last]);
    const silent = s.dates.filter(d => google.quiet.has(d)).length;
    check('clicks and impressions add up', s.now.clicks === 5 * (7 - silent) && s.now.impressions === 100 * (7 - silent) && near(s.now.ctr, 0.05) && near(s.now.position, 8) && s.before.clicks === 35, [s.now, s.before]);
    check('what was searched for', s.queries[0].name === 'speedcubing timer' && s.queries[0].clicks === s.now.clicks, s.queries);
    check('countries and devices have names', s.countries.map(c => c.name).join() === 'Estados Unidos,Portugal,Desconhecido' && s.devices.map(d => d.name).join() === 'Telemóvel,Computador', [s.countries, s.devices]);
    check('and the sitemap', s.sitemaps[0].warnings === 1 && s.sitemaps[0].errors === 0 && s.sitemaps[0].read === Date.parse('2026-12-30T08:00:00Z'), s.sitemaps);

    const before = google.asked.length;
    await get(7);
    check('asked again right away, Google is left alone', google.asked.length === before);
    check('one access for all the questions', google.asked.filter(x => x.endsWith('/token')).length === 2, google.asked);
    clock.advance(11 * MINUTE);
    await get(7);
    check('and later it is not', google.asked.length > before);
    for (const days of [28, 90]) { r = await get(days); check(`${days} days`, r.body.adsense.dates.length === days && r.body.search.dates.length === days && r.body.days === days); }
    check('28 when it does not say', (await get()).body.days === 28);
    for (const days of ['0', '8', 'x', '1e9']) check(`${days} days is refused`, (await get(days)).status === 400);

    /* ---- nothing to count yet -------------------------------------------------------- */
    await ready();
    await connect();
    for (let i = 0; i < 400; i++) google.quiet.add(dateIn('UTC', i - 1));
    Object.assign(google, { sites: [], payments: [] });
    r = await get(7);
    check('a site with nothing yet is all zeros', r.body.adsense.now.earnings === 0 && r.body.adsense.earnings.every(v => v === 0) && r.body.adsense.unpaid === null && r.body.adsense.paid === null && !r.body.adsense.pages.length, r.body.adsense);
    check('with no position to speak of', r.body.search.now.clicks === 0 && r.body.search.now.ctr === null && r.body.search.now.position === null && r.body.search.dates.length === 7, r.body.search);

    /* ---- when one of them does not answer ----------------------------------------------- */
    await ready();
    await connect([google.SCOPES.search]);
    r = await get(7);
    check('a permission that was not given is said, and the other is shown', r.body.adsense.problem.code === 'google_scope' && /AdSense/.test(r.body.adsense.problem.message) && r.body.search.now.clicks > 0, r.body.adsense);
    check('without asking for what it cannot have', !google.asked.some(x => x.includes('adsense')));
    r = await connect([]);
    check('with neither nothing is kept', r.status === 409 && (await rtdb.get('coach/_admin/google')).search === true, r.body);

    for (const [what, set, name, code, words] of [
        ['an account without AdSense', () => { google.accounts = []; }, 'adsense', 'google_other', /pub-1447384831345579/],
        ['the AdSense of something else', () => { google.accounts = [{ name: 'accounts/pub-1', state: 'READY' }]; }, 'adsense', 'google_other', /não tem acesso/],
        ['a Search Console without the site', () => { google.properties = [{ siteUrl: 'https://old.example/', permissionLevel: 'siteOwner' }]; }, 'search', 'google_other', /thecubinghq\.com/],
        ['a property that was never confirmed', () => { google.properties = [{ siteUrl: google.PROPERTY, permissionLevel: 'siteUnverifiedUser' }]; }, 'search', 'google_other', /não tem acesso/],
        ['an API that is off', () => { google.next = (url) => url.hostname.startsWith('adsense') && google.problem(403, 'AdSense Management API has not been used in project 1 before or it is disabled.', 'SERVICE_DISABLED'); }, 'adsense', 'api_off', /ativar a AdSense Management API/],
        ['too many questions', () => { google.next = (url) => url.hostname.startsWith('search') && google.problem(429, 'Quota exceeded', 'RATE_LIMIT_EXCEEDED'); }, 'search', 'google', /abrandar/],
        ['a Google that is down', () => { google.next = (url) => url.hostname.startsWith('search') && google.problem(503, 'Backend error'); }, 'search', 'google', /problemas/],
        ['a Google that does not answer', () => { google.next = (url) => { if (url.hostname.startsWith('adsense')) throw new Error('reset'); }; }, 'adsense', 'google', /não respondeu/],
        ['an answer that makes no sense', () => { google.next = (url) => url.pathname.endsWith('reports:generate') && Response.json({ rows: [{}] }); }, 'adsense', 'internal', /Não percebi/],
    ]) {
        await ready();
        await connect();
        set();
        r = await get(7);
        const other = name === 'adsense' ? 'search' : 'adsense', { problem } = r.body[name];
        check(`${what} is said in words`, r.status === 200 && problem && problem.code === code && words.test(problem.message), r.body[name]);
        check(`${what} does not take the other down`, !r.body[other].problem && r.body[other].dates.length === 7, r.body[other].problem);
        Object.assign(google, { next: null, accounts: [{ name: google.PUBLISHER }], properties: [{ siteUrl: google.PROPERTY, permissionLevel: 'siteOwner' }] });
        check(`${what} is not remembered`, !(await get(7)).body[name].problem);
    }

    await ready();
    await connect();
    let times = 0;
    google.next = (url) => (url.pathname === '/webmasters/v3/sites' && ++times === 1 ? google.problem(502, 'Try again') : null);
    check('once is not enough to give up', !(await get(7)).body.search.problem && times === 2, times);

    await ready();
    await connect();
    await get(7);
    google.access.clear();
    check('an access that ended early is asked for again', !(await get(28)).body.adsense.problem);
    google.revokeAll();
    r = await get(90);
    check('a connection that Google ended is said, and how to make another', r.status === 200 && ['adsense', 'search'].every(name => r.body[name].problem.code === 'google_ended' && /Ligar outra vez/.test(r.body[name].problem.message)), r.body);
    check('no secret in what is logged or shown', ![google.SECRET, '1//refresh', 'ya29.', '4/code'].some(x => logged.join('\n').includes(x) || r.text.includes(x)));

    /* ---- not configured, or taken away ------------------------------------------------------- */
    await ready();
    process.env.GOOGLE_ADMIN_CLIENT_SECRET = '';
    process.env.GOOGLE_ADMIN_CLIENT_ID = 'not one';
    r = await call('settings', { method: 'GET', cookie });
    check('the settings say what is missing and what is wrong', r.body.google.variables.GOOGLE_ADMIN_CLIENT_SECRET === 'missing' && r.body.google.variables.GOOGLE_ADMIN_CLIENT_ID === 'invalid', r.body.google);
    r = await post('google-start');
    check('and there is no going to Google like that', r.status === 409 && r.body.error.code === 'no_google' && /Definições/.test(r.body.error.message), r.body);

    await ready();
    process.env.GOOGLE_ADMIN_CLIENT_SECRET = 'GOCSPX-another-secret-000000';
    r = await connect();
    check('a secret Google does not know is said by its name', r.status === 502 && /GOOGLE_ADMIN_CLIENT_SECRET/.test(r.body.error.message) && !(await rtdb.get('coach/_admin/google')), r.body);

    await ready();
    await connect();
    r = await post('google-disconnect');
    check('disconnecting tells Google and forgets', r.body.told === true && !google.refresh.size && !(await rtdb.get('coach/_admin/google')) && (await get(7)).body.connected === false, r.body);
    check('again does no harm', (await post('google-disconnect')).status === 200);
    await connect();
    google.revokeAll();
    check('one that had already ended counts as told', (await post('google-disconnect')).body.told === true);
    await connect();
    google.next = () => { throw new Error('reset'); };
    r = await post('google-disconnect');
    check('and if Google cannot be told, it says so', r.body.told === false && !(await rtdb.get('coach/_admin/google')), r.body);

    check('a proposal may not carry the secret', hasSecret(`const s = '${google.SECRET}';`));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
