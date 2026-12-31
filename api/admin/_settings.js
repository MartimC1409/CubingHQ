/* ============================================================
   Settings and the connection to Claude

     GET  settings        → { settings, connections, prompt, open }
     POST settings-save   { change: { name: true | false } }
                          the password again to let the agent read more

   A variable is only ever ok, missing or invalid: its value is never sent.
   ============================================================ */
'use strict';

const { route, requireFresh } = require('./_lib/guard.js');
const { bad } = require('./_lib/input.js');
const audit = require('./_lib/audit.js');
const settings = require('./_lib/settings.js');
const claude = require('./_lib/claude.js');
const runs = require('./_lib/runs.js');
const { PROMPT } = require('./_agents/scout.js');

const show = route('GET', async () => {
    const [current, open] = await Promise.all([settings.load(), runs.open()]);
    return { settings: current, connections: claude.connections(), prompt: PROMPT, open: open.length };
});

const save = route('POST', async ({ body, admin }) => {
    const change = body.change;
    if (!change || typeof change !== 'object' || Array.isArray(change)) throw bad('Não há nada para guardar.');
    const { changed, risky } = settings.review(change, await settings.load());
    if (risky) requireFresh(admin);
    if (!changed.length) return { changed, unreached: [] };
    await settings.save(Object.fromEntries(changed.map(name => [name, change[name]])));
    await audit.record(admin.uid, 'settings-save', { target: changed.join(', ') });
    // Saved first, so that nothing new starts while the rest is being ended.
    return { changed, unreached: change.paused && changed.includes('paused') ? await runs.stopAll() : [] };
});

module.exports = { settings: show, 'settings-save': save };
