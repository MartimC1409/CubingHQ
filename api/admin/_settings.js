/* ============================================================
   Settings and connections

     GET  settings?test=1      → what is set, what is connected, the agents' state
                                 test: asks Anthropic whether the key works (free)
     POST settings-save        { change: { name: value } }
                               the password again when it raises a limit or
                               lets the agents reach or read more
     POST agents-setup         creates or updates the agent and its machines

   A key is only ever "there" or "missing": its value is never sent.
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { route, requireFresh, query } = require('./_lib/guard.js');
const { bad } = require('./_lib/input.js');
const { client, talking, explain, hasKey, webhookKey, READ } = require('./_lib/anthropic.js');
const audit = require('./_lib/audit.js');
const settings = require('./_lib/settings.js');
const ledger = require('./_lib/ledger.js');
const setup = require('./_lib/setup.js');
const runs = require('./_lib/runs.js');
const { MODELS, EFFORTS } = require('./_agents/models.js');

/** Listing the models costs nothing and only works with a good key. */
async function testKey() {
    try {
        await client().models.list({ limit: 1 }, READ);
        return { ok: true, message: 'A Anthropic aceitou a chave.' };
    } catch (err) {
        const { message, extra } = explain(err);
        return { ok: false, message, detail: extra && extra.detail };
    }
}

const show = route('GET', async ({ req }) => {
    const current = await settings.load();
    const [agents, month, webhooks, test] = await Promise.all([
        setup.state(current), ledger.summary(current.limitMonth), rtdb.get('coach/_admin/webhooks'),
        query(req).get('test') === '1' ? testKey() : null,
    ]);
    const last = Math.max(0, ...Object.values(webhooks || {}).map(w => w.at));
    return {
        settings: current, models: MODELS, efforts: EFFORTS, runLimit: settings.RUN_LIMIT, month, test,
        connections: { anthropic: hasKey(), webhook: !!webhookKey(), lastWebhook: last || null },
        agents: Object.fromEntries(Object.entries(agents).map(([name, a]) => [name, a.state])),
    };
});

const save = route('POST', talking(async ({ body, admin }) => {
    const change = body.change;
    if (!change || typeof change !== 'object' || Array.isArray(change)) throw bad('Não há nada para guardar.');
    if (typeof change.researchHosts === 'string') {
        change.researchHosts = [...new Set(change.researchHosts.split('\n').map(host => host.trim().toLowerCase()).filter(Boolean))].join('\n');
    }
    const { changed, risky } = settings.review(change, await settings.load());
    if (risky) requireFresh(admin);
    if (!changed.length) return { changed };
    await settings.save(Object.fromEntries(changed.map(name => [name, change[name]])));
    await audit.record(admin.uid, 'settings-save', { target: changed.join(', ') });
    // Saved first, so that nothing new starts while the rest is being stopped.
    const unreached = change.paused && changed.includes('paused') && hasKey() ? await runs.stopAll(client()) : [];
    return { changed, unreached };
}));

const configure = route('POST', talking(async ({ admin }) => {
    const touched = await setup.apply(client(), await settings.load());
    await audit.record(admin.uid, 'agents-setup', { target: touched.join(', ') || null });
    return { touched };
}));

module.exports = { settings: show, 'settings-save': save, 'agents-setup': configure };
