/* ============================================================
   Admin panel — the one way to GitHub
   ------------------------------------------------------------
   Only this repository, with a fine-grained token that can write files
   and pull requests in it and nothing else. It is read here, sent to
   api.github.com and never to the page or to an agent.

   A read that gets no answer is asked again once. A write is not: it may
   have been done, and only the caller knows how to find out. Its error
   says `unsure`.
   ============================================================ */
'use strict';

const { refuse } = require('./guard.js');

const REPO = 'MartimC1409/CubingHQ';
const OWNER = REPO.split('/')[0];
const read = () => String(process.env.GITHUB_ADMIN_TOKEN || '').trim();
// A classic token opens every repository of the account: not that one.
const token = () => (/^github_pat_\w{20,}$/.test(read()) ? read() : null);
const connection = () => (token() ? 'ok' : read() ? 'invalid' : 'missing');

const WHERE = 'Cria outro como está nas Definições do painel e troca-o na Vercel.';
const NAMES = { contents: 'Contents', pull_requests: 'Pull requests', actions: 'Actions', statuses: 'Commit statuses', deployments: 'Deployments', workflows: 'Workflows' };
function why(status, message, headers) {
    if (status === 401) return `O GitHub não aceitou o GITHUB_ADMIN_TOKEN: passou do prazo ou foi apagado. ${WHERE}`;
    if (status === 429 || (status === 403 && (/rate limit/i.test(message) || headers.get('x-ratelimit-remaining') === '0'))) return 'O GitHub pediu para abrandar. Tenta outra vez daqui a uns minutos.';
    if (status === 403 && /not accessible/i.test(message)) {
        const wanted = String(headers.get('x-accepted-github-permissions') || '').split(/[;,]\s*/).filter(Boolean)
            .map(p => p.split('=')).map(([name, level]) => `${NAMES[name] || name} (${level === 'write' ? 'Read and write' : 'Read-only'})`);
        return `Falta uma permissão ao token do GitHub${wanted.length ? `: ${wanted.join(', ')}` : ''}. ${WHERE}`;
    }
    if (status === 404) return 'O GitHub não encontrou o que o painel pediu.';
    if (status >= 500) return 'O GitHub está com problemas. Tenta outra vez daqui a pouco.';
    return 'O GitHub recusou o pedido.';
}

/** When the token ends, as GitHub said in its last answer. */
let expiry = null;
function noteExpiry(value) {
    const [, date, time, zone] = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) (UTC|[+-]\d{4})$/.exec(value || '') || [];
    if (date) expiry = Date.parse(`${date}T${time}${zone === 'UTC' ? 'Z' : `${zone.slice(0, 3)}:${zone.slice(3)}`}`);
}

/**
 * @param path    after /repos/<owner>/<repo>
 * @param raw     the bytes of a file instead of JSON
 * @param orNull  null when GitHub says it does not exist
 * @throws with `github`, the status it answered, or `unsure`
 */
async function ask(method, path, { body, raw = false, orNull = false } = {}) {
    if (!token()) throw refuse(409, 'no_github', 'Falta ligar o painel ao GitHub. Abre as Definições para veres como.');
    for (let again = method === 'GET'; ; again = false) {
        let res, data;
        try {
            res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
                method, redirect: 'error', signal: AbortSignal.timeout(20 * 1000),
                headers: {
                    Authorization: `Bearer ${token()}`, 'User-Agent': 'admin-panel', 'X-GitHub-Api-Version': '2026-03-10',
                    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body && { 'Content-Type': 'application/json' }),
                },
                body: body && JSON.stringify(body),
            });
            const bytes = Buffer.from(await res.arrayBuffer());
            data = raw && res.ok ? bytes : bytes.length ? JSON.parse(bytes) : null;
        } catch (err) {
            if (again) continue;
            console.error('[admin] github: no answer:', method, path.split('?')[0], err.name);
            throw Object.assign(refuse(502, 'github', 'O GitHub não respondeu. Tenta outra vez daqui a pouco.'), { unsure: method !== 'GET' });
        }
        noteExpiry(res.headers.get('github-authentication-token-expiration'));
        if (res.ok) return data;
        if (orNull && res.status === 404) return null;
        if (again && res.status >= 500) continue;
        const said = [data && data.message, ...((data && Array.isArray(data.errors) && data.errors) || []).map(e => e && (e.message || e.code))].filter(Boolean).join('; ');
        const detail = `${res.status} ${method} ${path.split('?')[0]}: ${said}`.replace(/github_pat_\w+/g, '[token]').slice(0, 300);
        console.error('[admin] github:', detail);
        throw Object.assign(refuse(502, 'github', why(res.status, said, res.headers), { detail }), { github: res.status, said, unsure: method !== 'GET' && res.status >= 500 });
    }
}

const get = (path, options) => ask('GET', path, options);
const post = (path, body) => ask('POST', path, { body });
const put = (path, body) => ask('PUT', path, { body });
const patch = (path, body) => ask('PATCH', path, { body });

module.exports = { get, post, put, patch, connection, isReady: () => !!token(), expires: () => expiry, REPO, OWNER };
