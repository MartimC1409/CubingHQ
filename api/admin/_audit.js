/* GET /api/admin/audit?before=<id>: the activity log, newest first, 30 at a time. */
'use strict';

const { route, query, refuse } = require('./_lib/guard.js');
const audit = require('./_lib/audit.js');
const { ID } = require('./_lib/pages.js');

module.exports = route('GET', async ({ req }) => {
    const before = query(req).get('before');
    if (before && !ID.test(before)) throw refuse(400, 'bad_page', 'Essa página do registo não existe.');
    return audit.page(before);
});
