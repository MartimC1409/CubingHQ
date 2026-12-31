/* ============================================================
   Admin panel — the agent and its two machines, at Anthropic
   ------------------------------------------------------------
     coach/_admin/agents/scout              { id, version, hash }
     coach/_admin/environments/<dev|research>   { id, hash }

   The hash is of what we asked for. When the repository or the settings
   ask for something else, it differs and the panel offers to update.
   Nothing is ever archived or deleted from here.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { READ, WRITE } = require('./anthropic.js');
const scout = require('../_agents/scout.js');

const ROOT = 'coach/_admin';
const LOCK = `${ROOT}/setup`;
const LOCK_MS = 70 * 1000;   // a little longer than the function may run
const SITE = ['www.thecubinghq.com', 'thecubinghq.com'];

const machine = (name, description, allowed_hosts) => ({
    name, description, metadata: { app: 'cubinghq' },
    // Packages are for `npm ci` and the browser the tests use.
    config: { type: 'cloud', networking: { type: 'limited', allow_package_managers: true, allow_mcp_servers: false, allowed_hosts } },
});
const wanted = (settings) => ({
    scout: { at: `${ROOT}/agents/scout`, api: 'agents', what: scout.AGENT },
    dev: { at: `${ROOT}/environments/dev`, api: 'environments', what: machine('cubinghq-dev', 'Procurar bugs: só o site do CubingHQ.', SITE) },
    research: {
        at: `${ROOT}/environments/research`, api: 'environments',
        what: machine('cubinghq-research', 'Procurar ideias: o site e as páginas de pesquisa das Definições.', [...SITE, ...settings.researchHosts.split('\n').filter(host => host && !SITE.includes(host))]),
    },
});
const hashOf = (what) => crypto.createHash('sha256').update(JSON.stringify(what)).digest('hex');

/** @returns {scout, dev, research}, each {id, version, state: 'ok' | 'missing' | 'outdated'} */
async function state(settings) {
    const [agents, environments] = await Promise.all([rtdb.get(`${ROOT}/agents`), rtdb.get(`${ROOT}/environments`)]);
    const saved = { scout: agents && agents.scout, dev: environments && environments.dev, research: environments && environments.research };
    return Object.fromEntries(Object.entries(wanted(settings)).map(([name, { what }]) => {
        const row = saved[name];
        return [name, { ...row, state: !row ? 'missing' : row.hash === hashOf(what) ? 'ok' : 'outdated' }];
    }));
}

/** The one we made before, if it is still in use there. */
async function existing(api, id, what) {
    if (id) {
        try {
            const found = await api.retrieve(id, {}, READ);
            if (!found.archived_at) return found;
        } catch (err) { if (err.status !== 404) throw err; }
    }
    // Made in an earlier try that did not get to write it down.
    for await (const other of api.list({ limit: 100 }, READ)) {
        if (!other.archived_at && other.name === what.name && other.metadata && other.metadata.app === 'cubinghq') return other;
    }
    return null;
}

/** Creates what is missing and updates what changed. @returns the names of what it touched */
async function apply(client, settings) {
    const token = crypto.randomUUID();
    const lock = await rtdb.transact(LOCK, (held) => (held && held.at > Date.now() - LOCK_MS ? undefined : { at: Date.now(), token }));
    if (lock.token !== token) throw refuse(409, 'busy', 'Já há uma configuração a decorrer. Espera um minuto e recarrega.');
    try {
        const now = await state(settings);
        const touched = [];
        for (const [name, { at, api, what }] of Object.entries(wanted(settings))) {
            if (now[name].state === 'ok') continue;
            const resource = client.beta[api];
            const found = await existing(resource, now[name].id, what);
            const done = found
                ? await resource.update(found.id, api === 'agents' ? { version: found.version, ...what } : what, WRITE)
                : await resource.create(what, WRITE);
            // One at a time and written down at once: a failure half way keeps what worked.
            await rtdb.set(at, { id: done.id, hash: hashOf(what), ...(api === 'agents' && { version: done.version }) });
            touched.push(name);
        }
        return touched;
    } finally {
        await rtdb.del(LOCK).catch(() => { /* it expires by itself */ });
    }
}

module.exports = { state, apply };
