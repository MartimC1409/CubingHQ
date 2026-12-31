/* Tests that changes made at the same time go together by themselves:
   what git does, against git itself; the lines every change here touches,
   which git stops at; and that what does not go together is said, never
   guessed.

   Run: node scripts/test_admin_join.js */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { join, merge } = require('../api/admin/_lib/join.js');
const { linesOf, changes } = require('../api/admin/_lib/diff.js');
const { stampOf, isPage } = require('../api/_lib/stamps.js');
const { htmlFiles } = require('./version_assets.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}` : '')); }
}

/* ---- a site small enough to read ------------------------------------------- */

const blobs = new Map();
const tree = (files) => new Map(Object.entries(files).filter(([, text]) => text !== null).map(([name, text]) => {
    const [content, mode] = Array.isArray(text) ? text : [text, '100644'], bytes = Buffer.from(content);
    const sha = require('crypto').createHash('sha1').update(bytes).digest('hex');
    blobs.set(sha, bytes);
    return [name, { sha, mode }];
}));
/** The files after joining what `ours` and `theirs` changed in `base`, and what join() said. */
async function joined(base, ours, theirs) {
    const trees = [base, { ...base, ...ours }, { ...base, ...theirs }].map(tree), asked = [];
    const answer = await join(...trees, async (sha) => { asked.push(sha); return blobs.get(sha); });
    const files = Object.fromEntries([...trees[1]].map(([name, e]) => [name, blobs.get(e.sha).toString()]));
    for (const e of answer.entries) { if (e.sha === null) delete files[e.path]; else files[e.path] = e.content === undefined ? blobs.get(e.sha).toString() : e.content; }
    return { ...answer, files, asked };
}
const page = (stamps, more = '') => `<html>\n${Object.entries(stamps).map(([name, stamp]) => `<script src="${name}?v=${stamp}"></script>\n`).join('')}${more}</html>\n`;

