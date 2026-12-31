/* What the admin panel's tests run against instead of the outside world:
   the Firebase REST dialect the panel uses (versions, conditional writes,
   key ranges), the WCA's "who am I", the one request that starts the
   agent's task on Claude, as much of GitHub as the panel uses, the site
   itself, and a clock that can be moved.

   Used by scripts/test_admin_*.js and scripts/admin_e2e.js. Nothing here
   reaches the network: an address it does not know throws. */
'use strict';

process.env.AUTH_SIGNING_SECRET = 'test-signing-secret';
process.env.FIREBASE_DB_URL = 'https://db.example.com';
process.env.FIREBASE_DB_SECRET = 'legacy-secret';

const HOST = 'www.thecubinghq.com';
const OWNER = 'acct_owner';
const PASSWORD = 'uma password só de testes';

function configure() {
    process.env.ADMIN_UIDS = `${OWNER}, wca_2020TEST01`;
    process.env.ADMIN_PASSWORD = PASSWORD;
    process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret-of-32-chars-or-more';
    process.env.SCOUT_URL = `https://api.anthropic.com/v1/claude_code/routines/${claude.TASK}/fire`;
    process.env.SCOUT_TOKEN = claude.TOKEN;
    process.env.GITHUB_ADMIN_TOKEN = github.TOKEN;
}

/* ---- the clock ---------------------------------------------------- */

const realNow = Date.now;
let ahead = 0;
Date.now = () => realNow() + ahead;
const clock = { advance(ms) { ahead += ms; } };

/* ---- the database -------------------------------------------------- */

let data = {};
const versionOf = (value) => (value === undefined ? 'null_etag'
    : require('crypto').createHash('sha1').update(JSON.stringify(value)).digest('base64'));

