/* ============================================================
   Admin panel — settings
   ------------------------------------------------------------
     coach/_admin/settings   what differs from DEFAULTS

   The model, the effort and what the agent's machine can reach are not
   here: they belong to its task and environment, on Claude.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');

const PATH = 'coach/_admin/settings';
const DEFAULTS = { paused: false, visitorReports: false };

const load = async () => ({ ...DEFAULTS, ...await rtdb.get(PATH) });

/**
 * @param change  only what is to change
 * @returns {changed: the names that did, risky: whether it lets the agent read more}
 */
function review(change, current) {
    const names = Object.keys(change);
    if (!names.length || !names.every(name => Object.hasOwn(DEFAULTS, name) && typeof change[name] === 'boolean')) {
        throw refuse(400, 'bad_setting', 'Não reconheço essa definição.');
    }
    const changed = names.filter(name => change[name] !== current[name]);
    return { changed, risky: changed.includes('visitorReports') && change.visitorReports };
}

const save = (change) => rtdb.patch(PATH, change);

module.exports = { load, review, save };
