/* ============================================================
   Admin panel — runs of the agents
   ------------------------------------------------------------
     coach/_admin/runs/<id>          the run: what was asked, how it is going, what came out
     coach/_admin/open/<id>          { key, area, about }: the ones that have not ended
     coach/_admin/steps/<id>/<step>  what the agent said it was doing
     coach/_admin/files/<id>/<file>  its proofs, in base64
     coach/_admin/drafts/<id>        its report or its change so far, already checked, as text
     coach/_admin/suspicions/<id>    what it suspected and could not prove
     coach/_admin/areas/<area>       { bugs, features }: when each was last looked at,
                                     `site` being a look at all of it
     coach/_admin/screens/<id>       the last picture of its browser, in base64
     coach/_admin/terms/<id>         the end of what its last command wrote

   The panel starts the agent and from then on only listens: the agent
   says what it is doing, sends its report as it grows and ends by
   delivering it. Until then nothing it reported is among the bugs and
   ideas. Ending a run puts it there, and can be done again from the start
   if it was cut short: the result is the same.

   A run in the mode "change" does not report: it hands in a change to the
   site, which waits for the owner (changes.js). It may be about a bug or
   an idea, which is in progress while it lasts.

   States: starting, running, collecting, and the four it can end in:
   done, partial (ended by the owner, with a report), stopped (the same,
   with nothing) and failed (it never started).
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { sessionSecret } = require('./config.js');
const { newId, newest, latest, after, ID } = require('./pages.js');
const claude = require('./claude.js');
const github = require('./github.js');
const settings = require('./settings.js');
const context = require('./context.js');
const items = require('./items.js');
const changes = require('./changes.js');
const feed = require('./feed.js');
const schema = require('../_report-schema.js');
const { AREAS, WHOLE, nameOf } = require('../_agents/areas.js');

const ROOT = 'coach/_admin/runs';
const OPEN = 'coach/_admin/open';
const ENDED = ['done', 'partial', 'stopped', 'failed'];
const MAX_OPEN = 4;
const MAX_STEPS = 300;
const MAX_FILES = { count: 40, each: 1.5 * 1024 * 1024, total: 8 * 1024 * 1024 };
const MAX_SCREEN = 400 * 1024;
const MINUTE = 60 * 1000;
// The function itself is stopped after 60 s, so nobody is still at it.
const COLLECTING_MS = 75 * 1000;
// Long enough to wait for the plan's limits to come back.
const CODE_MS = 48 * 60 * MINUTE;
const QUIET_MS = { starting: 15 * MINUTE, running: 120 * MINUTE };

const path = (id) => `${ROOT}/${id}`;
const save = (id, change) => rtdb.patch(path(id), change);

async function get(id) {
    const row = await rtdb.get(path(id));
    if (!row) throw refuse(404, 'no_run', 'Essa execução não existe.');
    return { id, ...row };
}

/** A page of runs, newest first, without what only the detail shows. */
async function page(before) {
    const { rows, next } = await newest(ROOT, before);
    return { rows: rows.map(({ coverage, refused, cut, files, notes, mission, ...row }) => row), next };
}

const areas = async () => (await rtdb.get('coach/_admin/areas')) || {};
const steps = (id, last) => after(`coach/_admin/steps/${id}`, last);
const lastSteps = (id) => latest(`coach/_admin/steps/${id}`, 8);
/** No news for longer than the work should take. Nothing is done about it: the owner decides. */
const isQuiet = (run) => run.status in QUIET_MS && Date.now() - (run.seenAt || run.at) > QUIET_MS[run.status];

/** The runs that have not ended. One that did and is still listed was cut short right at its end. */
async function open() {
    const listed = Object.entries(await rtdb.get(OPEN) || {});
    const rows = await Promise.all(listed.map(async ([id, entry]) => ({ id, ...entry, run: await rtdb.get(path(id)) })));
    const over = rows.filter(({ run }) => !run || ENDED.includes(run.status));
    if (over.length) await rtdb.patch(OPEN, Object.fromEntries(over.map(({ id }) => [id, null])));
    return rows.filter(row => !over.includes(row)).map(({ id, run }) => ({ id, ...run }));
}

/** What a run is about, in a line. */
const titleOf = (run) => [run.agent ? run.agent.name : 'Agente', run.item ? run.item.title : nameOf(run.area)].join(' · ');

/** The area left alone the longest, for what is being asked, that nobody is on right now. */
async function pickArea(mode) {
    const [seen, going] = await Promise.all([areas(), open()]);
    const busy = new Set(going.map(r => r.area));
    const last = (area) => {
        const { bugs = 0, features = 0 } = seen[area.id] || {};
        return mode === 'both' ? Math.min(bugs, features) : { bugs, features }[mode];
    };
    return AREAS.filter(area => !busy.has(area.id)).sort((a, b) => last(a) - last(b))[0].id;
}

