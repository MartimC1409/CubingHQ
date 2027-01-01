/* ============================================================
   A change to the site, as the agent hands it in, checked field by field
   ------------------------------------------------------------
   The agent writes proposal.json, scripts/scout.js adds the files that
   are different in its copy, and this decides whether it may even be
   looked at. The words in it end up in a public pull request and the
   files on the site, so anything out of place refuses the whole thing.

   Used by the panel and by scripts/scout.js, so the agent hears it first.
   ============================================================ */
'use strict';

const { KEY, safePath } = require('./_report-schema.js');

// A request to the panel takes 4.5 MB, and this travels as text inside JSON.
const MAX = { bytes: 3 * 1024 * 1024, files: 200, title: 90, text: 4000, list: 20 };
/** ready: to be approved. The others bring no files, and say why in `question`. */
const RESULTS = ['ready', 'question', 'not_reproduced', 'stopped'];

/** Never by an agent: what runs the tests, what configures agents, what the data robot writes. */
const FORBIDDEN = [/^\.(github|claude)(\/|$)/i, /^data(\/|$)/i, /(^|\/)(\.git|node_modules)(\/|$)/i, /(^|\/)\.env/i];
/** Allowed, and pointed out in red. */
const SENSITIVE = [/^(api|admin)\//, /^(vercel\.json|package(-lock)?\.json|sw\.js)$/, /(^|\/)(CLAUDE|AGENTS)\.md$/i, /^\./, /^docs\/agente-/, /^scripts\/scout/];

const SECRETS = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /"private_key"\s*:/, /\bsk-ant-[\w-]{20,}/, /\bgh[pousr]_\w{30,}/, /\bgithub_pat_\w{20,}/, /\bAKIA[0-9A-Z]{16}\b/,
    /\bAIza[\w-]{35}/, /\bGOCSPX-[\w-]{20,}/, /\bxox[abprs]-[\w-]{10,}/, /\bsk_live_\w{16,}/, /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/, /\beyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{20,}/, /\b\d{13}-[0-9a-f]{8}\.[\w-]{43}/,
];
const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}/i;
const hasSecret = (text) => SECRETS.some(re => re.test(text));

