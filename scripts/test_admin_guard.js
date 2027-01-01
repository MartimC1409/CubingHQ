/* Tests that the admin panel has one door. Every action the dispatcher
   knows is tried without a session, from another site, without our
   header and with the wrong method; a new action that forgets the guard
   fails here without anybody writing a test for it.

   Run: node scripts/test_admin_guard.js */
'use strict';

const { fresh, signIn, call, claude, github, google } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { route } = require('../api/admin/_lib/guard.js');
const { ROUTES } = require('../api/admin/[action].js')._internal;

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

// The only actions that may answer without a session, each with a check of
// its own: login asks for the account and the password, and agent for the
// code of a run (scripts/test_admin_runs.js).
const OPEN = ['login', 'agent'];

const everything = async () => JSON.stringify(await rtdb.get('coach'));

(async () => {
    check('the dispatcher has actions to test', ROUTES.length >= 5, ROUTES);
    check('and every exception is one of them', OPEN.every(name => ROUTES.includes(name)));

    for (const name of ROUTES) {
        fresh();
        const cookie = await signIn();
        const before = await everything();

        const bare = { GET: await call(name, { method: 'GET' }), POST: await call(name, { method: 'POST' }) };
        const method = bare.GET.status === 405 ? 'POST' : 'GET';
        const other = method === 'GET' ? 'POST' : 'GET';
        check(`${name} answers one method`, bare[other].status === 405 && bare[method].status !== 405, [bare.GET.status, bare.POST.status]);
        for (const verb of ['PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
            check(`${name} refuses ${verb}, session or not`, (await call(name, { method: verb, cookie })).status === 405);
        }

        if (!OPEN.includes(name)) {
            check(`${name} without a cookie is a 401`, bare[method].status === 401 && bare[method].body.error.code === 'admin_required', bare[method].body);
            const site = await call(name, { method, token: require('./admin_fakes.js').tokenFor('acct_owner') });
            check(`${name}: being signed in on the site is not enough`, site.status === 401);
            const naked = await call(name, { method, headers: { origin: null, 'x-chq-admin': null, 'content-type': null } });
            check(`${name} without anything is still a 401`, naked.status === 401);
        }
        if (name === 'agent') {
            check('the agent without a code is a 401', bare.POST.status === 401 && bare.POST.body.error.code === 'bad_code', bare.POST.body);
        } else if (method === 'POST') {
            for (const [what, headers] of [
                ['from another site', { origin: 'https://evil.example' }],
                ['from a lookalike', { origin: 'https://www.thecubinghq.com.evil.example' }],
                ['over plain http', { origin: 'http://www.thecubinghq.com' }],
                ['from a sandboxed page', { origin: 'null' }],
                ['without an Origin', { origin: null }],
                ['without our header', { 'x-chq-admin': null }],
            ]) {
                const r = await call(name, { cookie, headers });
                check(`${name} ${what} is a 403`, r.status === 403 && r.body.error.code === 'bad_origin' && !r.setCookie, r.body);
            }
            const form = await call(name, { cookie, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
            check(`${name} as a form is refused`, form.status === 415);
            check(`${name} with a body that is not an object is refused`, (await call(name, { cookie, body: [1] })).status === 400
                && (await call(name, { cookie, body: '{' })).status === 400);
        }
        check(`none of that changed anything through ${name}`, await everything() === before);
        check(`nor asked Claude, GitHub or Google for anything through ${name}`, claude.asked === 0 && (method === 'GET' || !github.asked.length) && !google.asked.length, [github.asked, google.asked]);
    }

    for (const name of ['', 'constructor', '__proto__', 'toString', '_login', '_lib', 'login.js']) {
        check(`/api/admin/${name} does not exist`, (await call(name)).status === 404);
    }

    // What an action did not mean to say stays on the server.
    fresh();
    const cookie = await signIn();
    let status, text;
    const res = { setHeader() { }, set statusCode(s) { status = s; }, end(t) { text = t; } };
    await route('GET', async () => { throw new Error('secret at /var/task/x.js'); })({ method: 'GET', headers: { cookie }, socket: {} }, res);
    check('an unexpected error is a 500 that explains nothing', status === 500 && !/secret|var\/task/.test(text), text);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
