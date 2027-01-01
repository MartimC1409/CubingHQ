/* ============================================================
   Admin panel — bugs and ideas
   ------------------------------------------------------------
     coach/_admin/findings/<key>    a bug
     coach/_admin/ideas/<key>       an idea

   Both are kept the same way: what the Scout reported, a status that only
   the owner changes, and a `log` of what happened to it. The key the
   agent gave is the id, so the same bug found twice is one entry.

   `runs` holds the runs that reported it. Ending a run a second time finds
   itself in there and counts nothing twice.

   A change to the site is for one of them, { kind: 'bug' | 'idea', id, … },
   or for several bugs at once: { kind: 'bugs', title, list: [{ id, … }] }.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { newId } = require('./pages.js');
const { KEY, SEVERITIES } = require('../_report-schema.js');

const KINDS = {
    bug: {
        root: 'coach/_admin/findings',
        // in_progress and in_review come from the work itself, not from a button.
        statuses: ['new', 'confirmed', 'in_progress', 'in_review', 'resolved', 'wont_fix', 'not_a_bug', 'duplicate'],
        byHand: ['new', 'confirmed', 'resolved', 'wont_fix', 'not_a_bug', 'duplicate'],
        open: ['new', 'confirmed', 'in_progress', 'in_review'],
        finished: 'resolved',
    },
    idea: {
        root: 'coach/_admin/ideas',
        statuses: ['new', 'approved', 'in_progress', 'in_review', 'shipped', 'later', 'rejected'],
        byHand: ['new', 'approved', 'shipped', 'later', 'rejected'],
        open: ['new', 'approved', 'in_progress', 'in_review'],
    },
};
const LOG_LINES = 60;
/** The bugs that nobody is on and still have to be fixed. */
const TO_FIX = ['new', 'confirmed'];
// More in one proposal and nobody can read it through before saying yes.
const TOGETHER = 20;

const line = (what, more) => ({ [newId()]: { what, ...more } });
/** The oldest lines go first: ids are in order of time. */
const trimmed = (log) => Object.fromEntries(Object.entries(log).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-LOG_LINES));

const all = async (kind) => (await rtdb.get(KINDS[kind].root)) || {};
const get = (kind, id) => (KEY.test(id) ? rtdb.get(`${KINDS[kind].root}/${id}`) : null);

/** The same thing reported by another run: noted, and a solved bug comes back. */
function seenAgain(kind, item, run) {
    if ((item.runs || {})[run.id]) return item;
    const back = item.status === KINDS[kind].finished;
    return {
        ...item, ...(back && { status: 'new', returned: true }),
        times: item.times + 1, lastSeen: Math.max(run.at, item.lastSeen), runs: { ...item.runs, [run.id]: true },
        log: trimmed({ ...item.log, ...line(back ? 'returned' : 'seen', { run: run.id }) }),
    };
}

/** The newest description matches today's code, but not over what the owner wrote or already decided on. */
const mayRefresh = (item, run) => ['new', 'confirmed'].includes(item.status) && !item.byHand && run.at >= item.lastSeen;

/** What a run did to an item, the same however often it is asked. */
function outcomeOf(item, run) {
    if (item.firstRun === run.id) return 'new';
    return Object.values(item.log).some(l => l.what === 'returned' && l.run === run.id) ? 'returned' : 'again';
}

/**
 * Puts one item of a report in its place.
 * @param known  the ids already kept or in this same report
 * @returns 'new', 'again' or 'returned'
 */
async function keep(kind, { key, duplicateOf, ...details }, run, known) {
    const id = duplicateOf && known.has(duplicateOf) ? duplicateOf : key;
    const source = { run: run.id, commit: run.commit };
    const kept = await rtdb.transact(`${KINDS[kind].root}/${id}`, (item) => {
        if (!item) {
            return {
                ...details, ...source, status: 'new', firstRun: run.id, firstSeen: run.at, lastSeen: run.at,
                times: 1, runs: { [run.id]: true }, log: line('found', { run: run.id }),
            };
        }
        const next = seenAgain(kind, item, run);
        if (id !== key || !mayRefresh(next, run)) return next === item ? undefined : next;
        const fresh = { ...next, ...details, ...source };
        if (item.severityByHand) fresh.severity = item.severity;
        if (item.visibility === 'private') fresh.visibility = 'private';
        return fresh;
    });
    return outcomeOf(kept, run);
}

/** Applies a change made by the owner. `change` is already checked. */
async function update(kind, id, change) {
    let before = null;
    const after = await rtdb.transact(`${KINDS[kind].root}/${id}`, (item) => {
        before = item;
        if (!item) return undefined;
        const { note, ...fields } = change;
        const log = { ...item.log };
        if (fields.status && fields.status !== item.status) {
            Object.assign(log, line('status', { from: item.status, to: fields.status, reason: fields.reason || null }));
            // The reason and the twin belong to the status they came with.
            Object.assign(fields, { reason: fields.reason || null, duplicateOf: fields.duplicateOf || null });
            if (fields.status !== 'new') fields.returned = null;
        }
        if (fields.severity && fields.severity !== item.severity) {
            Object.assign(log, line('severity', { from: item.severity, to: fields.severity }));
            fields.severityByHand = true;
        }
        if (note) Object.assign(log, line('note', { text: note }));
        return { ...item, ...fields, log: trimmed(log) };
    });
    return before && after;
}

/** The worst first, and of those the last seen. */
const worstFirst = (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || b.lastSeen - a.lastSeen;

/**
 * The bugs to be fixed in one go, as what a change is for.
 * @param except  the ids of those an agent is already on
 * @returns null when there are none
 */
async function toFix(except = []) {
    const bugs = Object.entries(await all('bug')).map(([id, bug]) => ({ id, ...bug })).filter(bug => TO_FIX.includes(bug.status) && !except.includes(bug.id)).sort(worstFirst).slice(0, TOGETHER);
    return bugs.length ? several(bugs.map(({ id, title, status, visibility }) => ({ id, title, was: status, private: visibility === 'private' }))) : null;
}
const several = (list) => ({ kind: 'bugs', title: list.length === 1 ? 'Corrigir 1 bug' : `Corrigir ${list.length} bugs`, private: list.some(bug => bug.private), list });

/** Each of those a change is for: { kind, id, was, … }. */
const eachOf = (item) => (!item ? [] : item.kind === 'bugs' ? (item.list || []).map(bug => ({ kind: 'bug', ...bug })) : [item]);
/** The same change for all it is for. @param change  the fields, or what gives them for each */
const updateEach = (item, change) => Promise.all(eachOf(item).map(one => update(one.kind, one.id, typeof change === 'function' ? change(one) : change)));
const giveBack = (item) => updateEach(item, ({ was }) => ({ status: was }));
const settled = (item) => updateEach(item, ({ kind }) => ({ status: kind === 'bug' ? 'resolved' : 'shipped' }));

/** One written by the owner. @returns its id */
async function create(kind, details) {
    const id = `manual-${newId()}`;
    const now = Date.now();
    await rtdb.set(`${KINDS[kind].root}/${id}`, { ...details, status: kind === 'bug' ? 'confirmed' : 'new', byHand: true, firstSeen: now, lastSeen: now, times: 1, log: line('created') });
    return id;
}

module.exports = { KINDS, TO_FIX, TOGETHER, all, get, keep, update, create, worstFirst, toFix, several, eachOf, updateEach, giveBack, settled };
