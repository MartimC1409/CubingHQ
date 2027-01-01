/* ============================================================
   Bugs and ideas

     GET  findings?status=&severity=&area=&category=&run=&q=&from=
                                                                → { rows, total, next, tally, toFix, together }
     GET  finding?id=                                           → { item, files }
     POST finding-update  { id, status, severity, note, duplicateOf }
                          { create: { title, severity, category, area, actual, steps } } → { id }
     GET  ideas?status=&area=&run=&q=&from=                     → { rows, total, next, tally }
     GET  idea?id=                                              → { item, files }
     POST idea-update     { id, status, reason, note }
                          { create: { title, area, problem, proposal, score } } → { id }

   `status` also takes "open": everything still to be dealt with; and, of
   bugs, "to_fix": those that nobody is on. `toFix` is how many of these
   there are, whatever was asked for, and `together` how many of them go in
   one run. `run`
   is a run that reported it, the first or a later one.
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { route, query, refuse } = require('./_lib/guard.js');
const { oneOf, text, match, whole, bad } = require('./_lib/input.js');
const audit = require('./_lib/audit.js');
const items = require('./_lib/items.js');
const { ID } = require('./_lib/pages.js');
const { AREAS, WHOLE, nameOf } = require('./_agents/areas.js');
const { KEY, SEVERITIES, CATEGORIES, priorityOf } = require('./_report-schema.js');

const PAGE = 30;
const NOTE_MAX = 2000;
// An idea can be about the whole site; a bug is always somewhere.
const PLACES = { bug: AREAS, idea: [...AREAS, WHOLE] };
const AREA_IDS = { bug: PLACES.bug.map(a => a.id), idea: PLACES.idea.map(a => a.id) };
const plain = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const FILTERS = {
    bug: { severity: SEVERITIES, category: CATEGORIES, area: AREA_IDS.bug },
    idea: { area: AREA_IDS.idea },
};
const ORDER = {
    bug: items.worstFirst,
    idea: (a, b) => b.priority - a.priority || b.lastSeen - a.lastSeen,
};
/** What a list shows; the rest comes with the detail. */
const BRIEF = {
    bug: ['title', 'status', 'severity', 'category', 'area', 'visibility', 'returned', 'times', 'firstSeen', 'lastSeen'],
    idea: ['title', 'status', 'area', 'score', 'priority', 'times', 'firstSeen', 'lastSeen'],
};

const list = (kind) => route('GET', async ({ req }) => {
    const q = query(req);
    const { statuses, open } = items.KINDS[kind];
    const wanted = q.get('status') || '';
    const groups = { open, ...(kind === 'bug' && { to_fix: items.TO_FIX }) };
    if (wanted) oneOf(wanted, [...statuses, ...Object.keys(groups)], 'Estado');
    const filters = Object.entries(FILTERS[kind]).filter(([name]) => q.get(name))
        .map(([name, allowed]) => [name, oneOf(q.get(name), allowed, 'Filtro')]);
    const run = q.get('run') && match(q.get('run'), ID, 'A execução');
    const search = plain(text(q.get('q'), 100, 'Pesquisa')).split(/\s+/).filter(Boolean);
    const from = whole(Number(q.get('from') || 0), 0, 100000, 'A página pedida não existe.');

    const every = Object.entries(await items.all(kind)).map(([id, item]) => ({ id, ...item }));
    const matching = every
        .filter(item => filters.every(([name, value]) => item[name] === value) && (!run || Object.hasOwn(item.runs || {}, run))
            && search.every(word => plain([item.id, item.title, item.actual, item.problem, item.proposal].join(' ')).includes(word)));
    const tally = {};
    for (const { status } of matching) tally[status] = (tally[status] || 0) + 1;
    const rows = matching.filter(item => !wanted || (groups[wanted] || [wanted]).includes(item.status)).sort(ORDER[kind]);
    return {
        rows: rows.slice(from, from + PAGE).map(item => Object.fromEntries(['id', ...BRIEF[kind]].filter(name => item[name] !== undefined).map(name => [name, item[name]]))),
        total: rows.length, next: from + PAGE < rows.length ? from + PAGE : null, tally,
        areas: PLACES[kind].map(({ id, name }) => ({ id, name })),
        ...(kind === 'bug' && { toFix: every.filter(bug => items.TO_FIX.includes(bug.status)).length, together: items.TOGETHER }),
    };
});

