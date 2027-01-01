/* Tests the "Today" card of the home page (home-today.js): the last
   session, the daily challenge and today's training, for somebody with
   times on this device, with the real statistics, challenge and plan.

   Without times the card stays hidden. With them: the mean is the one the
   timer shows, and Continue opens that session; the challenge stops asking
   once it is done, and asks again the next day; the training says how many
   minutes are done. The room for the card is taken before the page is
   drawn, and the times are only read after it.

   Run: node scripts/test_home_today.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const Stats = require(path.join(ROOT, 'cube-stats.js'));
const Core = require(path.join(ROOT, 'timer-core.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

const KEY = 'cstimer_data_v2';
const NOW = Date.UTC(2027, 0, 1, 12);
const html = read('index.html');
const card = (html.match(/<section [^>]*id="home-today"[\s\S]*?<\/section>/) || [''])[0];
const inline = (html.slice(html.indexOf(card) + card.length).match(/^\s*(?:<!--[\s\S]*?-->\s*)?<script>([\s\S]*?)<\/script>/) || [])[1] || '';

/* ---- as much of a page as the card needs --------------------------------- */
function page(storage, { home = true, now = NOW } = {}) {
    const els = {}, docOn = {}, winOn = {}, queue = [];
    let reads = 0;
    for (const [, id] of card.matchAll(/id="([^"]+)"/g)) els[id] = { id, hidden: id === 'home-today', textContent: '', attrs: {}, dataset: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    els['home-view'] = { classList: { contains: c => c === 'active' && home } };
    const clock = { now };
    class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
    const window = {
        console, Date: FakeDate,
        localStorage: { getItem: k => { if (k === KEY) reads++; return k in storage ? storage[k] : null; }, setItem: (k, v) => { storage[k] = String(v); } },
        document: { visibilityState: 'visible', documentElement: { lang: 'en' }, getElementById: id => els[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener: (t, f) => { (docOn[t] = docOn[t] || []).push(f); }, dispatchEvent() { } },
        location: { hash: '' }, addEventListener: (t, f) => { (winOn[t] = winOn[t] || []).push(f); },
        requestAnimationFrame: f => queue.push(f), setTimeout: f => queue.push(f), clearTimeout() { },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    const run = (code, filename) => vm.runInContext(code, window, { filename });
    run(inline, 'index.html');
    const atParse = { hidden: els['home-today'].hidden };
    for (const f of ['cube-stats.js', 'timer-core.js', 'timer.js', 'daily.js', 'tr-core.js', 'tr-evo.js', 'home-today.js']) run(read(f), f);
    return {
        els, storage, atParse, clock, window,
        reads: () => reads,
        refresh() { window.HomeToday.refresh(); return this; },
        settle() { while (queue.length) queue.shift()(); return this; },
        fire(where, type, e) { ((where === 'doc' ? docOn : winOn)[type] || []).forEach(f => f(e || { type })); return this; },
    };
}
const solve = (time, timestamp, penalty = '') => ({ id: `s${timestamp}`, time, penalty, scramble: 'R U', timestamp });
const MAIN = [solve(12340, 1000, '+2'), solve(9000, 2000), solve(15000, 3000, 'DNF'), solve(11000, 4000)];
const data = (sessions, activeSession) => JSON.stringify({ sessions: Object.fromEntries(sessions.map(s => [s.id, s])), sessionOrder: sessions.map(s => s.id), settings: {}, activeSession: activeSession || sessions[0].id });
const main = { id: 'a', name: 'Main', event: '333', solves: MAIN };
const show = (storage, more) => page(storage, more).refresh().settle();

/* ---- the page ------------------------------------------------------------ */
check('the home page has the card, hidden', /^<section [^>]*id="home-today"[^>]* hidden>/.test(card));
check('...the first thing on it', html.indexOf(card) > html.indexOf('id="home-view"') && html.indexOf(card) < html.indexOf('vg-hero hx-hero'));
check('...with its room taken by a script right behind it', /reserve/.test(inline));
check('home-today.js loads before app.js and after what it reads', ['daily.js', 'tr-evo.js', 'home-today.js', 'app.js'].map(f => html.indexOf(`<script src="${f}?`)).every((x, i, all) => x > 0 && (!i || x > all[i - 1])));
check('going back to the home page brings it up to date', /viewName === 'home' && window\.HomeToday\) window\.HomeToday\.refresh\(\)/.test(read('app.js')));

/* ---- a first visit -------------------------------------------------------- */
for (const [what, storage] of [['nothing stored', {}], ['a timer opened and never used', { [KEY]: data([{ id: 'a', name: 'Session 1', event: '333', solves: [] }]) }], ['something unreadable', { [KEY]: '{"solves":[{' }]]) {
    const p = show(storage);
    check(`${what}: no card`, p.els['home-today'].hidden);
}

/* ---- the last session ------------------------------------------------------ */
{
    const p = page({ [KEY]: data([main]) });
    check('with times, the room is there before anything else runs', p.atParse.hidden === false);
    const before = p.reads();
    p.refresh();
    check('the times are not worked out before the page is drawn', !('ready' in p.els['home-today'].dataset) && p.reads() === before + 1);
    p.settle();
    check('...and are after', 'ready' in p.els['home-today'].dataset && !p.els['home-today'].hidden);
    check("the mean is the timer's", p.els['hd-last'].textContent === Core.fmt(Stats.getMean(MAIN)) && p.els['hd-last'].textContent === '11.45', p.els['hd-last'].textContent);
    check('...with its event', /^3x3x3 · mean$/.test(p.els['hd-last-note'].textContent), p.els['hd-last-note'].textContent);
    check('Continue opens that session', p.els['hd-last-go'].attrs.href === 'timer.html#session/a', p.els['hd-last-go'].attrs.href);
}
{
    const two = { id: 'b c', name: 'Two', event: '222', solves: [solve(3000, 9000), solve(5000, 500)] };
    const p = show({ [KEY]: data([main, two], 'a') });
    check('the session with the newest solve, not the selected one', p.els['hd-last'].textContent === '4.00' && p.els['hd-last-go'].attrs.href === 'timer.html#session/b%20c');
    const daily = { id: 'd', name: 'Daily challenge', event: '333', daily: true, solves: [solve(20000, 99000)] };
    check("the challenge's own session has its own line", show({ [KEY]: data([main, daily], 'd') }).els['hd-last'].textContent === '11.45');
    check('...unless there is no other', show({ [KEY]: data([daily]) }).els['hd-last'].textContent === '20.00');
    check('nothing but DNFs: a dash, as on the timer', show({ [KEY]: data([{ id: 'a', event: '333', solves: [solve(9000, 1, 'DNF')] }]) }).els['hd-last'].textContent === '—');
}

/* ---- the daily challenge ---------------------------------------------------- */
{
    const p = show({ [KEY]: data([main]) });
    const todo = p.els['hd-daily'].textContent, go = p.els['hd-daily-go'].textContent;
    check('the challenge is to be done', todo === 'Not done yet' && go === 'Do it' && /id="hd-daily-go" href="timer\.html#daily"/.test(card), todo);
    p.storage.chq_daily_done = JSON.stringify({ date: '2027-01-01', time: 9870, penalty: '+2' });
    p.fire('win', 'pageshow').settle();
    check('done: its time, and it no longer asks', p.els['hd-daily'].textContent === '11.87+' && p.els['hd-daily-go'].textContent !== go, p.els['hd-daily'].textContent);
    p.clock.now += 86400000;
    p.fire('doc', 'visibilitychange').settle();
    check('the next day it asks again', p.els['hd-daily'].textContent === todo && p.els['hd-daily-go'].textContent === go);
}

/* ---- today's training --------------------------------------------------------- */
{
    const d = new Date(NOW), day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const blocks = [{ min: 4 }, { min: 10 }, { min: 16 }];
    const plan = (more) => show({ [KEY]: data([main]), cubinghq_tr_plan: JSON.stringify(Object.assign({ min: 30, for: 30, day, blocks, done: [] }, more)) }).els;
    const none = show({ [KEY]: data([main]) }).els;
    check('no plan yet: start', none['hd-plan'].textContent === 'Not done yet' && none['hd-plan-go'].textContent === 'Start');
    check('a plan only looked at: start', plan({})['hd-plan-go'].textContent === 'Start');
    const some = plan({ done: [0, 1] });
    check('part of it: the minutes, and go on', some['hd-plan'].textContent === '14 of 30 min' && some['hd-plan-go'].textContent === 'Continue', some['hd-plan'].textContent);
    check('all of it: nothing more to ask', plan({ done: [0, 1, 2] })['hd-plan'].textContent === '30 of 30 min' && plan({ done: [0, 1, 2] })['hd-plan-go'].textContent === 'Open');
    check("yesterday's does not count", plan({ day: '2026-12-31', done: [0] })['hd-plan'].textContent === 'Not done yet');
    check('it links to the plan', /id="hd-plan-go" href="#trainers\/plan"/.test(card));
}

/* ---- when it is not the home page ---------------------------------------------- */
{
    const p = page({ [KEY]: data([main]) }, { home: false });
    p.fire('win', 'pageshow').fire('doc', 'visibilitychange').settle();
    check('on another page of the site nothing is worked out', !('ready' in p.els['home-today'].dataset));
}

/* ---- timer.html#session/… --------------------------------------------------------- */
(async () => {
    const open = async (hash) => {
        const p = page({ [KEY]: data([main, { id: 'b c', name: 'Two', event: '222', solves: [] }], 'a') });
        p.window.location = { hash, pathname: '/timer.html', search: '' };
        p.window.history = { replaceState(a, b, url) { p.url = url; } };
        p.window.ScrambleEngine = { get: async () => 'R U', normalizeAlgFor: (x, a) => a, applyViz() { } };
        try { await p.window.TimerModule.init(); } catch (e) { /* this page has no timer to draw */ }
        return { active: p.window.TimerModule.state.activeSession, url: p.url };
    };
    const asked = await open('#session/b%20c');
    check('the timer opens the session it was asked for', asked.active === 'b c', asked.active);
    check('...once: a reload stays where the person went next', asked.url === '/timer.html', asked.url);
    check('a session that is gone: the selected one', (await open('#session/zzz')).active === 'a');
    check('a broken link: the selected one', (await open('#session/%E0%A4%A')).active === 'a');
    check('no session asked for: the selected one, and the address as it was', (await open('#daily')).active === 'a' && (await open('#daily')).url === undefined);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
