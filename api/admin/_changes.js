/* ============================================================
   Changes to the site: proposals, pull requests, publications

     GET  changes?before=<id>            → { rows, next }
     GET  change?id=                     → { change, diffs }
     POST change-approve { id, confirmed } → { pr }
     POST changes-join   { ids, confirmed } → { pr, left }, one pull request for all
     POST change-reject  { id, reason }
     POST change-redo    { id, reason, key } → { run }
     GET  pulls                          → { rows, releases, expires }
     GET  pull?number=                   → { pull, files, change, release }
     POST pull-update    { number, sha }
     POST pull-fix       { number, sha, key } → { run }, an agent to make the tests
                                           pass in one of several proposals
     POST pulls-mend                     → { joined, redone }, how many of each
     POST pull-merge     { number, sha }     the password again
     POST pull-close     { number }
     POST pull-recheck   { number }      → { release }
     POST pull-revert    { number }      → { number }, a new pull request

   What each one means is in _lib/changes.js.
   ============================================================ */
'use strict';

const { route, query } = require('./_lib/guard.js');
const { text, match, whole, bad } = require('./_lib/input.js');
const { ID } = require('./_lib/pages.js');
const audit = require('./_lib/audit.js');
const feed = require('./_lib/feed.js');
const changes = require('./_lib/changes.js');
const github = require('./_lib/github.js');
const runs = require('./_lib/runs.js');
const agents = require('./_lib/team.js');

const changeId = (value) => match(value, ID, 'O identificador da proposta');
const pullNumber = (value) => whole(Number(value), 1, 1e7, 'O número do pull request não é válido.');
const commit = (value) => match(value, /^[0-9a-f]{40}$/, 'O commit');

/** Something the owner did to a pull request or to a proposal: done, and written down. */
const act = (name, does, options) => route('POST', async ({ body, admin }) => {
    const target = body.number == null ? changeId(body.id) : pullNumber(body.number);
    const answer = await does(target, body, admin);
    await audit.record(admin.uid, name, { target: String(target) });
    return answer;
}, options);

/** More do not fit in the list the owner says yes to. */
const TOGETHER = 30;
const joinAll = route('POST', async ({ body, admin }) => {
    if (!Array.isArray(body.ids) || body.ids.length > TOGETHER || new Set(body.ids).size !== body.ids.length || body.ids.length < 2) throw bad(`Escolhe entre 2 e ${TOGETHER} propostas.`);
    if (body.confirmed != null && typeof body.confirmed !== 'boolean') throw bad('Não percebi a confirmação.');
    const answer = await changes.approveAll(body.ids.map(changeId), body.confirmed === true);
    await audit.record(admin.uid, 'changes-join', { target: String(answer.pr) });
    return answer;
});

const list = route('GET', async ({ req }) => {
    const before = query(req).get('before');
    return changes.page(before && changeId(before));
});

const detail = route('GET', async ({ req }) => {
    const id = changeId(query(req).get('id'));
    const [change, diffs] = await Promise.all([changes.get(id), changes.diffsOf(id)]);
    // Dealt with on GitHub meanwhile? If GitHub does not say, this is still what we know.
    const now = await changes.catchUp(change).catch((err) => { console.error('[admin] change:', id, err.message); return change; });
    const { claim, opening, ...shown } = now;
    return { change: shown, diffs };
});

