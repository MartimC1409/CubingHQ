/* An agent's way to the admin panel. It runs this in its own session, as
   docs/agente-scout.md tells it to; nobody else needs it.

     node scripts/scout.js start <código>   makes the working folder, tells the panel
     node scripts/scout.js step "texto"     says what it is doing
     node scripts/scout.js run <comando>    runs it in the copy, with the owner watching
     node scripts/scout.js screen <imagem>  shows the owner a picture
     node scripts/scout.js save             checks the work and sends what there is so far
     node scripts/scout.js finish           the same, and ends the run; refuses while something is wrong
     node scripts/scout.js hook             for Claude Code, not for the agent: .claude/settings.json
                                            calls it when a session stops. In any session that is
                                            not an agent's it does nothing

   When the plan's usage is spent the session stops half way, and the panel
   goes on with the run in another one. What that one needs goes to the
   panel with every step and when the session stops: how the copy is, what
   was written down and the proofs. start puts it all back.

   The work is report.json, or in the mode "change" proposal.json and
   whatever is different in the copy. When the run is to fix a pull request of
   several proposals, the copy starts with all of them in it, and only what
   is different from that is the work.

   It works in a copy of the repository that knows no other, so nothing
   there can be pushed by mistake: the repository is public and a bug may
   not be. */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');
const { check, BadReport, safePath } = require('../api/admin/_report-schema.js');
const changes = require('../api/admin/_change-schema.js');

const PANEL = process.env.SCOUT_PANEL || 'https://www.thecubinghq.com';
const DIR = process.env.SCOUT_DIR || '/tmp/cubinghq-scout';
const WAIT = Number(process.env.SCOUT_WAIT_MS) || 3000;
const TRIES = 6;
const FILE_MAX = 1.5 * 1024 * 1024;
const SCREEN_MAX = 400 * 1024;
// Vercel takes 4.5 MB in a request.
const BODY_MAX = 4.3 * 1024 * 1024;
const HALF_MAX = 3.5 * 1024 * 1024;
const PROOFS_MAX = 40;
const LOOK_MS = Number(process.env.SCOUT_LOOK_MS) || 4000;
const TAIL = 6000;
const TESTS = 'npm test';
const CODE = /^(\d{13}-[0-9a-f]{8}\.){1,2}[\w-]+$/;
/** What the agent writes in its folder, besides the proofs. */
const WORDS = ['report.json', 'proposal.json', 'notas.md'];
const ROOT = path.join(__dirname, '..');
const at = (name) => path.join(DIR, name);

/** Something to tell the agent, not a fault of this program. */
class Stop extends Error { }

const state = () => {
    try { return JSON.parse(fs.readFileSync(at('run.json'), 'utf8')); } catch (e) { throw new Stop('Falta começar: node scripts/scout.js start <código>'); }
};
const remember = (value) => fs.writeFileSync(at('run.json'), JSON.stringify(value), { mode: 0o600 });
const wait = (ms) => new Promise(done => setTimeout(done, ms));

/** The owner ended the run, or it went on in another session. */
class Over extends Stop { }

/** Asks again when there is no answer or the panel is busy; everything sent can be sent twice. */
async function send(code, body, tries = TRIES) {
    let last;
    const text = JSON.stringify(body);
    if (Buffer.byteLength(text) > BODY_MAX) throw new Stop('É grande demais para enviar de uma vez. Divide a alteração em partes mais pequenas.');
    for (let i = 0; i < tries; i++) {
        if (i) await wait(WAIT * 2 ** (i - 1));
        let res;
        try {
            res = await fetch(`${PANEL}/api/admin/agent`, {
                method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60 * 1000),
                headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: text,
            });
        } catch (err) { last = `sem ligação (${(err.cause && err.cause.code) || err.name})`; continue; }
        const answer = await res.json().catch(() => null);
        if (res.ok && answer) return answer;
        last = (answer && answer.error && answer.error.message) || `resposta ${res.status}`;
        if (res.status < 500 && res.status !== 429) throw new (res.status === 410 ? Over : Stop)(last);
    }
    throw new Stop(`O painel não respondeu depois de ${tries} tentativas: ${last} O trabalho está em ${DIR}; tenta outra vez daqui a uns minutos.`);
}

