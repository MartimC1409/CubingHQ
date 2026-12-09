/* Tests competition alerts (api/_lib/comp-alerts.js, /api/auth/alerts,
   /api/auth/alerts-cron, comp-alerts.js).

   Who hears about what: a competition new since the last run, in one
   of the person's countries; the day before its registration opens;
   never twice; never a cancelled one; nothing at all on the very
   first run but registrations opening (everything is "new" then).
   The settings: signed in, an email account, a confirmed address, at
   least one country. The daily run: only with CRON_SECRET, once a
   day, one digest email per person with a link that switches alerts
   off without signing in. The data is the person's: copied and
   erased with the account. Then the page.

   Run: node scripts/test_comp_alerts.js */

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
const mail = [];
let wcaComps = [];
global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith('https://api.resend.com')) { mail.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' }; }
    if (u.startsWith('https://www.worldcubeassociation.org/api/v0/competitions')) {
        const page = Number(new URL(u).searchParams.get('page'));
        return { ok: true, status: 200, json: async () => (page === 1 ? wcaComps : []) };
    }
    const p = decodeURIComponent(u.replace('https://db.example.com/', '').split('.json')[0]);
    const m = opts.method || 'GET';
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'DELETE') setAt(p, null);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign', RESEND_API_KEY: 'k', MAIL_FROM: 'CubingHQ <hello@example.com>', CRON_SECRET: 'cron-secret' });
const A = require(path.join(ROOT, 'api/_lib/comp-alerts.js'));
const handler = require(path.join(ROOT, 'api/auth/[action].js'));
const session = require(path.join(ROOT, 'api/_lib/session.js'));
const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));
const data = require(path.join(ROOT, 'api/_lib/account-data.js'));

async function call(req) {
    let status = 0, body = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await handler(Object.assign({ method: 'POST', headers: {}, socket: {}, query: {}, [Symbol.asyncIterator]: async function* () { } }, req), res);
    return { status, body };
}
const now = Date.parse('2026-12-09T07:23:00Z');
const comp = (id, country, extra) => Object.assign({ id, name: id, city: 'City', country_iso2: country, start_date: '2027-02-01', end_date: '2027-02-02', registration_open: null, url: `https://www.worldcubeassociation.org/competitions/${id}` }, extra || {});

