/* Tests the legal and consent surface: that the pages exist, that every
   page links to them, that the consent banner is wired everywhere, and
   that the policy does not contradict the code it describes.

   The last of those is the point. The previous privacy policy said, in
   as many words, that there were no accounts, that no password was ever
   asked for, and that solve data "is not transmitted anywhere" — while
   the code had email-and-password accounts and PUT every session to a
   public database on every save. A policy that describes a different
   product than the one shipped is worse than no policy: it is a written
   record of a claim the code disproves.

   So these checks are deliberately cross-cutting. They read app.js and
   timer.js as well as the HTML, and fail when the two drift apart.

   Run: node scripts/test_legal_pages.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
const ok = (label, cond, extra) => check(label, !!cond, extra);

/* Every page a visitor can land on. The guides are included because a
   search engine sends people straight to them, and a cookie banner that
   only appears on the home page is a cookie banner that does not work. */
const PAGES = ['index.html', 'timer.html', 'about.html', 'contact.html',
    'privacy.html', 'terms.html', 'cookies.html', 'refunds.html']
    .concat(...['guides', 'algorithms'].map(dir => fs.readdirSync(path.join(ROOT, dir))
        .filter(f => f.endsWith('.html')).map(f => dir + '/' + f)));

/* ---- the pages exist --------------------------------------------- */

for (const page of ['privacy.html', 'terms.html', 'cookies.html', 'refunds.html']) {
    ok(`${page} exists`, fs.existsSync(path.join(ROOT, page)));
}

/* ---- consent is wired on every page ------------------------------ */

for (const page of PAGES) {
    const html = read(page);
    ok(`${page} loads consent.js`, /<script src="\/?consent\.js\?v=[0-9a-f]+"><\/script>/.test(html));

    // analytics.js establishes the Consent Mode defaults consent.js later
    // updates. Loading them the other way round means the update lands
    // before the defaults and is overwritten by them.
    const a = html.indexOf('analytics.js');
    const c = html.indexOf('consent.js');
    check(`${page} loads analytics.js before consent.js`, a !== -1 && c !== -1 && a < c);

    ok(`${page} links the cookie policy`, html.includes('cookies.html'));
    ok(`${page} offers a way to reopen the cookie choice`,
        html.includes('CubingConsent.reopen'));
    ok(`${page} links the privacy policy`, html.includes('privacy.html'));
}

/* ---- nothing is granted before an answer ------------------------- */

// The banner tells everyone "nothing is set until you choose". That
// sentence is only true if the Consent Mode defaults deny for everyone,
// which they did not always do — they used to grant outside the EEA.
const analytics = read('analytics.js');
const defaults = [...analytics.matchAll(/gtag\('consent',\s*'default',\s*\{([\s\S]*?)\}\)/g)]
    .map(m => m[1]);
check(`analytics.js declares exactly one set of defaults (${defaults.length})`,
    defaults.length === 1);
ok('no storage type is granted by default',
    defaults.every(block => !/:\s*'granted'/.test(block)),
    defaults.find(b => /granted/.test(b)));
ok('the defaults land before any tag reads them',
    analytics.indexOf("'consent', 'default'") < analytics.indexOf('googletagmanager.com'));
ok('a CMP is given time to answer before the first pageview',
    /wait_for_update/.test(analytics));

/* ---- the consent banner's own promises --------------------------- */

const consent = read('consent.js');
ok('consent.js grants nothing before an answer',
    !/consent',\s*'update'[\s\S]{0,200}granted'\s*,?\s*\n?\s*\}\)\s*;?\s*\n?\s*\}\s*\n?\s*start/.test(consent));
ok('consent.js offers reject as its own button', consent.includes('cc-reject'));
ok('consent.js gives accept and reject the same button class',
    (consent.match(/cc-btn--primary" id="cc-(accept|reject)/g) || []).length === 2);
ok('consent.js stands down for a certified CMP', consent.includes('__tcfapi'));
ok('consent.js re-applies a stored answer on later pages',
    /if \(stored\) apply\(stored\)/.test(consent));
ok('consent.js records when consent was given', consent.includes('at: Date.now()'));

