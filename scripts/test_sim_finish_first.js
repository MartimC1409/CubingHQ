/* Tests the end of a round in the simulator when the player is done before
   the rest of the field: the standings have to count the average every
   competitor was going to do, not only those who are done by then.

   The code is taken out of app.js, so a change to it cannot escape this test.

   Run: node scripts/test_sim_finish_first.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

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

const competitor = (i, more) => ({ name: `C${i}`, avg: 9 + i * 0.1, solves: [], best: Infinity, average: Infinity, status: 'waiting', statusUntil: Date.now() + 60000, ...more });
const field = more => Array.from({ length: 29 }, (_, i) => competitor(i, more));
const attempt = time => ({ time, penalty: 'none', result: time });
const dnf = () => ({ time: 9, penalty: 'dnf', result: Infinity });

/** The simulator with a field and the player's attempts in, ready for the end of the round. */
function sim(times, competitors, more) {
    const nodes = {}, kept = [];
    const box = {
        window: {}, console, document: { hidden: false },
        state: { event: '333', round: 1, numRounds: 4, numSolves: times.length, currentSolve: times.length, solves: times.map(attempt), playerName: 'P', competitors, ...more },
        $: q => (nodes[q] = nodes[q] || { style: {}, textContent: '' }),
        i18nT: (key, fallback) => fallback, formatTime: String, clearInterval, showToast() { }, spawnConfetti() { }, saveSimState() { },
        renderLeaderboard() { }, updateDashboardHeader() { }, renderScorecardTemplate() { }, updateScrambleDisplay() { }, updateGoalTracker() { }, resetTimer() { },
        againstTimer: () => null, timerSentence: () => '', getRoundName: n => `Round ${n}`, generateScrambleSet: async () => [],
        saveToHistory: (avg, placement, total) => kept.push({ avg, placement, total }),
    };
    vm.createContext(box);
    vm.runInContext(`${slice('    const ATTEMPT_GAP_MIN', '    // ---------- Advancement')}
        ${slice('    const EVENT_VARIATION = {', '    };')} };
        function advancementConditionFor() { return null; }
        ${slice('    function advancementInfo(', '\n    }\n')} }
        ${slice('    function getOrdinal(', '\n    }\n')} }
        ${slice('    // Update the real-time simulation state', '    // ========== MANUAL TIMER STATE')}
        ${slice('    function finishRound() {', '    // ========== AGAINST THE TIMER')}
        this.api = { finishRound, startNextRound, calculateAverage, updateRealTimeSimulation };`, box);
    return { ...box.api, state: box.state, nodes, kept };
}
const SLOW = [99, 99, 99, 99, 99];
const whole = (S, n) => S.state.competitors.every(c => c.solves.length === n && c.status === 'finished' && c.average === S.calculateAverage(c.solves));

(async () => {
    // ---- done first -------------------------------------------------------
    {
        const S = sim(SLOW, field());
        S.finishRound();
        const beaten = S.state.competitors.filter(c => c.average < 99).length;
        check('five slow solves at once do not win', S.kept[0].placement === beaten + 1 && beaten > 20, S.kept[0]);
        check('the screen says the same place', S.nodes['#end-placement'].textContent === `${beaten + 1}/30`, S.nodes['#end-placement'].textContent);
        check('...and that the player did not go through', /did not make the cut/.test(S.nodes['#round-end-message'].textContent));
        check('everybody has five attempts and their average', whole(S, 5));
        check('the times are around what each one does', S.state.competitors.every(c => c.solves.every(s => s.time >= c.avg * 0.87 && s.time <= c.avg * 1.13)));
    }
    {
        const S = sim([1, 1, 1, 1, 1], field());
        S.finishRound();
        check('five fast solves still win', S.kept[0].placement === 1 && whole(S, 5), S.kept[0]);
    }
    {
        const S = sim([99, 99, 99], field(), { event: '666' });
        S.finishRound();
        check('a mean of three has three attempts', S.kept[0].placement > 1 && whole(S, 3), S.kept[0]);
    }

    // ---- half way ---------------------------------------------------------
    {
        const done = [8, 8, 8, 8, 8].map(attempt), two = [7.5, 7.6].map(attempt);
        const S = sim(SLOW, [
            competitor(0, { solves: done.slice(), best: 8, average: 8, status: 'finished' }),
            competitor(1, { solves: two.slice(), best: 7.5 }),
            competitor(2, { status: 'solving', nextSolveTime: 9.37 }),
            // Out of storage, where a DNF average is null.
            competitor(3, { solves: [dnf(), dnf(), attempt(9), attempt(9), attempt(9)], best: 9, average: null, status: 'finished' }),
        ]);
        S.finishRound();
        const by = name => S.state.competitors.find(c => c.name === name);
        check('who was done keeps the same attempts', JSON.stringify(by('C0').solves) === JSON.stringify(done) && by('C0').average === 8);
        check('who was half way keeps the ones already done', JSON.stringify(by('C1').solves.slice(0, 2)) === JSON.stringify(two) && by('C1').solves.length === 5);
        check('the solve under way ends with its own time', by('C2').solves.length === 5 && by('C2').solves[0].time === 9.37 && !by('C2').nextSolveTime, by('C2').solves);
        check('a DNF average out of storage is still a DNF', by('C3').average === Infinity);
    }

    // ---- the next round ---------------------------------------------------
    {
        const S = sim([9.5, 9.5, 9.5, 9.5, 9.5], field());
        S.finishRound();
        // 22 of the 30 go through, and the player takes one of the places.
        const best = S.state.competitors.slice().sort((a, b) => a.average - b.average).slice(0, 21).map(c => c.name).sort();
        await S.startNextRound();
        check('the best go through', JSON.stringify(S.state.competitors.map(c => c.name).sort()) === JSON.stringify(best), S.state.competitors.length);
        check('nobody starts it as finished', S.state.competitors.every(c => c.status === 'waiting' && c.solves.length === 0));
        S.state.solves = SLOW.map(attempt);
        S.finishRound();
        check('the next round is not won by being first either', S.kept[1].placement > 1 && whole(S, 5), S.kept[1]);
    }

    // ---- while the round goes on ------------------------------------------
    {
        const S = sim(SLOW, [competitor(0, { statusUntil: 0 })]), c = S.state.competitors[0];
        S.updateRealTimeSimulation();
        check('a competitor starts a solve', c.status === 'solving' && c.nextSolveTime > 0 && c.solves.length === 0);
        const time = Math.round(c.nextSolveTime * 100) / 100;
        for (let i = 0; i < 9; i++) { c.statusUntil = 0; S.updateRealTimeSimulation(); }
        check('...and ends it with that time', c.solves[0].time === time, c.solves[0]);
        check('five attempts later the competitor is finished', whole(S, 5));
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