const detail = (kind) => route('GET', async ({ req }) => {
    const id = match(query(req).get('id'), KEY, 'O identificador');
    const item = await items.get(kind, id);
    if (!item) throw refuse(404, 'no_item', kind === 'bug' ? 'Esse bug não existe.' : 'Essa ideia não existe.');
    // Which of its proofs can still be opened.
    const files = item.run && ID.test(item.run) ? await rtdb.get(`coach/_admin/runs/${item.run}/files`) : null;
    return { item: { id, ...item }, files: Object.values(files || {}).map(f => f.name), areaName: nameOf(item.area) };
});

function bugByHand(from) {
    return {
        title: text(from.title, 200, 'Título', { required: true }),
        severity: oneOf(from.severity, SEVERITIES, 'Gravidade'),
        category: oneOf(from.category, CATEGORIES, 'Categoria'),
        area: oneOf(from.area, AREA_IDS.bug, 'Área'),
        visibility: 'private',
        actual: text(from.actual, 4000, 'O que acontece', { required: true }),
        steps: (text(from.steps, 4000, 'Passos') || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 30),
    };
}

function ideaByHand(from) {
    const asked = from.score && typeof from.score === 'object' ? from.score : {};
    const score = Object.fromEntries(['impact', 'reach', 'confidence', 'effort'].map(name => [name, whole(asked[name], 1, 5, 'Cada pontuação vai de 1 a 5.')]));
    return {
        title: text(from.title, 200, 'Título', { required: true }),
        area: oneOf(from.area, AREA_IDS.idea, 'Área'),
        problem: text(from.problem, 4000, 'Problema', { required: true }),
        proposal: text(from.proposal, 4000, 'Proposta', { required: true }),
        score, priority: priorityOf(score),
    };
}

const update = (kind, name) => route('POST', async ({ body, admin }) => {
    if (body.create) {
        const id = await items.create(kind, (kind === 'bug' ? bugByHand : ideaByHand)(body.create));
        await audit.record(admin.uid, `${name}-create`, { target: id });
        return { id };
    }
    const id = match(body.id, KEY, 'O identificador');
    const change = { note: text(body.note, NOTE_MAX, 'Nota') };
    if (body.status != null) change.status = oneOf(body.status, items.KINDS[kind].byHand, 'Estado');
    if (kind === 'bug' && body.severity != null) change.severity = oneOf(body.severity, SEVERITIES, 'Gravidade');
    if (change.status === 'rejected') change.reason = text(body.reason, NOTE_MAX, 'Motivo', { required: true });
    if (change.status === 'duplicate') {
        change.duplicateOf = match(body.duplicateOf, KEY, 'O bug original');
        const twin = change.duplicateOf !== id && await items.get(kind, change.duplicateOf);
        if (!twin) throw bad('Escolhe o bug de que este é repetido.');
        if (twin.status === 'duplicate') throw bad('Esse bug também está marcado como repetido. Escolhe o original.');
    }
    if (!change.note && !change.status && !change.severity) throw bad('Não há nada para mudar.');
    const item = await items.update(kind, id, change);
    if (!item) throw refuse(404, 'no_item', kind === 'bug' ? 'Esse bug não existe.' : 'Essa ideia não existe.');
    await audit.record(admin.uid, `${name}-update`, { target: id, result: change.status || change.severity || 'note' });
    return { item: { id, ...item } };
});

module.exports = {
    findings: list('bug'), finding: detail('bug'), 'finding-update': update('bug', 'finding'),
    ideas: list('idea'), idea: detail('idea'), 'idea-update': update('idea', 'idea'),
};
