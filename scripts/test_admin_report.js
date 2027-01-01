/* Tests what the panel accepts from the Scout's report.json: the example the
   agent is given, bad items among good ones, sizes, and that nothing about
   security or privacy ever comes out as public.

   Run: node scripts/test_admin_report.js */
'use strict';

const { check: read, BadReport, priorityOf, safePath, MAX } = require('../api/admin/_report-schema.js');
const { MODES, PROMPT } = require('../api/admin/_agents/scout.js');
const { AREAS, areaOf, matcher } = require('../api/admin/_agents/areas.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
const fileText = (file) => require('fs').readFileSync(`${__dirname}/../${file}`, 'utf8');
const GUIDE = fileText('docs/agente-scout.md');
const EXAMPLE = GUIDE.match(/```json\n([\s\S]*?)\n```/)[1];
const RUN = { mode: 'both', area: 'timer' };
const example = () => JSON.parse(EXAMPLE);
const readObject = (object) => read(JSON.stringify(object), RUN);
const bug = (more) => ({ ...example().bugs[0], ...more });
const idea = (more) => ({ ...example().ideas[0], ...more });
const withBugs = (...bugs) => readObject({ ...example(), bugs });
const withIdeas = (...ideas) => readObject({ ...example(), ideas });
const refuses = (text) => { try { read(text, RUN); return false; } catch (e) { return e instanceof BadReport; } };

/* ---- what the agent is told is what is accepted -------------------------- */
{
    const { report, refused, cut } = read(EXAMPLE, RUN);
    check('the example in the instructions is accepted whole', !refused.length && !cut.length && report.bugs.length === example().bugs.length && report.ideas.length === example().ideas.length, { refused, cut });
    const lost = (given, kept) => Object.keys(given).filter(name => !(name in kept));
    check('and no field of a bug in it is ignored', !lost(example().bugs[0], report.bugs[0]).length, lost(example().bugs[0], report.bugs[0]));
    check('nor of an idea', !lost(example().ideas[0], report.ideas[0]).length, lost(example().ideas[0], report.ideas[0]));
    for (const word of ['critical', 'accessibility', 'screenshot', 'report, code ou web', 'S, M ou L', '25 bugs, 10 ideias, 25 suspeitas', '1,5 MB', '40 ficheiros e 8 MB']) check(`the instructions mention "${word}"`, GUIDE.includes(word));
    for (const mode of MODES) check(`they have a part for ${mode}`, GUIDE.includes(`## Modo "${mode}"`));
    const program = fileText('scripts/scout.js');
    for (const [, command] of GUIDE.matchAll(/`node scripts\/scout\.js (\w+)/g)) check(`the program knows ${command}`, new RegExp(`^    (async )?${command}\\b`, 'm').test(program));
    check('both name the same folder', program.includes("'/tmp/cubinghq-scout'") && GUIDE.includes('/tmp/cubinghq-scout/site'));
    check('the text for the task says where they are, and what is forbidden', PROMPT.includes('docs/agente-scout.md') && PROMPT.includes('scripts/scout.js') && /não faças commits, push/.test(PROMPT));
    check('they are not published with the site', ['docs/', 'scripts/'].every(folder => fileText('.vercelignore').split('\n').includes(folder)));
}

/* ---- the file itself ------------------------------------------------------- */
check('not JSON is refused', refuses('{'));
check('a list is refused', refuses('[]'));
check('null is refused', refuses('null'));
check('over 2 MB is refused', refuses(JSON.stringify({ summary: 'a'.repeat(MAX.bytes) })));
{
    const { report, refused } = readObject({});
    check('an empty report is an empty report', !refused.length && !report.bugs.length && !report.ideas.length && report.summary === null && report.baseCommit === null);
    check('lists that are not lists are empty', !readObject({ bugs: 'x', ideas: { 0: 1 }, suspicions: 3, coverage: [] }).report.bugs.length);
    check('a commit that is not one is dropped', readObject({ baseCommit: '../../x' }).report.baseCommit === null);
}

/* ---- bugs -------------------------------------------------------------------- */
{
    const good = [bug({ key: 'one' }), bug({ key: 'two' })];
    const { report, refused } = withBugs(good[0], bug({ key: 'Bad Key!' }), 'text', null, bug({ key: 'three', severity: 'urgent' }), bug({ key: 'four', category: 'x' }), bug({ key: 'five', title: ' ' }), good[1]);
    check('bad ones in the middle do not cost the good ones', report.bugs.map(b => b.key).join() === 'one,two', report.bugs.map(b => b.key));
    check('and each is listed with a reason', refused.length === 6 && refused.every(r => r.title && r.reason), refused);
}
check('a repeated key is refused the second time', (({ report, refused }) => report.bugs.length === 1 && refused.length === 1)(withBugs(bug(), bug())));
for (const [what, change] of [['steps', { steps: [] }], ['evidence', { evidence: [] }], ['usable evidence', { evidence: [{ type: 'test', file: '../../etc/passwd' }] }], ['steps that are text', { steps: [1, {}] }]]) {
    const { report, refused } = withBugs(bug(change));
    const last = report.suspicions.at(-1);
    check(`a bug without ${what} becomes a suspicion`, !report.bugs.length && !refused.length && last.title === bug().title && /falta/.test(last.toConfirm), report.suspicions);
}
for (const category of ['security', 'privacy']) check(`${category} is private whatever the report says`, withBugs(bug({ category, visibility: 'public' })).report.bugs[0].visibility === 'private');
check('no visibility is private', withBugs(bug({ visibility: undefined })).report.bugs[0].visibility === 'private');
check('public is public otherwise', withBugs(bug({ category: 'visual', visibility: 'public' })).report.bugs[0].visibility === 'public');
check('an unknown area is the one of the run', withBugs(bug({ area: 'nowhere' })).report.bugs[0].area === 'timer');
check('fields nobody asked for do not come through', !JSON.stringify(withBugs(bug({ status: 'resolved', __proto__: { x: 1 }, evil: 1 })).report).includes('evil') && !('status' in withBugs(bug({ status: 'resolved' })).report.bugs[0]));
{
    const html = '<img src=x onerror=alert(1)>';
    check('HTML is kept as the text it is', withBugs(bug({ actual: html })).report.bugs[0].actual === html);
    check('control characters are not', withBugs(bug({ actual: 'a\u0000b\u001bc' })).report.bugs[0].actual === 'a b c');
    const long = withBugs(bug({ actual: 'a'.repeat(5000) }));
    check('a long text is cut and it says so', long.report.bugs[0].actual.length === MAX.text && long.cut.length === 1, long.cut);
    const many = withBugs(...Array.from({ length: 40 }, (_, i) => bug({ key: `k-${i}` })));
    check('at most 25 bugs, and it says so', many.report.bugs.length === 25 && /25 de 40/.test(many.cut[0]), many.cut);
    check('a bug is not its own duplicate', withBugs(bug({ duplicateOf: bug().key })).report.bugs[0].duplicateOf === null);
}
for (const path of ['timer.js', 'api/admin/[action].js', 'evidence/a b.png', './x.js']) check(`${path} is a path`, safePath(path) !== null);
for (const path of ['../x', 'a/../b', '/etc/passwd', 'a//b', 'C:\\x', '', null, 'a\nb', 'a'.repeat(300), '..', './../x', 'https://x.y/z']) check(`${JSON.stringify(path)} is not`, safePath(path) === null);

/* ---- ideas -------------------------------------------------------------------- */
check('priority is impact by reach by confidence over effort', priorityOf({ impact: 4, reach: 3, confidence: 2, effort: 5 }) === 4.8 && priorityOf({ impact: 1, reach: 1, confidence: 1, effort: 3 }) === 0.3);
check('and is worked out here, not taken from the report', withIdeas(idea({ priority: 999, score: { impact: 2, reach: 2, confidence: 2, effort: 2 } })).report.ideas[0].priority === 4);
for (const score of [undefined, {}, { impact: 6, reach: 1, confidence: 1, effort: 1 }, { impact: 1, reach: 1, confidence: 1, effort: 0 }, { impact: 1.5, reach: 1, confidence: 1, effort: 1 }, { impact: '5', reach: 1, confidence: 1, effort: 1 }]) {
    check(`a score of ${JSON.stringify(score)} is refused`, withIdeas(idea({ score })).refused.length === 1);
}
check('an idea without a problem is refused', withIdeas(idea({ problem: '' })).refused.length === 1);
{
    const from = (run, area) => read(JSON.stringify({ ...example(), ideas: [idea({ area })] }), run).report.ideas[0].area;
    const all = { mode: 'features', area: 'site' };
    check('looking at the whole site, each idea says its area', from(all, 'trainers') === 'trainers');
    for (const area of ['site', 'nowhere', undefined, { id: 'timer' }]) check(`and with ${JSON.stringify(area)} it is about all of it`, from(all, area) === 'site');
    check('looking at one area, they are all of that one', from(RUN, 'trainers') === 'timer');
}
check('at most 10 ideas', withIdeas(...Array.from({ length: 14 }, (_, i) => idea({ key: `k-${i}` }))).report.ideas.length === 10);
check('at most 25 suspicions', readObject({ suspicions: Array.from({ length: 60 }, () => ({ title: 'x' })) }).report.suspicions.length === 25);

/* ---- areas ----------------------------------------------------------------------- */
{
    const files = require('child_process').execSync('git ls-files --cached --others --exclude-standard', { cwd: `${__dirname}/..` }).toString().trim().split('\n');
    for (const area of AREAS) {
        const dead = area.files.filter(pattern => !files.some(file => matcher(pattern).test(file)));
        check(`every file of the area ${area.id} exists`, !dead.length, dead);
    }
    const orphans = files.filter(f => /^[^/]+\.(js|css|html)$/.test(f) && !areaOf(f) && !['admin.html', 'admin_records.html', 'refunds.html'].includes(f));
    check('every page and script at the root has an area', !orphans.length, orphans);
    check('an error goes to the closest area', areaOf('timer-core.js') === 'timer' && areaOf('api/auth/_daily.js') === 'daily' && areaOf('api/_lib/rtdb.js') === 'api' && areaOf('nothing.xyz') === null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
