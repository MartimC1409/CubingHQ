/* Builds the news the #news view reads: data/news/*.

   The site is static and has no server for this, so the news is a set of
   files written once a day (and every few hours for outside headlines) by
   .github/workflows/wca-data.yml and committed with the rest of data/.

     data/news/feed.json       the main feed: world and continental records,
                               championships, WCA posts, community videos and
                               CubingHQ's own posts, newest first
     data/news/nr/<iso2>.json  one country's national records, and the
                               competitions just announced there; the page
                               only loads the visitor's country
     data/news/feed.xml        RSS for the main feed, so the hub can be
                               followed from a feed reader

   Where each kind of item comes from:

   - Records. The mirror of the WCA export that build_wca_data.js reads has
     no per-result record markers (regionalSingleRecord / ...Average): only
     each person's totals. So a new record is found by comparing the record
     holder files, data/records/*.json, as committed (git HEAD) with the ones
     build_wca_data.js has just written. That sees the record as it stands
     after each export, so a record broken twice between two exports shows
     up once, at its final value.
   - Championships and new competitions: the WCA API (announced_at) and the
     mirror's championship list (the API does not say which competitions are
     championships).
   - WCA posts: the announcements page of the WCA site (its RSS stopped when
     the site was rebuilt in Nov 2026; still read in case it comes back).
     Videos: YouTube's public channel feeds. Only title, link, date and source name are kept — never the body.
   - CubingHQ posts: content/news/*.md, written by hand.

   Every source is optional at run time. One that fails is logged and the
   run carries on, and nothing already in the feed is removed because of it:
   the feed only grows by id, and only age or the item limit retire items.

   The only places this may read from or link to are listed in
   scripts/news_sources.json.

   Run:  node scripts/build_news.js
   Env:  NEWS_OUT            output directory        (default ./data/news)
         NEWS_RECORDS_DIR    record holder files     (default ./data/records)
         NEWS_CONTENT_DIR    CubingHQ posts          (default ./content/news)
         NEWS_SKIP_EXTERNAL  1 = records and own posts only, no network
         NEWS_NOW            ISO date to build as of (tests) */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const RecordFormat = require('../record-format.js');

const ROOT = path.join(__dirname, '..');
const SOURCES = JSON.parse(fs.readFileSync(path.join(__dirname, 'news_sources.json'), 'utf8'));
const WCA_COMP_URL = 'https://www.worldcubeassociation.org/competitions/';
const SITE = 'https://www.thecubinghq.com/';
const NOTICE = 'This information is based on competition results owned and maintained by the World Cube Association, published at https://worldcubeassociation.org/results';
const DAY = 86400000;

const CONTINENTS = {
    africa: '_Africa', asia: '_Asia', europe: '_Europe',
    'north-america': '_North America', oceania: '_Oceania', 'south-america': '_South America',
};
const CONTINENT_NAMES = {
    _Africa: 'African', _Asia: 'Asian', _Europe: 'European',
    '_North America': 'North American', _Oceania: 'Oceanian', '_South America': 'South American',
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */

function log(...args) { if (!process.env.NEWS_QUIET) console.log(...args); }
function warn(...args) { if (!process.env.NEWS_QUIET) console.warn(...args); }

/** A stable id: the same news always hashes to the same 16 hex chars. */
function stableId(...parts) {
    return crypto.createHash('sha1').update(parts.map(String).join('|')).digest('hex').slice(0, 16);
}

function isoDay(d) { return new Date(d).toISOString().slice(0, 10); }

/** A date-ish string to a full ISO timestamp, or null. */
function toIso(value) {
    if (!value) return null;
    const t = Date.parse(value);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === '#') {
            const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
        }
        return Object.prototype.hasOwnProperty.call(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m;
    });
}

/**
 * Plain text out of a feed title: CDATA unwrapped, tags and their script /
 * style bodies dropped, entities decoded — then tags dropped again, because
 * "&lt;script&gt;" only becomes a tag once decoded. Any angle bracket that
 * survives is replaced, so the text can never be read back as markup.
 */
function cleanText(raw, max) {
    let s = String(raw == null ? '' : raw).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    for (let i = 0; i < 2; i++) {
        s = s.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
            .replace(/<[^>]*>/g, ' ');
        s = decodeEntities(s);
    }
    s = s.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' ')
        .replace(/[<>]/g, (c) => (c === '<' ? '‹' : '›'))
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ').trim();
    if (max && s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
    return s;
}

