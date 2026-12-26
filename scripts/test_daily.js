/* Tests the daily challenge (daily.js, /api/auth/daily).

   The day's scramble: the same for a given date, different the next
   day, twenty moves that never turn one face twice running nor one
   axis three times running, and it scrambles a cube. The ranking: one
   attempt a person a day (the first), only today's date (a day either
   way for time zones), believable times, a confirmed email for a name
   in public, best first with +2 counted and DNFs last, ties sharing a
   place; my own place; the entries go with the account. Then the
   page.

   Run: node scripts/test_daily.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'daily.js'));
const M = require(path.join(ROOT, 'vcube-model.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/* ---- the scramble -------------------------------------------------- */
{
    check('the same date, the same scramble', D.scrambleFor('2026-12-09') === D.scrambleFor('2026-12-09'));
    check('the next day, another', D.scrambleFor('2026-12-09') !== D.scrambleFor('2026-12-10'));
    const AX = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
    let ok = true, scrambles = 0, unsolved = 0;
    for (let d = 0; d < 400; d++) {
        const date = new Date(Date.UTC(2026, 0, 1) + d * 86400000).toISOString().slice(0, 10);
        const mv = D.scrambleFor(date).split(' ');
        scrambles++;
        if (mv.length !== 20 || mv.some(m => !/^[URFDLB]['2]?$/.test(m))) ok = false;
        for (let i = 1; i < mv.length; i++) if (mv[i][0] === mv[i - 1][0]) ok = false;
        for (let i = 2; i < mv.length; i++) if (AX[mv[i][0]] === AX[mv[i - 1][0]] && AX[mv[i][0]] === AX[mv[i - 2][0]]) ok = false;
        if (!M.isSolved(M.applyAlg(M.solved(), mv.join(' ')))) unsolved++;
    }
    check(`${scrambles} days: twenty legal moves, no face twice, no axis three times`, ok);
    check('...and every one scrambles the cube', unsolved === scrambles);
    check('effective time: +2 and DNF', D.effective(9000, '+2') === 11000 && D.effective(9000, 'DNF') === Infinity && D.effective(9000, '') === 9000);
}

/* ---- the ranking ------------------------------------------------------ */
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
const data = require(path.join(ROOT, 'api/_lib/account-data.js'));
async function call(req) {
    let status = 0, body = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; status = this.statusCode; } };
    const u = new URL(req.url, 'http://x');
    await handler(Object.assign({ method: 'POST', headers: {}, socket: {}, query: Object.fromEntries(u.searchParams), [Symbol.asyncIterator]: async function* () { } }, req), res);
    return { status, body };
}

(async () => {
    const today = D.today();
    const mk = async (email, name, verified = true) => { const u = await accounts.create({ email, password: 'a good password', name }); if (verified) await accounts.verifyEmailWithoutMail(u.uid); return { uid: u.uid, headers: { authorization: `Bearer ${session.issue(u)}` } }; };
    const ana = await mk('ana@example.com', 'Ana'), bruno = await mk('bruno@example.com', 'Bruno'), carla = await mk('carla@example.com', 'Carla'), dani = await mk('dani@example.com', 'Dani'), eve = await mk('eve@example.com', 'Eve', false);
    let r = await call({ url: `/api/auth/daily?date=${today}`, method: 'GET' });
    check('anyone reads the day, with its scramble', r.status === 200 && r.body.scramble === D.scrambleFor(today) && r.body.count === 0);
    r = await call({ url: '/api/auth/daily', body: { date: today, time: 9000 } });
    check('signed out: not ranked', r.status === 401);
    r = await call({ url: '/api/auth/daily', headers: eve.headers, body: { date: today, time: 9000 } });
    check('an unconfirmed email: not in public', r.status === 403);
    r = await call({ url: '/api/auth/daily', headers: ana.headers, body: { date: '2020-01-01', time: 9000 } });
    check('an old date is refused', r.status === 400 && r.body.error.code === 'bad_date');
    r = await call({ url: '/api/auth/daily', headers: ana.headers, body: { date: today, time: 400 } });
    check('an unbelievable time is refused', r.status === 400 && r.body.error.code === 'bad_time');
    r = await call({ url: '/api/auth/daily', headers: ana.headers, body: { date: today, time: 9000, penalty: '+2' } });
    check('Ana: 9.00+2', r.status === 200);
    r = await call({ url: '/api/auth/daily', headers: ana.headers, body: { date: today, time: 5000 } });
    check('a second attempt is refused; the first counts', r.status === 409 && getAt(`coach/_daily/${today}/${ana.uid}/time`) === 9000);
    await call({ url: '/api/auth/daily', headers: bruno.headers, body: { date: today, time: 10500 } });
    await call({ url: '/api/auth/daily', headers: carla.headers, body: { date: today, time: 8000, penalty: 'DNF' } });
    await call({ url: '/api/auth/daily', headers: dani.headers, body: { date: today, time: 11000 } });
    r = await call({ url: `/api/auth/daily?date=${today}`, method: 'GET', headers: bruno.headers });
    const order = r.body.entries.map(e => `${e.rank}:${e.name}`).join(' ');
    check('best first, +2 counted, ties share a place, DNF last', order === '1:Bruno 2:Ana 2:Dani null:Carla', order);
    check('my own place', r.body.mine && r.body.mine.rank === 1 && r.body.mine.name === 'Bruno' && r.body.entries[0].me === true);
    check('nobody\'s account id in public', !JSON.stringify(r.body).includes('acct_'));
    check('the count', r.body.count === 4);

    const copy = await data.collect(ana.uid);
    check('her daily results are in the copy of her data', copy.dailyChallenge && copy.dailyChallenge[today] && copy.dailyChallenge[today].time === 9000);
    await data.erase(ana.uid);
    check('...and go with the account', !getAt(`coach/_daily/${today}/${ana.uid}`) && !!getAt(`coach/_daily/${today}/${bruno.uid}`));

    /* ---- the page ----------------------------------------------------- */
    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        check(`${page}: the button and the panel`, html.includes('id="cs-btn-daily"') && html.includes('id="cs-daily"'));
        check(`${page}: daily.js after timer.js`, html.indexOf('src="daily.js') > html.indexOf('src="timer.js'));
    }
    check('the timer can start it', /startDaily,/.test(fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8')));
    check('the function carries daily.js', JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).functions['api/auth/**/*.js'].includeFiles .includes('daily.js'));
    check('the policy lists it', /The daily challenge, if you do it signed in/.test(fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8')));
    const SRC = fs.readFileSync(path.join(ROOT, 'daily.js'), 'utf8');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set((SRC.match(/T\('daily\.[\w.]+'/g) || []).map(k => k.slice(3, -1)).concat(['daily.btn', 'daily.tip']))];
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
