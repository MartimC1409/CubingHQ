/* Tests the Spanish and Brazilian Portuguese translations and the
   four-language engine. Run: node scripts/test_i18n_langs.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }

// Run i18n.js and the two language files in a small fake page.
function boot(prefs, saved) {
    const store = new Map(saved ? [['chq_lang', saved]] : []);
    const listeners = {};
    const sandbox = {
        navigator: { languages: prefs, language: prefs[0] },
        localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
        document: {
            readyState: 'complete', documentElement: {}, head: { appendChild() {} }, body: { appendChild() {} },
            querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
            addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); },
            dispatchEvent: () => true, createElement: () => ({ setAttribute() {}, addEventListener() {}, appendChild() {}, style: {}, dataset: {} }),
        },
        CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
        Node: { TEXT_NODE: 3 },
        window: null,
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8'), sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n-es.js'), 'utf8'), sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n-pt-br.js'), 'utf8'), sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n-pl.js'), 'utf8'), sandbox);
    return sandbox.AppI18N;
}

const src = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
const a = src.indexOf('const DICT = ');
const DICT = vm.runInNewContext('(' + src.slice(a + 13, src.indexOf('\n    };\n', a) + 6) + ')');
const grab = file => { let d = null; vm.runInNewContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), { window: { AppI18N: { addDict: (c, s) => { d = s; } } } }); return d; };
const ES = grab('i18n-es.js'), BR = grab('i18n-pt-br.js'), PL = grab('i18n-pl.js');

// Placeholders, tags and links must survive translation.
const sig = s => [(s.match(/\{\{[^}]+\}\}|\{[a-zA-Z0-9]+\}/g) || []).sort().join(','), (s.match(/<\/?[a-z]+/g) || []).sort().join(','), (s.match(/href="[^"]+"/g) || []).sort().join(',')].join('|');

const en = Object.keys(DICT.en);
const esMissing = en.filter(k => !(k in ES));
check('Spanish has every string', esMissing.length === 0, esMissing.slice(0, 10).join(', '));
check('Spanish has no strings the site does not use', Object.keys(ES).every(k => k in DICT.en));
const esBad = en.filter(k => k in ES && sig(ES[k]) !== sig(DICT.en[k]) && sig(ES[k]) !== sig(DICT.pt[k]));
check('Spanish keeps every {placeholder}, tag and link', esBad.length === 0, esBad.slice(0, 10).join(', '));
check('no Spanish string is empty', Object.keys(ES).every(k => ES[k].trim() || !DICT.en[k].trim()));
const plMissing = en.filter(k => !(k in PL));
check('Polish has every string', plMissing.length === 0, plMissing.slice(0, 10).join(', '));
check('Polish has no strings the site does not use', Object.keys(PL).every(k => k in DICT.en));
const plBad = en.filter(k => k in PL && sig(PL[k]) !== sig(DICT.en[k]) && sig(PL[k]) !== sig(DICT.pt[k]));
check('Polish keeps every {placeholder}, tag and link', plBad.length === 0, plBad.slice(0, 10).join(', '));
check('no Polish string is empty', Object.keys(PL).every(k => PL[k].trim() || !DICT.en[k].trim()));
check('Brazilian Portuguese only overrides real strings', Object.keys(BR).every(k => k in DICT.pt));
const brBad = Object.keys(BR).filter(k => sig(BR[k]) !== sig(DICT.pt[k]));
check('Brazilian Portuguese keeps every {placeholder}, tag and link', brBad.length === 0, brBad.slice(0, 10).join(', '));
check('Brazilian Portuguese is not a copy of the European', Object.keys(BR).every(k => BR[k] !== DICT.pt[k]));
// The words that most give European Portuguese away, in what Brazilians see.
const brSeen = k => (k in BR ? BR[k] : DICT.pt[k]);
const ptpt = /(ecrã|telemóvel|ficheiro|palavra-passe|\bpartilh|descarreg|cronómetro|\bronda|\btens\b|\bteu\b|\btua\b|\bestás\b|\bpodes\b|\bInicia sessão\b|\b[Aa] (carregar|gerar|obter|guardar)\b)/;
const leaks = en.filter(k => ptpt.test(brSeen(k)));
check('no European-only words in Brazilian Portuguese', leaks.length === 0, leaks.slice(0, 10).map(k => `${k}: ${brSeen(k)}`).join(' | '));

// The engine: picking a language, falling back, formatting.
let I = boot(['es-AR', 'en']);
check('a Spanish browser gets Spanish', I.getLang() === 'es' && I.locale() === 'es-ES');
check('...and Spanish words', I.t('nav.timer') === 'Cronómetro' && I.t('hero.cta.timer') === 'Empezar a cronometrar');
I = boot(['pt-BR']);
check('a Brazilian browser gets Brazilian Portuguese', I.getLang() === 'pt-BR' && I.base() === 'pt' && I.locale() === 'pt-BR');
check('...with its own words', I.t('nav.timer') === 'Cronômetro' && I.t('auth.password') === 'Senha');
check('...and European Portuguese where they are the same', I.t('nav.home') === DICT.pt['nav.home']);
I = boot(['pt-PT']);
check('a Portuguese browser gets European Portuguese', I.getLang() === 'pt' && I.t('nav.timer') === 'Cronómetro');
I = boot(['de-DE', 'fr']);
check('any other browser gets English', I.getLang() === 'en' && I.t('nav.timer') === DICT.en['nav.timer']);
I = boot(['pl-PL']);
check('a Polish browser gets Polish', I.getLang() === 'pl' && I.locale() === 'pl-PL');
check('...and Polish words', I.t('nav.timer') === PL['nav.timer'] && I.t('hero.cta.timer') === PL['hero.cta.timer']);
I = boot(['en-US'], 'es');
check('a saved choice wins over the browser', I.getLang() === 'es');
I = boot(['en-US'], 'klingon');
check('a nonsense saved choice is ignored', I.getLang() === 'en');
check('five languages on offer', I.languages().map(l => l.code).join() === 'en,pt,pt-BR,es,pl');
check('an unknown key falls back', I.t('no.such.key', 'fallback') === 'fallback');

// The pages name the files, with a content version.
for (const page of ['index.html', 'timer.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    check(`${page}: Spanish file linked with a version`, /<link rel="x-chq-dict" hreflang="es" href="i18n-es\.js\?v=[0-9a-f]{8}">/.test(html));
    check(`${page}: Brazilian file linked with a version`, /<link rel="x-chq-dict" hreflang="pt-BR" href="i18n-pt-br\.js\?v=[0-9a-f]{8}">/.test(html));
    check(`${page}: Polish file linked with a version`, /<link rel="x-chq-dict" hreflang="pl" href="i18n-pl\.js\?v=[0-9a-f]{8}">/.test(html));
}

// Nothing may treat "not exactly pt" as English any more.
const offenders = fs.readdirSync(ROOT).filter(f => f.endsWith('.js') && !f.startsWith('i18n'))
    .filter(f => /getLang\(\)\s*===\s*'pt'|documentElement\.lang\s*===\s*'pt'/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
check('no code assumes the only other language is pt', offenders.length === 0, offenders.join(', '));

// Competition alert emails speak all five.
const A = require(path.join(ROOT, 'api/_lib/comp-alerts.js'));
check('alert emails in all five languages', ['en', 'pt', 'pt-BR', 'es', 'pl'].every(l => A.LANGS.includes(l)));
const mail = A.digest({ lang: 'es', name: 'Ana', fresh: [{ name: 'X Open', city: 'Madrid', country: 'Spain', start: '2027-01-01', url: 'https://w' }], opening: [] }, 'https://x/#alerts_off=t');
check('...a Spanish one reads Spanish', /competición nueva/.test(mail.subject) && /desactivar las alertas/.test(mail.html));
const plMail = A.digest({ lang: 'pl', name: 'Ola', fresh: [{ name: 'X Open', city: 'Warsaw', country: 'Poland', start: '2027-01-01', url: 'https://w' }], opening: [] }, 'https://x/#alerts_off=t');
check('...a Polish one reads Polish', /Nowe zawody/.test(plMail.subject) && /wyłącz alerty/.test(plMail.html));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