(async () => {
    /* ---- as git does it ---------------------------------------------------- */
    // The same random edits given to git and to this: where git merges, the same text; where git stops, this stops.
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'join-'));
    let seed = 7, wrong = [], clean = 0, stopped = 0;
    const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
    const edited = (lines, who) => {
        const out = [...lines];
        for (let n = 1 + random(3); n > 0; n--) {
            const at = random(out.length + 1), what = random(3);
            if (what === 0) out.splice(at, 0, `${who} ${random(1000)}\n`); else if (what === 1) out.splice(at, 1 + random(2)); else if (at < out.length) out[at] = `${who} ${random(1000)}\n`;
        }
        return out;
    };
    for (let n = 0; n < 150; n++) {
        const base = Array.from({ length: 12 }, (_, i) => `line ${i}\n`), a = edited(base, 'a'), b = edited(base, 'b');
        const names = ['ours', 'base', 'theirs'].map(name => path.join(folder, name));
        [a, base, b].forEach((lines, i) => fs.writeFileSync(names[i], lines.join('')));
        const git = spawnSync('git', ['merge-file', '-p', '-q', ...names]);
        if (git.error || git.status < 0 || git.status > 127) throw new Error(`git merge-file: ${git.error || git.stderr}`);
        const mine = merge(base, a, b);
        if (git.status === 0) clean++; else stopped++;
        if (git.status === 0 ? !mine.lines || mine.lines.join('') !== git.stdout.toString() : mine.lines !== null) wrong.push({ base: base.join(''), a: a.join(''), b: b.join(''), git: git.stdout.toString(), mine: mine.lines });
    }
    fs.rmSync(folder, { recursive: true });
    check('150 random merges end as git ends them', !wrong.length, wrong[0]);
    check('of both kinds', clean > 30 && stopped > 30, [clean, stopped]);
    check('an addition is always said to be in the same place', JSON.stringify(changes(linesOf('a\n}\nb\n}\nc\n'), linesOf('a\n}\nb\n}\nx\n}\nc\n'))) === JSON.stringify([{ from: 4, to: 4, lines: ['x\n', '}\n'] }]), changes(linesOf('a\n}\nb\n}\nc\n'), linesOf('a\n}\nb\n}\nx\n}\nc\n')));

    /* ---- two agents at the same time ------------------------------------------- */
    const chain = (...tests) => `{\n  "name": "x",\n  "scripts": {\n    "test": "${tests.map(t => `node scripts/test_${t}.js`).join(' && ')}",\n    "e2e": "x"\n  }\n}\n`;
    const news = (...entries) => `# Changelog\n\n## 31 de dezembro de 2026\n\n${entries.map(e => `### ${e}\n- O que ${e} faz\n\n`).join('')}## 30 de dezembro de 2026\n\n### Antiga\n- x\n`;
    const code = { 'timer.js': 'const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\nconst e = 5;\n', 'i18n.js': "const T = {\n    'x.one': 'One',\n    'x.two': 'Two',\n};\n", 'style.css': '.a {\n    color: red;\n}\n', 'other.js': 'var o;\n' };
    const stampsOf = (files) => Object.fromEntries(['timer.js', 'i18n.js', '/style.css', 'other.js'].map(name => [name, stampOf(files[name.replace('/', '')])]));
    const site = (more) => { const files = { ...code, ...more }; return { ...files, 'index.html': page(stampsOf(files)), 'guides/a.html': page(stampsOf(files)) }; };
    const base = { ...site(), 'CHANGELOG.md': news('Primeira'), 'package.json': chain('a', 'b'), 'data.bin': 'a\0b' };
    const first = { ...site({ 'timer.js': code['timer.js'].replace('a = 1', 'a = 10'), 'i18n.js': code['i18n.js'].replace("'Two',\n", "'Two',\n    'x.undo': 'Undo',\n"), 'style.css': `${code['style.css']}\n.undo {\n    top: 0;\n}\n` }), 'CHANGELOG.md': news('Anular', 'Primeira'), 'package.json': chain('a', 'b', 'undo'), 'scripts/test_undo.js': 'undo();\n' };
    const second = { ...site({ 'timer.js': code['timer.js'].replace('e = 5', 'e = 50'), 'i18n.js': code['i18n.js'].replace("'Two',\n", "'Two',\n    'x.rule': \"Rule\",\n"), 'style.css': `${code['style.css']}\n.rule {\n    left: 0;\n}\n` }), 'CHANGELOG.md': news('Inspeção', 'Primeira'), 'package.json': chain('a', 'b', 'rule'), 'scripts/test_rule.js': 'rule();\n' };
    let r = await joined(base, first, second);
    check('they go together', !r.clash.length && r.needed, r.clash);
    check('the code has both', /a = 10/.test(r.files['timer.js']) && /e = 50/.test(r.files['timer.js']));
    check('so do the texts', /'x\.undo': 'Undo',\n {4}'x\.rule': "Rule",\n};/.test(r.files['i18n.js']), r.files['i18n.js']);
    check('and the styles', r.files['style.css'] === `${code['style.css']}\n.undo {\n    top: 0;\n}\n\n.rule {\n    left: 0;\n}\n`, r.files['style.css']);
    check('the news of both, the last one in on top, once each', r.files['CHANGELOG.md'] === news('Inspeção', 'Anular', 'Primeira'), r.files['CHANGELOG.md']);
    check('the tests of both', r.files['package.json'] === chain('a', 'b', 'undo', 'rule'), r.files['package.json']);
    check('and their files', r.files['scripts/test_undo.js'] && r.files['scripts/test_rule.js']);
    for (const name of ['index.html', 'guides/a.html']) check(`${name} asks for what is really there`, r.files[name] === page(stampsOf(r.files)), r.files[name]);
    check('what nobody changed is not read', !r.asked.some(sha => blobs.get(sha).toString() === code['other.js'] || blobs.get(sha).includes(0)));
    const again = await joined({ ...base, ...first }, {}, { ...r.files });
    check('and with main already in there is nothing left to do', !again.needed && !again.clash.length);

    r = await joined(base, { 'timer.js': 'const z = 0;\n' + code['timer.js'] }, { 'other.js': 'var o = 1;\n' });
    check('what git would merge needs nobody', !r.needed && !r.clash.length && r.entries.length === 1 && r.entries[0].path === 'other.js', r.entries);
    r = await joined(base, { 'new.html': page(stampsOf(code)) }, site({ 'timer.js': 'let t;\n' }));
    check('a page that is new in main gets the new version too', r.needed && r.files['new.html'].includes(`timer.js?v=${stampOf('let t;\n')}`) && r.files['new.html'].includes(stampOf(code['other.js'])), r.files['new.html']);
    r = await joined(base, { 'new.html': page({ 'https://cdn.example/x.js': '1', 'gone.js': 'abc', 'timer.js': 'old' }) }, site({ 'timer.js': 'let t;\n' }));
    check('versions of what is not here are left alone', r.files['new.html'] === page({ 'https://cdn.example/x.js': '1', 'gone.js': 'abc', 'timer.js': stampOf('let t;\n') }), r.files['new.html']);

    /* ---- the news --------------------------------------------------------------------- */
    const day = (title, entry) => news('Primeira').replace('## 31 de', `## ${title}\n\n### ${entry}\n- ${entry}\n\n## 31 de`);
    r = await joined(base, { 'CHANGELOG.md': day('1 de janeiro de 2027', 'A') }, { 'CHANGELOG.md': day('1 de janeiro de 2027', 'B') });
    check('the same new day is written once', (r.files['CHANGELOG.md'].match(/## 1 de janeiro/g) || []).length === 1 && /2027\n\n### B\n- B\n\n### A\n- A\n\n## 31 de/.test(r.files['CHANGELOG.md']), r.files['CHANGELOG.md']);
    for (const [a, b] of [['2 de janeiro de 2027', '1 de janeiro de 2027'], ['1 de janeiro de 2027', '2 de janeiro de 2027']]) {
        r = await joined(base, { 'CHANGELOG.md': day(a, 'A') }, { 'CHANGELOG.md': day(b, 'B') });
        check('two new days go from the last to the first', /## 2 de janeiro[\s\S]*## 1 de janeiro[\s\S]*## 31 de/.test(r.files['CHANGELOG.md']), r.files['CHANGELOG.md']);
    }
    r = await joined(base, { 'CHANGELOG.md': day('1 de janeiro de 2027', 'A') }, { 'CHANGELOG.md': news('B', 'Primeira') });
    check('one made yesterday stays under yesterday', /### A[\s\S]*## 31 de[^#]*### B[\s\S]*### Primeira/.test(r.files['CHANGELOG.md']) && !r.clash.length, r.files['CHANGELOG.md']);
    r = await joined(base, { 'CHANGELOG.md': news('A', 'Primeira') }, { 'CHANGELOG.md': news('Primeira').replace('### Primeira\n- O que Primeira faz', '### Primeira, melhor\n- O que Primeira faz') });
    check('the news never stop a change, and lose nothing', !r.clash.length && r.files['CHANGELOG.md'].includes('### A\n') && r.files['CHANGELOG.md'].includes('### Primeira, melhor'), r.files['CHANGELOG.md']);

    /* ---- the list of tests -------------------------------------------------------------- */
    const tests = async (ours, theirs) => { const x = await joined(base, { 'package.json': ours }, { 'package.json': theirs }); return x.clash.length ? 'clash' : x.files['package.json']; };
    check('one that was taken out stays out', await tests(chain('a'), chain('a', 'b', 'c')) === chain('a', 'c'));
    check('whoever takes it out', await tests(chain('a', 'b', 'c'), chain('b')) === chain('b', 'c'));
    check('one put in the middle goes to the middle', await tests(chain('a', 'b', 'z'), chain('a', 'm', 'b')) === chain('a', 'm', 'b', 'z'));
    check('the same one twice is one', await tests(chain('a', 'b', 'c'), chain('a', 'b', 'c', 'd')) === chain('a', 'b', 'c', 'd'));
    check('anything else in there is not for this', await tests(chain('a', 'b').replace('"e2e": "x"', '"e2e": "y"'), chain('a', 'b').replace('"e2e": "x"', '"e2e": "z"')) === 'clash');

    /* ---- what does not go together ---------------------------------------------------------- */
    const clash = async (label, name, ours, theirs, was = base) => { const x = await joined(was, { [name]: ours }, { [name]: theirs }); check(label, x.clash.join() === name && !x.entries.length, x); };
    await clash('the same line of code', 'timer.js', code['timer.js'].replace('a = 1', 'a = 8'), code['timer.js'].replace('a = 1', 'a = 9'));
    await clash('code added at the same place', 'timer.js', `${code['timer.js']}one();\n`, `${code['timer.js']}two();\n`);
    await clash('the same text with two values', 'i18n.js', code['i18n.js'].replace('};', "    'x.new': 'A',\n};"), code['i18n.js'].replace('};', "    'x.new': 'B',\n};"));
    await clash('a text that was changed twice', 'i18n.js', code['i18n.js'].replace("'One'", "'1'"), code['i18n.js'].replace("'One'", "'Uno'"));
    await clash('what is not a text among the texts', 'i18n.js', code['i18n.js'].replace('};', "    'x.new': 'A',\n};"), code['i18n.js'].replace('};', '    ...more,\n};'));
    await clash('the same rule written twice', 'style.css', `${code['style.css']}.new {\n    top: 0;\n}\n`, `${code['style.css']}.new {\n    top: 1px;\n}\n`);
    await clash('declarations in the same rule', 'style.css', code['style.css'].replace('red;\n', 'red;\n    top: 0;\n'), code['style.css'].replace('red;\n', 'red;\n    top: 1px;\n'));
    await clash('a page changed in the same place', 'index.html', base['index.html'].replace('</html>', '<p>a</p>\n</html>'), base['index.html'].replace('</html>', '<p>b</p>\n</html>'));
    await clash('a file one deleted and the other changed', 'other.js', null, 'var o = 2;\n');
    await clash('and the other way round', 'other.js', 'var o = 2;\n', null);
    await clash('a new file with the same name', 'new.js', 'a();\n', 'b();\n');
    await clash('what is not text', 'data.bin', 'a\0c', 'a\0d');
    await clash('two tests that cannot live in one file', 'scripts/test_a.js', 'start();\nconst one = 1;\nconst x = 1;\n', 'start();\nconst x = 2;\n', { ...base, 'scripts/test_a.js': 'start();\n' });
    r = await joined({ ...base, 'scripts/test_a.js': 'start();\nend();\n' }, { 'scripts/test_a.js': 'start();\none();\nend();\n' }, { 'scripts/test_a.js': 'start();\ntwo();\nend();\n' });
    check('two that can, do', r.files['scripts/test_a.js'] === 'start();\none();\ntwo();\nend();\n', r.files['scripts/test_a.js']);
    r = await joined({ 'x.js': 'f(1,\n  2,\n  3,\n  4,\n  5);\n' }, { 'x.js': 'f([1,\n  2,\n  3,\n  4,\n  5]);\n' }, { 'x.js': 'f(1,\n  2,\n  [3],\n  4,\n  5);\n' });
    check('halves that fit are joined', r.files['x.js'] === 'f([1,\n  2,\n  [3],\n  4,\n  5]);\n', r);
    r = await joined({ 'x.js': 'let a;\n\n\n\n\n' }, { 'x.js': 'let a;\n\nlet b;\n\n\n\n' }, { 'x.js': 'let a;\n\n\n\n\nlet b;\n' });
    check('a whole that no longer reads is not handed on', r.clash.join() === 'x.js', r);
    r = await joined({ 'a.js': 'a\n', 'b.js': 'b\n' }, { 'a.js': null }, { 'a.js': null, 'b.js': null });
    check('what both deleted is gone, and what one did goes', !r.clash.length && !Object.keys(r.files).length, r);
    r = await joined({ 'run.sh': 'a\nb\nc\nd\n' }, { 'run.sh': 'A\nb\nc\nd\n' }, { 'run.sh': ['a\nb\nc\nD\n', '100755'] });
    check('a file made to run still runs', r.entries[0].mode === '100755' && r.entries[0].content === 'A\nb\nc\nD\n', r.entries);

    /* ---- the same pages as the script that stamps them ---------------------------------------- */
    check('every page version_assets.js looks after is looked after here', htmlFiles().every(name => isPage(name.split(path.sep).join('/'))) && !isPage('data/x/y.html') && !isPage('docs/a.html'));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
