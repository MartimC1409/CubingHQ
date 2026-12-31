/* POST /api/admin/sessions-revoke: ends every admin session, this one
   included. For a lost phone or a computer left open. */
'use strict';

const { route } = require('./_lib/guard.js');
const session = require('./_lib/session.js');
const audit = require('./_lib/audit.js');

module.exports = route('POST', async ({ res, admin }) => {
    await session.endAll();
    session.clearCookie(res);
    await audit.record(admin.uid, 'sessions-revoke');
});
