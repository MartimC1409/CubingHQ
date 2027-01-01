/* ============================================================
   The Scout's report.json, checked field by field
   ------------------------------------------------------------
   Whatever the agent wrote is data from outside: it read visitors' text
   and web pages. Only the fields below come through, cut to size and of
   the right kind. One bad item does not cost the others: it is listed as
   refused, with the reason, and the rest is kept.

   A bug without steps or without evidence is a suspicion.
   ============================================================ */
'use strict';

const { AREAS, WHOLE, areaOf } = require('./_agents/areas.js');

const MAX = { bytes: 2 * 1024 * 1024, text: 4000, summary: 1200, bugs: 25, ideas: 10, suspicions: 25, list: 30 };
const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const CATEGORIES = ['functional', 'data', 'security', 'privacy', 'accessibility', 'i18n', 'performance', 'visual', 'seo', 'content'];
const PRIVATE = ['security', 'privacy'];
const PROOFS = ['test', 'screenshot', 'log', 'request'];
const SOURCES = ['report', 'code', 'web'];
const SCORES = ['impact', 'reach', 'confidence', 'effort'];
const KEY = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const areaIds = AREAS.map(a => a.id);

/** What the whole report is refused for. */
class BadReport extends Error { }

/** A path inside the repository or the outputs folder, or null. */
function safePath(value) {
    const path = String(value == null ? '' : value).trim().replace(/^\.\//, '');
    const fine = /^[A-Za-z0-9_@+[\] .-]+(\/[A-Za-z0-9_@+[\] .-]+)*$/.test(path) && path.length <= 200 && !path.split('/').some(part => /^\.+$/.test(part));
    return fine ? path : null;
}

const priorityOf = ({ impact, reach, confidence, effort }) => Math.round(impact * reach * confidence / effort * 10) / 10;

/**
 * @param text   the file's contents
 * @param run    {mode, area}: what was asked for, which wins over what the report says
 * @returns {report, refused: [{title, reason}], cut: [what was shortened or left out]}
 */
function check(text, run) {
    if (Buffer.byteLength(text) > MAX.bytes) throw new BadReport('O relatório tem mais de 2 MB.');
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new BadReport('O relatório não é um JSON válido.'); }
    if (!isObject(raw)) throw new BadReport('O relatório não tem o formato certo.');

    const refused = [], cut = [];

    const str = (value, what, max = MAX.text) => {
        if (typeof value !== 'string') return null;
        // eslint-disable-next-line no-control-regex
        const clean = value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
        if (clean.length <= max) return clean || null;
        cut.push(`${what}: texto cortado aos ${max} caracteres`);
        return clean.slice(0, max);
    };
    const list = (value, what, each, max = MAX.list) => {
        const all = Array.isArray(value) ? value : [];
        if (all.length > max) cut.push(`${what}: ficaram os primeiros ${max} de ${all.length}`);
        return all.slice(0, max).map(each).filter(Boolean);
    };
    const lines = (value, what) => list(value, what, (v) => str(v, what));

    const usedKeys = new Set();
    /** Null when the item cannot be kept at all, after saying why. */
    function heading(item, kind) {
        const title = isObject(item) && str(item.title, 'título', 200);
        const refuse = (reason) => { refused.push({ title: title || `${kind} sem título`, reason }); return null; };
        if (!title) return refuse('Não tem título.');
        if (typeof item.key !== 'string' || !KEY.test(item.key)) return refuse('O identificador (key) não é válido.');
        if (usedKeys.has(`${kind}:${item.key}`)) return refuse('O identificador (key) está repetido neste relatório.');
        usedKeys.add(`${kind}:${item.key}`);
        const twin = typeof item.duplicateOf === 'string' && KEY.test(item.duplicateOf) && item.duplicateOf !== item.key ? item.duplicateOf : null;
        return { key: item.key, title, duplicateOf: twin, refuse };
    }

    const suspicions = list(raw.suspicions, 'Suspeitas', (s) => {
        const title = isObject(s) && str(s.title, 'suspeita', 200);
        return title ? { title, why: str(s.why, title), toConfirm: str(s.toConfirm, title) } : null;
    }, MAX.suspicions);

    const bugs = list(raw.bugs, 'Bugs', (b) => {
        const head = heading(b, 'Bug');
        if (!head) return null;
        const { key, title, duplicateOf, refuse } = head;
        if (!SEVERITIES.includes(b.severity)) return refuse('A gravidade não é uma das previstas.');
        if (!CATEGORIES.includes(b.category)) return refuse('A categoria não é uma das previstas.');
        const steps = lines(b.steps, title);
        const evidence = list(b.evidence, title, (e) => {
            const file = isObject(e) && PROOFS.includes(e.type) && safePath(e.file);
            return file ? { type: e.type, file, note: str(e.note, title) } : null;
        });
        const locations = list(b.locations, title, (l) => {
            const path = isObject(l) && safePath(l.path);
            return path ? { path, line: Number.isInteger(l.line) && l.line > 0 ? l.line : null } : null;
        });
        const actual = str(b.actual, title), rootCause = str(b.rootCause, title);
        if (!steps.length || !evidence.length) {
            const missing = [!steps.length && 'os passos para o repetir', !evidence.length && 'uma prova'].filter(Boolean).join(' e ');
            suspicions.push({ title, why: actual || rootCause, toConfirm: `Foi entregue como bug, mas falta ${missing}.` });
            return null;
        }
        return {
            key, title, duplicateOf, severity: b.severity, category: b.category,
            // From a look at the whole site, one that does not say is of the area its files are in.
            area: areaIds.includes(b.area) ? b.area : (run.area === WHOLE.id && locations.map(l => areaOf(l.path)).find(Boolean)) || run.area,
            // Anything but a clear "public" stays between us.
            visibility: b.visibility === 'public' && !PRIVATE.includes(b.category) ? 'public' : 'private',
            locations, environment: str(b.environment, title), steps, expected: str(b.expected, title), actual, rootCause,
            userImpact: str(b.userImpact, title), suggestedFix: str(b.suggestedFix, title), regressionTest: str(b.regressionTest, title),
            effort: ['S', 'M', 'L'].includes(b.effort) ? b.effort : null, evidence,
        };
    }, MAX.bugs);

    const ideas = list(raw.ideas, 'Ideias', (d) => {
        const head = heading(d, 'Ideia');
        if (!head) return null;
        const { key, title, duplicateOf, refuse } = head;
        const problem = str(d.problem, title), proposal = str(d.proposal, title);
        if (!problem || !proposal) return refuse('Falta o problema ou a proposta.');
        const score = isObject(d.score) ? d.score : {};
        if (!SCORES.every(name => Number.isInteger(score[name]) && score[name] >= 1 && score[name] <= 5)) return refuse('As pontuações têm de ser quatro números inteiros de 1 a 5.');
        const { impact, reach, confidence, effort } = score;
        return {
            // Only a look at the whole site leaves it to the agent to say where each one belongs.
            area: run.area === WHOLE.id && areaIds.includes(d.area) ? d.area : run.area,
            key, title, duplicateOf, problem, proposal, audience: str(d.audience, title), existing: str(d.existing, title),
            evidence: list(d.evidence, title, (e) => (isObject(e) && SOURCES.includes(e.source) ? { source: e.source, ref: str(e.ref, title, 500), note: str(e.note, title) } : null)),
            mvp: lines(d.mvp, title), later: lines(d.later, title), acceptance: lines(d.acceptance, title), risks: lines(d.risks, title),
            files: list(d.files, title, safePath), privacy: str(d.privacy, title),
            score: { impact, reach, confidence, effort }, priority: priorityOf(score),
        };
    }, MAX.ideas);

    const coverage = isObject(raw.coverage) ? raw.coverage : {};
    const report = {
        baseCommit: /^[0-9a-f]{40}$/.test(raw.baseCommit) ? raw.baseCommit : null,
        summary: str(raw.summary, 'Resumo', MAX.summary),
        coverage: {
            deep: lines(coverage.deep, 'Cobertura'), light: lines(coverage.light, 'Cobertura'), notChecked: lines(coverage.notChecked, 'Cobertura'),
            commands: list(coverage.commands, 'Comandos', (c) => {
                const command = isObject(c) && str(c.command, 'Comandos', 300);
                return command ? { command, exitCode: Number.isInteger(c.exitCode) ? c.exitCode : null, note: str(c.note, 'Comandos', 500) } : null;
            }),
        },
        bugs, ideas, suspicions: suspicions.slice(0, MAX.suspicions),
    };
    return { report, refused, cut: [...new Set(cut)] };
}

module.exports = { check, BadReport, priorityOf, safePath, KEY, SEVERITIES, CATEGORIES, MAX };
