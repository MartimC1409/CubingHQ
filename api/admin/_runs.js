/* ============================================================
   Runs of the agents

     GET  runs?before=<id>             → { rows, next, areas, whole, paused, ready, max }
     GET  run?id=                      → { run, suspicions }
     GET  run-steps?id=&after=<step>   → { run, steps, term }
     GET  run-file?id=&name=           → the file
     GET  run-screen?id=&at=           → what its browser last showed
     GET  live                         → { runs, feed, waiting, … }: everything that is
                      going on, and how many proposals wait for the owner
     POST run-context { agent, area, notes, item, reports } → { area, text }
                      exactly what would be sent; nothing is started
     POST run-attach  { key, name, data } → { ok }: a file for the run that run-start
                      will begin with the same key, in base64
     POST run-start   { agent, area, notes, item, files, key } → { id }
     POST run-stop    { id }           → { run }
     POST run-resume  { id }           → { run }: in a new session, without waiting
                      for the usage to come back or because the agent went quiet
   `item` is { kind: bug | idea, id }, what the change is about, or
   { kind: bugs } for all the bugs there are to fix, and `files`
   the names of those that go with the request.
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { route, query, refuse } = require('./_lib/guard.js');
const { oneOf, text, match, bad } = require('./_lib/input.js');
const { ID } = require('./_lib/pages.js');
const audit = require('./_lib/audit.js');
const settings = require('./_lib/settings.js');
const claude = require('./_lib/claude.js');
const context = require('./_lib/context.js');
const runs = require('./_lib/runs.js');
const agents = require('./_lib/team.js');
const attachments = require('./_lib/attachments.js');
const changes = require('./_lib/changes.js');
const feed = require('./_lib/feed.js');
const github = require('./_lib/github.js');
const { AREAS, WHOLE, placesFor } = require('./_agents/areas.js');
const { KEY } = require('./_report-schema.js');

const runId = (value) => match(value, ID, 'O identificador da execução');
/** A run as the page may see it. */
const shown = (run) => {
    const { claim, by, turn, waits, collectingAt, files, attached, ...rest } = run;
    return { ...rest, files: Object.values(files || {}), attached: (attached || []).map(({ name, size }) => ({ name, size })), ended: runs.ENDED.includes(run.status), quiet: runs.isQuiet(run) };
};
const places = (seen) => AREAS.map(({ id, name }) => ({ id, name, ...(seen || {})[id] }));

const list = route('GET', async ({ req }) => {
    const before = query(req).get('before');
    if (before) runId(before);
    // Finishes any that was cut short. A failure here only means old news.
    else await Promise.all((await runs.open()).map(({ id }) => runs.current(id).catch(err => console.error('[admin] run:', id, err.message))));
    const [{ rows, next }, { paused }, seen] = await Promise.all([runs.page(before), settings.load(), runs.areas()]);
    return { rows: rows.map(shown), next, paused, ready: claude.isReady(), canChange: github.isReady(), max: runs.MAX_OPEN, areas: places(seen), whole: seen[WHOLE.id] || {} };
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
    const [steps, term] = await Promise.all([runs.steps(id, last), runs.term(id)]);
    return { run: shown(run), steps: steps.map(told), term };
});
const told = (step) => ({ id: step.id, at: Number(step.id.split('-')[0]), text: step.text });

/** Everything the page follows while it is open, in one answer: asked every few seconds. */
const live = route('GET', async () => {
    // Somebody is looking, and that will do if the alarm did not ring.
    if ((await runs.open()).some(runs.isDue)) await runs.wake();
    const [open, { paused }, { rows: news }, { rows: proposals }] = await Promise.all([runs.open(), settings.load(), feed.page(), changes.page()]);
    const going = await Promise.all(open.map(async ({ id }) => {
        const [run, steps, term] = await Promise.all([runs.current(id), runs.lastSteps(id), runs.term(id)]);
        const { coverage, refused, cut, notes, mission, attached, ...brief } = shown(run);
        return { ...brief, last: steps.map(told), term };
    }));
    return { runs: going.sort((a, b) => b.at - a.at), feed: news.slice(0, 15), waiting: proposals.filter(c => ['pending', 'answer'].includes(c.status)).length, paused, ready: claude.isReady(), areas: places() };
});