function at(parts) {
    return parts.reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), data);
}
/** Firebase keeps no nulls, no empty objects and no empty lists, at any depth. */
function stored(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.length ? value.map(stored) : null;
    const kept = Object.entries(value).map(([k, v]) => {
        if (/[.$#[\]/]/.test(k)) throw new Error(`Firebase does not take the key ${k}`);
        return [k, stored(v)];
    }).filter(([, v]) => v !== null);
    return kept.length ? Object.fromEntries(kept) : null;
}
function put(parts, value) {
    value = stored(value);
    const parent = parts.slice(0, -1).reduce((node, key) => (node[key] = node[key] || {}), data);
    if (value === null) delete parent[parts[parts.length - 1]];
    else parent[parts[parts.length - 1]] = value;
    // An object whose last child went is gone too.
    if (parts.length > 1 && !Object.keys(parent).length) put(parts.slice(0, -1), null);
}
function range(node, query) {
    const [start, end, first, last] = ['startAt', 'endAt', 'limitToFirst', 'limitToLast'].map(name => query.get(name));
    let keys = Object.keys(node || {}).sort();
    if (start) keys = keys.filter(key => key >= JSON.parse(start));
    if (end) keys = keys.filter(key => key <= JSON.parse(end));
    if (first) keys = keys.slice(0, Number(first));
    if (last) keys = keys.slice(-Number(last));
    return keys.length ? Object.fromEntries(keys.map(key => [key, node[key]])) : null;
}

const db = {
    down: false,
    /** Called before each request; may throw, or wait. */
    before: null,
    reset() { data = {}; },
    async fetch(url, { method = 'GET', headers = {}, body } = {}) {
        if (db.down) throw new Error('unreachable');
        if (db.before) await db.before(method, url.pathname);
        const parts = url.pathname.replace(/\.json$/, '').split('/').filter(Boolean);
        const now = at(parts);
        if (headers['if-match'] && headers['if-match'] !== versionOf(now)) return new Response('{}', { status: 412 });
        if (method === 'PUT') put(parts, JSON.parse(body));
        if (method === 'PATCH') for (const [key, value] of Object.entries(JSON.parse(body))) put([...parts, key], value);
        if (method === 'DELETE') put(parts, null);
        const shallow = url.searchParams.get('shallow') === 'true' && now && typeof now === 'object';
        const answer = method !== 'GET' ? null : url.searchParams.has('orderBy') ? range(now, url.searchParams) : shallow ? Object.fromEntries(Object.keys(now).map(key => [key, true])) : now;
        return new Response(JSON.stringify(answer === undefined ? null : answer),
            { headers: headers['X-Firebase-ETag'] ? { etag: versionOf(now) } : {} });
    },
};

/* ---- the task on Claude ---------------------------------------------- */

const claude = {
    TASK: 'trig_01TestTask', TOKEN: 'sk-ant-oat01-test_token-1',
    /** Each session started: { id, text }. */
    sessions: [],
    /** Answers the next request instead: a Response, or something that throws. */
    next: null,
    reset() { claude.sessions = []; claude.next = null; claude.asked = 0; },
    asked: 0,
    problem: (status, type, message, headers) => Response.json({ type: 'error', error: { type, message } }, { status, headers }),
    async fetch(url, { method, headers, body, redirect }) {
        claude.asked++;
        const { next } = claude;
        claude.next = null;
        if (next) { const answer = await next(); if (answer) return answer; }
        if (method !== 'POST' || url.pathname !== `/v1/claude_code/routines/${claude.TASK}/fire` || redirect !== 'error') return claude.problem(404, 'not_found_error', 'no such routine');
        if (headers.Authorization !== `Bearer ${claude.TOKEN}`) return claude.problem(401, 'authentication_error', 'bad token');
        if (!headers['anthropic-version'] || headers['Content-Type'] !== 'application/json') return claude.problem(400, 'invalid_request_error', 'headers');
        const { text } = JSON.parse(body);
        if (typeof text !== 'string' || text.length > 65536) return claude.problem(400, 'invalid_request_error', 'text');
        const id = `session_${String(claude.sessions.length + 1).padStart(6, '0')}`;
        claude.sessions.push({ id, text });
        return Response.json({ type: 'routine_fire', claude_code_session_id: id, claude_code_session_url: `https://claude.ai/code/${id}` });
    },
};

/* ---- GitHub ------------------------------------------------------------ */

const sha1 = (text) => require('crypto').createHash('sha1').update(text).digest('hex');
const blobSha = (bytes) => sha1(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes]));

const { merge } = require('../api/admin/_lib/join.js');
const { linesOf } = require('../api/admin/_lib/diff.js');

