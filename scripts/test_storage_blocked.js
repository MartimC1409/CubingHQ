/* Tests that the site opens on the page that was asked for when the browser
   blocks site data. There, touching localStorage or sessionStorage throws a
   SecurityError, and one such error while app.js was starting left the page
   empty or half built.

   The whole app.js runs here on a stand-in page, once for each address.

   Run: node scripts/test_storage_blocked.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

const APP = new vm.Script(read('app.js'), { filename: 'app.js' });
const FORMAT = new vm.Script(read('record-format.js'), { filename: 'record-format.js' });

/** An element that takes anything done to it and remembers its listeners. */
function element() {
    const on = {}, classes = new Set();
    const own = {
        on, style: {}, dataset: {}, value: '', textContent: '', innerHTML: '', checked: false, children: [], options: [],
        classList: {
            add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)),
            contains: c => classes.has(c), toggle: (c, f = !classes.has(c)) => { if (f) classes.add(c); else classes.delete(c); return f; },
        },
        addEventListener: (type, fn) => { (on[type] = on[type] || []).push(fn); },
        querySelectorAll: () => [], querySelector: () => null, closest: () => null, getAttribute: () => null,
        fire: type => (on[type] || []).forEach(fn => fn({ type, target: own, preventDefault() { }, stopPropagation() { } })),
    };
    return new Proxy(own, { get: (o, k) => (k in o || typeof k === 'symbol' ? o[k] : () => { }) });
}

/** A storage that works, kept in an object. */
function working(data = {}) {
    return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; } };
}

/** Opens one address. storage = null is a browser that blocks site data. */
async function open(hash, storage) {
    const nodes = {}, errors = [];
    const $ = sel => nodes[sel] || (nodes[sel] = element());
    const doc = element();
    Object.assign(doc, { querySelector: $, getElementById: id => (id === 'boot-view-style' ? null : $('#' + id)), createElement: element, documentElement: element(), body: element(), head: element(), readyState: 'loading' });
    const win = element();
    const box = {
        document: doc, location: { hash, origin: 'https://x.test', pathname: '/', search: '', href: 'https://x.test/' + hash },
        history: { replaceState() { }, pushState() { } }, navigator: { userAgent: '', language: 'en' },
        console: { log() { }, warn() { }, error: (...a) => errors.push(a.map(String).join(' ')) },
        fetch: () => new Promise(() => { }), setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { }, requestAnimationFrame: () => 0,
        addEventListener: win.addEventListener, removeEventListener() { }, scrollTo() { }, matchMedia: () => ({ matches: false, addEventListener() { } }),
        URLSearchParams, URL, AbortController, CustomEvent: class { }, Event: class { }, Audio: class { }, crypto: globalThis.crypto, confirm: () => true,
    };
    box.window = box.self = box;
    const ctx = vm.createContext(box);
    // Defined from inside: an error thrown by a getter of the host would reach
    // the page as "localStorage is not defined".
    box.testStorage = storage;
    vm.runInContext(`for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { get() {
        if (testStorage) return testStorage;
        throw Object.assign(new Error("Failed to read the '" + name + "' property from 'Window'"), { name: 'SecurityError' });
    } });`, ctx);
    const rejected = e => errors.push(String(e));
    process.on('unhandledRejection', rejected);
    const attempt = fn => { try { fn(); } catch (e) { errors.push(String(e.stack || e).split('\n').slice(0, 2).join(' ')); } };
    attempt(() => { FORMAT.runInContext(ctx); APP.runInContext(ctx); doc.fire('DOMContentLoaded'); });
    await new Promise(r => setImmediate(r));
    attempt(() => { doc.fire('click'); doc.fire('keydown'); });
    await new Promise(r => setImmediate(r));
    process.off('unhandledRejection', rejected);
    const views = () => Object.keys(nodes).filter(s => /-view$/.test(s) && nodes[s].classList.contains('active'));
    return { $, errors, views, attempt };
}

const PAGES = {
    '': 'home', '#home': 'home', '#simulation': 'setup', '#history': 'setup', '#stats': 'statistics', '#records': 'records', '#competitions': 'competitions',
    '#algorithms': 'algorithms', '#practice': 'practice', '#battle': 'battle', '#friends': 'friends', '#sor': 'sor', '#fights': 'fights', '#news': 'news',
    '#vcube': 'vcube', '#gen3d': 'gen3d', '#tutorial': 'tutorial', '#trainers': 'trainers',
};

(async () => {
    for (const [hash, view] of Object.entries(PAGES)) {
        for (const blocked of [true, false]) {
            const page = await open(hash, blocked ? null : working());
            const where = `${hash || 'no hash'}, storage ${blocked ? 'blocked' : 'working'}`;
            check(`${where}: opens its own page`, page.views().join() === `#${view}-view`, page.views());
            check(`${where}: nothing fails`, page.errors.length === 0, page.errors);
        }
    }

    // The controls that remember something still work, for this visit.
    {
        const page = await open('#simulation', null);
        const { $, attempt } = page;
        $('#comp-volume-slider').value = '70';
        attempt(() => $('#comp-volume-slider').fire('input'));
        attempt(() => $('#mute-noise-btn').fire('click'));
        check('blocked: the noise can still be muted', $('#mute-icon-on').style.display === 'none' && page.errors.length === 0, page.errors);
        attempt(() => $('#back-to-setup-btn').fire('click'));
        check('blocked: the way back to the setup still works', page.errors.length === 0, page.errors);
    }

    // And with storage, what is kept is the same as always.
    {
        const data = { 'sc-comp-volume': '0.2', 'sc-comp-muted': 'true' };
        const { $, attempt, errors } = await open('#simulation', working(data));
        check('working: volume and mute are restored', $('#comp-volume-slider').value === 20 && $('#mute-icon-on').style.display === 'none', $('#comp-volume-slider').value);
        $('#comp-volume-slider').value = '70';
        attempt(() => { $('#comp-volume-slider').fire('input'); $('#mute-noise-btn').fire('click'); });
        check('working: volume and mute are saved', data['sc-comp-volume'] === '0.7' && data['sc-comp-muted'] === 'false' && errors.length === 0, data);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
