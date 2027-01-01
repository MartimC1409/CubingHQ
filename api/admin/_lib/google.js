/* ============================================================
   Admin panel — the one way to Google
   ------------------------------------------------------------
     coach/_admin/google   { refresh, adsense, search, at, uid }

   One sign-in with Google, by the owner, for the two things the panel
   reads: AdSense and Search Console. Both permissions are the read-only
   ones. AdSense takes no service account, so it has to be a person.

   What is kept is the refresh token, and it is worth nothing without
   GOOGLE_ADMIN_CLIENT_SECRET, which is only in the environment. Neither
   goes to the page.

   Google sends the owner back to /admin/ and not to an address of the
   API: the session's cookie is SameSite=Strict, so it does not come along
   when the browser arrives from another site. The page is what hands the
   code over, like any other change.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { sessionSecret } = require('./config.js');

const PATH = 'coach/_admin/google';
const PRODUCTS = {
    adsense: { name: 'AdSense', api: 'AdSense Management API', host: 'adsense.googleapis.com', scope: 'https://www.googleapis.com/auth/adsense.readonly' },
    search: { name: 'Search Console', api: 'Google Search Console API', host: 'searchconsole.googleapis.com', scope: 'https://www.googleapis.com/auth/webmasters.readonly' },
};
const SHAPES = { GOOGLE_ADMIN_CLIENT_ID: /^[\w-]+\.apps\.googleusercontent\.com$/, GOOGLE_ADMIN_CLIENT_SECRET: /^[\w-]{16,}$/ };

const read = (name) => String(process.env[name] || '').trim();
const stateOf = (name) => (SHAPES[name].test(read(name)) ? 'ok' : read(name) ? 'invalid' : 'missing');
/** { name: 'ok' | 'missing' | 'invalid' } */
const variables = () => Object.fromEntries(Object.keys(SHAPES).map(name => [name, stateOf(name)]));
const isReady = () => Object.values(variables()).every(state => state === 'ok');
const requireReady = () => { if (!isReady()) throw refuse(409, 'no_google', 'Falta configurar a ligação à Google. Abre as Definições para veres como.'); };

const AGAIN = 'Abre as Definições e carrega em “Ligar outra vez”.';
const SLOW_DOWN = 'A Google pediu para abrandar. Tenta outra vez daqui a uns minutos.';
const noAnswer = () => refuse(502, 'google', 'A Google não respondeu. Tenta outra vez daqui a pouco.');

/* ---- signing in ------------------------------------------------------------ */

const TRADE_ERRORS = {
    invalid_client: 'A Google não aceitou o GOOGLE_ADMIN_CLIENT_ID com o GOOGLE_ADMIN_CLIENT_SECRET. Confirma os dois na Vercel.',
    unauthorized_client: 'A Google não aceitou o GOOGLE_ADMIN_CLIENT_ID com o GOOGLE_ADMIN_CLIENT_SECRET. Confirma os dois na Vercel.',
    redirect_uri_mismatch: 'O endereço de regresso não está na Google. Vê o primeiro passo nas Definições.',
};

/** A code, or a refresh token, for an access token. */
async function trade(fields, ended) {
    let res, data;
    try {
        res = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15 * 1000),
            body: new URLSearchParams({ ...fields, client_id: read('GOOGLE_ADMIN_CLIENT_ID'), client_secret: read('GOOGLE_ADMIN_CLIENT_SECRET') }),
        });
        data = await res.json();
    } catch (err) {
        console.error('[admin] google: no answer: token', err.name);
        throw noAnswer();
    }
    if (res.ok && data && data.access_token) return data;
    const { error, error_description: said } = data || {};
    const detail = `${res.status} token: ${error || ''} ${said || ''}`.trim().slice(0, 300);
    console.error('[admin] google:', detail);
    if (error === 'invalid_grant') throw refuse(409, 'google_ended', ended, { detail });
    throw refuse(502, 'google', TRADE_ERRORS[error] || (res.status === 429 ? SLOW_DOWN : 'A Google recusou o pedido.'), { detail });
}

const STATE_MS = 15 * 60 * 1000;
const sign = (sid, until) => crypto.createHmac('sha256', sessionSecret()).update(`cubinghq:admin-google:v1:${sid}:${until}`).digest('base64url');
const backTo = (host) => `https://${host}/admin/`;

