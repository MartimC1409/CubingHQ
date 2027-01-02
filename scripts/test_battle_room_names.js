/* Tests that the battle lobby and the table of a room show names exactly as
   they were written, symbols included.

   The code is taken out of app.js, so a change to it cannot escape this test.

   Run: node scripts/test_battle_room_names.js */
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

const nodes = { '#battle-rooms-grid': { innerHTML: '' }, '#battle-cross-table-wrap': { innerHTML: '' } };
const box = {
    window: {}, console, clearInterval,
    $: q => nodes[q] || null, $$: () => [],
    i18nT: (key, fallback) => fallback,
    battleState: { filterEvent: 'all', userId: 'me', lastSeenScrambleIndex: 0 },
};
vm.createContext(box);
vm.runInContext(`${slice('    function esc(s) {', '    // Keep text-only version')}
    ${slice('    const BATTLE_EVENTS = {', '    // ----- Firebase REST helpers')}
    ${slice('    function battleFormatTime(', '    // ----- Init -----')}
    ${slice('    function renderBattleLobby(', '    // Inline validation for the create-room dialog')}
    ${slice('    function renderBattleRoomView(', '    // ----- Leave room -----')}
    this.api = { renderBattleLobby, renderBattleRoomView };`, box);

function lobby(room) {
    box.api.renderBattleLobby({ '-Nroom': { updatedAt: Date.now(), event: '3x3', members: { me: {} }, ...room } });
    return nodes['#battle-rooms-grid'].innerHTML;
}
function table(room) {
    box.api.renderBattleRoomView({ event: '3x3', currentScrambleIndex: 0, scrambles: { 0: { scramble: 'R U' } }, ...room });
    return nodes['#battle-cross-table-wrap'].innerHTML;
}

const NAME = `<b>A & "B"</b> 'C'`;
const AS_TEXT = '&lt;b&gt;A &amp; &quot;B&quot;&lt;/b&gt; &#39;C&#39;';
function asWritten(what, html, times = 1) {
    check(`${what} is shown as it was written`, html.split(AS_TEXT).length === times + 1 && !html.includes('<b>'), html);
}

asWritten('the name of a room', lobby({ name: NAME, hostName: 'Ana' }));
asWritten('the name of its host', lobby({ name: 'Friday', hostName: NAME }));
asWritten('an event the site does not have', lobby({ name: 'Friday', hostName: 'Ana', event: NAME }));
asWritten('the name of a player', table({ host: 'me', members: { me: { name: 'Ana' }, other: { name: NAME } } }));
asWritten('a player without a name', table({ host: 'me', members: { me: { name: 'Ana' }, [NAME]: {} } }));

// Ordinary rooms look as they did.
const plain = lobby({ name: 'Sala do João', hostName: 'Zoë' });
check('an ordinary name', plain.includes('<div class="battle-room-card-name">Sala do João</div>'), plain);
check('an ordinary host', plain.includes('Host: Zoë</div>'), plain);
check('the event keeps its label', plain.includes('>3x3</div>'), plain);
const bare = lobby({});
check('a room without names says so', bare.includes('Unnamed Room') && bare.includes('Unknown'), bare);
const own = table({ host: 'me', members: { me: { name: 'Ana' } } });
check('the crown and the "You" tag stay', /Ana 👑<br><span class="bct-you-tag">/.test(own), own);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
