/* Tests "Share" on the "New PB!" notice (timer.js, timer-share.js).

   The picture has the time as it counts, +2 and all, the record it beat
   and the scramble, or the times of the average. Pressing the button is
   never a press of the timer, closing the share menu is not an error, and
   where files cannot be shared the picture is downloaded.

   Run: node scripts/test_timer_pb_share.js */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/* ---- as much of a page as the timer and the picture need ---------------- */
function page({ times, event = '333', coarse = false, canShare = true, share = async () => {}, blob = {} }) {
    const timers = new Map(), saved = [], shared = [], drawn = [];
    let clock = 0, nextTimer = 1;
    const document = {};
    class El {
        constructor(tag, id) { Object.assign(this, { tagName: tag.toUpperCase(), id: id || '', className: '', dataset: {}, style: {}, attrs: {}, children: [], parentNode: null, on: {}, _text: '' }); }
        get classList() {
            const has = c => this.className.split(' ').includes(c);
            return {
                contains: has, add: c => { if (!has(c)) this.className += ` ${c}`; },
                remove: c => { this.className = this.className.split(' ').filter(x => x !== c).join(' '); },
                toggle(c, want) { if (want) this.add(c); else this.remove(c); },
            };
        }
        get isConnected() { for (let e = this; e; e = e.parentNode) if (e === document.body) return true; return false; }
        set innerHTML(v) { this.children.forEach(c => { c.parentNode = null; }); this.children = []; this._text = v; }
        set textContent(v) { this.innerHTML = String(v); }
        get textContent() { return this._text + this.children.map(c => c.textContent).join(' '); }
        setAttribute(k, v) { this.attrs[k] = v; }
        appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c; }
        append(...all) { all.forEach(c => this.appendChild(c)); }
        remove() { if (!this.parentNode) return; this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; if (!document.activeElement.isConnected) document.activeElement = document.body; }
        contains(e) { for (; e; e = e.parentNode) if (e === this) return true; return false; }
        matches(sel) { return sel.split(',').map(s => s.trim()).some(s => (s[0] === '.' ? s.slice(1).split('.').every(c => this.classList.contains(c)) : s[0] === '#' ? this.id === s.slice(1) : this.tagName === s.toUpperCase())); }
        closest(sel) { for (let e = this; e; e = e.parentNode) if (e.matches(sel)) return e; return null; }
        all() { return this.children.flatMap(c => [c, ...c.all()]); }
        querySelector(sel) { return this.all().find(e => e.matches(sel)) || null; }
        querySelectorAll(sel) { return this.all().filter(e => e.matches(sel)); }
        addEventListener(type, fn) { (this.on[type] = this.on[type] || []).push(fn); }
        focus() { document.activeElement = this; }
        blur() { document.activeElement = document.body; }
        click() { for (let e = this; e; e = e.parentNode) (e.on.click || []).forEach(fn => fn({ target: this, stopPropagation() { }, preventDefault() { } })); }
    }
    // A canvas that keeps what is written on it.
    const ctx = {
        font: '', measureText(t) { return { width: t.length * parseInt(this.font.split(' ')[1], 10) * 0.6 }; },
        fillText(t) { drawn.push(t); }, fillRect() { }, beginPath() { }, rect() { }, fill() { },
    };
    const listeners = {};
    document.body = new El('body');
    document.activeElement = document.body;
    Object.assign(document, {
        createElement: (tag) => {
            const el = new El(tag);
            if (tag === 'canvas') Object.assign(el, { getContext: () => ctx, toBlob: done => done(blob) });
            if (tag === 'a') el.click = () => saved.push(el.download);
            return el;
        },
        querySelector: sel => document.body.querySelector(sel),
        querySelectorAll: sel => document.body.querySelectorAll(sel),
        getElementById: id => document.body.querySelector(`#${id}`),
        addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
        dispatchEvent: e => (listeners[e.type] || []).forEach(fn => fn(e)),
    });
    for (const id of ['timer-view', 'timer-display-text', 'cs-pb-toast', 'cs-solve-actions', 'cs-act-plus2', 'cs-act-dnf', 'cs-act-delete', 'cs-manual-input']) document.body.appendChild(new El('div', id));
    document.getElementById('timer-view').className = 'view active';
    document.getElementById('cs-pb-toast').hidden = true;
    const solves = times.map((t, i) => ({ id: `s${i}`, time: t, penalty: '', scramble: `old${i}`, event, timestamp: 1000 + i }));
    const storage = { cstimer_data_v2: JSON.stringify({ sessions: { a: { id: 'a', name: 'Main', event, solves } }, sessionOrder: ['a'], activeSession: 'a', settings: { spacebarHold: 0 } }) };
    const window = {
        document, console: { ...console, warn() { } }, performance: { now: () => clock },
        localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
        CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
        setTimeout: (fn, ms) => { timers.set(nextTimer, { fn, at: clock + (ms || 0) }); return nextTimer++; },
        clearTimeout: id => timers.delete(id),
        requestAnimationFrame: () => 1, cancelAnimationFrame() { },
        getComputedStyle: () => ({ color: 'rgb(1, 2, 3)' }),
        matchMedia: () => ({ matches: coarse }),
        navigator: { canShare: canShare ? () => true : undefined, share: async (data) => { shared.push(data); return share(); } },
        File: class { constructor(parts, name, o) { Object.assign(this, { parts, name, type: o.type }); } },
        URL: { createObjectURL: () => 'blob:x', revokeObjectURL() { } },
        ScrambleEngine: { get: async () => "R U R' F2", normalizeAlgFor: (p, a) => a, applyViz() { } },
    };
    window.window = window; window.self = window;
    vm.createContext(window);
    for (const file of ['timer-core.js', 'cube-stats.js', 'timer-pbs.js', 'timer-share.js', 'timer.js']) vm.runInContext(read(file), window, { filename: file });
    const TM = window.TimerModule, $ = sel => document.querySelector(sel);
    const p = {
        document, TM, saved, shared, drawn, $,
        ready: TM.init(),
        notice: () => !$('#cs-pb-toast').hidden,
        btn: () => $('.cs-pb-share'),
        wait(ms) {
            const end = clock + ms;
            for (;;) {
                const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) break;
                timers.delete(due[0]); clock = due[1].at; due[1].fn();
            }
            clock = end;
        },
        /** @returns whether the page kept the key for itself */
        key(name, more) {
            let kept = false;
            const e = Object.assign({ key: name, code: name === ' ' ? 'Space' : name, target: document.activeElement, preventDefault() { kept = true; }, stopPropagation() { } }, more);
            for (const type of ['keydown', 'keyup']) (listeners[type] || []).forEach(fn => fn(Object.assign(e, { type })));
            return kept;
        },
        solve(ms) { TM.externalStart(clock); clock += ms; TM.externalStop(ms); p.wait(100); },
        async press() { p.drawn.length = 0; p.btn().click(); for (let i = 0; i < 10; i++) await null; },
    };
    return p;
}
const open = async (o) => { const p = page(o); await p.ready; await null; p.wait(100); return p; };
const has = (p, ...texts) => texts.every(t => p.drawn.includes(t));

