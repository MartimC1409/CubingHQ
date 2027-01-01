/* ============================================================
   Admin panel — what AdSense and Search Console say of the site
   ------------------------------------------------------------
   Each of the two answers on its own, for the last whole `days`, next to
   as many before them. Neither sends the days with nothing in them, so
   they are put back here as zeros.

   Only the site's own account and property: when this Google account sees
   others, it says so instead of showing the numbers of something else.
   ============================================================ */
'use strict';

const { refuse } = require('./guard.js');
const { ask } = require('./google.js');
const { countryName } = require('./countries.js');

const PERIODS = [7, 28, 90];
// The one in ads.txt.
const PUBLISHER = 'pub-1447384831345579';
// The whole domain first: it counts every address the others leave out.
const PROPERTIES = ['sc-domain:thecubinghq.com', 'https://www.thecubinghq.com/', 'https://thecubinghq.com/'];
// Where Google's own days begin and end.
const PACIFIC = 'America/Los_Angeles';
const DAY = 24 * 60 * 60 * 1000;
const TOP = 10;

/** Dates are text, YYYY-MM-DD, so that no time zone moves them. */
function todayIn(zone) {
    const format = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
    try { return format(zone); } catch (err) { return format(PACIFIC); }
}
const move = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
/** The `days` dates that end at `last`. */
const until = (last, days) => Array.from({ length: days }, (_, i) => move(last, i - days + 1));
const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] || 0), 0);

/* ---- AdSense -------------------------------------------------------------------- */

const METRICS = { earnings: 'ESTIMATED_EARNINGS', views: 'PAGE_VIEWS', impressions: 'IMPRESSIONS', clicks: 'CLICKS' };
/** An alert is a little page; what is shown of it is its words. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const words = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, name) => ENTITIES[name]).replace(/\s+/g, ' ').trim();

async function adsense(days, row) {
    const { accounts } = await ask('adsense', row, '/v2/accounts?pageSize=50');
    const account = (accounts || []).find(a => a.name === `accounts/${PUBLISHER}`);
    if (!account) throw refuse(409, 'google_other', `Esta conta Google não tem acesso à conta do AdSense do site (${PUBLISHER}).`);

    async function report(from, to, dimension, limit) {
        const query = new URLSearchParams({ dateRange: 'CUSTOM', reportingTimeZone: 'ACCOUNT_TIME_ZONE', languageCode: 'pt-PT', dimensions: dimension });
        for (const [name, date] of [['startDate', from], ['endDate', to]]) date.split('-').forEach((part, i) => query.set(`${name}.${['year', 'month', 'day'][i]}`, String(Number(part))));
        for (const metric of Object.values(METRICS)) query.append('metrics', metric);
        if (limit) { query.set('limit', String(limit)); query.append('orderBy', '-ESTIMATED_EARNINGS'); query.append('orderBy', '-PAGE_VIEWS'); }
        const { headers = [], rows = [] } = await ask('adsense', row, `/v2/${account.name}/reports:generate?${query}`);
        const column = (name) => headers.findIndex(h => h.name === name);
        return {
            currency: (headers[column(METRICS.earnings)] || {}).currencyCode || null,
            rows: rows.map(({ cells }) => ({ name: cells[column(dimension)].value || '', ...Object.fromEntries(Object.entries(METRICS).map(([key, name]) => [key, Number((cells[column(name)] || {}).value) || 0])) })),
        };
    }

    const today = todayIn((account.timeZone || {}).id || PACIFIC), yesterday = move(today, -1);
    const dates = until(yesterday, days), earlier = until(move(yesterday, -days), days);
    const month = today.slice(0, 7), monthBefore = move(`${month}-01`, -1).slice(0, 7);
    const first = [`${monthBefore}-01`, earlier[0]].sort()[0];
    const [daily, pages, countries, devices, payments, alerts, sites] = await Promise.all([
        report(first, today, 'DATE'), ...['PAGE_URL', 'COUNTRY_NAME', 'PLATFORM_TYPE_NAME'].map(dimension => report(dates[0], yesterday, dimension, TOP)),
        ...['payments', 'alerts?languageCode=pt-PT', 'sites?pageSize=50'].map(what => ask('adsense', row, `/v2/${account.name}/${what}`)),
    ]);
    const on = new Map(daily.rows.map(r => [r.name, r]));
    const some = (list) => { const rows = list.map(date => on.get(date) || {}); return Object.fromEntries(Object.keys(METRICS).map(key => [key, sum(rows, key)])); };
    const earnedIn = (prefix) => sum(daily.rows.filter(r => r.name.startsWith(prefix)), 'earnings');
    const paid = (payments.payments || []).filter(p => p.date && /\/\d{4}-\d\d-\d\d$/.test(p.name)).map(p => ({ amount: p.amount, date: p.name.slice(-10) })).sort((a, b) => (a.date < b.date ? 1 : -1));
    const unpaid = (payments.payments || []).find(p => p.name.endsWith('/payments/unpaid'));
    return {
        currency: daily.currency || 'EUR', dates, earnings: dates.map(date => (on.get(date) || {}).earnings || 0), views: dates.map(date => (on.get(date) || {}).views || 0),
        now: some(dates), before: some(earlier), today: some([today]).earnings, yesterday: some([yesterday]).earnings, month: earnedIn(month), monthBefore: earnedIn(monthBefore),
        unpaid: unpaid ? unpaid.amount : null, paid: paid[0] || null,
        alerts: (alerts.alerts || []).map(a => ({ severity: a.severity, text: words(a.message) })),
        sites: (sites.sites || []).map(s => ({ domain: s.domain, state: s.state })),
        pages: pages.rows, countries: countries.rows, devices: devices.rows,
    };
}

/* ---- Search Console ----------------------------------------------------------------- */

