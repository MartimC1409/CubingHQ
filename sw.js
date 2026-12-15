/* ============================================================
   CubingHQ — service worker
   ------------------------------------------------------------
   Makes the site installable and usable offline once it has been
   visited. Deliberately conservative, because a service worker
   persists on the live site and a bad strategy strands people on
   stale code:

     - navigations      -> network-first (deploys take effect at once)
     - /data/ (news, records, ranks, meta)
                        -> network-first, the cache only when offline
     - same-origin ?v=  -> cache-first on the exact URL: the ?v= is a hash
                           of the file's bytes (scripts/version_assets.js),
                           so a cached copy of that URL can never be stale
     - other same-origin GET
                        -> stale-while-revalidate
     - cross-origin     -> untouched, straight to the network

   Bump CACHE_VERSION to retire every previous cache.
   ============================================================ */

const CACHE_VERSION = 'v24';
const CACHE_NAME = `cubinghq-${CACHE_VERSION}`;

// Enough to boot the app offline on a first visit. Runtime caching picks up
// the rest — the scripts and stylesheets are requested with ?v= cache
// busters, so listing them here would go stale the moment one is bumped.
const PRECACHE_URLS = [
    '/index.html',
    '/timer.html',
    // The static content pages. Small, rarely change, and the footer links to
    // them from every page — so a visitor offline on the timer can still open
    // the privacy policy.
    '/about.html',
    '/contact.html',
    '/privacy.html',
    '/cookies.html',
    '/refunds.html',
    '/terms.html',
    '/guides/index.html',
    '/manifest.webmanifest',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/icon-maskable-512.png',
    '/icons/apple-touch-icon-180.png',
];

// Paths this worker must not touch. The admin pages are not part of the app
// shell; /_vercel/ is Vercel's own analytics endpoint, which is same-origin and
// would otherwise be cached stale-while-revalidate — an analytics script served
// from cache is pointless at best and misleading at worst.
//
// /api/ is the same: accounts, Battle and friends are same-origin endpoints,
// and served stale-while-revalidate they would show a previous answer as if
// it were the answer to the latest request.
const EXCLUDED = [/\/admin\.html$/, /\/admin_records\.html$/, /^\/_vercel\//, /^\/api\//];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            // addAll is atomic: one 404 would reject the whole install, so
            // add individually and let a missing file be non-fatal.
            .then((cache) => Promise.all(
                PRECACHE_URLS.map((url) => cache.add(url).catch(() => {}))
            ))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((names) => Promise.all(
                names
                    .filter((name) => name.startsWith('cubinghq-') && name !== CACHE_NAME)
                    .map((name) => caches.delete(name))
            ))
            .then(() => self.clients.claim())
    );
});

function isCacheableResponse(res) {
    // 'basic' means same-origin: never store opaque cross-origin responses.
    return res && res.ok && res.type === 'basic';
}

// Network first, falling back to whatever we last stored, then to the shell.
async function handleNavigation(request) {
    const cache = await caches.open(CACHE_NAME);
    try {
        const fresh = await fetch(request);
        if (isCacheableResponse(fresh)) cache.put(request, fresh.clone());
        return fresh;
    } catch (err) {
        return (await cache.match(request))
            || (await cache.match(request, { ignoreSearch: true }))
            || (await cache.match('/index.html'))
            || Response.error();
    }
}

// A URL carrying ?v= is versioned by content: scripts/version_assets.js
// writes the first 8 hex digits of the file's sha1 into every reference,
// and scripts/test_sw_cache.js fails if any reference is out of date. So
// the URL names one exact set of bytes, and a cached copy of THAT URL is
// as good as the network's. New code still arrives at once: the page
// itself is network-first, so a deploy hands out new ?v= values, and a
// new value is a new URL that is not in the cache yet.
//
// What must never happen is answering one version with ANOTHER version's
// file (an ignoreSearch match). That used to cost real debugging time —
// screenshots of code one revision behind what had just shipped.
function isVersioned(url) {
    return url.searchParams.has('v');
}

// The generated data the daily workflow commits: the news feed, record
// holders, Sum of Ranks boards and the export's date. These keep their
// names while their contents change every day, so stale-while-revalidate
// would always answer with the previous copy and show yesterday's news
// until a second visit. Network first, with the cache as the offline copy.
function isDailyData(url) {
    return /^\/data\//.test(url.pathname);
}

async function handleDailyData(request) {
    const cache = await caches.open(CACHE_NAME);
    try {
        const fresh = await fetch(request);
        if (isCacheableResponse(fresh)) cache.put(request, fresh.clone());
        return fresh;
    } catch (err) {
        return (await cache.match(request)) || Response.error();
    }
}

// Once a new version of a file is stored, the older ones are dead weight:
// no page will ask for them again (the page is network-first). Runs in
// the background; a failure only leaves an unused entry behind.
function dropOtherVersions(cache, url) {
    const v = url.searchParams.get('v');
    return cache.keys().then((requests) => Promise.all(requests.map((req) => {
        const other = new URL(req.url);
        if (other.origin === url.origin && other.pathname === url.pathname
            && other.searchParams.has('v') && other.searchParams.get('v') !== v) {
            return cache.delete(req);
        }
        return null;
    }))).catch(() => { });
}

/**
 * Static assets.
 *
 * Versioned URLs are cache-first on the exact URL (see isVersioned): a
 * returning visit opens without asking the server about every script
 * and stylesheet. Everything else keeps stale-while-revalidate, which is
 * the right trade for a URL that never changes its name.
 */
async function handleStatic(request, url) {
    const cache = await caches.open(CACHE_NAME);

    if (isVersioned(url)) {
        // An exact match only: an ignoreSearch match would hand back a
        // DIFFERENT version of the file.
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
            const fresh = await fetch(request);
            if (isCacheableResponse(fresh)) {
                await cache.put(request, fresh.clone());
                dropOtherVersions(cache, url);
            }
            return fresh;
        } catch (err) {
            return Response.error();
        }
    }

    // Unversioned: serve what we have and refresh behind it. The
    // ignoreSearch fallback stays for this path only — it is what lets a
    // precached bare /app.js answer a request that picked up a query.
    const cached = (await cache.match(request))
        || (await cache.match(request, { ignoreSearch: true }));

    const network = fetch(request)
        .then((res) => {
            if (isCacheableResponse(res)) cache.put(request, res.clone());
            return res;
        })
        .catch(() => null);

    if (cached) return cached;
    return (await network) || Response.error();
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // Cross-origin (WCA API, Firebase, cubing.js CDN, fonts, Chart.js): leave
    // it alone entirely so nothing is ever served stale or opaque.
    if (url.origin !== self.location.origin) return;

    if (EXCLUDED.some((re) => re.test(url.pathname))) return;

    if (request.mode === 'navigate') {
        event.respondWith(handleNavigation(request));
        return;
    }

    if (isDailyData(url)) {
        event.respondWith(handleDailyData(request));
        return;
    }

    event.respondWith(handleStatic(request, url));
});

// Lets a page ask a waiting worker to take over immediately.
self.addEventListener('message', (event) => {
    if (event.data === 'skip-waiting') self.skipWaiting();
});
