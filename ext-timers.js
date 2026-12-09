/* ============================================================
   CubingHQ — competition timers as the timer's input
   ------------------------------------------------------------
   Two kinds of real timer can start and stop the timer, and give it
   their own reading of the time:

   • A Stackmat (Gen 2 to Gen 5, the WCA's timer), through its data
     cable into the microphone or line-in. It sends, several times a
     second, a short serial packet at 1200 baud: a status letter
     (I idle, A ready, L/R/C hands, space running, S stopped), the
     digits of the time, a checksum (64 + the digits' sum), LF, CR.
     Gen 3 sends hundredths (9 bytes), Gen 4 and later thousandths
     (10 bytes). The audio is turned back into bits here: the level
     of each sample (with hysteresis, so the sag of an AC-coupled
     input is not a new edge), the length of each run of one level
     in bit times, then bytes (start bit, eight bits LSB first, stop
     bit) and packets. The cable's polarity is not known, so both are
     decoded and the one whose checksums pass wins.

   • A GAN Smart Timer, over Web Bluetooth. Its state characteristic
     notifies events: 0xFE, length, ?, state, [minutes, seconds,
     milliseconds (LE16) when stopped], CRC-16/CCITT (LE) of the bytes
     from index 2. States: 1 get set, 2 hands off, 3 running,
     4 stopped, 5 idle, 6 hands on, 7 finished, 0 disconnected.

   The parsing is pure and tested (scripts/test_ext_timers.js, with a
   Stackmat signal synthesised as a sound card would record it). The
   page part drives window.TimerModule.externalStart / externalStop.
   Nothing here loads a library: Web Audio and Web Bluetooth only.

   Exposed as window.ExtTimers, and as a CommonJS module for tests.
   ============================================================ */
