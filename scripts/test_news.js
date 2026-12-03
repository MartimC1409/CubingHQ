/* Tests the news: the generator (scripts/build_news.js) and the page
   (news.js, #news-view).

   Why each part matters:

   - The records are the heart of the page, and they are found by
     comparing yesterday's record files with today's (the export mirror
     has no per-result record markers). A comparison that misses a tie,
     files a world record three times (it is also the best in its
     continent and country), or reports a struck-off result as news
     would put wrong facts on the page.
   - The feed only grows by id. A second run must add nothing, the first
     run must not present years-old records as new, and an outside feed
     that fails must not take anything already published with it.
   - Headlines come from other sites. A title carrying <script>, a
     javascript: link or a link to a domain we never listed must come out
     harmless or not at all, and the page must never put feed text in
     through innerHTML.
   - The page has to be reachable: the view, the hash in all three
     routing maps, the nav button on timer.html too, and every string in
     both languages.

   Run: node scripts/test_news.js */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

process.env.NEWS_QUIET = '1';
const N = require('./build_news.js');
const RecordFormat = require('../record-format.js');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}
function eq(label, got, want) {
    check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

/* ---------- fixtures ---------------------------------------------- */

const H = (id, name, iso2, value, date, comp = 'Some Open 2026') =>
    ({ id, name, iso2, value, competition: comp, competitionId: comp.replace(/\s+/g, ''), date });

function snapshot(files) { return new Map(Object.entries(files)); }

const BEFORE = snapshot({
    world: {
        333: { single: [H('2023GENG02', 'Xuanyi Geng', 'CN', 276, '2026-06-01')], average: [H('2019WANY36', 'Yiheng Wang', 'CN', 351, '2026-06-17')] },
        '333fm': { single: [H('A', 'Ann', 'IT', 16, '2026-01-10')] },
        pyram: { single: [H('P1', 'Pia', 'US', 73, '2025-05-05')] },
    },
    europe: {
        333: { single: [H('E1', 'Eva', 'PL', 300, '2026-03-01')] },
        skewb: { single: [H('S1', 'Sam', 'DE', 120, '2026-02-02')] },
    },
    pt: {
        333: { single: [H('PT1', 'Tiago', 'PT', 450, '2026-01-01')] },
        444: { average: [H('PT2', 'Rui', 'PT', 2500, '2026-01-01')] },
    },
    cn: { 333: { single: [H('2023GENG02', 'Xuanyi Geng', 'CN', 276, '2026-06-01')] } },
});

const AFTER = snapshot({
    world: {
        // A new world record by someone who is also a national record holder.
        333: { single: [H('2023GENG02', 'Xuanyi Geng', 'CN', 251, '2026-10-05', 'Guangzhou Grand Open 2026')], average: [H('2019WANY36', 'Yiheng Wang', 'CN', 351, '2026-06-17')] },
        // A tie: same value, one more name on the list.
        '333fm': { single: [H('A', 'Ann', 'IT', 16, '2026-01-10'), H('B', 'Bea', 'SK', 16, '2026-11-21', 'FMC Italy 2026')] },
        // Worse than before: a result was struck off. Not news.
        pyram: { single: [H('P2', 'Pat', 'US', 80, '2024-01-01')] },
    },
    europe: {
        333: { single: [H('E1', 'Eva', 'PL', 300, '2026-03-01')] },
        skewb: { single: [H('S2', 'Sid', 'FR', 115, '2026-11-20', 'Paris Open 2026')] },
    },
    pt: {
        333: { single: [H('PT3', 'Tiago Morais', 'PT', 440, '2026-11-25', 'Lisboa Championship 2026')] },
        444: { average: [H('PT2', 'Rui', 'PT', 2500, '2026-01-01')] },
    },
    cn: { 333: { single: [H('2023GENG02', 'Xuanyi Geng', 'CN', 251, '2026-10-05', 'Guangzhou Grand Open 2026')] } },
});

/* ---------- records: what counts as news -------------------------- */

const found = N.diffRecords(BEFORE, AFTER, '2026-12-02T00:30:00Z');
const by = (pred) => found.filter(pred);

const wr = by(it => it.scope === 'WR' && it.event === '333');
eq('a lower world record is found once', wr.length, 1);
check('...with the new and the previous value', wr[0] && wr[0].value === 251 && wr[0].previous === 276, JSON.stringify(wr[0]));
check('...the person, country and competition', wr[0] && wr[0].person.name === 'Xuanyi Geng'
    && wr[0].person.iso2 === 'CN' && wr[0].competition.name === 'Guangzhou Grand Open 2026');
eq('...the competition link on the WCA site', wr[0] && wr[0].link, 'https://www.worldcubeassociation.org/competitions/GuangzhouGrandOpen2026');
eq('...the competition date and the day it appeared', wr[0] && [wr[0].date, wr[0].published], ['2026-10-05', '2026-12-02T00:30:00.000Z']);
check('...and is not repeated as China\'s national record', by(it => it.person.id === '2023GENG02').length === 1);

const tie = by(it => it.event === '333fm');
eq('a tie is its own case', tie.map(t => [t.person.name, t.tie]), [['Bea', true]]);
check('...and the earlier holder is not news again', !by(it => it.person.id === 'A').length);

check('a struck-off result is not news', !by(it => it.event === 'pyram').length);

const cr = by(it => it.scope === 'CR');
eq('a continental record is found', cr.map(c => [c.event, c.person.name, c.continent, c.previous]), [['skewb', 'Sid', '_Europe', 120]]);

const nr = by(it => it.scope === 'NR');
eq('a national record carries its country', nr.map(n => [n.iso2, n.value, n.previous]), [['PT', 440, 450]]);

const again = N.diffRecords(BEFORE, AFTER, '2026-12-02T00:30:00Z');
eq('ids are stable from run to run', again.map(i => i.id).sort(), found.map(i => i.id).sort());
check('ids are unique', new Set(found.map(i => i.id)).size === found.length);
check('unchanged files make no news', N.diffRecords(AFTER, AFTER, '2026-12-03').length === 0);

// Two names reaching a new record in the same window: the earlier set it.
const pair = N.diffRecords(
    snapshot({ world: { clock: { single: [H('C0', 'Old', 'US', 200, '2025-01-01')] } } }),
    snapshot({ world: { clock: { single: [H('C2', 'Later', 'US', 190, '2026-11-29'), H('C1', 'First', 'AU', 190, '2026-11-28')] } } }),
    '2026-12-01');
eq('same new value twice: the first sets it, the next ties it', pair.map(p => [p.person.name, p.tie]).sort(), [['First', false], ['Later', true]]);

/* ---------- formatting comes from the records table's rules ------- */

eq('FMC counts moves', RecordFormat.text('333fm', 16, false), '16');
eq('an FMC mean has two decimals', RecordFormat.text('333fm', 2133, true), '21.33');
// 62/65 in 58:01: difference 59 -> DD 40, 3481 s, 3 missed.
eq('multi-blind is solved/attempted and time', RecordFormat.text('333mbf', 400348103, false), '62/65 58:01');
eq('times over a minute', RecordFormat.text('666', 6389, false), '1:03.89');
eq('the improvement is in the event\'s unit', RecordFormat.improvement('333', 251, 276, false), '0.25');
eq('FMC improves by moves', RecordFormat.improvement('333fm', 16, 17, false), '1');
eq('multi-blind has no single improvement number', RecordFormat.improvement('333mbf', 400348103, 410348103, false), null);
check('titles in the RSS feed use the same rules',
    /sets the 3x3x3 single world record: 2\.51$/.test(N.titleEn(wr[0])), N.titleEn(wr[0]));

/* ---------- the first run ----------------------------------------- */

const NOW = new Date('2026-12-02T12:00:00Z');
const seed = N.seedRecords({ current: AFTER, now: NOW, days: 30, relDir: 'no/such/history' });
check('the first run seeds recent records', seed.some(it => it.person.name === 'Tiago Morais') && seed.some(it => it.person.name === 'Bea'));
check('...but not the standing ones from months ago',
    !seed.some(it => it.person.name === 'Xuanyi Geng' || it.person.name === 'Ann' || it.person.name === 'Rui'),
    seed.map(s => s.person.name).join(', '));

/* ---------- whole builds against a temp directory ----------------- */

function tempSite() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-'));
    const records = path.join(dir, 'records');
    fs.mkdirSync(records);
    for (const [key, recs] of AFTER) {
        fs.writeFileSync(path.join(records, `${key}.json`), JSON.stringify({ region: key, records: recs }));
    }
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ exportDate: '2026-12-02T00:30:00Z' }));
    const content = path.join(dir, 'content');
    fs.mkdirSync(content);
    fs.writeFileSync(path.join(content, 'hello.en.md'),
        '---\ntitle: Hello <b>world</b>\ndate: 2026-12-01\ntags: [site]\nlang: en\nsummary: Hi.\nlink: "javascript:alert(1)"\n---\n\nFirst [para](https://x.y).\n\nSecond.\n');
    fs.writeFileSync(path.join(content, 'hello.pt.md'),
        '---\ntitle: Olá mundo\ndate: 2026-12-01\nlang: pt\nsummary: Olá.\n---\n\nPrimeiro.\n');
    return { dir, out: path.join(dir, 'news'), records, content };
}

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title><![CDATA[New <script>alert(1)</script>Delegates &amp; more]]></title><link>https://www.worldcubeassociation.org/posts/one</link><pubDate>Sun, 01 Nov 2026 18:17:54 +0000</pubDate></item>
<item><title>Sneaky</title><link>javascript:alert(1)</link><pubDate>Sun, 01 Nov 2026 18:17:54 +0000</pubDate></item>
<item><title>Elsewhere</title><link>https://evil.example.com/x</link><pubDate>Sun, 01 Nov 2026 18:17:54 +0000</pubDate></item>
<item><title>Plain http</title><link>http://www.worldcubeassociation.org/posts/two</link><pubDate>Sun, 01 Nov 2026 18:17:54 +0000</pubDate></item>
<item><title>Too old</title><link>https://www.worldcubeassociation.org/posts/old</link><pubDate>Sun, 01 Feb 2026 18:17:54 +0000</pubDate></item>
</channel></rss>`;
// The WCA's /posts page as its server sends it: a card per post. "New
// Delegates & more" is also in the RSS above, with another date.
const POSTS = `<div><h3 class="chakra-card__title css-1">WRC Leader Announcement (November 2026)</h3><p class="chakra-card__description css-2">December 1, 2026 at 12:00 PM UTC</p></div>
<div><h3 class="chakra-card__title css-1">New &lt;script&gt;alert(1)&lt;/script&gt;Delegates &amp; more </h3><p class="chakra-card__description css-2">November 2, 2026 at 12:00 PM UTC</p></div>
<div><h3 class="chakra-card__title css-1">Undated</h3><p class="chakra-card__description css-2">soon</p></div>`;
const ATOM = `<feed><entry><yt:videoId>abc123</yt:videoId><title>Sub-4 &lt;i&gt;official&lt;/i&gt;</title>
<link rel="alternate" href="https://www.youtube.com/watch?v=abc123"/><published>2026-11-28T10:00:00+00:00</published></entry></feed>`;

const fetchers = {
    announced: async () => [
        { id: 'WC2027', name: 'World Championship 2027', city: 'Uppsala', country_iso2: 'SE', start_date: '2027-07-22', end_date: '2027-07-25', announced_at: '2026-11-25T10:00:00Z', url: 'https://www.worldcubeassociation.org/competitions/WC2027' },
        { id: 'LisboaOpen2027', name: 'Lisboa Open 2027', city: 'Lisboa', country_iso2: 'PT', start_date: '2027-01-20', end_date: '2027-01-20', announced_at: '2026-11-30T10:00:00Z' },
        { id: 'Cancelled2027', name: 'Cancelled 2027', country_iso2: 'PT', announced_at: '2026-11-30T10:00:00Z', cancelled_at: '2026-12-01T00:00:00Z' },
    ],
    championships: async () => new Map([
        ['WC2027', { region: 'world', name: 'World Championship 2027', country: 'SE', city: 'Uppsala', from: '2027-07-22', till: '2027-07-25', cancelled: false }],
        ['OC2026', { region: 'oceania', name: 'Oceanic Championship 2026', country: 'NZ', city: 'Auckland', from: '2026-12-10', till: '2026-12-13', cancelled: false }],
        ['SpanishChampionship2026', { region: 'es', name: 'Spanish Championship 2026', country: 'ES', city: 'Madrid', from: '2026-12-05', till: '2026-12-07', cancelled: false }],
    ]),
    wcaPosts: async () => N.parseWcaPosts(POSTS),
    wcaRss: async () => N.parseRss(RSS),
    youtube: async (id) => (id === N.SOURCES.youtube[0].channelId ? N.parseAtom(ATOM) : []),
};

(async () => {
    const site = tempSite();
    const opts = {
        outDir: site.out, recordsDir: site.records, contentDir: site.content, now: NOW, fetchers,
        seed: (a) => N.seedRecords(Object.assign({}, a, { relDir: 'no/such/history' })),
    };

    const r1 = await N.build(opts);
    const feed = JSON.parse(fs.readFileSync(path.join(site.out, 'feed.json'), 'utf8'));
    check('the first build reports itself as the first run', r1.firstRun);
    check('feed.json has items', feed.items.length > 0);
    check('every item has an id, a type and a date', feed.items.every(i => i.id && i.type && i.published));
    check('newest first', feed.items.every((it, i, a) => i === 0 || a[i - 1].published >= it.published));
    check('national records stay out of the main feed', !feed.items.some(i => i.scope === 'NR'));
    const pt = JSON.parse(fs.readFileSync(path.join(site.out, 'nr', 'pt.json'), 'utf8'));
    check('...and go to their country\'s file', pt.items.some(i => i.scope === 'NR' && i.person.name === 'Tiago Morais'));
    check('a competition announced in Portugal is in Portugal\'s file', pt.items.some(i => i.sub === 'announced' && i.competition.id === 'LisboaOpen2027'));
    check('a cancelled one is not', !pt.items.some(i => i.competition && i.competition.id === 'Cancelled2027'));
    check('a World Championship announcement is in the main feed', feed.items.some(i => i.sub === 'championship' && i.level === 'world'));
    check('a continental championship about to start is too', feed.items.some(i => i.sub === 'soon' && i.competition.id === 'OC2026'));
    const es = JSON.parse(fs.readFileSync(path.join(site.out, 'nr', 'es.json'), 'utf8'));
    check('a national one about to start goes to its country', es.items.some(i => i.sub === 'soon') && !feed.items.some(i => i.competition && i.competition.id === 'SpanishChampionship2026'));
    check('the RSS feed is written', /<rss version="2.0">/.test(fs.readFileSync(path.join(site.out, 'feed.xml'), 'utf8')));
    check('the latest world record is picked out for the plate', feed.latestWorldRecord && feed.latestWorldRecord.event === '333fm');

    // Outside headlines, sanitised.
    const wca = feed.items.filter(i => i.type === 'wca');
    eq('the WCA posts: one from the posts page, one in both (once), unsafe RSS links refused',
        wca.map(i => i.title), ['WRC Leader Announcement (November 2026)', 'New Delegates & more']);
    check('every WCA headline links to the announcements list (a post\'s own page no longer renders)',
        wca.every(i => i.link === N.SOURCES.wca.postsPage), wca.map(i => i.link).join());
    const both = wca.find(i => i.title === 'New Delegates & more');
    check('its <script> is gone and nothing can be read as markup', both && !/[<>]/.test(both.title) && !/alert/.test(both.title), both && both.title);
    eq('a post in both sources takes the posts page\'s date', both && both.published, '2026-11-02T12:00:00.000Z');
    eq('...and keeps the id the RSS gave it, so the old item is not doubled', both && both.id,
        N.stableId('wca', 'https://www.worldcubeassociation.org/posts/new-delegates-more'));
    eq('the posts page is read card by card, dates included', N.parseWcaPosts(POSTS).map(p => p.date),
        ['2026-12-01T12:00:00.000Z', '2026-11-02T12:00:00.000Z']);
    eq('a title becomes the old address\'s slug', N.wcaPostKey('Expression of Interest for 2028 WCA Continental Championships & 2029 WCA World Championship'),
        'https://www.worldcubeassociation.org/posts/expression-of-interest-for-2028-wca-continental-championships-2029-wca-world-championship');
    const vid = feed.items.find(i => i.type === 'community');
    check('a video keeps its title as plain text', vid && vid.title === 'Sub-4 official' && vid.source === N.SOURCES.youtube[0].name, vid && vid.title);
    check('only the title, link, date and source are kept', vid && Object.keys(vid).sort().join() === 'id,link,published,source,title,type');

    // CubingHQ posts.
    const post = feed.items.find(i => i.type === 'cubinghq');
    check('a post in two languages is one item', post && post.text.en && post.text.pt && feed.items.filter(i => i.type === 'cubinghq').length === 1);
    eq('its title loses the HTML', post && post.text.en.title, 'Hello world');
    eq('its body keeps link text, not links', post && post.text.en.body, ['First para.', 'Second.']);
    eq('a javascript: link on a post is dropped', post && post.link, null);

    // A second run adds nothing and changes nothing.
    // The record files have not changed since: yesterday's are the same.
    const r2 = await N.build(Object.assign({}, opts, { prevRecords: AFTER }));
    const feed2 = JSON.parse(fs.readFileSync(path.join(site.out, 'feed.json'), 'utf8'));
    eq('a second run duplicates nothing', feed2.items.map(i => i.id), feed.items.map(i => i.id));
    eq('...and writes no file', r2.written, []);

    // Every outside source broken: nothing already published is lost.
    const broken = {
        announced: async () => { throw new Error('down'); },
        championships: async () => { throw new Error('down'); },
        wcaPosts: async () => { throw new Error('no posts found on the page'); },
        wcaRss: async () => { throw new Error('HTTP 503'); },
        youtube: async () => { throw new Error('timeout'); },
    };
    const r3 = await N.build(Object.assign({}, opts, { fetchers: broken, prevRecords: AFTER }));
    const feed3 = JSON.parse(fs.readFileSync(path.join(site.out, 'feed.json'), 'utf8'));
    check('broken feeds are reported, not thrown', r3.errors.length === 4 + N.SOURCES.youtube.length, r3.errors.join('; '));
    eq('...and delete nothing', feed3.items.map(i => i.id), feed.items.map(i => i.id));
    check('...the country files neither', JSON.parse(fs.readFileSync(path.join(site.out, 'nr', 'pt.json'), 'utf8')).items.length === pt.items.length);

    // A holder found for an old record (set under a former nationality and
    // only now credited) is a correction, not news.
    {
        const H = (name, value, date) => ({ id: name, name, iso2: 'UA', value, competition: 'X', competitionId: 'X', date });
        const prevR = new Map([['europe', { clock: { single: [H('A', 174, '2026-05-23')] } }]]);
        const nextR = new Map([['europe', { clock: { single: [H('A', 174, '2026-05-23')], average: [H('Volo', 239, '2024-09-14')] } }]]);
        eq('a record from 2024 credited today makes no news', N.diffRecords(prevR, nextR, '2026-12-03T00:00:00.000Z').length, 0);
        const fresh = new Map([['europe', { clock: { single: [H('A', 174, '2026-05-23')], average: [H('B', 230, '2026-11-28')] } }]]);
        eq('...while one from last week does', N.diffRecords(prevR, fresh, '2026-12-03T00:00:00.000Z').length, 1);
    }

    // Yesterday's feed under today's sources: a channel taken off the list
    // takes its videos with it; WCA posts are pointed at the list.
    const tidied = N.tidyPrevious([
        { id: 'a', type: 'community', source: 'Gone Channel', link: 'https://www.youtube.com/watch?v=a' },
        { id: 'b', type: 'community', source: N.SOURCES.youtube[0].name, link: 'https://www.youtube.com/watch?v=b' },
        { id: 'c', type: 'wca', source: 'WCA', link: 'https://www.worldcubeassociation.org/posts/old-style' },
        { id: 'd', type: 'record', source: 'WCA' },
    ]);
    eq('old items follow today\'s sources', tidied.map(i => i.id + (i.link ? ' ' + i.link : '')),
        ['b https://www.youtube.com/watch?v=b', `c ${N.SOURCES.wca.postsPage}`, 'd']);
    check('SpeedCubeReview and CubeHead are no longer sources',
        !N.SOURCES.youtube.some(ch => /SpeedCubeReview|CubeHead/i.test(ch.name)));

    // The limits.
    const many = Array.from({ length: 400 }, (_, i) => ({
        id: `x${i}`, type: 'community', title: `t${i}`, link: 'https://www.youtube.com/watch?v=x',
        published: new Date(NOW.getTime() - i * 3600000).toISOString(), source: 'x',
    }));
    const old = { id: 'old', type: 'wca', title: 'old', link: 'https://www.worldcubeassociation.org/', published: '2025-01-01T00:00:00.000Z', source: 'WCA' };
    const merged = N.mergeItems([old], many, { now: NOW, days: 90, max: 300 });
    eq('the feed is capped at its item limit', merged.length, 300);
    check('...keeping the newest', merged[0].id === 'x0' && merged[299].id === 'x299');
    check('...and dropping anything older than the window', !N.mergeItems([old], [], { now: NOW, days: 90, max: 300 }).length);
    check('the configured limit is 300 items or 90 days', N.SOURCES.limits.feedItems === 300 && N.SOURCES.limits.feedDays === 90);

    fs.rmSync(site.dir, { recursive: true, force: true });

    /* ---------- sanitising, directly -------------------------------- */

    const nasty = N.cleanText('<img src=x onerror=alert(1)>Hi &lt;script&gt;alert(2)&lt;/script&gt; there', 160);
    check('a title can never carry a tag', !/[<>]/.test(nasty) && !/onerror|alert/.test(nasty), nasty);
    check('a long title is clipped', N.cleanText('word '.repeat(100), 40).length <= 40);
    eq('javascript: links are refused', N.safeLink('javascript:alert(1)'), null);
    eq('http: links are refused', N.safeLink('http://www.youtube.com/watch?v=1'), null);
    eq('unlisted domains are refused', N.safeLink('https://www.reddit.com/r/Cubers/'), null);
    eq('a look-alike domain is refused', N.safeLink('https://www.youtube.com.evil.io/x'), null);
    eq('credentials in a link are refused', N.safeLink('https://user:pw@www.youtube.com/'), null);
    eq('an allowed https link passes', N.safeLink('https://www.youtube.com/watch?v=1'), 'https://www.youtube.com/watch?v=1');
    check('the allowed domains live in news_sources.json',
        JSON.parse(fs.readFileSync(path.join(__dirname, 'news_sources.json'), 'utf8')).allowedLinkDomains.length > 0);
    const src = fs.readFileSync(path.join(__dirname, 'build_news.js'), 'utf8');
    check('the builder names no source outside the config file',
        !/https:\/\/(www\.)?(youtube\.com\/feeds|worldcubeassociation\.org\/rss|reddit|speedsolving)/.test(src.replace(/^\s*\*.*$|\/\/.*$/gm, '')));

    /* ---------- the generated feed in the repo is valid -------------- */

    const live = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'news', 'feed.json'), 'utf8'));
    check('data/news/feed.json is a feed', Array.isArray(live.items) && live.items.length > 0);
    check('...with unique ids', new Set(live.items.map(i => i.id)).size === live.items.length);
    check('...within its limit', live.items.length <= N.SOURCES.limits.feedItems);
    check('...with no videos from channels off the list',
        live.items.every(i => i.type !== 'community' || N.SOURCES.youtube.some(ch => ch.name === i.source)));
    check('...and WCA posts that link to the announcements list',
        live.items.every(i => i.type !== 'wca' || i.link === N.SOURCES.wca.postsPage));
    check('...whose links are all https on allowed domains or site views',
        live.items.every(i => !i.link || /^#[a-z/]+$/.test(i.link) || N.safeLink(i.link) === i.link));

    /* ---------- the page ------------------------------------------- */

    const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const TIMER = fs.readFileSync(path.join(ROOT, 'timer.html'), 'utf8');
    const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const NEWS = fs.readFileSync(path.join(ROOT, 'news.js'), 'utf8');

    check('index.html has #news-view', /<section id="news-view" class="view"/.test(INDEX));
    check('the inline boot router knows #news', /'#news': 'news'/.test(INDEX.slice(0, INDEX.indexOf('</head>'))));
    check('...and #news/<filter>', /\^#news\\\//.test(INDEX.slice(0, INDEX.indexOf('</head>'))));
    check('app.js VIEW_TO_HASH has news', /'news': '#news'/.test(APP));
    check('app.js HASH_TO_VIEW has #news', /'#news': 'news'/.test(APP));
    check('app.js routes #news to the page', /window\.CubingNews\.enter\(/.test(APP));
    check('the nav button is on index.html', /id="nav-news-btn"/.test(INDEX));
    check('...and on timer.html', /id="nav-news-btn"/.test(TIMER));
    check('...where it goes to #news', /'nav-news-btn':\s*'index\.html#news'/.test(TIMER));
    check('the Home plate opens the records news', /href="#news\/records" id="vg-wr-plate"/.test(INDEX));
    check('news.js loads before app.js', INDEX.indexOf('src="news.js') !== -1 && INDEX.indexOf('src="news.js') < INDEX.indexOf('src="app.js'));
    check('record-format.js loads before app.js', INDEX.indexOf('src="record-format.js') < INDEX.indexOf('src="app.js'));

    // Feed text only ever goes in as text.
    check('news.js never writes innerHTML', !/\.innerHTML\s*=|insertAdjacentHTML|outerHTML\s*=|document\.write/.test(NEWS));
    check('news.js fetches only from data/news', (NEWS.match(/fetch\(/g) || []).length === 1
        && /const FEED_URL = 'data\/news\/feed\.json'/.test(NEWS) && /data\/news\/nr\//.test(NEWS));
    check('news.js asks no other site for anything', !/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(NEWS));
    check('no image from another site on the page', !/<img\b/.test(INDEX.slice(INDEX.indexOf('<section id="news-view"'), INDEX.indexOf('</section>', INDEX.indexOf('<section id="news-view"')))));
    check('external links open safely', /a\.target = '_blank';\s*a\.rel = 'noopener noreferrer';/.test(NEWS));
    check('the page reacts to a language change', /app-language-changed/.test(NEWS));
    check('the country choice is remembered inside try/catch', /try \{ return localStorage\.getItem\(STORE_KEY\); \} catch/.test(NEWS)
        && /try \{ localStorage\.setItem\(STORE_KEY, v\); \} catch/.test(NEWS));
    check('there is a Load more button, not infinite scroll', /id="news-more"/.test(INDEX) && !/IntersectionObserver|addEventListener\('scroll'/.test(NEWS));

    // Every key, in both languages.
    const win = {
        document: { readyState: 'complete', addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; }, documentElement: {} },
        localStorage: { getItem() { return null; }, setItem() {} }, navigator: { language: 'en' },
    };
    win.window = win;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8'), win);
    const keys = new Set();
    for (const m of NEWS.matchAll(/\bt\('([a-zA-Z0-9.]+)'/g)) keys.add(m[1]);
    for (const m of NEWS.matchAll(/\['(news\.[a-zA-Z0-9.]+)',/g)) keys.add(m[1]);
    ['Africa', 'Asia', 'Europe', 'NorthAmerica', 'Oceania', 'SouthAmerica'].forEach(c => keys.add(`news.cont.${c}`));
    const section = INDEX.slice(INDEX.indexOf('<section id="news-view"'), INDEX.indexOf('</section>', INDEX.indexOf('<section id="news-view"')));
    for (const m of section.matchAll(/data-i18n(?:-aria|-title)?="([^"]+)"/g)) keys.add(m[1]);
    keys.add('nav.news'); keys.add('news.navTitle'); keys.add('records.newsLink');
    const missing = [];
    // Read the dictionary straight from the source, per language.
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const ptAt = I18N.indexOf('\n        pt: {');
    const enPart = I18N.slice(0, ptAt), ptPart = I18N.slice(ptAt);
    for (const k of keys) {
        const re = new RegExp(`'${k.replace(/\./g, '\\.')}':`);
        if (!re.test(enPart)) missing.push(`en:${k}`);
        if (!re.test(ptPart)) missing.push(`pt:${k}`);
    }
    check(`every news string exists in EN and PT (${keys.size} keys)`, missing.length === 0, missing.join(', '));
    eq('the page title reads right in English', win.AppI18N.t('news.navTitle'), 'Speedcubing news');

    // The words a record turns into, run through news.js itself.
    const ctx = {
        window: {}, document: {
            documentElement: { lang: 'pt' }, getElementById: () => null, querySelectorAll: () => [],
            addEventListener() {}, createElement: () => ({}),
        },
        navigator: { languages: ['pt-PT'] }, localStorage: { getItem() { return null; }, setItem() {} },
        Intl, Date, Math, String, Number, Array, Object, JSON, Map, Set, Promise, RegExp,
    };
    ctx.window.RecordFormat = RecordFormat;
    ctx.window.AppI18N = { t: (k, f) => {
        const m = new RegExp(`'${k.replace(/\./g, '\\.')}':\\s*'((?:[^'\\\\]|\\\\.)*)'|'${k.replace(/\./g, '\\.')}':\\s*"([^"]*)"`).exec(ptPart);
        return m ? (m[1] !== undefined ? m[1] : m[2]) : f;
    } };
    vm.runInNewContext(NEWS, ctx);
    const d = ctx.window.CubingNews._describe(wr[0]);
    eq('a world record reads in Portuguese', d.title, 'Xuanyi Geng bate o recorde mundial de 3x3x3 (single)');
    check('...with the value, the gain and the previous record', /^2\.51, 0\.25 melhor do que 2\.76 · Guangzhou Grand Open 2026/.test(d.detail), d.detail);
    const dt = ctx.window.CubingNews._describe(tie[0]);
    check('a tie says so', /iguala/.test(dt.title) && /16 movimentos, igual ao recorde/.test(dt.detail), `${dt.title} | ${dt.detail}`);
    const dc = ctx.window.CubingNews._describe(cr[0]);
    check('a continental record names its continent', /recorde europeu/.test(dc.title), dc.title);
    const evil = ctx.window.CubingNews._describe({ type: 'wca', title: '<img src=x onerror=alert(1)>', link: 'https://www.worldcubeassociation.org/', source: 'WCA', published: '2026-12-01T00:00:00Z' });
    eq('a headline is handed on untouched, to be set as text', evil.title, '<img src=x onerror=alert(1)>');

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });
