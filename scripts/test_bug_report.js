/* Tests "Report a problem": the details the form gathers (bug-report.js)
   and the report itself (/api/auth/report, kind "bug").
   Run: node scripts/test_bug_report.js */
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
    const p = decodeURIComponent(String(url).replace('https://db.example.com/', '').split('.json')[0]);
    const m = opts.method || 'GET';
    if (m === 'PUT') setAt(p, JSON.parse(opts.body));
    if (m === 'PATCH') for (const [k, v] of Object.entries(JSON.parse(opts.body))) setAt(`${p}/${k}`, v);
    const out = m === 'GET' ? getAt(p) : { ok: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(out === undefined ? null : out) };
};
Object.assign(process.env, { FIREBASE_DB_URL: 'https://db.example.com', FIREBASE_DB_SECRET: 'x', AUTH_SIGNING_SECRET: 'sign', RESEND_API_KEY: 'k', MAIL_FROM: 'CubingHQ <hello@example.com>', REPORTS_TO: 'owner@example.com' });
const auth = require(path.join(ROOT, 'api/auth/[action].js'));
const B = require(path.join(ROOT, 'bug-report.js'));

let ipN = 0;
async function call(body, headers) {
    let status = 0, out = null;
    const res = { statusCode: 0, setHeader() { }, end(b) { out = b ? JSON.parse(b) : null; status = this.statusCode; } };
    await auth({ method: 'POST', url: '/api/auth/report', headers: Object.assign({ 'x-forwarded-for': `10.0.0.${++ipN}` }, headers || {}), socket: {}, query: {}, body, [Symbol.asyncIterator]: async function* () { } }, res);
    return { status, body: out };
}

(async () => {
    /* ---- what the form gathers ---------------------------------------- */
    check('Chrome on Windows', B.browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36') === 'Chrome 131 · Windows');
    check('Edge is not called Chrome', B.browserName('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70').startsWith('Edge 131'));
    check('Safari on an iPhone', B.browserName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1') === 'Safari 17 · iPhone');
    check('Firefox on Android', B.browserName('Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0') === 'Firefox 133 · Android');
    check('the page and a plain view', B.pageOf({ pathname: '/index.html', hash: '#records' }) === '/index.html#records');
    check('never a token from the address bar', B.pageOf({ pathname: '/index.html', hash: '#verify_uid=a&verify_token=secret' }) === '/index.html');
    check('...nor a query', B.pageOf({ pathname: '/timer.html', search: '?code=x', hash: '' }) === '/timer.html');
    const c = B.context({ location: { pathname: '/timer.html', hash: '#daily' }, lang: 'es', theme: 'light', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', screen: { width: 1512, height: 982 }, dpr: 2, vw: 1400, vh: 860, online: true, errors: [1, 2, 3, 4, 5, 6, 7].map(i => ({ msg: 'e' + i, src: 'app.js', line: i })) });
    check('screen with its pixel ratio, and the window', c.screen === '1512x982@2' && c.viewport === '1400x860');
    check('the browser in words', c.browser === 'Safari 18 · macOS');
    check('only the last five errors', c.errors.length === 5 && c.errors[0].msg === 'e3');

    /* ---- the report ---------------------------------------------------- */
    const good = { kind: 'bug', reason: 'broken', details: 'The timer froze after a +2.', email: 'ana@example.com', context: c };
    let r = await call(good);
    check('a guest can report a problem', r.status === 200 && r.body.received === true, JSON.stringify(r.body));
    const bugs = Object.values(getAt('coach/_bugs') || {});
    check('...kept where the world cannot read it', bugs.length === 1 && bugs[0].details === good.details && bugs[0].status === 'open');
    check('...with the details the form listed', bugs[0].context.page === '/timer.html#daily' && bugs[0].context.browser === 'Safari 18 · macOS' && bugs[0].context.errors.length === 5);
    const m = mail[mail.length - 1];
    check('...emailed to whoever runs the site', m && m.to[0] === 'owner@example.com' && /CubingHQ problem: broken/.test(m.subject) && /timer froze/.test(m.text));
    check('...and a reply goes to the person who wrote', m && m.reply_to === 'ana@example.com');
    r = await call({ kind: 'bug', reason: 'idea', details: 'A dark green theme please', context: {} });
    check('no email is fine', r.status === 200 && !mail[mail.length - 1].reply_to);
    r = await call({ kind: 'bug', reason: 'broken', details: '' });
    check('saying what happened is required', r.status === 400 && r.body.error.code === 'need_details');
    r = await call({ kind: 'bug', reason: 'meh', details: 'Something odd' });
    check('a kind of problem is required', r.status === 400 && r.body.error.code === 'bad_reason');
    r = await call({ kind: 'bug', reason: 'other', details: 'Something odd', email: 'not an email' });
    check('a wrong email is refused', r.status === 400 && r.body.error.code === 'bad_email');
    r = await call({ kind: 'bug', reason: 'other', details: 'x'.repeat(5000), context: { page: '/index.html?token=abc', ua: 'u'.repeat(900), screen: '<script>', lang: 'xx-yy-zz', errors: Array(40).fill({ msg: 'm', src: 'https://evil/x.js', line: 'a' }) } });
    const last = Object.values(getAt('coach/_bugs')).sort((a, b) => a.at - b.at).pop();
    check('everything is cut to size and checked', r.status === 200 && last.details.length === 2000 && last.context.page === '' && last.context.ua.length === 300 && last.context.screen === '' && last.context.lang === '' && last.context.errors.length === 5 && last.context.errors[0].src === '');
    let limited = false;
    for (let i = 0; i < 8; i++) { const x = await call({ kind: 'bug', reason: 'other', details: 'again and again' }, { 'x-forwarded-for': '10.9.9.9' }); if (x.status === 429) limited = true; }
    check('one address cannot flood it', limited);
    r = await call({ kind: 'chat', reason: 'abuse', target: { name: 'Troll', text: 'rude' } });
    check('reporting people still works as before', r.status === 200);

    /* ---- the pages ------------------------------------------------------ */
    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        check(`${page}: "Report a problem" in the footer`, /id="bug-link" data-bug-report/.test(html));
        check(`${page}: bug-report.js loaded`, /src="bug-report\.js\?v=/.test(html));
    }
    check('the Battle "report a problem" link opens the form too', /data-bug-report data-i18n="battle\.report"/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    for (const k of ['bug.link', 'bug.details', 'bug.ctx', 'bug.thanks', 'bug.failed']) check(`${k} in English and Portuguese`, (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length === 2);
    check('the privacy policy says what a problem report holds', /Report a problem/.test(fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