const HELLO = 'O agente começou';

async function start(code) {
    if (!CODE.test(code || '')) throw new Stop('O código não tem o formato certo. Copia-o inteiro da mensagem do painel.');
    // The panel knows the session by the name in its address on claude.ai.
    const session = (process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '').replace(/^cse_/, 'session_');
    const { mode, area, previous, before, attached = [], joint } = await send(code, { hello: true, step: HELLO, ...(/^session_[A-Za-z0-9]+$/.test(session) && { session }) });
    fs.mkdirSync(at('evidence'), { recursive: true });
    const empty = !fs.existsSync(at('site'));
    if (empty) {
        execFileSync('git', ['clone', '--quiet', ROOT, at('site')], { stdio: ['ignore', 'ignore', 'inherit'] });
        execFileSync('git', ['-C', at('site'), 'remote', 'remove', 'origin']);
    }
    const old = fs.existsSync(at('run.json')) ? state() : { base: git('rev-parse', 'HEAD').trim() };
    remember({ code, mode, area, base: old.base, ...(old.commit && { commit: old.commit }), sent: {}, checks: {} });
    if (previous) unpack(previous);
    const laid = joint && !old.commit;
    if (laid) await layJoint(code, joint);
    const earlier = before && (empty || laid) ? await restore(before) : [];
    for (const name of attached) await fetchAttachment(code, name);
    console.log([
        `Tudo pronto. Modo: ${mode}. Área: ${area}.`, `Trabalha em ${at('site')}, uma cópia sem ligação ao GitHub.`,
        joint && 'A cópia já tem o pull request conjunto, com todas as alterações dele. git diff HEAD mostra só o que tu mudares, e é só isso que se entrega.',
        mode === 'change' ? `Proposta: ${at('proposal.json')}. As alterações são o que mudares na cópia.` : `Relatório: ${at('report.json')}`,
        `Provas: ${at('evidence')}/`, attached.length && `Anexos do dono, para veres antes de começares: ${attached.map(at).join(', ')}`, previous && `Proposta anterior: ${at('previous')}/, feita sobre o commit ${previous.baseCommit}.`, ...earlier,
    ].filter(Boolean).join('\n'));
}

/**
 * Makes the copy what the pull request to be fixed is. It is committed there, so that the
 * work is what comes after; the panel knows that commit by the name it has on GitHub.
 */
async function layJoint(code, { commit, baseCommit, parts }) {
    try { git('checkout', '--quiet', '--force', '--detach', `${baseCommit}^{commit}`); } catch (err) {
        throw new Stop('O pull request conjunto parte de um commit de main que não está nesta cópia. Entrega com result "stopped" e diz ao dono que carregue em "Trazer o que há de novo em main" e peça outra vez.');
    }
    for (let n = 0; n < parts; n++) {
        const { kept } = await send(code, { want: `joint/${n}` });
        if (!kept) throw new Stop('O painel não tem o pull request conjunto completo. Corre o start outra vez.');
        for (const file of JSON.parse(kept)) layDown(file);
    }
    const base = git('-c', 'user.name=Painel', '-c', 'user.email=painel@localhost', 'commit-tree', print(), '-p', 'HEAD', '-m', 'Pull request conjunto').trim();
    git('reset', '--quiet', '--soft', base);
    remember({ ...state(), base, commit });
}

