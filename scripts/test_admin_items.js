/* Tests what the owner does with bugs, ideas and settings.

   Run: node scripts/test_admin_items.js */
'use strict';

const { claude, github, clock, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const settings = require('../api/admin/_lib/settings.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const MINUTE = 60 * 1000;
let cookie;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const start = async () => { fresh(); cookie = await signIn(); };
const bug = (more) => ({ title: 'Um bug', status: 'new', severity: 'low', category: 'visual', area: 'timer', visibility: 'public', actual: 'acontece', steps: ['a'], firstSeen: 1, lastSeen: 1, times: 1, ...more });

(async () => {
    /* ---- the list of bugs ------------------------------------------------ */
    await start();
    let r = await get('findings');
    check('no bugs is an empty list', r.status === 200 && !r.body.rows.length && r.body.next === null);
    await rtdb.set('coach/_admin/findings', {
        a: bug({ severity: 'low', lastSeen: 9 }), b: bug({ severity: 'critical', title: 'Média ERRADA', area: 'api' }),
        c: bug({ severity: 'high', lastSeen: 2, runs: { '1700000000000-0000000a': true } }), d: bug({ severity: 'high', lastSeen: 5, status: 'confirmed' }), e: bug({ severity: 'critical', status: 'resolved', category: 'security' }),
    });
    const ids = async (query) => (await get('findings', query)).body.rows.map(x => x.id).join('');
    check('the worst first, then the newest', await ids('?status=open') === 'bdca', await ids('?status=open'));
    check('all of them when nothing is asked', await ids('') === 'bedca');
    check('one state', await ids('?status=resolved') === 'e');
    check('filters add up', await ids('?severity=critical&area=api') === 'b' && await ids('?category=security&area=api') === '');
    check('search ignores case and accents', await ids('?q=media') === 'b' && await ids('?q=errada%20M%C3%89DIA') === 'b' && await ids('?q=nada') === '');
    check('those of one run', await ids('?run=1700000000000-0000000a') === 'c' && await ids('?run=1700000000000-0000000b') === '' && (await get('findings', '?run=x')).status === 400);
    check('the tally counts every state under the filters', JSON.stringify((await get('findings', '?status=open')).body.tally) === '{"new":3,"confirmed":1,"resolved":1}');
    check('the list does not carry the whole text', !('actual' in (await get('findings')).body.rows[0]));
    for (const query of ['?status=x', '?severity=x', '?area=x', '?category=__proto__', '?from=-1', '?from=x', `?q=${'a'.repeat(101)}`]) check(`${query.slice(0, 20)} is refused`, (await get('findings', query)).status === 400);
    await rtdb.set('coach/_admin/findings', Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`k-${i}`, bug({ lastSeen: i })])));
    const pages = [await get('findings'), await get('findings', '?from=30'), await get('findings', '?from=60')].map(x => x.body);
    check('30 at a time, none lost', pages.map(p => p.rows.length).join() === '30,30,5' && pages.map(p => p.next).join() === '30,60,' && new Set(pages.flatMap(p => p.rows.map(x => x.id))).size === 65);

    /* ---- one bug -------------------------------------------------------------- */
    await start();
    await rtdb.set('coach/_admin/findings', { a: bug(), b: bug(), c: bug({ status: 'duplicate', duplicateOf: 'b' }) });
    check('a bug opens', (await get('finding', '?id=a')).body.item.actual === 'acontece');
    check('one that does not exist is a 404', (await get('finding', '?id=zz')).status === 404);
    for (const id of ['', '../runs', 'a/b', 'A', '__proto__']) check(`the id "${id}" is refused`, (await get('finding', `?id=${encodeURIComponent(id)}`)).status === 400);
    r = await post('finding-update', { id: 'a', status: 'confirmed', severity: 'high', note: '  Visto no telemóvel ' });
    check('state, gravity and a note at once', r.status === 200 && r.body.item.status === 'confirmed' && r.body.item.severity === 'high' && Object.values(r.body.item.log).map(l => l.what).join() === 'status,severity,note', r.body);
    check('it is in the activity log, without the note', (await get('audit')).body.entries.some(e => e.action === 'finding-update' && e.target === 'a' && e.result === 'confirmed') && !(await get('audit')).text.includes('telemóvel'));
    r = await post('finding-update', { id: 'a', status: 'duplicate', duplicateOf: 'b' });
    check('it can be a duplicate of another', r.body.item.duplicateOf === 'b');
    r = await post('finding-update', { id: 'a', status: 'new' });
    check('and stop being one', r.body.item.status === 'new' && !r.body.item.duplicateOf, r.body);
    for (const [what, body] of [
        ['of itself', { status: 'duplicate', duplicateOf: 'a' }], ['of nothing', { status: 'duplicate' }], ['of one that does not exist', { status: 'duplicate', duplicateOf: 'zz' }],
        ['of another duplicate', { status: 'duplicate', duplicateOf: 'c' }],
        ['a state only work can give', { status: 'in_review' }], ['a state of ideas', { status: 'approved' }], ['another gravity', { severity: 'x' }], ['nothing', {}], ['an endless note', { note: 'a'.repeat(2001) }], ['a note that is not text', { note: { a: 1 } }],
    ]) check(`${what} is refused`, (await post('finding-update', { id: 'a', ...body })).status === 400);
    check('changing what does not exist is a 404', (await post('finding-update', { id: 'zz', note: 'x' })).status === 404 && !(await rtdb.get('coach/_admin/findings/zz')));
    const both = await Promise.all([post('finding-update', { id: 'b', note: 'um' }), post('finding-update', { id: 'b', note: 'dois' })]);
    check('two notes at once are both kept', both.every(x => x.status === 200) && Object.keys((await rtdb.get('coach/_admin/findings/b')).log).length === 2);
    for (let i = 0; i < 65; i++) await post('finding-update', { id: 'b', note: `n${i}` });
    check('the history keeps the last 60', (log => log.length === 60 && log.at(-1).text === 'n64')(Object.values((await rtdb.get('coach/_admin/findings/b')).log)));

    r = await post('finding-update', { create: { title: 'À mão', severity: 'medium', category: 'i18n', area: 'i18n', actual: 'Falta uma tradução', steps: 'abre\n\n  muda para alemão ' } });
    const mine = (await get('finding', `?id=${r.body.id}`)).body.item;
    check('one written by hand', mine.byHand === true && mine.steps.join('|') === 'abre|muda para alemão' && mine.status === 'confirmed' && mine.visibility === 'private', mine);
    check('needs a title and what happens', (await post('finding-update', { create: { title: 'x', severity: 'low', category: 'i18n', area: 'i18n' } })).status === 400);

    /* ---- ideas -------------------------------------------------------------------- */
    await start();
    const idea = { title: 'Ideia', area: 'timer', problem: 'p', proposal: 'q', score: { impact: 4, reach: 3, confidence: 2, effort: 5 } };
    r = await post('idea-update', { create: idea });
    const id = r.body.id;
    check('an idea by hand gets its priority', (await get('idea', `?id=${id}`)).body.item.priority === 4.8);
    const wide = (await post('idea-update', { create: { ...idea, title: 'Para tudo', area: 'site' } })).body.id;
    check('one can be about the whole site', (await get('idea', `?id=${wide}`)).body.areaName === 'Todo o site' && (await get('ideas', '?area=site')).body.rows.map(x => x.title).join() === 'Para tudo' && (await get('ideas')).body.areas.at(-1).id === 'site');
    await rtdb.set(`coach/_admin/ideas/${wide}`, null);
    check('a bug is always somewhere', (await post('finding-update', { create: { title: 'x', severity: 'low', category: 'i18n', area: 'site', actual: 'y' } })).status === 400 && !(await get('findings')).body.areas.some(a => a.id === 'site'));
    check('a score out of range is refused', (await post('idea-update', { create: { ...idea, score: { ...idea.score, effort: 0 } } })).status === 400);
    await post('idea-update', { create: { ...idea, title: 'Melhor', score: { impact: 5, reach: 5, confidence: 5, effort: 1 } } });
    check('ideas come by priority', (await get('ideas')).body.rows.map(x => x.title).join() === 'Melhor,Ideia');
    check('rejecting asks why', (await post('idea-update', { id, status: 'rejected' })).status === 400);
    r = await post('idea-update', { id, status: 'rejected', reason: 'Já temos' });
    check('and keeps it', r.body.item.reason === 'Já temos');
    r = await post('idea-update', { id, status: 'approved' });
    check('until it is no longer rejected', r.body.item.status === 'approved' && !r.body.item.reason);
    check('an idea has no gravity', (await post('idea-update', { id, severity: 'high' })).status === 400);

    /* ---- settings --------------------------------------------------------------------- */
    await start();
    r = await get('settings');
    check('settings start closed and running', JSON.stringify(r.body.settings) === '{"paused":false,"visitorReports":false}', r.body.settings);
    check('the connection is there or missing, never shown', JSON.stringify(r.body.connections) === '{"SCOUT_URL":"ok","SCOUT_TOKEN":"ok","GITHUB_ADMIN_TOKEN":"ok"}' && ![claude.TASK, claude.TOKEN, github.TOKEN].some(x => r.text.includes(x)));
    check('Google is ready to be connected, and is not', JSON.stringify(r.body.google) === '{"variables":{"GOOGLE_ADMIN_CLIENT_ID":"ok","GOOGLE_ADMIN_CLIENT_SECRET":"ok"},"connection":null}', r.body.google);
    check('the text for the task comes along', /docs\/agente-scout\.md/.test(r.body.prompt) && r.body.open === 0);
    process.env.SCOUT_URL = 'https://api.anthropic.com/v1/messages';
    delete process.env.SCOUT_TOKEN;
    r = await get('settings');
    check('it says what is wrong and what is missing', JSON.stringify(r.body.connections) === '{"SCOUT_URL":"invalid","SCOUT_TOKEN":"missing","GITHUB_ADMIN_TOKEN":"ok"}', r.body.connections);

    const save = (change) => post('settings-save', { change });
    for (const [what, change] of [
        ['a setting that does not exist', { apiKey: true }], ['__proto__', JSON.parse('{"__proto__":{"x":1}}')], ['constructor', { constructor: true }], ['a switch that is not one', { paused: 'true' }], ['a mix of good and bad', { paused: true, x: true }],
        ['nothing', {}], ['no change', null], ['a list', [true]],
    ]) check(`${what} is refused`, (await save(change)).status === 400);
    check('and nothing was saved', !(await rtdb.get('coach/_admin/settings')));
    r = await save({ paused: true });
    check('pausing is saved', r.status === 200 && r.body.changed.join() === 'paused' && (await settings.load()).paused === true);
    r = await save({ paused: true });
    check('again changes nothing', r.status === 200 && !r.body.changed.length && (await get('audit')).body.entries.filter(e => e.action === 'settings-save').length === 1);
    clock.advance(11 * MINUTE);
    r = await save({ visitorReports: true });
    check('letting the agent read reports asks for the password again', r.status === 403 && r.body.error.code === 'password_needed' && !(await settings.load()).visitorReports, r.body);
    for (const change of [{ paused: false }, { visitorReports: false }]) check(`${JSON.stringify(change)} does not`, (await save(change)).status === 200);
    cookie = await signIn();
    check('and then it can', (await save({ visitorReports: true })).status === 200 && (await settings.load()).visitorReports === true);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
