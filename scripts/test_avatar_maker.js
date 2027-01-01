/* Tests the avatar maker (avatar-maker.js): the pieces and the drawing,
   its texts in every language, its place in the account panel, and a new
   picture reaching the copies friends and groups keep
   (api/auth/_avatar.js, api/_lib/account-data.js).

   Run: node scripts/test_avatar_maker.js */
'use strict';
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }

const A = require(path.join(ROOT, 'avatar-maker.js'));

/* ---- the pieces --------------------------------------------------- */
const count = g => A.idsOf(g).length;
check('six of each, and no accessory as a seventh', ['cube', 'eyes', 'mouth', 'background'].every(g => count(g) === 6) && count('accessory') === 7);
const first = A.valid(null);
const drawings = A.GROUPS.flatMap(g => A.idsOf(g).map(id => A.draw(Object.assign({}, first, { [g]: id }))));
check('every piece changes the drawing', new Set(drawings).size === drawings.length - (A.GROUPS.length - 1), new Set(drawings).size);
const choices = A.GROUPS.flatMap(g => A.idsOf(g).map(id => A.drawChoice(first, g, id)));
check('every button shows something different', new Set(choices).size === choices.length);
const balanced = svg => { const open = []; for (const [, end, tag, self] of svg.matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>/g)) { if (self) continue; if (!end) open.push(tag); else if (open.pop() !== tag) return false; } return !open.length; };
check('each drawing is whole', drawings.concat(choices).every(s => s.startsWith('<svg ') && balanced(s) && !/undefined|NaN/.test(s)));
// An image from SVG has no size of its own in some browsers, and no id can clash between the many on the page.
check('with a size, no ids and nothing from outside', drawings.every(s => /width="256" height="256"/.test(s) && !/ id=|href|<script|url\(/.test(s)));

/* ---- choices read back -------------------------------------------- */
const odd = A.valid({ cube: '"><script>', eyes: 'stars', mouth: 'constructor', accessory: 7 });
check('a piece that does not exist becomes the first one', odd.cube === 'green' && odd.eyes === 'stars' && odd.mouth === 'smile' && odd.accessory === 'none' && odd.background === 'mint', JSON.stringify(odd));
check('and is never drawn', !A.draw({ cube: '"><script>' }).includes('script'));
check('random never repeats the one on show', [0, 0.5, 0.999].every((n) => { const a = A.random(null, () => n), b = A.random(a, () => n); return A.GROUPS.some(g => a[g] !== b[g]) && A.draw(b); }));

/* ---- the texts ----------------------------------------------------- */
const dicts = {};
const page = { AppI18N: { addDict: (code, strings) => { dicts[code] = strings; } } };
page.window = page;
vm.createContext(page);
for (const f of ['i18n-es.js', 'i18n-pl.js', 'i18n-pt-br.js']) vm.runInContext(read(f), page);
const source = read('i18n.js');
const keys = A.GROUPS.flatMap(g => [`avm.${g}`].concat(A.idsOf(g).map(id => `avm.${g}.${id}`))).concat(['avm.open', 'avm.title', 'avm.random', 'avm.saving', 'avm.saved', 'avm.failed']);
check('every text in English and Portuguese', keys.every(k => source.split(`'${k}':`).length === 3), keys.filter(k => source.split(`'${k}':`).length !== 3).join());
for (const code of ['es', 'pl']) check(`every text in ${code}`, keys.every(k => dicts[code][k]), keys.filter(k => !dicts[code][k]).join());
check('Brazilian Portuguese where it differs', dicts['pt-BR']['avm.accessory.headphones'] === 'Fones de ouvido');

/* ---- its place in the page ----------------------------------------- */
const html = read('index.html'), app = read('app.js');
check('a button next to the photo ones', /id="account-avatar-btn"[^\n]*\n\s*<button id="account-avatar-make"/.test(html));
check('the script is loaded', /src="avatar-maker\.js\?v=/.test(html));
check('Tab stays in its dialog', /DIALOG_IDS = \[[^\]]*'#avatar-modal'/.test(app));
check('what it keeps on the device is in the cookie policy', read('cookies.html').includes(A.KEY));
check('and goes with the account', new RegExp(`SIGN_IN_KEYS = [^;]*'${A.KEY}'`).test(read('account-tools.js')));

/* ---- the copies other people see ----------------------------------- */
const tree = {};
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
let broken = false;
global.fetch = async (url, opts = {}) => {
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
    const m = opts.method || 'GET';
    if (broken && m !== 'GET' && !p.startsWith('accounts/')) return { ok: false, status: 500, text: async () => '' };
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'POST') { setAt(`${p}/new1`, JSON.parse(opts.body)); return { ok: true, status: 200, text: async () => '{"name":"new1"}' }; }
    if (m === 'DELETE') setAt(p, null);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign' });
const auth = require(path.join(ROOT, 'api/auth/[action].js'));
const social = require(path.join(ROOT, 'api/_lib/social.js'));
const session = require(path.join(ROOT, 'api/_lib/session.js'));
const accounts = require(path.join(ROOT, 'api/_lib/accounts.js'));
async function send(who, avatar) {
    let body = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { body = b ? JSON.parse(b) : null; } };
    await auth({ method: 'POST', url: '/api/auth/avatar', headers: { authorization: `Bearer ${session.issue(who)}` }, socket: {}, query: {}, body: { avatar } }, res);
    return { status: res.statusCode, body };
}
const jpeg = n => 'data:image/jpeg;base64,' + Buffer.from([0xFF, 0xD8, 0xFF, n]).toString('base64');

(async () => {
    const [ana, bruno, carla, duda] = await Promise.all(['Ana', 'Bruno', 'Carla', 'Duda'].map(name => accounts.create({ email: `${name}@example.com`.toLowerCase(), password: 'a good password', name })));
    setAt(`accounts/${ana.uid}/avatar`, jpeg(1));
    await social.sendRequest(ana, 'bruno@example.com');
    await social.acceptRequest(bruno, ana.uid);
    await social.sendRequest(ana, 'carla@example.com');
    await social.sendRequest(duda, 'ana@example.com');
    const { groupId } = await social.createGroup(bruno, 'Cubers', [ana.uid]);
    const seen = async () => [
        (await social.listFriends(bruno)).friends[0].avatar,
        (await social.listFriends(carla)).incoming[0].avatar,
        (await social.listFriends(duda)).outgoing[0].avatar,
        (await social.getGroup(bruno, groupId)).members[ana.uid].avatar,
    ];
    check('others start with the picture of that day', (await seen()).every(a => a === jpeg(1)), JSON.stringify(await seen()));

    let r = await send(ana, jpeg(2));
    check('a new picture is saved', r.status === 200 && r.body.user.avatar === jpeg(2), r.status);
    check('a friend, both kinds of request and a group show it', (await seen()).every(a => a === jpeg(2)), JSON.stringify(await seen()));
    check('and the rest of the copy is as it was', (await social.listFriends(bruno)).friends[0].name === 'Ana' && getAt(`friends/${bruno.uid}/${ana.uid}/since`) > 0);

    // The other side is gone: a picture alone must not bring it back.
    setAt(`friends/${bruno.uid}/${ana.uid}`, null);
    await send(ana, jpeg(3));
    check('a friendship that ended stays ended', getAt(`friends/${bruno.uid}/${ana.uid}`) === undefined);

    r = await send(ana, null);
    check('taking it down takes the copies down', r.status === 200 && getAt(`friend_requests/${carla.uid}/${ana.uid}/from/avatar`) === undefined && getAt(`groups/${groupId}/members/${ana.uid}/avatar`) === undefined);

    broken = true;
    const error = console.error; console.error = () => { };
    r = await send(ana, jpeg(4));
    console.error = error;
    check('copies that could not be written are not called saved', r.status === 503 && r.body.error.code === 'storage', r.status);

    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