// Escape must not count as agreement.
const escapeBlock = consent.slice(consent.indexOf("e.key === 'Escape'"));
ok('consent.js treats Escape as walking away, not accepting',
    escapeBlock.slice(0, 120).includes('hide()'));

/* ---- the policy matches the code --------------------------------- */

const timer = read('timer.js');
const privacy = read('privacy.html');

// The removed upload. If it ever comes back, the policy's "not uploaded"
// becomes false again, so the test guards the sentence and the code.
ok('timer.js no longer uploads sessions to the database',
    !timer.includes('firebaseio.com'));
ok('privacy.html says solve data stays on the device',
    /stored <strong>in your browser<\/strong>/.test(privacy));
ok('privacy.html owns up to the period when it did not',
    privacy.includes('A change from earlier versions of this policy'));

// Accounts exist, so the policy has to say so.
const accounts = read('api/_lib/accounts.js');
ok('the code really does store a password hash', accounts.includes('hashPassword'));
ok('privacy.html discloses password hashing', /scrypt/.test(privacy));
ok('privacy.html no longer claims there are no accounts',
    !/we never ask for a password/i.test(privacy));

ok('privacy.html names the email provider', privacy.includes('Resend'));

// Rights and the supervisory authority.
ok('privacy.html names the supervisory authority', privacy.includes('CNPD'));
ok('privacy.html gives a lawful basis for each purpose', privacy.includes('Legal basis'));
ok('privacy.html covers international transfers',
    privacy.includes('Standard Contractual Clauses'));
ok('privacy.html states the age threshold', /\b13\b/.test(privacy));

/* ---- the cookie policy lists what is actually stored -------------- */

const cookies = read('cookies.html');
// Every localStorage key the site really writes should be accounted for.
const KEYS = ['sc-theme', 'sc-accent', 'chq_lang', 'chq_auth_token', 'wca_access_token',
    'cstimer_data_v2', 'sc-history', 'sc-sim-state', 'sor-people', 'sc-consent',
    'battle_uid', 'chq_news_country'];
for (const key of KEYS) {
    ok(`cookies.html lists ${key}`, cookies.includes(key));
}
ok('cookies.html separates consent-free from consent-required storage',
    cookies.includes('Strictly necessary') && cookies.includes('only with your consent'));

/* ---- forms ask before they collect -------------------------------- */

const index = read('index.html');
ok('sign-up asks you to accept the terms', index.includes('auth-accept-terms'));
ok('sign-up asks you to confirm your age', index.includes('auth-confirm-age'));
const app = read('app.js');
ok('sign-up refuses to submit without both', app.includes('auth.needTerms') && app.includes('auth.needAge'));
ok('neither box ships pre-ticked',
    !/id="auth-accept-terms"[^>]*checked/.test(index) && !/id="auth-confirm-age"[^>]*checked/.test(index));

const contact = read('contact.html');
ok('the contact form carries a notice', contact.includes('page-form-notice'));
ok('the contact form asks for acknowledgement', contact.includes('cf-consent'));
check('the notice sits above the submit button',
    contact.indexOf('page-form-notice') < contact.indexOf('id="cf-submit"'));

// The AI Coach was retired: nothing sends solves or video to a model
// provider any more, so the policies must not say anything does.
const privacyNow = read('privacy.html');
ok('privacy.html no longer lists AI providers as processors',
    !/Google Gemini<\/td>|Anthropic \/ OpenRouter/.test(privacyNow));
ok('privacy.html says the AI Coach is retired', privacyNow.includes('The AI Coach (retired)'));
ok('terms.html has no AI Coach section', !/<h2>\d+\. The AI Coach<\/h2>/.test(read('terms.html')));

/* ---- advertising claims match the advertising -------------------- */

