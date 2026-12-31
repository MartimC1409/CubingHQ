/* The agent's way to the admin panel. The Scout runs it in its own
   session, as docs/agente-scout.md tells it to; nobody else needs it.

     node scripts/scout.js start <código>   makes the working folder, tells the panel
     node scripts/scout.js step "texto"     says what it is doing
     node scripts/scout.js save             checks the report and sends what there is so far
     node scripts/scout.js finish           the same, and ends the run; refuses while something is wrong

   It works in a copy of the repository that knows no other, so nothing
   there can be pushed by mistake: the repository is public and a bug may
   not be. */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { check, BadReport } = require('../api/admin/_report-schema.js');

const PANEL = process.env.SCOUT_PANEL || 'https://www.thecubinghq.com';
const DIR = process.env.SCOUT_DIR || '/tmp/cubinghq-scout';
const WAIT = Number(process.env.SCOUT_WAIT_MS) || 3000;
const TRIES = 6;
const FILE_MAX = 1.5 * 1024 * 1024;
const ROOT = path.join(__dirname, '..');
const at = (name) => path.join(DIR, name);

/** Something to tell the agent, not a fault of this program. */
class Stop extends Error { }

const state = () => {
    try { return JSON.parse(fs.readFileSync(at('run.json'), 'utf8')); } catch (e) { throw new Stop('Falta começar: node scripts/scout.js start <código>'); }
};
const remember = (value) => fs.writeFileSync(at('run.json'), JSON.stringify(value), { mode: 0o600 });
const wait = (ms) => new Promise(done => setTimeout(done, ms));

/** Asks again when there is no answer or the panel is busy; everything sent can be sent twice. */
async function send(code, body) {
    let last;
    for (let i = 0; i < TRIES; i++) {
        if (i) await wait(WAIT * 2 ** (i - 1));
        let res;
        try {
            res = await fetch(`${PANEL}/api/admin/agent`, {
                method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60 * 1000),
                headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
            });
        } catch (err) { last = `sem ligação (${(err.cause && err.cause.code) || err.name})`; continue; }
        const answer = await res.json().catch(() => null);
        if (res.ok && answer) return answer;
        last = (answer && answer.error && answer.error.message) || `resposta ${res.status}`;
        if (res.status < 500 && res.status !== 429) throw new Stop(last);
    }
    throw new Stop(`O painel não respondeu depois de ${TRIES} tentativas: ${last} O trabalho está em ${DIR}; tenta outra vez daqui a uns minutos.`);
}

async function start(code) {
    if (!/^\d{13}-[0-9a-f]{8}\.[\w-]+$/.test(code || '')) throw new Stop('O código não tem o formato certo. Copia-o inteiro da mensagem do painel.');
    // The panel knows the session by the name in its address on claude.ai.
    const session = (process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '').replace(/^cse_/, 'session_');
    const { mode, area } = await send(code, { step: 'O agente começou', ...(/^session_[A-Za-z0-9]+$/.test(session) && { session }) });
    fs.mkdirSync(at('evidence'), { recursive: true });
    if (!fs.existsSync(at('site'))) {
        execFileSync('git', ['clone', '--quiet', ROOT, at('site')], { stdio: ['ignore', 'ignore', 'inherit'] });
        execFileSync('git', ['-C', at('site'), 'remote', 'remove', 'origin']);
    }
    remember({ code, mode, area, sent: {} });
    console.log(`Tudo pronto. Modo: ${mode}. Área: ${area}.\nTrabalha em ${at('site')}, uma cópia sem ligação ao GitHub.\nRelatório: ${at('report.json')}\nProvas: ${at('evidence')}/`);
}

/** The report and its proofs, and everything that is wrong with them. */
function read({ mode, area }) {
    let text;
    try { text = fs.readFileSync(at('report.json'), 'utf8'); } catch (e) { throw new Stop(`Não encontrei ${at('report.json')}.`); }
    const { report, refused, cut } = check(text, { mode, area });
    const wrong = refused.map(r => `${r.title}: ${r.reason}`);
    // Turned into a suspicion by the check, for lack of steps or of proof.
    const kept = new Set(report.bugs.map(b => b.title));
    for (const s of report.suspicions) if (/^Foi entregue como bug/.test(s.toConfirm || '') && !kept.has(s.title)) wrong.push(`${s.title}: ${s.toConfirm}`);
    if (!report.baseCommit) wrong.push('baseCommit: falta o commit completo, com 40 caracteres.');
    if (!report.summary) wrong.push('summary: falta o resumo.');
    const files = new Map();
    for (const bug of report.bugs) {
        for (const { file } of bug.evidence) {
            const full = at(file);
            if (!file.startsWith('evidence/')) wrong.push(`${bug.title}: a prova ${file} tem de estar em evidence/.`);
            else if (!fs.existsSync(full) || !fs.statSync(full).size) wrong.push(`${bug.title}: a prova ${file} não existe ou está vazia.`);
            else if (fs.statSync(full).size > FILE_MAX) wrong.push(`${bug.title}: a prova ${file} tem mais de 1,5 MB.`);
            else files.set(file, fs.readFileSync(full));
        }
    }
    return { text, wrong, cut, files, counts: `${report.bugs.length} bugs, ${report.ideas.length} ideias, ${report.suspicions.length} suspeitas` };
}

async function deliver(final) {
    const run = state();
    let found;
    try { found = read(run); } catch (err) { throw err instanceof BadReport ? new Stop(err.message) : err; }
    const { text, wrong, cut, files, counts } = found;
    if (wrong.length) console.log(`Por corrigir:\n${wrong.map(w => `- ${w}`).join('\n')}`);
    if (cut.length) console.log(`Encurtado pelo painel:\n${cut.map(c => `- ${c}`).join('\n')}`);
    if (final && wrong.length) throw new Stop('Nada foi entregue. Corrige ou retira o que está na lista e repete o finish.');
    for (const [name, bytes] of files) {
        const print = crypto.createHash('sha1').update(bytes).digest('hex');
        if (run.sent[name] === print) continue;
        await send(run.code, { file: { name, data: bytes.toString('base64') } });
        run.sent[name] = print;
        remember(run);
    }
    await send(run.code, { report: text, final });
    console.log(final ? `Entregue: ${counts}. A execução acabou.` : `Guardado no painel: ${counts}. Ainda não está entregue: isso é com o finish.`);
}

const COMMANDS = {
    start: ([code]) => start(code),
    async step(words) {
        const text = words.join(' ').trim();
        if (!text) throw new Stop('Diz o que estás a fazer: node scripts/scout.js step "texto"');
        await send(state().code, { step: text.slice(0, 300) });
    },
    save: () => deliver(false),
    finish: () => deliver(true),
};

const [name, ...rest] = process.argv.slice(2);
(async () => {
    if (!Object.hasOwn(COMMANDS, name || '')) throw new Stop('Comandos: start <código>, step "texto", save, finish');
    await COMMANDS[name](rest);
})().catch((err) => {
    console.error(err instanceof Stop ? err.message : err);
    process.exit(1);
});