/** Where to send the owner. The state ties the way back to this session, and to the next 15 minutes. */
function begin(sid, host) {
    requireReady();
    const until = Date.now() + STATE_MS;
    return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: read('GOOGLE_ADMIN_CLIENT_ID'), redirect_uri: backTo(host), response_type: 'code', scope: Object.values(PRODUCTS).map(p => p.scope).join(' '),
        access_type: 'offline', prompt: 'consent', state: `${until}.${sign(sid, until)}`,
    })}`;
}

/** The way back: keeps the connection and says what it can read. */
async function finish({ uid, sid }, host, code, state) {
    requireReady();
    const [until, given = ''] = state.split('.'), wanted = Buffer.from(sign(sid, until)), got = Buffer.from(given);
    if (!(Number(until) > Date.now()) || got.length !== wanted.length || !crypto.timingSafeEqual(got, wanted)) throw refuse(409, 'bad_state', 'Este pedido à Google passou do prazo ou é de outra sessão. Carrega outra vez em “Ligar à Google”.');
    const answer = await trade({ grant_type: 'authorization_code', code, redirect_uri: backTo(host) }, 'Este pedido à Google já foi usado ou passou do prazo. Carrega outra vez em “Ligar à Google”.');
    const scopes = String(answer.scope || '').split(' ');
    const can = Object.fromEntries(Object.entries(PRODUCTS).map(([id, p]) => [id, scopes.includes(p.scope)]));
    if (!Object.values(can).some(Boolean)) throw refuse(409, 'google_scope', 'Não marcaste nenhuma das autorizações, por isso não há nada para ler. Carrega outra vez em “Ligar à Google” e marca as duas.');
    if (!answer.refresh_token) throw refuse(502, 'google', 'A Google não deu uma ligação que dure. Carrega outra vez em “Ligar à Google”.');
    // The connection before this one is not revoked: for Google that would end this one too.
    await rtdb.set(PATH, { refresh: answer.refresh_token, ...can, at: Date.now(), uid });
    return can;
}

const connection = () => rtdb.get(PATH);
/** What the page may know of it. */
const describe = (row) => row && { at: row.at, adsense: row.adsense === true, search: row.search === true };

/** @returns whether Google was told too */
async function disconnect() {
    const row = await connection();
    if (!row) return true;
    await rtdb.del(PATH);
    try {
        const res = await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15 * 1000), body: new URLSearchParams({ token: row.refresh }) });
        // 400 is a token that had already ended.
        return res.ok || res.status === 400;
    } catch (err) { return false; }
}

/* ---- asking ------------------------------------------------------------------- */

const NONE = { refresh: null, until: 0, token: null };
let access = NONE;
/** Good for an hour, and asked for once however many questions are waiting for it. */
function tokenFor(row) {
    if (access.refresh === row.refresh && Date.now() < access.until) return access.token;
    const mine = access = { refresh: row.refresh, until: Infinity, token: null };
    mine.token = trade({ grant_type: 'refresh_token', refresh_token: row.refresh }, `A Google terminou esta ligação. ${AGAIN}`)
        .then((answer) => { mine.until = Date.now() + (Number(answer.expires_in) || 0) * 1000 - 60 * 1000; return answer.access_token; });
    mine.token.catch(() => { if (access === mine) access = NONE; });
    return mine.token;
}

function why({ name, api }, status, reasons) {
    if (reasons.some(r => r === 'SERVICE_DISABLED' || r === 'accessNotConfigured')) return ['api_off', `Falta ativar a ${api} no projeto da Google. Depois de a ativares, espera uns minutos.`];
    if (reasons.some(r => r === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT')) return ['google_scope', `Falta a autorização para ver o ${name}. ${AGAIN}`];
    if (status === 401) return ['google_ended', `A Google terminou esta ligação. ${AGAIN}`];
    if (status === 429 || reasons.some(r => /rateLimit|quota/i.test(r))) return ['google', SLOW_DOWN];
    if (status === 403 || status === 404) return ['google', `Esta conta Google não tem acesso ao ${name} do site.`];
    if (status >= 500) return ['google', 'A Google está com problemas. Tenta outra vez daqui a pouco.'];
    return ['google', `O ${name} recusou o pedido.`];
}

/**
 * Everything asked here only reads, so what gets no answer is asked again once.
 * @param product  'adsense' or 'search'
 * @param row      from connection()
 * @param body     sent as JSON, for a question that does not fit in an address
 */
async function ask(product, row, path, body) {
    requireReady();
    const about = PRODUCTS[product];
    if (!row[product]) throw refuse(409, 'google_scope', `Ao ligar a Google não deste autorização para ver o ${about.name}. ${AGAIN}`);
    for (let again = true; ; again = false) {
        const token = await tokenFor(row);
        let res, data;
        try {
            res = await fetch(`https://${about.host}${path}`, {
                method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20 * 1000),
                headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
            });
            data = await res.json();
        } catch (err) {
            if (again) continue;
            console.error('[admin] google: no answer:', about.host, path.split('?')[0], err.name);
            throw noAnswer();
        }
        if (res.ok) return data;
        // A token can end before its time: another one settles whether the connection did too.
        if (again && res.status === 401) access = NONE;
        if (again && (res.status === 401 || res.status >= 500)) continue;
        const error = (data && data.error) || {};
        const reasons = [...(error.details || []), ...(error.errors || [])].map(d => d && d.reason).filter(Boolean);
        const detail = `${res.status} ${about.host}${path.split('?')[0]}: ${error.message || ''} ${reasons.join(', ')}`.trim().slice(0, 300);
        console.error('[admin] google:', detail);
        const [code, message] = why(about, res.status, reasons);
        throw refuse(502, code, message, { detail });
    }
}

module.exports = { variables, begin, finish, connection, describe, disconnect, ask };
