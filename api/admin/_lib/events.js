/* ============================================================
   Admin panel — what the agent is doing, in plain words
   ------------------------------------------------------------
   One event of the session in, one line of the timeline out. The command
   or the text behind it goes along as `detail`, which the page keeps
   folded away.
   ============================================================ */
'use strict';

const cut = (value, max) => { const s = String(value == null ? '' : value); return s.length > max ? `${s.slice(0, max)}…` : s; };
const short = (path) => cut(String(path || '?').replace(/^\/workspace\/cubinghq\//, '').replace(/^\/mnt\/session\/outputs\//, ''), 90);
const textOf = (content) => (Array.isArray(content) ? content : []).filter(b => b && b.type === 'text').map(b => b.text).join('\n');

const COMMANDS = [
    [/\bnpm (ci|install|i)\b/, 'Instala o que os testes precisam'],
    [/\bnpm (run )?test\b/, 'Corre os testes do site'],
    [/\bgit (rev-parse|log|show|diff|status)\b/, 'Vê o histórico do código'],
    [/playwright|chromium/i, 'Experimenta o site num browser'],
    [/\bnode\b/, 'Corre um script de verificação'],
    [/\b(grep|rg|find|ls|cat|sed|head|tail)\b/, 'Procura no código'],
];

const TOOLS = {
    bash: (i) => [(COMMANDS.find(([pattern]) => pattern.test(i.command)) || [null, 'Corre um comando'])[1], i.command],
    read: (i) => [`Lê ${short(i.file_path || i.path)}`],
    write: (i) => { const file = short(i.file_path || i.path); return [file === 'report.json' ? 'Escreve o relatório' : `Guarda ${file}`]; },
    edit: (i) => [`Altera ${short(i.file_path || i.path)} na cópia de trabalho`],
    glob: (i) => ['Procura ficheiros', i.pattern],
    grep: (i) => ['Procura no código', i.pattern],
    web_search: (i) => [`Pesquisa na web: “${cut(i.query, 120)}”`],
    web_fetch: (i) => [`Abre ${cut(i.url, 160)}`],
};

const STOPPED = {
    end_turn: 'O agente acabou.',
    budget_reached: 'Chegou ao limite de custo e parou.',
    retries_exhausted: 'Parou: o modelo não respondeu depois de várias tentativas.',
    refusal: 'Parou: o modelo recusou continuar por motivos de segurança.',
    requires_action: 'Está à espera de uma resposta tua.',
};
const GRADES = {
    satisfied: 'O avaliador aprovou o relatório.',
    needs_revision: 'O avaliador pediu melhorias ao relatório.',
    max_iterations_reached: 'O avaliador ainda via melhorias a fazer, mas as revisões acabaram.',
    failed: 'O avaliador não aprovou o relatório.',
    interrupted: 'A avaliação foi interrompida.',
};

const LINES = {
    'user.message': (e) => ['state', 'Pedido enviado ao agente', textOf(e.content)],
    'user.interrupt': () => ['state', 'Pediste para parar'],
    'agent.message': (e) => (textOf(e.content).trim() ? ['say', cut(textOf(e.content).trim(), 4000)] : null),
    'agent.tool_use'(e) {
        const describe = Object.hasOwn(TOOLS, e.name) && TOOLS[e.name];
        return ['step', ...(describe ? describe(e.input || {}) : [`Usa a ferramenta ${cut(e.name, 40)}`])];
    },
    // Only when it went wrong; the page marks the step it belongs to.
    'agent.tool_result': (e) => (e.is_error ? ['error', 'Este passo deu erro', textOf(e.content)] : null),
    'agent.thread_context_compacted': () => ['state', 'Resumiu o que já fez, para poder continuar'],
    'session.status_running': () => ['state', 'O agente está a trabalhar'],
    'session.status_rescheduled': () => ['state', 'A máquina do agente foi reiniciada'],
    'session.status_idle': (e) => ['state', STOPPED[e.stop_reason && e.stop_reason.type] || 'O agente parou.'],
    'session.status_terminated': () => ['problem', 'A sessão terminou com um erro.'],
    'session.error': (e) => ['problem', 'A Anthropic teve um problema neste passo.', e.error && e.error.message],
    'span.outcome_evaluation_start': () => ['state', 'Um avaliador está a rever o relatório'],
    'span.outcome_evaluation_end': (e) => ['state', GRADES[e.result] || 'A avaliação acabou.', e.explanation],
};

/** @returns {id, at, kind, text, detail, of} or null when there is nothing to tell */
function describe(event) {
    const line = Object.hasOwn(LINES, event.type) && LINES[event.type](event);
    if (!line) return null;
    const [kind, text, detail] = line;
    return { id: event.id, at: event.processed_at || null, kind, text, detail: detail ? cut(detail, 3000) : null, of: event.tool_use_id || null };
}

module.exports = { describe, TYPES: Object.keys(LINES) };
