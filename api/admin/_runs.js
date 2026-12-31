/* ============================================================
   Runs of the Scout

     GET  runs?before=<id>             → { rows, next, areas, paused, ready }
     GET  run?id=                      → { run, suspicions }
     GET  run-steps?id=&after=<step>   → { run, steps }
     GET  run-file?id=&name=           → the file
     POST run-context { mode, area, notes, reports } → { area, text }
                      exactly what would be sent; nothing is started
     POST run-start   { mode, area, notes, key } → { id }
     POST run-stop    { id }           → { run }
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { route, query, refuse } = require('./_lib/guard.js');
const { oneOf, text, match } = require('./_lib/input.js');
const { ID } = require('./_lib/pages.js');
const audit = require('./_lib/audit.js');
const settings = require('./_lib/settings.js');
const claude = require('./_lib/claude.js');
const context = require('./_lib/context.js');
const runs = require('./_lib/runs.js');
const { AREAS } = require('./_agents/areas.js');
const { MODES } = require('./_agents/scout.js');

const AREA_IDS = [...AREAS.map(a => a.id), 'auto'];

const runId = (value) => match(value, ID, 'O identificador da execução');
/** A run as the page may see it. */
const shown = ({ claim, by, collectingAt, files, ...run }) => ({
    ...run, files: Object.values(files || {}), ended: runs.ENDED.includes(run.status), quiet: runs.isQuiet(run),
});

const list = route('GET', async ({ req }) => {
    const before = query(req).get('before');
    if (before) runId(before);
    // Finishes any that was cut short. A failure here only means old news.
    else await Promise.all((await runs.open()).map(({ id }) => runs.current(id).catch(err => console.error('[admin] run:', id, err.message))));
    const [{ rows, next }, { paused }, seen] = await Promise.all([runs.page(before), settings.load(), runs.areas()]);
    return { rows: rows.map(shown), next, paused, ready: claude.isReady(), areas: AREAS.map(({ id, name }) => ({ id, name, ...seen[id] })) };
});

const detail = route('GET', async ({ req }) => {
    const id = runId(query(req).get('id'));
    const [run, suspicions] = await Promise.all([runs.get(id), rtdb.get(`coach/_admin/suspicions/${id}`)]);
    return { run: shown(run), suspicions: suspicions || [] };
});

const timeline = route('GET', async ({ req }) => {
    const q = query(req);
    const id = runId(q.get('id'));
    const last = q.get('after') && match(q.get('after'), ID, 'O passo');
    // The run first: if it has ended, no step comes after the ones read here.
    const run = await runs.current(id);
    const steps = await runs.steps(id, last);
    return { run: shown(run), steps: steps.map(step => ({ id: step.id, at: Number(step.id.split('-')[0]), text: step.text })) };
});

const preview = route('POST', async ({ body }) => {
    const mode = oneOf(body.mode, MODES, 'Modo');
    const asked = oneOf(body.area, AREA_IDS, 'Área');
    const notes = text(body.notes, 2000, 'Notas');
    const area = asked === 'auto' ? await runs.pickArea(mode) : asked;
    const { visitorReports } = await settings.load();
    return { area, text: await context.build({ mode, area, notes }, visitorReports || body.reports === true) };
});

const start = route('POST', async ({ body, admin }) => {
    const id = await runs.start({
        mode: oneOf(body.mode, MODES, 'Modo'),
        area: oneOf(body.area, AREA_IDS, 'Área'),
        notes: text(body.notes, 2000, 'Notas'),
        key: match(body.key, /^[A-Za-z0-9-]{16,64}$/, 'O pedido'),
    }, admin.uid);
    await audit.record(admin.uid, 'run-start', { target: id });
    return { id };
});

const stop = route('POST', async ({ body, admin }) => {
    const { id, status } = await runs.current(runId(body.id));
    if (runs.ENDED.includes(status)) throw refuse(409, 'ended', 'Esta execução já acabou.');
    const run = await runs.finish(id, 'stopped');
    await audit.record(admin.uid, 'run-stop', { target: id, result: run.status });
    return { run: shown(run) };
});

/** What a picture is, by its first bytes: the name is the agent's word for it. */
function pictureType(bytes) {
    if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
    if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

const file = route('GET', async ({ req, res }) => {
    const q = query(req);
    const run = await runs.get(runId(q.get('id')));
    const name = text(q.get('name'), 200, 'Ficheiro', { required: true });
    const bytes = await runs.readFile(run, name);
    if (!bytes) throw refuse(404, 'no_file', 'Este ficheiro não está entre os que o agente deixou.');

    const picture = pictureType(bytes);
    // Never as a page: whatever is not a picture is plain text to download.
    res.setHeader('Content-Type', picture || 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `${picture ? 'inline' : 'attachment'}; filename="${name.slice(name.lastIndexOf('/') + 1).replace(/[^A-Za-z0-9_.-]/g, '_') || 'ficheiro'}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.statusCode = 200;
    res.end(bytes);
});

module.exports = {
    runs: list, run: detail, 'run-steps': timeline, 'run-file': file,
    'run-context': preview, 'run-start': start, 'run-stop': stop,
};
