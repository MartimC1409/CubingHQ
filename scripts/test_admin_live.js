/* Tests what the owner follows: the agents made on the panel, what each
   one is doing right now (its notes, its screen, its terminal), the first
   screen's numbers and what visitors ran into.

   Run: node scripts/test_admin_live.js */
'use strict';

const { claude, github, pages, codeIn, tell, clock, db, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
let cookie, clicks = 0;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const start = (more) => post('run-start', { agent: 'bugs', area: 'timer', notes: '', key: `click-number-${String(++clicks).padStart(6, '0')}`, ...more });
async function running(more) {
    const r = await start(more);
    if (r.status !== 200) throw new Error(r.text);
    const code = codeIn(claude.sessions.at(-1).text);
    await tell(code, { step: 'O agente começou', hello: true });
    return [r.body.id, code];
}
const ready = async () => { fresh(); cookie = await signIn(); };
const mine = (more) => ({ name: 'Revisor de textos', work: 'both', area: 'auto', mission: 'Lê os textos do site e procura erros de português.', tone: 3, ...more });

(async () => {
    /* ---- the owner's agents ------------------------------------------------ */
    await ready();
    let r = await get('agents');
    check('three come with the panel', r.body.rows.length === 3 && r.body.rows.every(a => a.builtIn && a.name && a.about) && r.body.canChange && r.body.ready, r.body);
    for (const [what, more] of [
        ['no name', { name: ' ' }], ['an endless name', { name: 'a'.repeat(41) }], ['no mission', { mission: '' }], ['an endless mission', { mission: 'a'.repeat(4001) }], ['a made up work', { work: 'all' }],
        ['an area that does not exist', { area: 'x' }], ['the whole site, to look for bugs as well', { area: 'site' }], ['the whole site, to look for bugs', { work: 'bugs', area: 'site' }], ['a choice left open, to change', { work: 'change', area: 'auto' }], ['a colour that is not there', { tone: 9 }], ['a tone that is not a number', { tone: '1' }], ['somebody else\'s id', { id: 'bugs' }],
    ]) check(`${what} is refused`, (await post('agent-save', mine(more))).status === 400);
    check('one that is not there cannot be changed', (await post('agent-save', mine({ id: '1700000000000-00000000' }))).status === 404);
    r = await post('agent-save', mine());
    const id = r.body.id;
    check('one is made', r.status === 200 && (await get('agents')).body.rows.at(-1).name === 'Revisor de textos', r.body);
    await post('agent-save', mine({ id, name: 'Revisor' }));
    check('and changed, staying one', (await get('agents')).body.rows.length === 4 && (await get('agents')).body.rows.at(-1).name === 'Revisor');
    check('it is in the activity log', (await get('audit')).body.entries.filter(e => e.action === 'agent-save').length === 2);
    for (const area of ['site', 'auto', 'timer']) {
        r = await post('agent-save', mine({ work: 'features', area }));
        check(`one that looks for ideas can have ${area}`, r.status === 200 && (await get('agents')).body.rows.at(-1).area === area, r.body);
        await post('agent-remove', { id: r.body.id });
    }

    const [rid, code] = await running({ agent: id, notes: 'Só o inglês' });
    const { text } = claude.sessions[0];
    check('its mission goes with it, as the owner speaking', /^Modo: both/m.test(text) && /## Notas do dono\nMissão do agente “Revisor”:\nLê os textos do site[\s\S]*Para esta execução:\nSó o inglês/.test(text), text.slice(0, 800));
    check('the run carries its name', (await get('run', `?id=${rid}`)).body.run.agent.name === 'Revisor');
    r = (await get('agents')).body.rows.at(-1);
    check('and the list says what it last did', r.runs === 1 && r.last.id === rid && !r.last.ended, r);
    check('while it works it is not removed', (await post('agent-remove', { id })).status === 409);
    await post('run-stop', { id: rid });
    check('and afterwards it is', (await post('agent-remove', { id })).status === 200 && (await get('agents')).body.rows.length === 3);
    check('its runs stay, with its name', (await get('runs')).body.rows[0].agent.name === 'Revisor');
    check('the ones of the panel are not removed', (await post('agent-remove', { id: 'bugs' })).status === 400);
    for (let i = 0; i < 20; i++) await post('agent-save', mine({ name: `n${i}` }));
    check('at most twenty', (await post('agent-save', mine())).status === 409);

    /* ---- following them ------------------------------------------------------- */
    await ready();
    r = await get('live');
    check('nothing going on is an empty answer', r.status === 200 && !r.body.runs.length && !r.body.feed.length && r.body.ready && r.body.paused === false, r.body);
    db.before = (method, at) => { if (at.includes('/feed/')) throw new Error('gone'); };
    const [a, one] = await running({ notes: 'Vê as médias' });
    db.before = null;
    check('news that could not be written stop nothing', a && !(await get('live')).body.feed.length);
    const [b, two] = await running({ area: 'api' });
    for (let i = 1; i <= 10; i++) await tell(one, { step: `Passo ${i}` });
    check('there is no screen yet', (await get('run-screen', `?id=${a}`)).status === 404);
    await tell(one, { screen: { data: JPEG.toString('base64'), title: 'Timer' } });
    await tell(one, { term: { command: 'npm test', text: 'ok 1\nok 2', running: true } });
    r = await get('live');
    const live = r.body.runs.find(x => x.id === a);
    check('all of them, with the last things said', r.body.runs.length === 2 && live.last.map(s => s.text).join() === [10, 9, 8, 7, 6, 5, 4, 3].map(i => `Passo ${i}`).join(), live);
    check('its terminal', live.term.command === 'npm test' && live.term.text === 'ok 1\nok 2' && live.term.running === true, live.term);
    check('and that there is a screen', live.screenAt > 1e12 && live.screenTitle === 'Timer' && !r.text.includes(JPEG.toString('base64')));
    check('the other one has none of it', !r.body.runs.find(x => x.id === b).screenAt && !r.body.runs.find(x => x.id === b).term);
    check('nor what the owner wrote to any', !('mission' in live) && !('notes' in live) && !r.text.includes('Vê as médias'), live);
    check('and no code of any', !r.text.includes(one.split('.')[1]) && !r.text.includes(two.split('.')[1]));
    r = await get('run-screen', `?id=${a}`);
    check('the screen is a picture and nothing else', r.status === 200 && r.headers['content-type'] === 'image/jpeg' && r.body.equals(JPEG) && /sandbox/.test(r.headers['content-security-policy']) && r.headers['cache-control'] === 'private, no-store');
    await tell(one, { screen: { data: Buffer.concat([JPEG, JPEG]).toString('base64') } });
    check('only the last is kept', (await get('run-screen', `?id=${a}`)).body.length === JPEG.length * 2 && typeof (await rtdb.get(`coach/_admin/screens/${a}`)) === 'string');
    check('without a new title there is none', !(await get('run', `?id=${a}`)).body.run.screenTitle);
    for (const [what, screen] of [['a page', { data: Buffer.from('<script>alert(1)</script>').toString('base64') }], ['an SVG', { data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64') }], ['nothing', { data: '' }], ['no data', {}], ['something that is not base64', { data: '%%%' }], ['a huge one', { data: Buffer.concat([JPEG, Buffer.alloc(400 * 1024)]).toString('base64') }]]) {
        check(`${what} is not a screen`, (await tell(one, { screen })).status === 400);
    }
    for (const term of [{ text: 'x' }, { command: 'a'.repeat(301) }, { command: 'x', text: 'a'.repeat(8001) }, { command: { a: 1 } }]) check(`${JSON.stringify(term).slice(0, 30)} is not a terminal`, (await tell(one, { term })).status === 400);
    await tell(one, { term: { command: 'npm test', text: 'fim', code: 1 } });
    check('how it ended is there', (await get('run-steps', `?id=${a}`)).body.term.code === 1 && !(await get('run-steps', `?id=${a}`)).body.term.running);
    await post('run-stop', { id: a });
    check('once it ended it is not among them, and says no more', (await get('live')).body.runs.length === 1 && (await tell(one, { screen: { data: JPEG.toString('base64') } })).status === 410);
    check('what it last showed can still be seen', (await get('run-screen', `?id=${a}`)).status === 200);
    r = (await get('live')).body.feed;
    check('and the news tell it, newest first', r[0].what === 'run-stopped' && r[0].to === `execucoes/${a}` && r.filter(f => f.what === 'run-started').length === 1 && r[0].title === 'Caça-bugs · Timer e estatísticas', r);

    /* ---- the first screen --------------------------------------------------------- */
    await ready();
    const now = Date.now(), day = (n) => new Date(now - n * DAY).toISOString().slice(0, 10);
    const bug = (more) => ({ title: 'x', status: 'new', severity: 'low', area: 'timer', firstSeen: now, lastSeen: now, times: 1, ...more });
    await rtdb.set('coach/_admin/findings', { a: bug({ severity: 'critical', log: { [`${now - DAY}-00000001`]: { what: 'status', from: 'new', to: 'resolved' } } }), b: bug({ severity: 'high', status: 'confirmed', firstSeen: now - 2 * DAY }), c: bug({ status: 'resolved', firstSeen: now - 40 * DAY, log: { [`${now - DAY}-00000000`]: { what: 'status', from: 'new', to: 'resolved' } } }), d: bug({ status: 'in_review' }) });
    await rtdb.set('coach/_admin/ideas', { i: { title: 'x', status: 'new', firstSeen: now } });
    await rtdb.set(`coach/_daily/${day(1)}`, { u1: { t: 1 }, u2: { t: 2 } });
    await rtdb.set(`coach/_daily/${day(0)}`, { u1: { t: 1 } });
    await rtdb.set('coach/_errors', { e1: { msg: 'TypeError: x', src: 'timer.js@12345678', line: 3, count: 4, first: now - 2 * DAY, last: now }, e2: { msg: 'velho', first: 1, last: 1, count: 1 } });
    await rtdb.set('coach/_bugs', { b1: { at: now, reason: 'timer', details: 'O timer parou', email: 'visitante@example.test', status: 'open', context: { page: '/timer.html', browser: 'Firefox' } }, b2: { at: 1, reason: 'x', details: 'y', status: 'done' } });
    await rtdb.set('contact_messages', { m1: { name: 'Rui', email: 'rui@example.test', subject: 'Olá', message: '<b>oi</b>', sentAt: now } });
    await rtdb.set('coach/_alerts_meta', { lastRun: now - 5 * 60 * MINUTE });
    await rtdb.set(`coach/_admin/stats/${day(3)}`, { accounts: 1 });
    r = await get('overview');
    const o = r.body;
    check('it counts the bugs', o.bugs.open === 3 && o.bugs.urgent === 1 && o.bugs.new === 1 && o.bugs.severity.high === 1 && o.ideas.new === 1, o.bugs);
    check('by day', o.dates.length === 14 && o.dates.at(-1) === day(0) && o.series.found.at(-1) === 2 && o.series.found.at(-3) === 1 && o.series.solved.at(-2) === 1 && o.series.solved.reduce((s, n) => s + n) === 1, o.series);
    check('who played', o.series.players.at(-2) === 2 && o.series.players.at(-1) === 1 && o.series.players[0] === 0, o.series.players);
    check('the accounts, with what is known of before', o.accounts.total === 2 && o.accounts.history.length === 1 && (await rtdb.get(`coach/_admin/stats/${day(0)}`)).accounts === 2, o.accounts);
    check('errors and visitors', o.errors.kinds === 1 && o.errors.fresh === 0 && o.visitors.problems === 1, [o.errors, o.visitors]);
    check('and that the site answers', o.site.checks.length >= 4 && o.site.checks.every(c => c.ok) && o.site.cron > 0, o.site);
    check('no email and no name in any of it', !/@example\.test|acct_|Rui/.test(r.text));
    db.before = (method, at) => { if (/_daily|accounts|_errors/.test(at) && !at.includes('_admin')) throw new Error('gone'); };
    github.next = () => { throw new TypeError('fetch failed'); };
    r = await get('overview');
    db.before = null;
    check('a part that fails is a gap, not the end', r.status === 200 && r.body.accounts === null && r.body.errors === null && r.body.pulls === null && r.body.bugs.open === 3, r.body);
    const askedBefore = pages.asked;
    await get('overview');
    check('the site is asked once a minute at most', pages.asked === askedBefore, [askedBefore, pages.asked]);
    pages.broken = { '/timer.html': 500, '/guides/': 'Volta mais tarde', '/api/battle': '<html>' };
    clock.advance(2 * MINUTE);
    r = await get('overview');
    check('a page that is down is said', r.body.site.checks.some(c => !c.ok && c.path === '/timer.html' && c.problem), r.body.site);
    check('and one that answers something else', r.body.site.checks.filter(c => c.problem === 'respondeu outra coisa').map(c => c.path).join() === '/guides/,/api/battle', r.body.site);

    /* ---- what visitors ran into ------------------------------------------------------- */
    r = await get('visitors');
    check('errors, problems and messages are listed', r.body.errors[0].src === 'timer.js' && r.body.errors[0].area === 'timer' && r.body.problems.length === 2 && r.body.messages[0].text === '<b>oi</b>', r.body);
    check('one is marked as dealt with', (await post('visitors-done', { list: 'problems', id: 'b1', done: true })).status === 200 && (await rtdb.get('coach/_bugs/b1')).status === 'done' && (await get('visitors')).body.problems.every(p => !p.open));
    check('and back', (await post('visitors-done', { list: 'messages', id: 'm1', done: true })).status === 200 && (await post('visitors-done', { list: 'messages', id: 'm1', done: false })).status === 200 && (await get('visitors')).body.messages[0].open);
    check('one that is gone is a 404', (await post('visitors-done', { list: 'problems', id: 'nada', done: true })).status === 404 && !(await rtdb.get('coach/_bugs/nada')));
    for (const bad of [{ list: 'errors', id: 'e1' }, { list: 'x', id: 'b1' }, { list: 'problems', id: '../x' }, { list: 'problems', id: 'b1', done: 'yes' }]) check(`${JSON.stringify(bad)} is refused`, (await post('visitors-done', { done: true, ...bad })).status === 400);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