/** Another try at a proposal. @param clash  see changes.askAgain() */
async function again(id, { reason = null, clash, key }, admin) {
    const { fixes: old } = await changes.get(id);
    const fixes = old ? await changes.toFix(old.pull) : null;
    const before = await changes.askAgain(id, reason, clash);
    const agent = await agents.get(before.agent ? before.agent.id : 'construtor').catch(() => agents.get('construtor'));
    const run = await runs.start({
        mode: 'change', area: 'site', notes: before.notes || null, mission: agent.mission || null, agent: { id: agent.id, name: agent.name, tone: agent.tone }, item: null, previous: id, key, fixes,
    }, admin.uid);
    if (fixes) await changes.noteFix(fixes.pull, run);
    await changes.askedAgain(id, run);
    return run;
}
const redo = async (id, body, admin) => {
    const key = match(body.key, /^[A-Za-z0-9-]{16,64}$/, 'O pedido');
    // Over an open pull request it can be only because main moved on.
    const reason = text(body.reason, 2000, 'O que mudar', { required: (await changes.get(id)).status !== 'open' });
    return { run: await again(id, { reason, key }, admin) };
};

/** Several proposals that together do not pass the tests, for one agent to put right. */
const fix = async (number, body, admin) => {
    const key = match(body.key, /^[A-Za-z0-9-]{16,64}$/, 'O pedido');
    const fixes = await changes.toFix(number, commit(body.sha)), agent = await agents.get('construtor');
    const run = await runs.start({
        mode: 'change', area: 'site', notes: null, mission: agent.mission || null, agent: { id: agent.id, name: agent.name, tone: agent.tone }, item: null, key, fixes,
    }, admin.uid);
    await changes.noteFix(number, run);
    return { run };
};

/**
 * What a merge leaves to be done in the other pull requests of the panel:
 * main goes into them, and one that does not go together with it is asked
 * again to its agent, once. The owner reads and approves what comes of it.
 */
const mend = route('POST', async ({ admin }) => {
    const { joined, left } = await changes.mend();
    let redone = 0;
    for (const { number, title, change, clash } of left) {
        const kept = { ...clash, run: null, error: null };
        if (change) {
            try {
                kept.run = (await changes.get(change)).next;
                if (!kept.run) {
                    kept.run = await again(change, { clash, key: `conflict-${number}-${clash.sha}` }, admin);
                    redone++;
                    await feed.say('pull-again', title, `alteracoes/pr-${number}`);
                }
            } catch (err) { if (!err.status) throw err; kept.error = err.message; }
        }
        await changes.noteClash(number, kept);
    }
    if (joined || redone) await audit.record(admin.uid, 'pulls-mend', { target: `${joined}/${redone}` });
    return { joined, redone };
});

const pullList = route('GET', async () => {
    if (!github.isReady()) return { rows: [], releases: [], connection: github.connection() };
    return { ...await changes.pulls(), connection: 'ok', expires: github.expires() };
});

const pull = route('GET', async ({ req }) => {
    const number = pullNumber(query(req).get('number'));
    const [found, files, releases] = await Promise.all([changes.look(number), changes.filesIn(number), changes.releases()]);
    return { pull: found, files, release: releases.find(r => r.number === number) || null };
});

module.exports = {
    changes: list, change: detail,
    'change-approve': act('change-approve', async (id, body) => {
        if (body.confirmed != null && typeof body.confirmed !== 'boolean') throw bad('Não percebi a confirmação.');
        return { pr: (await changes.approve(id, body.confirmed === true)).pr };
    }),
    'changes-join': joinAll,
    'change-reject': act('change-reject', async (id, body) => { await changes.reject(id, text(body.reason, 2000, 'Motivo')); }),
    'change-redo': act('change-redo', redo),
    pulls: pullList, pull,
    'pull-update': act('pull-update', async (number, body) => { await changes.update(number, commit(body.sha)); }),
    'pull-fix': act('pull-fix', fix),
    'pulls-mend': mend,
    'pull-merge': act('pull-merge', async (number, body, admin) => { await changes.merge(number, commit(body.sha), admin.uid); }, { fresh: true }),
    'pull-close': act('pull-close', async (number) => { await changes.close(number); }),
    'pull-recheck': act('pull-recheck', async (number) => ({ release: await changes.recheck(number) })),
    'pull-revert': act('pull-revert', async (number) => ({ number: await changes.revert(number) })),
};
