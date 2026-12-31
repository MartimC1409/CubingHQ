/* ============================================================
   How the site and the panel are doing

     GET  overview        → what the first screen shows
     GET  visitors        → { errors, problems, abuse, messages }
     POST visitors-done   { list, id, done }

   Everything here is counted from what the site already keeps. The
   number of accounts is written down once a day, on the first look of
   that day, because nothing else says how it grew.

   What visitors wrote is for the owner's eyes: nothing in here goes to an
   agent (that is redacted, and off, in _lib/context.js).
   ============================================================ */
'use strict';

const rtdb = require('../_lib/rtdb.js');
const { route, refuse } = require('./_lib/guard.js');
const { oneOf, match, bad } = require('./_lib/input.js');
const { latest, after } = require('./_lib/pages.js');
const audit = require('./_lib/audit.js');
const items = require('./_lib/items.js');
const changes = require('./_lib/changes.js');
const github = require('./_lib/github.js');
const site = require('./_lib/site.js');
const { areaOf } = require('./_agents/areas.js');
const { SEVERITIES } = require('./_report-schema.js');

const DAY = 24 * 60 * 60 * 1000;
const DAYS = 14;
const STATS = 'coach/_admin/stats';

const dateOf = (at) => new Date(at).toISOString().slice(0, 10);
const count = (node) => Object.keys(node || {}).length;
/** A part that fails leaves a gap in the screen instead of taking it all down. */
const orNull = (promise) => promise.catch((err) => { console.error('[admin] overview:', err.message); return null; });

/** Days that are over do not change: asked once by each instance. */
const played = new Map();
async function playersOn(date, over) {
    if (played.has(date)) return played.get(date);
    const players = count(await rtdb.get(`coach/_daily/${date}`, 'shallow=true'));
    if (over) played.set(date, players);
    return players;
}

async function accountsNow(today) {
    const [total, kept] = await Promise.all([rtdb.get('accounts', 'shallow=true').then(count), rtdb.get(STATS)]);
    const history = Object.entries(kept || {}).map(([date, row]) => ({ date, total: row.accounts })).filter(row => row.date !== today).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!(kept || {})[today]) await rtdb.set(`${STATS}/${today}`, { accounts: total });
    return { total, history: history.slice(-30) };
}

/** When an item got to a status, by its log; null if it is not there now. */
function reached(item, status) {
    if (item.status !== status) return null;
    const line = Object.entries(item.log || {}).filter(([, l]) => l.what === 'status' && l.to === status).map(([id]) => id).sort().pop();
    return line ? Number(line.split('-')[0]) : null;
}

const isOpen = (row) => row.status !== 'done' && row.status !== 'closed';

