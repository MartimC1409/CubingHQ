/* ============================================================
   Admin panel — is the site up?
   ------------------------------------------------------------
   What a visitor would get, asked from the server: the main pages and the
   two endpoints that say whether the rest works. Used by the first screen
   and after every publication.
   ============================================================ */
'use strict';

const HOME = 'https://www.thecubinghq.com';
const CHECKS = [
    { name: 'Página principal', path: '/', holds: /<title>/i },
    { name: 'Timer', path: '/timer.html', holds: /<title>/i },
    { name: 'Guias', path: '/guides/', holds: /<title>/i },
    { name: 'Contas', path: '/api/auth/health', json: (body) => body.ok === true },
    { name: 'Batalhas', path: '/api/battle', json: (body) => body.ok === true },
];
const KEEP_MS = 60 * 1000;

async function one({ name, path, holds, json }) {
    const began = Date.now();
    let problem = null;
    try {
        const res = await fetch(`${HOME}${path}`, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(12 * 1000) });
        const text = await res.text();
        if (!res.ok) problem = `respondeu ${res.status}`;
        else if (json ? !json(JSON.parse(text)) : !holds.test(text)) problem = 'respondeu outra coisa';
    } catch (err) {
        problem = err.name === 'TimeoutError' ? 'não respondeu a tempo' : err instanceof SyntaxError ? 'respondeu outra coisa' : 'sem ligação';
    }
    return { name, path, ok: !problem, problem, ms: Date.now() - began };
}

let last = { at: 0, checks: null };
/** @param now  do not settle for an answer from the last minute */
async function check({ now = false } = {}) {
    if (now || Date.now() - last.at > KEEP_MS || Date.now() < last.at) last = { at: Date.now(), checks: await Promise.all(CHECKS.map(one)) };
    return last;
}

module.exports = { check, HOME };
