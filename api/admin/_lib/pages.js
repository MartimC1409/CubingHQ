/* ============================================================
   Admin panel — lists kept in order of time
   ------------------------------------------------------------
   Ids start with the time in milliseconds, so the database's own key
   order is chronological: a page is a range of keys, and so is
   everything older than some date.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');

const PAGE = 30;
const ID = /^\d{13}-[0-9a-f]{8}$/;

/** Two made in the same millisecond keep the order they were made in. */
let last = 0;
function newId() {
    last = Math.max(Date.now(), last + 1);
    return `${last}-${crypto.randomBytes(4).toString('hex')}`;
}
const quoted = (value) => encodeURIComponent(JSON.stringify(value));

/** @returns {rows: [{id, ...}], next: the `before` of the next page, or null} */
async function newest(root, before) {
    // The range includes its own end, so one extra to drop when paging,
    // and one more to know whether anything is left.
    const query = `orderBy=${quoted('$key')}&limitToLast=${PAGE + (before ? 2 : 1)}`
        + (before ? `&endAt=${quoted(before)}` : '');
    const all = Object.entries(await rtdb.get(root, query) || {})
        .filter(([id]) => id !== before)
        .sort(([a], [b]) => (a < b ? 1 : -1));
    const rows = all.slice(0, PAGE).map(([id, row]) => ({ id, ...row }));
    return { rows, next: all.length > PAGE ? rows[rows.length - 1].id : null };
}

/** Oldest first: everything after `id`, or everything. */
async function after(root, id) {
    const all = await rtdb.get(root, id ? `orderBy=${quoted('$key')}&startAt=${quoted(id)}` : '');
    return Object.entries(all || {}).filter(([key]) => key !== id).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, row]) => ({ id: key, ...row }));
}

/** The last few, newest first. */
async function latest(root, count) {
    const all = await rtdb.get(root, `orderBy=${quoted('$key')}&limitToLast=${count}`);
    return Object.entries(all || {}).sort(([a], [b]) => (a < b ? 1 : -1)).map(([id, row]) => ({ id, ...row }));
}

async function dropBefore(root, time) {
    const old = await rtdb.get(root, `orderBy=${quoted('$key')}&limitToFirst=200&endAt=${quoted(String(time))}`);
    if (old) await rtdb.patch(root, Object.fromEntries(Object.keys(old).map(id => [id, null])));
}

module.exports = { newId, newest, latest, after, dropBefore, ID };
