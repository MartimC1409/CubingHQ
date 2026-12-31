/* ============================================================
   Admin panel — what has been happening, in one list
   ------------------------------------------------------------
     coach/_admin/feed/<id>   { what, title, to }

   A line for what the owner would want to hear about: an agent that
   started or ended, a serious bug, a change waiting, a publication. The
   sentences are the page's; here goes the kind of event, what it was
   about and the screen that shows it. Not the activity log (audit.js),
   which is about who did what.

   A line that could not be written costs nothing else.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { newId, newest, dropBefore } = require('./pages.js');

const ROOT = 'coach/_admin/feed';
const KEEP_MS = 60 * 24 * 60 * 60 * 1000;

async function say(what, title, to) {
    try { await rtdb.set(`${ROOT}/${newId()}`, { what, title: String(title || '').slice(0, 200), to }); } catch (err) { console.error('[admin] feed:', err.message); }
}

const page = async (before) => {
    const { rows, next } = await newest(ROOT, before);
    return { rows: rows.map(row => ({ ...row, at: Number(row.id.split('-')[0]) })), next };
};
const prune = () => dropBefore(ROOT, Date.now() - KEEP_MS);

module.exports = { say, page, prune };