/** The URL if it is https: on an allowed host, else null. */
function safeLink(url, allowed = SOURCES.allowedLinkDomains) {
    let u;
    try { u = new URL(String(url || '').trim()); } catch (e) { return null; }
    if (u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (!allowed.includes(u.hostname.toLowerCase())) return null;
    return u.href;
}

async function fetchText(url, { tries = 3, timeout = 20000 } = {}) {
    for (let attempt = 1; ; attempt++) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), timeout);
        try {
            const res = await fetch(url, {
                signal: ctl.signal,
                headers: { 'User-Agent': 'CubingHQ news builder (+https://www.thecubinghq.com)' },
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.text();
        } catch (err) {
            if (attempt >= tries) throw new Error(`${url}: ${err.message}`);
            await new Promise(r => setTimeout(r, 800 * 2 ** attempt));
        } finally {
            clearTimeout(timer);
        }
    }
}
async function fetchJson(url, opts) { return JSON.parse(await fetchText(url, opts)); }

/* ------------------------------------------------------------------ */
/* Records                                                             */

/** "world" | continent slug | iso2 -> { scope, ... } */
function regionOf(key) {
    if (key === 'world') return { scope: 'WR' };
    if (CONTINENTS[key]) return { scope: 'CR', continent: CONTINENTS[key] };
    if (/^[a-z][a-z0-9]$/.test(key)) return { scope: 'NR', iso2: key.toUpperCase() };
    return null;
}

/** data/records/<key>.json from a directory -> Map(key -> records). */
function readRecordsDir(dir) {
    const out = new Map();
    if (!fs.existsSync(dir)) return out;
    for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.json') || f === 'index.json') continue;
        try {
            const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            if (data && data.records) out.set(f.slice(0, -5), data.records);
        } catch (e) { warn(`records: skipped ${f}: ${e.message}`); }
    }
    return out;
}

function git(args) {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}

/** The record files as committed at `rev`, for the keys given. */
function readRecordsAtRev(rev, keys, relDir = 'data/records') {
    const out = new Map();
    for (const key of keys) {
        try {
            const data = JSON.parse(git(['show', `${rev}:${relDir}/${key}.json`]));
            if (data && data.records) out.set(key, data.records);
        } catch (e) { /* not in that commit */ }
    }
    return out;
}

/**
 * New records between two snapshots of the holder files.
 *
 * Each file lists, per event and type, everyone who holds the record — more
 * than one when it is shared. A lower value than before is a new record (a
 * smaller number is better in every event, multi-blind's encoding included);
 * the same value with a new name on the list is a tie. Two names reaching a
 * new value inside one window: the earlier competition set it, a later one
 * tied it.
 *
 * A world record is also the best in its continent and country, so it turns
 * up in three files. It is reported once, at the highest scope, as the WCA
 * does on its results pages.
 *
 * @param prev       Map(key -> records) before
 * @param next       Map(key -> records) after
 * @param published  when the change appeared (the export's date)
 */
/** A record dated more than limits.recordNewsDays before the export. */
function isStale(date, published) {
    const d = Date.parse(date ? `${String(date).slice(0, 10)}T12:00:00Z` : '');
    const p = Date.parse(published || '');
    if (!Number.isFinite(d) || !Number.isFinite(p)) return false;
    return p - d > (SOURCES.limits.recordNewsDays || 120) * DAY;
}

function diffRecords(prev, next, published) {
    const found = [];
    for (const [key, records] of next) {
        const region = regionOf(key);
        if (!region) continue;
        const before = prev.get(key);
        if (!before) continue;   // a region we never saw: nothing to compare with
        for (const event of Object.keys(records)) {
            for (const kind of ['single', 'average']) {
                const now = (records[event] && records[event][kind]) || [];
                if (!now.length) continue;
                const was = (before[event] && before[event][kind]) || [];
                const value = now[0].value;
                const previous = was.length ? was[0].value : null;
                if (!(value > 0)) continue;
                let holders;
                if (previous === null || value < previous) {
                    holders = now.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
                    const first = holders[0].date;
                    holders = holders.map(h => ({ h, tie: !!(first && h.date && h.date > first) }));
                } else if (value === previous) {
                    const known = new Set(was.map(h => h.id));
                    holders = now.filter(h => !known.has(h.id)).map(h => ({ h, tie: true }));
                } else {
                    continue;   // worse than before: a result was struck off, not news
                }
                for (const { h, tie } of holders) {
                    // A holder that appears with a result from long ago is the
                    // data being corrected (a record set under a former
                    // nationality, found later), not a record being set.
                    if (isStale(h.date, published)) continue;
                    found.push(recordItem({
                        region, key, event, kind, holder: h, tie,
                        value, previous, published,
                    }));
                }
            }
        }
    }
    return dedupeScopes(found);
}

