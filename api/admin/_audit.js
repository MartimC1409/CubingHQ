/* GET /api/admin/audit?before=<id>: the activity log, newest first, 30 at a time. */
'use strict';

const { route, refuse } = require('./_lib/guard.js');
const audit = require('./_lib/audit.js');

module.exports = route('GET', async ({ req }) => {
    const before = new URLSearchParams(String(req.url || '').split('?')[1] || '').get('before');
    if (before && !audit.ID.test(before)) throw refuse(400, 'bad_page', 'Essa página do registo não existe.');
    return audit.page(before);
});
