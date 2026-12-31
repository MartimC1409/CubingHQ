/* ============================================================
   Admin panel — changes to the site, from proposal to published
   ------------------------------------------------------------
     coach/_admin/changes/<id>        the proposal; the id is its run's
     coach/_admin/change-files/<id>   { baseCommit, files } as text
     coach/_admin/change-diffs/<id>   { <n>: hunks } as text, in the order of `files`
     coach/_admin/pulls/<number>      { change } the pull requests opened here
     coach/_admin/releases/<number>   what was merged here and how it went

   An agent only ever hands in a proposal. The owner reads it and decides,
   and it is this server, not the agent, that writes to GitHub: a branch
   of its own and a pull request, never main. Merging is the owner's
   second decision, and everything it depends on is asked again then.

   A proposal is pending, opening, open, merged or closed; rejected or
   redo when the owner did not want it as it was; answer when the agent
   brought words and no files.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { newest } = require('./pages.js');
const github = require('./github.js');
const items = require('./items.js');
const feed = require('./feed.js');
const site = require('./site.js');
const { diff, newLines } = require('./diff.js');
const schema = require('../_change-schema.js');

const ROOT = 'coach/_admin/changes';
const RELEASES = 'coach/_admin/releases';
const MINUTE = 60 * 1000;
// The function is stopped after 60 s: nobody is still at it.
const OPENING_MS = 75 * 1000;
const PUBLISHING_MS = 20 * MINUTE;
const TESTS = '.github/workflows/tests.yml';
const PANEL = `${site.HOME}/admin/`;

const path = (id) => `${ROOT}/${id}`;
const wait = (ms) => new Promise(done => setTimeout(done, ms));

async function eight(list, each) {
    const out = [];
    for (let i = 0; i < list.length; i += 8) out.push(...await Promise.all(list.slice(i, i + 8).map(each)));
    return out;
}

/* ---- a proposal arrives ------------------------------------------------ */

const blobId = (bytes) => crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const bytesOf = (file) => Buffer.from(file.content, file.encoding === 'base64' ? 'base64' : 'utf8');
const isText = (bytes) => !bytes.includes(0);

/** What is worth a second look in package.json; adding a test to the chain is expected. */
function packageWarnings(before, after) {
    let a, b;
    try { a = JSON.parse(before || '{}'); b = JSON.parse(after || '{}'); } catch (e) { return ['O package.json deixa de se conseguir ler.']; }
    const tests = (p) => String((p.scripts || {}).test || '').split('&&').map(s => s.trim()).filter(Boolean);
    const gone = tests(a).filter(t => !tests(b).includes(t));
    const rest = (p) => JSON.stringify({ ...p, scripts: { ...p.scripts, test: null } });
    return [gone.length && `Deixa de correr ${gone.length === 1 ? 'um teste' : `${gone.length} testes`}: ${gone.slice(0, 3).join(', ')}.`, rest(a) !== rest(b) && 'Muda o package.json em mais do que a lista de testes.'].filter(Boolean);
}

/**
 * Reads the text the agent sent and puts it next to what is in main.
 * @returns the proposal as it will be kept: { words…, files, diffs, contents }
 * @throws 422 with what is wrong, for the agent to mend
 */
