/* Tests the automatic script-error log: what the page sends (errlog.js),
   what the server keeps (/api/auth/errors, api/_lib/error-log.js) and the
   daily summary. Run: node scripts/test_errlog.js */
'use strict';
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); } }

const tree = {};
const getAt = p => p.split('/').filter(Boolean).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree);
const setAt = (p, v) => { const ks = p.split('/').filter(Boolean); let n = tree; ks.slice(0, -1).forEach(k => { n = n[k] = (n[k] && typeof n[k] === 'object') ? n[k] : {}; }); if (v === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = v; };
const mail = [];
global.fetch = async (url, opts = {}) => {
    if (String(url).startsWith('https://api.resend.com')) { mail.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' }; }
    if (/worldcubeassociation/.test(String(url))) return { ok: true, status: 200, json: async () => [], text: async () => '[]' };
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
    const m = opts.method || 'GET';
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign', RESEND_API_KEY: 'k', MAIL_FROM: 'CubingHQ <hello@example.com>', REPORTS_TO: 'owner@example.com', CRON_SECRET: 'cron' });
const auth = require(path.join(ROOT, 'api/auth/[action].js'));
const L = require(path.join(ROOT, 'api/_lib/error-log.js'));
const E = require(path.join(ROOT, 'errlog.js'));

let ipN = 0;
async function call(url, body, opts) {
    let status = 0, out = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { out = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await auth(Object.assign({ method: 'POST', url, headers: { 'x-forwarded-for': `10.1.0.${++ipN}` }, socket: {}, query: {}, body, [Symbol.asyncIterator]: async function* () { } }, opts || {}), res);
    return { status, body: out };
}

(async () => {
    /* ---- the page side ----------------------------------------------- */
    const env = { origin: 'https://cubinghq.com', location: { pathname: '/timer.html', hash: '#daily' }, lang: 'es', ua: 'Mozilla/5.0 Test' };
    const err = new TypeError('Cannot read properties of undefined (reading \'time\')');
    err.stack = "TypeError: Cannot read properties of undefined (reading 'time')\n    at pbBlock (https://cubinghq.com/timer.js?v=1a2b3c4d:812:19)\n    at https://cdn.jsdelivr.net/npm/x/x.js:1:1";
    const r = E.normalize({ kind: 'error', message: 'Uncaught TypeError: ...', filename: 'https://cubinghq.com/timer.js?v=1a2b3c4d', lineno: 812, colno: 19, error: err }, env);
    check('an error in our file is reported', r && r.src === 'timer.js@1a2b3c4d' && r.line === 812 && /^TypeError: Cannot read/.test(r.msg));
    check('...its stack without the site address or other sites', r && /pbBlock \(timer\.js@1a2b3c4d:812:19\)/.test(r.stack) && !/https?:/.test(r.stack));
    check('...with the page, language and browser', r && r.page === '/timer.html#daily' && r.lang === 'es' && r.ua === 'Mozilla/5.0 Test');
    const rej = E.normalize({ kind: 'rejection', error: err }, env);
    check('a rejected promise takes its file from the stack', rej && rej.kind === 'rejection' && rej.src === 'timer.js@1a2b3c4d' && rej.line === 812);
    check('"Script error." from another site is not ours', E.normalize({ message: 'Script error.', filename: '' }, env) === null);
    check('a browser extension is not ours', E.normalize({ message: 'boom', filename: 'chrome-extension://abc/content.js', lineno: 1 }, env) === null);
    check('another site\'s script is not ours', E.normalize({ message: 'boom', filename: 'https://ads.example.com/x.js', lineno: 1 }, env) === null);
    check('a network hiccup is noise', E.normalize({ kind: 'rejection', error: new TypeError('Failed to fetch') }, env) === null);
    check('the ResizeObserver warning is noise', E.normalize({ message: 'ResizeObserver loop completed with undelivered notifications.', filename: 'https://cubinghq.com/app.js' }, env) === null);
    check('a token in the address bar never leaves', E.pageOf({ pathname: '/index.html', hash: '#reset_token=abc' }) === '/index.html');

    /* ---- the server side ---------------------------------------------- */
    let x = await call('/api/auth/errors', { errors: [r, rej] });
    check('a batch is recorded', x.status === 200 && x.body.logged === 1, JSON.stringify(x.body));
    const keys = Object.keys(getAt('coach/_errors') || {});
    check('the same error twice in a batch is one entry', keys.length === 1);
    const first = getAt(`coach/_errors/${keys[0]}`);
    check('...kept with what is needed to fix it', first.msg === r.msg && first.src === 'timer.js@1a2b3c4d' && first.line === 812 && /pbBlock/.test(first.stack) && first.count === 1 && first.pages[0] === '/timer.html#daily');
    check('...and nothing about the person', !('ip' in first) && !('uid' in first) && !('email' in first));
    await call('/api/auth/errors', { errors: [Object.assign({}, r, { src: 'timer.js@99887766', page: '/timer.html' })] });
    const again = getAt(`coach/_errors/${keys[0]}`);
    check('the same error from a newer version counts on the same entry', Object.keys(getAt('coach/_errors')).length === 1 && again.count === 2 && again.src === 'timer.js@99887766' && again.pages.length === 2);
    x = await call('/api/auth/errors', { errors: [{ msg: 'x', src: 'https://evil.example/x.js', line: 1 }, { msg: '', src: 'app.js' }, 'nonsense', null] });
    check('junk is ignored', x.body.logged === 0 && Object.keys(getAt('coach/_errors')).length === 1);
    x = await call('/api/auth/errors', { errors: [{ msg: 'm'.repeat(2000), src: 'app.js', line: 'abc', stack: 's\n'.repeat(500), page: '/index.html?token=x', lang: 'xx-yy-zz', ua: 'u'.repeat(900) }] });
    const big = Object.values(getAt('coach/_errors')).find(v => v.src === 'app.js');
    check('everything is cut to size', JSON.stringify(x.body) && x.body.logged === 1 && big.msg.length === 300 && big.line === 0 && big.stack.split('\n').length <= 10 && big.pages.length === 0 && big.lang === '' && big.ua.length === 200, JSON.stringify([x.body, big && Object.assign({}, big, { stack: big.stack.length, msg: big.msg.length, ua: big.ua.length })]));
    x = await call('/api/auth/errors', {}, { method: 'GET' });
    check('only POST', x.status === 405);
    let quiet = true;
    for (let i = 0; i < 25; i++) { const y = await call('/api/auth/errors', { errors: [Object.assign({}, r, { msg: 'flood ' + i })] }, { headers: { 'x-forwarded-for': '10.7.7.7' } }); if (y.status !== 200) quiet = false; }
    const flood = Object.values(getAt('coach/_errors')).filter(v => /^flood/.test(v.msg)).length;
    check('one address cannot flood it, and is answered quietly', quiet && flood === 20, flood);
    // A day admits only so many new kinds of error.
    setAt('coach/_errors_meta', { day: new Date().toISOString().slice(0, 10), fresh: L.NEW_PER_DAY });
    x = await call('/api/auth/errors', { errors: [Object.assign({}, r, { msg: 'one too many' })] });
    check('past the day\'s new kinds, new ones wait', x.body.logged === 0);
    x = await call('/api/auth/errors', { errors: [r] });
    check('...while known ones still count', x.body.logged === 1 && getAt(`coach/_errors/${keys[0]}`).count === 3);

    /* ---- the daily summary --------------------------------------------- */
    const now = Date.now();
    const d = L.digest({ a: { msg: 'new one', src: 'app.js', line: 3, count: 7, first: now - 3600e3, last: now - 60e3, pages: ['/index.html'] }, b: { msg: 'old one', src: 'timer.js', line: 9, count: 40, first: now - 9 * 864e5, last: now - 2 * 3600e3 }, c: { msg: 'gone', src: 'x.js', line: 1, count: 1, first: now - 40 * 864e5, last: now - 31 * 864e5 } }, now);
    check('the summary lists the day\'s errors, most frequent first', d.mail && d.mail.text.indexOf('40× old one') < d.mail.text.indexOf('7× new one'));
    check('...says which are new', /\(1 new\)/.test(d.mail.subject) && /new one .*\(new\)/.test(d.mail.text));
    check('...and drops what has not been seen for 30 days', d.drop.length === 1 && d.drop[0] === 'c');
    check('a quiet day sends nothing', L.digest({ c: { msg: 'gone', last: now - 2 * 864e5, first: 0, count: 1 } }, now).mail === null);
    mail.length = 0;
    setAt('coach/_errors/old1', { msg: 'ancient', src: 'a.js', line: 1, count: 1, first: 1, last: 1 });
    x = await call('/api/auth/alerts-cron', null, { method: 'GET', headers: { authorization: 'Bearer cron' }, query: { force: '1' } });
    check('the daily run sends the summary', x.status === 200 && x.body.errors && x.body.errors.mailed === true && mail.some(m => /script error/.test(m.subject) && m.to[0] === 'owner@example.com'), JSON.stringify(x.body));
    check('...and tidies up', !getAt('coach/_errors/old1') && x.body.errors.dropped >= 1);

    /* ---- the pages ------------------------------------------------------ */
    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const at = html.indexOf('<script');
        check(`${page}: errlog.js is the first script`, html.slice(at, at + 60).includes('src="errlog.js?v='));
    }
    check('the privacy policy says what is kept', /Script errors, sent automatically/.test(fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