/** What the whole proposal is refused for. */
class BadChange extends Error { }
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function readText(value, what, max = MAX.text, required = false) {
    if (value != null && typeof value !== 'string') throw new BadChange(`${what}: tem de ser texto.`);
    // eslint-disable-next-line no-control-regex
    const clean = (value || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
    if (required && !clean) throw new BadChange(`${what}: falta preencher.`);
    if (clean.length > max) throw new BadChange(`${what}: tem ${clean.length} caracteres e o máximo é ${max}.`);
    if (hasSecret(clean) || EMAIL.test(clean)) throw new BadChange(`${what}: parece ter um segredo ou um email, e este texto vai ficar público.`);
    return clean || null;
}
function readList(value, what, each) {
    if (value != null && !Array.isArray(value)) throw new BadChange(`${what}: tem de ser uma lista.`);
    if ((value || []).length > MAX.list) throw new BadChange(`${what}: no máximo ${MAX.list} linhas.`);
    return (value || []).map(each).filter(Boolean);
}
const readLines = (value, what) => readList(value, what, line => readText(line, what, 500));

function readFile(file) {
    const path = isObject(file) && safePath(file.path);
    if (!path || path !== file.path) throw new BadChange(`O caminho ${JSON.stringify(isObject(file) ? file.path : file)} não serve.`);
    if (FORBIDDEN.some(re => re.test(path))) throw new BadChange(`${path}: esta parte do repositório não pode ser mudada por um agente.`);
    if (file.op === 'delete') return { path, op: 'delete' };
    if (file.op !== 'put') throw new BadChange(`${path}: operação desconhecida.`);
    if (!['100644', '100755'].includes(file.mode)) throw new BadChange(`${path}: só ficheiros normais.`);
    if (!['utf-8', 'base64'].includes(file.encoding) || typeof file.content !== 'string') throw new BadChange(`${path}: falta o conteúdo.`);
    if (file.encoding === 'base64' && !/^[A-Za-z0-9+/]*={0,2}$/.test(file.content)) throw new BadChange(`${path}: não veio em base64.`);
    return { path, op: 'put', mode: file.mode, encoding: file.encoding, content: file.content };
}

/** The words only, which is what the agent writes by hand. */
function checkWords(raw) {
    if (!isObject(raw)) throw new BadChange('A proposta não tem o formato certo.');
    if (!RESULTS.includes(raw.result)) throw new BadChange(`result: tem de ser ${RESULTS.join(', ')}.`);
    const ready = raw.result === 'ready';
    return {
        result: raw.result,
        title: readText(raw.title, 'title', MAX.title, true).replace(/\n/g, ' '),
        summary: readText(raw.summary, 'summary', MAX.text, true),
        cause: readText(raw.cause, 'cause'),
        question: readText(raw.question, 'question', MAX.text, !ready),
        tested: readLines(raw.tested, 'tested'), notTested: readLines(raw.notTested, 'notTested'),
        revert: readText(raw.revert, 'revert'),
        notFixed: readList(raw.notFixed, 'notFixed', (bug) => {
            if (!isObject(bug) || !KEY.test(bug.key)) throw new BadChange('notFixed: cada linha tem a "key" do bug e o "why".');
            return { key: bug.key, why: readText(bug.why, `notFixed, ${bug.key}`, 500, true) };
        }),
        evidence: readList(raw.evidence, 'evidence', (e) => {
            const file = isObject(e) && safePath(e.file);
            if (!file || !file.startsWith('evidence/')) throw new BadChange('evidence: cada captura tem um "file" dentro de evidence/.');
            return { file, note: readText(e.note, 'evidence', 300) };
        }),
    };
}

/** @param text  what scripts/scout.js sent */
function check(text) {
    if (Buffer.byteLength(text) > MAX.bytes) throw new BadChange('A alteração tem mais de 3 MB. Divide-a em partes mais pequenas.');
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new BadChange('A proposta não é um JSON válido.'); }
    const words = checkWords(raw);
    if (!/^[0-9a-f]{40}$/.test(raw.baseCommit)) throw new BadChange('baseCommit: falta o commit completo, com 40 caracteres.');
    if (!Array.isArray(raw.files)) throw new BadChange('files: tem de ser uma lista.');
    if (raw.files.length > MAX.files) throw new BadChange(`São ${raw.files.length} ficheiros e o máximo é ${MAX.files}.`);
    const files = raw.files.map(readFile);
    const names = files.map(f => f.path.toLowerCase());
    const twice = names.find((name, i) => names.indexOf(name) !== i);
    if (twice) throw new BadChange(`${twice}: aparece mais do que uma vez.`);
    if (words.result === 'ready' && !files.length) throw new BadChange('Não há nenhum ficheiro alterado. Se não há nada para mudar, usa outro "result" e explica em "question".');
    if (words.result !== 'ready' && files.length) throw new BadChange('Só uma proposta com result "ready" pode trazer ficheiros.');
    if (words.result !== 'ready' && words.notFixed.length) throw new BadChange('notFixed: só numa proposta com result "ready". Nas outras, todos os bugs voltam à lista.');
    const checks = readList(raw.checks, 'checks', (c) => {
        const command = isObject(c) && readText(c.command, 'checks', 300);
        return command ? { command, exitCode: Number.isInteger(c.exitCode) ? c.exitCode : null } : null;
    });
    return { ...words, baseCommit: raw.baseCommit, files, checks };
}

const isForbidden = (path) => FORBIDDEN.some(re => re.test(path));
const isSensitive = (path) => SENSITIVE.some(re => re.test(path));

module.exports = { check, checkWords, BadChange, hasSecret, isForbidden, isSensitive, RESULTS, MAX };
