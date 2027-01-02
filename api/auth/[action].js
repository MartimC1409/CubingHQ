/* ============================================================
   /api/auth/:action   — one function, three endpoints

     POST /api/auth/signup
     POST /api/auth/login
     GET  /api/auth/me
     POST /api/auth/link-wca
     POST /api/auth/unlink-wca
     POST /api/auth/avatar
     POST /api/auth/name            (change the display name)
     POST /api/auth/request-reset
     POST /api/auth/reset-password
     GET  /api/auth/health
     GET  /api/auth/sync            (and POST: the times on the account)
     GET  /api/auth/profile?u=<h>   (and GET/POST: a public profile)
     GET  /api/auth/export          (a copy of everything held)
     POST /api/auth/delete-account  (erase everything held)
     POST /api/auth/verify-email    (the link in the welcome email)
     POST /api/auth/resend-verification
     POST /api/auth/report          (someone or something, to us)
     GET  /api/auth/alerts          (and POST: competition alerts)
     POST /api/auth/errors          (script errors from errlog.js)
     POST /api/auth/presence        (a page that is open, from presence.js)
     GET  /api/auth/alerts-cron     (the daily run: Vercel cron only)
     GET  /api/auth/daily           (and POST: the daily challenge)
     GET  /api/auth/league          (and POST: the weekly leagues)
     GET  /api/auth/coins           (and POST: the coins and the collection)

   See _lib/dispatch.js for why this shape exists at all.
   ============================================================ */
'use strict';

const { makeDispatcher } = require('../_lib/dispatch.js');

module.exports = makeDispatcher('action', {
    signup: require('./_signup.js'),
    login: require('./_login.js'),
    me: require('./_me.js'),
    'link-wca': require('./_link-wca.js'),
    'unlink-wca': require('./_unlink-wca.js'),
    avatar: require('./_avatar.js'),
    name: require('./_name.js'),
    'request-reset': require('./_request-reset.js'),
    'reset-password': require('./_reset-password.js'),
    health: require('./_health.js'),
    sync: require('./_sync.js'),
    profile: require('./_profile.js'),
    export: require('./_export.js'),
    'delete-account': require('./_delete-account.js'),
    'verify-email': require('./_verify-email.js').verify,
    'resend-verification': require('./_verify-email.js').resend,
    report: require('./_report.js'),
    errors: require('./_errors.js'),
    presence: require('./_presence.js'),
    alerts: require('./_alerts.js').settings,
    'alerts-cron': require('./_alerts.js').cron,
    daily: require('./_daily.js'),
    league: require('./_league.js'),
    coins: require('./_coins.js'),
});
