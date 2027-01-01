/* Tests who is on the site now: what a page says while it is open
   (presence.js), what the server keeps of it (/api/auth/presence,
   api/_lib/online.js), what the panel is told (/api/admin/online) and the
   map its globe is drawn from. Run: node scripts/test_presence.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { clock, db, fresh, call, signIn } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const online = require('../api/_lib/online.js');
const auth = require('../api/auth/[action].js');
const { htmlFiles } = require('./version_assets.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb|presence|online)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const SECOND = 1000, MINUTE = 60 * SECOND;
const idOf = (n) => String(n).padStart(32, '0');
const IP = '203.0.113.7', UA = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0';
async function say(body, { country = 'PT', ip = IP, ua = UA, method = 'POST' } = {}) {
    let status = 0, out = null;
    const res = { setHeader() { }, end(text) { status = this.statusCode; out = JSON.parse(text); } };
    await auth({ method, url: '/api/auth/presence', query: {}, socket: {}, body, headers: { 'x-forwarded-for': ip, 'user-agent': ua, ...(country && { 'x-vercel-ip-country': country }) } }, res);
    return { status, body: out };
}
const rows = async () => (await rtdb.get('coach/_online')) || {};

/** presence.js in a page of its own, with a clock that is moved by hand. */
function openPage({ hostname = 'www.thecubinghq.com', visible = true, webdriver = false } = {}) {
    const sent = [], on = {}, timers = new Map();
    let now = 0, next = 1;
    const listen = (type, fn) => { (on[type] = on[type] || []).push(fn); };
    const document = { visibilityState: visible ? 'visible' : 'hidden', addEventListener: listen };
    vm.runInNewContext(read('presence.js'), {
        document, window: { addEventListener: listen }, location: { hostname, protocol: 'https:', pathname: '/timer.html', hash: '' }, navigator: { webdriver }, crypto: globalThis.crypto, Uint8Array,
        setTimeout: (fn, ms) => { timers.set(next, { fn, at: now + ms }); return next++; }, clearTimeout: (id) => timers.delete(id),
        fetch: async (url, options) => { sent.push({ url, options, body: JSON.parse(options.body) }); },
    });
    const fire = (type) => (on[type] || []).forEach(fn => fn({}));
    return {
        sent, fire,
        see(yes) { document.visibilityState = yes ? 'visible' : 'hidden'; fire('visibilitychange'); },
        pass(ms) {
            for (const end = now + ms; ;) {
                const [id, due] = [...timers].sort(([, a], [, b]) => a.at - b.at)[0] || [];
                if (!due || due.at > end) { now = end; return; }
                now = due.at; timers.delete(id); due.fn();
            }
        },
    };
}

