/* Tests importing a JSON file into the timer (importJSON in timer.js), with
   the real timer over a small stand-in for the page.

   A file that is not a CubingHQ backup is refused before anything is asked
   or changed, however much it looks like one; a real backup still replaces
   everything, also an older one with a loose order; and when the browser
   has no room for it, what was there stays.

   Run: node scripts/test_timer_import_backup.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const KEY = 'cstimer_data_v2';
const solve = (id, time, more) => Object.assign({ id, time, penalty: '', scramble: 'R U', event: '333', timestamp: 1700000000000 }, more);
const session = (id, event, solves) => ({ id, name: `Name ${id}`, event, createdAt: 1, solves });
const MINE = JSON.stringify({
    sessions: { a: session('a', '333', [solve('s1', 9000), solve('s2', 11000, { penalty: '+2' })]) },
    sessionOrder: ['a'], activeSession: 'a', settings: { inspection: 'wca' },
});

/** The timer with solves in it, and a way to hand it a file. */
async function open(storage, room = Infinity) {
    const said = [], asked = [], inputs = {};
    // Only the file input exists: every other part of the page is optional.
    const input = { addEventListener: (type, fn) => { inputs[type] = fn; }, dataset: {}, classList: { add() { }, remove() { } } };
    const find = id => (id === 'cs-import-file' ? input : null);
    const window = {
        console, performance: { now: () => 0 },
        alert: m => said.push(m), confirm: m => { asked.push(m); return true; },
        document: {
            querySelector: sel => find(sel.slice(1)), querySelectorAll: () => [], getElementById: find,
            addEventListener() { }, dispatchEvent() { }, body: { classList: { add() { }, remove() { }, toggle() { } }, dataset: {} },
        },
        localStorage: {
            getItem: k => (k in storage ? storage[k] : null),
            setItem: (k, v) => { if (v.length > room) throw new Error('QuotaExceededError'); storage[k] = v; },
        },
        CustomEvent: class { constructor(type, init) { Object.assign(this, { type }, init); } },
        FileReader: class { readAsText(text) { this.result = text; this.done = this.onload(); window.reading = this.done; } },
        setTimeout: fn => { Promise.resolve().then(fn); return 1; }, clearTimeout() { },
        requestAnimationFrame: () => 1, cancelAnimationFrame() { }, addEventListener() { },
        ScrambleEngine: { get: async () => "R U R'", normalizeAlgFor: (p, a) => a, applyViz() { } },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'cstimer-import.js', 'timer.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), window, { filename: file });
    const settle = () => new Promise(done => setImmediate(done));
    await window.TimerModule.init();
    await settle();
    return {
        said, asked, TM: window.TimerModule,
        async give(data) {
            inputs.change({ target: { files: [typeof data === 'string' ? data : JSON.stringify(data)], value: 'x' } });
            await window.reading;
            await settle();
        },
    };
}
const held = TM => JSON.stringify({ sessions: TM.state.sessions, sessionOrder: TM.state.sessionOrder, activeSession: TM.state.activeSession, settings: TM.state.settings });

const good = (more) => Object.assign({ sessions: { x: session('x', '222', [solve('n1', 3000)]) }, sessionOrder: ['x'], activeSession: 'x' }, more);
const withSession = s => good({ sessions: { x: s } });

(async () => {
    /* ---- files of something else ------------------------------------------ */
    const foreign = {
        'a list of sessions': { sessions: [{ name: 'Main', solves: [] }] },
        'sessions by name, without solves': { sessions: { main: { puzzle: '3x3', times: [1, 2] } } },
        'sessions as text': { sessions: 'main' },
        'sessions as a number': { sessions: 3 },
        'no session at all': { sessions: {} },
        'an empty session': withSession(null),
        'an event the timer does not have': withSession(session('x', '3x3', [])),
        'an event named like a property of every object': withSession(session('x', 'constructor', [])),
        'solves that are not a list': withSession(session('x', '333', { 0: solve('n1', 3000) })),
        'solves that are only numbers': withSession(session('x', '333', [3000, 4000])),
        'an empty solve': withSession(session('x', '333', [null])),
        'a solve whose time is text': withSession(session('x', '333', [solve('n1', '3.00')])),
        'a negative time': withSession(session('x', '333', [solve('n1', -1)])),
        'solves without an id': withSession(session('x', '333', [solve(undefined, 3000)])),
        'a session without its id': withSession(session(undefined, '333', [])),
        'one good session and one bad': good({ sessions: { x: session('x', '222', []), y: { id: 'y', event: '333' } } }),
        'nothing': 'null',
        'a file without sessions': { hello: 1 },
    };
    for (const [what, data] of Object.entries(foreign)) {
        const storage = { [KEY]: MINE };
        const p = await open(storage);
        const before = held(p.TM);
        await p.give(data);
        check(`${what}: refused, saying why`, p.said.length === 1 && /neither a CubingHQ backup/.test(p.said[0]), p.said.join());
        check(`${what}: nothing is asked`, p.asked.length === 0);
        check(`${what}: the timer keeps its solves`, held(p.TM) === before);
        check(`${what}: and so does the browser`, storage[KEY] === MINE);
        const again = await open(storage);
        again.TM.smartStart(); again.TM.smartStop();
        check(`${what}: the next solve is kept after a reload`, JSON.parse(storage[KEY]).sessions.a && again.TM.state.sessions.a.solves.length === 3);
    }

    /* ---- a real backup ------------------------------------------------------ */
    {
        const storage = { [KEY]: MINE };
        const p = await open(storage);
        await p.give(good({ settings: { inspection: 'on' } }));
        check('a backup is asked about, then replaces everything', p.asked.length === 1 && Object.keys(p.TM.state.sessions).join() === 'x' && p.TM.state.activeSession === 'x', held(p.TM));
        check('...its settings too', p.TM.state.settings.inspection === 'on');
        check('...says so', /successful/.test(p.said.join()));
        check('...and is saved', JSON.parse(storage[KEY]).sessions.x.solves[0].time === 3000);
    }
    {
        // What this timer exports now comes back whole.
        const p = await open({});
        await p.give(MINE);
        check('the timer reads its own data back', JSON.stringify(p.TM.state.sessions) === JSON.stringify(JSON.parse(MINE).sessions));
    }
    {
        const p = await open({ [KEY]: MINE });
        await p.give(good({ sessions: { x: session('x', '222', []), y: session('y', 'sq1', []) }, sessionOrder: ['gone', 'y'], activeSession: 'gone', settings: 'none' }));
        check('an order with a session that is gone: the others are all there', p.TM.state.sessionOrder.join() === 'y,x' && p.TM.state.activeSession === 'y', held(p.TM));
        check('settings that are not settings are left out', p.TM.state.settings.inspection === 'wca' && !('0' in p.TM.state.settings));
    }

    /* ---- no room for it ------------------------------------------------------ */
    {
        const storage = { [KEY]: MINE };
        const p = await open(storage, 5000);
        const before = held(p.TM);
        await p.give(withSession(session('x', '333', Array.from({ length: 200 }, (_, i) => solve(`n${i}`, 3000)))));
        check('no room: it says nothing was imported', /Nothing was imported/.test(p.said.join()), p.said.join());
        check('no room: the solves stay', held(p.TM) === before && storage[KEY] === MINE);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
