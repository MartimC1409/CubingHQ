/* Tests that the Trainers page speaks every language of the site.

     - every language in the menu has texts for the trainers;
     - the list, and each file already translated, have every English key,
       with the same {placeholders};
     - a language kept in its own file (tr-pl.js) is fetched only by the
       people who choose it, and the page is drawn again when it arrives.

   Run: node scripts/test_trainers_i18n.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); } }

/* The trainers still in English in each language. Take a file out of here
   when its texts are translated: from then on a missing key fails. */
const WAITING = {
    pl: ['tr-track.js', 'tr-color.js', 'tr-eo.js', 'tr-bld.js', 'tr-follow.js', 'tr-algs.js', 'tr-fingers.js', 'tr-muscle.js', 'tr-path.js',
        'tr-attack.js', 'tr-cross.js', 'tr-xcross.js', 'tr-metro.js', 'tr-comp.js', 'tr-league.js'],
};

/* ---- the words --------------------------------------------------------------------- */
const html = read('index.html');
const files = [...html.matchAll(/<script src="(tr-[a-z]+\.js)\?v=/g)].map(m => m[1]);
const TR = require(path.join(ROOT, 'tr-core.js'));
globalThis.TR = TR;
const D = TR._dict;
// Which file brings each English key.
const keysOf = { 'tr-core.js': Object.keys(D.en) };
for (const f of files.slice(1)) {
    const before = new Set(Object.keys(D.en));
    require(path.join(ROOT, f));
    keysOf[f] = Object.keys(D.en).filter(k => !before.has(k));
}
const own = [...html.matchAll(/<link rel="x-chq-trainers" hreflang="([\w-]+)" href="(tr-[a-z-]+\.js)\?v=[0-9a-f]{8}">/g)].map(m => ({ lang: m[1], file: m[2] }));
own.forEach(o => require(path.join(ROOT, o.file)));

const cards = TR.trainers.flatMap(d => [d.title, d.desc]);
const marks = s => (s.match(/\{\w+\}/g) || []).sort().join();
const codes = [...read('i18n.js').matchAll(/\{ code: '([\w-]+)', short:/g)].map(m => m[1].split('-')[0]);
const langs = [...new Set(codes)].filter(l => l !== 'en');
check('the languages are read from i18n.js', ['pt', 'es', 'pl'].every(l => langs.includes(l)), langs.join());
check('the files are read from the page', files[0] === 'tr-core.js' && files.length >= 18, files.join());

for (const l of langs) {
    const words = D[l] || {}, waiting = WAITING[l] || [];
    check(`${l}: the trainers have this language`, Object.keys(words).length > 0);
    const need = new Set([...cards, ...files.filter(f => !waiting.includes(f)).flatMap(f => keysOf[f])]);
    const missing = [...need].filter(k => !(k in words));
    check(`${l}: every key of the list and of the translated files`, missing.length === 0, `${missing.length} missing: ${missing.slice(0, 10).join(', ')}`);
    const wrong = Object.keys(words).filter(k => !(k in D.en) || !words[k].trim() || marks(words[k]) !== marks(D.en[k]));
    check(`${l}: no unknown or empty text, and every {placeholder} kept`, wrong.length === 0, wrong.slice(0, 10).join(', '));
    const done = waiting.filter(f => !files.includes(f) || keysOf[f].every(k => k in words));
    check(`${l}: no file waits that is already translated`, done.length === 0, done.join(', '));
}

/* ---- fetching them ------------------------------------------------------------------- */
// tr-core.js and a language file in a small page that speaks `lang`.
function boot(lang) {
    const heard = {}, asked = [], said = [];
    const page = {
        lang, asked, said,
        say: type => (heard[type] || []).forEach(f => f()),
        AppI18N: { base: () => page.lang },
        CustomEvent: function (type) { this.type = type; },
        document: {
            head: { appendChild: s => asked.push(s) },
            createElement: () => ({ remove() {} }),
            addEventListener: (type, f) => { (heard[type] = heard[type] || []).push(f); },
            dispatchEvent: e => said.push(e.type),
            querySelector: q => { const o = own.find(x => q === `link[rel="x-chq-trainers"][hreflang="${x.lang}"]`); return o ? { getAttribute: () => o.file } : null; },
        },
    };
    page.window = page;
    vm.createContext(page);
    vm.runInContext(read('zb-core.js'), page);
    vm.runInContext(read('tr-core.js'), page);
    return page;
}
for (const l of ['en', 'pt', 'es']) check(`${l}: fetches nothing more`, boot(l).asked.length === 0);
for (const { lang, file } of own) {
    const page = boot(lang);
    check(`${lang}: fetches its file`, page.asked.length === 1 && page.asked[0].src === file);
    check(`${lang}: English until it arrives`, page.TR.t('tr.mean') === D.en['tr.mean']);
    vm.runInContext(read(file), page);
    page.asked[0].onload();
    check(`${lang}: its words once it is here`, page.TR.t('tr.mean') === D[lang]['tr.mean'] && page.TR.t('hub.last', { name: 'X' }) === D[lang]['hub.last'].replace('{name}', 'X'));
    check(`${lang}: the page is told to draw again`, page.said.join() === 'trainer-texts-loaded');
    page.say('app-language-changed');
    check(`${lang}: fetched once`, page.asked.length === 1);

    const later = boot('en');
    later.lang = lang;
    later.say('app-language-changed');
    check(`${lang}: fetched when it is chosen later`, later.asked.length === 1);
    later.asked[0].onerror();
    later.say('app-language-changed');
    check(`${lang}: asked again after a failure`, later.asked.length === 2);
}
check('the list listens for the words', /addEventListener\('trainer-texts-loaded'/.test(read('tr-hub.js')));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
