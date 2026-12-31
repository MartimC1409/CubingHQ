/* Lets the owner of the panel see what an agent's browser is showing.

   scripts/scout.js run loads this into every node program it starts. When
   one of them opens a browser with Playwright, the page it used last is
   photographed every few seconds into the file named by SCOUT_SCREEN, and
   scout.js takes it from there. Nothing is sent from here, no error of
   ours reaches the program, and nothing here keeps it from ending. */
'use strict';

const Module = require('module');

const FILE = process.env.SCOUT_SCREEN;
const EVERY = Number(process.env.SCOUT_SCREEN_MS) || 2500;
const PLAYWRIGHT = /(^|[\\/])(playwright|playwright-core|playwright-chromium|@playwright[\\/]test)([\\/]index\.m?js)?$/;
const MAX = 300 * 1024;

const browsers = new Set();
let busy = false, last = '';

async function look() {
    if (busy) return;
    const pages = [...browsers].flatMap(browser => browser.contexts()).flatMap(context => context.pages()).filter(page => !page.isClosed() && page.url() !== 'about:blank');
    const page = pages.at(-1);
    if (!page) return;
    busy = true;
    try {
        const fs = require('fs');
        let shot = await page.screenshot({ type: 'jpeg', quality: 55, scale: 'css', caret: 'initial', timeout: 2000 });
        if (shot.length > MAX) shot = await page.screenshot({ type: 'jpeg', quality: 25, scale: 'css', caret: 'initial', timeout: 2000 });
        const now = shot.toString('latin1');
        if (now !== last && shot.length <= MAX) {
            last = now;
            const { pathname, hash } = new URL(page.url());
            fs.writeFileSync(FILE.replace(/\.jpg$/, '.txt'), pathname + hash);
            // In one move: nobody reads half a picture.
            fs.writeFileSync(`${FILE}.${process.pid}`, shot);
            fs.renameSync(`${FILE}.${process.pid}`, FILE);
        }
    } catch (e) { /* the page went away, or was busy: next time */ } finally { busy = false; }
}

let timer = null;
function follow(browser) {
    if (!browser || typeof browser.contexts !== 'function') return;
    browsers.add(browser);
    browser.on('disconnected', () => browsers.delete(browser));
    timer = timer || setInterval(look, EVERY).unref();
}

/** The same launch, that also tells us about the browser. */
function watch(kind) {
    if (!kind || kind.scoutWatched) return;
    for (const name of ['launch', 'connect', 'connectOverCDP']) {
        const real = kind[name];
        if (typeof real !== 'function') continue;
        kind[name] = async function (...args) {
            const browser = await real.apply(this, args);
            try { follow(browser); } catch (e) { /* it works without us */ }
            return browser;
        };
    }
    Object.defineProperty(kind, 'scoutWatched', { value: true });
}

if (FILE) {
    const real = Module._load;
    Module._load = function (name, ...rest) {
        const loaded = real.call(this, name, ...rest);
        if (typeof name === 'string' && PLAYWRIGHT.test(name)) try { for (const kind of ['chromium', 'firefox', 'webkit']) watch(loaded[kind]); } catch (e) { /* it works without us */ }
        return loaded;
    };
}