(async () => {
    /* ---- the page ------------------------------------------------------------ */
    let p = openPage();
    check('nothing is sent while the page loads', p.sent.length === 0);
    p.pass(2 * SECOND);
    const first = p.sent[0];
    check('then it says that it is there', p.sent.length === 1 && first.url === '/api/auth/presence' && online.ID.test(first.body.id), p.sent);
    check('with a number, which page it is and nothing else, and no cookie', Object.keys(first.body).join() === 'id,page,opened' && first.options.credentials === 'omit');
    p.pass(3 * MINUTE);
    check('once a minute', p.sent.length === 4 && p.sent.every(s => s.body.id === first.body.id), p.sent.length);
    p.see(false);
    check('out of sight, it says so', p.sent.length === 5 && p.sent[4].body.gone === true && p.sent[4].body.id === first.body.id);
    p.fire('pagehide');
    p.pass(10 * MINUTE);
    check('once, and then it is quiet', p.sent.length === 5, p.sent.length);
    p.see(true);
    p.fire('pageshow');
    p.pass(2 * SECOND);
    check('back in sight it is somebody new', p.sent.length === 6 && p.sent[5].body.id !== first.body.id && !p.sent[5].body.gone);
    p = openPage();
    p.see(false);
    check('gone before it was counted: nothing is sent', p.sent.length === 0);
    for (const [what, options] of [['a page opened behind another', { visible: false }], ['a copy on a computer of ours', { hostname: 'localhost' }], ['a browser that is driven', { webdriver: true }]]) {
        p = openPage(options); p.pass(5 * MINUTE);
        check(`${what} says nothing`, p.sent.length === 0);
    }
    check('nothing is kept on the device', !/localStorage|sessionStorage|document\.cookie|indexedDB/.test(read('presence.js')));
    const pages = htmlFiles().filter(f => !/^admin/.test(f) && f !== 'move.html');
    const without = pages.filter(f => !/<script src="\/?presence\.js\?v=[0-9a-f]{8}" defer><\/script>/.test(read(f)));
    check('every page of the site has it', pages.length > 20 && !without.length, without);
    check('and the panel does not', !/presence\.js/.test(read('admin/index.html')));

    /* ---- the server -------------------------------------------------------------- */
    fresh();
    let r = await say({ id: idOf(1) });
    let kept = await rows();
    check('a page that is open is a row: when and where', r.status === 200 && Object.keys(kept).join() === idOf(1) && Object.keys(kept[idOf(1)]).sort().join() === 'at,country' && kept[idOf(1)].country === 'PT', kept);
    check('without the address it came from', !JSON.stringify(kept).includes(IP));
    await say({ id: idOf(1) });
    check('saying it again is the same one', Object.keys(await rows()).length === 1);
    await say({ id: idOf(1), gone: true });
    check('and it goes when the page does', Object.keys(await rows()).length === 0);
    for (const [what, body] of [['no number', {}], ['a path', { id: '../accounts' }], ['a short one', { id: 'abc' }], ['a list', { id: [idOf(1), idOf(2)] }], ['nothing at all', null]]) {
        r = await say(body);
        check(`${what} is not kept, and is answered the same`, r.status === 200 && r.body.ok === true && !Object.keys(await rows()).length, await rows());
    }
    await say({ id: idOf(1) }, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
    check('a robot is not somebody', !Object.keys(await rows()).length);
    check('it is not read from here', (await say(null, { method: 'GET' })).status === 405);
    for (const country of ['', 'pt', 'T1', '<b>']) await say({ id: idOf(2) }, { country });
    check('a country that is not two letters is left out', !('country' in (await rows())[idOf(2)]), await rows());
    for (let i = 0; i < 620; i++) await say({ id: idOf(100 + i) }, { ip: '198.51.100.9' });
    check('one address cannot make a crowd of any size', Object.keys(await rows()).length === 601, Object.keys(await rows()).length);
    db.down = true;
    check('with the database down the page is told nothing', (await say({ id: idOf(3) })).status === 200);
    db.down = false;

    /* ---- the panel ------------------------------------------------------------------- */
    fresh();
    check('only for who is in', (await call('online', { method: 'GET' })).status === 401);
    const cookie = await signIn(), ask = async () => (await call('online', { method: 'GET', cookie })).body;
    let now = await ask();
    check('nobody is an empty answer', now.total === 0 && now.countries.length === 0, now);
    let n = 0;
    for (const country of ['PT', 'BR', 'PT', 'ES', '', 'ZZ', 'PT', 'BR']) await say({ id: idOf(++n) }, { country });
    now = await ask();
    check('they are counted by country, most people first', now.total === 8 && now.countries.map(c => `${c.code} ${c.name} ${c.people}`).join() === 'PT Portugal 3,BR Brasil 2,ES Espanha 1,null País desconhecido 2', now);
    check('the panel is not told which pages are which', !JSON.stringify(now).includes(idOf(1)));
    clock.advance(100 * SECOND);
    await say({ id: idOf(1) });
    check('one that missed a minute still counts', (await ask()).total === 8);
    clock.advance(100 * SECOND);
    now = await ask();
    check('one that went without a word stops counting', now.total === 1 && now.countries[0].code === 'PT', now);
    check('...though it is still kept for a little', Object.keys(await rows()).length === 8);
    clock.advance(11 * MINUTE);
    check('and is then deleted', (await ask()).total === 0 && !Object.keys(await rows()).length);

    /* ---- the map ------------------------------------------------------------------------ */
    const world = JSON.parse(read('admin/world.json')), { nameOf } = require('../api/admin/_lib/countries.js');
    const codes = Object.keys(world.at);
    check('every country has its place on the globe', codes.length === 249 || codes.length === 250, codes.length);
    check('and is one that can be named', codes.every(code => nameOf(code)) && Object.keys(world.shapes).every(code => world.at[code]), codes.filter(code => !nameOf(code)));
    check('a place is a longitude and a latitude', Object.values(world.at).every(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90));
    check('Portugal is where it is', Math.abs(world.at.PT[0] + 8) < 1 && Math.abs(world.at.PT[1] - 39.7) < 1, world.at.PT);
    const ends = [...Object.values(world.shapes).flat(), ...world.rest].flatMap(ring => { let lon = 0, lat = 0; const out = []; for (let i = 0; i < ring.length; i += 2) out.push([lon += ring[i], lat += ring[i + 1]]); return out; });
    check('the shapes stay on the globe', ends.length > 5000 && ends.every(([lon, lat]) => Math.abs(lon) <= 1800 && Math.abs(lat) <= 900));

    /* ---- what the privacy policy says --------------------------------------------------- */
    check('the privacy policy says so', /That a page is open:[\s\S]*never stored on your device[\s\S]*the country the request came from/.test(read('privacy.html')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