/** The bug or the idea a change is for, and the status to give it back if nothing comes of it. */
async function itemFor({ item, previous }) {
    const before = previous ? await changes.get(previous) : null;
    const asked = before ? before.item : item;
    if (!asked) return null;
    const now = await items.get(asked.kind, asked.id);
    if (!now) throw refuse(404, 'no_item', asked.kind === 'bug' ? 'Esse bug não existe.' : 'Essa ideia não existe.');
    if (!before && now.status === 'in_review') throw refuse(409, 'taken', 'Já há um pull request aberto para isto. Vê-o nas Alterações.');
    const was = before ? (before.status === 'open' ? 'in_review' : before.item.was) : now.status === 'in_progress' ? { bug: 'confirmed', idea: 'approved' }[asked.kind] : now.status;
    return { kind: asked.kind, id: asked.id, title: now.title, area: now.area || null, was, private: now.visibility === 'private' };
}

/* ---- the code the agent answers with ----------------------------------- */

const sign = (id) => crypto.createHmac('sha256', sessionSecret()).update(`cubinghq:agent-run:v1:${id}`).digest('base64url');
/** Good for one run and for nothing but hear(). It is not kept anywhere. */
const codeOf = (id) => `${id}.${sign(id)}`;

/** The run a code was made for, or null. */
function runOf(code) {
    const [id, given, ...rest] = String(code).split('.');
    if (!ID.test(id) || !given || rest.length) return null;
    const a = Buffer.from(given), b = Buffer.from(sign(id));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return Date.now() - Number(id.split('-')[0]) < CODE_MS ? id : null;
}

/* ---- starting --------------------------------------------------------- */

/**
 * Takes one of the places.
 * @returns the id it is under: another one when this same click already came
 */
async function reserve(id, { key, area, about }) {
    await open();   // drops the ones that ended
    let taken;
    await rtdb.transact(OPEN, (rows) => {
        const all = Object.entries(rows || {});
        const twin = all.find(([, r]) => r.key === key);
        taken = twin ? twin[0] : id;
        if (twin) return undefined;
        if (about && all.some(([, r]) => r.about === about)) throw refuse(409, 'taken', 'Já há um agente a tratar disto.');
        if (all.length >= MAX_OPEN) throw refuse(409, 'too_many', `Já há ${MAX_OPEN} execuções a decorrer. Espera que uma acabe ou para-a.`);
        return { ...rows, [id]: { key, area, about } };
    });
    return taken;
}

/**
 * Starts a run.
 * @param ask  {mode, area, notes, key, agent, mission, item, previous},
 *             already checked; `key` is the same for two clicks on the same
 *             button, `previous` is the proposal this one is to replace
 * @returns the id of the run
 */
async function start({ key, ...ask }, uid) {
    const { paused, visitorReports } = await settings.load();
    if (paused) throw refuse(409, 'paused', 'O agente está em pausa. Tira a pausa nas Definições para lançar uma execução.');
    if (!claude.isReady()) throw refuse(409, 'not_set_up', 'Falta ligar o agente ao Claude. Abre as Definições para veres como.');
    const same = Object.entries(await rtdb.get(OPEN) || {}).find(([, r]) => r.key === key);
    if (same) return same[0];
    const item = await itemFor(ask);
    if (ask.mode === 'change' && !github.isReady()) throw refuse(409, 'no_github', 'Falta ligar o painel ao GitHub, para onde vão as alterações. Abre as Definições para veres como.');
    const area = item ? item.area || WHOLE.id : ask.area === 'auto' ? await pickArea(ask.mode) : ask.area;

    const id = newId();
    const run = { ...ask, item, area, at: Number(id.split('-')[0]), by: uid, status: 'starting' };
    // Before asking Claude: once the agent is there it has to find its run.
    await rtdb.set(path(id), run);
    let taken;
    try { taken = await reserve(id, { key, area, about: item ? `${item.kind}:${item.id}` : null }); } finally {
        if (taken !== id) await rtdb.del(path(id));
    }
    if (taken !== id) return taken;
    if (item) await items.update(item.kind, item.id, { status: 'in_progress' });

    let session;
    try {
        session = await claude.fire(await context.build(run, visitorReports, codeOf(id)));
    } catch (err) {
        await save(id, { status: 'failed', endedAt: Date.now(), error: err.message });
        await rtdb.del(`${OPEN}/${id}`);
        await changes.release(run);
        throw err;
    }
    await feed.say('run-started', titleOf(run), `execucoes/${id}`);
    await save(id, session ? { session } : { error: 'O Claude não respondeu a tempo. Se o agente arrancou, dá notícias aqui dentro de minutos.' });
    // Somebody may have pulled the switch in the meantime.
    if ((await settings.load()).paused) await finish(id, 'stopped');
    return id;
}

