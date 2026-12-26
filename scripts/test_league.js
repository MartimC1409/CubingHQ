/* Tests the weekly leagues (league.js, /api/auth/league) and the clubs
   (api/_lib/clubs.js, /api/social/*club*).

   The rules: ISO weeks across a year's end, the same five scrambles for
   everyone, the average of five, divisions, who goes up and down. The
   server: one go a week, its own arithmetic, only this week, a confirmed
   email; settling last week; a club's score, its code, its owner, duels;
   no account id in public; all of it in the copy of the data and gone
   with the account. Against an in-memory database.

   Run: node scripts/test_league.js */
'use strict';
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const L = require(path.join(ROOT, 'league.js'));
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

/* ---- the rules --------------------------------------------------------- */
check('ISO week at a year\'s end', L.weekOf(Date.UTC(2026, 11, 31)) === '2026-W53' && L.weekOf(Date.UTC(2027, 0, 3)) === '2026-W53' && L.weekOf(Date.UTC(2027, 0, 4)) === '2027-W01');
let okWeeks = true;
for (let d = 0; d < 1500; d++) { const now = Date.UTC(2025, 0, 1) + d * 86400000 + 5e6, w = L.weekOf(now); if (!L.isWeek(w) || L.startOf(w) > now || L.endOf(w) <= now || new Date(L.startOf(w)).getUTCDay() !== 1 || L.weekOf(L.startOf(w)) !== w) okWeeks = false; }
check('1500 days: each in its week, Monday to Sunday', okWeeks);
check('the week before', L.weekBefore('2027-W01') === '2026-W53');
const scr = L.scrambles('2026-W52');
check('five different scrambles, always the same', new Set(scr).size === 5 && scr.join() === L.scrambles('2026-W52').join() && scr[0] !== L.scrambles('2026-W51')[0]);
const mk = (...ts) => ts.map(x => ({ time: Math.abs(x), penalty: x < 0 ? 'DNF' : '' }));
check('average of five', L.ao5(mk(10000, 12000, 11000, 9000, 30000)) === 11000);
check('one DNF is the worst; two are a DNF average', L.ao5(mk(10000, 12000, 11000, 9000, -1)) === 11000 && L.ao5(mk(10000, 12000, 11000, -9000, -1)) === null);
check('+2 counts', L.ao5([{ time: 10000, penalty: '+2' }, ...mk(12000, 12000, 1000, 50000)]) === 12000);
check('first division by average', [[null, 0], [50000, 0], [39999, 1], [20000, 2], [12000, 3], [9000, 4]].every(([a, k]) => L.firstTier(a) === k));
{
    const e = {}; for (let i = 0; i < 10; i++) e['u' + i] = { avg: 10000 + i * 100, best: 9000, at: i }; e.u9 = { best: 9000, at: 9 };
    const l = L.ranked(e);
    check('ranking: best first, DNF last without a place', l[0].uid === 'u0' && l[9].uid === 'u9' && l[9].rank === null);
    check('ten in gold: two up, two down', L.move(l, 'u1', 2) === 1 && L.move(l, 'u2', 2) === 0 && L.move(l, 'u8', 2) === -1 && L.move(l, 'u9', 2) === -1 && L.move(l, 'nobody', 2) === 0);
    check('nobody up from diamond nor down from bronze', L.move(l, 'u0', 4) === 0 && L.move(l, 'u9', 0) === 0);
    check('two people: nobody moves', L.zones(2, 2).up === 0 && L.zones(4, 2).down === 0);
}
check('a club needs three, and counts its best three', L.clubScore({ a: 1, b: 2 }).avg === null && L.clubScore({ a: 10, b: 20, c: 30, d: 900 }).avg === 20);