const SCOPE_RANK = { WR: 0, CR: 1, NR: 2 };
function dedupeScopes(items) {
    items.sort((a, b) => SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope]);
    const seen = new Set();
    return items.filter(it => {
        const k = [it.event, it.kind, it.person.id, it.value].join('|');
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

function recordItem({ region, key, event, kind, holder, tie, value, previous, published }) {
    const compId = holder.competitionId || '';
    return {
        id: stableId('record', region.scope, key, event, kind, holder.id, value),
        type: 'record',
        scope: region.scope,
        region: key,
        ...(region.continent ? { continent: region.continent } : {}),
        ...(region.iso2 ? { iso2: region.iso2 } : {}),
        event,
        kind,
        value,
        previous: previous > 0 ? previous : null,
        tie: !!tie,
        person: { id: holder.id || '', name: holder.name || '', iso2: holder.iso2 || '' },
        competition: { id: compId, name: holder.competition || '' },
        date: holder.date || '',
        published: toIso(published) || new Date().toISOString(),
        link: compId ? `${WCA_COMP_URL}${encodeURIComponent(compId)}` : null,
        source: 'WCA',
    };
}

/**
 * Records found by replaying the data commits since `since`: each commit
 * that touched data/records is compared with the one before it, and the
 * last with the files on disk. That recovers the day each record appeared
 * and its previous value, and it lets a run catch up on days the news
 * step did not run. Ids are stable, so going over a day twice adds
 * nothing. Returns null when there is no git history to read at all.
 */
function replayRecords({ current, since, published, relDir = 'data/records' }) {
    const keys = [...current.keys()];
    let commits;
    try {
        git(['rev-parse', '--verify', 'HEAD']);
        commits = git(['log', '--reverse', `--since=${since}`, '--format=%H %cI', '--', relDir])
            .trim().split('\n').filter(Boolean).map(l => { const [sha, at] = l.split(' '); return { sha, at }; });
    } catch (e) { return null; }

    const items = [];
    let base = null;
    let prevSnap = null;
    if (commits.length) {
        try { git(['rev-parse', '--verify', `${commits[0].sha}^`]); base = `${commits[0].sha}^`; } catch (e) { base = null; }
        if (base) prevSnap = readRecordsAtRev(base, keys, relDir);
    } else {
        prevSnap = readRecordsAtRev('HEAD', keys, relDir);
    }
    for (const c of commits) {
        let changed = keys;
        if (prevSnap) {
            try {
                changed = git(['diff', '--name-only', base, c.sha, '--', relDir]).trim().split('\n')
                    .filter(Boolean).map(f => path.basename(f, '.json'));
            } catch (e) { changed = keys; }
        }
        const snap = new Map(prevSnap || []);
        for (const [k, v] of readRecordsAtRev(c.sha, prevSnap ? changed : keys, relDir)) snap.set(k, v);
        if (prevSnap) {
            const sub = new Map(changed.filter(k => snap.has(k)).map(k => [k, snap.get(k)]));
            items.push(...diffRecords(prevSnap, sub, c.at));
        }
        prevSnap = snap;
        base = c.sha;
    }
    // And what build_wca_data.js has just written, not committed yet.
    if (prevSnap) items.push(...diffRecords(prevSnap, current, published));
    log(`records: ${items.length} found in ${commits.length} commit(s) since ${since} and the working tree`);
    return dedupeScopes(items);
}

/**
 * The first run's records. Dumping every standing record as "new" would
 * bury the page in years-old news, so only the last `days` are seeded:
 * from history when the clone has it, else the standing records whose
 * competition falls in the period, as they are, with no previous value.
 */
function seedRecords({ current, now, days, published, relDir = 'data/records' }) {
    const since = new Date(now.getTime() - days * DAY);
    const replayed = replayRecords({ current, since: since.toISOString(), published: published || now.toISOString(), relDir });
    if (replayed && replayed.length) return replayed.filter(it => it.published >= since.toISOString());

    // No history: the standing records set inside the window.
    const sinceDay = isoDay(since);
    const found = [];
    for (const [key, records] of current) {
        const region = regionOf(key);
        if (!region) continue;
        for (const event of Object.keys(records)) {
            for (const kind of ['single', 'average']) {
                const list = ((records[event] || {})[kind] || []).slice()
                    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
                if (!list.length) continue;
                const first = list[0].date;
                for (const h of list) {
                    if (!h.date || h.date < sinceDay) continue;
                    found.push(recordItem({
                        region, key, event, kind, holder: h, tie: !!(first && h.date > first),
                        value: h.value, previous: null, published: `${h.date}T12:00:00Z`,
                    }));
                }
            }
        }
    }
    log(`records: no history, seeded ${found.length} from the last ${days} days`);
    return dedupeScopes(found);
}

/** The newest world record, for the page's gold plate. */
function latestWorldRecord(world) {
    if (!world) return null;
    let best = null;
    for (const event of Object.keys(world)) {
        for (const kind of ['single', 'average']) {
            const list = (world[event] || {})[kind] || [];
            if (!list.length) continue;
            const h = list.reduce((a, b) => (String(b.date || '') > String(a.date || '') ? b : a));
            if (!h.date) continue;
            if (!best || h.date > best.date) {
                best = {
                    event, kind, value: h.value, tied: list.length, date: h.date,
                    person: { id: h.id || '', name: h.name || '', iso2: h.iso2 || '' },
                    competition: { id: h.competitionId || '', name: h.competition || '' },
                    link: h.competitionId ? `${WCA_COMP_URL}${encodeURIComponent(h.competitionId)}` : null,
                };
            }
        }
    }
    return best;
}

/* ------------------------------------------------------------------ */
/* Competitions                                                        */

/** The mirror's championship list -> Map(id -> { region, name, from, till, cancelled, country }). */
async function fetchChampionships(mirror) {
    const out = new Map();
    let page = 1, pages = 1;
    do {
        const data = await fetchJson(`${mirror}/championships-page-${page}.json`);
        pages = Math.max(1, Math.ceil((data.total || 0) / ((data.pagination && data.pagination.size) || 1)));
        for (const c of data.items || []) {
            out.set(c.id, {
                region: String(c.region || ''),
                name: c.name, country: String(c.country || '').toUpperCase(),
                city: c.city || '',
                from: (c.date && c.date.from) || '', till: (c.date && c.date.till) || '',
                cancelled: !!c.isCanceled,
            });
        }
        page++;
    } while (page <= pages && page <= 10);
    return out;
}

/** Competitions the WCA announced on or after `sinceDay`. */
async function fetchAnnounced(api, sinceDay) {
    const out = [];
    for (let page = 1; page <= 10; page++) {
        const list = await fetchJson(`${api}/competitions?announced_after=${sinceDay}&sort=-announced_at&per_page=100&page=${page}`);
        if (!Array.isArray(list)) break;
        out.push(...list);
        if (list.length < 100) break;
    }
    return out;
}

/** "world" | continent slug | iso2 | other -> the championship's level. */
function championshipLevel(region) {
    if (region === 'world') return 'world';
    if (CONTINENTS[region]) return 'continental';
    if (/^[a-z]{2}$/.test(region)) return 'national';
    return 'regional';   // e.g. greater-china
}

function competitionItems({ announced, championships, now, soonDays }) {
    const main = [];
    const byCountry = new Map();
    const push = (iso2, item) => {
        if (!iso2) return;
        if (!byCountry.has(iso2)) byCountry.set(iso2, []);
        byCountry.get(iso2).push(item);
    };

    for (const c of announced) {
        if (!c || !c.id || c.cancelled_at) continue;
        const published = toIso(c.announced_at);
        if (!published) continue;
        const link = safeLink(c.url || `${WCA_COMP_URL}${encodeURIComponent(c.id)}`);
        const champ = championships.get(c.id);
        const base = {
            type: 'competition',
            competition: {
                id: c.id, name: cleanText(c.name, SOURCES.limits.titleChars),
                city: cleanText(c.city, 80), iso2: String(c.country_iso2 || '').toUpperCase(),
                start: c.start_date || '', end: c.end_date || '',
            },
            published, link, source: 'WCA',
        };
        if (champ) {
            const level = championshipLevel(champ.region);
            const item = {
                id: stableId('championship-announced', c.id), ...base,
                sub: 'championship', level, championRegion: champ.region,
            };
            main.push(item);
            if (level === 'national') push(base.competition.iso2, item);
        } else {
            push(base.competition.iso2, { id: stableId('competition-announced', c.id), ...base, sub: 'announced' });
        }
    }

    // Championships about to start: once, the first day the window opens.
    // December alone has a dozen national championships, so those go to
    // their own country's file; world and continental ones to everyone.
    const today = isoDay(now);
    const horizon = isoDay(now.getTime() + soonDays * DAY);
    for (const [id, ch] of championships) {
        if (ch.cancelled || !ch.from || ch.from < today || ch.from > horizon) continue;
        const level = championshipLevel(ch.region);
        const item = {
            id: stableId('championship-soon', id),
            type: 'competition', sub: 'soon', level, championRegion: ch.region,
            competition: {
                id, name: cleanText(ch.name, SOURCES.limits.titleChars), city: cleanText(ch.city, 80),
                iso2: ch.country, start: ch.from, end: ch.till,
            },
            published: `${today}T06:00:00.000Z`,
            link: safeLink(`${WCA_COMP_URL}${encodeURIComponent(id)}`),
            source: 'WCA',
        };
        if (level === 'national') push(ch.country, item);
        else main.push(item);
    }
    return { main, byCountry };
}

/* ------------------------------------------------------------------ */
/* RSS and Atom                                                        */

function tagText(block, name) {
    const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(block);
    return m ? m[1] : '';
}

/** RSS 2.0 -> [{ title, link, date }] (raw strings; sanitised later). */
function parseRss(xml) {
    const out = [];
    for (const m of String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
        const b = m[1];
        out.push({
            title: tagText(b, 'title'),
            link: decodeEntities(tagText(b, 'link').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim()),
            date: tagText(b, 'pubDate') || tagText(b, 'dc:date'),
        });
    }
    return out;
}

/**
 * The WCA's announcements page -> [{ title, link, date }]. The WCA moved to
 * a new site at the end of November 2026: its RSS stopped there, and a
 * post's own page now renders nothing outside a browser that runs the
 * site's scripts — the list at /posts is the page that works, and it comes
 * from the server already rendered, one card per post (title, then date).
 * `link` is the old-style address made from the title, which is what the
 * RSS used: it is only an identity (so a post seen by both sources is one
 * item); the visitor is sent to the list (see wcaPostLink).
 */
function parseWcaPosts(html) {
    const out = [];
    const re = /<h3 class="chakra-card__title[^"]*">([\s\S]{1,400}?)<\/h3>\s*<p class="chakra-card__description[^"]*">([^<]{1,80})<\/p>/g;
    for (const m of String(html).matchAll(re)) {
        const title = cleanText(m[1], SOURCES.limits.titleChars);
        const date = toIso(decodeEntities(m[2]).replace(/\s+at\s+/i, ' ').trim());
        if (!title || !date) continue;
        out.push({ title, date, link: wcaPostKey(title) });
    }
    return out;
}

/** The address the WCA's old site gave a post: /posts/<slug of the title>. */
function wcaPostKey(title) {
    const slug = String(title).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return `https://www.worldcubeassociation.org/posts/${slug}`;
}

/**
 * Where a WCA headline sends the visitor: the announcements list, the one
 * page of the new site that shows the posts. Old items in the feed, saved
 * with a post's own address, are pointed there too.
 */
function wcaPostLink() {
    return safeLink(SOURCES.wca.postsPage);
}

/**
 * Items from an earlier run, brought in line with today's sources: a
 * YouTube channel taken off the list takes its videos with it, and WCA
 * headlines link to the announcements list.
 */
function tidyPrevious(items) {
    const channels = new Set(SOURCES.youtube.map(ch => ch.name));
    const posts = wcaPostLink();
    return (items || []).filter(it => !(it && it.type === 'community' && it.source && !channels.has(it.source)))
        .map(it => (it && it.type === 'wca' && posts && it.link !== posts ? { ...it, link: posts } : it));
}

/** Atom (YouTube's channel feed) -> [{ title, link, date, videoId }]. */
function parseAtom(xml) {
    const out = [];
    for (const m of String(xml).matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) {
        const b = m[1];
        const alt = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(b)
            || /<link\b[^>]*href=["']([^"']+)["']/i.exec(b);
        out.push({
            title: tagText(b, 'title'),
            link: alt ? decodeEntities(alt[1]) : '',
            date: tagText(b, 'published') || tagText(b, 'updated'),
            videoId: cleanText(tagText(b, 'yt:videoId'), 32),
        });
    }
    return out;
}

/** Raw feed entries -> feed items, dropping anything unsafe or stale. */
function headlineItems(entries, { type, source, since, kind }) {
    const items = [];
    for (const e of entries) {
        const title = cleanText(e.title, SOURCES.limits.titleChars);
        // A WCA headline must still come with a link to the WCA (the RSS
        // gives one; the posts page gives the key made from the title).
        const key = type === 'wca' ? (safeLink(e.link) && wcaPostKey(title)) : safeLink(e.link);
        const link = type === 'wca' ? wcaPostLink() : key;
        const published = toIso(e.date);
        if (!title || !key || !link || !published) continue;
        if (since && published < since) continue;
        items.push({
            id: stableId(kind || type, e.videoId || key),
            type, title, link, published, source: cleanText(source, 60),
        });
    }
    return items;
}

/* ------------------------------------------------------------------ */
/* CubingHQ's own posts                                                */

function parseFrontMatter(text) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(text));
    if (!m) return { meta: {}, body: String(text) };
    const meta = {};
    for (const line of m[1].split(/\r?\n/)) {
        const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
        if (!kv) continue;
        let v = kv[2].trim();
        if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
        else v = v.replace(/^["']|["']$/g, '');
        meta[kv[1]] = v;
    }
    return { meta, body: m[2] };
}

/** Markdown body -> plain paragraphs. Links keep their text; markup goes. */
function plainParagraphs(md) {
    return String(md).split(/\r?\n\s*\r?\n/).map(p => cleanText(p
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^#+\s*/gm, '')
        .replace(/^\s*[-*]\s+/gm, '• ')
        .replace(/[*_`]+/g, ''), 1200)).filter(Boolean);
}

/**
 * content/news/*.md -> items. A post is one file per language; files that
 * share an `id` (or the same name before ".en.md" / ".pt.md") are the
 * same post, and the page shows the visitor's language when there is one.
 */
function readPosts(dir) {
    if (!fs.existsSync(dir)) return [];
    const groups = new Map();
    for (const f of fs.readdirSync(dir).sort()) {
        if (!f.endsWith('.md') || f.toLowerCase() === 'readme.md') continue;
        const { meta, body } = parseFrontMatter(fs.readFileSync(path.join(dir, f), 'utf8'));
        const lang = String(meta.lang || (/\.(en|pt)\.md$/.exec(f) || [])[1] || 'en').toLowerCase().slice(0, 2);
        const key = String(meta.id || f.replace(/(\.(en|pt))?\.md$/, ''));
        const title = cleanText(meta.title, SOURCES.limits.titleChars);
        const published = toIso(meta.date);
        if (!title || !published) { warn(`posts: skipped ${f}: needs a title and a date`); continue; }
        if (!groups.has(key)) groups.set(key, { key, published, tags: [], link: null, text: {} });
        const g = groups.get(key);
        if (published < g.published) g.published = published;
        const tags = Array.isArray(meta.tags) ? meta.tags : String(meta.tags || '').split(',');
        tags.map(t => cleanText(t, 24).toLowerCase()).filter(Boolean).forEach(t => { if (!g.tags.includes(t)) g.tags.push(t); });
        if (meta.link) {
            const link = /^#[a-z0-9-]+$/i.test(meta.link) ? meta.link : safeLink(meta.link);
            if (link) g.link = link; else warn(`posts: ${f}: link not allowed: ${meta.link}`);
        }
        g.text[lang] = {
            title,
            summary: cleanText(meta.summary, SOURCES.limits.summaryChars),
            body: plainParagraphs(body),
        };
    }
    return [...groups.values()].map(g => ({
        id: stableId('cubinghq', g.key),
        type: 'cubinghq',
        published: g.published,
        tags: g.tags,
        link: g.link,
        text: g.text,
        source: 'CubingHQ',
    }));
}

/* ------------------------------------------------------------------ */
/* Merging and writing                                                 */

/**
 * The previous items plus the new ones, by id. What was there stays as it
 * was (a source that failed today removes nothing); CubingHQ posts are the
 * exception, rebuilt from their files each run so an edit shows up — and
 * a deleted file takes its post with it.
 */
function mergeItems(previous, fresh, { now, days, max, ownPosts = null }) {
    const byId = new Map();
    for (const it of previous || []) {
        if (!it || !it.id) continue;
        if (ownPosts && it.type === 'cubinghq') continue;
        byId.set(it.id, it);
    }
    for (const it of fresh) {
        if (!it || !it.id) continue;
        if (!byId.has(it.id)) byId.set(it.id, it);
    }
    for (const it of ownPosts || []) byId.set(it.id, it);
    const since = new Date(now.getTime() - days * DAY).toISOString();
    return [...byId.values()]
        .filter(it => it.published && it.published >= since)
        .sort((a, b) => (b.published.localeCompare(a.published)) || a.id.localeCompare(b.id))
        .slice(0, max);
}

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

/** Writes only when the bytes change, so a quiet day commits nothing. */
function writeIfChanged(file, text) {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return true;
}

/* ---- English text, for the RSS feed ---- */

const SCOPE_EN = { WR: 'world record', NR: 'national record' };
function recordTitleEn(it) {
    const ev = RecordFormat.EVENT_NAMES[it.event] || it.event;
    const val = RecordFormat.text(it.event, it.value, it.kind === 'average');
    const unit = it.event === '333fm' && it.kind === 'single' ? ' moves' : '';
    const scope = it.scope === 'CR' ? `${CONTINENT_NAMES[it.continent] || 'continental'} record` : SCOPE_EN[it.scope];
    return `${it.person.name} ${it.tie ? 'ties' : 'sets'} the ${ev} ${it.kind} ${scope}: ${val}${unit}`;
}
function competitionTitleEn(it) {
    const c = it.competition;
    if (it.sub === 'soon') return `${c.name} starts on ${c.start}`;
    if (it.sub === 'championship') return `Championship announced: ${c.name}`;
    return `Competition announced: ${c.name}`;
}
function titleEn(it) {
    if (it.type === 'record') return recordTitleEn(it);
    if (it.type === 'competition') return competitionTitleEn(it);
    if (it.type === 'cubinghq') return (it.text.en || it.text.pt || {}).title || '';
    return it.title;
}

function xmlEscape(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildRss(items, max) {
    const list = items.slice(0, max);
    const newest = list.length ? new Date(list[0].published).toUTCString() : new Date(0).toUTCString();
    const rows = list.map(it => {
        const link = it.link && /^https:/.test(it.link) ? it.link
            : `${SITE}#news`;
        return [
            '    <item>',
            `      <title>${xmlEscape(titleEn(it))}</title>`,
            `      <link>${xmlEscape(link)}</link>`,
            `      <guid isPermaLink="false">cubinghq-news-${it.id}</guid>`,
            `      <pubDate>${new Date(it.published).toUTCString()}</pubDate>`,
            `      <category>${xmlEscape(it.type)}</category>`,
            it.source ? `      <source url="${SITE}data/news/feed.xml">${xmlEscape(it.source)}</source>` : '',
            '    </item>',
        ].filter(Boolean).join('\n');
    });
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0">',
        '  <channel>',
        '    <title>CubingHQ — Speedcubing news</title>',
        `    <link>${SITE}#news</link>`,
        '    <description>New WCA world and continental records, championships, WCA announcements and community videos. Headlines link to their original source; CubingHQ is not affiliated with the WCA.</description>',
        '    <language>en</language>',
        `    <lastBuildDate>${newest}</lastBuildDate>`,
        ...rows,
        '  </channel>',
        '</rss>',
        '',
    ].join('\n');
}

/* ------------------------------------------------------------------ */

/**
 * One full build. Everything it touches is passed in, so the tests can run
 * it against fixtures without a network or a git history.
 *
 * @param o.outDir       data/news
 * @param o.recordsDir   data/records (the new snapshot)
 * @param o.prevRecords  Map(key -> records) before, or a function returning
 *                       it, or null to read it from git HEAD
 * @param o.contentDir   content/news
 * @param o.now          Date
 * @param o.fetchers     { announced, championships, wcaPosts, wcaRss, youtube(channelId) }
 *                       each async; any can throw and the run goes on
 * @param o.seed         function for the first run (defaults to seedRecords)
 */
async function build(o) {
    const L = SOURCES.limits;
    const now = o.now || new Date();
    const feedFile = path.join(o.outDir, 'feed.json');
    const prevFeed = readJson(feedFile, null);
    const firstRun = !prevFeed;
    const errors = [];
    const attempt = async (label, fn) => {
        try { return await fn(); } catch (e) {
            errors.push(`${label}: ${e.message}`);
            warn(`news: ${label} failed, keeping what we had: ${e.message}`);
            return null;
        }
    };

    // ---- records
    const current = readRecordsDir(o.recordsDir);
    const meta = readJson(path.join(path.dirname(o.recordsDir), 'meta.json'), {});
    const exportDate = toIso(meta.exportDate) || now.toISOString();
    let recordItems = [];
    if (firstRun) {
        recordItems = await attempt('records (seed)', () => (o.seed || seedRecords)({ current, now, days: L.seedDays, published: exportDate }));
    } else if (o.prevRecords) {
        recordItems = await attempt('records', async () => diffRecords(o.prevRecords, current, exportDate));
    } else {
        // Since the export the last run saw: a day the news step missed is
        // caught up from the data commits made without it.
        const since = toIso(prevFeed.exportDate) || new Date(now.getTime() - 2 * DAY).toISOString();
        recordItems = await attempt('records', async () =>
            replayRecords({ current, since, published: exportDate }) || []);
    }
    recordItems = recordItems || [];

    // ---- everything else
    const F = o.fetchers || {};
    let main = recordItems.filter(it => it.scope !== 'NR');
    const country = new Map();
    const toCountry = (iso2, it) => {
        if (!iso2) return;
        if (!country.has(iso2)) country.set(iso2, []);
        country.get(iso2).push(it);
    };
    recordItems.filter(it => it.scope === 'NR').forEach(it => toCountry(it.iso2, it));

    if (F.announced || F.championships) {
        const since = isoDay(now.getTime() - L.announcedDays * DAY);
        const [announced, championships] = await Promise.all([
            F.announced ? attempt('competitions', () => F.announced(since)) : null,
            F.championships ? attempt('championships', () => F.championships()) : null,
        ]);
        const comps = competitionItems({
            announced: announced || [], championships: championships || new Map(),
            now, soonDays: L.championshipSoonDays,
        });
        // Without the championship list every announcement would look
        // ordinary; better to add none than to file a World Championship
        // as one more local competition.
        if (championships) {
            main = main.concat(comps.main);
            for (const [iso2, list] of comps.byCountry) list.forEach(it => toCountry(iso2, it));
        }
    }
    const since = new Date(now.getTime() - L.feedDays * DAY).toISOString();
    // The posts page first: where both list a post, its date wins.
    const wcaIds = new Set();
    for (const [label, fetcher] of [['WCA posts', F.wcaPosts], ['WCA RSS', F.wcaRss]]) {
        if (!fetcher) continue;
        const entries = await attempt(label, () => fetcher());
        if (!entries) continue;
        const fresh = headlineItems(entries, { type: 'wca', source: SOURCES.wca.name, since }).filter(it => !wcaIds.has(it.id));
        fresh.forEach(it => wcaIds.add(it.id));
        main = main.concat(fresh);
    }
    if (F.youtube) {
        for (const ch of SOURCES.youtube) {
            const entries = await attempt(`YouTube ${ch.name}`, () => F.youtube(ch.channelId));
            if (entries) main = main.concat(headlineItems(entries, { type: 'community', kind: 'youtube', source: ch.name, since }));
        }
    }
    const posts = await attempt('CubingHQ posts', () => readPosts(o.contentDir));

    // ---- merge and write
    const items = mergeItems(tidyPrevious(prevFeed && prevFeed.items), main, {
        now, days: L.feedDays, max: L.feedItems, ownPosts: posts,
    });
    const feed = {
        version: 1,
        exportDate: toIso(meta.exportDate) || (prevFeed && prevFeed.exportDate) || null,
        notice: NOTICE,
        latestWorldRecord: latestWorldRecord(current.get('world')) || (prevFeed && prevFeed.latestWorldRecord) || null,
        items,
    };
    const written = [];
    if (writeIfChanged(feedFile, JSON.stringify(feed) + '\n')) written.push('feed.json');
    if (writeIfChanged(path.join(o.outDir, 'feed.xml'), buildRss(items, L.rssItems))) written.push('feed.xml');

    const nrDir = path.join(o.outDir, 'nr');
    const existing = fs.existsSync(nrDir) ? fs.readdirSync(nrDir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5).toUpperCase()) : [];
    for (const iso2 of new Set([...existing, ...country.keys()])) {
        const file = path.join(nrDir, `${iso2.toLowerCase()}.json`);
        const prev = readJson(file, { items: [] });
        const list = mergeItems(prev.items, country.get(iso2) || [], { now, days: L.countryDays, max: L.countryItems });
        if (!list.length) { if (fs.existsSync(file)) { fs.unlinkSync(file); written.push(`nr/${iso2.toLowerCase()}.json (removed)`); } continue; }
        if (writeIfChanged(file, JSON.stringify({ version: 1, iso2, items: list }) + '\n')) written.push(`nr/${iso2.toLowerCase()}.json`);
    }

    log(`news: ${items.length} items in the feed, ${country.size} countries with new items, `
        + `${written.length} file(s) changed${errors.length ? `, ${errors.length} source(s) failed` : ''}`);
    return { feed, written, errors, firstRun };
}

function liveFetchers() {
    const { api, rss, mirror, postsPage } = SOURCES.wca;
    return {
        announced: (since) => fetchAnnounced(api, since),
        championships: () => fetchChampionships(mirror),
        wcaPosts: async () => {
            const posts = parseWcaPosts(await fetchText(postsPage));
            // A redesign that drops the cards must read as a failure, not as
            // a quiet day.
            if (!posts.length) throw new Error('no posts found on the page');
            return posts;
        },
        wcaRss: async () => parseRss(await fetchText(rss)),
        youtube: async (id) => parseAtom(await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`)),
    };
}

async function main() {
    const now = process.env.NEWS_NOW ? new Date(process.env.NEWS_NOW) : new Date();
    const res = await build({
        outDir: path.resolve(process.env.NEWS_OUT || path.join(ROOT, 'data', 'news')),
        recordsDir: path.resolve(process.env.NEWS_RECORDS_DIR || path.join(ROOT, 'data', 'records')),
        contentDir: path.resolve(process.env.NEWS_CONTENT_DIR || path.join(ROOT, 'content', 'news')),
        now,
        fetchers: process.env.NEWS_SKIP_EXTERNAL === '1' ? {} : liveFetchers(),
    });
    // A failed source is logged, never fatal: the workflow must still
    // commit the records and whatever the other sources brought.
    if (res.errors.length) console.warn(`news: finished with ${res.errors.length} failed source(s)`);
}

if (require.main === module) {
    main().catch(err => { console.error(err); process.exit(1); });
}

module.exports = {
    SOURCES, stableId, cleanText, safeLink, decodeEntities,
    regionOf, diffRecords, replayRecords, seedRecords, latestWorldRecord,
    competitionItems, championshipLevel, parseRss, parseAtom, headlineItems,
    parseWcaPosts, wcaPostKey, tidyPrevious,
    parseFrontMatter, readPosts, mergeItems, buildRss, titleEn, build,
};
