/* ============================================================
   Admin panel — activity log
   ------------------------------------------------------------
   Everything that changes state leaves a line: when, who, what, on what
   and how it ended. Never a secret and never the text of a message.

   Ids start with the time in milliseconds, so the database's own key
   order is chronological: a page is a range of keys, and so is
   everything past its 180 days.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');

const ROOT = 'coach/_admin/audit';
const KEEP_MS = 180 * 24 * 60 * 60 * 1000;
const PAGE = 30;
const ID = /^\d{13}-[0-9a-f]{8}$/;

const quoted = (value) => encodeURIComponent(JSON.stringify(value));

async function record(uid, action, { target = null, result = 'ok' } = {}) {
    const at = Date.now();
    await rtdb.set(`${ROOT}/${at}-${crypto.randomBytes(4).toString('hex')}`, { at, uid, action, target, result });
}

/** Newest first. `before` is the id of the last line already shown. */
async function page(before) {
    // The range includes its own end, so one extra to drop when paging,
    // and one more to know whether anything is left.
    const query = `orderBy=${quoted('$key')}&limitToLast=${PAGE + (before ? 2 : 1)}`
        + (before ? `&endAt=${quoted(before)}` : '');
    const rows = Object.entries(await rtdb.get(ROOT, query) || {})
        .filter(([id]) => id !== before)
        .sort(([a], [b]) => (a < b ? 1 : -1));
    const entries = rows.slice(0, PAGE).map(([id, row]) => ({ id, ...row }));
    return { entries, next: rows.length > PAGE ? entries[entries.length - 1].id : null };
}

/** Drops lines past their time, a batch per call. */
async function prune() {
    const old = await rtdb.get(ROOT, `orderBy=${quoted('$key')}&limitToFirst=200&endAt=${quoted(String(Date.now() - KEEP_MS))}`);
    if (old) await rtdb.patch(ROOT, Object.fromEntries(Object.keys(old).map(id => [id, null])));
}

module.exports = { record, page, prune, ID, PAGE, KEEP_MS };
