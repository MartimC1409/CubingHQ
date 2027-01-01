/* Tests looking for bugs in the whole site at once: who can be sent there,
   what the agent is told, and that each bug still ends up in an area.

   Run: node scripts/test_admin_bugs_whole.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { claude, codeIn, tell, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const { AREAS } = require('../api/admin/_agents/areas.js');
const { check: read } = require('../api/admin/_report-schema.js');
const GUIDE = fs.readFileSync(path.join(__dirname, '../docs/agente-scout.md'), 'utf8');
const EXAMPLE = JSON.parse(GUIDE.match(/```json\n([\s\S]*?)\n```/)[1]);

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}

let cookie;
const get = (action, query = '') => call(action, { method: 'GET', cookie, query });
const post = (action, body) => call(action, { cookie, body });
const bug = (more) => ({ ...EXAMPLE.bugs[0], ...more });

(async () => {
    /* ---- the area of each bug ------------------------------------------------ */
    const areaIn = (area, more) => read(JSON.stringify({ ...EXAMPLE, ideas: [], bugs: [bug(more)] }), { mode: 'bugs', area }).report.bugs[0].area;
    check('each bug says its area', areaIn('site', { area: 'trainers' }) === 'trainers');
    for (const area of ['site', 'nowhere', undefined, { id: 'timer' }]) {
        check(`with ${JSON.stringify(area)} it is the one of its file`, areaIn('site', { area, locations: [{ path: 'README.md' }, { path: 'vcube.js', line: 3 }] }) === 'vcube');
    }
    check('without a file of any area it is kept all the same', areaIn('site', { area: undefined, locations: [] }) === 'site');
    check('looking at one area, one that does not say is of that one', areaIn('timer', { area: undefined, locations: [{ path: 'vcube.js' }] }) === 'timer');

    /* ---- a run ------------------------------------------------------------------ */
    fresh();
    cookie = await signIn();
    let r = await post('run-context', { agent: 'bugs', area: 'site', notes: '' });
    check('the bug hunter can be sent to the whole site', r.status === 200 && r.body.area === 'site', r.body);
    r = await post('run-start', { agent: 'bugs', area: 'site', notes: '', key: 'the-whole-site-for-bugs' });
    check('and starts', r.status === 200, r.body);
    if (r.status === 200) {
        const { id } = r.body, { text } = claude.sessions.at(-1);
        check('it is told so, with every area and where each begins', /^Modo: bugs$/m.test(text) && /^Área: site \(Todo o site\)$/m.test(text) && AREAS.every(a => text.includes(`- ${a.id} | ${a.name} | ${a.files.join(', ')}`)), text.slice(0, 600));
        r = await tell(codeIn(text), { report: JSON.stringify({ ...EXAMPLE, mode: 'bugs', area: 'site', ideas: [], bugs: [bug({ key: 'one', area: 'daily' }), bug({ key: 'two', area: 'i18n' })] }), final: true });
        const kept = await rtdb.get('coach/_admin/findings');
        check('each bug is kept in its area', r.status === 200 && kept.one.area === 'daily' && kept.two.area === 'i18n', r.body);
        check('the panel knows when that was', (await get('runs')).body.whole.bugs === (await rtdb.get(`coach/_admin/runs/${id}`)).at);
        check('and automatic still has every area to see', (await post('run-context', { agent: 'bugs', area: 'auto' })).body.area === AREAS[0].id);
    }

    /* ---- an agent of the owner's -------------------------------------------------- */
    const mine = (work) => post('agent-save', { name: 'Ronda', work, area: 'site', mission: 'Dá uma volta pelo site.', tone: 3 });
    check('one that looks for bugs can have it as its usual area', (await mine('bugs')).status === 200);
    check('one that looks for both still takes one area at a time', (await mine('both')).status === 400);

    /* ---- the instructions ------------------------------------------------------------ */
    const bugs = GUIDE.slice(GUIDE.indexOf('\n## Modo "bugs"'), GUIDE.indexOf('\n## Modo "features"'));
    check('the instructions say how to do it', /\n### Quando a área é todo o site\n/.test(bugs));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
