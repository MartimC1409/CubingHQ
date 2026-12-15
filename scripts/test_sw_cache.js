/* Tests the service worker's caching strategy.

   This exists because of a real cost: every asset on this site is
   versioned with ?v=, and the worker served those requests
   stale-while-revalidate *and* matched them with ignoreSearch. So a
   bumped version resolved to the previous file, and any change reached
   users a full page-load late. Several rounds of debugging were spent
   looking at code one revision behind what had just shipped.

   The generated data under /data/ is the opposite case: same name, new
   contents every day. It is network-first, with the cache only for when
   there is no network — else the news page shows yesterday's feed.

   Versioned assets are now cache-first on the EXACT URL: the ?v= is a
   hash of the file's bytes, so the cached copy of that URL is the file.
   Answering with another version stays forbidden, and this test also
   fails if any ?v= in the HTML is not the current hash.

   Run: node scripts/test_sw_cache.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function eq(label, got, want) {
    check(label, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

/* ---------- a shim for the bits of the SW globals we use -------- */

function makeResponse(body, { ok = true, type = 'basic' } = {}) {
    return { _body: body, ok, type, clone() { return makeResponse(body, { ok, type }); } };
}

/** @param entries {Object} url -> body already in the cache */
function loadWorker({ entries = {}, offline = false, network = {} } = {}) {
    const store = new Map(Object.entries(entries));
    const listeners = {};
    const puts = [];
    let fetches = 0;

    const cache = {
        match: async (request, opts) => {
            const url = typeof request === 'string' ? request : request.url;
            if (store.has(url)) return makeResponse(store.get(url));
            if (opts && opts.ignoreSearch) {
                const bare = url.split('?')[0];
                for (const [k, v] of store) {
                    if (k.split('?')[0] === bare) return makeResponse(v);
                }
            }
            return undefined;
        },
        put: async (request, res) => {
            const url = typeof request === 'string' ? request : request.url;
            puts.push(url);
            store.set(url, res._body);
        },
        add: async () => { },
        keys: async () => [...store.keys()].map((url) => ({ url })),
        delete: async (request) => store.delete(typeof request === 'string' ? request : request.url),
    };

    const ctx = {
        caches: { open: async () => cache, keys: async () => [], delete: async () => true },
        fetch: async (request) => {
            fetches++;
            const url = typeof request === 'string' ? request : request.url;
            if (offline) throw new TypeError('Failed to fetch');
            return makeResponse(network[url] !== undefined ? network[url] : 'FROM-NETWORK');
        },
        Response: { error: () => makeResponse('ERROR', { ok: false }) },
        URL, TypeError, Promise, Object, Map, Set, JSON, console,
        self: {
            addEventListener(type, fn) { listeners[type] = fn; },
            skipWaiting() { },
            clients: { claim() { } },
            location: { origin: 'https://www.cubinghq.online' },
        },
    };
    ctx.self.caches = ctx.caches;
    vm.createContext(ctx);

    const code = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
    // The file registers listeners against `self`; expose its functions
    // by evaluating it and reading them out of the context.
    vm.runInContext(code + '\n;globalThis.__handleStatic = handleStatic;'
        + 'globalThis.__isVersioned = isVersioned;'
        + 'globalThis.__isDailyData = isDailyData;'
        + 'globalThis.__version = CACHE_VERSION;', ctx);

    return {
        handleStatic: ctx.__handleStatic,
        isVersioned: ctx.__isVersioned,
        isDailyData: ctx.__isDailyData,
        version: ctx.__version,
        /** Runs the worker's own fetch listener; resolves to its answer, or null if it let the request through. */
        async dispatch(url, mode = 'cors') {
            let answer = null;
            listeners.fetch({ request: { url, method: 'GET', mode }, respondWith: (p) => { answer = p; } });
            return answer ? await answer : null;
        },
        puts,
        get fetches() { return fetches; },
        store,
    };
}

const req = (url) => ({ url });

