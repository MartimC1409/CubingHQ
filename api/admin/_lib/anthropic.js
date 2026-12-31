/* ============================================================
   Admin panel — the one way to the Claude API
   ------------------------------------------------------------
   The key never leaves the server. Reads are retried once; a write never
   is, because a request that timed out may still have worked: whoever
   writes looks at what is there before trying again.
   ============================================================ */
'use strict';

const { refuse } = require('./guard.js');

const READ = { maxRetries: 1, timeout: 15000 };
const WRITE = { maxRetries: 0, timeout: 40000 };
const FILES_BETA = 'managed-agents-2026-04-01';

const key = () => String(process.env.ANTHROPIC_API_KEY || '').trim();
const webhookKey = () => String(process.env.ANTHROPIC_WEBHOOK_SIGNING_KEY || '').trim();

function client() {
    if (!key()) throw refuse(409, 'no_key', 'Falta a chave da Anthropic. Cria a variável ANTHROPIC_API_KEY na Vercel, só em Production, e publica de novo.');
    // Loaded here so that signing in does not wait for it.
    const { Anthropic } = require('@anthropic-ai/sdk');
    // Named, so that no other variable of the machine can redirect it.
    return new Anthropic({ apiKey: key(), authToken: null, baseURL: 'https://api.anthropic.com' });
}

/** The request may have been carried out even though it failed. */
const mayHaveWorked = (err) => !err.status || err.status === 408 || err.status >= 500;

/** What went wrong over there, in words that say what to do. The original goes along as a technical detail. */
function explain(err) {
    if (!(err instanceof require('@anthropic-ai/sdk').APIError)) return err;   // one of ours, or a mistake of ours
    const said = String((err.error && err.error.error && err.error.error.message) || err.message || '').slice(0, 500);
    const because = (code, message) => refuse(502, code, message, { detail: said });
    if (err.status === 401) return because('bad_key', 'A Anthropic não aceitou a chave. Confirma ANTHROPIC_API_KEY na Vercel e publica de novo.');
    if (/credit balance|billing/i.test(said)) return because('no_credit', 'Falta saldo na Claude Console. Carrega saldo e tenta outra vez.');
    if (/retention/i.test(said)) return because('retention', 'Este modelo exige que a Anthropic guarde os dados durante 30 dias, e a tua organização não o permite. Muda isso na Claude Console ou escolhe outro modelo.');
    if (err.status === 403) return because('forbidden', 'A chave da Anthropic não tem autorização para isto. Confirma na Claude Console a que workspace pertence.');
    if (err.status === 429) return because('busy', 'A Anthropic está a receber pedidos a mais. Espera um minuto e tenta outra vez.');
    if (!err.status || err.status >= 500) return because('unreachable', 'A Anthropic não respondeu. Tenta outra vez daqui a pouco.');
    return because('refused', 'A Anthropic recusou o pedido. O detalhe técnico diz porquê.');
}

/** An action that talks to Anthropic, with its errors explained. */
const talking = (action) => async (...args) => {
    try { return await action(...args); } catch (err) { throw explain(err); }
};

module.exports = { client, talking, explain, mayHaveWorked, webhookKey, hasKey: () => !!key(), READ, WRITE, FILES_BETA };
