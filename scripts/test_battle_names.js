/* Tests the names in the battle rooms: whatever somebody writes as a room,
   host, event or player name reads on the page exactly as it was written,
   in the lobby and inside the room.

   The drawing code is taken from app.js and run on a stand-in page.

   Run: node scripts/test_battle_names.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

/** A function of app.js, whole, from its name. */
function grab(name) {
    const m = new RegExp(`\\n    (?:async )?function ${name}\\([\\s\\S]*?\\n    }\\n`).exec(app);
    check(`app.js has ${name}`, m);
    return m ? m[0] : '';
}
const EVENTS = (/\n    const BATTLE_EVENTS = {[\s\S]*?\n    };\n/.exec(app) || [''])[0];
check('app.js has the battle events', EVENTS);

/** Draws the lobby and a room, and returns the markup of both. */
function draw(rooms, room) {
    const nodes = { '#battle-rooms-grid': { innerHTML: '' }, '#battle-cross-table-wrap': { innerHTML: '' } };
    const box = {
        $: sel => nodes[sel] || null, $$: () => [], window: {}, i18nT: (k, d) => d,
        battleState: { filterEvent: 'all', lobbyError: null, lastSeenScrambleIndex: 0, userId: 'g_me' },
    };
    vm.runInNewContext(`${EVENTS}${['esc', 'battleFormatTime', 'renderBattleLobby', 'renderBattleRoomView'].map(grab).join('')}
        this.lobby = renderBattleLobby; this.room = renderBattleRoomView;`, box);
    box.lobby(rooms);
    box.room(room);
    return { lobby: nodes['#battle-rooms-grid'].innerHTML, room: nodes['#battle-cross-table-wrap'].innerHTML };
}

const MARK = (word) => `"'><b>${word}</b> & co`;
const SHOWN = (word) => `&quot;&#39;&gt;&lt;b&gt;${word}&lt;/b&gt; &amp; co`;
const now = Date.now();
const roomWith = (more) => ({ name: 'Sala', hostName: 'Ana', host: 'g_me', event: '3x3', createdAt: now, updatedAt: now, members: { g_me: { name: 'Ana' } }, scrambles: { 0: { scramble: 'R U' } }, ...more });

const marked = roomWith({ id: MARK('inner'), name: MARK('room'), hostName: MARK('host'), event: MARK('event'), members: { g_me: { name: MARK('player') }, [MARK('unnamed')]: {} } });
const odd = draw({ [MARK('key')]: marked }, marked);
for (const word of ['room', 'host', 'event', 'key']) check(`the lobby shows the ${word} as it was written`, odd.lobby.includes(SHOWN(word)), odd.lobby);
check('...and adds no markup of its own from it', !/<b>/.test(odd.lobby));
check('a room is known by its key, not by what is inside it', !odd.lobby.includes('inner'));
for (const word of ['player', 'unnamed']) check(`the room shows the ${word} as it was written`, odd.room.includes(SHOWN(word)), odd.room);
check('...and adds no markup of its own from it either', !/<b>/.test(odd.room));

const usual = draw({ '-Nroom': roomWith({ name: 'Sala da Inês 🧩', hostName: 'João' }) }, roomWith({ members: { g_me: { name: 'João' } } }));
check('a usual name is the same as ever', usual.lobby.includes('>Sala da Inês 🧩</div>') && usual.lobby.includes('Host: João</div>') && usual.lobby.includes('data-room-id="-Nroom"'), usual.lobby);
check('...and so is the host in the table', /João 👑<br><span class="bct-you-tag">/.test(usual.room), usual.room);
const bare = draw({ '-Nroom': roomWith({ name: '', hostName: null }) }, roomWith());
check('a room without names says so', bare.lobby.includes('Unnamed Room') && bare.lobby.includes('Host: Unknown'), bare.lobby);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
