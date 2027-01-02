/* Tests that the competitors of the Simulator do their solves in every round,
   and after the visitor leaves the page and comes back.

   The code is taken from app.js and run on a clock of its own, so fifteen
   minutes of a round take no time.

   Run: node scripts/test_sim_rivals.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

/** Pulls a run of source out of app.js, from one text up to another. */
function slice(from, to) {
    const start = SRC.indexOf(from), end = SRC.indexOf(to, start + 1);
    if (start === -1 || end === -1) throw new Error(`not found in app.js: ${start === -1 ? from : to}`);
    return SRC.slice(start, end);
}

const MINUTE = 60 * 1000;

function boot({ store = new Map(), at = Date.parse('2027-01-01T12:00:00Z') } = {}) {
    let now = at, ids = 0;
    const clocks = new Map(), nodes = {};
    const node = () => ({ style: {}, classList: { add() { }, remove() { }, toggle() { } } });
    const nothing = () => { };
    const box = {
        console, window: { location: { hash: '' } }, document: { hidden: false },
        Date: { now: () => now, parse: Date.parse },
        setInterval: (run, every) => { clocks.set(++ids, { run, every, next: now + every }); return ids; },
        clearInterval: id => clocks.delete(id),
        localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
        $: q => nodes[q] || (nodes[q] = node()), $$: () => [], i18nT: (key, fallback) => fallback,
        state: { event: '333', round: 1, numRounds: 3, numSolves: 5, numCompetitors: 22, playerAvg: 12, playerName: 'P', competitors: [], scrambles: [], solves: [], currentSolve: 0, rtInterval: null, currentView: 'setup' },
        trainerState: { active: false }, ambientNoise: { play: () => Promise.resolve(), pause: nothing },
        VIEW_TO_HASH: {}, EVENT_NAMES: { '333': '3x3x3' }, EVENT_VARIATION: {},
        generateScrambleSet: async (event, n) => Array(n).fill('R U'),
        // Half of the field goes through.
        advancementInfo: all => ({ count: Math.ceil(all.length / 2), rule: '' }),
        getRoundName: n => `Round ${n}`, getOrdinal: () => '', formatTime: String, againstTimer: () => null, timerSentence: () => '',
    };
    for (const name of ['dropBootViewStyle', 'renderHistory', 'renderSavedComp', 'showToast', 'updateDashboardHeader', 'renderScorecardTemplate', 'updateScrambleDisplay', 'updateScorecard', 'updateGoalTracker', 'updateDashboardBadges', 'renderLeaderboard', 'resetTimer', 'playBeep', 'spawnConfetti', 'saveToHistory']) box[name] = nothing;
    vm.runInNewContext(`${slice('    const ATTEMPT_GAP_MIN', '    // ---------- Advancement')}
        ${slice('    function switchView(', '    function handleHashRoute(')}
        ${slice('    function isSimulationActive(', '    // ========== EVENT BINDINGS')}
        ${slice('    async function startSimulation(', '    // ========== SCRAMBLE GENERATION')}
        ${slice('    async function generateCompetitors(', '    // ========== MANUAL TIMER STATE')}
        ${slice('    function finishRound(', '    // ========== AGAINST THE TIMER')}
        ${slice("    const SIM_STATE_KEY", '    function initActivityTracker(')}
        this.api = { switchView, startSimulation, startNextRound, finishRound, saveSimState, tryRestoreSimState };`, box);
    return {
        ...box.api, state: box.state, store, clocks, now: () => now,
        pass(ms) {
            const end = now + ms;
            for (;;) {
                const next = [...clocks.values()].sort((a, b) => a.next - b.next)[0];
                if (!next || next.next > end) break;
                now = next.next; next.next += next.every; next.run();
            }
            now = end;
        },
        /** Five attempts of the visitor, all the same. */
        play(time) {
            box.state.solves = Array.from({ length: 5 }, () => ({ time, penalty: 'none', result: time }));
            box.state.currentSolve = 5;
            box.api.finishRound();
        },
        solved: () => box.state.competitors.reduce((n, c) => n + c.solves.length, 0),
        done: () => box.state.competitors.filter(c => c.solves.length === 5 && c.status === 'finished').length,
        place: () => nodes['#end-placement'].textContent,
    };
}

(async () => {
    // ---- round after round ------------------------------------------------
    {
        const P = boot();
        await P.startSimulation();
        P.pass(15 * MINUTE);
        check('first round: all of them finish', P.done() === 21, P.done());
        P.play(12);
        for (const round of [2, 3]) {
            await P.startNextRound();
            const field = P.state.competitors.length;
            check(`round ${round}: starts with no times and nobody finished`, P.state.round === round && field > 1 && P.solved() === 0 && P.state.competitors.every(c => c.status === 'waiting'), P.state.competitors.map(c => c.status));
            P.pass(1000);
            check(`round ${round}: they do not all start at once`, P.state.competitors.some(c => c.status === 'waiting'));
            P.pass(15 * MINUTE);
            check(`round ${round}: all of them finish`, P.done() === field, [P.done(), field]);
            P.play(99);
            check(`round ${round}: 99 s is not enough to win`, !P.place().startsWith('1/'), P.place());
        }
    }

    // ---- leaving and coming back -------------------------------------------
    {
        const P = boot();
        await P.startSimulation();
        P.pass(3 * MINUTE);
        P.switchView('news');
        const left = P.solved();
        check('away from the page nothing is left running', P.clocks.size === 0);
        P.pass(MINUTE);
        P.switchView('dashboard');
        P.switchView('dashboard');
        check('back, there is one clock, even when opened twice', P.clocks.size === 1, P.clocks.size);
        check('back, the times there were are still there', P.solved() === left && left > 0, [left, P.solved()]);
        P.pass(15 * MINUTE);
        check('back, they go on to the end', P.done() === 21, P.done());
        P.play(12);
        P.switchView('dashboard');
        check('a round that ended stays as it ended', P.clocks.size === 0);

        const next = P.startNextRound();
        P.switchView('news');
        await next;
        check('a round made ready while away waits for the visitor', P.clocks.size === 0);
        P.switchView('dashboard');
        P.pass(15 * MINUTE);
        check('...and is played when they come back', P.done() === P.state.competitors.length, P.done());
    }

    // ---- the page loaded again -----------------------------------------------
    {
        const P = boot();
        await P.startSimulation();
        P.pass(3 * MINUTE);
        P.saveSimState();
        const again = boot({ store: P.store, at: P.now() + 5000 });
        check('a simulation under way is restored', again.tryRestoreSimState() === true && again.solved() === P.solved());
        check('...and who has no time yet still has none', again.state.competitors.every(c => c.average === Infinity && (c.solves.length > 0 || c.best === Infinity)), again.state.competitors.map(c => [c.best, c.average]));
        again.pass(15 * MINUTE);
        check('...and they go on to the end', again.done() === 21, again.done());
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
