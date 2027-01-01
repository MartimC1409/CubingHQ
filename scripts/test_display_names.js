/* Tests the name other people see (api/_lib/names.js).

   Signing up without a name used to publish the start of the email
   address. Two people here have an address with a mark in it. One signs
   up now, without a name; the other did it before, and everything of
   theirs is in the database as it used to be written: the account, a
   session token, and copies of the name in the rankings, in friends
   lists, requests, groups, clubs and a blocked list. Then everything
   that other people can read is read, and the mark must not be in it.

   Also: a name somebody typed stays, even when it is how their address
   starts; what is new costs no extra read; and when an account cannot
   be read its old copies show the neutral name.

   And changing the name (api/auth/_name.js): the account and every copy
   of it change together or not at all, for somebody from before too;
   what cannot be a name is refused, but not surnames; and a session
   from before a password reset cannot be traded for a new one.

   Run: node scripts/test_display_names.js */
'use strict';
const path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const from = p => require(path.join(ROOT, p));
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

/* ---- the database ------------------------------------------------------- */
const tree = {};
let pushes = 0, addressReads = 0, down = null, refuseWrites = false;
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
global.fetch = async (url, opts = {}) => {
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]), m = opts.method || 'GET';
    const say = v => ({ ok: true, status: 200, text: async () => JSON.stringify(v === undefined ? null : v) });
    if (m === 'GET') {
        if (/^accounts\/[^/]+\/email$/.test(p)) { addressReads++; if (down) return { ok: false, status: 500, text: async () => '' }; }
        return say(getAt(p));
    }
    if (refuseWrites) return { ok: false, status: 500, text: async () => '' };
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (m === 'PATCH') for (const [k, v] of Object.entries(body)) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, body);
    if (m === 'DELETE') setAt(p, null);
    if (m === 'POST') { const name = `push${++pushes}`; setAt(`${p}/${name}`, body); return say({ name }); }
    return say({});
};
for (const k of ['FIREBASE_SERVICE_ACCOUNT_JSON', 'RESEND_API_KEY', 'MAIL_FROM']) delete process.env[k];
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });

