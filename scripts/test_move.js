/* Tests the move from cubinghq.online to thecubinghq.com: who is sent
   where (moved.js), and that what a browser keeps arrives whole
   (move.js). The two pages talking to each other, in a real browser:
   scripts/move_e2e.js. Run: node scripts/test_move.js */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'moved.js'));
const V = require(path.join(ROOT, 'move.js'));
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }
const J = JSON.stringify;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const solve = (id, time, timestamp, o) => Object.assign({ id, time, timestamp }, o);
const timer = (sessions, o) => J(Object.assign({ sessions, sessionOrder: Object.keys(sessions), activeSession: Object.keys(sessions)[0], settings: {} }, o));
const session = (id, solves, o) => Object.assign({ id, name: id, event: '333', createdAt: 1, solves }, o);
const after = (here, come) => Object.assign({}, here, V.merge(here, come));
const T = items => JSON.parse(items[M.TIMER_KEY]);

// ---- who goes where ---------------------------------------------------------
const old = { [M.TIMER_KEY]: timer({ a: session('a', [solve('1', 9000, 100), solve('2', 8000, 200)]) }, { settings: { inspection: true } }), 'sc-theme': 'light', chq_lang: 'pt' };
const dest = (items, o) => M.destination(Object.assign({ path: '/timer.html', hash: '', items }, o));
check('nothing stored: straight to the same page', dest({}, { hash: '#daily' }) === 'https://www.thecubinghq.com/timer.html#daily');
check('only settings: straight there', dest({ 'sc-theme': 'light', chq_visits: '3' }) === 'https://www.thecubinghq.com/timer.html');
check('an empty timer: straight there', dest({ [M.TIMER_KEY]: timer({ a: session('a', []) }) }) === 'https://www.thecubinghq.com/timer.html');
check('times: through the page that carries them', dest(old, { hash: '#daily' }) === '/move.html#to=%2Ftimer.html%23daily');
check('progress without times too', /^\/move/.test(dest({ cubinghq_tr_path: '{"xp":3}' })) && /^\/move/.test(dest({ cubinghq_my_algs_v1: '{"x":1}' })));
check('...but not an empty one', !/^\/move/.test(dest({ cubinghq_my_algs_v1: '{}', 'sc-history': '[]' })));
check('signed in: too', /^\/move/.test(dest({ chq_auth_token: 'x' })));
const carried = Object.assign({ [M.MOVED_KEY]: M.mark(old) }, old);
check('already carried: straight there', dest(carried) === 'https://www.thecubinghq.com/timer.html');
check('a new time made here since (offline): asked again', /^\/move/.test(dest(Object.assign({}, carried, { [M.TIMER_KEY]: timer({ a: session('a', [solve('1', 9000, 100), solve('2', 8000, 200), solve('3', 7000, 300)]) }) }))));
check('served without www: sent there', dest({}, { site: 'https://thecubinghq.com' }) === 'https://thecubinghq.com/timer.html' && M.landing('#to=%2Ftimer.html', 'https://thecubinghq.com') === 'https://thecubinghq.com/timer.html');
check('back from the WCA sign-in: left alone', dest(old, { hash: '#access_token=abc' }) === null);
check('a reset link keeps its token out of the address sent to a server', dest(old, { path: '/', hash: '#reset_token=abc' }).split('#')[0] === '/move.html');
check('and lands where it was going', M.landing('#to=' + encodeURIComponent('/#reset_uid=u&reset_token=abc')) === 'https://www.thecubinghq.com/#reset_uid=u&reset_token=abc');
for (const bad of ['//evil.example/x', 'https://evil.example/', 'javascript:alert(1)', '/\\evil.example', '%', '/move.html#to=/']) {
    check(`never sent elsewhere: ${bad}`, M.landing('#to=' + (bad === '%' ? '%' : encodeURIComponent(bad))) === 'https://www.thecubinghq.com/');
}