// What is counted today is only settled two or three days from now, and
// that is the last day this asks about: half a day would look like a fall.
const SETTLES = 3;
const DEVICES = { DESKTOP: 'Computador', MOBILE: 'Telemóvel', TABLET: 'Tablet' };

async function search(days, row) {
    const { siteEntry } = await ask('search', row, '/webmasters/v3/sites');
    const mine = (siteEntry || []).filter(s => !/unverified/i.test(s.permissionLevel)).map(s => s.siteUrl);
    const property = PROPERTIES.find(p => mine.includes(p));
    if (!property) throw refuse(409, 'google_other', 'Esta conta Google não tem acesso ao thecubinghq.com no Search Console.');
    const site = `/webmasters/v3/sites/${encodeURIComponent(property)}`;
    const count = async (from, to, dimension, rowLimit) => ((await ask('search', row, `${site}/searchAnalytics/query`, { startDate: from, endDate: to, dimensions: [dimension], rowLimit })).rows || [])
        .map(({ keys, clicks, impressions, ctr, position }) => ({ name: keys[0], clicks, impressions, ctr, position }));

    const today = todayIn(PACIFIC);
    const daily = await count(move(today, -2 * days - SETTLES), today, 'date', 1000);
    const last = [move(today, -SETTLES), ...daily.map(r => r.name)].sort().pop();
    const dates = until(last, days), earlier = until(move(last, -days), days);
    const [queries, pages, countries, devices, maps] = await Promise.all([...['query', 'page', 'country', 'device'].map(dimension => count(dates[0], last, dimension, TOP)), ask('search', row, `${site}/sitemaps`)]);
    const on = new Map(daily.map(r => [r.name, r]));
    const some = (list) => {
        const rows = list.map(date => on.get(date)).filter(Boolean), clicks = sum(rows, 'clicks'), impressions = sum(rows, 'impressions');
        // A day with more people in it weighs more in the position, which is how Google does it.
        return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position: impressions ? rows.reduce((total, r) => total + r.position * r.impressions, 0) / impressions : null };
    };
    return {
        property, dates, clicks: dates.map(date => (on.get(date) || {}).clicks || 0), impressions: dates.map(date => (on.get(date) || {}).impressions || 0),
        now: some(dates), before: some(earlier), queries, pages,
        countries: countries.map(r => ({ ...r, name: countryName(r.name) })), devices: devices.map(r => ({ ...r, name: DEVICES[String(r.name).toUpperCase()] || 'Outro' })),
        sitemaps: (maps.sitemap || []).map(m => ({ path: m.path, read: Date.parse(m.lastDownloaded) || null, pending: m.isPending === true, errors: Number(m.errors) || 0, warnings: Number(m.warnings) || 0 })),
    };
}

module.exports = { PERIODS, adsense, search };