/* ---- listening to the agent --------------------------------------------- */

const over = () => refuse(410, 'ended', 'O dono deu esta execução por terminada. Para aqui: não faças mais nada e não entregues mais nada.');

const fileId = (name) => crypto.createHash('sha1').update(name).digest('hex');

async function keepFile(id, { name, data }) {
    const clean = schema.safePath(name);
    if (!clean || !clean.startsWith('evidence/')) throw refuse(400, 'bad_file', 'As provas têm de estar na pasta evidence/, com nomes simples.');
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw refuse(400, 'bad_file', `${clean}: está vazio ou não veio em base64.`);
    const size = Buffer.byteLength(data, 'base64');
    if (size > MAX_FILES.each) throw refuse(413, 'too_large', `${clean}: tem mais de 1,5 MB.`);
    await rtdb.transact(`${path(id)}/files`, (files) => {
        const next = { ...files, [fileId(clean)]: { name: clean, size } };
        const all = Object.values(next);
        if (all.length > MAX_FILES.count || all.reduce((sum, f) => sum + f.size, 0) > MAX_FILES.total) {
            throw refuse(413, 'too_many_files', 'As provas de uma execução não podem passar de 40 ficheiros nem de 8 MB.');
        }
        return next;
    });
    await rtdb.set(`coach/_admin/files/${id}/${fileId(clean)}`, data);
}

/** The bytes of a proof, or null. */
async function readFile(run, name) {
    const id = fileId(schema.safePath(name) || '');
    if (!(run.files || {})[id]) return null;
    const data = await rtdb.get(`coach/_admin/files/${run.id}/${id}`);
    return data ? Buffer.from(data, 'base64') : null;
}

/** What a picture is, by its first bytes: the name is the agent's word for it. */
function pictureType(bytes) {
    if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
    if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}
function checkScreen({ data }) {
    const bytes = typeof data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(data) ? Buffer.from(data, 'base64') : Buffer.alloc(0);
    if (bytes.length > MAX_SCREEN || !pictureType(bytes)) throw refuse(400, 'bad_screen', 'O ecrã tem de ser uma imagem até 400 KB.');
}
/** The last thing its browser showed. */
async function screen(id) {
    const data = await rtdb.get(`coach/_admin/screens/${id}`);
    return data ? Buffer.from(data, 'base64') : null;
}
const term = (id) => rtdb.get(`coach/_admin/terms/${id}`);

/** What the agent hands in, checked, as it is kept until the end. */
async function examine(run, { report, change }) {
    if (run.mode === 'change') return changes.prepare(change);
    try { return schema.check(report, run); } catch (err) { throw err instanceof schema.BadReport ? refuse(422, 'bad_report', err.message) : err; }
}

/** What the agent's program needs to begin. */
async function welcome({ agent, item, previous }) {
    return { agent: agent ? agent.name : null, item: item ? item.id : null, previous: previous ? await changes.filesOf(previous) : null };
}

/** Whatever the agent has to say. @returns what it may need to know */
async function hear(id, { hello = false, step, session, file, report, change = null, screen: shot = null, term: written = null, final }) {
    for (const work of [report, change]) if (work !== null && typeof work !== 'string') throw refuse(400, 'bad_report', 'O trabalho tem de vir como texto.');
    if (final && report === null && change === null) throw refuse(400, 'no_report', 'Para acabar é preciso entregar o trabalho.');
    if (shot) checkScreen(shot);
    const run = await rtdb.transact(path(id), (row) => {
        if (!row || !(row.status in QUIET_MS)) return undefined;
        return {
            ...row, status: 'running', seenAt: Date.now(), error: null, session: row.session || session, steps: (row.steps || 0) + (step ? 1 : 0),
            ...(shot && { screenAt: Date.now(), screenTitle: shot.title || null }),
        };
    });
    if (!run) throw over();
    const ending = !(run.status in QUIET_MS);
    // The answer to the last delivery got lost and it is asking again.
    if (ending && !(final && run.ending === 'delivered')) throw over();
    const answer = { mode: run.mode, area: run.area, ...(hello && await welcome(run)) };
    if (final && !ending && (run.mode === 'change' ? change : report) === null) throw refuse(400, 'wrong_work', run.mode === 'change' ? 'Nesta execução entrega-se uma proposta de alteração.' : 'Nesta execução entrega-se um relatório.');

    if (step && run.steps <= MAX_STEPS) await rtdb.set(`coach/_admin/steps/${id}/${newId()}`, { text: step });
    if (file) await keepFile(id, file);
    if (shot) await rtdb.set(`coach/_admin/screens/${id}`, shot.data);
    if (written) await rtdb.set(`coach/_admin/terms/${id}`, { ...written, at: Date.now() });
    if ((run.mode === 'change' ? change : report) !== null && !ending) {
        const checked = await examine(run, { report, change });
        // As text: the database would drop the empty lists.
        await rtdb.set(`coach/_admin/drafts/${id}`, JSON.stringify(checked));
        Object.assign(answer, { refused: checked.refused, cut: checked.cut, warnings: checked.warnings });
    }
    if (final) {
        const { status } = await finish(id, 'delivered');
        if (!ENDED.includes(status)) throw refuse(503, 'busy', 'O painel ainda está a guardar o relatório. Tenta outra vez.');
    }
    return answer;
}

