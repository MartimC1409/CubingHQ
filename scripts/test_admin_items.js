/* Tests what the owner does with bugs, ideas and settings, and the setting
   up of the agent.

   Run: node scripts/test_admin_items.js */
'use strict';

const { claude, clock, fresh, call, signIn } = require('./admin_fakes.js');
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
    check('settings start with the agreed limits', r.body.settings.limitBugs === 500 && r.body.settings.limitFeatures === 300 && r.body.settings.limitBoth === 700 && r.body.settings.limitMonth === 4000 && r.body.settings.visitorReports === false);
    check('a key is there or missing, never shown', r.body.connections.anthropic === true && !r.text.includes(claude.KEY) && !r.text.includes(claude.WEBHOOK_KEY));
    check('no agent yet', JSON.stringify(r.body.agents) === '{"scout":"missing","dev":"missing","research":"missing"}');
    check('testing the key asks Anthropic', (await get('settings', '?test=1')).body.test.ok === true);
    process.env.ANTHROPIC_API_KEY = 'wrong';
    r = (await get('settings', '?test=1')).body.test;
    check('and says when it is not accepted', r.ok === false && /não aceitou a chave/.test(r.message), r);
    process.env.ANTHROPIC_API_KEY = claude.KEY;

    const save = (change) => post('settings-save', { change });
    for (const [what, change] of [
        ['a setting that does not exist', { apiKey: 'x' }], ['__proto__', JSON.parse('{"__proto__":{"x":1}}')], ['a limit as text', { limitBugs: '500' }], ['a limit too high', { limitBugs: 5001 }], ['a limit too low', { limitBugs: 1 }],
        ['a month too high', { limitMonth: 50001 }], ['an unknown model', { model: 'gpt' }], ['an unknown effort', { effort: 'x' }], ['a switch that is not one', { paused: 'true' }], ['nothing', {}], ['no change', null],
        ['the database host', { researchHosts: 'simulatecubing-default-rtdb.firebaseio.com' }], ['its other names', { researchHosts: 'x.europe-west1.firebasedatabase.app' }], ['Google\'s APIs', { researchHosts: 'identitytoolkit.googleapis.com' }],
        ['a wildcard over them', { researchHosts: '*.firebaseio.com' }], ['a full address', { researchHosts: 'https://x.com/a' }], ['everything', { researchHosts: '*' }], ['a machine without a domain', { researchHosts: 'localhost' }], ['an address in numbers', { researchHosts: '169.254.169.254' }],
    ]) check(`${what} is refused`, (await save(change)).status === 400);
    check('and nothing was saved', !(await rtdb.get('coach/_admin/settings')));
    check('lowering is saved', (await save({ limitBugs: 200, limitMonth: 1000 })).status === 200 && (await settings.load()).limitBugs === 200);
    clock.advance(11 * MINUTE);
    for (const [what, change] of [['raising a limit', { limitBugs: 201 }], ['raising the month', { limitMonth: 1001 }], ['another site to reach', { researchHosts: 'www.example.com' }], ['visitors\' reports', { visitorReports: true }]]) {
        r = await save(change);
        check(`${what} asks for the password again`, r.status === 403 && r.body.error.code === 'password_needed', r.body);
    }
    for (const change of [{ limitBugs: 100 }, { paused: true }, { paused: false }, { model: 'claude-haiku-5-5' }, { visitorReports: false }, { limitBugs: 100 }]) check(`${JSON.stringify(change)} does not`, (await save(change)).status === 200);
    cookie = await signIn();
    r = await save({ researchHosts: ' WWW.Example.com \n\nwww.example.com\n a.b.org' });
    check('sites are tidied up', (await settings.load()).researchHosts === 'www.example.com\na.b.org', r.body);

    /* ---- making the agent ------------------------------------------------------------------ */
    await start();
    const [x, y] = await Promise.all([post('agents-setup'), post('agents-setup')]);
    check('two clicks do not make two agents', claude.agents.length === 1 && claude.environments.length === 2 && [x.status, y.status].sort().join() === '200,409', [x.body, y.body]);
    check('it is ready', JSON.stringify((await get('settings')).body.agents) === '{"scout":"ok","dev":"ok","research":"ok"}');
    const net = (name) => claude.environments.find(e => e.name === name).config.networking;
    check('the machine for bugs only reaches the site', net('cubinghq-dev').allowed_hosts.join() === 'www.thecubinghq.com,thecubinghq.com');
    check('the other also what is in the settings', net('cubinghq-research').allowed_hosts.includes('www.speedsolving.com') && net('cubinghq-research').type === 'limited');
    check('neither reaches the database', !JSON.stringify(claude.environments).match(/firebase|googleapis/));
    check('nor any connector', claude.environments.every(e => e.config.networking.allow_mcp_servers === false));
    r = await post('agents-setup');
    check('again changes nothing', r.body.touched.length === 0 && claude.agents[0].version === 1);
    await save({ researchHosts: 'www.example.com' });
    check('other sites make the machine out of date', (await get('settings')).body.agents.research === 'outdated');
    r = await call('run-start', { cookie, body: { mode: 'features', area: 'timer', model: 'claude-opus-5-6', effort: 'high', limit: 300, key: 'some-click-0000001' } });
    check('and nothing for ideas starts until it is updated', r.status === 409 && r.body.error.code === 'outdated', r.body);
    r = await post('agents-setup');
    check('updating keeps the same machine', r.body.touched.join() === 'research' && claude.environments.length === 2 && net('cubinghq-research').allowed_hosts.includes('www.example.com'));
    await rtdb.patch('coach/_admin/agents/scout', { hash: 'old' });
    r = await post('agents-setup');
    check('new instructions make a new version of the same agent', r.body.touched.join() === 'scout' && claude.agents.length === 1 && (await rtdb.get('coach/_admin/agents/scout')).version === 2, r.body);

    await start();
    claude.when('POST', /environments$/, () => { throw claude.problem(500, 'x'); });
    r = await post('agents-setup');
    check('a failure half way is said', r.status === 502 && claude.agents.length === 1);
    r = await post('agents-setup');
    check('and trying again does not repeat what worked', r.status === 200 && claude.agents.length === 1 && claude.environments.length === 2, r.body);
    await rtdb.del('coach/_admin/agents');
    await post('agents-setup');
    check('one we forgot about is found by name', claude.agents.length === 1);
    claude.agents[0].archived_at = 'x';
    await rtdb.patch('coach/_admin/agents/scout', { hash: 'old' });
    await post('agents-setup');
    check('one that was archived there is made again', claude.agents.length === 2);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
