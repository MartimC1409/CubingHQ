/* ============================================================
   The owner's agents

     GET  agents         → { rows, areas, paused, ready, canChange }
                           each with `last`, its latest run, and `runs`,
                           how many of the last 30 were its own
     POST agent-save     { id?, name, work, area, mission, tone } → { id }
     POST agent-remove   { id }
   ============================================================ */
'use strict';

const { route, refuse } = require('./_lib/guard.js');
const { oneOf, text, match, whole } = require('./_lib/input.js');
const { ID } = require('./_lib/pages.js');
const audit = require('./_lib/audit.js');
const settings = require('./_lib/settings.js');
const claude = require('./_lib/claude.js');
const github = require('./_lib/github.js');
const runs = require('./_lib/runs.js');
const team = require('./_lib/team.js');
const { AREAS } = require('./_agents/areas.js');
const { MODES } = require('./_agents/scout.js');

const TONES = 6;
const PLACES = AREAS.map(a => a.id);

const list = route('GET', async () => {
    const [all, { rows: latest }, { paused }] = await Promise.all([team.all(), runs.page(), settings.load()]);
    const rows = all.map((agent) => {
        const own = latest.filter(r => r.agent && r.agent.id === agent.id);
        const [last] = own;
        return { ...agent, runs: own.length, last: last ? { id: last.id, at: last.at, status: last.status, ended: runs.ENDED.includes(last.status) } : null };
    });
    return { rows, areas: AREAS.map(({ id, name }) => ({ id, name })), paused, ready: claude.isReady(), canChange: github.isReady() };
});

const save = route('POST', async ({ body, admin }) => {
    const id = body.id == null ? null : match(body.id, ID, 'O agente');
    const work = oneOf(body.work, MODES, 'O trabalho');
    const saved = await team.save(id, {
        name: text(body.name, 40, 'Nome', { required: true }), work, area: oneOf(body.area, [...PLACES, work === 'change' ? 'site' : 'auto'], 'Área'),
        mission: text(body.mission, 4000, 'Missão', { required: true }), tone: whole(body.tone, 0, TONES - 1, 'Escolhe uma das cores.'),
    });
    await audit.record(admin.uid, 'agent-save', { target: saved });
    return { id: saved };
});

const remove = route('POST', async ({ body, admin }) => {
    const id = match(body.id, ID, 'O agente');
    await team.get(id);
    if ((await runs.open()).some(r => r.agent && r.agent.id === id)) throw refuse(409, 'busy', 'Este agente está a trabalhar. Para-o primeiro.');
    await team.remove(id);
    await audit.record(admin.uid, 'agent-remove', { target: id });
});

module.exports = { agents: list, 'agent-save': save, 'agent-remove': remove };