/* ---- ending -------------------------------------------------------------- */

/** Puts everything in a report in its place. */
async function keepReport(run, { report: found, refused, cut }) {
    const source = { id: run.id, at: run.at, commit: found.baseCommit };
    const tally = { new: 0, again: 0, returned: 0 };
    const [bugs, ideas] = await Promise.all([items.all('bug'), items.all('idea')]);
    for (const [kind, list, kept] of [['bug', found.bugs, bugs], ['idea', found.ideas, ideas]]) {
        const known = new Set([...Object.keys(kept), ...list.map(i => i.key)]);
        for (const result of await Promise.all(list.map(item => items.keep(kind, item, source, known)))) tally[result]++;
    }
    await rtdb.set(`coach/_admin/suspicions/${run.id}`, found.suspicions);
    return {
        summary: found.summary, coverage: found.coverage, commit: found.baseCommit, refused, cut,
        counts: { bugs: found.bugs.length, ideas: found.ideas.length, suspicions: found.suspicions.length, refused: refused.length, ...tally },
    };
}

/**
 * Ends a run with the report there is. Two at once do it once, and the
 * first reason stands.
 * @param how  'delivered' by the agent or 'stopped' by the owner
 * @returns the run as it is now: still collecting if somebody else is at it
 */
async function finish(id, how) {
    const claim = crypto.randomUUID();
    const row = await rtdb.transact(path(id), (now) => {
        if (!now || ENDED.includes(now.status) || (now.status === 'collecting' && now.collectingAt > Date.now() - COLLECTING_MS)) return undefined;
        return { ...now, status: 'collecting', collectingAt: Date.now(), ending: now.ending || how, claim };
    });
    if (!row || row.claim !== claim || row.status !== 'collecting') return get(id);
    const run = { id, ...row };

    const result = { endedAt: Date.now(), error: null, collectingAt: null, claim: null };
    try {
        const draft = await rtdb.get(`coach/_admin/drafts/${id}`);
        if (run.mode !== 'change') { if (draft) Object.assign(result, await keepReport(run, JSON.parse(draft))); }
        else if (draft) {
            const change = JSON.parse(draft);
            await changes.keep(run, change);
            Object.assign(result, { change: id, summary: change.summary, commit: change.baseCommit });
        } else await changes.release(run);
        result.status = run.ending === 'delivered' ? 'done' : draft ? 'partial' : 'stopped';
        // Only a whole pass counts as having looked at the area. One over all of the site
        // sees each area too lightly to count for it: automatic goes on as if there was none.
        if (result.status === 'done' && run.mode !== 'change') await rtdb.patch(`coach/_admin/areas/${run.area}`, run.mode === 'both' ? { bugs: run.at, features: run.at } : { [run.mode]: run.at });
        // From here on it is over; before this, somebody can do it all again.
        await save(id, result);
    } catch (err) {
        // Free at once for the next one to try. If this fails too, COLLECTING_MS does it.
        await save(id, { collectingAt: null }).catch(() => { });
        throw err;
    }
    await Promise.all([rtdb.del(`${OPEN}/${id}`), rtdb.del(`coach/_admin/drafts/${id}`)]);
    await feed.say(result.change ? 'change-ready' : result.status === 'done' ? 'run-done' : 'run-stopped', titleOf(run), result.change ? `alteracoes/${id}` : `execucoes/${id}`);
    return get(id);
}

/** Ends everything that has not ended. @returns the ids it could not */
async function stopAll() {
    const results = await Promise.all((await open()).map(({ id }) => finish(id, 'stopped').then(() => null, () => id)));
    return results.filter(Boolean);
}

/** A run, after finishing what was cut short half way through its end. */
async function current(id) {
    const run = await get(id);
    const abandoned = run.status === 'collecting' && !(run.collectingAt > Date.now() - COLLECTING_MS);
    return abandoned ? finish(id, run.ending) : run;
}

module.exports = { start, hear, finish, stopAll, current, get, open, page, areas, steps, lastSteps, screen, term, pictureType, pickArea, readFile, codeOf, runOf, isQuiet, ENDED, MAX_OPEN };
