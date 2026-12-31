/* ============================================================
   Admin panel — the agents the owner has
   ------------------------------------------------------------
     coach/_admin/agents/<id>   { name, work, area, mission, tone, at }

   An agent here is a name, a kind of work and a mission in the owner's
   words. All of them start the same task on Claude: what is different is
   the message it starts with. Three come with the panel; the rest are
   made on it.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { newId, ID } = require('./pages.js');

const ROOT = 'coach/_admin/agents';
const MAX = 20;
const BUILT_IN = [
    { id: 'bugs', name: 'Caça-bugs', work: 'bugs', area: 'auto', tone: 0, about: 'Procura problemas no site e só traz os que consegue provar.' },
    { id: 'ideias', name: 'Explorador', work: 'features', area: 'auto', tone: 1, about: 'Procura funcionalidades que valham a pena e diz porquê.' },
    { id: 'construtor', name: 'Construtor', work: 'change', area: 'site', tone: 2, about: 'Corrige bugs, faz ideias e muda o que lhe pedires. Nada segue sem a tua aprovação.' },
];

async function all() {
    const made = Object.entries(await rtdb.get(ROOT) || {}).map(([id, row]) => ({ id, ...row })).sort((a, b) => a.at - b.at);
    return [...BUILT_IN.map(agent => ({ ...agent, builtIn: true })), ...made];
}

async function get(id) {
    const own = BUILT_IN.find(a => a.id === id);
    if (own) return { ...own, builtIn: true };
    const row = ID.test(id) ? await rtdb.get(`${ROOT}/${id}`) : null;
    if (!row) throw refuse(404, 'no_agent', 'Esse agente não existe.');
    return { id, ...row };
}

/** @param id  null for a new one */
async function save(id, fields) {
    const key = id || newId();
    await rtdb.transact(ROOT, (rows) => {
        const now = (rows || {})[key];
        if (id && !now) throw refuse(404, 'no_agent', 'Esse agente não existe.');
        if (!id && Object.keys(rows || {}).length >= MAX) throw refuse(409, 'too_many', `Já tens ${MAX} agentes. Apaga um que não uses.`);
        return { ...rows, [key]: { ...fields, at: now ? now.at : Date.now() } };
    });
    return key;
}

/** Its runs stay: they carry its name. */
const remove = (id) => rtdb.del(`${ROOT}/${id}`);

module.exports = { all, get, save, remove, BUILT_IN };