async function prepare(text) {
    const wrong = (message) => refuse(422, 'bad_change', message);
    let sent;
    try { sent = schema.check(text); } catch (err) { throw err instanceof schema.BadChange ? wrong(err.message) : err; }
    const { files, baseCommit, ...words } = sent;
    if (!files.length) return { ...words, baseCommit, files: [], diffs: {}, contents: [], warnings: [] };

    const compared = await github.get(`/compare/${baseCommit}...main?per_page=1&page=2`, { orNull: true });
    if (!compared || !['ahead', 'identical'].includes(compared.status)) throw wrong('O baseCommit não faz parte do histórico de main.');
    const { tree, truncated } = await github.get(`/git/trees/${baseCommit}?recursive=1`);
    if (truncated) throw refuse(502, 'github', 'O GitHub não devolveu a lista completa de ficheiros. Tenta outra vez.');
    const there = new Map(tree.filter(e => e.type !== 'tree').map(e => [e.path, e]));

    const read = await eight(files, async (file) => {
        const old = there.get(file.path);
        if (file.op === 'delete' && !old) throw wrong(`${file.path}: não existe em main, por isso não pode ser apagado.`);
        if (old && !['100644', '100755'].includes(old.mode)) throw wrong(`${file.path}: não é um ficheiro normal.`);
        const now = file.op === 'delete' ? Buffer.alloc(0) : bytesOf(file);
        if (old && file.op === 'put' && blobId(now) === old.sha && old.mode === file.mode) return null;
        const before = old ? await github.get(`/git/blobs/${old.sha}`, { raw: true }) : Buffer.alloc(0);
        return { file, now, before, isNew: !old };
    });
    const kept = read.filter(Boolean);
    if (!kept.length) throw wrong('Os ficheiros são iguais aos que já estão em main.');

    const warnings = [], diffs = {};
    const listed = kept.map(({ file, now, before, isNew }, n) => {
        const row = { path: file.path, op: file.op === 'delete' ? 'delete' : isNew ? 'add' : 'change' };
        if (/^scripts\/test_/.test(file.path) && row.op === 'delete') warnings.push(`Apaga um teste: ${file.path}.`);
        row.sensitive = schema.isSensitive(file.path);
        if (!isText(now) || !isText(before)) return { ...row, binary: true, size: now.length };
        const [a, b] = [before.toString(), now.toString()];
        // In what is new only: what is already public stays as it was.
        if (schema.hasSecret(newLines(a, b))) throw wrong(`${file.path}: o que foi acrescentado parece ter um segredo. O repositório é público.`);
        if (file.path === 'package.json') {
            const said = packageWarnings(a, row.op === 'delete' ? '' : b);
            warnings.push(...said);
            row.sensitive = said.length > 0 || row.op !== 'change';
        }
        const { hunks, ...counts } = diff(a, b);
        diffs[n] = hunks;
        return { ...row, ...counts };
    });
    return { ...words, baseCommit, files: listed, diffs, contents: kept.map(({ file }) => file), warnings };
}

/** Puts a proposal in its place, at the end of its run. The same as often as it is asked. */
async function keep(run, { diffs, contents, ...proposal }) {
    const words = proposal.result !== 'ready';
    if (!words) {
        await rtdb.set(`coach/_admin/change-files/${run.id}`, JSON.stringify({ baseCommit: proposal.baseCommit, files: contents }));
        await rtdb.set(`coach/_admin/change-diffs/${run.id}`, JSON.stringify(diffs));
    }
    await rtdb.transact(path(run.id), row => (row ? undefined : {
        ...proposal, at: Date.now(), status: words ? 'answer' : 'pending', notes: run.notes || null, agent: run.agent || null, item: run.item || null, from: run.previous || null,
    }));
    if (run.item) await items.update(run.item.kind, run.item.id, words ? { status: run.item.was, change: run.id } : { change: run.id });
}

async function get(id) {
    const row = await rtdb.get(path(id));
    if (!row) throw refuse(404, 'no_change', 'Essa proposta não existe.');
    return { id, ...row };
}
const page = async (before) => {
    const { rows, next } = await newest(ROOT, before);
    return { rows: rows.map(({ id, at, status, result, title, item, agent, pr, files, error }) => ({ id, at, status, result, title, item, agent, pr, error, files: (files || []).length })), next };
};
const diffsOf = async (id) => JSON.parse(await rtdb.get(`coach/_admin/change-diffs/${id}`) || '{}');
/** What a new try starts from, as the agent's program takes it. */
async function filesOf(id) {
    const text = await rtdb.get(`coach/_admin/change-files/${id}`);
    return text ? JSON.parse(text) : null;
}

const settle = (id, status, more) => rtdb.patch(path(id), { status, opening: null, claim: null, error: null, ...more });
/** Gives the bug or the idea back to the list it was in. */
const release = async ({ item }) => { if (item) await items.update(item.kind, item.id, { status: item.was }); };

/** Turned down for good. Only what is still waiting for an answer. */
async function reject(id, reason) {
    const row = await rtdb.transact(path(id), (now) => {
        if (!now || !['pending', 'answer'].includes(now.status)) return undefined;
        return { ...now, status: 'rejected', reason, decidedAt: Date.now() };
    });
    if (!row) throw refuse(404, 'no_change', 'Essa proposta não existe.');
    if (row.status !== 'rejected') throw refuse(409, 'decided', 'Esta proposta já foi decidida.');
    await release(row);
}

