/* ============================================================
   Admin panel — starting the agent's task on Claude
   ------------------------------------------------------------
   The agent is a scheduled task of Claude Code on the owner's own Claude
   subscription, with an API trigger: one request starts a session. There
   is no API key here and nothing is billed apart. The token can do only
   that, for that one task: it cannot read a session or stop it.

   Asking twice starts two, and there is no way to ask whether it began.
   An answer that does not come is therefore not a no: the agent reports
   to the panel by itself (hear() in runs.js) if it is there.
   ============================================================ */
'use strict';

const { refuse } = require('./guard.js');

const read = (name) => String(process.env[name] || '').trim();
/** The task's id, out of the address Claude shows, so the request can only go to Anthropic. */
const task = () => (read('SCOUT_URL').match(/(?:^|\/)(trig_[A-Za-z0-9]+)(?:\/fire\/?)?$/) || [])[1] || null;
const token = () => (/^sk-ant-[\w-]+$/.test(read('SCOUT_TOKEN')) ? read('SCOUT_TOKEN') : null);

/** Each variable: ok, missing, or invalid when it holds something else. */
const connections = () => Object.fromEntries([['SCOUT_URL', task()], ['SCOUT_TOKEN', token()]]
    .map(([name, usable]) => [name, usable ? 'ok' : read(name) ? 'invalid' : 'missing']));
const isReady = () => !!(task() && token());

const TASKS = 'claude.ai/code/routines';
/** 429 for what is asked too often; how a spent plan is refused is not written down anywhere, so its words count too. */
const isLimit = (status, message) => status === 429 || /\b(usage|rate|session|weekly|5-hour) limit\b/i.test(message);
function why(status, message) {
    if (isLimit(status, message)) return 'Chegaste a um limite de utilização do Claude.';
    if (status === 400 && /paus/i.test(message)) return `A tarefa do agente está em pausa no Claude. Volta a ligá-la em ${TASKS}.`;
    if (status === 401) return `O Claude não aceitou o SCOUT_TOKEN. Gera outro na tarefa, em ${TASKS}, e troca-o na Vercel.`;
    if (status === 403) return 'A tua conta do Claude não deixa iniciar tarefas desta forma. Confirma que a subscrição está ativa e que o Claude Code na web está ligado.';
    if (status === 404) return `O Claude não encontrou a tarefa. Confirma o SCOUT_URL na Vercel com o endereço que aparece em ${TASKS}.`;
    if (status === 503) return 'O Claude está com muita procura. Tenta outra vez daqui a uns minutos.';
    return 'O Claude recusou o pedido para iniciar o agente.';
}

/**
 * Starts a session of the task.
 * @returns its id, or null when it is not known whether it started
 * @throws when it certainly did not. For lack of usage the error is `limited`,
 *         with the time it comes back in `until` when Claude says it.
 */
async function fire(text) {
    let res, body;
    try {
        res = await fetch(`https://api.anthropic.com/v1/claude_code/routines/${task()}/fire`, {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30 * 1000),
            headers: {
                Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json',
                'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01',
            },
            body: JSON.stringify({ text }),
        });
        body = await res.json();
    } catch (err) {
        console.error('[admin] claude: no answer:', err.name);
        if (!res || res.ok) return null;
    }
    if (res.ok) {
        const id = String((body && body.claude_code_session_id) || '');
        return /^session_[A-Za-z0-9]+$/.test(id) ? id : null;
    }
    const { type = '', message = '' } = (body && body.error) || {};
    const detail = `${res.status} ${type}: ${message}`.replace(/sk-ant-[\w-]+/g, '[token]').slice(0, 300);
    console.error('[admin] claude:', detail);
    if (res.status >= 500 && res.status !== 503) return null;
    const seconds = Number(res.headers.get('retry-after'));
    throw Object.assign(refuse(502, 'claude', why(res.status, String(message)), { detail }), { limited: isLimit(res.status, String(message)), until: seconds > 0 ? Date.now() + seconds * 1000 : null });
}

module.exports = { fire, connections, isReady };
