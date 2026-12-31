/* ============================================================
   Admin panel — runs of the Scout
   ------------------------------------------------------------
     coach/_admin/runs/<id>          the run: what was asked, how it is going, what came out
     coach/_admin/suspicions/<id>    what it suspected and could not prove
     coach/_admin/areas/<area>       { bugs, features }: when each was last looked at

   sync() is the only thing that moves a run forward. The page, the
   webhook and the "Recolher" button all call it, at the same time if it
   so happens: it can run any number of times and the result is the same.

   States: reserved, running, waiting, collecting, and the four it can end
   in: done, partial (cut short, with a report), stopped (cut short, with
   nothing) and failed.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { explain, mayHaveWorked, READ, WRITE, FILES_BETA } = require('./anthropic.js');
const { newId, newest } = require('./pages.js');
const settings = require('./settings.js');
const ledger = require('./ledger.js');
const context = require('./context.js');
const items = require('./items.js');
const setup = require('./setup.js');
const report = require('../_report-schema.js');
const { AREAS } = require('../_agents/areas.js');
const { outcome } = require('../_agents/scout.js');

const ROOT = 'coach/_admin/runs';
const REPOSITORY = 'https://github.com/MartimC1409/CubingHQ';
const ENDED = ['done', 'partial', 'stopped', 'failed'];
// The function itself is stopped after 60 s, so nobody is still at it.
const COLLECTING_MS = 75 * 1000;
// A session that was asked for this long ago and cannot be found was never made.
const LOST_MS = 5 * 60 * 1000;
const FILE_TRIES = 3;
const timing = { fileWait: 1500 };   // the tests do not wait
const STATUS_EVENTS = ['session.status_idle', 'session.status_running', 'session.status_terminated', 'session.error', 'span.outcome_evaluation_end'];

const path = (id) => `${ROOT}/${id}`;
const save = (id, change) => rtdb.patch(path(id), change);
const wait = (ms) => new Promise(done => setTimeout(done, ms));

async function get(id) {
    const row = await rtdb.get(path(id));
    if (!row) throw refuse(404, 'no_run', 'Essa execução não existe.');
    return { id, ...row };
}

/** A page of runs, newest first, without what only the detail shows. */
async function page(before) {
    const { rows, next } = await newest(ROOT, before);
    return { rows: rows.map(({ coverage, refused, cut, files, notes, key, claim, ...row }) => row), next };
}

const areas = async () => (await rtdb.get('coach/_admin/areas')) || {};

/** The area left alone the longest, for what is being asked, that nobody is on right now. */
async function pickArea(mode) {
    const [seen, { open }] = await Promise.all([areas(), ledger.summary(0)]);
    const busy = new Set(open.map(r => r.area));
    const last = (area) => {
        const { bugs = 0, features = 0 } = seen[area.id] || {};
        return mode === 'both' ? Math.min(bugs, features) : { bugs, features }[mode];
    };
    return AREAS.filter(area => !busy.has(area.id)).sort((a, b) => last(a) - last(b))[0].id;
}

/* ---- starting --------------------------------------------------------- */

/** The session made for a run, looked up by the name we gave it. */
async function findSession(client, run) {
    const since = new Date(run.at - 60 * 1000).toISOString();
    for await (const session of client.beta.sessions.list({ 'created_at[gte]': since, limit: 100 }, READ)) {
        if (session.metadata && session.metadata.run === run.id) return session;
    }
    return null;
}

const budget = (cents) => ({ type: 'limit', max_list_cost: { amount: String(cents), currency: 'USD' } });

const request = (run, ready, text) => ({
    agent: { type: 'agent_with_overrides', id: ready.scout.id, version: ready.scout.version, model: { id: run.model, effort: run.effort } },
    environment_id: ready[machineFor(run.mode)].id,
    title: `Scout: ${run.mode} em ${run.area}`,
    metadata: { kind: 'scout', run: run.id, mode: run.mode, area: run.area },
    // Public, so it is cloned without any token: the agent cannot push.
    resources: [{ type: 'github_repository', url: REPOSITORY, mount_path: '/workspace/cubinghq', checkout: { type: 'branch', name: 'main' } }],
    budget: budget(run.limit),
    initial_events: [
        { type: 'user.message', content: [{ type: 'text', text }] },
        outcome(run.mode, AREAS.find(a => a.id === run.area).name),
    ],
});
const machineFor = (mode) => (mode === 'bugs' ? 'dev' : 'research');

