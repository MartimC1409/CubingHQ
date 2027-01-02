/* Tests that the Simulator speaks the language of the site (app.js): the
   functions that write on its page are run in the five languages, with the
   real dictionaries, and no English is left in the other four.

   Run: node scripts/test_sim_strings.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const app = read('app.js');
/** A function of app.js, whole, from its name. */
function grab(name) {
    const m = new RegExp(`\\n    (?:async )?function ${name}\\([\\s\\S]*?\\n    }\\n`).exec(app);
    if (!m) throw new Error(`app.js has no ${name}()`);
    return m[0];
}
const USED = ['updateDashboardBadges', 'simTimerReady', 'simTimerStart', 'renderCubeNet', 'renderLeaderboard', 'finishRound', 'finishCompetitors', 'copyResults', 'getOrdinal', 'getCompBest', 'calculateAverage', 'formatTime'];

/** The site's own translations, in one language. */
async function words(lang) {
    const page = {
        console, navigator: { language: lang, languages: [lang] }, localStorage: { getItem: () => lang, setItem() { } },
        CustomEvent: class { }, location: { pathname: '/' },
        document: { readyState: 'loading', documentElement: {}, addEventListener() { }, dispatchEvent() { }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}), head: { appendChild() { } } },
    };
    page.window = page; page.self = page;
    vm.createContext(page);
    vm.runInContext(read('i18n.js'), page);
    for (const f of ['i18n-es.js', 'i18n-pl.js', 'i18n-pt-br.js']) vm.runInContext(read(f), page);
    return page.AppI18N;
}

/** Everything the Simulator writes in a round that beats the records, and in one that misses the goal. */
async function round(lang) {
    const I = await words(lang), nodes = {}, out = {};
    const element = () => ({ textContent: '', innerHTML: '', className: '', style: {}, classList: { add() { }, toggle() { } }, appendChild(c) { this.last = c; } });
    const $ = sel => nodes[sel] || (nodes[sel] = element());
    const solves = [1000, 1000, 1000, 1000, 1000].map(() => ({ time: 10, result: 10, penalty: 'none' }));
    const state = {
        event: '333', round: 1, numRounds: 2, numSolves: 5, currentSolve: 2, solves, scrambles: ['R'], competitors: [], timerState: 'idle',
        playerName: 'Ana', playerWcaId: '2020TEST01', compName: 'Open', goalTime: 12,
        playerData: { personal_records: { '333': { single: { best: 1050 }, average: { best: 1100 } } } },
    };
    const box = {
        $, state, EVENT_NAMES: { '333': '3x3x3', '333mbf': 'Multi' }, i18nT: I.t, esc: x => x, document: { createElement: element }, performance: { now: () => 0 }, requestAnimationFrame: () => 1,
        window: { AppI18N: I, RecordFormat: require(path.join(ROOT, 'record-format.js')) },
        navigator: { clipboard: { writeText: async (text) => { out.copied = text; } } },
        getRoundName: () => 'R', advancementInfo: () => ({ count: 0, rule: 'rule' }), againstTimer: () => null, timerSentence: () => '', countryFlagImg: () => '',
        saveToHistory() { }, saveSimState() { }, spawnConfetti() { }, showToast() { }, clearInterval() { },
    };
    vm.runInNewContext(USED.map(grab).join('') + USED.map(n => `this.${n} = ${n};`).join(''), box);
    box.updateDashboardBadges(); out.badge = $('#dash-solve-badge').textContent;
    box.simTimerReady(); out.release = $('#timer-status').textContent;
    box.simTimerStart(); out.solving = $('#timer-status').textContent;
    box.renderLeaderboard(); out.count = $('#lb-count').textContent;
    box.finishRound(); out.end = $('#round-end-message').textContent;
    state.goalTime = 9;
    box.finishRound(); out.missed = $('#round-end-message').textContent;
    box.renderCubeNet('333mbf'); out.noPreview = $('#scramble-visual').last.textContent;
    box.copyResults();
    return out;
}

const ENGLISH = /\bSolve \d|competitors|RELEASE|SOLVING|Goal achieved|Missed goal|NEW PR|\(beat |Visual preview|Results|Competition|Event:|Player|Average|Best:|\d(st|nd|rd|th)\b/;
(async () => {
    const en = await round('en');
    check('in English it says what it said', en.badge === 'Solve 3/5' && en.release === 'RELEASE' && en.solving === 'SOLVING' && en.count === '1 competitors'
        && /You placed 1st out of 1/.test(en.end) && /🎯 Goal achieved! \(10\.00 ≤ 12\.00\)/.test(en.end) && /🔥 NEW PR AVERAGE! \(beat 11\.00\)/.test(en.end) && /⚡ NEW PR SINGLE! \(beat 10\.50\)/.test(en.end)
        && /❌ Missed goal by 1\.00s/.test(en.missed) && en.noPreview === 'Visual preview not available for Multi' && /^CubingHQ Results\n/.test(en.copied) && /\nSolve 5: 10\.00\n/.test(en.copied), JSON.stringify(en));
    for (const lang of ['pt', 'pt-BR', 'es', 'pl']) {
        const said = await round(lang);
        for (const [where, text] of Object.entries(said)) check(`${lang}: no English in "${where}"`, text && !ENGLISH.test(text), JSON.stringify(text));
        check(`${lang}: the numbers are all there`, /3\/5/.test(said.badge) && /1/.test(said.count) && ['10.00', '12.00', '11.00', '10.50'].every(n => said.end.includes(n)) && said.missed.includes('1.00') && !/[{}]/.test(Object.values(said).join('')), JSON.stringify(said));
    }
    const pt = await round('pt');
    check('pt: the place is written as in Portuguese', /Ficaste em 1\.º de 1 /.test(pt.end), pt.end);
    const pl = await round('pl');
    check('pl: the place has one full stop', /Zajmujesz 1\. miejsce/.test(pl.end), pl.end);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
