/* ============================================================
   /api/auth/alerts        — my competition alerts
     GET   (signed in)     the settings
     POST  (signed in)     { on, countries: ["PT", ...], newComps, registration, lang }
     POST  { off: "<uid>.<sig>" }   the one-click link in every email
   /api/auth/alerts-cron   — the daily run (a Vercel cron; needs
                             CRON_SECRET, which Vercel sends itself);
                             it also sends the script-error summary
                             and resumes agents whose alarm failed

   See _lib/comp-alerts.js for what is sent and when. Alerts are by
   email, so they need an account with a confirmed email address.
   No function of its own: two more actions of /api/auth.
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const accounts = require('../_lib/accounts.js');
const rtdb = require('../_lib/rtdb.js');
const mailer = require('../_lib/mailer.js');
const rate = require('../_lib/ratelimit.js');
const alerts = require('../_lib/comp-alerts.js');
const errorLog = require('../_lib/error-log.js');

const SITE_URL = (process.env.COACH_SITE_URL || 'https://www.thecubinghq.com').replace(/\/$/, '');
const WRITE = { max: 30, windowMs: 60 * 60 * 1000 };
const MAX_COUNTRIES = 10;

function bad(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

async function settings(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Alerts are not set up on this deployment yet.');
        if (req.method === 'POST') {
            const body = (await readBody(req)) || {};
            // The link in an email: no sign-in, the signed token is the proof.
            if (body.off) {
                const uid = alerts.checkOffToken(body.off);
                if (!uid) throw bad(400, 'bad_link', 'That link is not valid.');
                await rtdb.patch(`coach/_alerts/${uid}`, { on: false });
                return sendJson(res, 200, { on: false });
            }
            const me = await resolveSignedInUser(req, { required: 'Sign in to get competition alerts.' });
            if (!rate.take(`alerts:${me.uid}`, WRITE)) throw bad(429, 'rate_limited', 'That is a lot of changes. Try again later.');
            const account = await accounts.findByUid(me.uid);
            if (!body.on) {
                await rtdb.patch(`coach/_alerts/${me.uid}`, { on: false });
                return sendJson(res, 200, { alerts: (await rtdb.get(`coach/_alerts/${me.uid}`)) || { on: false } });
            }
            if (!account || !account.email) throw bad(400, 'no_email', 'Alerts are sent by email: sign in with an email account to get them.');
            await accounts.requireVerifiedEmail(me.uid);
            const countries = (Array.isArray(body.countries) ? body.countries : [])
                .map(c => String(c).toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c));
            if (!countries.length) throw bad(400, 'no_countries', 'Choose at least one country.');
            if (countries.length > MAX_COUNTRIES) throw bad(400, 'too_many', `Up to ${MAX_COUNTRIES} countries.`);
            const prev = (await rtdb.get(`coach/_alerts/${me.uid}`)) || {};
            const next = {
                on: true, email: account.email, name: (account.name || '').slice(0, 40), lang: alerts.LANGS.includes(body.lang) ? body.lang : 'en',
                countries: [...new Set(countries)], newComps: body.newComps !== false, registration: body.registration !== false,
                since: prev.since || Date.now(), sent: prev.sent || {},
            };
            await rtdb.set(`coach/_alerts/${me.uid}`, next);
            const view = Object.assign({}, next); delete view.sent;
            return sendJson(res, 200, { alerts: view });
        }
        const me = await resolveSignedInUser(req, { required: 'Sign in to get competition alerts.' });
        const mine = (await rtdb.get(`coach/_alerts/${me.uid}`)) || { on: false };
        const view = Object.assign({}, mine); delete view.sent;
        const account = await accounts.findByUid(me.uid);
        sendJson(res, 200, { alerts: view, hasEmail: !!(account && account.email), verified: accounts.isEmailVerified(account) });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'Alerts cannot be reached just now. Try again shortly.'));
        sendError(res, err);
    }
}

/** The daily run. Only Vercel's cron (with CRON_SECRET) may start it. */
async function cron(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        const want = (process.env.CRON_SECRET || '').trim();
        const header = String(req.headers.authorization || req.headers.Authorization || '');
        if (!want) throw bad(503, 'not_configured', 'CRON_SECRET is not set.');
        if (header !== `Bearer ${want}`) throw bad(401, 'not_cron', 'Not the cron.');
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Storage is not set up.');
        // The admin panel's agents are woken at the right hour; this is for when that did not work.
        // Asked for only here, so that nothing wrong over there can keep anybody from signing in.
        try { if (!require('../admin/_lib/config.js').problems().length) await require('../admin/_lib/runs.js').wake(); } catch (e) { console.error('[admin] daily wake failed:', e.message); }
        const now = Date.now();
        const meta = (await rtdb.get('coach/_alerts_meta')) || {};
        // Once a day is the promise; a retried or doubled call sends nothing twice.
        if (meta.lastRun && now - meta.lastRun < 20 * 60 * 60 * 1000 && !(req.query && req.query.force)) {
            return sendJson(res, 200, { skipped: 'ran recently' });
        }
        const today = new Date(now).toISOString().slice(0, 10);
        const comps = await alerts.fetchUpcoming(fetch, today, 10);
        const [subs, seen] = await Promise.all([rtdb.get('coach/_alerts'), rtdb.get('coach/_alerts_seen')]);
        const p = alerts.plan({ comps, subs: subs || {}, seen: seen || {}, now });
        let sent = 0, failed = 0;
        if (mailer.isConfigured()) {
            for (const e of p.emails) {
                const { subject, text, html } = alerts.digest(e, `${SITE_URL}/#alerts_off=${alerts.offToken(e.uid)}`);
                try {
                    await mailer.sendMail({ to: e.to, subject, text, html });
                    sent++;
                    const already = (subs[e.uid] && subs[e.uid].sent) || {};
                    // Keep the record of what was sent short: only competitions still to come.
                    const keep = {};
                    const live = new Set(comps.map(c => c.id));
                    for (const [k, v] of Object.entries(already)) if (live.has(k.split(':')[0])) keep[k] = v;
                    await rtdb.set(`coach/_alerts/${e.uid}/sent`, Object.assign(keep, p.sent[e.uid]));
                } catch (err) { failed++; console.error('[alerts] send failed:', err.message); }
            }
        }
        // What has been seen: the new ones in, the long past ones out.
        const seenNext = Object.assign({}, seen || {}, p.seenAdd);
        const cutoff = new Date(now - 60 * alerts.DAY).toISOString().slice(0, 10);
        for (const [id, d] of Object.entries(seenNext)) if (d < cutoff && !comps.some(c => c.id === id)) delete seenNext[id];
        await rtdb.set('coach/_alerts_seen', seenNext);
        await rtdb.set('coach/_alerts_meta', { lastRun: now, comps: comps.length, emails: p.emails.length, sent, failed, bootstrap: p.bootstrap });
        // And clears what pages that closed without a word left behind; counting does it.
        try { await require('../_lib/online.js').count(); } catch (e) { console.error('[online] daily run failed:', e.message); }
        try { await require('../_lib/visits.js').prune(); } catch (e) { console.error('[visits] daily run failed:', e.message); }
        // The same daily run sends the script-error summary (api/_lib/error-log.js).
        let errors = null;
        try { errors = await errorLog.daily(rtdb, mailer, now); } catch (e) { console.error('[errors] daily run failed:', e.message); }
        sendJson(res, 200, { comps: comps.length, emails: p.emails.length, sent, failed, bootstrap: p.bootstrap, errors });
    } catch (err) { sendError(res, err); }
}

module.exports = { settings, cron };