/**
 * Leaves what the owner wants different where the next run will read it.
 * The proposal stays as it was until that run has started.
 */
async function askAgain(id, reason) {
    const row = await rtdb.transact(path(id), now => (now && ['pending', 'answer', 'open', 'rejected'].includes(now.status) ? { ...now, reason } : undefined));
    if (!row || !['pending', 'answer', 'open', 'rejected'].includes(row.status)) throw refuse(409, 'decided', 'Esta proposta já foi decidida.');
    return { id, ...row };
}
const askedAgain = (id, run) => rtdb.transact(path(id), now => (now ? { ...now, status: now.status === 'open' ? 'open' : 'redo', next: run } : undefined));

/* ---- from proposal to pull request ---------------------------------------- */

const slug = (title) => title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'alteracao';
const branchOf = ({ id, title }) => `agent/${slug(title)}-${id.slice(-8)}`;

function bodyOf(change) {
    const list = (title, lines) => (lines && lines.length ? `## ${title}\n\n${lines.map(l => `- ${l}`).join('\n')}` : null);
    const part = (title, text) => (text ? `## ${title}\n\n${text}` : null);
    return [
        part('O que muda', change.summary), part('Causa', change.cause),
        list('O que foi testado', [...(change.checks || []).map(c => `\`${c.command.replace(/`/g, "'")}\` ${c.exitCode === 0 ? 'passou' : `terminou com ${c.exitCode === null ? 'um resultado desconhecido' : `o código ${c.exitCode}`}`}`), ...(change.tested || [])]),
        list('O que não foi testado', change.notTested), part('Como voltar atrás', change.revert),
        '---\nProposta preparada por um agente e aprovada no painel do CubingHQ. O resultado que conta é o dos testes deste pull request.',
    ].filter(Boolean).join('\n\n');
}

/**
 * A branch with one commit, and its pull request. What is already there
 * from a try that was cut short is used instead of done twice: the branch
 * has the proposal's own id in its name.
 */