(function (root) {
    'use strict';

    // ---- Stackmat --------------------------------------------------------
    const BAUD = 1200;
    const STATUSES = 'IA SLRC';

    /**
     * A packet's bytes (ending in LF CR) → { status, ms, gen }, or null.
     * Tries Gen 4's ten bytes first, then Gen 3's nine.
     */
    function parseStackmatPacket(bytes) {
        for (const len of [10, 9]) {
            if (bytes.length < len) continue;
            const p = bytes.slice(bytes.length - len);
            if (p[len - 2] !== 10 || p[len - 1] !== 13) continue;
            const status = String.fromCharCode(p[0]);
            if (!STATUSES.includes(status)) continue;
            const n = len - 4;                      // the digits between status and checksum
            const digits = p.slice(1, 1 + n).map(c => c - 48);
            if (digits.some(d => d < 0 || d > 9)) continue;
            const sum = digits.reduce((a, b) => a + b, 0);
            if (p[1 + n] !== 64 + sum) continue;
            const [m, s1, s2, t, h, th] = digits;
            if (s1 > 5) continue;
            const ms = m * 60000 + (s1 * 10 + s2) * 1000 + t * 100 + h * 10 + (n === 6 ? th : 0);
            return { status, ms, gen: n === 6 ? 4 : 3 };
        }
        return null;
    }

    /** Bytes of a serial line, from bits (start 0, eight data LSB first, stop 1). */
    function byteFramer(onByte) {
        let collecting = false, count = 0, value = 0;
        return function bit(b) {
            if (!collecting) {
                if (b === 0) { collecting = true; count = 0; value = 0; }
                return;
            }
            if (count < 8) { value |= (b << count); count++; return; }
            collecting = false;
            if (b === 1) onByte(value);              // a stop bit, else a framing error
        };
    }

    /** Packets from bytes: whatever ends in LF CR and checks out. */
    function packetFramer(onPacket) {
        let buf = [];
        return function byte(v) {
            buf.push(v);
            if (buf.length > 24) buf = buf.slice(-24);
            if (v === 13 && buf[buf.length - 2] === 10) {
                const pk = parseStackmatPacket(buf);
                buf = [];
                if (pk) onPacket(pk);
            }
        };
    }

    /**
     * Audio samples → Stackmat packets. feed() takes Float32 samples (or
     * any array of numbers) as they arrive; onPacket gets { status, ms, gen }.
     */
    function createStackmatDecoder(sampleRate, onPacket) {
        const spb = sampleRate / BAUD;
        // Edges, not levels: a sound card's input is AC-coupled, so after a
        // long run the signal sags towards zero and the next bit may not
        // even cross it, but every change of level is still a jump of the
        // full swing. A jump is measured over a few samples (an edge is
        // smoothed by the card's filters) against the size of recent jumps.
        const K = Math.max(2, Math.round(spb / 10));
        const ring = new Float32Array(K);
        let ri = 0, filled = 0;
        let jump = 0;            // how big the recent jumps are
        let noise = 0;           // the average change from sample to sample
        let seen = 0;
        let level = -1;          // 1 high, 0 low, -1 not known yet
        let run = 0;             // samples at this level
        const lastGood = { 0: 0, 1: 0 };
        // Both polarities, each with its own bytes and packets.
        const lanes = [0, 1].map(pol => {
            const pf = packetFramer(pk => { lastGood[pol]++; onPacket(pk, pol); });
            return { pol, bit: byteFramer(pf) };
        });

        function flush(lv, len) {
            let n = Math.round(len / spb);
            if (n <= 0) return;
            if (n > 20) n = 20;                       // a long idle: twenty is plenty
            for (const lane of lanes) {
                const b = lane.pol === 0 ? lv : 1 - lv;
                for (let i = 0; i < n; i++) lane.bit(b);
            }
        }

        return {
            feed(samples) {
                for (let i = 0; i < samples.length; i++) {
                    const x = samples[i];
                    const old = ring[ri];
                    ring[ri] = x;
                    ri = (ri + 1) % K;
                    if (filled < K) { filled++; continue; }
                    const d = x - old;
                    const ad = Math.abs(d);
                    jump = ad > jump ? ad : jump * 0.9998;
                    // The plain average at first (no slow start from zero),
                    // then a moving one.
                    seen++;
                    noise += (ad - noise) * (seen < 2000 ? 1 / seen : 0.001);
                    // Well above the noise (before the first real edge the
                    // biggest jumps are noise: a flip there would hide the
                    // first start bit), and a good part of a real jump.
                    const thr = Math.max(jump * 0.4, noise * 6, 0.02);
                    let lv = level;
                    if (d > thr) lv = 1;
                    else if (d < -thr) lv = 0;
                    if (lv !== level) {
                        if (level !== -1) flush(level, run);
                        level = lv;
                        run = 1;
                    } else if (level !== -1) {
                        run++;
                        // A level held this long is the line resting: let it out.
                        if (run > spb * 24) { flush(level, run); run = 0; }
                    }
                }
            },
            /** How many good packets each polarity has given (for the tests). */
            get good() { return Object.assign({}, lastGood); },
            /** How big the signal's jumps are (0 is silence). */
            get loudness() { return jump; },
        };
    }

    // ---- GAN Smart Timer ------------------------------------------------
    const GAN = {
        SERVICE: '0000fff0-0000-1000-8000-00805f9b34fb',
        STATE: '0000fff5-0000-1000-8000-00805f9b34fb',
        STATES: { 0: 'disconnect', 1: 'getSet', 2: 'handsOff', 3: 'running', 4: 'stopped', 5: 'idle', 6: 'handsOn', 7: 'finished' },
    };

    /** CRC-16/CCITT-FALSE (poly 0x1021, start 0xFFFF). */
    function crc16ccitt(bytes) {
        let crc = 0xFFFF;
        for (let i = 0; i < bytes.length; i++) {
            crc ^= bytes[i] << 8;
            for (let k = 0; k < 8; k++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
        }
        return crc;
    }

    /** A GAN timer notification (Uint8Array or DataView) → { state, name, ms? }, or null. */
    function parseGanEvent(data) {
        const u8 = data instanceof Uint8Array ? data
            : (data && data.buffer) ? new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength)
                : null;
        if (!u8 || u8.length < 6 || u8[0] !== 0xFE) return null;
        const n = u8.length;
        const crc = u8[n - 2] | (u8[n - 1] << 8);
        if (crc !== crc16ccitt(u8.subarray(2, n - 2))) return null;
        const state = u8[3];
        if (!(state in GAN.STATES)) return null;
        const out = { state, name: GAN.STATES[state] };
        if (state === 4 && n >= 10) out.ms = u8[4] * 60000 + u8[5] * 1000 + (u8[6] | (u8[7] << 8));
        return out;
    }

    // ---- what a reading does to the timer --------------------------------
    /**
     * Follows an external timer's readings and says what the timer should
     * do: { start: msAgo } when it starts (its time so far, to start our
     * clock that far back), { stop: ms } when it stops. Only a run seen
     * starting here is stopped here, so a Stackmat still showing the last
     * time cannot stop the next solve started from the keyboard.
     */
    function createFollower() {
        let attached = false;
        let last = null;
        return {
            stackmat(pk) {
                const was = last;
                last = pk.status;
                if (pk.status === ' ') {
                    // Its first running reading (also when the page opens mid-solve).
                    if (!attached && was !== ' ') { attached = true; return { start: pk.ms }; }
                    return null;
                }
                if (pk.status === 'S' && attached) { attached = false; return { stop: pk.ms }; }
                if (pk.status === 'I') attached = false;
                return null;
            },
            gan(ev) {
                if (ev.name === 'running' && !attached) { attached = true; return { start: 0 }; }
                if (ev.name === 'stopped' && attached && ev.ms !== undefined) { attached = false; return { stop: ev.ms }; }
                if (ev.name === 'idle' || ev.name === 'disconnect') attached = false;
                return null;
            },
            reset() { attached = false; last = null; },
        };
    }

    const api = { parseStackmatPacket, createStackmatDecoder, byteFramer, packetFramer, crc16ccitt, parseGanEvent, createFollower, GAN, BAUD };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    // ======================================================================
    // The page (timer.html)
    // ======================================================================
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    const KEY = 'cubinghq_ext_timer';
    const TM = () => root.TimerModule;

    const st = {
        kind: 'keyboard',          // keyboard | stackmat | gan
        state: 'off',              // off | waiting | listening | ready | hands | running | stopped | nosignal | error | connected
        detail: '',
        audio: null,               // { ctx, stream, node, src }
        gan: null,                 // { device, ch }
        lastPacketAt: 0,
        follower: createFollower(),
        watchdog: 0,
    };

    function load() { try { const v = localStorage.getItem(KEY); if (v === 'stackmat' || v === 'gan') st.kind = v; } catch (e) { /* private mode */ } }
    function save() { try { localStorage.setItem(KEY, st.kind); } catch (e) { /* private mode */ } }

    function act(r) {
        const tm = TM();
        if (!r || !tm) return;
        if (r.start !== undefined && tm.externalStart) tm.externalStart(performance.now() - (r.start || 0));
        if (r.stop !== undefined && tm.externalStop) tm.externalStop(r.stop);
    }

    // -- the line under the timer's status: what the device is doing --
    function render() {
        const box = $('cs-ext-status');
        const sel = $('cs-setting-input');
        if (sel && sel.value !== st.kind) sel.value = st.kind;
        if (!box) return;
        if (st.kind === 'keyboard') { box.hidden = true; box.innerHTML = ''; return; }
        const name = st.kind === 'stackmat' ? 'Stackmat' : 'GAN Smart Timer';
        const text = {
            off: T('ext.off', 'not connected'),
            waiting: st.kind === 'stackmat' ? T('ext.tapToListen', 'press Connect to listen to the cable') : T('ext.tapToPair', 'press Connect to pair it'),
            listening: T('ext.listening', 'listening… plug in the cable and switch the timer on'),
            nosignal: T('ext.nosignal', 'no signal: check the cable and the volume'),
            connected: T('ext.connected', 'connected'),
            ready: T('ext.ready', 'ready'),
            hands: T('ext.hands', 'hands on the pads'),
            running: T('ext.running', 'running'),
            stopped: T('ext.stopped', 'stopped'),
            error: st.detail || T('ext.error', 'could not connect'),
        }[st.state] || '';
        const live = ['connected', 'ready', 'hands', 'running', 'stopped'].includes(st.state);
        const needsButton = ['off', 'waiting', 'nosignal', 'error'].includes(st.state);
        box.hidden = false;
        box.dataset.state = st.state;
        box.innerHTML = `<span class="cs-ext-dot${live ? ' is-live' : ''}" aria-hidden="true"></span>`
            + `<span class="cs-ext-text"><b>${name}</b> · ${text.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</span>`
            + (needsButton ? `<button type="button" class="cs-ext-btn" data-ext="connect">${T('ext.connect', 'Connect')}</button>` : `<button type="button" class="cs-ext-btn" data-ext="disconnect">${T('ext.disconnect', 'Disconnect')}</button>`);
    }
    function setState(s, detail) { st.state = s; st.detail = detail || ''; render(); }

    // -- Stackmat: the microphone --
    async function startStackmat() {
        stopAll();
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setState('error', T('ext.noMic', 'this browser cannot use the microphone')); return; }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
            const Ctx = root.AudioContext || root.webkitAudioContext;
            const ctx = new Ctx();
            if (ctx.state === 'suspended') await ctx.resume();
            const src = ctx.createMediaStreamSource(stream);
            const node = ctx.createScriptProcessor(4096, 1, 1);
            const dec = createStackmatDecoder(ctx.sampleRate, (pk) => {
                st.lastPacketAt = performance.now();
                const s = pk.status === ' ' ? 'running' : pk.status === 'S' ? 'stopped' : pk.status === 'A' ? 'ready' : /[LRC]/.test(pk.status) ? 'hands' : 'connected';
                if (s !== st.state) setState(s);
                act(st.follower.stackmat(pk));
            });
            node.onaudioprocess = (e) => dec.feed(e.inputBuffer.getChannelData(0));
            src.connect(node);
            node.connect(ctx.destination);           // a ScriptProcessor only runs when connected
            st.audio = { ctx, stream, node, src };
            st.lastPacketAt = 0;
            setState('listening');
            clearInterval(st.watchdog);
            st.watchdog = setInterval(() => {
                if (!st.audio) return;
                const quiet = performance.now() - st.lastPacketAt > 1500;
                if (quiet && st.lastPacketAt && st.state !== 'nosignal') setState('nosignal');
            }, 500);
        } catch (e) {
            setState('error', e && e.name === 'NotAllowedError' ? T('ext.micDenied', 'the microphone was not allowed') : T('ext.error', 'could not connect'));
        }
    }

    // -- GAN Smart Timer: Bluetooth --
    async function startGan() {
        stopAll();
        if (!navigator.bluetooth) { setState('error', T('ext.noBt', 'this browser has no Bluetooth (try Chrome or Edge)')); return; }
        try {
            const device = await navigator.bluetooth.requestDevice({
                filters: [{ namePrefix: 'GAN' }, { namePrefix: 'gan' }, { namePrefix: 'Gan' }],
                optionalServices: [GAN.SERVICE],
            });
            device.addEventListener('gattserverdisconnected', () => { st.gan = null; st.follower.reset(); if (st.kind === 'gan') setState('off'); });
            const server = await device.gatt.connect();
            const service = await server.getPrimaryService(GAN.SERVICE);
            const ch = await service.getCharacteristic(GAN.STATE);
            ch.addEventListener('characteristicvaluechanged', (e) => {
                const ev = parseGanEvent(e.target.value);
                if (!ev) return;
                const s = { running: 'running', stopped: 'stopped', getSet: 'ready', handsOn: 'hands', handsOff: 'connected', idle: 'connected', finished: 'connected', disconnect: 'off' }[ev.name];
                if (s && s !== st.state) setState(s);
                act(st.follower.gan(ev));
            });
            await ch.startNotifications();
            st.gan = { device, ch };
            setState('connected');
        } catch (e) {
            // Closing the picker is not an error worth a message.
            if (e && e.name === 'NotFoundError') setState('waiting');
            else setState('error', T('ext.error', 'could not connect'));
        }
    }

    function stopAll() {
        clearInterval(st.watchdog);
        if (st.audio) {
            try { st.audio.node.disconnect(); st.audio.src.disconnect(); } catch (e) { /* gone */ }
            try { st.audio.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* gone */ }
            try { st.audio.ctx.close(); } catch (e) { /* gone */ }
            st.audio = null;
        }
        if (st.gan) {
            try { st.gan.device.gatt.disconnect(); } catch (e) { /* gone */ }
            st.gan = null;
        }
        st.follower.reset();
    }

    function choose(kind) {
        st.kind = kind;
        save();
        stopAll();
        // Both need a tap to begin (the microphone prompt, the Bluetooth picker).
        setState(kind === 'keyboard' ? 'off' : 'waiting');
    }

    function connect() { if (st.kind === 'stackmat') startStackmat(); else if (st.kind === 'gan') startGan(); }

    document.addEventListener('DOMContentLoaded', () => {
        load();
        const sel = $('cs-setting-input');
        if (sel) {
            const gan = sel.querySelector('option[value="gan"]');
            if (gan && !navigator.bluetooth) { gan.disabled = true; gan.textContent += ` (${T('ext.noBtShort', 'not in this browser')})`; }
            sel.addEventListener('change', () => choose(sel.value));
        }
        const box = $('cs-ext-status');
        if (box) box.addEventListener('click', (e) => {
            const b = e.target.closest('[data-ext]');
            if (!b) return;
            e.stopPropagation();                      // not a tap on the timer
            if (b.dataset.ext === 'connect') connect();
            else { stopAll(); setState('waiting'); }
        });
        if (box) ['pointerdown', 'pointerup', 'touchstart', 'touchend'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
        setState(st.kind === 'keyboard' ? 'off' : 'waiting');
    });
    document.addEventListener('app-language-changed', render);
    root.addEventListener('pagehide', stopAll);

    root.ExtTimers = Object.assign({}, api, { state: () => ({ kind: st.kind, state: st.state }), choose, connect, _act: act, _st: st });
})(typeof self !== 'undefined' ? self : this);