/** A file the owner sent with the request, next to the copy and not in it. */
async function fetchAttachment(code, name) {
    if (!safePath(name) || !name.startsWith('attachments/')) return;
    const { kept: data } = await send(code, { want: name });
    if (!data) throw new Stop(`O anexo ${name} já não está no painel. Corre o start outra vez; se continuar a faltar, di-lo ao dono.`);
    fs.mkdirSync(at('attachments'), { recursive: true });
    fs.writeFileSync(at(name), Buffer.from(data, 'base64'));
}

const git = (...args) => execFileSync('git', ['-C', at('site'), ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

/** The files of the proposal this run is to replace, next to the copy and not in it. */
function unpack({ files }) {
    const gone = [];
    for (const file of files) {
        const name = safePath(file.path);
        if (!name) continue;
        if (file.op === 'delete') { gone.push(name); continue; }
        fs.mkdirSync(path.dirname(at(`previous/${name}`)), { recursive: true });
        fs.writeFileSync(at(`previous/${name}`), Buffer.from(file.content, file.encoding === 'base64' ? 'base64' : 'utf8'));
    }
    if (gone.length) fs.writeFileSync(at('previous-apagados.txt'), `${gone.join('\n')}\n`);
}

/* ---- from one session to the next ---------------------------------------- */

const sha1 = (bytes) => crypto.createHash('sha1').update(bytes).digest('hex');
/** How much it takes inside a request, where it is text inside text. */
const weight = (value) => Buffer.byteLength(JSON.stringify(JSON.stringify(value)));

/** The work as it stands, good or not, as text; null when the panel has it already. */
function unsaved({ base, commit = base, checks, half }) {
    const words = {}, files = [], left = [];
    for (const name of WORDS) if (fs.existsSync(at(name))) words[name] = fs.readFileSync(at(name), 'utf8');
    let room = HALF_MAX - weight({ base: commit, checks, words });
    for (const file of changedFiles(base)) {
        const size = weight(file);
        if (size > room) { left.push(file.path); continue; }
        room -= size;
        files.push(file);
    }
    const text = JSON.stringify({ base: commit, checks, words, files, left });
    return room < 0 || sha1(text) === half ? null : text;
}

/** Sends it, with something else or alone. It is only a precaution: what fails here stops nothing. */
async function keep(more, tries) {
    const run = state();
    let text = null;
    try { text = unsaved(run); } catch (err) { /* git is busy, or a file went away: the next one will do */ }
    if (!text && !more) return;
    await send(run.code, { ...more, ...(text && { half: text }) }, tries);
    if (text) remember({ ...state(), half: sha1(text) });
}

/** Puts back what an earlier session left. @returns what to tell the agent about it */
async function restore({ half, files, steps }) {
    const { code, base, commit } = state(), said = ['', 'Esta execução já vinha a meio. Não recomeces: continua de onde ficou.'];
    if (half) {
        const { kept: text } = await send(code, { want: 'half' });
        const old = JSON.parse(text);
        for (const name of WORDS) if (old.words[name]) fs.writeFileSync(at(name), old.words[name]);
        let same = !commit || old.base === commit;
        if (!commit) try { git('checkout', '--quiet', '--detach', `${old.base}^{commit}`); } catch (err) { same = false; }
        if (same) {
            for (const file of old.files) layDown(file);
            remember({ ...state(), base: commit ? base : old.base, checks: old.checks || {}, half: sha1(text) });
            said.push(old.files.length ? `A cópia está como estava: ${old.files.length} ${old.files.length === 1 ? 'ficheiro mudado' : 'ficheiros mudados'}. Falta só instalar outra vez com npm ci.` : 'Na cópia não havia nada mudado.');
        } else {
            unpack(old);
            if (old.files.length) said.push(`O site mudou muito entretanto. O que tinhas mudado está em ${at('previous')}/: refaz sobre a versão atual.`);
        }
        if (old.left.length) said.push(`Ficaram de fora, por serem grandes: ${old.left.slice(0, 10).join(', ')}.`);
        const written = WORDS.filter(name => old.words[name]);
        if (written.length) said.push(`Também tens o que escreveste: ${written.map(at).join(', ')}.`);
    }
    const sent = {};
    for (const name of files) {
        const { kept: data } = await send(code, { want: name });
        if (!data || !safePath(name) || !name.startsWith('evidence/')) continue;
        const bytes = Buffer.from(data, 'base64');
        fs.mkdirSync(path.dirname(at(name)), { recursive: true });
        fs.writeFileSync(at(name), bytes);
        sent[name] = sha1(bytes);
    }
    remember({ ...state(), sent });
    const told = steps.filter(step => step !== HELLO).slice(-40);
    return [...said, files.length && `Provas que já tinhas: ${files.join(', ')}`, told.length && `O que já disseste ao dono, por ordem:\n${told.map(step => `- ${step}`).join('\n')}`].filter(line => line === '' || line);
}

/** One file of an earlier session, in the copy. */
function layDown({ path: file, op, mode, encoding, content }) {
    const name = safePath(file);
    // Only what can be a file of the site: a link could point anywhere.
    if (!name || (op !== 'delete' && !/^100(644|755)$/.test(mode))) return;
    const full = at(`site/${name}`);
    if (op === 'delete') { fs.rmSync(full, { force: true }); return; }
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.from(content, encoding === 'base64' ? 'base64' : 'utf8'));
    fs.chmodSync(full, mode === '100755' ? 0o755 : 0o644);
}

/* ---- when the session stops ---------------------------------------------- */

/** Claude Code's own record of the session, a line for each thing said. */
function record(file) {
    try { return fs.readFileSync(file, 'utf8').split('\n').map((line) => { try { return JSON.parse(line); } catch (e) { return null; } }).filter(Boolean); } catch (e) { return []; }
}

/** The code in the message of the panel, for a session that stopped before start. */
function codeIn(lines) {
    for (const { type, message } of lines.slice(0, 50)) {
        if (type !== 'user' || !message) continue;
        const parts = typeof message.content === 'string' ? [message.content] : (message.content || []).map(part => (part.type === 'text' ? part.text : ''));
        for (const part of parts) { const [, code] = /^Código: (\S+)$/m.exec(part) || []; if (code && CODE.test(code)) return code; }
    }
    return null;
}

/** When the usage comes back: as Claude Code noted it, or else as it says it, “resets Jan 4, 3:04pm (UTC)”. */
function backAt(lines, said) {
    const noted = lines.slice(-20).reverse().find(line => line.isApiErrorMessage && line.quotaLimits && line.quotaLimits.resetsAt);
    if (noted) return noted.quotaLimits.resetsAt * 1000;
    const [, month, date, hour, minute = '00', half, zone] = /resets (?:([A-Z][a-z]{2}) (\d{1,2}), )?(\d{1,2})(?::(\d{2}))?(am|pm)(?: \(([\w/+-]+)\))?/.exec(said || '') || [];
    if (!hour) return null;
    const MINUTE = 60 * 1000, now = Math.floor(Date.now() / MINUTE) * MINUTE;
    const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
    for (let t = now; t < now + 8 * 24 * 60 * MINUTE; t += MINUTE) {
        const at = Object.fromEntries(format.formatToParts(t).map(({ type, value }) => [type, value]));
        if (at.hour === hour && at.minute === minute && at.dayPeriod.toLowerCase() === half && (!month || (at.month === month && at.day === date))) return t;
    }
    return null;
}

/** The proofs there are in the folder, whether or not the report speaks of them yet. */
function proofs() {
    return fs.readdirSync(at('evidence'), { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
        .map(entry => path.relative(DIR, path.join(entry.parentPath, entry.name))).filter(name => safePath(name) === name)
        .filter((name) => { const { size } = fs.statSync(at(name)); return size > 0 && size <= FILE_MAX; }).slice(0, PROOFS_MAX);
}

/** Everything the next session will want. What does not get there stops nothing. */
async function leave() {
    const run = state();
    const tries = [
        async () => { for (const name of proofs()) await sendProof(name, fs.readFileSync(at(name)), 2); },
        // A change goes to the owner only when it is whole. A report is good at any time.
        async () => { if (run.mode !== 'change') await send(run.code, read(run).body, 2); },
        () => keep(null, 2),
    ];
    for (const part of tries) { try { await part(); } catch (err) { if (err instanceof Over) throw err; } }
}

/** What Claude Code calls when the agent's turn ends: by itself, or because the usage is spent. */
async function hook() {
    let input = '';
    for await (const part of process.stdin) input += part;
    const event = JSON.parse(input);
    let run = null;
    try { run = state(); } catch (err) { /* it never started, or this is somebody else's session */ }
    if (run && run.over) return;
    if (event.hook_event_name === 'Stop') {
        // Close to the limit Claude rounds off and ends its turn as if it was done. Told to go
        // on, either it does or it finds the limit. Only once: again, and it has its reasons.
        if (run && !event.stop_hook_active) console.log(JSON.stringify({ decision: 'block', reason: 'Esta execução ainda não foi entregue. Se falta trabalho, continua. Se já acabaste, corre node scripts/scout.js finish, mesmo que não tenhas encontrado nada. Se estás à espera de um comando em segundo plano, espera que ele acabe.' }));
        return;
    }
    const lines = record(event.transcript_path), code = run ? run.code : codeIn(lines);
    if (!code) return;
    if (run) await leave();
    await send(code, { pause: { until: backAt(lines, event.last_assistant_message) } });
}

/* ---- working where the owner can see ------------------------------------ */

/** The end of what a program wrote, as somebody would read it on a screen. */
function tail(text, code) {
    // eslint-disable-next-line no-control-regex
    const plain = text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g, '').replace(/\r\n/g, '\n').split('\n').map(line => line.slice(line.replace(/\r+$/, '').lastIndexOf('\r') + 1)).join('\n');
    return plain.split(code).join('[código]').split('\n').map(line => (changes.hasSecret(line) ? '[linha escondida: parecia ter um segredo]' : line)).join('\n').slice(-TAIL);
}

/** What the browser of a program started here last showed; scripts/scout-screen.js leaves it there. */
function lastScreen() {
    try {
        const { mtimeMs, size } = fs.statSync(at('screen.jpg'));
        if (!size || size > SCREEN_MAX) return null;
        let title = null;
        try { title = fs.readFileSync(at('screen.txt'), 'utf8').slice(0, 200) || null; } catch (e) { /* a picture without a name */ }
        return { when: mtimeMs, body: { data: fs.readFileSync(at('screen.jpg')).toString('base64'), title } };
    } catch (e) { return null; }
}

/** The content of the copy as one name: the same name, the same files. */
function print() {
    git('add', '-A');
    return git('write-tree').trim();
}

/** Runs a command in the copy. The owner sees the end of what it writes and what its browser shows. */
async function work(words) {
    const command = words.join(' ').trim();
    if (!command) throw new Stop('Falta o comando: node scripts/scout.js run npm test');
    const run = state();
    fs.rmSync(at('screen.jpg'), { force: true });
    const child = spawn(command, {
        cwd: at('site'), shell: '/bin/bash', detached: true, stdio: ['inherit', 'pipe', 'pipe'],
        env: { ...process.env, SCOUT_SCREEN: at('screen.jpg'), NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require ${JSON.stringify(path.join(__dirname, 'scout-screen.js'))}`.trim() },
    });
    let text = '', told = null, seen = 0, over = null;
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { /* it ended by itself */ } };
    for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) from.on('data', (data) => { to.write(data); text = (text + data).slice(-4 * TAIL); });
    const tell = async (more) => {
        const now = tail(text, run.code), screen = lastScreen();
        const fresh = screen && screen.when !== seen;
        if (!more.done && now === told && !fresh) return;
        told = now;
        if (fresh) seen = screen.when;
        const body = { term: { command: tail(command, run.code).slice(0, 300), text: now, running: !more.done, code: more.done ? more.exit : null }, ...(fresh && { screen: screen.body }) };
        // It is only to be watched: if it does not get there, the work goes on.
        try { await send(run.code, body, more.done ? 3 : 1); } catch (err) { if (err instanceof Over) { over = err; kill(); } }
    };
    const ended = new Promise((done) => { child.on('error', () => done(127)); child.on('close', (code, signal) => done(code === null ? 128 + (signal === 'SIGKILL' ? 9 : 15) : code)); });
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { kill(); process.exit(130); });
    let exit = null;
    ended.then((code) => { exit = code; });
    await tell({});
    while (exit === null) { await Promise.race([ended, wait(LOOK_MS)]); if (exit === null) await tell({}); }
    if (over) throw over;
    await tell({ done: true, exit });
    const now = state();
    remember({ ...now, checks: { ...now.checks, [command]: { exitCode: exit, tree: print() } } });
    process.exitCode = exit;
}

async function show(file) {
    if (!file || !fs.existsSync(file)) throw new Stop('Falta a imagem: node scripts/scout.js screen /caminho/da/captura.png');
    const bytes = fs.readFileSync(file);
    if (bytes.length > SCREEN_MAX) throw new Stop('A imagem tem mais de 400 KB. Usa JPEG ou uma janela mais pequena.');
    await send(state().code, { screen: { data: bytes.toString('base64'), title: path.basename(file) } });
}

/* ---- the work ------------------------------------------------------------ */

/** What is different in the copy, whatever was done with git in there. */
function changedFiles(base) {
    git('add', '-A');
    const parts = git('diff', '--cached', '--raw', '-z', '--no-renames', '--no-abbrev', base).split('\0').filter(Boolean);
    const files = [];
    for (let i = 0; i < parts.length; i += 2) {
        const [, mode, , , status] = parts[i].slice(1).split(' '), name = parts[i + 1];
        if (status === 'D') { files.push({ path: name, op: 'delete' }); continue; }
        const bytes = mode === '120000' || mode === '160000' ? Buffer.alloc(0) : fs.readFileSync(at(`site/${name}`));
        const text = bytes.toString('utf8');
        const plain = !bytes.includes(0) && Buffer.from(text).equals(bytes);
        files.push({ path: name, op: 'put', mode, encoding: plain ? 'utf-8' : 'base64', content: plain ? text : bytes.toString('base64') });
    }
    return files;
}

/** The change and its proofs, and everything that is wrong with them. */
function readChange({ base, commit = base, checks }) {
    let words;
    try { words = JSON.parse(fs.readFileSync(at('proposal.json'), 'utf8')); } catch (err) {
        throw new Stop(err.code === 'ENOENT' ? `Não encontrei ${at('proposal.json')}.` : `${at('proposal.json')} não é um JSON válido.`);
    }
    const ready = !!words && words.result === 'ready';
    const text = JSON.stringify({ ...words, baseCommit: commit, files: ready ? changedFiles(base) : [], checks: Object.entries(checks).slice(-20).map(([command, { exitCode }]) => ({ command: command.slice(0, 300), exitCode })) });
    const change = changes.check(text);
    const wrong = [], files = new Map();
    for (const { file } of change.evidence) wrong.push(...proof(file, files));
    const tests = checks[TESTS];
    if (ready && !tests) wrong.push(`Falta correr os testes todos: node scripts/scout.js run ${TESTS}`);
    else if (ready && tests.exitCode !== 0) wrong.push('O npm test falhou. Uma proposta "ready" tem de passar em todos os testes; se não consegues, entrega com result "stopped" e explica.');
    else if (ready && tests.tree !== print()) wrong.push(`Há ficheiros que mudaram depois do último npm test. Corre-o outra vez: node scripts/scout.js run ${TESTS}`);
    return { body: { change: text }, wrong, cut: [], files, counts: ready ? `uma alteração em ${change.files.length} ${change.files.length === 1 ? 'ficheiro' : 'ficheiros'}` : 'uma resposta sem alterações' };
}

/** @returns what is wrong with a proof; a good one goes to `files` */
function proof(file, files) {
    const full = at(file);
    if (!file.startsWith('evidence/')) return [`a prova ${file} tem de estar em evidence/.`];
    if (!fs.existsSync(full) || !fs.statSync(full).size) return [`a prova ${file} não existe ou está vazia.`];
    if (fs.statSync(full).size > FILE_MAX) return [`a prova ${file} tem mais de 1,5 MB.`];
    files.set(file, fs.readFileSync(full));
    return [];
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
        for (const { file } of bug.evidence) wrong.push(...proof(file, files).map(said => `${bug.title}: ${said}`));
    }
    return { body: { report: text }, wrong, cut, files, counts: `${report.bugs.length} bugs, ${report.ideas.length} ideias, ${report.suspicions.length} suspeitas` };
}

/** Sends a proof, unless the panel has it as it is. */
async function sendProof(name, bytes, tries) {
    const run = state(), print = sha1(bytes);
    if (run.sent[name] === print) return;
    await send(run.code, { file: { name, data: bytes.toString('base64') } }, tries);
    remember({ ...state(), sent: { ...run.sent, [name]: print } });
}

async function deliver(final) {
    const run = state();
    let found;
    try { found = run.mode === 'change' ? readChange(run) : read(run); } catch (err) { throw err instanceof BadReport || err instanceof changes.BadChange ? new Stop(err.message) : err; }
    const { body, wrong, cut, files, counts } = found;
    if (wrong.length) console.log(`Por corrigir:\n${wrong.map(w => `- ${w}`).join('\n')}`);
    if (cut.length) console.log(`Encurtado pelo painel:\n${cut.map(c => `- ${c}`).join('\n')}`);
    if (final && wrong.length) throw new Stop('Nada foi entregue. Corrige ou retira o que está na lista e repete o finish.');
    for (const [name, bytes] of files) await sendProof(name, bytes);
    const { warnings } = await send(run.code, { ...body, final });
    if (final) remember({ ...state(), over: true });
    if (warnings && warnings.length) console.log(`O painel vai avisar o dono:\n${warnings.map(w => `- ${w}`).join('\n')}`);
    console.log(final ? `Entregue: ${counts}. A execução acabou.` : `Guardado no painel: ${counts}. Ainda não está entregue: isso é com o finish.`);
}

const COMMANDS = {
    start: ([code]) => start(code),
    async step(words) {
        const text = words.join(' ').trim();
        if (!text) throw new Stop('Diz o que estás a fazer: node scripts/scout.js step "texto"');
        await keep({ step: text.slice(0, 300) });
    },
    run: work,
    screen: ([file]) => show(file),
    save: async () => { await deliver(false); await keep().catch((err) => { if (err instanceof Over) throw err; }); },
    finish: () => deliver(true),
    // Whoever is at the keyboard did not ask for this: it is silent, and never fails.
    hook: () => hook().catch((err) => { if (err instanceof Over) throw err; }),
};

const [name, ...rest] = process.argv.slice(2);
(async () => {
    if (!Object.hasOwn(COMMANDS, name || '')) throw new Stop('Comandos: start <código>, step "texto", run <comando>, screen <imagem>, save, finish');
    await COMMANDS[name](rest);
})().catch((err) => {
    if (err instanceof Over && fs.existsSync(at('run.json'))) remember({ ...state(), over: true });
    if (name === 'hook') return;
    console.error(err instanceof Stop ? err.message : err);
    process.exit(1);
});
