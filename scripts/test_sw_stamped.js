/* Tests what the service worker does with a file whose ?v= is the stamp of
   its content: answered from the cache without asking the server, and never
   kept under a stamp it does not have.

   Run: node scripts/test_sw_stamped.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stampOf, REF } = require('../api/_lib/stamps.js');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://www.thecubinghq.com';

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function eq(label, got, want) {
    check(label, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

/** The worker, with a browser cache (`http`) and a server (`server`) that say what each URL holds. */
function loadWorker({ stored = {}, http = {}, server = {}, offline = false } = {}) {
    const store = new Map(Object.entries(stored));
    const listeners = {}, asked = [];
    const answer = (body) => new Proxy(new Response(body), {
        // A Response made here has type 'default'; one fetched from the site is 'basic'.
        get: (res, key) => (key === 'type' ? 'basic' : key === 'clone' ? () => answer(body) : typeof res[key] === 'function' ? res[key].bind(res) : res[key]),
    });
    const cache = {
        match: async ({ url }) => (store.has(url) ? answer(store.get(url)) : undefined),
        put: async ({ url }, res) => { store.set(url, await res.text()); },
        add: async () => { },
    };
    const ctx = {
        caches: { open: async () => cache, keys: async () => [], delete: async () => true },
        fetch: async ({ url }, { cache: mode } = {}) => {
            if (mode === 'force-cache' && url in http) return answer(http[url]);
            asked.push(url);
            if (offline) throw new TypeError('Failed to fetch');
            return url in server ? answer(server[url]) : new Response('', { status: 404 });
        },
        Response, URL, crypto, Uint8Array,
        self: {
            addEventListener(type, fn) { listeners[type] = fn; },
            skipWaiting() { }, clients: { claim() { } }, location: { origin: SITE },
        },
    };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), ctx);
    return {
        store, asked,
        async get(url) {
            let answered = null;
            listeners.fetch({ request: { url, method: 'GET', mode: 'no-cors' }, respondWith: (p) => { answered = p; } });
            const res = await answered;
            const text = res.ok ? await res.text() : null;
            await new Promise(done => setTimeout(done, 5));   // the copy is kept behind the answer
            return text;
        },
    };
}

(async () => {
    const NOW = 'const release = 2; // ção', BEFORE = 'const release = 1;';
    const url = `${SITE}/app.js?v=${stampOf(NOW)}`, old = `${SITE}/app.js?v=${stampOf(BEFORE)}`;

    let w = loadWorker({ server: { [url]: NOW } });
    eq('the first time, the file comes from the server', await w.get(url), NOW);
    eq('and the second time', await w.get(url), NOW);
    eq('the server was asked only once', w.asked.length, 1);

    w = loadWorker({ stored: { [old]: BEFORE }, server: { [url]: NOW } });
    eq('a file that changed is the new one at once', await w.get(url), NOW);

    w = loadWorker({ http: { [url]: NOW } });
    eq('what the browser already has is used', await w.get(url), NOW);
    eq('without asking the server', w.asked.length, 0);
    eq('and is kept', w.store.get(url), NOW);

    // A page from before a deploy asks for the old stamp and the server,
    // which looks only at the name, answers with the new file.
    w = loadWorker({ server: { [old]: NOW } });
    eq('a file that is not what its stamp says still answers', await w.get(old), NOW);
    check('but is not kept', !w.store.has(old));

    w = loadWorker({ http: { [old]: NOW }, server: { [old]: BEFORE } });
    eq('nor taken from the browser when the server has the right one', await w.get(old), BEFORE);
    eq('which is the one kept', w.store.get(old), BEFORE);

    w = loadWorker({ server: {} });
    eq('a missing file is an error', await w.get(url), null);
    eq('and is not kept', w.store.size, 0);

    w = loadWorker({ stored: { [url]: NOW }, offline: true });
    eq('offline, the kept copy answers', await w.get(url), NOW);
    w = loadWorker({ stored: { [old]: BEFORE }, offline: true });
    eq('and never another version', await w.get(url), null);

    // The worker reads the same stamps the pages are written with.
    const refs = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(REF)];
    const [, , name, stamp] = refs.find(r => r[2] === 'style.css');
    const real = `${SITE}/${name}?v=${stamp}`;
    w = loadWorker({ server: { [real]: fs.readFileSync(path.join(ROOT, name), 'utf8') } });
    await w.get(real); await w.get(real);
    eq('a stylesheet of the home page is asked for once', w.asked.length, 1);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