(async () => {
    /* ---- a single --------------------------------------------------------- */
    {
        const p = await open({ times: [12000, 13000] });
        p.solve(9870);
        check('a record has a "Share"', p.notice() && p.btn() && p.btn().textContent === 'Share');
        await p.press();
        check('the picture: event, time, the record before, the scramble, the address',
            has(p, '3x3x3 · Single', '9.87', 'was 12.00', "R U R' F2", 'www.thecubinghq.com'), p.drawn.join(' | '));
        check('on a computer it is downloaded', p.saved.join() === 'cubinghq-3x3x3-single-9.87.png' && !p.shared.length, p.saved.join());
        check('then the notice is out of the way', !p.notice());
        p.solve(15000);
        check('a slower time has no notice', !p.notice());
    }

    /* ---- +2 and DNF ------------------------------------------------------- */
    {
        const p = await open({ times: [12000, 13000] });
        p.solve(9000);
        p.$('#cs-act-plus2').click();
        check('a +2 that is still a record keeps the notice, with the new time', p.notice() && p.$('#cs-pb-toast').textContent.includes('11.00'), p.$('#cs-pb-toast').textContent);
        await p.press();
        check('the picture counts the +2 and says so', has(p, '11.00+', 'was 12.00') && !p.drawn.includes('9.00'), p.drawn.join(' | '));

        const q = await open({ times: [10000, 13000] });
        q.solve(9000);
        q.key('2');
        check('a +2 that is no record any more takes the notice away', !q.notice());
        const d = await open({ times: [10000, 13000] });
        d.solve(9000);
        d.$('#cs-act-dnf').click();
        check('so does a DNF', !d.notice());

        // Single and Ao5; with the +2 only the Ao5 is left, and without it both are back.
        const r = await open({ times: [20000, 10000, 18000, 16000, 14000] });
        r.solve(9000);
        r.$('#cs-act-plus2').click();
        check('what is left of two records', /Ao5/.test(r.$('#cs-pb-toast').textContent) && !/Single/.test(r.$('#cs-pb-toast').textContent), r.$('#cs-pb-toast').textContent);
        r.$('#cs-act-plus2').click();
        check('and both again without the +2', /Single.*9\.00.*was 10\.00/.test(r.$('#cs-pb-toast').textContent), r.$('#cs-pb-toast').textContent);
    }

    /* ---- averages ---------------------------------------------------------- */
    {
        const p = await open({ times: [30000, 10000, 25000, 25000, 20000] });
        p.solve(15000);
        check('only the Ao5 is a record', !/Single/.test(p.$('#cs-pb-toast').textContent));
        await p.press();
        check('the picture of an average has its five times and no scramble',
            has(p, '3x3x3 · Ao5', '20.00', 'was 23.33', '(10.00)', '25.00', '(25.00)', '15.00') && !p.drawn.includes("R U R' F2"), p.drawn.join(' | '));

        const m = await open({ event: '666', times: [180000, 230000, 220000, 200000] });
        m.solve(190000);
        await m.press();
        check('a mean of 3 has its three times, none in brackets', has(m, '6x6x6 · Mean-3', '3:23.33', '3:10.00', '3:40.00', '3:20.00', 'was 3:30.00'), m.drawn.join(' | '));
        check('a time over a minute makes a file name that any system takes', /^cubinghq-6x6x6-mean-3-3-23\.33\.png$/.test(m.saved[0]), m.saved[0]);

        const b = await open({ times: [20000, 10000, 18000, 16000, 14000] });
        b.solve(9000);
        await b.press();
        check('two records at once: the single whole, the average in a line', has(b, '3x3x3 · Single', '9.00') && b.drawn.some(t => /^Ao5 .* · was /.test(t)), b.drawn.join(' | '));
    }

    /* ---- the button and the timer ------------------------------------------- */
    {
        const p = await open({ times: [12000, 13000] });
        p.solve(9000);
        check('the first Tab goes to it', p.key('Tab') && p.document.activeElement === p.btn());
        check('Space on it is its own, not the timer\'s', !p.key(' ') && p.TM.getPhase() === 'idle', p.TM.getPhase());
        p.wait(20000);
        check('the notice stays while it has the focus', p.notice());
        p.document.activeElement.blur();
        p.wait(7100);
        check('and goes after', !p.notice());

        const q = await open({ times: [12000, 13000] });
        q.solve(9000);
        q.wait(6800);
        check('seven seconds without touching it', q.notice());
        q.wait(300);
        check('...and it is gone', !q.notice());
        q.solve(8000);
        q.TM.externalStart(0);
        check('it is never over a running clock', !q.notice());
    }

    /* ---- the share menu ------------------------------------------------------ */
    {
        const phone = { times: [12000, 13000], coarse: true };
        const p = await open(phone);
        p.solve(9000);
        await p.press();
        check('a phone gets its share menu, with the picture', p.shared.length === 1 && p.shared[0].files[0].type === 'image/png' && !p.saved.length);

        const no = await open({ ...phone, share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } });
        no.solve(9000);
        await no.press();
        check('closing it is no error: the button is as it was', no.notice() && no.btn().textContent === 'Share' && !no.saved.length);
        await no.press();
        check('and it can be pressed again', no.shared.length === 2);

        const bad = await open({ ...phone, share: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } });
        bad.solve(9000);
        await bad.press();
        check('a menu that does not open: downloaded', bad.saved.length === 1);
        const old = await open({ ...phone, canShare: false });
        old.solve(9000);
        await old.press();
        check('a browser that does not share files: downloaded', old.saved.length === 1 && !old.shared.length);
        const none = await open({ ...phone, blob: null });
        none.solve(9000);
        await none.press();
        check('no picture at all: it says so', none.notice() && /could not/.test(none.btn().textContent));
    }

    /* ---- long scrambles -------------------------------------------------------- */
    {
        const { wrap } = require(path.join(ROOT, 'timer-share.js'));
        const ctx = { measureText: t => ({ width: t.length }) };
        const seven = Array.from({ length: 100 }, (_, i) => ['3Rw2', "U'", 'Bw'][i % 3]).join(' ');
        const lines = wrap(ctx, seven, 40);
        check('a 7x7 scramble is whole, in lines that fit', lines.join(' ') === seven && lines.every(l => l.length <= 40));
        const sq1 = '(1,0)/(3,-3)/(-1,2)/(0,-3)/(4,0)/';
        check('a Square-1 one without spaces too', wrap(ctx, sq1, 12).join('') === sq1 && wrap(ctx, sq1, 12).every(l => l.length <= 12), wrap(ctx, sq1, 12).join(' | '));
        check('the lines of a Megaminx one stay', wrap(ctx, "R++ D-- U\nR-- D++ U'", 40).join('|') === "R++ D-- U|R-- D++ U'");
    }

    /* ---- the pages and the strings ------------------------------------------------ */
    const html = read('timer.html');
    check('timer.html loads it before the timer', html.indexOf('src="timer-share.js') > 0 && html.indexOf('src="timer-share.js') < html.indexOf('src="timer.js'));
    check('it sends nothing', !/fetch\(|XMLHttpRequest|sendBeacon|https?:/.test(read('timer-share.js')));
    for (const key of ['pb.share', 'pb.shareFail']) {
        check(`${key} in every language`, read('i18n.js').split(`'${key}':`).length === 3 && ['i18n-es.js', 'i18n-pl.js'].every(f => read(f).includes(`'${key}':`)));
    }
    check('Brazil has its own word for it', /'pb\.share': "Compartilhar"/.test(read('i18n-pt-br.js')));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