async function openPull({ branch, tree, parent, message, title, body }) {
    const ref = await github.get(`/git/ref/heads/${branch}`, { orNull: true });
    if (ref) {
        const there = await github.get(`/git/commits/${ref.object.sha}`);
        if (there.tree.sha !== tree) throw refuse(409, 'branch', `Já existe um ramo ${branch} com outro conteúdo. Apaga-o no GitHub e tenta outra vez.`);
    } else {
        const commit = await github.post('/git/commits', { message, tree, parents: [parent] });
        await github.post('/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
    }
    const [known] = await github.get(`/pulls?state=all&head=${github.OWNER}:${encodeURIComponent(branch)}`);
    if (known && known.state === 'closed' && !known.merged_at) return github.patch(`/pulls/${known.number}`, { state: 'open' });
    return known || github.post('/pulls', { title, head: branch, base: 'main', body });
}

/** @param confirmed  the owner said yes to the files marked in red */
async function approve(id, confirmed) {
    const asked = await get(id);
    if ((asked.files || []).some(f => f.sensitive) && !confirmed) throw refuse(409, 'sensitive', 'Esta proposta mexe em partes sensíveis do site. Confirma que as viste.');
    const claim = crypto.randomUUID();
    const row = await rtdb.transact(path(id), (now) => {
        if (!now || !(now.status === 'pending' || (now.status === 'opening' && now.opening < Date.now() - OPENING_MS))) return undefined;
        return { ...now, status: 'opening', opening: Date.now(), claim };
    });
    if (row.claim !== claim) {
        if (row.status === 'opening') throw refuse(409, 'busy', 'O pull request já está a ser criado. Espera um momento.');
        throw refuse(409, 'decided', 'Esta proposta já foi decidida.');
    }
    const change = { id, ...row };
    let pull;
    try {
        const { baseCommit, files } = await filesOf(id);
        const base = await github.get(`/git/commits/${baseCommit}`);
        const entries = await eight(files, async (f) => {
            if (f.op === 'delete') return { path: f.path, mode: '100644', type: 'blob', sha: null };
            const blob = f.encoding === 'base64' && await github.post('/git/blobs', { content: f.content, encoding: 'base64' });
            return { path: f.path, mode: f.mode, type: 'blob', ...(blob ? { sha: blob.sha } : { content: f.content }) };
        });
        const tree = await github.post('/git/trees', { base_tree: base.tree.sha, tree: entries });
        pull = await openPull({ branch: branchOf(change), tree: tree.sha, parent: baseCommit, message: `${change.title}\n\n${change.summary}`, title: change.title, body: bodyOf(change) });
    } catch (err) {
        // Back to where it was: trying again picks up what was already made.
        await settle(id, 'pending', { error: err.status ? err.message : 'Algo falhou no servidor.' }).catch(() => { });
        throw err;
    }
    // The one it was made to replace, if that one was still waiting.
    const old = change.from ? await get(change.from).catch(() => null) : null;
    if (old && old.status === 'open') await close(old.pr).catch(err => console.error('[admin] pull:', old.pr, err.message));
    await rtdb.set(`coach/_admin/pulls/${pull.number}`, { change: id });
    // What the bug goes back to if this one is closed too: not to that pull request.
    const item = change.item && old && old.item ? { ...change.item, was: old.item.was } : change.item || null;
    await settle(id, 'open', { pr: pull.number, item, decidedAt: Date.now() });
    if (change.item) await items.update(change.item.kind, change.item.id, { status: 'in_review' });
    await feed.say('pull-opened', change.title, `alteracoes/pr-${pull.number}`);
    return { ...change, status: 'open', pr: pull.number };
}

/* ---- pull requests ------------------------------------------------------------ */

const STATES = { success: 'success', failure: 'failure', error: 'failure', pending: 'pending' };

/** What stands between a pull request and main, in the order to deal with it. */
function gates(pull, runs, status) {
    const run = (runs.workflow_runs || []).filter(r => r.event === 'pull_request' && r.head_sha === pull.head.sha && r.path === TESTS).sort((a, b) => b.id - a.id)[0];
    const tests = !run ? 'missing' : run.status !== 'completed' ? 'pending' : run.conclusion === 'success' ? 'success' : 'failure';
    const vercel = (status.statuses || []).find(s => s.context === 'Vercel');
    const preview = vercel ? STATES[vercel.state] : 'missing';
    const fork = !pull.head.repo || pull.head.repo.full_name !== github.REPO;
    const stops = [
        pull.state !== 'open' && 'Este pull request já não está aberto.',
        fork && 'Vem de outro repositório. O merge faz-se no GitHub.',
        pull.base.ref !== 'main' && 'Não é para main. O merge faz-se no GitHub.',
        pull.draft && 'É um rascunho. Marca-o como pronto no GitHub.',
        pull.mergeable === false && 'Tem conflitos com o que já está em main.',
        pull.mergeable == null && 'O GitHub ainda está a ver se há conflitos.',
        tests === 'missing' && 'Este commit ainda não foi testado.',
        tests === 'pending' && 'Os testes ainda estão a correr.',
        tests === 'failure' && 'Os testes falharam.',
        preview === 'failure' && 'A Vercel não conseguiu preparar esta versão.',
    ].filter(Boolean);
    return { tests, testsUrl: run ? run.html_url : null, preview, fork, conflict: pull.mergeable === false, checking: pull.mergeable == null, stops, ready: !stops.length };
}

async function look(number) {
    const pull = await github.get(`/pulls/${number}`, { orNull: true });
    if (!pull) throw refuse(404, 'no_pull', 'Esse pull request não existe.');
    const { sha } = pull.head;
    const [runs, status, deployed, ours] = await Promise.all([
        github.get(`/actions/workflows/tests.yml/runs?head_sha=${sha}&per_page=20`),
        github.get(`/commits/${sha}/status`),
        // Only for the link to the preview: without it the rest still stands.
        github.get(`/deployments?sha=${sha}&per_page=1`).then(([d]) => d && github.get(`/deployments/${d.id}/statuses?per_page=1`)).catch(() => null),
        rtdb.get(`coach/_admin/pulls/${number}`),
    ]);
    const found = gates(pull, runs, status);
    const url = deployed && deployed[0] && deployed[0].environment_url;
    return {
        number, title: pull.title, body: pull.body || '', url: pull.html_url, branch: pull.head.ref, sha, author: pull.user ? pull.user.login : null,
        at: Date.parse(pull.created_at), open: pull.state === 'open', merged: !!pull.merged_at,
        added: pull.additions, removed: pull.deletions, files: pull.changed_files,
        previewUrl: found.preview === 'success' && url ? url : null, change: ours ? ours.change || null : null, ...found,
    };
}

/** The lines of a patch as GitHub writes it, in the shape diff.js gives. */
function hunksOf(patch) {
    const hunks = [];
    for (const line of (patch || '').split('\n')) {
        const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
        if (head) hunks.push({ a: Number(head[1]), b: Number(head[2]), lines: [] });
        else if (hunks.length && /^[ +-]/.test(line)) hunks[hunks.length - 1].lines.push(line.slice(0, 600));
    }
    return hunks;
}
async function filesIn(number) {
    const files = await github.get(`/pulls/${number}/files?per_page=100`);
    return files.map(f => ({
        path: f.filename, was: f.previous_filename || null, op: f.status === 'added' ? 'add' : f.status === 'removed' ? 'delete' : 'change',
        added: f.additions, removed: f.deletions, binary: !f.patch, hunks: hunksOf(f.patch), sensitive: schema.isSensitive(f.filename) || schema.isForbidden(f.filename),
    }));
}

/** Every open pull request, and the last ones merged. */
async function pulls() {
    const [open, mine] = await Promise.all([github.get('/pulls?state=open&per_page=20&sort=updated&direction=desc'), newest(ROOT)]);
    const gone = mine.rows.filter(c => c.status === 'open' && !open.some(p => p.number === c.pr));
    const [rows] = await Promise.all([eight(open, p => look(p.number)), ...gone.map(catchUp)]);
    return { rows: rows.filter(p => p.open), releases: await releases() };
}

/** A change whose pull request was dealt with on GitHub itself. */
async function catchUp(change) {
    if (change.status !== 'open') return change;
    const pull = await github.get(`/pulls/${change.pr}`, { orNull: true });
    if (!pull || pull.state === 'open') return change;
    if (pull.merged_at) await merged(change.pr, pull, change.id);
    else await closed(change);
    return get(change.id);
}
async function closed(change) {
    await settle(change.id, 'closed', {});
    await release(change);
}

/* ---- merging, and what comes after --------------------------------------------- */

/** The commit a pull request became in main. GitHub no longer says it in the pull request itself. */
async function commitOf(number) {
    const made = new RegExp(`\\(#${number}\\)$|^Merge pull request #${number} `);
    return (await github.get('/commits?sha=main&per_page=100')).find(c => made.test(c.commit.message.split('\n')[0])) || null;
}

/** @param sha  the commit it became, when it is known */
async function merged(number, pull, id, uid, sha) {
    const commit = sha ? await github.get(`/git/commits/${sha}`) : await commitOf(number);
    if (commit) {
        await rtdb.transact(`${RELEASES}/${number}`, row => (row ? undefined : {
            at: Date.parse(pull.merged_at) || Date.now(), by: uid || null, title: pull.title, sha: commit.sha, before: commit.parents[0].sha, change: id || null, state: 'publishing',
        }));
    }
    if (!id) return;
    const { item } = await settle(id, 'merged', {}).then(() => get(id));
    // Too old to be followed: it has been out for long.
    if (!commit && item) await items.update(item.kind, item.id, { status: item.kind === 'bug' ? 'resolved' : 'shipped' });
}

/**
 * Merges what the owner is looking at, and nothing else.
 * @param sha  the commit that was on the screen
 */
async function merge(number, sha, uid) {
    let pull = await look(number);
    if (pull.sha !== sha) throw refuse(409, 'moved', 'Este pull request mudou desde que o abriste. Vê o que há de novo e tenta outra vez.');
    // GitHub works it out in the background, on being asked.
    for (let i = 0; i < 3 && pull.checking; i++) { await wait(1500); pull = await look(number); }
    if (!pull.ready || pull.sha !== sha) throw refuse(409, 'not_ready', pull.stops[0] || 'Este pull request mudou. Tenta outra vez.');
    let done = null;
    try {
        done = await github.put(`/pulls/${number}/merge`, { sha, merge_method: 'squash', commit_title: `${pull.title} (#${number})` });
    } catch (err) {
        if (err.github === 409) throw refuse(409, 'moved', 'Este pull request mudou desde que o abriste. Vê o que há de novo e tenta outra vez.');
        if (err.github === 405) throw refuse(409, 'not_ready', 'O GitHub não deixou fazer o merge. Vê no GitHub o que falta.', { detail: err.said });
        if (!err.unsure) throw err;
        // No answer: it is done or it is not, and GitHub knows.
        if (!(await github.get(`/pulls/${number}`)).merged_at) throw err;
    }
    await merged(number, await github.get(`/pulls/${number}`), pull.change, uid, done && done.sha);
    await feed.say('merged', pull.title, `alteracoes/pr-${number}`);
}

const update = (number, sha) => github.put(`/pulls/${number}/update-branch`, { expected_head_sha: sha });

async function close(number) {
    const pull = await look(number);
    if (!pull.open) throw refuse(409, 'not_open', 'Este pull request já não está aberto.');
    if (pull.fork) throw refuse(409, 'fork', 'Vem de outro repositório. Fecha-o no GitHub.');
    await github.patch(`/pulls/${number}`, { state: 'closed' });
    if (pull.change) await closed(await get(pull.change));
}

/** Asks Vercel, through GitHub, whether a merge is out; when it is, looks at the site itself. */
async function follow(number, row) {
    const status = await github.get(`/commits/${row.sha}/status`);
    const vercel = (status.statuses || []).find(s => s.context === 'Vercel');
    const state = vercel ? STATES[vercel.state] : 'pending';
    const late = Date.now() - row.at > PUBLISHING_MS;
    if (state === 'pending' && !late) return row;
    const checks = state === 'success' ? (await site.check({ now: true })).checks : null;
    const problem = state === 'failure' ? 'A Vercel não conseguiu publicar. O site continua na versão anterior.'
        : state === 'pending' ? 'Passaram 20 minutos e a Vercel ainda não confirmou a publicação.'
            : checks.some(c => !c.ok) ? 'Foi publicado, mas há partes do site que não respondem como deviam.' : null;
    const next = { ...row, state: problem ? 'problem' : 'live', problem, checks, checkedAt: Date.now() };
    const kept = await rtdb.transact(`${RELEASES}/${number}`, now => (now && now.state === row.state && now.checkedAt === row.checkedAt ? next : undefined));
    if (kept.checkedAt !== next.checkedAt) return kept;
    if (!problem && row.change) {
        const { item } = await get(row.change);
        if (item) await items.update(item.kind, item.id, { status: item.kind === 'bug' ? 'resolved' : 'shipped' });
    }
    if (row.state === 'publishing' || !problem) await feed.say(problem ? 'release-problem' : 'published', row.title, `alteracoes/pr-${number}`);
    return next;
}

async function releases() {
    const all = Object.entries(await rtdb.get(RELEASES) || {}).sort(([, a], [, b]) => b.at - a.at).slice(0, 10);
    return Promise.all(all.map(async ([number, row]) => ({
        number: Number(number),
        ...(row.state === 'publishing' ? await follow(number, row).catch((err) => { console.error('[admin] release:', number, err.message); return row; }) : row),
    })));
}
/** After a problem: looks once more, for when it has been dealt with. */
async function recheck(number) {
    const row = await rtdb.get(`${RELEASES}/${number}`);
    if (!row) throw refuse(404, 'no_release', 'Este merge não foi feito a partir do painel.');
    return { number, ...await follow(number, row) };
}

/** A pull request that puts main back as it was before a merge. Only while nothing came after it. */
async function revert(number) {
    const row = await rtdb.get(`${RELEASES}/${number}`);
    if (!row) throw refuse(404, 'no_release', 'Este merge não foi feito a partir do painel.');
    const main = await github.get('/git/ref/heads/main');
    if (main.object.sha !== row.sha) throw refuse(409, 'main_moved', 'Já houve outras alterações depois desta. Pede a um agente que desfaça só esta.');
    const before = await github.get(`/git/commits/${row.before}`);
    const title = `Reverter: ${row.title}`.slice(0, 200);
    const pull = await openPull({
        branch: `agent/reverter-${number}`, tree: before.tree.sha, parent: row.sha, message: title, title,
        body: `Desfaz o pull request #${number} e deixa o site como estava antes dele.\n\n---\nPedido no painel do CubingHQ.`,
    });
    await rtdb.set(`coach/_admin/pulls/${pull.number}`, { reverts: number });
    await feed.say('pull-opened', title, `alteracoes/pr-${pull.number}`);
    return pull.number;
}

module.exports = { prepare, keep, get, page, diffsOf, filesOf, reject, askAgain, askedAgain, approve, catchUp, release, pulls, look, filesIn, merge, update, close, recheck, revert, releases, gates, bodyOf, PANEL };
