/* ============================================================
   The name other people see
   ------------------------------------------------------------
   Signing up without a name used to store the start of the email
   address as the name, and names are public: rankings, profiles,
   friends, groups, clubs, fights. Nobody was told. New accounts get a
   neutral name instead, and the old ones are not shown.

   `nameOk` says a name was looked at: it was typed by the person, or
   compared with the address already. Without it (accounts, session
   tokens and copies from before) the name is compared with the address
   wherever it is read. What is stored is not rewritten.
   ============================================================ */
'use strict';

const rtdb = require('./rtdb.js');

const NAME_MAX = 40;
const NEUTRAL = 'Cuber';
const AT = /[@＠]/;

/** What to store for the name somebody typed, if they typed one. */
function cleanName(input) {
    const name = String(input == null ? '' : input).trim().replace(/\s+/g, ' ');
    return name && !AT.test(name) ? name.slice(0, NAME_MAX) : NEUTRAL;
}

/** The name of { name, email, nameOk }, or null when it is an address or the start of theirs. */
function shownName(record) {
    const name = record && typeof record.name === 'string' ? record.name.trim() : '';
    if (!name || AT.test(name)) return null;
    if (record.nameOk) return name;
    const start = String(record.email || '').split('@')[0].slice(0, NAME_MAX);
    return name.toLowerCase() === start.toLowerCase() ? null : name;
}

const publicName = record => shownName(record) || NEUTRAL;

/**
 * The same people, with names that can be shown.
 *
 * `people` is [{ uid, name, nameOk, ... }]: names copied away from their
 * accounts, into a ranking or a friends list. An old copy is compared
 * with the address of its account, one small read, and only when it
 * could be the start of one: addresses have no spaces, and only
 * `acct_` accounts have an address. If that cannot be read, or the
 * account is gone, the name is not shown.
 */
function checkNames(people) {
    return Promise.all(people.map(async (p) => {
        const name = publicName(p);
        if (p.nameOk || name === NEUTRAL || /\s/.test(name) || !String(p.uid).startsWith('acct_')) {
            return Object.assign({}, p, { name, nameOk: true });
        }
        const email = await rtdb.get(`accounts/${p.uid}/email`).catch(() => null);
        if (!email) return Object.assign({}, p, { name: NEUTRAL });
        return Object.assign({}, p, { name: publicName({ name, email }), nameOk: true });
    }));
}

/** The same for { uid: copy }, as the database keeps them. */
async function checkNamesIn(map) {
    const list = await checkNames(Object.entries(map || {}).map(([uid, copy]) => Object.assign({}, copy, { uid })));
    return Object.fromEntries(list.map(p => [p.uid, p]));
}

module.exports = { NAME_MAX, NEUTRAL, cleanName, shownName, publicName, checkNames, checkNamesIn };
