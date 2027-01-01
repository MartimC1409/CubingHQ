/* Tests that what a solve and a session carry besides the time gets to the
   other devices (sync.js, api/auth/_sync.js): the CFOP phase times of a
   solve, and the mark of the daily challenge's session.

   The account here is written through the server's own checks, so what the
   server would throw away is thrown away.

   Run: node scripts/test_sync_phases.js */

'use strict';

const path = require('path');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'sync.js'));
const { cleanSolve, cleanEntry } = require(path.join(ROOT, 'api/auth/_sync.js'))._internal;

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
const copy = x => JSON.parse(JSON.stringify(x));

function account() {
    const index = { timer: {} }, parts = {};
    const acc = { index, parts, posts: 0 };
    acc.api = {
        index: async () => copy(index),
        part: async name => copy(parts[name] || []),
        post: async (body) => {
            acc.posts++;
            for (const [name, list] of Object.entries(copy(body.parts || {}))) { if (list) parts[name] = list.map(cleanSolve).filter(Boolean); else delete parts[name]; }
            for (const [key, entry] of Object.entries(copy(body.index || {}))) {
                if (key.startsWith('timer/')) index.timer[key.slice(6)] = cleanEntry(key, entry); else index[key] = cleanEntry(key, entry);
            }
        },
    };
    return acc;
}
function device(sessions = {}) {
    const d = { data: { sessions, sessionOrder: Object.keys(sessions) }, seen: {} };
    d.sync = acc => S.run({ api: acc.api, timer: { read: () => d.data, write: (x) => { d.data = x; } }, vcube: null, seen: d.seen });
    d.first = () => d.data.sessions.s1.solves[0];
    return d;
}
const PHASES = [1500, 6000, 1500, 1000];
const session = (more, solve) => ({ s1: { id: 's1', name: 'Main', event: '333', createdAt: 1, solves: [{ id: 'x1', time: 10000, scramble: 'R U', event: '333', penalty: '', timestamp: 100, ...solve }], ...more } });
const phases = d => JSON.stringify(d.first().phases);

(async () => {
    {
        const acc = account(), A = device(session({ daily: true }, { phases: PHASES })), B = device();
        await A.sync(acc); await B.sync(acc);
        check('the other device gets the phases', phases(B) === JSON.stringify(PHASES), phases(B));
        check('...and knows the session of the daily challenge', B.data.sessions.s1.daily === true);

        Object.assign(B.first(), { penalty: '+2', editedAt: 1000 });
        await B.sync(acc); await A.sync(acc);
        check('a +2 given there arrives here, and the phases stay', A.first().penalty === '+2' && phases(A) === JSON.stringify(PHASES), JSON.stringify(A.first()));

        const before = acc.posts;
        await A.sync(acc); await B.sync(acc); await A.sync(acc);
        check('then nothing else is sent', acc.posts === before, acc.posts - before);
    }
    {
        // B got the solve before the phases travelled, and edits it.
        const acc = account(), A = device(session({}, { phases: PHASES })), B = device(session({}, { penalty: '+2', editedAt: 1000 }));
        await B.sync(acc); await A.sync(acc); await B.sync(acc);
        check('an edit from a device without the phases does not take them away', A.first().penalty === '+2' && phases(A) === JSON.stringify(PHASES), JSON.stringify(A.first()));
        check('...and that device gets them', phases(B) === JSON.stringify(PHASES), phases(B));
        const before = acc.posts;
        await A.sync(acc); await B.sync(acc);
        check('...and both agree', acc.posts === before, acc.posts - before);
    }
    {
        // Synced before this existed: the account has neither.
        const acc = account(), A = device(session()), B = device();
        await A.sync(acc); await B.sync(acc);
        A.data.sessions.s1.daily = true; A.first().phases = PHASES;
        await A.sync(acc); await B.sync(acc);
        check('what the account was missing is completed', phases(B) === JSON.stringify(PHASES) && B.data.sessions.s1.daily === true, phases(B));
    }
    {
        // A wrong one is not sent, and does not have the devices sending for ever.
        const acc = account(), A = device(session({}, { phases: [1, 2, 'x', 4] })), B = device();
        await A.sync(acc); await B.sync(acc);
        const before = acc.posts;
        await A.sync(acc); await B.sync(acc);
        check('phases that are not four times are left out', B.first().phases === undefined && acc.posts === before, phases(B));
    }
    const plain = session().s1;
    check('a session with neither keeps the version the account has', S.timerFp(plain) === '1v3sw1q', S.timerFp(plain));
    check('the server takes four times and nothing else', JSON.stringify(cleanSolve({ id: 'a', time: 1, phases: [1.4, 2, 3, 4] }).phases) === '[1,2,3,4]'
        && [[1, 2, 3], [1, 2, 3, 0], [1, 2, 3, '4'], [1, 2, 3, null], 'abcd', { length: 4 }].every(p => !('phases' in cleanSolve({ id: 'a', time: 1, phases: p }))));
    check('...and a mark that is just yes', cleanEntry('timer/s1', { daily: true }).daily === true && ['yes', 1, {}].every(x => !('daily' in cleanEntry('timer/s1', { daily: x }))));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
