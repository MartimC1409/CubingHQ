/* Tests a person downloading and erasing their account
   (api/_lib/account-data.js, /api/auth/export, /api/auth/delete-account).

   An account with everything: times on the account, a public profile,
   a WCA link, a friend, a request sent and one received, a group it
   owns and one it is in, Cube Fights history. The copy has all of it
   and never the password hash or a reset token. Erasing asks an email
   account for its password; then nothing of it is left anywhere, the
   other people's data loses only what pointed at it, and its token,
   still signed, no longer signs in, syncs or keeps a profile.

   Run: node scripts/test_account_data.js */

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
global.fetch = async (url, opts = {}) => {
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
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
    let status = 0, body = null, raw = '';
    const headers = {};
    const res = { statusCode: 0, setHeader(k, v) { headers[k.toLowerCase()] = v; }, end(b) { raw = b || ''; try { body = raw ? JSON.parse(raw) : null; } catch (e) { body = null; } status = this.statusCode; } };
    const u = new URL(req.url, 'http://x');
    await handler(Object.assign({ method: 'GET', headers: {}, socket: {}, query: Object.fromEntries(u.searchParams), [Symbol.asyncIterator]: async function* () { } }, req), res);
    return { status, body, headers, raw };
}

(async () => {
    const ana = await accounts.create({ email: 'ana@example.com', password: 'a good password', name: 'Ana' });
    const bruno = await accounts.create({ email: 'bruno@example.com', password: 'a good password', name: 'Bruno' });
    const carla = await accounts.create({ email: 'carla@example.com', password: 'a good password', name: 'Carla' });
    const A = { authorization: `Bearer ${session.issue(ana)}` };
    const a = ana.uid, b = bruno.uid, c = carla.uid;

    // Everything an account can have.
    setAt(`accounts/${a}/wcaId`, '2015SILV01'); setAt('wca_links/2015SILV01', a);
    setAt(`accounts/${a}/resetToken`, { hash: 'secret-hash', expires: 9e12 });
    setAt(`friends/${a}/${b}`, { name: 'Bruno' }); setAt(`friends/${b}/${a}`, { name: 'Ana' });
    setAt(`friend_requests/${c}/${a}`, { from: { name: 'Ana' } }); setAt(`accounts/${a}/outgoing_requests/${c}`, { to: { name: 'Carla' } });
    setAt(`friend_requests/${a}/${c}`, { from: { name: 'Carla' } }); setAt(`accounts/${c}/outgoing_requests/${a}`, { to: { name: 'Ana' } });
    setAt('groups/gOwn', { name: 'Mine', ownerUid: a, members: { [a]: true, [b]: true } });
    setAt(`accounts/${a}/group_ids/gOwn`, true); setAt(`accounts/${b}/group_ids/gOwn`, true);
    setAt('groups/gIn', { name: 'Theirs', ownerUid: b, members: { [a]: true, [b]: true } });
    setAt(`accounts/${a}/group_ids/gIn`, true); setAt(`accounts/${b}/group_ids/gIn`, true);
    setAt(`coach/${a}/sync/index/timer/s1`, { v: 'x', name: 'Main', event: '333', chunks: 1, count: 2 });
    setAt(`coach/${a}/sync/parts/t_s1_0`, [{ id: 'q1', time: 9000 }, { id: 'q2', time: 9500 }]);
    setAt(`coach/${a}/profile`, { enabled: true, handle: 'ana', stats: {} }); setAt('coach/_handles/ana', { uid: a });
    setAt(`fight_history/${a}/k1`, { opponent: 'Bruno', score: '3-2' }); setAt(`fight_stats/${a}`, { played: 1, won: 1 });

    /* ---- the copy ------------------------------------------------------- */
    let r = await call({ url: '/api/auth/export' });
    check('signed out: no copy', r.status === 401);
    r = await call({ url: '/api/auth/export', headers: A });
    check('a copy, as a file', r.status === 200 && /attachment; filename="cubinghq-my-data-/.test(r.headers['content-disposition'] || ''), r.status);
    const copy = r.body;
    check('...with the account', copy.account.email === 'ana@example.com' && copy.account.wcaId === '2015SILV01');
    check('...never the password hash', !r.raw.includes('scrypt$') && !('password' in copy.account));
    check('...never a reset token', !r.raw.includes('secret-hash') && !('resetToken' in copy.account));
    check('...the times on the account, as sessions of solves', copy.times.timer[0].name === 'Main' && copy.times.timer[0].solves.length === 2);
    check('...the profile, friends, requests, groups, fights', copy.publicProfile.handle === 'ana' && copy.friends[b] && copy.friendRequestsReceived[c] && copy.groups.gOwn && copy.groups.gIn && copy.cubeFights.history.k1 && copy.cubeFights.record.won === 1);

    /* ---- erasing -------------------------------------------------------- */
    r = await call({ url: '/api/auth/delete-account', method: 'POST', headers: A, body: {} });
    check('an email account must give its password', r.status === 401 && r.body.error.code === 'bad_password');
    r = await call({ url: '/api/auth/delete-account', method: 'POST', headers: A, body: { password: 'wrong password' } });
    check('...the right one', r.status === 401);
    check('...and nothing went meanwhile', !!getAt(`accounts/${a}`) && !!getAt(`coach/${a}`));
    r = await call({ url: '/api/auth/delete-account', method: 'POST', headers: A, body: { password: 'a good password' } });
    check('deleted', r.status === 200 && r.body.deleted === true, JSON.stringify(r.body));

    check('the account record is gone', !getAt(`accounts/${a}`));
    check('the WCA link is gone', !getAt('wca_links/2015SILV01'));
    check('the times, profile and old coach data are gone', !getAt(`coach/${a}`));
    check('the profile address is free', !getAt('coach/_handles/ana'));
    check('Cube Fights history and record are gone', !getAt(`fight_history/${a}`) && !getAt(`fight_stats/${a}`));
    check('her friend list is gone', !getAt(`friends/${a}`));
    check('...and she is gone from her friend\'s', !getAt(`friends/${b}/${a}`));
    check('her request to Carla is gone from Carla\'s inbox', !getAt(`friend_requests/${c}/${a}`));
    check('Carla\'s request to her is gone from Carla\'s sent list', !getAt(`accounts/${c}/outgoing_requests/${a}`) && !getAt(`friend_requests/${a}`));
    check('the group she owned is deleted, also from its members\' lists', !getAt('groups/gOwn') && !getAt(`accounts/${b}/group_ids/gOwn`));
    check('the group she was in remains, without her', getAt('groups/gIn') && !getAt(`groups/gIn/members/${a}`) && getAt(`groups/gIn/members/${b}`));
    check('the others keep their own accounts', !!getAt(`accounts/${b}`) && !!getAt(`accounts/${c}`));
    const left = JSON.stringify(tree);
    check('nothing anywhere still names her', !left.includes(a), left.slice(0, 200));

    r = await call({ url: '/api/auth/me', headers: A });
    check('her token, still signed, no longer signs in', r.status === 401);
    r = await call({ url: '/api/auth/sync', method: 'POST', headers: A, body: { parts: { t_s1_0: [{ id: 'z', time: 1 }] } } });
    check('...nor syncs (nothing comes back)', r.status === 401 && !getAt(`coach/${a}`));
    r = await call({ url: '/api/auth/profile', method: 'POST', headers: A, body: { enabled: true, handle: 'ana' } });
    check('...nor makes a profile', r.status === 401 && !getAt('coach/_handles/ana'));

    /* ---- a WCA sign-in: no password, a confirmation ----------------------- */
    const wcaUid = 'wca_2016ABCD01';
    setAt(`accounts/${wcaUid}`, { name: 'Wca Person', wcaId: '2016ABCD01', createdAt: 1, provisional: true });
    const W = { authorization: `Bearer ${session.issue({ uid: wcaUid, name: 'Wca Person', wcaId: '2016ABCD01' })}` };
    r = await call({ url: '/api/auth/delete-account', method: 'POST', headers: W, body: {} });
    check('a WCA sign-in must confirm', r.status === 400 && r.body.error.code === 'confirm');
    r = await call({ url: '/api/auth/delete-account', method: 'POST', headers: W, body: { confirm: 'DELETE' } });
    check('...and is deleted', r.status === 200 && !getAt(`accounts/${wcaUid}`));

    /* ---- the page and the policy ------------------------------------------ */
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('the account has "download my data" and "delete my account"', INDEX.includes('id="account-export"') && INDEX.includes('id="account-delete"') && INDEX.includes('id="delete-modal"'));
    const POLICY = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
    check('the policy says how to download and delete, from the account', /Download my data/.test(POLICY) && /Delete my account/.test(POLICY));
    check('the policy tells the truth about times kept on the account', /kept on your account/i.test(POLICY));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
