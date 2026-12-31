/* ============================================================
   Runs of the Scout

     GET  runs?before=<id>             → { rows, next, month, areas, agents, nextArea }
     GET  run?id=                      → { run, suspicions }
     GET  run-events?id=&since=<iso>   → { run, events, since, more }
     GET  run-file?id=&name=           → the file
     POST run-context { mode, area, notes, reports } → { area, text }
                      exactly what would be sent; nothing is started
     POST run-start   { mode, area, model, effort, limit, notes, key } → { id }
     POST run-stop    { id }
     POST run-sync    { id }           → { run }
     POST run-budget  { id, limit }    (password)

   Limits are in cents of a US dollar.
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { route, requireFresh, query, refuse } = require('./_lib/guard.js');
const { oneOf, text, match, whole } = require('./_lib/input.js');
const { client, talking, READ } = require('./_lib/anthropic.js');
const { ID } = require('./_lib/pages.js');
const audit = require('./_lib/audit.js');
const settings = require('./_lib/settings.js');
const ledger = require('./_lib/ledger.js');
const context = require('./_lib/context.js');
const setup = require('./_lib/setup.js');
const runs = require('./_lib/runs.js');
const events = require('./_lib/events.js');
const { AREAS } = require('./_agents/areas.js');
const { MODELS, EFFORTS } = require('./_agents/models.js');
const { MODES } = require('./_agents/scout.js');

const AREA_IDS = [...AREAS.map(a => a.id), 'auto'];
const SYNC_EVERY_MS = 15 * 1000;
const EVENTS = 100;
// What a function may answer with, less some room.
const FILE_MAX = 4 * 1024 * 1024;

const runId = (value) => match(value, ID, 'O identificador da execução');
/** A run as the page may see it. */
const shown = ({ key, claim, by, ...run }) => ({ ...run, ended: runs.ENDED.includes(run.status) });

/** Brings along what has been left alone for a while. A failure here only means old news. */
async function refresh(ids) {
    await Promise.all(ids.map(async (id) => {
        try {
            const { syncedAt = 0 } = await runs.get(id);
            if (Date.now() - syncedAt > SYNC_EVERY_MS) await runs.sync(client(), id);
        } catch (err) { console.error('[admin] sync:', id, err.message); }
    }));
}

const list = route('GET', async ({ req }) => {
    const before = query(req).get('before');
    if (before) runId(before);
    const current = await settings.load();
    if (!before) await refresh((await ledger.summary(0)).open.map(r => r.id));
    const [{ rows, next }, month, areas, agents, nextArea] = await Promise.all([
        runs.page(before), ledger.summary(current.limitMonth), runs.areas(), setup.state(current), runs.pickArea('bugs'),
    ]);
    return {
        rows: rows.map(shown), next, month, paused: current.paused, nextArea,
        agents: Object.fromEntries(Object.entries(agents).map(([name, a]) => [name, a.state])),
        areas: AREAS.map(({ id, name }) => ({ id, name, ...areas[id] })),
        models: MODELS, efforts: EFFORTS,
        defaults: { model: current.model, effort: current.effort, limits: Object.fromEntries(MODES.map(mode => [mode, current[settings.LIMIT_OF[mode]]])) },
        limits: settings.RUN_LIMIT, visitorReports: current.visitorReports,
    };
});

const detail = route('GET', async ({ req }) => {
    const id = runId(query(req).get('id'));
    const [run, suspicions] = await Promise.all([runs.get(id), rtdb.get(`coach/_admin/suspicions/${id}`)]);
    return { run: shown(run), suspicions: suspicions || [] };
});

const preview = route('POST', async ({ body }) => {
    const mode = oneOf(body.mode, MODES, 'Modo');
    const asked = oneOf(body.area, AREA_IDS, 'Área');
    const notes = text(body.notes, 2000, 'Notas');
    const area = asked === 'auto' ? await runs.pickArea(mode) : asked;
    const { visitorReports } = await settings.load();
    return { area, text: await context.build({ mode, area, notes }, visitorReports || body.reports === true) };
});