/** Refuses while the agent at Anthropic is not the one this code expects: its report would not fit. */
async function requireReady(current, mode) {
    const ready = await setup.state(current);
    const states = [ready.scout.state, ready[machineFor(mode)].state];
    if (states.includes('missing')) throw refuse(409, 'not_set_up', 'Falta criar o agente. Abre as Definições e carrega em “Configurar agentes”.');
    if (states.includes('outdated')) throw refuse(409, 'outdated', 'Há uma versão nova das instruções do agente. Abre as Definições e carrega em “Atualizar agentes”.');
    return ready;
}

function requireRunning({ paused }) {
    if (paused) throw refuse(409, 'paused', 'Os agentes estão em pausa. Tira a pausa nas Definições para lançar uma execução.');
}

/**
 * Starts a run.
 * @param ask  {mode, area, model, effort, limit, notes, key}, already checked;
 *             `key` is the same for two clicks on the same button
 * @returns the id of the run
 */
async function start(client, ask, uid) {
    const current = await settings.load();
    requireRunning(current);
    const ready = await requireReady(current, ask.mode);
    const area = ask.area === 'auto' ? await pickArea(ask.mode) : ask.area;

    const id = newId();
    const row = { ...ask, area, kind: 'scout', at: Number(id.split('-')[0]), by: uid, status: 'reserved' };
    const run = { id, ...row };
    // Before the money: whatever happens next, sync() can find it and tidy up.
    await rtdb.set(path(id), row);
    let taken;
    try { taken = await ledger.reserve(id, run, current.limitMonth); } finally {
        if (taken !== id) await rtdb.del(path(id));
    }
    if (taken !== id) return taken;

    const giveUp = async (err) => {
        await ledger.release(run);
        await save(id, { status: 'failed', endedAt: Date.now(), error: err.message });
        throw err;
    };
    let text;
    try { text = await context.build(run, current.visitorReports); } catch (err) { return giveUp(err); }

    let session;
    try {
        session = await client.beta.sessions.create(request(run, ready, text), WRITE);
    } catch (err) {
        if (!mayHaveWorked(err)) return giveUp(explain(err));
        // No answer is not a no. The room stays taken until sync() finds out.
        session = await findSession(client, run).catch(() => null);
        if (!session) {
            await save(id, { error: 'A Anthropic não respondeu a tempo. O painel ainda está a confirmar se a execução arrancou.' });
            return id;
        }
    }
    await save(id, { status: 'running', session: session.id, error: null });
    // Somebody may have pulled the switch while the session was being made.
    if ((await settings.load()).paused) await stop(client, { ...run, status: 'running', session: session.id });
    return id;
}

/* ---- stopping and going on ---------------------------------------------- */

async function stop(client, run) {
    if (ENDED.includes(run.status)) throw refuse(409, 'ended', 'Esta execução já acabou.');
    if (!run.session) throw refuse(409, 'no_session', 'Esta execução ainda está a arrancar. Tenta outra vez daqui a um minuto.');
    // Written first: the end it leads to looks like any other end.
    await save(run.id, { stopAsked: Date.now() });
    await client.beta.sessions.events.send(run.session, { events: [{ type: 'user.interrupt' }] }, WRITE);
}

/** Interrupts whatever is running. @returns the ids it could not reach */
async function stopAll(client) {
    const { open } = await ledger.summary(0);
    const results = await Promise.all(open.map(async ({ id }) => {
        try { await stop(client, await get(id)); return null; } catch (err) { return err.code === 'ended' ? null : id; }
    }));
    return results.filter(Boolean);
}