// ---- what goes across ----------------------------------------------------------
const mixed = Object.assign({ chq_auth_token: 'tok', wca_access_token: 'w', 'sc-consent': '{}', chq_sync_seen: '{}', chq_moved: 'x', google_adsense_settings: 'g', _ga_x: 'g', cubinghq_tr_path: '{"xp":3}' }, old);
const p = V.pack(mixed);
check('times, progress, settings and sign-in go', p[M.TIMER_KEY] && p.cubinghq_tr_path && p['sc-theme'] === 'light' && p.chq_auth_token === 'tok');
check('ads, analytics, the cookie answer and sync notes do not', !['google_adsense_settings', '_ga_x', 'sc-consent', 'chq_sync_seen', 'chq_moved'].some(k => k in p));
check('only text entries', J(V.pack({ chq_lang: { a: 1 }, 'sc-theme': 5 })) === '{}');

// ---- arriving somewhere nobody used yet ---------------------------------------------
const opened = { [M.TIMER_KEY]: timer({ z: session('z', []) }, { settings: { inspection: false } }), 'sc-theme': 'dark', chq_visits: '1' };
let r = after({}, mixed);
check('a new address gets it as it was', r[M.TIMER_KEY] === old[M.TIMER_KEY] && r.chq_lang === 'pt');
r = after(opened, mixed);
check('one only opened too: its empty session and defaults give way', Object.keys(T(r).sessions).join() === 'a' && T(r).settings.inspection === true && r['sc-theme'] === 'light');
check('what is only there stays', r.chq_visits === '1');

// ---- arriving where there are times already --------------------------------------------
const here = {
    [M.TIMER_KEY]: timer({ a: session('a', [solve('2', 8000, 200, { penalty: '+2', editedAt: 900 }), solve('5', 6000, 500)]), b: session('b', [solve('9', 5000, 600)]) }, { activeSession: 'b', settings: { inspection: false } }),
    'sc-theme': 'dark',
    cubinghq_alg_progress_v1: J({ v: 1, cases: { x: { s: 'learning', n: 2 }, y: { s: 'known', n: 9 } }, prefs: {} }),
    'sc-history': J([{ id: 30 }, { id: 10 }]),
};
const come = Object.assign({}, old, {
    cubinghq_alg_progress_v1: J({ v: 1, cases: { x: { s: 'known', n: 20 }, y: { s: 'learning', n: 1 }, w: { s: 'known' } }, prefs: { k: 1 } }),
    'sc-history': J([{ id: 20 }, { id: 10 }]),
    cubinghq_vcube_times_v1: J({ v: 1, solves: [{ id: 'v', time: 1, at: 5 }], deleted: [], clearedAt: 0 }),
});
r = after(here, come);
check('sessions are joined solve by solve, in order', T(r).sessions.a.solves.map(s => s.id).join() === '1,2,5' && T(r).sessions.b.solves.length === 1);
check('the later edit wins', T(r).sessions.a.solves[1].penalty === '+2');
check('the settings and session in use here stay', T(r).settings.inspection === false && T(r).activeSession === 'b' && r['sc-theme'] === 'dark');
const prog = JSON.parse(r.cubinghq_alg_progress_v1).cases;
check('each case keeps the side with more practice', prog.x.n === 20 && prog.y.n === 9 && prog.w.s === 'known');
check('histories are joined, newest first', JSON.parse(r['sc-history']).map(x => x.id).join() === '30,20,10');
check('what was missing arrives', JSON.parse(r.cubinghq_vcube_times_v1).solves.length === 1);
check('a second time changes nothing', J(V.merge(r, come)) === '{}', J(V.merge(r, come)).slice(0, 200));
const deleted = { [M.TIMER_KEY]: timer({ a: session('a', [solve('2', 8000, 200)], { deletedIds: ['1'] }) }) };
check('a solve deleted here does not come back', T(after(deleted, old)).sessions.a.solves.map(s => s.id).join() === '2');
check('signed in here: this account stays', !('chq_auth_token' in V.merge({ chq_auth_token: 'mine' }, mixed)) && !('wca_access_token' in V.merge({ chq_auth_token: 'mine' }, mixed)));
check('a broken entry does not replace a good one', !(M.TIMER_KEY in V.merge(here, { [M.TIMER_KEY]: '{oops' })) && !(M.TIMER_KEY in V.merge(here, { [M.TIMER_KEY]: '[]' })));
const vc = (n, pre) => J({ v: 1, solves: Array.from({ length: n }, (_, i) => ({ id: pre + i, time: 1000, at: (pre === 'n' ? 1e6 : 1) + i, log: [{ move: 'R', ms: 1 }] })), deleted: [], clearedAt: 0 });
const joined = JSON.parse(after({ cubinghq_vcube_times_v1: vc(700, 'n') }, { cubinghq_vcube_times_v1: vc(700, 'o') }).cubinghq_vcube_times_v1).solves;
check('virtual cube: the newest thousand, moves on the newest 200', joined.length === 1000 && joined[999].id === 'n699' && joined.filter(s => s.log).length === 200);