/** Objects by their content, branches, pull requests; what the real one refuses, this refuses. */
const github = {
    TOKEN: 'github_pat_11TESTTOKEN0123456789_abcdefghij', EXPIRES: '2027-03-31 10:00:00 UTC',
    reset() {
        Object.assign(github, { blobs: new Map(), trees: new Map(), commits: new Map(), refs: new Map(), pulls: new Map(), runs: [], statuses: new Map(), asked: [], next: null, conflicts: new Set(), computing: 0, seq: 100, runId: 1 });
        github.refs.set('main', github.commit({ 'index.html': '<title>CubingHQ</title>\n<script src="timer.js?v=11111111"></script>\n', 'timer.js': 'const a = 1;\nconst b = 2;\n', 'old.js': 'gone\n', 'data/meta.json': '{}\n', 'package.json': '{\n  "name": "x",\n  "scripts": { "test": "node scripts/test_a.js && node scripts/test_b.js" }\n}\n' }, null, 'Start'));
    },
    blob(bytes) { const buffer = Buffer.from(bytes), sha = blobSha(buffer); github.blobs.set(sha, buffer); return sha; },
    /** files: { path: text }, on top of the parent's; null deletes. */
    commit(files, parent, message) {
        const tree = new Map(parent ? github.trees.get(github.commits.get(parent).tree) : []);
        for (const [name, text] of Object.entries(files)) { if (text === null) tree.delete(name); else tree.set(name, { mode: '100644', sha: github.blob(text) }); }
        return github.keepCommit(github.keepTree(tree), parent ? [parent] : [], message);
    },
    keepTree(tree) {
        const sha = sha1(JSON.stringify([...tree].sort(([a], [b]) => (a < b ? -1 : 1))));
        github.trees.set(sha, tree);
        return sha;
    },
    keepCommit(tree, parents, message) {
        const sha = sha1(`${tree} ${parents} ${message} ${github.commits.size}`);
        github.commits.set(sha, { tree, parents, message });
        return sha;
    },
    /** Puts more in main, as somebody else would. */
    push(files, message = 'Something else') { github.refs.set('main', github.commit(files, github.refs.get('main'), message)); return github.refs.get('main'); },
    read(branch, name) { const entry = github.trees.get(github.commits.get(github.refs.get(branch)).tree).get(name); return entry ? github.blobs.get(entry.sha).toString() : null; },
    /** A commit and all that came before it. */
    before(sha) { const all = new Set(), next = [sha]; while (next.length) { const at = next.shift(); if (!all.has(at)) { all.add(at); next.push(...github.commits.get(at).parents); } } return all; },
    /** Where two commits part. */
    baseOf(a, b) { const known = github.before(b); return [...github.before(a)].find(sha => known.has(sha)); },
    treeOf: (sha) => github.trees.get(github.commits.get(sha).tree),
    /** What git makes of main and a branch: a tree, or null when it stops at a conflict. */
    together(head) {
        const main = github.refs.get('main'), [base, ours, theirs] = [github.baseOf(main, head), main, head].map(github.treeOf), tree = new Map(ours);
        for (const name of new Set([...base.keys(), ...theirs.keys()])) {
            const [b, o, t] = [base, ours, theirs].map(x => (x.get(name) || {}).sha);
            if (t === b || t === o) continue;
            if (o === b) { if (t) tree.set(name, theirs.get(name)); else tree.delete(name); continue; }
            const { lines, clash } = b && o && t ? merge(...[b, o, t].map(sha => linesOf(github.blobs.get(sha).toString()))) : { clash: true };
            if (clash) return null;
            tree.set(name, { mode: '100644', sha: github.blob(lines.join('')) });
        }
        return tree;
    },
    line(sha) { const out = []; for (let at = sha; at; at = github.commits.get(at).parents[0]) out.push(at); return out; },
    /** The tests of a commit, and what Vercel says of it. */
    tests(sha, conclusion = 'success', more) { github.runs.push({ id: github.runId++, event: 'pull_request', head_sha: sha, path: '.github/workflows/tests.yml', status: conclusion ? 'completed' : 'in_progress', conclusion, html_url: 'https://github.com/run', ...more }); },
    vercel(sha, state) { github.statuses.set(sha, [{ context: 'Vercel', state, target_url: 'https://vercel.com/x' }]); },
    open({ branch, title = 'A pull request', files = { 'timer.js': 'const a = 3;\n' }, fork = false, draft = false, base = 'main' }) {
        github.refs.set(branch, github.commit(files, github.refs.get('main'), title));
        return github.keepPull({ title, head: branch, base, body: '' }, { fork, draft });
    },
    keepPull({ title, head, base, body }, { fork = false, draft = false } = {}) {
        const number = github.seq++;
        github.pulls.set(number, { number, title, body, base, branch: head, fork, draft, state: 'open', merged_at: null, created_at: new Date().toISOString() });
        return number;
    },
    shown(pull) {
        const sha = github.refs.get(pull.branch);
        return {
            number: pull.number, title: pull.title, body: pull.body, state: pull.state, draft: pull.draft, merged_at: pull.merged_at, created_at: pull.created_at, html_url: `https://github.com/MartimC1409/CubingHQ/pull/${pull.number}`,
            head: { ref: pull.branch, sha, repo: { full_name: pull.fork ? 'somebody/CubingHQ' : 'MartimC1409/CubingHQ' } }, base: { ref: pull.base }, user: { login: 'MartimC1409' },
            mergeable: github.computing > 0 ? (github.computing--, null) : !github.conflicts.has(pull.number) && (pull.state !== 'open' || !!github.together(sha)), additions: 1, deletions: 1, changed_files: 1,
        };
    },
    problem: (status, message, headers) => Response.json({ message }, { status, headers }),
    async fetch(url, { method = 'GET', headers, body, redirect }) {
        const path = url.pathname.replace('/repos/MartimC1409/CubingHQ', '');
        github.asked.push(`${method} ${path}`);
        const { next } = github;
        if (next) { const answer = await next(method, path); if (answer) return answer; }
        if (redirect !== 'error' || headers['X-GitHub-Api-Version'] !== '2026-03-10' || !headers['User-Agent']) return github.problem(400, 'headers');
        if (headers.Authorization !== `Bearer ${github.TOKEN}`) return github.problem(401, 'Bad credentials');
        const answer = github.route(method, path, url.searchParams, body && JSON.parse(body), headers);
        if (answer instanceof Response) return answer;
        if (Buffer.isBuffer(answer)) return new Response(answer);
        return Response.json(answer, { headers: { 'github-authentication-token-expiration': github.EXPIRES } });
    },
    route(method, path, query, body, headers) {
        const missing = github.problem(404, 'Not Found');
        const is = (verb, pattern) => (method === verb ? pattern.exec(path) : null);
        let m;
        if ((m = is('GET', /^\/compare\/(\w{40})\.\.\.main$/))) return !github.commits.has(m[1]) ? missing : { status: github.refs.get('main') === m[1] ? 'identical' : github.line(github.refs.get('main')).includes(m[1]) ? 'ahead' : 'diverged' };
        if ((m = is('GET', /^\/compare\/main\.\.\.(\w{40})$/))) {
            if (!github.commits.has(m[1])) return missing;
            const main = github.refs.get('main'), there = github.before(m[1]);
            return { behind_by: [...github.before(main)].filter(sha => !there.has(sha)).length, base_commit: { sha: main, commit: { tree: { sha: github.commits.get(main).tree } } }, merge_base_commit: { sha: github.baseOf(main, m[1]) } };
        }
        if ((m = is('PATCH', /^\/git\/refs\/heads\/(.+)$/))) {
            if (!github.refs.has(m[1])) return github.problem(422, 'Reference does not exist');
            if (body.force || !github.before(body.sha).has(github.refs.get(m[1]))) return github.problem(422, 'Update is not a fast forward');
            github.refs.set(m[1], body.sha);
            return { object: { sha: body.sha } };
        }
        if ((m = is('GET', /^\/git\/trees\/(\w{40})$/))) return github.commits.has(m[1]) ? { truncated: false, tree: [...github.trees.get(github.commits.get(m[1]).tree)].map(([name, e]) => ({ path: name, type: 'blob', ...e })) } : missing;
        if ((m = is('GET', /^\/git\/blobs\/(\w{40})$/))) return github.blobs.has(m[1]) && /raw/.test(headers.Accept) ? github.blobs.get(m[1]) : missing;
        if ((m = is('GET', /^\/git\/commits\/(\w{40})$/))) { const c = github.commits.get(m[1]); return c ? { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map(sha => ({ sha })), message: c.message } : missing; }
        if ((m = is('GET', /^\/git\/ref\/heads\/(.+)$/))) return github.refs.has(m[1]) ? { object: { sha: github.refs.get(m[1]) } } : missing;
        if (is('GET', /^\/commits$/)) return github.line(github.refs.get('main')).map(sha => ({ sha, commit: { message: github.commits.get(sha).message }, parents: github.commits.get(sha).parents.map(p => ({ sha: p })) }));
        if ((m = is('GET', /^\/commits\/(\w{40})\/status$/))) return { statuses: github.statuses.get(m[1]) || [] };
        if (is('GET', /^\/actions\/workflows\/tests\.yml\/runs$/)) return { workflow_runs: github.runs.filter(r => r.head_sha === query.get('head_sha')) };
        if (is('GET', /^\/deployments$/)) return github.statuses.has(query.get('sha')) ? [{ id: 7 }] : [];
        if (is('GET', /^\/deployments\/7\/statuses$/)) return [{ environment_url: 'https://preview.example.vercel.app' }];
        if (is('GET', /^\/pulls$/)) return [...github.pulls.values()].filter(p => (query.get('state') === 'all' || p.state === query.get('state')) && (!query.has('head') || query.get('head') === `MartimC1409:${p.branch}`)).reverse().map(github.shown);
        if ((m = /^\/pulls\/(\d+)(\/[a-z-]+)?$/.exec(path)) && !github.pulls.has(Number(m[1]))) return missing;
        const pull = m && github.pulls.get(Number(m[1]));
        if (pull && !m[2] && method === 'GET') return github.shown(pull);
        if (pull && !m[2] && method === 'PATCH') { pull.state = body.state; return github.shown(pull); }
        if (pull && m[2] === '/files' && method === 'GET') return [{ filename: 'timer.js', status: 'modified', additions: 1, deletions: 2, patch: '@@ -1,2 +1 @@\n-const a = 1;\n-const b = 2;\n+const a = 3;\n\\ No newline at end of file' }];
        if (pull && m[2] === '/update-branch' && method === 'PUT') {
            if (body.expected_head_sha !== github.refs.get(pull.branch)) return github.problem(422, 'expected head sha didn’t match current head ref.');
            const head = github.refs.get(pull.branch), tree = github.together(head);
            if (!tree) return github.problem(422, 'merge conflict between base and head');
            github.refs.set(pull.branch, github.keepCommit(github.keepTree(tree), [head, github.refs.get('main')], 'Merge main'));
            return { message: 'Updating pull request branch.' };
        }
        if (pull && m[2] === '/merge' && method === 'PUT') {
            const head = github.refs.get(pull.branch);
            if (body.sha !== head) return github.problem(409, 'Head branch was modified. Review and try the merge again.');
            const tree = github.together(head);
            if (pull.state !== 'open' || pull.draft || github.conflicts.has(pull.number) || !tree) return github.problem(405, 'Pull Request is not mergeable');
            const sha = github.keepCommit(github.keepTree(tree), [github.refs.get('main')], body.commit_title);
            github.refs.set('main', sha);
            Object.assign(pull, { state: 'closed', merged_at: new Date().toISOString(), method: body.merge_method });
            return { sha, merged: true };
        }
        if (is('POST', /^\/git\/blobs$/)) return { sha: github.blob(Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8')) };
        if (is('POST', /^\/git\/trees$/)) {
            const tree = new Map(github.trees.get(body.base_tree));
            for (const e of body.tree) {
                if (e.sha === null) { if (!tree.delete(e.path)) return github.problem(422, 'GitRPC::BadObjectState'); } else tree.set(e.path, { mode: e.mode, sha: e.sha || github.blob(e.content) });
            }
            return { sha: github.keepTree(tree) };
        }
        if (is('POST', /^\/git\/commits$/)) return github.trees.has(body.tree) && body.parents.every(p => github.commits.has(p)) ? { sha: github.keepCommit(body.tree, body.parents, body.message) } : github.problem(422, 'Tree SHA does not exist');
        if (is('POST', /^\/git\/refs$/)) {
            const name = body.ref.replace('refs/heads/', '');
            if (github.refs.has(name)) return github.problem(422, 'Reference already exists');
            github.refs.set(name, body.sha);
            return { ref: body.ref };
        }
        if (is('POST', /^\/pulls$/)) {
            if ([...github.pulls.values()].some(p => p.branch === body.head && p.state === 'open')) return github.problem(422, 'A pull request already exists');
            return github.shown(github.pulls.get(github.keepPull(body)));
        }
        return github.problem(404, `the fake does not know ${method} ${path}`);
    },
};

/* ---- the site itself ------------------------------------------------------- */

const pages = {
    /** { path: status } for the ones that are broken; or the text, for one that answers something else. */
    broken: {},
    asked: 0,
    fetch(url) {
        pages.asked++;
        const status = pages.broken[url.pathname] || 200;
        if (typeof status === 'string') return new Response(status);
        return url.pathname.startsWith('/api/') ? Response.json({ ok: status === 200 }, { status }) : new Response('<title>CubingHQ</title>', { status });
    },
};

global.fetch = async (address, options = {}) => {
    const url = new URL(address);
    if (url.hostname === 'db.example.com') return db.fetch(url, options);
    if (url.hostname === 'api.anthropic.com') return claude.fetch(url, options);
    if (url.hostname === 'api.github.com') return github.fetch(url, options);
    if (url.hostname === HOST) return pages.fetch(url);
    if (url.hostname === 'www.worldcubeassociation.org' && url.pathname === '/api/v0/me') {
        return options.headers.Authorization === 'Bearer wca-token'
            ? Response.json({ me: { id: 1, wca_id: '2020TEST01', name: 'Wanda' } })
            : new Response('{}', { status: 401 });
    }
    throw new Error(`a test tried to reach ${url.hostname}`);
};

/* ---- people and requests -------------------------------------------- */

const siteSession = require('../api/_lib/session.js');
const rate = require('../api/_lib/ratelimit.js');

const tokenFor = (uid, extra) => siteSession.issue({ uid, name: 'Ana', ...extra });

/** Accounts, no sessions, no failed attempts, no log. */
function fresh() {
    db.reset();
    db.down = false;
    db.before = null;
    claude.reset();
    github.reset();
    Object.assign(pages, { broken: {}, asked: 0 });
    rate._reset();
    configure();
    data.accounts = { [OWNER]: { name: 'Ana', email: 'ana@example.test' }, acct_other: { name: 'Bea', email: 'bea@example.test' } };
}

/**
 * One request to the real dispatcher, as the page would send it. Any
 * header can be replaced, or dropped with null.
 */
async function call(action, { method = 'POST', token, cookie, body = {}, headers = {}, query = '' } = {}) {
    const route = require('../api/admin/[action].js');
    const all = {
        host: HOST, origin: `https://${HOST}`, 'x-chq-admin': '1', 'content-type': 'application/json',
        authorization: token && `Bearer ${token}`, cookie, ...headers,
    };
    const sent = {};
    const res = { statusCode: 200, writableEnded: false, setHeader(name, value) { sent[name.toLowerCase()] = value; }, end(text) { this.text = text; this.writableEnded = true; } };
    await route({
        method, url: `/api/admin/${action}${query}`, body, socket: {},
        headers: Object.fromEntries(Object.entries(all).filter(([, value]) => value != null)),
    }, res);
    const set = sent['set-cookie'] || '';
    // A file comes as bytes; everything else is JSON.
    const isFile = Buffer.isBuffer(res.text);
    return { status: res.statusCode, body: isFile ? res.text : JSON.parse(res.text), text: String(res.text), headers: sent, setCookie: set, cookie: set.split(';')[0] };
}

/** Signs the owner in and returns the cookie to send back. */
async function signIn() {
    const r = await call('login', { token: tokenFor(OWNER), body: { password: PASSWORD } });
    if (r.status !== 200) throw new Error(`could not sign in: ${r.text}`);
    return r.cookie;
}

/** What the agent sends, with the code out of the message it was started with. */
const codeIn = (text) => (text.match(/^Código: (\S+)$/m) || [])[1];
const tell = (code, body, headers) => call('agent', { body, headers: { origin: null, 'x-chq-admin': null, authorization: `Bearer ${code}`, ...headers } });

module.exports = { claude, github, pages, codeIn, tell, HOST, OWNER, PASSWORD, configure, clock, db, fresh, tokenFor, call, signIn };