const start = route('POST', talking(async ({ body, admin }) => {
    const mode = oneOf(body.mode, MODES, 'Modo');
    const ask = {
        mode,
        area: oneOf(body.area, AREA_IDS, 'Área'),
        model: oneOf(body.model, MODELS.map(m => m.id), 'Modelo'),
        effort: oneOf(body.effort, EFFORTS, 'Esforço'),
        limit: whole(body.limit, settings.RUN_LIMIT.min, settings.RUN_LIMIT.max, `O limite tem de estar entre ${settings.dollars(settings.RUN_LIMIT.min)} e ${settings.dollars(settings.RUN_LIMIT.max)}.`),
        notes: text(body.notes, 2000, 'Notas'),
        key: match(body.key, /^[A-Za-z0-9-]{16,64}$/, 'O pedido'),
    };
    // Up to the usual limit it is a click; above it, it is a decision.
    if (ask.limit > (await settings.load())[settings.LIMIT_OF[mode]]) requireFresh(admin);
    const id = await runs.start(client(), ask, admin.uid);
    await audit.record(admin.uid, 'run-start', { target: id });
    return { id };
}));

const stop = route('POST', talking(async ({ body, admin }) => {
    const run = await runs.get(runId(body.id));
    await runs.stop(client(), run);
    await audit.record(admin.uid, 'run-stop', { target: run.id });
}));

const collect = route('POST', talking(async ({ body, admin }) => {
    const run = await runs.sync(client(), runId(body.id), { again: true });
    await audit.record(admin.uid, 'run-sync', { target: run.id, result: run.status });
    return { run: shown(run) };
}));

const raise = route('POST', talking(async ({ body, admin }) => {
    const run = await runs.get(runId(body.id));
    const limit = whole(body.limit, settings.RUN_LIMIT.min, settings.RUN_LIMIT.max, `O limite não pode passar de ${settings.dollars(settings.RUN_LIMIT.max)}.`);
    await runs.raise(client(), run, limit);
    await audit.record(admin.uid, 'run-budget', { target: run.id, result: String(limit) });
}), { fresh: true });

const timeline = route('GET', talking(async ({ req }) => {
    const q = query(req);
    let run = await runs.get(runId(q.get('id')));
    const since = q.get('since');
    if (since && Number.isNaN(Date.parse(since))) throw refuse(400, 'bad_input', 'Data inválida. Recarrega a página.');
    if (!run.session) return { run: shown(await runs.sync(client(), run.id)), events: [], since: null, more: false };

    const page = await client().beta.sessions.events.list(run.session, {
        order: 'asc', limit: EVENTS, types: events.TYPES, ...(since && { 'created_at[gte]': new Date(since).toISOString() }),
    }, READ);
    const changed = page.data.some(e => /^session\.status_(idle|terminated)$/.test(e.type));
    if (!runs.ENDED.includes(run.status) && (changed || Date.now() - (run.syncedAt || 0) > SYNC_EVERY_MS)) run = await runs.sync(client(), run.id);
    const dated = page.data.filter(e => e.processed_at);
    return {
        run: shown(run), events: page.data.map(events.describe).filter(Boolean),
        since: dated.length ? dated.at(-1).processed_at : since, more: page.hasNextPage(),
    };
}));

/** What a picture is, by its first bytes: the name is the agent's word for it. */
function pictureType(bytes) {
    if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
    if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

const file = route('GET', talking(async ({ req, res }) => {
    const q = query(req);
    const run = await runs.get(runId(q.get('id')));
    const name = text(q.get('name'), 200, 'Ficheiro', { required: true });
    const files = run.files || [];
    // The report may name it with its folder and the list without it.
    const base = (path) => path.slice(path.lastIndexOf('/') + 1);
    const found = files.find(f => f.name === name) || files.find(f => base(f.name) === base(name));
    if (!found) throw refuse(404, 'no_file', 'Este ficheiro não está entre os que o agente deixou.');
    if (found.size > FILE_MAX) throw refuse(413, 'too_large', 'Este ficheiro tem mais de 4 MB. Abre a sessão na Claude Console para o veres.');
    const bytes = await runs.download(client(), found);
    if (bytes.length > FILE_MAX) throw refuse(413, 'too_large', 'Este ficheiro tem mais de 4 MB. Abre a sessão na Claude Console para o veres.');

    const picture = pictureType(bytes);
    // Never as a page: whatever is not a picture is plain text to download.
    res.setHeader('Content-Type', picture || 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `${picture ? 'inline' : 'attachment'}; filename="${base(found.name).replace(/[^A-Za-z0-9_.-]/g, '_') || 'ficheiro'}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.statusCode = 200;
    res.end(bytes);
}));

module.exports = {
    runs: list, run: detail, 'run-context': preview, 'run-events': timeline, 'run-file': file,
    'run-start': start, 'run-stop': stop, 'run-sync': collect, 'run-budget': raise,
};
