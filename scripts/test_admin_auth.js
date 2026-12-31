/* Tests who gets into the admin panel, and for how long: the phone codes,
   the lock after five wrong ones, the cookie, and what a deployment with
   a variable missing does.

   Run: node scripts/test_admin_auth.js */
'use strict';

const { HOST, OWNER, clock, db, fresh, tokenFor, codeNow, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const totp = require('../api/admin/_lib/totp.js');
const { requireAdmin } = require('../api/admin/_lib/guard.js');
const { make } = require('./admin_totp_setup.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}` : '')); }
}
const MIN = 60 * 1000;
// The handlers log what they refuse to explain to the caller.
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const login = (options = {}) => call('login', { token: tokenFor(OWNER), body: { code: codeNow() }, ...options });
const me = (cookie) => call('me', { method: 'GET', cookie });
const wrongCode = () => String((Number(codeNow()) + 1) % 1e6).padStart(6, '0');
const log = async () => Object.values(await rtdb.get('coach/_admin/audit') || {}).sort((a, b) => a.at - b.at).map(e => `${e.uid} ${e.action} ${e.result}`);
const nextCode = () => clock.advance(totp.STEP_MS);

(async () => {
    /* ---- the codes ------------------------------------------------- */

    // RFC 6238 appendix B, SHA-1. It lists eight digits; six are the last six.
    const key = Buffer.from('12345678901234567890');
    for (const [seconds, eight] of [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
        [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']]) {
        const got = totp.codeAt(key, totp.stepAt(seconds * 1000));
        check(`the RFC's code at ${seconds} s`, got === eight.slice(2), got);
    }
    const T = 1111111109000, step = totp.stepAt(T);
    for (const [away, valid] of [[-2, false], [-1, true], [0, true], [1, true], [2, false]]) {
        check(`a code ${away} steps away is ${valid ? 'valid' : 'refused'}`, (totp.matchStep(key, totp.codeAt(key, step + away), T) === step + away) === valid);
    }
    check('base32 survives a round trip', totp.decodeBase32(totp.encodeBase32(key)).equals(key));
    check('as people type it: spaces, lower case, padding', totp.decodeBase32('gezd gnbv gy3t qojq gezd gnbv gy3t qojq ==').equals(key));
    check('and what is not base32 is refused', totp.decodeBase32('not-base32-0189') === null && totp.decodeBase32('') === null);
    const made = make();
    check('the setup script makes a 160-bit key and a 256-bit secret', totp.decodeBase32(made.totp).length === 20 && /^[0-9a-f]{64}$/.test(made.session) && made.link.includes(`secret=${made.totp}&`));

    /* ---- the way in -------------------------------------------------- */

    fresh();
    let r = await login();
    check('the right account with the right code gets in', r.status === 200 && r.body.uid === OWNER && r.body.name === 'Ana', r.body);
    check('with a cookie no script, other site or plain http can use',
        /^__Host-chq_admin=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800$/.test(r.setCookie), r.setCookie);
    check('and the session id is only in the cookie', !/sid/.test(r.text));
    check('the cookie works', (await me(r.cookie)).status === 200);
    check('the entry is in the log', (await log()).join() === `${OWNER} login ok`, await log());

    r = await login();
    check('the same code does not work twice', r.status === 400 && r.body.error.code === 'used_code' && !r.setCookie, r.body);
    r = await login({ body: { code: codeNow(-1) } });
    check('nor does an older one after it', r.status === 400 && r.body.error.code === 'used_code');
    nextCode();
    check('the next one does', (await login()).status === 200);

    fresh();
    r = await login({ token: 'wca-token' });
    check('a WCA sign-in on the list works too', r.status === 200 && r.body.uid === 'wca_2020TEST01', r.body);

    fresh();
    r = await login({ token: undefined });
    check('no site account, no entry', r.status === 401 && r.body.error.code === 'sign_in_required');
    r = await login({ token: tokenFor(OWNER).slice(0, -2) + 'xx' });
    check('nor with a token somebody edited', r.status === 401);
    r = await login({ token: tokenFor('acct_other') });
    check('an account that is not on the list is refused, and told its own uid', r.status === 403 && r.body.error.uid === 'acct_other', r.body);
    check('without leaving a mark an outsider could fill the log with', (await log()).length === 0);
    await rtdb.patch(`accounts/${OWNER}`, { passwordChangedAt: 1234 });
    check('a token from before a password change is refused', (await login()).status === 401);
    check('one from after it is not', (await login({ token: tokenFor(OWNER, { passwordChangedAt: 1234 }) })).status === 200);
    fresh();
    await rtdb.del(`accounts/${OWNER}`);
    check('a deleted account is refused', (await login()).status === 401);

    /* ---- wrong codes --------------------------------------------------- */

    fresh();
    for (const code of ['', '12345', '1234567', 'abcdef', null, { a: 1 }]) {
        r = await login({ body: { code } });
        check(`${JSON.stringify(code)} is not a code, and does not count as a guess`, r.status === 400 && r.body.error.code === 'bad_code');
    }
    for (let left = 4; left >= 1; left--) {
        r = await login({ body: { code: wrongCode() } });
        check(`a wrong code leaves ${left}`, r.status === 400 && r.body.error.code === 'wrong_code' && r.body.error.message.includes(String(left)), r.body);
    }
    r = await login({ body: { code: wrongCode() } });
    check('the fifth shuts the door', r.status === 429 && r.body.error.code === 'locked' && Number(r.headers['retry-after']) === 900, r.body);
    r = await login();
    check('even for the right code', r.status === 429 && !r.setCookie);
    clock.advance(14 * MIN);
    check('for all of the 15 minutes', (await login()).status === 429);
    check('the log says so once', (await log()).filter(x => /locked/.test(x)).length === 1, await log());
    clock.advance(MIN + 1000);
    check('and then it opens', (await login()).status === 200);

    fresh();
    for (let i = 0; i < 4; i++) await login({ body: { code: wrongCode() } });
    await login();
    nextCode();
    r = await login({ body: { code: wrongCode() } });
    check('getting in clears the count', r.status === 400 && r.body.error.message.includes('4'), r.body);

    fresh();
    const burst = await Promise.all(Array.from({ length: 12 }, () => login({ body: { code: wrongCode() } })));
    check('guesses sent all at once are counted one by one', burst.filter(x => x.status === 400).length <= 4, burst.map(x => x.status));
    check('and end in the lock', (await login()).status === 429);
    fresh();
    const twice = await Promise.all([login(), login(), login()]);
    check('one code sent three times at once opens one session', twice.filter(x => x.status === 200).length === 1, twice.map(x => x.status));

    /* ---- the cookie ------------------------------------------------------ */

    fresh();
    const cookie = await signIn();
    const [name, value] = cookie.split(/=(.*)/s);
    const [payload, signature] = value.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    const forged = Buffer.from(JSON.stringify({ ...claims, exp: claims.exp + 1e9 })).toString('base64url');
    for (const [what, bad] of [
        ['with another payload', `${name}=${forged}.${signature}`],
        ['with another signature', `${name}=${payload}.${signature.replace(/^./, c => (c === 'A' ? 'B' : 'A'))}`],
        ['without a signature', `${name}=${payload}`],
        ['with something added', `${cookie}.x`],
        ['that is empty', `${name}=`],
        ['under another name', cookie.replace('__Host-', '')],
    ]) check(`a cookie ${what} is refused`, (await me(bad)).status === 401);
    check('it is found among others', (await me(`a=1; ${cookie}; b=2`)).status === 200);
    process.env.ADMIN_SESSION_SECRET += '-changed';
    check('changing the secret ends every session', (await me(cookie)).status === 401);

    fresh();
    let c = await signIn();
    clock.advance(59 * MIN);
    check('59 idle minutes are fine', (await me(c)).status === 200);
    clock.advance(59 * MIN);
    check('and using it starts them again', (await me(c)).status === 200);
    clock.advance(60 * MIN);
    check('60 are not', (await me(c)).status === 401);
    c = await signIn();
    const left = await rtdb.get('coach/_admin/sessions');
    check('signing in sweeps the sessions that ran out', Object.keys(left).length === 1, Object.keys(left).length);
    for (let i = 0; i < 15; i++) { clock.advance(30 * MIN); await me(c); }
    check('used all along, it still works after seven and a half hours', (await me(c)).status === 200);
    clock.advance(30 * MIN);
    check('and stops at eight', (await me(c)).status === 401);

    fresh();
    c = await signIn();
    const sid = Object.keys(await rtdb.get('coach/_admin/sessions'))[0];
    await rtdb.patch(`coach/_admin/sessions/${sid}`, { createdAt: Date.now() - 9 * 60 * MIN });
    check('the database has the last word on its age, not the cookie', (await me(c)).status === 401);
    await rtdb.patch(`coach/_admin/sessions/${sid}`, { createdAt: Date.now(), uid: 'wca_2020TEST01' });
    check('and on whose it is', (await me(c)).status === 401);

    fresh();
    c = await signIn();
    process.env.ADMIN_UIDS = 'acct_somebody_else';
    check('taking a uid off the list ends its session at the next request', (await me(c)).status === 401);

    /* ---- leaving ----------------------------------------------------------- */

    fresh();
    c = await signIn();
    r = await call('logout', { cookie: c });
    check('leaving clears the cookie', r.status === 200 && /^__Host-chq_admin=; .*Max-Age=0$/.test(r.setCookie), r.setCookie);
    check('and a copy of it no longer works', (await me(c)).status === 401);

    fresh();
    const one = await signIn();
    const two = await signIn(1);
    check('two sessions can be open', (await me(one)).status === 200 && (await me(two)).status === 200);
    r = await call('sessions-revoke', { cookie: two });
    check('ending all of them ends both', r.status === 200 && (await me(one)).status === 401 && (await me(two)).status === 401);
    // A request already under way when its session was ended.
    await rtdb.patch(`coach/_admin/sessions/${JSON.parse(Buffer.from(one.split(/[=.]/)[1], 'base64url')).sid}`, { lastSeenAt: Date.now() });
    check('a late touch does not bring one back', (await me(one)).status === 401);
    check('all of it is in the log', (await log()).join() === [`${OWNER} login ok`, `${OWNER} login ok`, `${OWNER} sessions-revoke ok`].join(), await log());

    fresh();
    const old = await signIn();
    r = await login({ cookie: old, body: { code: codeNow(1) } });
    check('signing in again replaces the session', r.status === 200 && (await me(old)).status === 401 && (await me(r.cookie)).status === 200);

    /* ---- a fresh code, for what cannot be undone ------------------------------ */

    fresh();
    c = await signIn();
    const ask = (options) => requireAdmin({ method: 'GET', headers: { host: HOST, cookie: c } }, options).then(() => 'ok', e => e.code);
    check('a code typed just now is fresh', await ask({ fresh: true }) === 'ok');
    clock.advance(11 * MIN);
    check('one from 11 minutes ago is not', await ask({ fresh: true }) === 'code_needed');
    check('though the session itself goes on', await ask() === 'ok');

    /* ---- not configured --------------------------------------------------------- */

    for (const name of ['ADMIN_UIDS', 'ADMIN_TOTP_SECRET', 'ADMIN_SESSION_SECRET']) {
        for (const [problem, value] of [['missing', ''], ['invalid', '!!']]) {
            fresh();
            const cookieBefore = await signIn();
            process.env[name] = value;
            nextCode();
            const answers = [await login(), await me(cookieBefore), await call('sessions-revoke', { cookie: cookieBefore })];
            check(`${name} ${problem}: nobody gets in and it is named`, answers.every(x => x.status === 503 && !x.setCookie
                && x.body.error.problems.length === 1 && x.body.error.problems[0].name === name && x.body.error.problems[0].problem === problem), answers.map(x => x.body));
        }
    }
    fresh();
    process.env.ADMIN_UIDS = '';
    check('whoever is signed in is told their uid', (await login()).body.error.uid === OWNER);
    check('and nobody else is told anything', (await login({ token: undefined })).body.error.uid === null);
    fresh();
    delete process.env.FIREBASE_DB_URL;
    check('no database is a 503 too', (await login()).body.error.problems.some(p => p.name === 'FIREBASE_DB_URL'));
    process.env.FIREBASE_DB_URL = 'https://db.example.com';

    /* ---- when things go wrong ------------------------------------------------------ */

    fresh();
    c = await signIn();
    db.down = true;
    nextCode();
    for (const x of [await login(), await me(c)]) check('a database that does not answer lets nobody in', x.status === 503 && x.body.error.code === 'storage' && !x.setCookie, x.body);
    db.down = false;

    /* ---- the log ----------------------------------------------------------------------- */

    fresh();
    c = await signIn();
    const day = 24 * 60 * MIN, now = Date.now();
    const lines = {};
    for (let i = 0; i < 70; i++) lines[`${now - 1000 - i}-0000000a`] = { at: now - 1000 - i, uid: OWNER, action: 'login', result: 'ok' };
    lines[`${now - 179 * day}-0000000b`] = { at: now - 179 * day, uid: OWNER, action: 'login', result: 'ok' };
    lines[`${now - 181 * day}-0000000c`] = { at: now - 181 * day, uid: OWNER, action: 'login', result: 'ok' };
    await rtdb.patch('coach/_admin/audit', lines);
    const seen = [];
    let before = '';
    for (let pages = 0; before !== null && pages < 9; pages++) {
        const x = await call('audit', { method: 'GET', cookie: c, query: before && `?before=${before}` });
        check('a page of the log has at most 30 lines', x.status === 200 && x.body.entries.length <= 30, x.body);
        seen.push(...x.body.entries);
        before = x.body.next;
    }
    check('every line is there once, newest first', seen.length === 73 && new Set(seen.map(e => e.id)).size === 73
        && seen.every((e, i) => !i || e.at <= seen[i - 1].at), seen.length);
    check('a page that is not an id is refused', (await call('audit', { method: 'GET', cookie: c, query: '?before=%22%7D' })).status === 400);
    nextCode();
    await login();
    const kept = Object.keys(await rtdb.get('coach/_admin/audit'));
    check('lines go after 180 days, not before', !kept.some(k => k.endsWith('0c')) && kept.some(k => k.endsWith('0b')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