(async () => {
    /* ---- who hears about what ------------------------------------------ */
    {
        const comps = [
            { id: 'A', country: 'PT', regOpen: now + 20 * 3600e3 },   // opens tomorrow
            { id: 'B', country: 'PT', regOpen: now + 10 * 86400e3 },  // opens in ten days
            { id: 'C', country: 'ES', regOpen: null },
            { id: 'D', country: 'PT', cancelled: true },
            { id: 'E', country: 'PT', regOpen: now - 3600e3 },        // already open
        ].map(c => Object.assign({ name: c.id, city: '', start: '2027-01-01', url: 'u' }, c));
        const subs = { u1: { on: true, email: 'a@x', countries: ['PT'] }, u2: { on: true, email: 'b@x', countries: ['es'], registration: false }, u3: { on: false, email: 'c@x', countries: ['PT'] }, u4: { on: true, email: 'd@x', countries: [] } };
        let p = A.plan({ comps, subs, seen: {}, now });
        check('the first run learns what exists, and tells nothing as new', p.bootstrap && p.emails.every(e => !e.fresh.length));
        check('...but registrations opening tomorrow are told', p.emails.length === 1 && p.emails[0].uid === 'u1' && p.emails[0].opening.map(c => c.id).join() === 'A');
        check('...and everything is now seen (but the cancelled one)', Object.keys(p.seenAdd).sort().join() === 'A,B,C,E');
        p = A.plan({ comps, subs, seen: { A: 'd', E: 'd' }, now });
        const u1 = p.emails.find(e => e.uid === 'u1'), u2 = p.emails.find(e => e.uid === 'u2');
        check('new in my country: told', u1 && u1.fresh.map(c => c.id).join() === 'B');
        check('not in my country: not told', !u1.fresh.some(c => c.id === 'C'));
        check('countries in any case', u2 && u2.fresh.map(c => c.id).join() === 'C');
        check('a cancelled competition is never told', !p.emails.some(e => e.fresh.some(c => c.id === 'D')));
        check('registration already open is not "opening"', !u1.opening.some(c => c.id === 'E'));
        check('one who switched them off hears nothing', !p.emails.some(e => e.uid === 'u3'));
        check('no country, nothing', !p.emails.some(e => e.uid === 'u4'));
        check('one who only wants new competitions is not told about registrations', !u2.opening.length);
        const subs2 = { u1: Object.assign({}, subs.u1, { sent: p.sent.u1 }) };
        const again = A.plan({ comps, subs: subs2, seen: { A: 'd', E: 'd' }, now });
        check('never the same alert twice', again.emails.length === 0, JSON.stringify(again.emails.map(e => [e.fresh.length, e.opening.length])));
        const mail1 = A.digest(Object.assign({}, u1, { lang: 'pt' }), 'https://x/#alerts_off=t');
        check('the email in the person\'s language, with the link to stop', /competição nova/.test(mail1.subject) && mail1.text.includes('https://x/#alerts_off=t') && /desligar os alertas/.test(mail1.html));
        const t = A.offToken('acct_1');
        check('the stop link is signed for one account', A.checkOffToken(t) === 'acct_1' && A.checkOffToken(t.replace('acct_1', 'acct_2')) === null && A.checkOffToken('junk') === null);
    }

    /* ---- the settings ------------------------------------------------------ */
    const ana = await accounts.create({ email: 'ana@example.com', password: 'a good password', name: 'Ana' });
    const A_ = { authorization: `Bearer ${session.issue(ana)}` };
    let r = await call({ url: '/api/auth/alerts', method: 'GET' });
    check('signed out: no settings', r.status === 401);
    r = await call({ url: '/api/auth/alerts', headers: A_, body: { on: true, countries: ['PT'] } });
    check('an unconfirmed email cannot switch them on', r.status === 403 && r.body.error.code === 'email_unverified');
    await accounts.verifyEmailWithoutMail(ana.uid);
    r = await call({ url: '/api/auth/alerts', headers: A_, body: { on: true, countries: [] } });
    check('at least one country', r.status === 400 && r.body.error.code === 'no_countries');
    r = await call({ url: '/api/auth/alerts', headers: A_, body: { on: true, countries: ['pt', 'ES', 'bogus', 'PT'], lang: 'pt' } });
    check('switched on', r.status === 200 && r.body.alerts.on === true && r.body.alerts.countries.join() === 'PT,ES', JSON.stringify(r.body));
    check('...with her email from the account, not from the request', getAt(`coach/_alerts/${ana.uid}/email`) === 'ana@example.com');
    r = await call({ url: '/api/auth/alerts', method: 'GET', headers: A_ });
    check('read back', r.body.alerts.on && r.body.verified === true && r.body.hasEmail === true);

    /* ---- the daily run ------------------------------------------------------- */
    wcaComps = [comp('PortoOpen2027', 'PT', { registration_open: new Date(Date.now() + 20 * 3600e3).toISOString() }), comp('MadridMore2027', 'ES')];
    r = await call({ url: '/api/auth/alerts-cron', method: 'GET' });
    check('the run needs the cron secret', r.status === 401);
    r = await call({ url: '/api/auth/alerts-cron', method: 'GET', headers: { authorization: 'Bearer wrong' } });
    check('...the right one', r.status === 401);
    r = await call({ url: '/api/auth/alerts-cron', method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    check('the first run', r.status === 200 && r.body.bootstrap === true && r.body.comps === 2, JSON.stringify(r.body));
    check('...emails registrations opening tomorrow', mail.length === 1 && mail[0].to[0] === 'ana@example.com' && /PortoOpen2027/.test(mail[0].text));
    check('...with a link that switches them off', /#alerts_off=acct_/.test(mail[0].text));
    r = await call({ url: '/api/auth/alerts-cron', method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    check('a second call the same day does nothing', r.status === 200 && r.body.skipped && mail.length === 1);
    // The next day: one new competition in Spain.
    setAt('coach/_alerts_meta/lastRun', Date.now() - 25 * 3600e3);
    wcaComps.push(comp('ValenciaCube2027', 'ES'));
    r = await call({ url: '/api/auth/alerts-cron', method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    check('the next day: the new one is told', r.status === 200 && mail.length === 2 && /ValenciaCube2027/.test(mail[1].text) && !/PortoOpen2027/.test(mail[1].text), mail.length);
    check('...in her language', /competição nova/.test(mail[1].subject));

    // The link in the email
    const off = /#alerts_off=([^\s"<]+)/.exec(mail[1].text)[1];
    r = await call({ url: '/api/auth/alerts', body: { off: 'acct_x.forged' } });
    check('a forged link does nothing', r.status === 400 && getAt(`coach/_alerts/${ana.uid}/on`) === true);
    r = await call({ url: '/api/auth/alerts', body: { off } });
    check('the link switches them off, no sign-in', r.status === 200 && getAt(`coach/_alerts/${ana.uid}/on`) === false);

    /* ---- the person's data ----------------------------------------------- */
    const copy = await data.collect(ana.uid);
    check('alerts are in the copy of her data', copy.competitionAlerts && copy.competitionAlerts.countries.join() === 'PT,ES');
    await data.erase(ana.uid);
    check('...and go with the account', !getAt(`coach/_alerts/${ana.uid}`));

    /* ---- the page ---------------------------------------------------- */
    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const VERCEL = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const POLICY = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
    check('the card on the competitions page', INDEX.includes('id="comp-alerts"') && INDEX.indexOf('src="comp-alerts.js') > INDEX.indexOf('src="wca-countries.js'));
    check('the daily cron calls an action of the existing function', (VERCEL.crons || []).some(c => c.path === '/api/auth/alerts-cron'));
    check('the policy lists them', /Competition alerts, if you switch them on/.test(POLICY));
    const SRC = fs.readFileSync(path.join(ROOT, 'comp-alerts.js'), 'utf8');
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set((SRC.match(/T\('ca\.[\w.]+'/g) || []).map(k => k.slice(3, -1)))];
    check('the card has its strings', keys.length >= 18, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
