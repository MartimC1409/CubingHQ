/* ============================================================
   /api/admin/:action   — the admin panel, one function

     POST /api/admin/login            { password }  (from a listed site account)
     POST /api/admin/logout
     GET  /api/admin/me
     GET  /api/admin/audit?before=<id>
     POST /api/admin/sessions-revoke
     POST /api/admin/agent            from the agent, with its run's code

   and those listed at the top of _runs.js, _team.js, _items.js,
   _changes.js, _overview.js, _online.js, _visits.js, _accounts.js, _google.js
   and _settings.js.

   Each action but the agent's is built with route() from _lib/guard.js,
   which is where the session is asked for. See ../_lib/dispatch.js for why
   this is one function.
   ============================================================ */
'use strict';

const { makeDispatcher } = require('../_lib/dispatch.js');

module.exports = makeDispatcher('action', {
    login: require('./_login.js'),
    logout: require('./_logout.js'),
    me: require('./_me.js'),
    audit: require('./_audit.js'),
    'sessions-revoke': require('./_sessions-revoke.js'),
    agent: require('./_agent.js'),
    ...require('./_runs.js'),
    ...require('./_team.js'),
    ...require('./_items.js'),
    ...require('./_changes.js'),
    ...require('./_overview.js'),
    ...require('./_online.js'),
    ...require('./_visits.js'),
    ...require('./_accounts.js'),
    ...require('./_google.js'),
    ...require('./_settings.js'),
});