/** Gives a run that hit its limit a higher one; it goes on by itself. */
async function raise(client, run, limit) {
    if (!ENDED.includes(run.status) || run.stopReason !== 'budget_reached') throw refuse(409, 'not_at_limit', 'Só se pode aumentar o limite de uma execução que parou por ter chegado ao limite.');
    const { list_cost: cost } = (await client.beta.sessions.retrieve(run.session, {}, READ)).usage;
    const spent = Math.max(cents(cost), run.cost || 0);
    // The figure is rounded, and a few cents more would stop it at the next step.
    if (limit < spent + 50) throw refuse(400, 'too_low', `O novo limite tem de ser de pelo menos ${settings.dollars(spent + 50)}: já foram gastos ${settings.dollars(spent)}.`);
    const current = await settings.load();
    requireRunning(current);
    await ledger.settle(run, { spent, open: false });
    await ledger.raise(run, limit, current.limitMonth);
    const before = { status: run.status, limit: run.limit, stopReason: run.stopReason, resumedAt: run.resumedAt || null, endedAt: run.endedAt };
    // Before asking: what ended earlier than this no longer counts as the end.
    await save(run.id, { status: 'running', limit, stopReason: null, stopAsked: null, endedAt: null, resumedAt: Date.now() });
    try {
        await client.beta.sessions.update(run.session, { budget: budget(limit) }, WRITE);
    } catch (err) {
        const now = mayHaveWorked(err) && await client.beta.sessions.retrieve(run.session, {}, READ).catch(() => null);
        if (now && now.budget && Number(now.budget.max_list_cost.amount) === limit) return;
        if (!now && mayHaveWorked(err)) throw explain(err);   // unknown: it stays open and sync() will tell
        await save(run.id, before);
        await ledger.settle(run, { spent, open: false });
        throw explain(err);
    }
}

/* ---- finding out how it is going -------------------------------------- */

const cents = (money) => { const n = Math.ceil(Number(money && money.amount)); return Number.isFinite(n) && n > 0 ? n : 0; };

/** How a session stands: null while it works, or why it is no longer. */
function endingOf(session, events, run) {
    if (session.status === 'terminated') return 'terminated';
    if (session.status !== 'idle') return null;
    const last = events.find(e => e.type === 'session.status_idle');
    // Idle with nothing new to show for it: it has not begun, or has not gone
    // on yet. Not for ever, or it would keep its room in the month.
    const asked = run.resumedAt || run.at;
    if ((!last || new Date(last.processed_at).getTime() < asked) && Date.now() - asked < LOST_MS) return null;
    return (last && last.stop_reason && last.stop_reason.type) || 'end_turn';
}

/** The files the agent left, newest first. They can take seconds to show up after it ends. */
async function outputs(client, run) {
    for (let i = 1; ; i++) {
        const files = [];
        for await (const f of client.beta.files.list({ scope_id: run.session, limit: 100, betas: [FILES_BETA] }, READ)) {
            if (f.downloadable) files.push({ id: f.id, name: String(f.filename).replace(/^\/?(mnt\/session\/outputs\/)?/, '').slice(0, 200), size: f.size_bytes, at: f.created_at });
        }
        files.sort((a, b) => (a.at < b.at ? 1 : -1));
        if (files.some(f => f.name === 'report.json') || i === FILE_TRIES) return files.slice(0, 200);
        await wait(timing.fileWait);
    }
}

const download = async (client, file) => Buffer.from(await (await client.beta.files.download(file.id, {}, READ)).arrayBuffer());