(async () => {
    /* ---------- what counts as versioned ---------------------- */

    const w0 = loadWorker();
    check('a ?v= URL is versioned',
        w0.isVersioned(new URL('https://x/coach-video.js?v=2')));
    check('a bare URL is not',
        !w0.isVersioned(new URL('https://x/coach-video.js')));
    check('another query is not a version',
        !w0.isVersioned(new URL('https://x/coach-video.js?foo=1')));

    /* ---------- the bug this fixes ----------------------------- */

    // The exact failure: cache holds v1, page asks for v2. Serving the
    // cached copy means the user runs the previous release.
    let w = loadWorker({
        entries: { 'https://www.cubinghq.online/coach-video.js?v=1': 'OLD' },
        network: { 'https://www.cubinghq.online/coach-video.js?v=2': 'NEW' },
    });
    let res = await w.handleStatic(
        req('https://www.cubinghq.online/coach-video.js?v=2'),
        new URL('https://www.cubinghq.online/coach-video.js?v=2'));
    eq('a bumped version never resolves to the old file', res._body, 'NEW');
    eq('and it went to the network', w.fetches, 1);

    // An exact cached copy IS the file: the ?v= is a hash of its bytes.
    w = loadWorker({
        entries: { 'https://www.cubinghq.online/app.js?v=1a2b3c4d': 'CACHED' },
        network: { 'https://www.cubinghq.online/app.js?v=1a2b3c4d': 'FRESH' },
    });
    res = await w.handleStatic(req('https://www.cubinghq.online/app.js?v=1a2b3c4d'),
        new URL('https://www.cubinghq.online/app.js?v=1a2b3c4d'));
    eq('a cached versioned asset is served from cache', res._body, 'CACHED');
    eq('without asking the network', w.fetches, 0);

    // Not cached yet: fetched once, stored, and older versions dropped.
    w = loadWorker({
        entries: {
            'https://www.cubinghq.online/app.js?v=00000000': 'OLD',
            'https://www.cubinghq.online/style.css?v=00000000': 'OTHER FILE',
        },
        network: { 'https://www.cubinghq.online/app.js?v=1a2b3c4d': 'NEW' },
    });
    res = await w.handleStatic(req('https://www.cubinghq.online/app.js?v=1a2b3c4d'),
        new URL('https://www.cubinghq.online/app.js?v=1a2b3c4d'));
    eq('an uncached version comes from the network', res._body, 'NEW');
    check('and is stored', w.puts.includes('https://www.cubinghq.online/app.js?v=1a2b3c4d'));
    await new Promise((r) => setTimeout(r, 0));
    check('the older version of the same file is dropped',
        !w.store.has('https://www.cubinghq.online/app.js?v=00000000'));
    check('other files are left alone',
        w.store.has('https://www.cubinghq.online/style.css?v=00000000'));
    res = await w.handleStatic(req('https://www.cubinghq.online/app.js?v=1a2b3c4d'),
        new URL('https://www.cubinghq.online/app.js?v=1a2b3c4d'));
    eq('the second request is answered from cache', w.fetches, 1);

    /* ---------- offline still works ---------------------------- */

    w = loadWorker({
        entries: { 'https://www.cubinghq.online/app.js?v=19': 'CACHED' },
        offline: true,
    });
    res = await w.handleStatic(req('https://www.cubinghq.online/app.js?v=19'),
        new URL('https://www.cubinghq.online/app.js?v=19'));
    eq('offline serves the cached copy', res._body, 'CACHED');

    // But offline must not hand back a DIFFERENT version — that is the
    // original bug wearing a disguise.
    w = loadWorker({
        entries: { 'https://www.cubinghq.online/app.js?v=18': 'OLD' },
        offline: true,
    });
    res = await w.handleStatic(req('https://www.cubinghq.online/app.js?v=19'),
        new URL('https://www.cubinghq.online/app.js?v=19'));
    check('offline never substitutes another version', res._body !== 'OLD', res._body);

    /* ---------- cache-first is only safe with content hashes ------ */

    // The worker trusts that a ?v= URL names one exact set of bytes. That
    // holds only while every reference carries the file's current hash;
    // a forgotten `node scripts/version_assets.js` would leave returning
    // visitors on the old file until the next change. Fail here instead.
    const stale = require('./version_assets').scan();
    check('every ?v= in the HTML is the current content hash', stale.length === 0,
        stale.slice(0, 3).map((x) => `${x.file}: ${x.asset}`).join(', ') + ' — run node scripts/version_assets.js');
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const versions = [...html.matchAll(/\?v=([^"'&]+)["'&]/g)].map((m) => m[1]);
    check('index.html has versioned assets', versions.length > 20, String(versions.length));
    check('and every version is an 8-digit hash', versions.every((v) => /^[0-9a-f]{8}$/.test(v)),
        versions.filter((v) => !/^[0-9a-f]{8}$/.test(v)).slice(0, 3).join(', '));

    // The same promise, made to the browser's own cache: a ?v= script or
    // stylesheet may be kept for a year without asking again. Scoped to
    // .js/.css with a v query, so pages, data and the API are untouched.
    const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
    const rule = (vercel.headers || []).find((h) => (h.has || []).some((c) => c.type === 'query' && c.key === 'v'));
    check('vercel.json marks versioned assets immutable', !!rule
        && rule.headers.some((x) => x.key === 'Cache-Control' && /immutable/.test(x.value) && /max-age=31536000/.test(x.value)));
    check('only scripts and stylesheets', rule && /\\\.\(js\|css\)$/.test(rule.source), rule && rule.source);
    const api = (vercel.headers || []).find((h) => h.source === '/api/(.*)');
    check('the API stays no-store', api && api.headers.some((x) => x.value === 'no-store'));

    /* ---------- unversioned assets keep the old strategy -------- */

    w = loadWorker({
        entries: { 'https://www.cubinghq.online/logo.png': 'CACHED' },
        network: { 'https://www.cubinghq.online/logo.png': 'FRESH' },
    });
    res = await w.handleStatic(req('https://www.cubinghq.online/logo.png'),
        new URL('https://www.cubinghq.online/logo.png'));
    eq('an unversioned asset is still served from cache', res._body, 'CACHED');

    // And its ignoreSearch fallback survives, which is what the original
    // comment was actually for: a precached bare path answering a query.
    w = loadWorker({
        entries: { 'https://www.cubinghq.online/logo.png': 'PRECACHED' },
        network: {},
    });
    res = await w.handleStatic(req('https://www.cubinghq.online/logo.png?t=123'),
        new URL('https://www.cubinghq.online/logo.png?t=123'));
    eq('a precached bare path still answers a non-version query', res._body, 'PRECACHED');

    // Nothing cached at all: straight to the network.
    w = loadWorker({ network: { 'https://www.cubinghq.online/new.js': 'FRESH' } });
    res = await w.handleStatic(req('https://www.cubinghq.online/new.js'),
        new URL('https://www.cubinghq.online/new.js'));
    eq('an uncached asset comes from the network', res._body, 'FRESH');

    /* ---------- the daily data: network first ------------------ */

    // data/news/feed.json keeps its name while its contents change every
    // day. Stale-while-revalidate answered from the cache first, so the
    // news page showed yesterday's feed until a second visit.
    const FEED = 'https://www.cubinghq.online/data/news/feed.json';
    const w1 = loadWorker();
    check('the news feed is daily data', w1.isDailyData(new URL(FEED)));
    check('so is a country file', w1.isDailyData(new URL('https://www.cubinghq.online/data/news/nr/pt.json')));
    check('and the record holders', w1.isDailyData(new URL('https://www.cubinghq.online/data/records/world.json')));
    check('and the export date', w1.isDailyData(new URL('https://www.cubinghq.online/data/meta.json')));
    check('a script is not', !w1.isDailyData(new URL('https://www.cubinghq.online/news.js?v=1')));
    check('nor a page that merely mentions data', !w1.isDailyData(new URL('https://www.cubinghq.online/guides/data.html')));

    w = loadWorker({ entries: { [FEED]: 'YESTERDAY' }, network: { [FEED]: 'TODAY' } });
    res = await w.dispatch(FEED);
    eq('the feed comes from the network even when cached', res._body, 'TODAY');
    check('and the fresh copy replaces the cached one', w.store.get(FEED) === 'TODAY');

    w = loadWorker({ entries: { [FEED]: 'YESTERDAY' }, offline: true });
    res = await w.dispatch(FEED);
    eq('offline, the last feed in the cache is shown', res._body, 'YESTERDAY');

    w = loadWorker({ offline: true });
    res = await w.dispatch(FEED);
    check('offline with nothing cached, the page gets an error to show', res && res.ok === false);

    // Unchanged elsewhere: a plain asset is still stale-while-revalidate.
    w = loadWorker({
        entries: { 'https://www.cubinghq.online/logo.png': 'CACHED' },
        network: { 'https://www.cubinghq.online/logo.png': 'FRESH' },
    });
    res = await w.dispatch('https://www.cubinghq.online/logo.png');
    eq('other assets keep their strategy', res._body, 'CACHED');

    // Changing the strategy must retire the caches the old worker filled.
    check('CACHE_VERSION moved on from v22', w.version !== 'v22' && /^v\d+$/.test(w.version), w.version);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
