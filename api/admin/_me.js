/* GET /api/admin/me: whose session this is and when it ends. */
'use strict';

const { route } = require('./_lib/guard.js');
const session = require('./_lib/session.js');

module.exports = route('GET', async ({ admin }) => session.describe(admin));
