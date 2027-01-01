/* Tests the list of accounts: that it has everybody, in order, with the
   right counts, and above all what it does not have.

   Run: node scripts/test_admin_accounts.js */
'use strict';

const { fresh, call, signIn, db, claude, codeIn, tell, tokenFor } = require('./admin_fakes.js');
const rtdb = require('../api/_lib/rtdb.js');
const accounts = require('../api/_lib/accounts.js');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); }
}
console.error = ((log) => (...args) => (/^\[(admin|api|rtdb)\]/.test(String(args[0])) ? undefined : log(...args)))(console.error);

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => Date.now() - days * DAY;
let cookie;
const get = () => call('accounts', { method: 'GET', cookie });
async function only(people) {
    fresh();
    cookie = await signIn();
    await rtdb.set('accounts', people);
}

(async () => {
    /* ---- what stays on the server ------------------------------------------------ */
    await only({});
    const made = await accounts.create({ email: 'joana.silva@example.test', password: 'uma password da Joana', name: 'Joana' });
    await accounts.requestPasswordReset('joana.silva@example.test');
    await accounts.startEmailVerification(made.uid);
    await accounts.linkWca({ uid: made.uid, wcaId: '2016SILV01', wcaName: 'Joana Nome Verdadeiro', wcaAccountId: 98765 });
    await accounts.setAvatar(made.uid, 'data:image/png;base64,AAAA');
    await rtdb.patch(`accounts/${made.uid}`, { outgoing_requests: { acct_amigo: { name: 'Amigo' } }, blocked: { acct_mau: { name: 'Mau' } }, group_ids: { grupo1: true }, somethingNew: 'ainda por inventar' });
    const record = await rtdb.get(`accounts/${made.uid}`);
    check('the record has all of it, so there is something to leave out', ['email', 'password', 'resetToken', 'emailVerify', 'wcaName', 'wcaAccountId', 'avatar', 'blocked', 'somethingNew'].every(key => record[key]), Object.keys(record));
    let r = await get();
    check('an account is six things and no more', r.status === 200 && r.body.accounts.length === 1 && Object.keys(r.body.accounts[0]).sort().join() === 'by,confirmed,created,entered,name,wca', r.body);
    const [a] = r.body.accounts;
    check('the right ones', a.name === 'Joana' && a.by === 'email' && a.wca === true && a.confirmed === false && a.created === record.createdAt && a.entered === record.lastLoginAt, a);
    for (const [what, secret] of Object.entries({
        'the address': 'joana.silva', 'where it is': 'example.test', 'the hash': 'scrypt', 'the picture': 'base64', 'the WCA ID': '2016SILV01', 'the WCA name': 'Verdadeiro', 'the WCA account': '98765',
        'the id, which is made from the address': made.uid, 'its friends': 'migo', 'whom it blocked': 'Mau', 'its groups': 'grupo1', 'the way to a new password': record.resetToken.hash, 'the way to confirm': record.emailVerify.hash, 'what is added to it one day': 'inventar',
    })) check(`${what} is not in the answer`, !r.text.includes(secret));

    /* ---- names that are an address --------------------------------------------------- */
    const names = async (people) => {
        await only(Object.fromEntries(people.map(([name, email, nameOk]) => ({ name, email, nameOk })).map((who, i) => [`acct_${i}`, { ...who, createdAt: ago(i + 1) }])));
        return (await get()).body.accounts.map(x => x.name);
    };
    check('a name made from the address is not shown', (await names([['rui.costa', 'rui.costa@example.test'], ['Rui.Costa', 'rui.costa@example.test'], [' rui.costa ', 'rui.costa@example.test']])).every(n => n === null));
    check('nor cut short, as signing up cuts it', (await names([['a'.repeat(40), `${'a'.repeat(60)}@example.test`]]))[0] === null);
    check('nor an address in place of a name', (await names([['rui@other.test', 'rui.costa@example.test'], ['eu: rui@other.test', 'x@example.test']])).every(n => n === null));
    check('one that was chosen is', (await names([['Rui', 'rui.costa@example.test'], ['<b>Rui</b>', 'x@example.test']])).join() === 'Rui,<b>Rui</b>');
    check('and nothing is not a name', (await names([['', 'x@example.test'], [undefined, 'y@example.test'], [7, 'z@example.test']])).every(n => n === null));
    check('one typed by the person is theirs to show, even so', (await names([['rui', 'rui@example.test', true]])).join() === 'rui');
    await only({});
    await accounts.create({ email: 'sem.nome@example.test', password: 'uma password qualquer' });
    r = await get();
    check('signing up without a name is having chosen none', (await rtdb.get('accounts'))[accounts.uidFor('sem.nome@example.test')].name === 'Cuber' && r.body.accounts[0].name === null && !r.text.includes('sem.nome'), r.body.accounts);

    /* ---- every kind --------------------------------------------------------------------- */
    await only({
        acct_old: { name: 'Antiga', email: 'a@example.test', password: 'scrypt$x', createdAt: ago(300), lastLoginAt: ago(2) },
        acct_new: { name: 'Nova', email: 'b@example.test', password: 'scrypt$x', emailVerified: false, createdAt: ago(1), lastLoginAt: ago(1) },
        wca_2019OLDE01: { name: 'Da WCA', wcaId: '2019OLDE01', provisional: true, createdAt: ago(40), lastLoginAt: ago(40) },
        acct_bits: { group_ids: { g: true } },
    });
    r = await get();
    const by = Object.fromEntries(r.body.accounts.map(x => [x.name, x]));
    check('the newest first, and those without a date at the end', r.body.accounts.map(x => x.name).join() === 'Nova,Da WCA,Antiga,', r.body.accounts);
    check('from before addresses were confirmed counts as confirmed', by.Antiga.confirmed === true && by.Nova.confirmed === false);
    check('made with the WCA: no address to confirm, and no last time to tell', by['Da WCA'].by === 'wca' && by['Da WCA'].wca && by['Da WCA'].confirmed && by['Da WCA'].entered === null);
    check('its id is its WCA ID, and stays too', !r.text.includes('2019OLDE01'));
    check('what is left of one is not a failure', by.null.created === null && by.null.entered === null && by.null.wca === false);

    /* ---- the counts ------------------------------------------------------------------------- */
    const noon = (days) => Date.parse(`${new Date(ago(days)).toISOString().slice(0, 10)}T12:00:00Z`);
    await only(Object.fromEntries([0, 0, 1, 29, 30, 59, 60].map((days, i) => [`acct_${i}`, { name: `N${i}`, email: 'x@example.test', createdAt: noon(days) }])));
    r = await get();
    check('thirty days, ending today', r.body.dates.length === 30 && r.body.dates[29] === new Date(Date.now()).toISOString().slice(0, 10) && new Set(r.body.dates).size === 30, r.body.dates);
    check('each new account on its day', r.body.created[29] === 2 && r.body.created[28] === 1 && r.body.created[0] === 1 && r.body.created.reduce((x, y) => x + y) === 4, r.body.created);
    check('and the thirty before them', r.body.before === 2, r.body.before);

    /* ---- many -------------------------------------------------------------------------------------- */
    for (const n of [0, 1, 49, 50, 51, 100, 101, 237]) {
        await only(Object.fromEntries(Array.from({ length: n }, (_, i) => [`acct_${String(i * 7919 % 100000).padStart(5, '0')}`, { name: `N${i}`, email: 'x@example.test', createdAt: ago(i + 1) }])));
        r = await get();
        check(`${n} accounts are ${n}, each once and in order`, r.status === 200 && !r.body.partial && r.body.accounts.map(x => x.name).join() === Array.from({ length: n }, (_, i) => `N${i}`).join(), r.body.accounts && r.body.accounts.length);
    }
    await only(Object.fromEntries(Array.from({ length: 5120 }, (_, i) => [`acct_${String(i).padStart(5, '0')}`, { name: `N${i}`, email: 'x@example.test', createdAt: ago(1) }])));
    r = await get();
    check('with too many it says it is not all of them', r.body.partial === true && r.body.accounts.length === 5000, r.body.accounts.length);

    /* ---- who can ask ------------------------------------------------------------------------------- */
    await only({ acct_x: { name: 'Xana', email: 'x@example.test', createdAt: ago(1) } });
    for (const [what, more] of [['nobody', { cookie: undefined }], ['somebody signed in on the site', { cookie: undefined, token: tokenFor('acct_x') }], ['the owner without the password', { cookie: undefined, token: tokenFor('acct_owner') }]]) {
        r = await call('accounts', { method: 'GET', ...more });
        check(`${what} gets a 401 and no names`, r.status === 401 && !r.text.includes('Xana'), r.body);
    }
    await call('run-start', { cookie, body: { agent: 'bugs', area: 'timer', key: crypto.randomUUID() } });
    const { text } = claude.sessions[0], code = codeIn(text);
    check('an agent is not told of them', !text.includes('Xana') && !(await tell(code, { step: 'x' })).text.includes('Xana'));
    r = await call('accounts', { method: 'GET', headers: { authorization: `Bearer ${code}` } });
    check('and its code does not open the list', r.status === 401);
    db.before = (method, at) => { if (/^\/accounts/.test(at)) throw new Error('down'); };
    r = await get();
    db.before = null;
    check('a database that does not answer is said in words', r.status === 503 && r.body.error.code === 'storage', r.body);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