const names = from('api/_lib/names.js'), accounts = from('api/_lib/accounts.js'), session = from('api/_lib/session.js');
const rate = from('api/_lib/ratelimit.js'), L = from('league.js'), D = from('daily.js');
const api = { auth: from('api/auth/[action].js'), social: from('api/social/[action].js'), fight: from('api/fight/[action].js') };
// What a fight is opened with is all this is about.
api.fight._setService({ create: async who => ({ opened: who }) });
async function call(url, who, body, keepCount) {
    if (!keepCount) rate._reset();
    let status = 0, out = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { out = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await api[url.split('/')[2]]({ url, method: body ? 'POST' : 'GET', headers: who ? { authorization: `Bearer ${who.token}` } : {}, socket: {}, query: Object.fromEntries(new URL(url, 'http://x').searchParams), body, [Symbol.asyncIterator]: async function* () { } }, res);
    return { status, body: out };
}
const post = async (url, who, body) => { const r = await call(url, who, body); if (r.status !== 200) check(`${url} answers`, false, r); return r.body; };
const PASSWORD = 'a good password';
const join = async (email, name) => { const r = await post('/api/auth/signup', null, Object.assign({ email, password: PASSWORD }, name === undefined ? {} : { name })); return { uid: r.user.uid, token: r.token, user: r.user }; };
/** A token as they were signed before `nameOk`. */
function oldToken(user) {
    const payload = Buffer.from(JSON.stringify({ uid: user.uid, email: user.email, name: user.name, wcaId: null, pwv: 0, exp: Date.now() + 1e8 })).toString('base64url');
    const key = crypto.createHmac('sha256', 'sign').update('cubinghq:session:v1').digest();
    return `v1.${payload}.${crypto.createHmac('sha256', key).update(payload).digest('base64url')}`;
}
/** Everything under `node` as it used to be written: no nameOk, and the accounts in `was` ({ uid: name }) under that name. */
function asBefore(node, was) {
    for (const [k, v] of Object.entries(node)) {
        if (!v || typeof v !== 'object') continue;
        asBefore(v, was);
        if (!('nameOk' in v)) continue;
        delete v.nameOk;
        v.name = was[k] || was[v.uid] || v.name;
    }
}

(async () => {
    /* ---- the rule ------------------------------------------------------- */
    check('no name, or an address as the name: the neutral one', [undefined, null, '', '   ', 'me@example.com', 'me＠example.com', 'x'.repeat(50) + '@example.com'].every(n => names.cleanName(n) === 'Cuber'));
    check('a typed name is tidied and cut', names.cleanName('  Ana   Silva ') === 'Ana Silva' && names.cleanName('y'.repeat(60)).length === 40);
    const shown = (name, email, nameOk) => names.shownName({ name, email, nameOk });
    check('the start of the address is not shown, in any case', shown('ana.silva', 'ana.silva@example.com') === null && shown('Ana.Silva', 'ana.silva@example.com') === null);
    check('...nor cut to the longest a name can be', shown('z'.repeat(40), 'z'.repeat(55) + '@example.com') === null);
    check('...nor a whole address, whoever typed it', shown('a@b.co', 'x@y.co') === null && shown('a@b.co', 'x@y.co', true) === null);
    check('other names are', shown('Ana', 'ana.silva@example.com') === 'Ana' && shown('Zé', null) === 'Zé' && shown('ana', 'ana@example.com', true) === 'ana');
    check('nothing is nothing', names.shownName(null) === null && shown('', 'a@b.co') === null && shown(undefined, undefined) === null);

    /* ---- everybody comes in ----------------------------------------------- */
    const MARK = 'zqmark';
    const fresh = await join(`${MARK}.new+cubes@example.com`);
    const old = await join(`${MARK}old@example.com`, 'Whatever');
    const bob = await join('bob@example.com', 'Bob'), typed = await join('speedy@example.com', 'Someone');
    check('a sign-up without a name is called Cuber', fresh.user.name === 'Cuber' && getAt(`accounts/${fresh.uid}/name`) === 'Cuber' && session.verify(fresh.token).name === 'Cuber', fresh.user);
    check('a typed name stays, though it is how the address starts', bob.user.name === 'Bob' && session.verify(bob.token).name === 'Bob' && (await accounts.findByUid(bob.uid)).name === 'Bob');

    const week = L.weekOf(), today = D.today(), everyone = [fresh, old, bob, typed];
    for (const [i, who] of everyone.entries()) {
        await post('/api/auth/daily', who, { date: today, time: 10000 + i });
        await post('/api/auth/league', who, { week, solves: Array.from({ length: 5 }, () => ({ time: 12000 + i, penalty: '' })) });
        await post('/api/auth/profile', who, { enabled: true, handle: `cuber-${i}` });
    }
    const club = await post('/api/social/create-club', bob, { name: 'Lisbon cubers', type: 'city' });
    for (const who of [fresh, old, typed]) {
        await post('/api/social/join-club', who, { code: club.code });
        await post('/api/social/request', who, { identifier: 'bob@example.com' });
        await post('/api/social/accept', bob, { fromUid: who.uid });
    }
    const group = await post('/api/social/create-group', bob, { name: 'Sunday', memberUids: [fresh.uid, old.uid, typed.uid] });
    // Somebody with requests both ways, and somebody who blocked them.
    const cat = await join('cat@example.com', 'Cat'), dan = await join('dan@example.com', 'Dan');
    for (const who of [fresh, old]) {
        await post('/api/social/request', who, { identifier: 'cat@example.com' });
        await post('/api/social/request', dan, { identifier: getAt(`accounts/${who.uid}/email`) });
        await post('/api/social/block', bob, { uid: dan.uid });
    }
    const eve = await join('eve@example.com', 'Eve');
    for (const who of [fresh, old]) await post('/api/social/block', eve, { uid: who.uid });

    /** Everything other people read, and what the two of them open fights with. */
    async function readAll() {
        const out = {
            daily: await post(`/api/auth/daily?date=${today}`, null), dailySignedIn: await post(`/api/auth/daily?date=${today}`, old),
            league: await post(`/api/auth/league?week=${week}&tier=3`, null), leagueSignedIn: await post(`/api/auth/league?week=${week}&tier=3`, old),
            clubs: await post('/api/social/clubs', bob), friends: await post('/api/social/list', bob),
            groups: await post('/api/social/list-groups', bob), group: await post(`/api/social/group?id=${group.groupId}`, bob),
            requestsIn: await post('/api/social/list', cat), requestsOut: await post('/api/social/list', dan), blocked: await post('/api/social/blocked', eve),
            copies: await Promise.all([bob, cat, dan, eve].map(who => post('/api/auth/export', who))),
            meOld: (await post('/api/auth/me', old)).user.name, meFresh: (await post('/api/auth/me', fresh)).user.name,
        };
        for (const i of everyone.keys()) out[`profile${i}`] = (await post(`/api/auth/profile?u=cuber-${i}`, null)).profile;
        for (const who of [fresh, old]) out[`fight ${who.uid}`] = (await post('/api/fight/create', who, { settings: {} })).opened.name;
        return out;
    }
    const marked = all => Object.entries(all).filter(([, v]) => JSON.stringify(v).toLowerCase().includes(MARK)).map(([k]) => k);
    const ranked = all => all.daily.entries.map(e => e.name).join() + ' / ' + all.league.entries.map(e => e.name).join();

    addressReads = 0;
    let all = await readAll();
    check('new accounts: nothing of an address anywhere', marked(all).length === 0, marked(all));
    check('...and the names are right', ranked(all) === 'Cuber,Whatever,Bob,Someone / Cuber,Whatever,Bob,Someone', ranked(all));
    check('...without reading anybody\'s address', addressReads === 0, addressReads);
    const inStore = JSON.stringify(tree, (k, v) => (k === 'email' ? undefined : v));
    check('...nor is it stored outside the account\'s own address', !inStore.includes(MARK));

    /* ---- the same, as it was before ---------------------------------------- */
    asBefore(tree, { [old.uid]: `${MARK}old`, [typed.uid]: 'SpeedCuber', [bob.uid]: 'bob the cuber' });
    old.token = oldToken({ uid: old.uid, email: `${MARK}old@example.com`, name: `${MARK}old` });
    const places = JSON.stringify(tree).split(`"name":"${MARK}old"`).length - 1;
    check('the old name is all over the database, as it was', places === 9 && !JSON.stringify(tree).includes('nameOk'), places);

    all = await readAll();
    check('old accounts: nothing of an address anywhere', marked(all).length === 0, marked(all));
    check('...in the rankings, Cuber, and the others keep their names', ranked(all) === 'Cuber,Cuber,bob the cuber,SpeedCuber / Cuber,Cuber,bob the cuber,SpeedCuber', ranked(all));
    check('...in the public profile', all.profile1.name === 'Cuber' && all.profile3.name === 'SpeedCuber', all.profile1);
    check('...in the places of their own', all.dailySignedIn.mine.name === 'Cuber' && all.leagueSignedIn.mine.name === 'Cuber' && all.meOld === 'Cuber');
    check('...in friends, requests, groups and clubs', all.friends.friends.length === 3 && all.requestsIn.incoming.length === 2 && all.requestsOut.outgoing.length === 2
        && all.group.members[old.uid].name === 'Cuber' && all.group.members[typed.uid].name === 'SpeedCuber' && all.groups.groups[0].members[old.uid].name === 'Cuber'
        && all.clubs.clubs[0].members.map(m => m.name).sort().join() === 'Cuber,Cuber,SpeedCuber,bob the cuber' && all.blocked.blocked.length === 2, all.clubs);
    check('...in a fight opened with an old token', all[`fight ${old.uid}`] === 'Cuber');

    const again = await post('/api/auth/login', null, { email: `${MARK}old@example.com`, password: PASSWORD });
    check('signing in again gives the neutral name, and a token with it', again.user.name === 'Cuber' && !Buffer.from(again.token.split('.')[1], 'base64url').toString().includes(`"name":"${MARK}`));
    const second = await post('/api/social/create-group', bob, { name: 'Monday', memberUids: [old.uid] });
    check('an old friend goes into a new group with the neutral name', second.members[old.uid].name === 'Cuber' && getAt(`groups/${second.groupId}/members/${old.uid}/name`) === 'Cuber', second);

    /* ---- when the address cannot be read ------------------------------------- */
    down = true;
    all = await readAll();
    down = null;
    check('storage failing: not shown, and the ranking still comes', marked(all).length === 0 && ranked(all).startsWith('Cuber,Cuber,bob the cuber,Cuber'), ranked(all));
    setAt(`coach/_daily/${today}/acct_gone`, { name: `${MARK}gone`, time: 9000, penalty: '', at: 1 });
    setAt(`coach/_daily/${today}/wca_2015SILV01`, { name: 'Zé', time: 9001, penalty: '', at: 1 });
    all = await readAll();
    check('an account that is gone: not shown; a WCA name is', marked(all).length === 0 && ranked(all).startsWith('Cuber,Zé,'), ranked(all));

    /* ---- changing it --------------------------------------------------------- */
    const rename = (who, name, keepCount) => call('/api/auth/name', who, { name }, keepCount);
    const claimsOf = token => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    // `old` also asked somebody, was asked, and gets competition alerts.
    setAt(`coach/_alerts/${old.uid}`, { on: true, email: `${MARK}old@example.com`, name: `${MARK}old` });
    setAt(`friends/${old.uid}/acct_left`, { uid: 'acct_left', name: 'Left', nameOk: true });
    const phone = { uid: old.uid, token: old.token };
    const copiesOf = (node, uid, at = '') => Object.entries(node).flatMap(([k, v]) => (!v || typeof v !== 'object' ? [] : [
        ...((k === uid || v.uid === uid) && 'name' in v ? [[`${at}/${k}`, v.name]] : []), ...copiesOf(v, uid, `${at}/${k}`)]));
    const places1 = copiesOf(tree, old.uid).map(([at]) => at).sort();

    const log = console.error;
    refuseWrites = true; console.error = () => { };
    let r = await rename(old, 'Inês');
    refuseWrites = false; console.error = log;
    check('storage failing: said so, and nothing changed', r.status === 503 && r.body.error.code === 'storage' && !JSON.stringify(tree).includes('Inês'), r);

    r = await rename(old, '  Inês   Yamashita ');
    check('somebody from before can change it', r.status === 200 && r.body.name === 'Inês Yamashita', r);
    old.token = r.body.token;
    check('...with a session that says so', session.verify(old.token).name === 'Inês Yamashita' && claimsOf(old.token).email === `${MARK}old@example.com`);
    const places2 = copiesOf(tree, old.uid), left = places2.filter(([, name]) => name !== 'Inês Yamashita').map(([at]) => at);
    check('every copy changed, but for whoever blocked them', places2.length >= 10 && left.join() === `/accounts/${eve.uid}/blocked/${old.uid}`, places2);
    check('...and no copy was made where there was none', places2.map(([at]) => at).sort().join() === places1.join() && getAt(`friends/acct_left/${old.uid}`) === undefined);
    all = await readAll();
    const named = Object.entries(all).filter(([, v]) => JSON.stringify(v).includes('Inês Yamashita')).map(([k]) => k);
    check('others read it everywhere', ['daily', 'league', 'clubs', 'friends', 'groups', 'group', 'requestsIn', 'requestsOut', 'profile1', `fight ${old.uid}`].every(k => named.includes(k)), named);
    check('...and nobody else\'s name moved', ranked(all).includes('bob the cuber,') && all.profile3.name !== 'Inês Yamashita' && all.meFresh === 'Cuber');

    r = await call('/api/auth/me', phone);
    check('another device gets a session with the new name', r.body.user.name === 'Inês Yamashita' && session.verify(r.body.token).name === 'Inês Yamashita' && session.verify(phone.token).name === 'Cuber', r);
    const back = await post('/api/auth/login', null, { email: 'dan@example.com', password: PASSWORD });
    check('...only when it needs one', !('token' in (await call('/api/auth/me', old)).body) && !('token' in (await call('/api/auth/me', back)).body));
    r = await rename(fresh, `${MARK}.new+cubes`);
    check('the start of their address, when they ask for it, is theirs to use', r.status === 200 && session.verify(r.body.token).name === `${MARK}.new+cubes` && (await accounts.findByUid(fresh.uid)).name === `${MARK}.new+cubes`, r);

    const refused = async (names, code) => { const out = []; for (const n of names) { const x = await rename(bob, n); if (x.status !== 400 || x.body.error.code !== code) out.push([n, x]); } return out; };
    let wrong = await refused([undefined, null, '', '   ', '\u200b\u200b', { a: 1 }, 7], 'no_name');
    check('no name is not a name', wrong.length === 0, wrong);
    wrong = await refused(['a@b.co', 'me＠x', 'x'.repeat(41), 'call 912 345 678', 'www.example.com', 'https://x.co', 'f.u.c.k', 'f u c k', 'sh1t', 'FuckYou99', 'big dick', 'kys', 'f\u0430g'], 'bad_name');
    check('nor an address, a phone number, a link, an insult or something too long', wrong.length === 0, wrong);
    const filter = from('content-filter.js');
    wrong = ['Ana Fagundes', 'Dickson', 'Hancock', 'Yamashita', 'Draper', 'Marco Onofre', 'Spicy Cuber', 'Cooney', 'Atwater', 'Scunthorpe', 'Cube Therapist', 'Zé', '陈霖', '🧊', 'O\'Brien', 'Cuber 2010', '12.34'].filter(n => !filter.allowsName(n));
    check('surnames with a bad word inside are names', wrong.length === 0, wrong);

    check('only for who is signed in', (await rename(null, 'Ana')).status === 401 && (await rename({ token: `${bob.token}x` }, 'Ana')).status === 401 && (await call('/api/auth/name', bob)).status === 405);
    setAt(`accounts/${bob.uid}/passwordChangedAt`, Date.now());
    r = await rename(bob, 'Robert');
    check('a session from before a password reset gets nothing', r.status === 401 && !r.body.token && getAt(`accounts/${bob.uid}/name`) === 'bob the cuber', r);
    setAt(`accounts/${typed.uid}`, null);
    r = await rename(typed, 'Ghost');
    check('nor does a deleted account come back', r.status === 401 && getAt(`accounts/${typed.uid}`) === undefined, r);
    const statuses = [];
    rate._reset();
    for (let i = 0; i < 12; i++) statuses.push((await rename(cat, `Cat ${i}`, true)).status);
    check('ten an hour', statuses.join() === [...Array(10).fill(200), 429, 429].join(), statuses);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