// The pages used to contradict themselves: one line of the privacy policy
// said "we use Google AdSense", another that the site was in no advertising
// programme. They now say what the code does: AdSense is the advertising,
// and its code is on the pages listed here and nowhere else. The wording
// says ads "may appear", so it holds both while Google reviews the site and
// after. No page may say again that ads are not running.
const AD_CODE = 'pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
const HAS_ADS = PAGES.filter(p => p === 'index.html' || p === 'about.html' || /^(guides|algorithms)\//.test(p));
for (const page of PAGES) {
    const html = read(page);
    const want = HAS_ADS.includes(page);
    check(`${page} ${want ? 'carries' : 'does not carry'} the ad code`, html.includes(AD_CODE) === want);
    ok(`${page} keeps the AdSense verification tag`, html.includes('<meta name="google-adsense-account"'));
}
const NO_ADS = /no advertising is (being shown|running)|not running yet|not part of an\s+advertising programme|if it is ever switched on|no ads run here/i;
for (const page of ['privacy.html', 'cookies.html', 'terms.html', 'about.html', 'consent.js', 'i18n.js']) {
    const hit = read(page).match(NO_ADS);
    check(`${page} does not say advertising is off`, !hit, hit && hit[0]);
}
ok('privacy.html says who the advertising is and where it may appear',
    /uses <strong>Google AdSense<\/strong> for advertising[\s\S]*ads may appear there/.test(read('privacy.html')));
ok('privacy.html says Google scripts load before the answer, without cookies',
    /Google's scripts load with the page, with their cookies switched off/.test(read('privacy.html')));
ok('a yes given while the banner said "no ads" is asked again', /var POLICY_VERSION = 2;/.test(consent));

/* ---- one address for every page ---------------------------------- */

// The domain sends everything to www. A canonical without it points at an
// address that redirects back, which is a contradiction for a search engine.
const HOST = 'https://www.cubinghq.online/';
const urlOf = (p) => HOST + p.replace(/(^|\/)index\.html$/, '$1');
for (const page of PAGES) {
    const canon = (read(page).match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    check(`${page} is canonical at its real address`, canon === urlOf(page), canon);
}
const locs = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).sort();
const published = PAGES.filter(p => p !== 'refunds.html');
check('the sitemap lists every published page, and only those',
    JSON.stringify(locs) === JSON.stringify(published.map(urlOf).sort()), locs.join(' '));
ok('robots.txt points at the sitemap there', read('robots.txt').includes(`Sitemap: ${HOST}sitemap.xml`));

/* ---- what is not the site is not published ----------------------- */

const ignored = read('.vercelignore').split('\n').map(l => l.trim());
for (const p of ['docs/', 'fin2/', 'navshots/', 'scripts/', 'content/', 'CHANGELOG.md', 'CONTRIBUTING.md', 'refunds.html']) {
    ok(`${p} is not deployed`, ignored.includes(p));
}
// A refund policy with nothing for sale is a page about a product that does
// not exist. The file is kept for when there is one.
for (const page of published) ok(`${page} does not link the refund policy`, !/href="\/?refunds\.html"/.test(read(page)));
ok('the old refunds address goes to the terms', (JSON.parse(read('vercel.json')).redirects || [])
    .some(r => r.source === '/refunds.html' && r.destination === '/terms.html'));

// The ad cookies are documented and advertising is its own choice.
ok('the ad cookies are documented',
    ['__gads', 'IDE', 'NID'].every(c => read('cookies.html').includes(c)));
ok('advertising is still a consent category', consent.includes('cc-ads'));

// The banner is the one thing every visitor has to read, so it is translated
// wherever the page carries a translator at all.
const i18n = read('i18n.js');
for (const key of ['cc.title', 'cc.body', 'cc.acceptAll', 'cc.rejectAll',
                   'cc.cat.necessary', 'cc.cat.analytics', 'cc.cat.ads']) {
    const uses = (i18n.match(new RegExp("'" + key.replace(/\./g, '\\.') + "':", 'g')) || []).length;
    check(`${key} is defined in both languages (${uses})`, uses === 2);
}
ok('the banner re-renders when the language changes',
    consent.includes("'app-language-changed'"));

/* ---- claims we cannot stand behind ------------------------------- */

ok('no "most popular" badge on a plan nobody has bought', !index.includes('MOST POPULAR'));
ok('no uncomputed "save 25%"', !index.includes('Save 25%'));
ok('no "the ultimate" in the social preview', !/content="The ultimate/.test(index));
const about = read('about.html');
ok('about.html no longer claims there is no account to create',
    !about.includes('no account to create'));
ok('about.html publishes operator details', about.includes('id="legal"'));
ok('about.html names the supervisory authority', about.includes('CNPD'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