/** What the form asks for, with what the agent brings of its own. */
async function asked(body) {
    const agent = await agents.get(text(body.agent, 40, 'O agente', { required: true }));
    const change = agent.work === 'change';
    const item = body.item == null ? null : body.item.kind === 'bugs' ? { kind: 'bugs' } : { kind: oneOf((body.item || {}).kind, ['bug', 'idea'], 'O pedido'), id: match((body.item || {}).id, KEY, 'O pedido') };
    if (item && !change) throw bad('Este agente não muda o site.');
    const notes = text(body.notes, 2000, 'Notas');
    if (change && !item && !notes && !agent.mission) throw bad('Diz o que queres que o agente faça.');
    return {
        mode: agent.work, agent: { id: agent.id, name: agent.name, tone: agent.tone }, mission: agent.mission || null, notes, item,
        area: item ? WHOLE.id : oneOf(body.area, placesFor(agent.work), 'Área'),
    };
}

const preview = route('POST', async ({ body }) => {
    const ask = await asked(body);
    const area = ask.area === 'auto' ? await runs.pickArea(ask.mode) : ask.area;
    const { visitorReports } = await settings.load(), attached = attachments.names(body.files).map(name => ({ name }));
    return { area, text: await context.build({ ...ask, area, attached }, visitorReports || body.reports === true) };
});

const keyOf = (body) => match(body.key, /^[A-Za-z0-9-]{16,64}$/, 'O pedido');

const attach = route('POST', async ({ body }) => {
    await attachments.keep(keyOf(body), body);
});

const start = route('POST', async ({ body, admin }) => {
    const key = keyOf(body), ask = await asked(body);
    const id = await runs.start({ ...ask, key, attached: await attachments.pick(key, attachments.names(body.files)) }, admin.uid);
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

const resume = route('POST', async ({ body, admin }) => {
    const run = await runs.current(runId(body.id));
    if (runs.ENDED.includes(run.status)) throw refuse(409, 'ended', 'Esta execução já acabou.');
    if (run.status !== 'waiting' && !runs.isQuiet(run)) throw refuse(409, 'working', 'Este agente já está a trabalhar.');
    const now = await runs.resume(run.id, true);
    await audit.record(admin.uid, 'run-resume', { target: run.id, result: now.status });
    return { run: shown(now) };
});

/** Bytes an agent sent, to be shown or kept but never opened as a page. */
function sendBytes(res, bytes, name) {
    const picture = runs.pictureType(bytes);
    // Never as a page: whatever is not a picture is plain text to download.
    res.setHeader('Content-Type', picture || 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `${picture ? 'inline' : 'attachment'}; filename="${name.slice(name.lastIndexOf('/') + 1).replace(/[^A-Za-z0-9_.-]/g, '_') || 'ficheiro'}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.statusCode = 200;
    res.end(bytes);
}

const file = route('GET', async ({ req, res }) => {
    const q = query(req);
    const run = await runs.get(runId(q.get('id')));
    const name = text(q.get('name'), 200, 'Ficheiro', { required: true });
    const bytes = await runs.readFile(run, name);
    if (!bytes) throw refuse(404, 'no_file', 'Este ficheiro não está entre os que o agente deixou.');
    sendBytes(res, bytes, name);
});

const screen = route('GET', async ({ req, res }) => {
    const bytes = await runs.screen(runId(query(req).get('id')));
    if (!bytes) throw refuse(404, 'no_screen', 'Este agente ainda não abriu o browser.');
    sendBytes(res, bytes, 'ecra');
});

module.exports = {
    runs: list, run: detail, 'run-steps': timeline, 'run-file': file, 'run-screen': screen, live,
    'run-context': preview, 'run-attach': attach, 'run-start': start, 'run-stop': stop, 'run-resume': resume,
};
