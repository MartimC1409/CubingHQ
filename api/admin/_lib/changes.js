/* ============================================================
   Admin panel — changes to the site, from proposal to published
   ------------------------------------------------------------
     coach/_admin/changes/<id>        the proposal; the id is its run's
     coach/_admin/change-files/<id>   { baseCommit, files } as text
     coach/_admin/change-diffs/<id>   { <n>: hunks } as text, in the order of `files`
     coach/_admin/pulls/<number>      { change, joined, clash } the pull requests opened here;
                                      `changes`, [{ id, title }], when it is of several, and
                                      `fix`, the run asked to make the tests pass in it
     coach/_admin/releases/<number>   what was merged here and how it went

   An agent only ever hands in a proposal. The owner reads it and decides,
   and it is this server, not the agent, that writes to GitHub: a branch
   of its own and a pull request, never main. Merging is the owner's
   second decision, and everything it depends on is asked again then.

   Agents work at the same time, so what one of them changed often finds
   main no longer as it was. mend() puts the two together (join.js) and
   leaves out only what does not go together, which an agent does again.

   approveAll() opens one pull request for several proposals, put together
   the same way. Closed without a merge, each goes back to waiting: that is
   how the owner finds the one that fails, or takes one out. Or an agent is
   given all of them together and hands in only what makes the tests pass:
   a proposal with `fixes`, { pull, sha }, which goes into that same pull
   request when it is approved (addTo).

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
const { join } = require('./join.js');
const schema = require('../_change-schema.js');

const ROOT = 'coach/_admin/changes';
const RELEASES = 'coach/_admin/releases';
const PULLS = 'coach/_admin/pulls';
const MINUTE = 60 * 1000;
// Vercel answers with up to 4.5 MB, and this goes in base64.
const PAGE_BYTES = 2.5 * 1024 * 1024;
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

/** Every file of the site at a commit: path → { sha, mode }. */
async function siteAt(commit) {
    const { tree, truncated } = await github.get(`/git/trees/${commit}?recursive=1`);
    if (truncated) throw refuse(502, 'github', 'O GitHub não devolveu a lista completa de ficheiros. Tenta outra vez.');
    return new Map(tree.filter(e => e.type !== 'tree').map(e => [e.path, e]));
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
 * @param item   what the change is for: several bugs may be fixed only in part
 * @param fixes  the pull request it goes into, when it is not for main
 * @returns the proposal as it will be kept: { words…, files, diffs, contents }
 * @throws 422 with what is wrong, for the agent to mend
 */
async function prepare(text, item, fixes) {
    const wrong = (message) => refuse(422, 'bad_change', message);
    let sent;
    try { sent = schema.check(text); } catch (err) { throw err instanceof schema.BadChange ? wrong(err.message) : err; }
    const { files, baseCommit, ...words } = sent;
    const list = item && item.kind === 'bugs' ? item.list : [];
    words.notFixed = words.notFixed.map(({ key, why }) => {
        const bug = list.find(({ id }) => id === key);
        if (!bug) throw wrong(`notFixed: ${key} não está entre os bugs deste pedido.`);
        return { key, title: bug.title, why };
    });
    if (list.length && words.notFixed.length === list.length) throw wrong('notFixed: estão lá os bugs todos. Se nenhum ficou corrigido, usa outro "result" e explica em "question".');
    if (!files.length) return { ...words, baseCommit, files: [], diffs: {}, contents: [], warnings: [] };

    if (fixes) {
        if (baseCommit !== fixes.sha) throw wrong('O baseCommit não é o do pull request que esta execução corrige.');
    } else {
        const compared = await github.get(`/compare/${baseCommit}...main?per_page=1&page=2`, { orNull: true });
        if (!compared || !['ahead', 'identical'].includes(compared.status)) throw wrong('O baseCommit não faz parte do histórico de main.');
    }
    const there = await siteAt(baseCommit);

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
    const out = new Map((proposal.notFixed || []).map(({ key, why }) => [key, why]));
    const item = out.size ? items.several(run.item.list.filter(({ id }) => !out.has(id))) : run.item || null;
    await rtdb.transact(path(run.id), row => (row ? undefined : {
        ...proposal, at: Date.now(), status: words ? 'answer' : 'pending', notes: run.notes || null, agent: run.agent || null, item, from: run.previous || null, fixes: run.fixes || null,
    }));
    await items.updateEach(run.item, ({ id, was }) => (out.has(id) ? { status: was, reason: out.get(id) } : { ...(words && { status: was }), change: run.id }));
}

async function get(id) {
    const row = await rtdb.get(path(id));
    if (!row) throw refuse(404, 'no_change', 'Essa proposta não existe.');
    return { id, ...row };
}
const page = async (before) => {
    const { rows, next } = await newest(ROOT, before);
    return { rows: rows.map(({ id, at, status, result, title, item, agent, pr, files, error, fixes }) => ({ id, at, status, result, title, item, agent, pr, error, fixes, files: (files || []).length, sensitive: (files || []).filter(f => f.sensitive).map(f => f.path) })), next };
};
const diffsOf = async (id) => JSON.parse(await rtdb.get(`coach/_admin/change-diffs/${id}`) || '{}');
/** What a new try starts from, as the agent's program takes it. */
async function filesOf(id) {
    const text = await rtdb.get(`coach/_admin/change-files/${id}`);
    return text ? JSON.parse(text) : null;
}

const settle = (id, status, more) => rtdb.patch(path(id), { status, opening: null, claim: null, error: null, ...more });
/** Gives what it was for back to the list it was in. */
const release = ({ item }) => items.giveBack(item);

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
 * @param clash  why it is asked again when it is not the owner who wants it different
 */
async function askAgain(id, reason, clash = null) {
    const row = await rtdb.transact(path(id), now => (now && ['pending', 'answer', 'open', 'rejected'].includes(now.status) ? { ...now, reason, clash } : undefined));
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
 * A branch with one commit, plus what main got meanwhile, and its pull
 * request. What is already there from a try that was cut short is used
 * instead of done twice: the branch has the proposal's own id in its name.
 * @param about  what is kept here of that pull request
 */
async function openPull({ branch, tree, parent, message, title, body, about }) {
    const ref = await github.get(`/git/ref/heads/${branch}`, { orNull: true });
    let sha = ref && ref.object.sha, joined = null;
    if (ref) {
        let there = await github.get(`/git/commits/${sha}`);
        if (there.parents.length > 1) { joined = sha; there = await github.get(`/git/commits/${there.parents[0].sha}`); }
        if (there.tree.sha !== tree) throw refuse(409, 'branch', `Já existe um ramo ${branch} com outro conteúdo. Apaga-o no GitHub e tenta outra vez.`);
    } else {
        const commit = await github.post('/git/commits', { message, tree, parents: [parent] });
        ({ sha } = commit);
        await github.post('/git/refs', { ref: `refs/heads/${branch}`, sha });
    }
    // Before it is opened, so that it is tested once. If it cannot be now, mend() sees to it later.
    const done = await bring(branch, sha).catch((err) => { console.error('[admin] join:', branch, err.message); return {}; });
    joined = done.joined || joined;
    const [known] = await github.get(`/pulls?state=all&head=${github.OWNER}:${encodeURIComponent(branch)}`);
    const pull = known && known.state === 'closed' && !known.merged_at ? await github.patch(`/pulls/${known.number}`, { state: 'open' })
        : known || await github.post('/pulls', { title, head: branch, base: 'main', body });
    await rtdb.patch(`${PULLS}/${pull.number}`, { ...about, ...(joined && { joined }) });
    return pull;
}

/* ---- what came into main meanwhile --------------------------------------- */

/** Reads each file once, eight at a time: GitHub turns away who asks for more. */
function reader() {
    const known = new Map(), lines = Array(8).fill(Promise.resolve());
    return (blob) => {
        if (!known.has(blob)) {
            const line = known.size % lines.length;
            known.set(blob, lines[line] = lines[line].catch(() => { }).then(() => github.get(`/git/blobs/${blob}`, { raw: true })));
        }
        return known.get(blob);
    };
}

/**
 * Puts what main has now into a branch that no longer fits it.
 * @param sha     the commit the branch is at
 * @param always  also when it would fit as it is
 * @returns { joined }, the commit it is at now; { clash }, the files that
 *          do not go together; or {} when there was nothing to do
 */
async function bring(branch, sha, always = false) {
    const compared = await github.get(`/compare/main...${sha}?per_page=1&page=2`);
    if (!compared.behind_by) return {};
    const main = compared.base_commit, read = reader();
    const { entries, clash, needed } = await join(...await Promise.all([compared.merge_base_commit.sha, main.sha, sha].map(siteAt)), read);
    if (clash.length) return { clash };
    if (!needed && !always) return {};
    const { tree } = main.commit;
    const joined = entries.length ? await github.post('/git/trees', { base_tree: tree.sha, tree: entries.map(e => ({ type: 'blob', ...e })) }) : tree;
    const commit = await github.post('/git/commits', { message: 'Junta o que entrou em main', tree: joined.sha, parents: [sha, main.sha] });
    await github.patch(`/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
    return { joined: commit.sha };
}

const noteClash = (number, clash) => rtdb.patch(`${PULLS}/${number}`, { clash });

/**
 * Goes through the pull requests opened here that main left behind and
 * puts it into each. Safe to ask for at any time and as often as wanted.
 * @returns { joined: how many, left: [{ number, title, change, clash: { sha, why, files } }] }
 *          `left` are for an agent to do again: 'lines', both changed the
 *          same ones; 'tests', together they no longer pass
 */
async function mend() {
    const [open, ours] = await Promise.all([github.get('/pulls?state=open&per_page=20&sort=updated&direction=desc'), rtdb.get(PULLS)]);
    const left = [];
    let joined = 0;
    for (const { number, title, base, head: { ref, sha } } of open) {
        const mine = (ours || {})[number];
        if (!mine || base.ref !== 'main' || (mine.clash && mine.clash.sha === sha && mine.clash.run)) continue;
        try {
            const done = await bring(ref, sha);
            if (done.joined) {
                await rtdb.patch(`${PULLS}/${number}`, { joined: done.joined, clash: null });
                joined++;
                continue;
            }
            // GitHub has the last word: it also follows files that changed name.
            const why = done.clash ? (await github.get(`/pulls/${number}`)).mergeable === false && 'lines'
                : mine.joined === sha && testsOf(sha, await runsOf(sha)).broke && 'tests';
            if (why) left.push({ number, title, change: mine.change || null, clash: { sha, why, files: done.clash || null } });
        } catch (err) { console.error('[admin] mend:', number, err.message); }
    }
    return { joined, left };
}

/** What a change is for, with the status each had before the one it replaces. */
function beganAs(item, before) {
    if (!item || !before) return item || null;
    if (item.kind !== 'bugs') return { ...item, was: before.was };
    const was = new Map(before.list.map(bug => [bug.id, bug.was]));
    return { ...item, list: item.list.map(bug => ({ ...bug, was: was.get(bug.id) || bug.was })) };
}

/** Keeps a proposal for whoever is opening its pull request. @returns it */
async function take(id) {
    const claim = crypto.randomUUID();
    const row = await rtdb.transact(path(id), (now) => {
        if (!now || !(now.status === 'pending' || (now.status === 'opening' && now.opening < Date.now() - OPENING_MS))) return undefined;
        return { ...now, status: 'opening', opening: Date.now(), claim };
    });
    if (row.claim !== claim) {
        if (row.status === 'opening') throw refuse(409, 'busy', 'O pull request já está a ser criado. Espera um momento.');
        throw refuse(409, 'decided', 'Esta proposta já foi decidida.');
    }
    return { id, ...row };
}

/** A proposal whose pull request is open: what it was for, and the one it was made to replace. */
async function opened(change, pull, more) {
    // If that one was still waiting.
    const old = change.from ? await get(change.from).catch(() => null) : null;
    if (old && old.status === 'open') await close(old.pr).catch(err => console.error('[admin] pull:', old.pr, err.message));
    // What the bug goes back to if this one is closed too: not to that pull request.
    const item = old ? beganAs(change.item, old.item) : change.item || null;
    await settle(change.id, 'open', { pr: pull.number, item, decidedAt: Date.now(), ...more });
    await items.updateEach(change.item, { status: 'in_review' });
}
/** Back to where it was: trying again picks up what was already made. */
const putBack = (id, err) => settle(id, 'pending', { error: err.status ? err.message : 'Algo falhou no servidor.' }).catch(() => { });

/** @param confirmed  the owner said yes to the files marked in red */
async function approve(id, confirmed) {
    const asked = await get(id);
    if ((asked.files || []).some(f => f.sensitive) && !confirmed) throw refuse(409, 'sensitive', 'Esta proposta mexe em partes sensíveis do site. Confirma que as viste.');
    const change = await take(id);
    if (change.fixes) return addTo(change);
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
        pull = await openPull({ branch: branchOf(change), tree: tree.sha, parent: baseCommit, message: `${change.title}\n\n${change.summary}`, title: change.title, body: bodyOf(change), about: { change: id } });
    } catch (err) {
        await putBack(id, err);
        throw err;
    }
    await opened(change, pull);
    await feed.say('pull-opened', change.title, `alteracoes/pr-${pull.number}`);
    return { ...change, status: 'open', pr: pull.number };
}

/**
 * Puts proposals one after the other over what main has now.
 * @returns { entries, kept, left: [{ id, title, why }] }  `entries`: what to
 *          change in main; `left`: what does not go together with the ones before it
 */
async function together(list, main) {
    const made = new Map(), fromGitHub = reader(), sites = new Map();
    const read = async (sha) => made.get(sha) || fromGitHub(sha);
    const make = (bytes) => { const sha = blobId(bytes); made.set(sha, bytes); return sha; };
    const site = (commit) => { if (!sites.has(commit)) sites.set(commit, siteAt(commit)); return sites.get(commit); };
    const start = await site(main), now = new Map(start), kept = [], left = [];
    for (const change of list) {
        const { baseCommit, files } = await filesOf(change.id);
        const base = await site(baseCommit), theirs = new Map(base);
        for (const f of files) { if (f.op === 'delete') theirs.delete(f.path); else theirs.set(f.path, { mode: f.mode, sha: make(bytesOf(f)) }); }
        const { entries, clash } = await join(base, now, theirs, read);
        if (clash.length) { left.push({ id: change.id, title: change.title, why: `Não se consegue juntar às outras: mexe nas mesmas linhas (${clash.join(', ')}).` }); continue; }
        for (const { path: name, mode, sha, content } of entries) { if (sha === null) now.delete(name); else now.set(name, { mode, sha: sha || make(Buffer.from(content)) }); }
        kept.push(change);
    }
    const changed = [...now].filter(([name, e]) => { const was = start.get(name); return !was || was.sha !== e.sha || was.mode !== e.mode; });
    const entries = [...start.keys()].filter(name => !now.has(name)).map(name => ({ path: name, mode: '100644', type: 'blob', sha: null }));
    for (const [name, { mode, sha }] of changed) entries.push({ path: name, mode, type: 'blob', ...(made.has(sha) ? { bytes: made.get(sha) } : { sha }) });
    return { entries, kept, left };
}

/** A tree with what together() says to change in a commit. */
async function treeOver(commit, entries) {
    const [base, blobs] = await Promise.all([github.get(`/git/commits/${commit}`), eight(entries, async ({ bytes, ...entry }) => {
        if (!bytes) return entry;
        const content = bytes.toString();
        return { ...entry, ...(isText(bytes) && Buffer.from(content).equals(bytes) ? { content } : { sha: (await github.post('/git/blobs', { content: bytes.toString('base64'), encoding: 'base64' })).sha }) };
    })]);
    return github.post('/git/trees', { base_tree: base.tree.sha, tree: blobs });
}

/** What the pull request of several says: GitHub takes 65536 characters. */
const bodyOfAll = (list) => [
    ...list.map(c => `## ${c.title}\n\n${c.summary.length > 1500 ? `${c.summary.slice(0, 1500)}…` : c.summary}`),
    '---\nPropostas preparadas por agentes e aprovadas em conjunto no painel do CubingHQ. O resultado que conta é o dos testes deste pull request.',
].join('\n\n');

/**
 * One pull request for several proposals.
 * @param confirmed  the owner said yes to the files marked in red
 * @returns { pr, left }, those that did not go along and why; they go on waiting
 */
async function approveAll(ids, confirmed) {
    // Always in the same order: two at once meet at the first one, and the news stay by age.
    const asked = await Promise.all([...ids].sort().map(get));
    if (asked.some(c => c.fixes)) throw refuse(409, 'is_fix', 'Uma destas propostas corrige um pull request que já está aberto. Aprova-a sozinha.');
    if (asked.some(c => (c.files || []).some(f => f.sensitive)) && !confirmed) throw refuse(409, 'sensitive', 'Há propostas que mexem em partes sensíveis do site. Confirma que as viste.');
    const taken = [];
    let pull, kept, left;
    try {
        for (const { id } of asked) taken.push(await take(id));
        const main = (await github.get('/git/ref/heads/main')).object.sha;
        let entries;
        ({ entries, kept, left } = await together(taken, main));
        if (!kept.length) throw refuse(409, 'clash', 'Nenhuma destas propostas se consegue juntar ao que está agora em main. Aprova-as uma a uma: o painel pede aos agentes que as refaçam.');
        if (!entries.length) throw refuse(409, 'nothing', 'O que estas propostas mudam já está em main.');
        const tree = await treeOver(main, entries);
        const title = kept.length === 1 ? kept[0].title : `Junta ${kept.length} alterações ao site`;
        // The same ones over the same main are the same branch, however often it is tried.
        const mark = crypto.createHash('sha1').update([main, ...kept.map(c => c.id)].join()).digest('hex').slice(0, 8);
        pull = await openPull({
            branch: `agent/juntar-alteracoes-${mark}`, tree: tree.sha, parent: main, message: `${title}\n\n${kept.map(c => `- ${c.title}`).join('\n')}`, title,
            body: bodyOfAll(kept), about: { changes: kept.map(c => ({ id: c.id, title: c.title })), clash: null },
        });
    } catch (err) {
        // One decided meanwhile is no fault of the others.
        const why = ['decided', 'busy'].includes(err.code) ? {} : err;
        await Promise.all(taken.map(({ id }) => (why === err ? putBack(id, err) : settle(id, 'pending'))));
        throw err;
    }
    await Promise.all(left.map(({ id, why }) => settle(id, 'pending', { error: why })));
    await eight(kept, change => opened(change, pull, { joint: true }));
    await feed.say('pull-opened', pull.title, `alteracoes/pr-${pull.number}`);
    return { pr: pull.number, left };
}

/* ---- making the tests of a joint pull request pass ------------------------------ */

const movedOn = () => refuse(409, 'moved', 'Este pull request mudou desde que o abriste. Vê o que há de novo e tenta outra vez.');

/** Of the run asked to fix it: whether it is at it, or left a proposal to be decided. */
async function fixOf({ fix }) {
    if (!fix) return { state: 'none' };
    const [proposal, run] = await Promise.all([rtdb.get(`${path(fix)}/status`), rtdb.get(`coach/_admin/runs/${fix}/status`)]);
    const state = proposal ? (['pending', 'answer', 'opening'].includes(proposal) ? 'ready' : 'none') : run && !['done', 'partial', 'stopped', 'failed'].includes(run) ? 'working' : 'none';
    return state === 'none' ? { state } : { state, run: fix };
}

/**
 * What a run that is to fix a joint pull request starts from.
 * @param sha  the commit on the owner's screen; without it, another try at the same fix
 */
async function toFix(number, sha) {
    const pull = await look(number);
    if (!pull.open) throw refuse(409, 'not_open', 'Este pull request já não está aberto.');
    if (sha) {
        if (pull.sha !== sha) throw movedOn();
        if (!pull.fix) throw refuse(409, 'no_fix', 'Só se pede isto para um pull request que junta várias propostas e em que os testes falharam.');
        if (pull.fix.state !== 'none') throw refuse(409, 'taken', 'Já há um agente ou uma proposta a tratar disto.');
    }
    return { pull: number, sha: pull.sha };
}
const noteFix = (number, run) => rtdb.patch(`${PULLS}/${number}`, { fix: run });

/**
 * The files that are different in a pull request, in parts that fit in an answer.
 * Always the same for the same commit.
 * @returns { commit, baseCommit, parts: [[{ path, mode, sha }]] }, sha being null for one it deletes
 */
async function partsOf({ sha }) {
    const base = (await github.get(`/compare/main...${sha}?per_page=1&page=2`)).merge_base_commit.sha;
    const [before, after] = await Promise.all([base, sha].map(siteAt)), parts = [];
    let room = 0;
    for (const name of [...new Set([...before.keys(), ...after.keys()])].sort()) {
        const was = before.get(name), now = after.get(name);
        if (was && now && was.sha === now.sha && was.mode === now.mode) continue;
        const size = (now && now.size) || 0;
        if (!parts.length || size > room) { parts.push([]); room = PAGE_BYTES; }
        room -= size;
        parts.at(-1).push({ path: name, mode: now ? now.mode : null, sha: now ? now.sha : null });
    }
    return { commit: sha, baseCommit: base, parts };
}
/** One of those parts with what is in the files, as the agent's program takes them. */
async function partOf(fixes, n) {
    const part = (await partsOf(fixes)).parts[n];
    return part ? eight(part, async ({ path: name, mode, sha }) => (sha === null ? { path: name, op: 'delete' }
        : { path: name, op: 'put', mode, encoding: 'base64', content: (await github.get(`/git/blobs/${sha}`, { raw: true })).toString('base64') })) : null;
}

/** An approved fix goes into the pull request it is for. After one cut short, it finds its files there and goes on. */
async function addTo(change) {
    const { id, title, summary, fixes: { pull: number } } = change;
    try {
        const { state, head: { ref, sha } } = await github.get(`/pulls/${number}`);
        if (state !== 'open') throw refuse(409, 'not_open', `O pull request ${number}, que esta proposta corrige, já não está aberto. Rejeita-a: já não serve.`);
        // It may have got what was new in main while the agent worked.
        const { entries, left } = await together([change], sha);
        if (left.length) throw refuse(409, 'clash', `O pull request ${number} mudou entretanto nas mesmas linhas. Usa “Pedir diferente” para o agente a refazer.`);
        if (entries.length) {
            const tree = await treeOver(sha, entries);
            const commit = await github.post('/git/commits', { message: `${title}\n\n${summary}`, tree: tree.sha, parents: [sha] });
            try { await github.patch(`/git/refs/heads/${ref}`, { sha: commit.sha, force: false }); } catch (err) { throw err.github === 422 ? movedOn() : err; }
        }
        // From here on it goes wherever that pull request goes.
        await rtdb.transact(`${PULLS}/${number}`, now => ({ ...now, fix: null, changes: [...((now && now.changes) || []).filter(c => c.id !== id), { id, title, fix: true }] }));
    } catch (err) {
        await putBack(id, err);
        throw err;
    }
    await settle(id, 'open', { pr: number, decidedAt: Date.now() });
    await feed.say('pull-fixed', title, `alteracoes/pr-${number}`);
    return { ...change, status: 'open', pr: number };
}

/* ---- pull requests ------------------------------------------------------------ */

const STATES = { success: 'success', failure: 'failure', error: 'failure', pending: 'pending' };

const runsOf = (sha) => github.get(`/actions/workflows/tests.yml/runs?head_sha=${sha}&per_page=20`);
/** How the tests of a commit went. `broke`: they ran to the end and failed. */
function testsOf(sha, runs) {
    const run = (runs.workflow_runs || []).filter(r => r.event === 'pull_request' && r.head_sha === sha && r.path === TESTS).sort((a, b) => b.id - a.id)[0];
    const tests = !run ? 'missing' : run.status !== 'completed' ? 'pending' : run.conclusion === 'success' ? 'success' : 'failure';
    return { tests, testsUrl: run ? run.html_url : null, broke: !!run && run.conclusion === 'failure' };
}

const WHY = {
    lines: ({ files }) => `Mexe nas mesmas linhas que outra alteração que entrou primeiro (${files.join(', ')}).`,
    tests: () => 'Junta com o que entrou entretanto em main, deixou de passar nos testes.',
};
/** The way on with a pull request of several proposals: no agent made it, so none does it again. */
const APART = 'Se o fechares sem merge, as propostas voltam a ficar à tua espera: podes juntá-las outra vez ou aprová-las uma a uma.';
/** What is being done about a pull request that main left behind, without the owner. */
function behind({ change, changes, joined, clash }, sha, conflict, broke) {
    const known = clash && clash.sha === sha ? clash : null;
    if (!conflict && !(joined === sha && broke)) return { mends: false, clash: null, says: null };
    const why = known && WHY[known.why](known);
    if (known && known.run) return { mends: false, clash: known, says: `${why} Já foi pedida outra vez a um agente, a partir do que está agora em main. Quando ele acabar, recebes uma proposta nova para aprovar.` };
    if (known && !change) return { mends: false, clash: known, says: `${why} ${changes ? APART : 'Pede a um agente que faça esta alteração.'}` };
    if (known) return { mends: true, clash: known, says: `${why} O painel ainda não conseguiu pedi-la outra vez a um agente e volta a tentar.${known.error ? ` ${known.error}` : ''}` };
    if (changes && !conflict) return { mends: false, clash: null, says: `${WHY.tests()} ${APART}` };
    return { mends: true, clash: null, says: conflict ? 'O painel está a juntá-la com o que entrou entretanto em main. A seguir os testes correm outra vez.' : 'Junta com o que entrou entretanto em main, deixou de passar nos testes. O painel vai pedi-la outra vez a um agente.' };
}

/**
 * What stands between a pull request and main, in the order to deal with it.
 * @param mine  what is kept here of it, if it was opened here
 */
function gates(pull, runs, status, mine) {
    const { broke, ...tested } = testsOf(pull.head.sha, runs), { tests } = tested;
    const vercel = (status.statuses || []).find(s => s.context === 'Vercel');
    const preview = vercel ? STATES[vercel.state] : 'missing';
    const fork = !pull.head.repo || pull.head.repo.full_name !== github.REPO;
    const conflict = pull.mergeable === false;
    const { says, ...late } = behind(mine || {}, pull.head.sha, conflict, broke);
    const ours = !!mine && pull.state === 'open' && pull.base.ref === 'main';
    const stops = [
        pull.state !== 'open' && 'Este pull request já não está aberto.',
        fork && 'Vem de outro repositório. O merge faz-se no GitHub.',
        pull.base.ref !== 'main' && 'Não é para main. O merge faz-se no GitHub.',
        pull.draft && 'É um rascunho. Marca-o como pronto no GitHub.',
        ours ? says : conflict && 'Tem conflitos com o que já está em main.',
        pull.mergeable == null && 'O GitHub ainda está a ver se há conflitos.',
        // GitHub does not test what has conflicts.
        tests === 'missing' && !conflict && 'Este commit ainda não foi testado.',
        tests === 'pending' && 'Os testes ainda estão a correr.',
        tests === 'failure' && !(ours && says) && `Os testes falharam.${ours && mine.changes ? ` ${APART}` : ''}`,
        preview === 'failure' && 'A Vercel não conseguiu preparar esta versão.',
    ].filter(Boolean);
    return { ...tested, preview, fork, conflict, checking: pull.mergeable == null, ...(ours ? late : { mends: false, clash: null }), stops, ready: !stops.length };
}

/** The proposals a pull request is made of. */
const proposalsIn = ({ change, changes }) => (changes ? changes.map(c => c.id) : change ? [change] : []);

async function look(number) {
    const pull = await github.get(`/pulls/${number}`, { orNull: true });
    if (!pull) throw refuse(404, 'no_pull', 'Esse pull request não existe.');
    const { sha } = pull.head;
    const [runs, status, deployed, ours] = await Promise.all([
        runsOf(sha),
        github.get(`/commits/${sha}/status`),
        // Only for the link to the preview: without it the rest still stands.
        github.get(`/deployments?sha=${sha}&per_page=1`).then(([d]) => d && github.get(`/deployments/${d.id}/statuses?per_page=1`)).catch(() => null),
        rtdb.get(`${PULLS}/${number}`),
    ]);
    const found = gates(pull, runs, status, ours);
    const url = deployed && deployed[0] && deployed[0].environment_url;
    // Only for several put together: one alone is asked again to its own agent.
    const fix = ours && ours.changes && pull.state === 'open' && found.tests === 'failure' && !found.conflict ? await fixOf(ours) : null;
    return {
        number, title: pull.title, body: pull.body || '', url: pull.html_url, branch: pull.head.ref, sha, author: pull.user ? pull.user.login : null,
        at: Date.parse(pull.created_at), open: pull.state === 'open', merged: !!pull.merged_at,
        added: pull.additions, removed: pull.deletions, files: pull.changed_files,
        previewUrl: found.preview === 'success' && url ? url : null, change: ours ? ours.change || null : null, changes: ours ? ours.changes || null : null, fix, ...found,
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
    if (pull.merged_at) await merged(change.pr, pull, [change.id]);
    else await closed(change);
    return get(change.id);
}
async function closed(change) {
    if (change.joint) {
        // It was not this one that was turned down. Unless it is already on its way again.
        let back = false;
        await rtdb.transact(path(change.id), (now) => {
            back = !!now && now.status === 'open' && now.pr === change.pr;
            return back ? { ...now, status: 'pending', pr: null, joint: null, decidedAt: null } : undefined;
        });
        if (back) await items.updateEach(change.item, { status: 'in_progress' });
        return;
    }
    await settle(change.id, 'closed', {});
    await release(change);
}

/* ---- merging, and what comes after --------------------------------------------- */

/** The commit a pull request became in main. GitHub no longer says it in the pull request itself. */
async function commitOf(number) {
    const made = new RegExp(`\\(#${number}\\)$|^Merge pull request #${number} `);
    return (await github.get('/commits?sha=main&per_page=100')).find(c => made.test(c.commit.message.split('\n')[0])) || null;
}

/**
 * @param ids  the proposals in it to be seen to
 * @param sha  the commit it became, when it is known
 */
async function merged(number, pull, ids, uid, sha) {
    const commit = sha ? await github.get(`/git/commits/${sha}`) : await commitOf(number);
    if (commit) {
        const { change, changes } = await rtdb.get(`${PULLS}/${number}`) || {};
        await rtdb.transact(`${RELEASES}/${number}`, row => (row ? undefined : {
            at: Date.parse(pull.merged_at) || Date.now(), by: uid || null, title: pull.title, sha: commit.sha, before: commit.parents[0].sha, change: change || (!changes && ids[0]) || null, changes: changes ? changes.map(c => c.id) : null, state: 'publishing',
        }));
    }
    for (const id of ids) {
        const { item } = await settle(id, 'merged', {}).then(() => get(id));
        // Too old to be followed: it has been out for long.
        if (!commit) await items.settled(item);
    }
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
    await merged(number, await github.get(`/pulls/${number}`), proposalsIn(pull), uid, done && done.sha);
    await feed.say('merged', pull.title, `alteracoes/pr-${number}`);
}

/** The same as mend() for one, because the owner asked: also when it would fit as it is. */
async function update(number, sha) {
    const moved = () => refuse(409, 'moved', 'Este pull request mudou desde que o abriste. Vê o que há de novo e tenta outra vez.');
    const pull = await look(number);
    if (!pull.open) throw refuse(409, 'not_open', 'Este pull request já não está aberto.');
    if (pull.fork) throw refuse(409, 'fork', 'Vem de outro repositório. Atualiza-o no GitHub.');
    if (pull.sha !== sha) throw moved();
    let done;
    try { done = await bring(pull.branch, sha, true); } catch (err) { throw err.github === 422 ? moved() : err; }
    if (done.joined && await rtdb.get(`${PULLS}/${number}`)) await rtdb.patch(`${PULLS}/${number}`, { joined: done.joined, clash: null });
    if (!done.clash) return;
    if (pull.conflict || pull.checking) throw refuse(409, 'clash', WHY.lines({ files: done.clash }));
    await github.put(`/pulls/${number}/update-branch`, { expected_head_sha: sha });
}

async function close(number) {
    const pull = await look(number);
    if (!pull.open) throw refuse(409, 'not_open', 'Este pull request já não está aberto.');
    if (pull.fork) throw refuse(409, 'fork', 'Vem de outro repositório. Fecha-o no GitHub.');
    await github.patch(`/pulls/${number}`, { state: 'closed' });
    for (const id of proposalsIn(pull)) await closed(await get(id));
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
    if (!problem) for (const id of row.changes || (row.change ? [row.change] : [])) await items.settled((await get(id)).item);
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
        body: `Desfaz o pull request #${number} e deixa o site como estava antes dele.\n\n---\nPedido no painel do CubingHQ.`, about: { reverts: number },
    });
    await feed.say('pull-opened', title, `alteracoes/pr-${pull.number}`);
    return pull.number;
}

module.exports = { toFix, noteFix, partsOf, partOf, prepare, keep, get, page, diffsOf, filesOf, reject, askAgain, askedAgain, approve, approveAll, catchUp, release, pulls, look, filesIn, merge, update, mend, noteClash, close, recheck, revert, releases, gates, bodyOf, PANEL };
