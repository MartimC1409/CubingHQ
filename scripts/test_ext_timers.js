/* Tests the competition timers as the timer's input (ext-timers.js).

   Stackmat: packets of Gen 3 and Gen 4, and their checksums; then the
   audio itself, synthesised here as a sound card records it (1200 baud
   serial, either polarity, at 44.1 and 48 kHz, through an AC-coupled
   input that sags on long runs, with noise) and decoded back into the
   same packets. GAN Smart Timer: the CRC, the events, a bad CRC. Then
   what a whole solve does to the timer (one start, one stop with the
   timer's own time, and a stopped Stackmat never stopping the next
   solve), TimerCore's external start and stop, and the page.

   Run: node scripts/test_ext_timers.js */

'use strict';

const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const X = require(path.join(ROOT, 'ext-timers.js'));

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${extra}` : '')); }
}

/* ---- Stackmat packets ------------------------------------------------ */
// status, the digits of the time (5 for Gen 3, 6 for Gen 4), checksum, LF, CR
function packet(status, ms, gen) {
    const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60;
    const d = [m, Math.floor(s / 10), s % 10, Math.floor(ms / 100) % 10, Math.floor(ms / 10) % 10];
    if (gen === 4) d.push(ms % 10);
    const sum = d.reduce((a, b) => a + b, 0);
    return [status.charCodeAt(0), ...d.map(x => x + 48), 64 + sum, 10, 13];
}
{
    const g3 = X.parseStackmatPacket(packet('S', 9876, 3));
    check('Gen 3: stopped at 9.87 (hundredths)', g3 && g3.status === 'S' && g3.ms === 9870 && g3.gen === 3, JSON.stringify(g3));
    const g4 = X.parseStackmatPacket(packet(' ', 83456, 4));
    check('Gen 4: running at 1:23.456 (thousandths)', g4 && g4.status === ' ' && g4.ms === 83456 && g4.gen === 4, JSON.stringify(g4));
    for (const st of 'IA SLRC') check(`status "${st}"`, X.parseStackmatPacket(packet(st, 1000, 4)).status === st);
    const bad = packet('S', 9876, 4); bad[7]++;
    check('a wrong checksum is not a packet', X.parseStackmatPacket(bad) === null);
    const badSt = packet('S', 9876, 4); badSt[0] = 'Z'.charCodeAt(0);
    check('an unknown status is not a packet', X.parseStackmatPacket(badSt) === null);
    check('a packet after other bytes is still found', X.parseStackmatPacket([1, 2, 3, ...packet('S', 4321, 3)]).ms === 4320);
    check('no LF CR, no packet', X.parseStackmatPacket(packet('S', 1, 4).slice(0, -1)) === null);
}

/* ---- Stackmat audio ----------------------------------------------------- */
let seed = 99;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
// Bytes as a serial line (idle 1, start 0, data LSB first, stop 1), as samples.
function audio(bytesList, rate, opts = {}) {
    const spb = rate / 1200;
    const bits = [];
    const idle = n => { for (let i = 0; i < n; i++) bits.push(1); };
    idle(30);
    for (const bytes of bytesList) {
        for (const b of bytes) {
            bits.push(0);
            for (let k = 0; k < 8; k++) bits.push((b >> k) & 1);
            bits.push(1);
            idle(opts.gap || 1);
        }
        idle(opts.between || 40);
    }
    const out = new Float32Array(Math.ceil(bits.length * spb));
    let hp = 0, prevIn = 0;
    const a = opts.hp ? Math.exp(-2 * Math.PI * opts.hp / rate) : 0;   // a one-pole high-pass: AC coupling
    for (let i = 0; i < out.length; i++) {
        const b = bits[Math.min(bits.length - 1, Math.floor(i / spb))];
        let v = (b ? 0.4 : -0.4) * (opts.invert ? -1 : 1) + (opts.dc || 0);
        if (opts.hp) { hp = a * (hp + v - prevIn); prevIn = v; v = hp; }
        if (opts.noise) v += (rnd() - 0.5) * opts.noise;
        out[i] = v;
    }
    return out;
}
function decode(samples, rate) {
    const got = [];
    const dec = X.createStackmatDecoder(rate, pk => got.push(pk));
    for (let i = 0; i < samples.length; i += 4096) dec.feed(samples.subarray(i, i + 4096));
    return got;
}
{
    const seq = [packet('I', 0, 4), packet('A', 0, 4), packet(' ', 1234, 4), packet(' ', 5678, 4), packet('S', 9123, 4), packet('S', 9123, 4)];
    const want = 'I0 A0  1234  5678 S9123 S9123';
    const show = l => l.map(p => p.status + p.ms).join(' ');
    for (const rate of [44100, 48000]) {
        check(`${rate} Hz: a clean signal`, show(decode(audio(seq, rate), rate)) === want, show(decode(audio(seq, rate), rate)));
        check(`${rate} Hz: inverted`, show(decode(audio(seq, rate, { invert: true }), rate)) === want);
        const real = audio(seq, rate, { hp: 15, noise: 0.08, dc: 0.05 });
        check(`${rate} Hz: through an AC-coupled input, with noise and offset`, show(decode(real, rate)) === want, show(decode(real, rate)));
    }
    const g3 = [packet(' ', 4560, 3), packet('S', 7770, 3)];
    check('Gen 3 over audio', decode(audio(g3, 44100, { hp: 15, noise: 0.05 }), 44100).map(p => p.ms).join() === '4560,7770');
    check('silence gives nothing', decode(new Float32Array(44100), 44100).length === 0);
    const noise = new Float32Array(44100).map(() => (rnd() - 0.5) * 0.6);
    check('noise gives nothing', decode(noise, 44100).length === 0);
}

/* ---- GAN Smart Timer -------------------------------------------------- */
function ganEvent(state, ms) {
    // From index 2: one byte, then the state at index 3, then the time.
    const body = [0x01, state];
    if (state === 4) {
        const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, r = ms % 1000;
        body.push(m, s, r & 0xFF, r >> 8);
    }
    const head = [0xFE, body.length + 4];
    const crc = X.crc16ccitt(Uint8Array.from(body));     // the CRC covers the bytes from index 2
    return Uint8Array.from([...head, ...body, crc & 0xFF, crc >> 8]);
}
{
    check('CRC-16/CCITT-FALSE of "123456789" is 0x29B1', X.crc16ccitt(Buffer.from('123456789')) === 0x29B1);
    const run = X.parseGanEvent(ganEvent(3));
    check('running', run && run.name === 'running', JSON.stringify(run));
    const stop = X.parseGanEvent(ganEvent(4, 83456));
    check('stopped, with its time', stop && stop.name === 'stopped' && stop.ms === 83456, JSON.stringify(stop));
    check('a DataView is read too', X.parseGanEvent(new DataView(ganEvent(4, 9120).buffer)).ms === 9120);
    const bad = ganEvent(4, 9120); bad[5] ^= 1;
    check('a bad CRC is not an event', X.parseGanEvent(bad) === null);
    check('not starting with 0xFE is not an event', X.parseGanEvent(Uint8Array.from([0, 1, 2, 3, 4, 5, 6])) === null);
    for (const [n, name] of [[1, 'getSet'], [2, 'handsOff'], [5, 'idle'], [6, 'handsOn'], [7, 'finished']]) check(`state ${n} is ${name}`, X.parseGanEvent(ganEvent(n)).name === name);
}

/* ---- a whole solve ---------------------------------------------------- */
{
    const f = X.createFollower();
    const acts = [];
    for (const [st, ms] of [['I', 0], ['C', 0], ['A', 0], [' ', 0], [' ', 3000], [' ', 9000], ['S', 9123], ['S', 9123], ['S', 9123], ['I', 0]]) {
        const r = f.stackmat({ status: st, ms });
        if (r) acts.push(r);
    }
    check('a Stackmat solve: one start, one stop with its time', JSON.stringify(acts) === '[{"start":0},{"stop":9123}]', JSON.stringify(acts));
    const g = X.createFollower();
    const gActs = [];
    for (const ev of [{ name: 'handsOn' }, { name: 'getSet' }, { name: 'running' }, { name: 'stopped', ms: 8456 }, { name: 'idle' }]) { const r = g.gan(ev); if (r) gActs.push(r); }
    check('a GAN solve: one start, one stop with its time', JSON.stringify(gActs) === '[{"start":0},{"stop":8456}]', JSON.stringify(gActs));
    // The page opens with the Stackmat still showing the last time:
    const h = X.createFollower();
    const hActs = [];
    for (const [st, ms] of [['S', 7000], ['S', 7000], ['S', 7000]]) { const r = h.stackmat({ status: st, ms }); if (r) hActs.push(r); }
    check('a Stackmat left stopped never stops anything', hActs.length === 0);
    // ...and the page opens mid-solve:
    const k = X.createFollower();
    check('opened mid-solve: starts that far back', JSON.stringify(k.stackmat({ status: ' ', ms: 4200 })) === '{"start":4200}');
}

/* ---- TimerCore and the page ------------------------------------------ */
{
    const C = require(path.join(ROOT, 'timer-core.js'));
    let clock = 0;
    const t = C.createSolveTimer({ now: () => clock, inspection: false });
    check('the core starts from an external timer', t.externalStart(0) && t.phase === 'running');
    clock = 9999;
    check('...and keeps the external reading, not its own clock', t.externalStop(9123).ms === 9123);

    for (const page of ['index.html', 'timer.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        check(`${page}: the input setting`, /id="cs-setting-input"[\s\S]*?value="stackmat"[\s\S]*?value="gan"/.test(html));
        check(`${page}: the device line`, html.includes('id="cs-ext-status"'));
        const iT = html.indexOf('src="timer.js'), iX = html.indexOf('src="ext-timers.js');
        check(`${page}: ext-timers.js after timer.js`, iT > 0 && iX > iT);
    }
    const timer = fs.readFileSync(path.join(ROOT, 'timer.js'), 'utf8');
    check('the timer offers externalStart and externalStop', /externalStart,\s*\n\s*externalStop,/.test(timer));
    const src = fs.readFileSync(path.join(ROOT, 'ext-timers.js'), 'utf8');
    check('no library and no CDN', !/import\(|https?:\/\/(?!www\.)/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')));
    const I18N = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
    const keys = [...new Set((src.match(/T\('ext\.[\w.]+'/g) || []).map(k => k.slice(3, -1)))].concat(['timer.set.input', 'timer.input.keyboard', 'timer.input.stackmat', 'timer.input.gan']);
    check('the device line has its strings', keys.length >= 20, keys.length);
    for (const k of keys) {
        const n = (I18N.match(new RegExp(`'${k.replace(/\./g, '\\.')}':`, 'g')) || []).length;
        check(`${k} in English and Portuguese`, n === 2, n);
    }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