const overview = route('GET', async () => {
    const now = Date.now(), today = dateOf(now);
    const dates = Array.from({ length: DAYS }, (_, i) => dateOf(now - (DAYS - 1 - i) * DAY));
    const [bugs, ideas, runs, proposals, accounts, players, errors, problems, abuse, cron, pulse, pulls] = await Promise.all([
        items.all('bug').then(Object.values), items.all('idea').then(Object.values),
        after('coach/_admin/runs', `${now - DAYS * DAY}-00000000`), changes.page(),
        orNull(accountsNow(today)), orNull(Promise.all(dates.map(date => playersOn(date, date < dates[DAYS - 2])))),
        orNull(rtdb.get('coach/_errors').then(all => Object.values(all || {}))), orNull(latest('coach/_bugs', 50)), orNull(latest('coach/_reports', 50)),
        orNull(rtdb.get('coach/_alerts_meta')), orNull(site.check()), github.isReady() ? orNull(changes.pulls()) : null,
    ]);
    const on = (times) => { const tally = {}; for (const at of times) if (at) tally[dateOf(at)] = (tally[dateOf(at)] || 0) + 1; return dates.map(date => tally[date] || 0); };
    const status = (list) => { const tally = {}; for (const { status: s } of list) tally[s] = (tally[s] || 0) + 1; return tally; };
    const openBugs = bugs.filter(b => items.KINDS.bug.open.includes(b.status));
    return {
        at: now, dates,
        series: { found: on(bugs.map(b => b.firstSeen)), solved: on(bugs.map(b => reached(b, 'resolved'))), ideas: on(ideas.map(i => i.firstSeen)), runs: on(runs.map(r => r.at)), players },
        bugs: { ...status(bugs), open: openBugs.length, urgent: bugs.filter(b => b.status === 'new' && ['critical', 'high'].includes(b.severity)).length, severity: Object.fromEntries(SEVERITIES.map(s => [s, openBugs.filter(b => b.severity === s).length])) },
        ideas: status(ideas),
        changes: { pending: proposals.rows.filter(c => c.status === 'pending').length, answers: proposals.rows.filter(c => c.status === 'answer').length },
        pulls: pulls && { open: pulls.rows.length, ready: pulls.rows.filter(p => p.ready).length, mends: pulls.rows.some(p => p.mends), problems: pulls.releases.filter(r => r.state === 'problem').map(r => ({ number: r.number, title: r.title })), last: pulls.releases[0] || null },
        github: { connection: github.connection(), expires: github.expires() },
        accounts,
        errors: errors && { kinds: errors.filter(e => e.last > now - DAY).length, fresh: errors.filter(e => e.first > now - DAY).length },
        visitors: problems && abuse && { problems: problems.filter(isOpen).length, abuse: abuse.filter(isOpen).length },
        site: pulse && { ...pulse, cron: (cron && cron.lastRun) || null },
    };
});

/* ---- what visitors ran into ----------------------------------------------- */

const LISTS = { problems: 'coach/_bugs', abuse: 'coach/_reports', messages: 'contact_messages' };

const visitors = route('GET', async () => {
    const [errors, problems, abuse, messages] = await Promise.all([rtdb.get('coach/_errors'), ...Object.values(LISTS).map(root => latest(root, 50))]);
    return {
        errors: Object.entries(errors || {}).map(([id, e]) => ({ id, msg: e.msg, src: String(e.src || '').split('@')[0], line: e.line, count: e.count || 1, first: e.first, last: e.last, pages: e.pages || [], stack: e.stack || '', area: areaOf(String(e.src || '').split('@')[0]) }))
            .sort((a, b) => b.last - a.last).slice(0, 60),
        problems: problems.map(p => ({ id: p.id, at: p.at, reason: p.reason, text: p.details, email: p.email || null, page: (p.context || {}).page || null, browser: (p.context || {}).browser || null, open: isOpen(p) })),
        abuse: abuse.map(p => ({ id: p.id, at: p.at, kind: p.kind, reason: p.reason, text: p.details || null, about: (p.target || {}).name || (p.target || {}).handle || (p.target || {}).uid || null, quote: (p.target || {}).text || null, open: isOpen(p) })),
        messages: messages.map(m => ({ id: m.id, at: Number(m.sentAt) || Date.parse(m.sentAt) || null, name: m.name || null, email: m.email || null, subject: m.subject || null, text: m.message || '', open: isOpen(m) })),
    };
});

const done = route('POST', async ({ body, admin }) => {
    const root = LISTS[oneOf(body.list, Object.keys(LISTS), 'A lista')];
    const id = match(body.id, /^[A-Za-z0-9_-]{1,80}$/, 'O identificador');
    if (typeof body.done !== 'boolean') throw bad('Não percebi o pedido.');
    const row = await rtdb.transact(`${root}/${id}`, now => (now ? { ...now, status: body.done ? 'done' : 'open' } : undefined));
    if (!row) throw refuse(404, 'no_item', 'Essa mensagem já não existe.');
    await audit.record(admin.uid, 'visitors-done', { target: `${body.list}/${id}`, result: body.done ? 'done' : 'open' });
});

module.exports = { overview, visitors, 'visitors-done': done };