// ---- all or nothing ----------------------------------------------------------------------
function storage(init, room) {
    const m = new Map(Object.entries(init));
    return { getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => m.delete(k), all: () => Object.fromEntries(m),
        setItem: (k, v) => { let size = v.length; for (const [x, y] of m) if (x !== k) size += y.length; if (size > room) throw new Error('QuotaExceededError'); m.set(k, v); } };
}
let s = storage({ a: '1' }, 100);
check('written whole', V.commit(s, { a: '2', b: '3' }) && J(s.all()) === J({ a: '2', b: '3' }));
s = storage({ a: '1', keep: 'k' }, 20);
check('no room: everything as it was', !V.commit(s, { a: '2', b: '3', c: 'x'.repeat(50) }) && J(Object.entries(s.all()).sort()) === J([['a', '1'], ['keep', 'k']]));

// ---- the file --------------------------------------------------------------------------------
const f = V.fromFile(V.toFile(mixed));
check('a file carries the data', f[M.TIMER_KEY] === old[M.TIMER_KEY] && f.cubinghq_tr_path === '{"xp":3}');
check('...never the sign-in', !/"(tok|w)"/.test(V.toFile(mixed)) && !('chq_auth_token' in f));
check('...not even one put there by hand', !('chq_auth_token' in V.fromFile(J({ app: 'cubinghq-move', v: 1, items: { chq_auth_token: 'evil', chq_lang: 'es' } }))));
check('another file is refused', V.fromFile('{"sessions":{}}') === null && V.fromFile('nonsense') === null && V.fromFile('null') === null);

// ---- wired in ----------------------------------------------------------------------------------
const pages = ['index.html', 'timer.html', 'about.html', 'contact.html', 'privacy.html', 'terms.html', 'cookies.html', 'refunds.html']
    .concat(fs.readdirSync(path.join(ROOT, 'guides')).filter(x => x.endsWith('.html')).map(x => 'guides/' + x));
for (const page of pages) check(`${page} loads moved.js before analytics`, /src="\/?moved\.js\?v=[0-9a-f]{8}"[\s\S]*src="\/?analytics\.js/.test(read(page)));
const html = read('move.html');
check('the carrying page is not listed by search engines', /name="robots" content="noindex"/.test(html));
check('...and runs no script from outside', ![...html.matchAll(/<script[^>]*src="([^"]+)"/g)].some(m => !/^\/[a-z0-9]+\.js\?v=[0-9a-f]{8}$/.test(m[1])));
check('...and does not start a sync', /<html[^>]* data-no-sync/.test(html) && /hasAttribute\('data-no-sync'\)/.test(read('sync.js')));
check('the timer has the offer and a way in from its settings', read('timer.html').includes('id="move-band"') && read('timer.html').includes('href="/move.html"'));
check('the two addresses check each other', /!M\.NEW_ORIGINS\.includes\(e\.origin\)/.test(read('move.js')) && /M\.OLD_HOSTS\.some\(h => e\.origin === 'https:\/\/' \+ h\)/.test(read('move.js')));
check('no server redirect takes the old address away from under it', !/cubinghq\.online/.test(read('vercel.json')));
check('the page name the old address asks for is this site\'s', JSON.parse(read('manifest.webmanifest')).short_name === 'CubingHQ');
const dict = read('i18n.js');
const used = new Set([...(html + read('moved.js') + read('move.js') + read('timer.html')).matchAll(/['"](move\.[a-zA-Z.]+)['"]/g)].map(m => m[1]).filter(k => k !== 'move.js' && k !== 'move.html'));
for (const k of used) check(`${k} in English and Portuguese`, dict.split(`'${k}':`).length === 3);
check('every text is used', [...new Set([...dict.matchAll(/'(move\.[a-zA-Z.]+)':/g)].map(m => m[1]))].every(k => used.has(k)));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
