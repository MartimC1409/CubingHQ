/* Tests the two dynamic routes that keep this deployment under the
   platform's function limit.

   A Hobby deployment may contain 12 serverless functions. Adding the
   battle gateway and three auth endpoints took the count to 14, and
   the build failed outright — nothing shipped, including the parts
   that had nothing to do with the new code.

   Auth endpoints share one function, as do the social actions. The
   URLs did not change, which is the thing worth testing: the dispatcher is the
   only place that decides which handler a request reaches, and if it
   picks wrong, /api/auth/login quietly becomes /api/auth/me.

   Run: node scripts/test_api_routes.js */

'use strict';

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function eq(label, got, want) {
    check(label, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

// Accounts refuse to run at all unless they can sign a session and
// store a record, and that check comes before any validation — so
// without these, every auth assertion below would read 503 and prove
// nothing about routing.
process.env.AUTH_SIGNING_SECRET = 'test-signing-secret';
process.env.FIREBASE_DB_URL = 'https://db.example.com';
process.env.FIREBASE_DB_SECRET = 'legacy-secret';

const authRoute = require('../api/auth/[action].js');

/** Runs a dispatcher and reports the status it produced. */
async function call(route, req) {
    let status = 0, payload = null;
    const res = {
        statusCode: 0, setHeader() { },
        end(b) { payload = b ? JSON.parse(b) : null; status = this.statusCode; },
    };
    // A real request is always readable, even when it carries nothing.
    // Handlers that parse a body before checking anything else would
    // otherwise fail on the read rather than on the thing being tested.
    const empty = { [Symbol.asyncIterator]: async function* () { } };
    await route(Object.assign({ method: 'POST', headers: {}, socket: {} }, empty, req), res);
    return { status, body: payload };
}

(async () => {
    /* ---- the function budget -------------------------------------- */

    // The check that would have caught the failed build. Underscore-
    // prefixed files are not deployed as functions; everything else
    // under api/ is one.
    const { execSync } = require('child_process');
    const files = execSync('find api -name "*.js"', { cwd: __dirname + '/..' })
        .toString().trim().split('\n')
        .filter(f => !f.split('/').some(seg => seg.startsWith('_')));
    check(`api/ deploys ${files.length} functions, at most 12`,
        files.length <= 12, files.join(', '));
    // Headroom, so the next endpoint added does not fail a build again.
    check('with real room to spare', files.length <= 9, files.join(', '));

    /* ---- every URL still reaches its own handler ------------------ */

    const actionOf = authRoute._internal.paramOf;

    eq('a path picks the endpoint', actionOf({ url: '/api/auth/login' }), 'login');
    eq('a query string does not confuse it',
        actionOf({ url: '/api/auth/signup?next=%2Fbattle' }), 'signup');
    eq('a trailing slash does not either', actionOf({ url: '/api/auth/me/' }), 'me');
    eq("the platform's own parse wins when present",
        actionOf({ url: '/api/auth/anything', query: { action: 'login' } }), 'login');
    eq('an array parameter takes its first value',
        actionOf({ query: { action: ['me', 'login'] } }), 'me');

    // The dispatcher reads its OWN parameter name. Sharing one helper
    // makes it cheap to pass the wrong one, and the failure would be
    // invisible: every request would fall back to the URL and mostly
    // still work, until one did not.
    eq('the auth route reads `action`',
        actionOf({ url: '/api/auth/x', query: { endpoint: 'chat', action: 'me' } }), 'me');

    /* ---- and the right handler actually runs ---------------------- */

    // Each is identified by a response only it can produce, so a
    // dispatcher that returned a plausible-looking 404 for everything
    // could not pass this.

    let r = await call(authRoute, { url: '/api/auth/me', method: 'GET' });
    eq('/me without a token is its own 401', r.status, 401);
    eq('from the me handler', r.body.error.code, 'invalid_session');

    r = await call(authRoute, { url: '/api/auth/me', method: 'POST' });
    eq('/me refuses a POST — the handler, not the dispatcher, decides', r.status, 405);

    r = await call(authRoute, {
        url: '/api/auth/login',
        [Symbol.asyncIterator]: async function* () { yield Buffer.from('{"email":"not-an-address"}'); },
    });
    eq('/login validates its own body', r.status, 400);
    eq('as a bad address', r.body.error.code, 'bad_email');

    r = await call(authRoute, {
        url: '/api/auth/signup',
        [Symbol.asyncIterator]: async function* () { yield Buffer.from('{"email":"a@b.com","password":"x"}'); },
    });
    eq('/signup validates its own body', r.status, 400);
    eq('as a weak password', r.body.error.code, 'weak_password');

    /* ---- /api/social ------------------------------------------------ */

    const socialRoute = require('../api/social/[action].js');

    r = await call(socialRoute, { url: '/api/social/list', method: 'GET', headers: {} });
    eq('/social/list requires sign-in', r.status, 401);

    r = await call(socialRoute, { url: '/api/social/list', method: 'POST', headers: {}, body: {} });
    eq('/social/list refuses a POST', r.status, 405);

    r = await call(socialRoute, { url: '/api/social/request', method: 'GET', headers: {} });
    eq('/social/request refuses a GET', r.status, 405);

    r = await call(socialRoute, { url: '/api/social/calendar?comp=x&id=y', method: 'GET', headers: {} });
    eq('/social/calendar needs no sign-in, only a whole address', r.status, 400);

    r = await call(socialRoute, { url: '/api/social/not-a-real-action', headers: {}, body: {} });
    eq('an unknown social action still checks sign-in first',
        r.status, 401, 'a 404 before auth would leak which actions exist to a signed-out caller for free');

    eq('the social route lists exactly its own actions',
        socialRoute._internal.ROUTES.length, 22);

    check('the parameter is read the same way as the others',
        typeof socialRoute._internal.paramOf === 'function');
    eq('reading the action from a path',
        socialRoute._internal.paramOf({ url: '/api/social/remove-friend' }), 'remove-friend');
    eq('reading the group id from a query string',
        socialRoute._internal.groupIdOf({ url: '/api/social/group?id=-Nabc123' }), '-Nabc123');

    /* ---- and nothing else is reachable ---------------------------- */

    r = await call(authRoute, { url: '/api/auth/link-wca', headers: {} });
    eq('/link-wca requires a session', r.status, 401);
    eq('and says which', r.body.error.code, 'invalid_session');

    r = await call(authRoute, { url: '/api/auth/unlink-wca', headers: {} });
    eq('/unlink-wca requires one too', r.status, 401);

    r = await call(authRoute, { url: '/api/auth/link-wca', method: 'GET', headers: {} });
    eq('/link-wca refuses a GET', r.status, 405);

    r = await call(authRoute, { url: '/api/auth/avatar', headers: {} });
    eq('/avatar requires a session', r.status, 401);

    r = await call(authRoute, { url: '/api/auth/request-reset', method: 'GET', headers: {} });
    eq('/request-reset refuses a GET', r.status, 405);

    r = await call(authRoute, {
        url: '/api/auth/request-reset',
        [Symbol.asyncIterator]: async function* () { yield Buffer.from('{"email":"not an address"}'); },
    });
    // A malformed address fails validation before anything touches
    // storage or mail, so this proves the route reaches its own
    // handler without needing either stubbed. The anti-enumeration
    // promise itself — same response for a real account and a fake
    // one — is what test_password_reset.js exists to check, with a
    // real database behind it.
    eq('/request-reset reaches its own handler', r.status, 400);
    eq('validating its own body', r.body.error.code, 'bad_email');

    r = await call(authRoute, { url: '/api/auth/reset-password', method: 'GET', headers: {} });
    eq('/reset-password refuses a GET', r.status, 405);

    r = await call(authRoute, { url: '/api/auth/health', method: 'POST', headers: {}, body: {} });
    eq('/health refuses a POST', r.status, 405);

    r = await call(authRoute, { url: '/api/auth/health', method: 'GET', headers: {} });
    eq('/health needs no session at all', r.status, 200);
    check('and reports the shape health.js promises',
        typeof r.body.hasStorage === 'boolean' && typeof r.body.hasMailer === 'boolean');

    // A hyphenated segment is the case a naive `[a-z]+` route match
    // would drop on the floor.
    eq('a hyphenated endpoint is read whole',
        actionOf({ url: '/api/auth/unlink-wca' }), 'unlink-wca');

    for (const url of ['/api/auth/', '/api/auth/logout', '/api/auth/_signup',
        '/api/auth/link', '/api/auth/linkwca',
        '/api/auth/constructor', '/api/auth/__proto__', '/api/auth/toString']) {
        r = await call(authRoute, { url });
        eq(`${url} is 404`, r.status, 404);
    }

    // The AI Coach was retired with its endpoints: nothing under
    // /api/coach is deployed any more.
    check('no /api/coach function is deployed', !files.some(f => f.startsWith('api/coach/')),
        files.join(', '));

    /* ---- the client asks for exactly these ------------------------ */

    // Read from the shipped client rather than restated here, so a URL
    // that changes on one side fails instead of drifting.
    const fs = require('fs');
    const path = require('path');
    const client = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

    const wanted = new Set();
    for (const m of client.matchAll(/['"`]\/api\/auth\/([a-z-]+)['"`]/g)) wanted.add(m[1]);
    check('the client calls some of these at all', wanted.size >= 4, [...wanted].join(', '));
    for (const name of wanted) {
        const routes = authRoute._internal.ROUTES;
        check(`/api/auth/${name} is a route that exists`, routes.includes(name), routes.join(', '));
    }
    check('and nothing still calls the retired Coach API', !/\/api\/coach\//.test(client));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
