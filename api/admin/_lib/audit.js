/* ============================================================
   Admin panel — activity log
   ------------------------------------------------------------
   Everything that changes state leaves a line: when, who, what, on what
   and how it ended. Never a secret and never the text of a message.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const pages = require('./pages.js');

const ROOT = 'coach/_admin/audit';
const KEEP_MS = 180 * 24 * 60 * 60 * 1000;

const record = (uid, action, { target = null, result = 'ok' } = {}) => {
    const id = pages.newId();
    return rtdb.set(`${ROOT}/${id}`, { at: Number(id.split('-')[0]), uid, action, target, result });
};

/** Newest first. `before` is the id of the last line already shown. */
async function page(before) {
    const { rows, next } = await pages.newest(ROOT, before);
    return { entries: rows, next };
}

/** Drops lines past their time, a batch per call. */
const prune = () => pages.dropBefore(ROOT, Date.now() - KEEP_MS);

module.exports = { record, page, prune, KEEP_MS };
