/* Tests public profiles (api/auth/_profile.js, profile.js).

   Off until switched on; a handle is unique, well-formed and not a
   reserved word; anyone can read a profile by its handle, and sees
   only what its owner chose to show, as numbers in known places;
   the records can be updated alone after a sync; switching it off, or
   changing the handle, frees the old one; every database path is the
   caller's own under /coach, or the handle map. Then the page: the
   route, the view, the settings, the scripts, the strings.

   Run: node scripts/test_profile.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const tree = {};
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
const paths = [];
global.fetch = async (url, opts = {}) => {
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
    paths.push(p);
    const m = opts.method || 'GET';
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'DELETE') setAt(p, null);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
const handler = require(path.join(ROOT, 'api/auth/[action].js'));
const session = require(path.join(ROOT, 'api/_lib/session.js'));
const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));

async function call(req) {
    let status = 0, body = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; status = this.statusCode; } };
    const u = new URL(req.url, 'http://x');
    await handler(Object.assign({ method: 'GET', headers: {}, socket: {}, query: Object.fromEntries(u.searchParams), [Symbol.asyncIterator]: async function* () { } }, req), res);
    return { status, body };
}

(async () => {
    const ana = await accounts.create({ email: 'ana@example.com', password: 'a good password', name: 'Ana Silva' });
    const bruno = await accounts.create({ email: 'bruno@example.com', password: 'a good password', name: 'Bruno' });
    const A = { authorization: `Bearer ${session.issue(ana)}` };
    const B = { authorization: `Bearer ${session.issue(bruno)}` };
    // An unconfirmed email cannot have a public page yet.
    let u = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { enabled: true, handle: 'ana_s' } });
    check('an unconfirmed email cannot switch a profile on', u.status === 403 && u.body.error.code === 'email_unverified');
    await accounts.verifyEmailWithoutMail(ana.uid);
    await accounts.verifyEmailWithoutMail(bruno.uid);
    const stats = {
        timer: { '333': { single: 8120, ao5: 9800, ao12: 10200, ao100: null, solves: 340, junk: 'x' }, 'fake': { single: 1 }, '222': { single: 2000, solves: 0 } },
        vcube: { best: 20000, ao5: 24000, ao12: null, solves: 12 },
        extra: '<script>',
    };

    let r = await call({ url: '/api/auth/profile?u=ana' });
    check('no profile until switched on', r.status === 404 && r.body.error.code === 'no_profile', r.status);
    r = await call({ url: '/api/auth/profile', method: 'POST', body: { enabled: true, handle: 'ana' } });
    check('switching on needs a sign-in', r.status === 401);
    r = await call({ url: '/api/auth/profile', headers: A });
    check('my settings: none yet', r.status === 200 && r.body.profile === null);

    for (const [h, code] of [['ab', 'bad_handle'], ['Ana Silva', 'bad_handle'], ['a'.repeat(21), 'bad_handle'], ['admin', 'handle_taken'], ['../x', 'bad_handle']]) {
        r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { enabled: true, handle: h } });
        check(`handle "${h.slice(0, 12)}" refused`, r.body && r.body.error && r.body.error.code === code, JSON.stringify(r.body));
    }
    r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { enabled: true, handle: 'Ana_S', bio: '  Sub-10\n with CFOP  ', show: { vcube: false }, stats } });
    check('switched on', r.status === 200 && r.body.profile.handle === 'ana_s' && r.body.profile.enabled === true, JSON.stringify(r.body));
    check('the bio cleaned', r.body.profile.bio === 'Sub-10 with CFOP');

    r = await call({ url: '/api/auth/profile?u=ANA_S' });
    check('anyone can read it, by its handle (any case)', r.status === 200 && r.body.profile.name === 'Ana Silva');
    const pub = r.body.profile;
    check('...its records as numbers in known places', JSON.stringify(pub.stats.timer['333']) === '{"single":8120,"ao5":9800,"ao12":10200,"ao100":null,"solves":340}', JSON.stringify(pub.stats.timer));
    check('...no unknown event, no event without solves', !pub.stats.timer.fake && !pub.stats.timer['222']);
    check('...nothing else from the stats', !JSON.stringify(pub).includes('script'));
    check('...not what she chose to hide', pub.stats.vcube === null);
    check('...and never her email', !JSON.stringify(pub).includes('ana@example.com'));

    r = await call({ url: '/api/auth/profile', method: 'POST', headers: B, body: { enabled: true, handle: 'ana_s' } });
    check('a handle is one person\'s', r.status === 409 && r.body.error.code === 'handle_taken');
    r = await call({ url: '/api/auth/profile', method: 'POST', headers: B, body: { enabled: true, handle: 'bruno' } });
    check('another handle is fine', r.status === 200);

    r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { statsOnly: true, stats: { timer: { '333': { single: 7990, solves: 341 } } } } });
    check('the records alone, after a sync', r.status === 200 && r.body.profile.stats.timer['333'].single === 7990 && r.body.profile.handle === 'ana_s' && r.body.profile.bio === 'Sub-10 with CFOP');

    r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { enabled: true, handle: 'anasilva', bio: 'x' } });
    check('a new handle', r.status === 200);
    r = await call({ url: '/api/auth/profile?u=ana_s' });
    check('...frees the old one', r.status === 404);
    r = await call({ url: '/api/auth/profile', method: 'POST', headers: B, body: { enabled: true, handle: 'ana_s' } });
    check('...for someone else', r.status === 200);
    r = await call({ url: '/api/auth/profile?u=anasilva' });
    check('...and keeps her records', r.body.profile.stats.timer['333'].single === 7990);

    r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { enabled: false } });
    check('switched off', r.status === 200 && r.body.profile === null);
    r = await call({ url: '/api/auth/profile?u=anasilva' });
    check('...the page is gone', r.status === 404);
    check('...and so is the handle', !getAt('coach/_handles/anasilva'));
    r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { statsOnly: true, stats } });
    check('records sent with no profile change nothing', r.status === 200 && r.body.profile === null && !getAt(`coach/${ana.uid}/profile`));

    const outside = paths.filter(p => !(p.startsWith(`coach/${ana.uid}/`) || p.startsWith(`coach/${bruno.uid}/`) || p.startsWith('coach/_handles/') || p.startsWith('accounts/')));
    check('every path the caller\'s own, the handle map, or the accounts', outside.length === 0, outside.join(' '));

    /* ---- the page --------------------------------------------------- */
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    check('the route #u/<handle>', /#u\\\/\(\[A-Za-z0-9_-\]\{3,20\}\)/.test(APP) && APP.includes("switchView('profile', false)"));
    check('the view', INDEX.includes('<section id="profile-view" class="view"'));
    check('the settings, from the account', INDEX.includes('id="account-profile"') && INDEX.includes('id="profile-modal"'));
    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const iS = html.indexOf('src="sync.js'), iP = html.indexOf('src="profile.js');
        check(`${page}: profile.js after sync.js`, iS > 0 && iP > iS);
    }
    const SRC = fs.readFileSync(path.join(ROOT, 'profile.js'), 'utf8');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set([...(SRC.match(/T\('pf\.[\w.]+'/g) || []).map(k => k.slice(3, -1)), ...(INDEX.match(/data-i18n(?:-placeholder)?="pf\.[\w.]+"/g) || []).map(k => k.split('"')[1])])];
    check('the profile has its strings', keys.length >= 30, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }

    const suggest = name => new Function('localStorage', `${SRC.match(/function suggestHandle\(\) \{[\s\S]*?\n    \}/)[0]} return suggestHandle();`)({ getItem: () => JSON.stringify({ name }) });
    check('an address is suggested from the name, and none for an account without one', suggest('Ana Silva') === 'anasilva' && suggest('Cuber') === '', suggest('Cuber'));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
