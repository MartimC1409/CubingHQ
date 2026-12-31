/* POST /api/admin/logout: ends this session, here and in the database. */
'use strict';

const { route } = require('./_lib/guard.js');
const session = require('./_lib/session.js');
const audit = require('./_lib/audit.js');

module.exports = route('POST', async ({ res, admin }) => {
    await session.end(admin.sid);
    session.clearCookie(res);
    await audit.record(admin.uid, 'logout');
});
