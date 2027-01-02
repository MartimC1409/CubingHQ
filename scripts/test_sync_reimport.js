/* Tests bringing a csTimer session back after "Clear session", with the
   timer's own import and clear (timer.js), the sync (sync.js) and what the
   server keeps of each solve (api/auth/_sync.js), on two devices.

   What is imported after a clear stays, on both devices, whichever of them
   did the clearing; what the clear took away does not come back, not even
   from a device that had not heard of it; and a later clear still clears.

   Run: node scripts/test_sync_reimport.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'sync.js'));
const CsTimerImport = require(path.join(ROOT, 'cstimer-import.js'));
const { cleanSolve, cleanEntry } = require(path.join(ROOT, 'api', 'auth', '_sync.js'))._internal;

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const copy = x => JSON.parse(JSON.stringify(x));

/* ---- the account, keeping only what the server keeps -------------------- */
function account() {
    const index = { timer: {} }, parts = {};
    return {
        index: async () => copy(index),
        part: async name => copy(parts[name] || []),
        post: async ({ parts: p = {}, index: idx = {} }) => {
            for (const [name, v] of Object.entries(p)) { if (v) parts[name] = copy(v).map(cleanSolve).filter(Boolean); else delete parts[name]; }
            for (const [key, v] of Object.entries(idx)) {
                const clean = cleanEntry(key, copy(v));
                if (key.startsWith('timer/')) index.timer[key.slice(6)] = clean; else index[key] = clean;
            }
        },
    };
}

/* ---- the timer's import and clear, as they are in timer.js -------------- */
const TIMER = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
function source(name) {
    const from = TIMER.indexOf(`    function ${name}(`);
    if (from < 0) throw new Error(`timer.js has no ${name}`);
    return TIMER.slice(from, TIMER.indexOf('\n    }\n', from) + 7);
}
const code = source('clearCurrentSession') + source('importCsTimer');

let now = 1e12, nextId = 1;
const clock = { now: () => now };
function device() {
    const state = { sessions: {}, sessionOrder: [], activeSession: null, settings: {} };
    const seen = {};
    const nothing = () => { };
    const outside = {
        TSTATE: state, window: { CsTimerImport }, Date: clock, T: (key, text) => text,
        getSession: () => state.sessions[state.activeSession], sessionLabel: s => s.name, uid: () => `u${nextId++}`,
        confirm: () => true, alert: nothing, writeNow: () => true, saveState: nothing, hideUndo: nothing, pbsChanged: nothing,
        rollScramble: nothing, renderAll: nothing, renderSolveList: nothing, renderStatsPanel: nothing,
    };
    const made = new Function(...Object.keys(outside), `${code}\nreturn { clear: clearCurrentSession, load: importCsTimer };`)(...Object.values(outside));
    return {
        clear() { now += 1000; made.clear(); },
        load(file) { now += 1000; made.load(file); },
        sync(api) {
            now += 1000;
            return S.run({
                api, seen, vcube: null,
                timer: {
                    read: () => state,
                    write(d) { Object.assign(state, { sessions: d.sessions, sessionOrder: d.sessionOrder }); if (!state.sessions[state.activeSession]) state.activeSession = d.sessionOrder[0]; },
                },
            });
        },
        add(time) { now += 1000; state.sessions[state.activeSession].solves.push({ id: `u${nextId++}`, time, timestamp: now }); },
        times: () => state.sessionOrder.map(id => state.sessions[id].solves.map(s => s.time).join()).join(' / '),
    };
}

// A csTimer file with these times, done long before anything here.
const file = (...times) => ({
    session1: times.map((t, i) => [[0, t], "R U R' U'", '', 9e8 + i]),
    properties: { sessionData: JSON.stringify({ 1: { name: 'Casa', opt: { scrType: '333' } } }) },
});
const FILE = file(9000, 9500, 10000), ALL = '9000,9500,10000';

/** Two devices with the imported session, both up to date. */
async function pair() {
    const acc = account(), A = device(), B = device();
    A.load(FILE);
    await A.sync(acc); await B.sync(acc);
    return { acc, A, B };
}
const round = async (acc, ...devices) => { for (const d of devices) await d.sync(acc); };
const both = (label, A, B, want) => check(label, A.times() === want && B.times() === want, `A: ${A.times() || 'nothing'} | B: ${B.times() || 'nothing'}`);

(async () => {
    {
        const { acc, A, B } = await pair();
        both('the imported session is on both', A, B, ALL);
        A.clear();
        await round(acc, A, B);
        both('cleared on A, it is clear on both', A, B, '');
        A.load(FILE);
        await round(acc, A, B, A, B);
        both('imported again on A, it stays on both', A, B, ALL);
        B.clear();
        await round(acc, B, A, B);
        both('a later clear, on B, clears both', A, B, '');
        B.load(FILE);
        await round(acc, B, A, B);
        both('...and it can be imported once more', A, B, ALL);
    }
    {
        const { acc, A, B } = await pair();
        A.clear();
        await round(acc, A, B);
        B.load(FILE);
        await round(acc, B, A, B);
        both('cleared on A and imported on B, it stays on both', A, B, ALL);
    }
    {
        const { acc, A, B } = await pair();
        now += 600000; A.clear(); now -= 600000;            // A's clock is ten minutes ahead
        await round(acc, A, B);
        B.load(FILE);
        await round(acc, B, A, B);
        both('...even when the clock of the one that cleared is ahead', A, B, ALL);
    }
    {
        const { acc, A, B } = await pair();
        A.clear();
        A.load(FILE);
        await round(acc, A, B, A);
        both('B still had the cleared solves: they do not come twice', A, B, ALL);
    }
    {
        const { acc, A, B } = await pair();
        B.clear();                                          // A does not hear of it
        A.load(file(9000, 9500, 10000, 8000, 8500));
        await round(acc, B, A, B);
        both('new solves imported on A after B cleared stay; the cleared ones go', A, B, '8000,8500');
    }
    {
        const { acc, A, B } = await pair();
        A.clear();
        await round(acc, A, B);
        A.load(FILE);
        await round(acc, A, B);
        B.clear();
        B.add(7000);
        A.add(7500);
        await round(acc, A, B, A);
        both('a solve made after the last clear stays, the import goes', A, B, '7000,7500');
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
