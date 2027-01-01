/* ============================================================
   Settings and the connections to Claude, GitHub and Google

     GET  settings        → { settings, connections, github, google, prompt, open }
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
const github = require('./_lib/github.js');
const google = require('./_lib/google.js');
const runs = require('./_lib/runs.js');
const { PROMPT } = require('./_agents/scout.js');

/** A real question, so that a token that ended shows here and not half way through a change. */
async function tryGithub() {
    if (!github.isReady()) return null;
    try { await github.get('/git/ref/heads/main'); return null; } catch (err) { return err.message; }
}

const show = route('GET', async () => {
    const [current, open, problem, linked] = await Promise.all([settings.load(), runs.open(), tryGithub(), google.connection()]);
    return {
        settings: current, connections: { ...claude.connections(), GITHUB_ADMIN_TOKEN: github.connection() },
        github: { problem, expires: github.expires() }, google: { variables: google.variables(), connection: google.describe(linked) }, prompt: PROMPT, open: open.length,
    };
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