/** Reads the report and puts everything in it in its place. */
async function keepReport(client, run, file) {
    if (file.size > report.MAX.bytes) throw new report.BadReport('O relatório tem mais de 2 MB.');
    const { report: found, refused, cut } = report.check((await download(client, file)).toString('utf8'), run);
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

/** What a run is called once it is over. */
function verdict(ending, run, hasReport) {
    const cutShort = run.stopAsked || ending === 'budget_reached';
    if (hasReport) return cutShort || ending !== 'end_turn' ? 'partial' : 'done';
    return cutShort ? 'stopped' : 'failed';
}
const WHY = {
    retries_exhausted: 'O modelo não respondeu depois de várias tentativas.',
    refusal: 'O modelo recusou continuar por motivos de segurança.',
    terminated: 'A sessão terminou com um erro na Anthropic.',
};

async function collect(client, { id, status: before }, session, ending, events) {
    // One at a time. Who comes second finds it done, or done soon.
    const claim = crypto.randomUUID();
    const row = await rtdb.transact(path(id), (now) => (!now || (now.status === 'collecting' && now.collectingAt > Date.now() - COLLECTING_MS)
        ? undefined : { ...now, status: 'collecting', collectingAt: Date.now(), claim }));
    if (!row || row.claim !== claim) return;
    const run = { id, ...row };
    const putBack = () => save(id, { status: before, collectingAt: null });

    const cost = cents(session.usage && session.usage.list_cost);
    const graded = (session.outcome_evaluations || []).at(-1);
    const result = {
        cost, stopReason: ending, collectingAt: null, claim: null, syncedAt: Date.now(), error: null,
        activeSeconds: Math.round((session.usage && session.usage.active_seconds) || (session.stats && session.stats.active_seconds) || 0),
        endedAt: run.endedAt || Date.now(),
        grade: graded ? { result: String(graded.result).slice(0, 40), explanation: String(graded.explanation || '').slice(0, 2000) } : null,
    };
    let hasReport = false;
    try {
        const files = await outputs(client, run);
        result.files = files.map(({ id, name, size }) => ({ id, name, size }));
        const file = files.find(f => f.name === 'report.json');
        if (file) {
            Object.assign(result, await keepReport(client, run, file));
            hasReport = true;
        } else if (run.counts) {
            // Collected before, and the files are gone since: what we have stands.
            return putBack();
        } else {
            const broke = events.find(e => e.type === 'session.error');
            result.error = WHY[ending] || (!run.stopAsked && ending === 'end_turn' ? 'O agente acabou sem deixar relatório.' : null);
            result.detail = broke ? String((broke.error && broke.error.message) || '').slice(0, 500) : null;
        }
    } catch (err) {
        if (!(err instanceof report.BadReport)) {
            // Left as it was, for the next one to try.
            await putBack();
            throw err;
        }
        result.error = `${err.message} Podes transferi-lo na lista de ficheiros.`;
    }
    result.status = result.error ? 'failed' : verdict(ending, run, hasReport);
    await ledger.settle(run, { spent: cost, open: false });
    // Only a whole pass counts as having looked at the area.
    if (result.status === 'done') {
        const seen = run.mode === 'both' ? { bugs: run.at, features: run.at } : { [run.mode]: run.at };
        await rtdb.patch(`coach/_admin/areas/${run.area}`, seen);
    }
    // Last: until this is written, somebody will come and do it all again.
    await save(run.id, result);
}

/**
 * Brings a run up to date with its session, and collects it if it ended.
 * @param again  also when it was already collected ("Recolher")
 * @returns the run as it stands
 */
async function sync(client, id, { again = false } = {}) {
    const run = await get(id);
    if (ENDED.includes(run.status) && !(again && run.session)) return run;

    if (!run.session) {
        const session = await findSession(client, run);
        if (session) {
            run.session = session.id;
            run.status = 'running';
            await save(id, { status: 'running', session: session.id, error: null });
        } else if (Date.now() - run.at > LOST_MS) {
            await ledger.release(run);
            await save(id, { status: 'failed', endedAt: Date.now(), error: 'A execução não chegou a arrancar e não gastou nada. Lança-a outra vez.' });
            return get(id);
        } else return run;
    }

    const [session, recent] = await Promise.all([
        client.beta.sessions.retrieve(run.session, {}, READ),
        client.beta.sessions.events.list(run.session, { order: 'desc', limit: 20, types: STATUS_EVENTS }, READ),
    ]);
    const events = recent.data;
    const ending = endingOf(session, events, run);
    if (ending && ending !== 'requires_action') {
        await collect(client, run, session, ending, events);
        return get(id);
    }
    // Being collected by somebody else, or over and only looked at again.
    if (run.status === 'collecting' || ENDED.includes(run.status)) return run;
    const spent = cents(session.usage && session.usage.list_cost);
    await save(id, {
        status: ending ? 'waiting' : 'running', cost: spent, syncedAt: Date.now(),
        activeSeconds: Math.round((session.usage && session.usage.active_seconds) || 0),
    });
    await ledger.settle(run, { spent, open: true });
    return get(id);
}

/** For whoever has only the session: the run it belongs to, or null. */
async function idOfSession(client, sessionId) {
    const { metadata } = await client.beta.sessions.retrieve(sessionId, {}, READ);
    return (metadata && metadata.kind === 'scout' && metadata.run) || null;
}

module.exports = { start, stop, stopAll, raise, sync, get, page, areas, pickArea, download, idOfSession, ENDED, timing };