/* ---- the server --------------------------------------------------------- */
const tree = {};
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
global.fetch = async (url, opts = {}) => {
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]), m = opts.method || 'GET';
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'DELETE') setAt(p, null);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    // Firebase keeps no empty nodes.
    const empty = out && typeof out === 'object' && !Object.keys(out).length;
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined || empty ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
const auth = require(path.join(ROOT, 'api/auth/[action].js')), social = require(path.join(ROOT, 'api/social/[action].js'));
const session = require(path.join(ROOT, 'api/_lib/session.js')), accounts = require(path.join(ROOT, 'api/_lib/accounts.js')), data = require(path.join(ROOT, 'api/_lib/account-data.js'));
async function call(url, who, body) {
    let status = 0, out = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { out = b ? JSON.parse(b) : null; status = this.statusCode; } };
    const u = new URL(url, 'http://x');
    await (url.startsWith('/api/social') ? social : auth)({ url, method: body ? 'POST' : 'GET', headers: who ? who.headers : {}, socket: {}, query: Object.fromEntries(u.searchParams), body, [Symbol.asyncIterator]: async function* () { } }, res);
    return { status, body: out };
}
(async () => {
    const week = L.weekOf(), before = L.weekBefore(week);
    const mkU = async (name, ok = true) => { const u = await accounts.create({ email: `${name.toLowerCase()}@example.com`, password: 'a good password', name }); if (ok) await accounts.verifyEmailWithoutMail(u.uid); return { uid: u.uid, headers: { authorization: `Bearer ${session.issue(u)}` } }; };
    const [ana, bia, caio, dina, eva] = [await mkU('Ana'), await mkU('Bia'), await mkU('Caio'), await mkU('Dina'), await mkU('Eva', false)];
    const five = x => ({ week, solves: mk(x, x, x, x, x) });
    check('signed out: no', (await call('/api/auth/league', null, five(12000))).status === 401);
    check('an unconfirmed email: no', (await call('/api/auth/league', eva, five(12000))).status === 403);
    check('four solves: no', (await call('/api/auth/league', ana, { week, solves: mk(1e4, 1e4, 1e4, 1e4) })).body.error.code === 'bad_time');
    check('an old week: no', (await call('/api/auth/league', ana, Object.assign(five(12000), { week: '2020-W01' }))).body.error.code === 'bad_week');
    let r = await call('/api/auth/league', ana, Object.assign(five(12000), { avg: 1 }));
    check('Ana averages 12: platinum, worked out here', r.status === 200 && r.body.tier === 3 && r.body.avg === 12000, r.body);
    check('once a week', (await call('/api/auth/league', ana, five(9000))).status === 409);
    // Bia was second-division leader last week: she starts this one a division up.
    for (let i = 0; i < 4; i++) setAt(`coach/_league/${before}/1/x${i}`, { name: 'X' + i, avg: 31000 + i, best: 30000, at: 1 });
    setAt(`coach/_league/${before}/1/${bia.uid}`, { name: 'Bia', avg: 26000, best: 25000, at: 1 });
    setAt(`coach/${bia.uid}/league`, { tier: 1, last: before, weeks: { [before]: 1 } });
    r = await call('/api/auth/league', bia);
    check('last week settled when she looks: up to gold', r.body.me.tier === 2 && r.body.me.move === 1 && r.body.tier === 2, r.body.me);
    r = await call('/api/auth/league', bia, five(15000));
    check('...and that is where she plays', r.body.tier === 2);
    r = await call('/api/auth/league?tier=3', null);
    check('anyone sees a table, with no account id', r.body.entries.length === 1 && r.body.entries[0].name === 'Ana' && !JSON.stringify(r.body).includes('acct_'));

    /* clubs */
    r = await call('/api/social/create-club', ana, { name: '  Escola   de Lisboa ', type: 'school' });
    const { id, code } = r.body;
    check('a club, with a code', r.status === 200 && /^[A-Z2-9]{6}$/.test(code) && getAt(`coach/_clubs/${id}/name`) === 'Escola de Lisboa', r.body);
    check('a rude name: no', (await call('/api/social/create-club', ana, { name: 'fuck you all', type: 'city' })).status === 400);
    check('a wrong code: no', (await call('/api/social/join-club', bia, { code: 'AAAAAA' })).status === 404);
    await call('/api/social/join-club', bia, { code: code.toLowerCase() });
    await call('/api/social/join-club', caio, { code });
    r = await call('/api/social/clubs', ana);
    check('who joins brings the week already played', r.body.clubs[0].n === 2 && r.body.clubs[0].avg === null, r.body.clubs[0]);
    await call('/api/auth/league', caio, five(18000));
    r = await call('/api/social/club-ranking', null);
    check('the third one gives the club a score: (12+15+18)/3', r.body.clubs[0].avg === 15000 && r.body.clubs[0].rank === 1, r.body);
    check('no code nor people in the ranking', !JSON.stringify(r.body).includes(code) && !JSON.stringify(r.body).includes('acct_'));
    check('a stranger cannot look inside nor remove', (await call('/api/social/remove-from-club', dina, { id, uid: caio.uid })).status === 403 && (await call('/api/social/clubs', dina)).body.clubs.length === 0);
    const other = (await call('/api/social/create-club', dina, { name: 'Amigos do Porto', type: 'friends' })).body;
    check('only the owner challenges', (await call('/api/social/challenge-club', bia, { id, opponent: other.id })).status === 403);
    r = await call('/api/social/challenge-club', ana, { id, opponent: other.id });
    check('a challenge waits', r.body.on === false && (await call('/api/social/clubs', dina)).body.clubs[0].duel.name === 'Escola de Lisboa');
    check('asking twice does not accept it', (await call('/api/social/challenge-club', ana, { id, opponent: other.id })).body.on === false);
    r = await call('/api/social/challenge-club', dina, { id: other.id, opponent: id });
    check('...until the other side says yes', r.body.on === true && (await call('/api/social/clubs', ana)).body.clubs[0].duel.on === true);
    await call('/api/social/remove-from-club', ana, { id, uid: caio.uid });
    check('removed: out of the score, and the old code is dead', getAt(`coach/_club_week/${week}/${id}`).avg === undefined && getAt(`coach/_club_codes/${code}`) === undefined && (await call('/api/social/join-club', caio, { code })).status === 404);

    const copy = await data.collect(ana.uid);
    check('in the copy of her data', copy.weeklyLeagues[week].avg === 12000 && copy.clubs[id].owner === true && copy.retiredAiCoach === null, copy.retiredAiCoach);
    const e = await data.erase(ana.uid);
    check('gone with the account; the club goes on with its next member', !e.failed.length && !getAt(`coach/_league/${week}/3/${ana.uid}`) && getAt(`coach/_clubs/${id}/ownerUid`) === bia.uid && !JSON.stringify(tree).includes(ana.uid), e);
    await call('/api/social/leave-club', bia, { id });
    check('the last one out closes it', !getAt(`coach/_clubs/${id}`) && !getAt(`coach/_club_week/${week}/${id}`));

    const V = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).functions;
    check('both functions carry league.js', ['api/auth/**/*.js', 'api/social/**/*.js'].every(k => V[k].includeFiles.includes('league.js')));
    const P = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
    check('the policy lists leagues and clubs', /weekly league/i.test(P) && /clubs?/i.test(P));
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
