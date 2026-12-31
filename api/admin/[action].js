/* ============================================================
   /api/admin/:action   — the admin panel, one function

     POST /api/admin/login            { password }  (from a listed site account)
     POST /api/admin/logout
     GET  /api/admin/me
     GET  /api/admin/audit?before=<id>
     POST /api/admin/sessions-revoke

   Each action is built with route() from _lib/guard.js, which is where
   the session is asked for. See ../_lib/dispatch.js for why this is one
   function.
   ============================================================ */
'use strict';

const { makeDispatcher } = require('../_lib/dispatch.js');

module.exports = makeDispatcher('action', {
    login: require('./_login.js'),
    logout: require('./_logout.js'),
    me: require('./_me.js'),
    audit: require('./_audit.js'),
    'sessions-revoke': require('./_sessions-revoke.js'),
});
