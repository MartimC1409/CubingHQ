/* Tests that a simulation under way survives a reload: what is kept on the
   device comes back as it was, with opponents that have no time yet and
   with a DNF. JSON has no Infinity, which is how the simulator writes both.

   The code is taken from app.js and run with the real record-format.js.

   Run: node scripts/test_sim_restore.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const RecordFormat = require('../record-format.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}

/** Pulls a run of source out of app.js, from one text up to another. */
function slice(from, to) {
    const start = SRC.indexOf(from), end = SRC.indexOf(to, start + 1);
    if (start === -1 || end === -1) throw new Error(`not found in app.js: ${start === -1 ? from : to}`);
    return SRC.slice(start, end);
}

/** A page with the simulator's own code and the device's storage. */
function page(store, state) {
    const nodes = {}, log = [], clocks = [];
    const node = () => ({ textContent: '', innerHTML: '', className: '', style: {}, rows: [], classList: { add() {}, remove() {}, toggle() {} }, appendChild(el) { this.rows.push(el); } });
    const none = () => {};
    const box = {
        state: { currentView: 'home', rtInterval: null, competitors: [], solves: [], scrambles: [], ...state },
        window: { RecordFormat }, document: { hidden: false, createElement: node },
        localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
        console: { error: (...a) => log.push(['error', String(a[1])]) },
        $: q => nodes[q] || (nodes[q] = node()),
        i18nT: (key, fallback) => fallback, esc: String, countryFlagImg: () => '',
        EVENT_NAMES: { '333': '3x3x3' }, EVENT_VARIATION: {}, attemptGap: () => 60000,
        setInterval: (fn, ms) => { clocks.push({ fn, ms }); return clocks.length; }, clearInterval: none,
        updateDashboardHeader: none, renderScorecardTemplate: none, updateScorecard: none, updateScrambleDisplay: none, resetTimer: none,
        switchView: v => { log.push(['view', v]); box.state.currentView = v; },
        showToast: text => log.push(['toast', text]),
    };
    vm.createContext(box);
    vm.runInContext(`${slice('    const storage = {', '    // ========== CONSTANTS')}
        ${slice('    let _lastSimRender = 0;', '    // ========== MANUAL TIMER STATE')}
        ${slice('    function updateGoalTracker() {', '    // ========== ROUND COMPLETION')}
        ${slice('    function formatTime(seconds) {', '    function truncateScramble(')}
        ${slice('    const SIM_STATE_KEY', '    function initActivityTracker() {')}
        this.api = { saveSimState, tryRestoreSimState, calculateAverage };`, box);
    const table = () => box.$('#leaderboard-body').rows.map(tr => tr.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    return { ...box.api, state: box.state, $: box.$, log, clocks, table };
}

const opponent = (name, solves, more) => ({ name, simulated: true, wcaId: null, country: '', prSingle: null, prAvg: 11, avg: 11, solves, best: Infinity, average: Infinity, status: 'waiting', statusUntil: Date.now() + 60000, ...more });
const solved = (time) => ({ time, penalty: 'none', result: time });
const dnf = () => ({ time: 9, penalty: 'dnf', result: Infinity });
const five = [dnf(), solved(10), solved(11), solved(12), solved(13)];
const running = () => ({
    compName: 'X', event: '333', numSolves: 5, round: 1, numRounds: 3, numCompetitors: 5, playerName: 'Me', playerWcaId: '', playerAvg: 11.2, playerPRAvg: 10,
    currentSolve: 2, scrambles: ['a', 'b', 'c', 'd', 'e'], solves: [solved(12.34), dnf()], fieldIsSimulated: true,
    playerData: { person: {}, personal_records: { '333': { single: { best: 900 }, average: null } } },
    competitors: [
        opponent('None yet', []),
        opponent('Only a DNF', [dnf()]),
        opponent('One time', [solved(10.5)], { best: 10.5 }),
        opponent('All five', five, { best: 10, average: 12, status: 'finished' }),
    ],
});

/** Plays up to `state`, keeps it and opens the page again. */
function reload(state, touch) {
    const store = new Map();
    page(store, state).saveSimState();
    if (touch) touch(store);
    const P = page(store);
    const back = P.tryRestoreSimState();
    return { P, back, store };
}

// ---- a reload half way ----------------------------------------------------
{
    const was = running(), { P, back, store } = reload(was);
    check('the simulation comes back', back === true, P.log);
    check('without an error', !P.log.some(([kind]) => kind === 'error'), P.log);
    check('the dashboard opens, and the notice says so', P.state.currentView === 'dashboard' && P.log.some(([kind, text]) => kind === 'toast' && /Simulation restored!/.test(text)), P.log);
    check('it is still kept on the device', store.has('sc-sim-state'));
    check('the opponents are as they were', was.competitors.every((c, i) => c.best === P.state.competitors[i].best && c.average === P.state.competitors[i].average && c.solves.every((s, j) => s.result === P.state.competitors[i].solves[j].result)), P.state.competitors);
    check('and so are the solves of the player, the DNF included', P.state.solves.length === 2 && P.state.solves[0].result === 12.34 && P.state.solves[1].result === Infinity, P.state.solves);
    check('a record the WCA does not give stays empty', P.state.playerData.personal_records['333'].average === null, P.state.playerData);

    const table = P.table();
    check('everybody is on the table, best single first', table.length === 5 && /All five/.test(table[0]) && /One time/.test(table[1]) && /Me/.test(table[2]), table);
    check('no time yet is a dash, and a DNF is a DNF', table.some(t => /None yet 11\.00 — —/.test(t)) && table.some(t => /Only a DNF 11\.00 DNF 1\/5/.test(t)), table);
    check('nothing on it is null, NaN or Infinity', !/null|NaN|Infinity|undefined/.test(table.join()), table);
    check('an invented field is still said to be one', /Simulated field/.test(P.$('#lb-source').textContent), P.$('#lb-source').textContent);
    check('the goal is the same', P.$('#goal-target-avg').textContent === '10.00', P.$('#goal-target-avg').textContent);
}

// ---- the opponents go on --------------------------------------------------
{
    const { P } = reload(running());
    check('their clock runs again, once, and can be stopped', P.clocks.length === 1 && P.clocks[0].ms === 500 && P.state.rtInterval === 1, P.clocks);
    const [first] = P.state.competitors;
    for (let i = 0; i < 2 && P.clocks[0]; i++) { first.statusUntil = 0; P.clocks[0].fn(); }
    check('and one without a time gets one', first.solves.length === 1, first);
}

// ---- registered competitors, and the cases that do not come back ----------
{
    const real = running();
    real.fieldIsSimulated = false;
    real.competitors.forEach(c => { delete c.simulated; });
    check('registered competitors are not said to be invented', /Registered competitors/.test(reload(real).P.$('#lb-source').textContent));

    const old = reload(running(), store => store.set('sc-last-activity', String(Date.now() - 6 * 60 * 1000)));
    check('after more than five minutes it is dropped, as before', old.back === false && !old.store.has('sc-sim-state') && old.P.clocks.length === 0);
    const over = reload({ ...running(), currentSolve: 5 });
    check('a finished round does not come back, as before', over.back === false && over.P.clocks.length === 0);
}

// ---- how a missing time is written ----------------------------------------
check('a time that came back as null is a DNF', RecordFormat.formatTime(null) === 'DNF' && RecordFormat.formatTime(Infinity) === 'DNF');
check('the others are as they were', RecordFormat.formatTime(0) === '0.00' && RecordFormat.formatTime(9.87) === '9.87' && RecordFormat.formatTime(62.45) === '1:02.45');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
