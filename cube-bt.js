/* ============================================================
   CubingHQ — smart cube for the trainers (Bluetooth)
   ------------------------------------------------------------
   One connection that any trainer can listen to (window.CubeBT),
   on top of cubing.js `cubing/bluetooth` (GAN, GoCube / Rubik's
   Connected, Giiker…), the same library the timer's smartcube.js
   loads. If the timer already holds a cube, that one is reused:
   no second pairing.

   Where it works: Web Bluetooth, so Chrome / Edge / Opera on
   Windows, macOS, ChromeOS and Android, over HTTPS. On iPhone and
   iPad no browser has Web Bluetooth (Apple's WebKit rule), so the
   page is opened in a Web Bluetooth browser such as Bluefy.
   platform() says which case this is, for the help text.

   Tracker (pure, no DOM; checked by scripts/test_trainers.js):
   follows the physical cube on the zb-core model from solved, in
   the cube's own centre frame (U white, F green), so holding it any
   way is fine. Given the setup of a case (moves as held, yellow on
   top), it says when the case is set up, when the solve starts (the
   first move after) and when the cube is solved again.
   ============================================================ */
(function (root) {
    'use strict';
    const Core = root.ZBCore || (typeof require === 'function' ? require('./zb-core.js') : null);
    if (!Core) return;

    // ---- the model side ---------------------------------------------------------------
    const clone = st => st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
    const wcaSolved = () => Core.apply(Core.solved(), 'z2');
    const ROTS = [];
    ['', 'x', 'x2', "x'", 'z', "z'"].forEach(a => ['', 'y', 'y2', "y'"].forEach(b => ROTS.push(`${a} ${b}`.trim())));
    const centre = (st, n) => { const s = st.find(x => x.p.join() === n.join() && x.n.join() === n.join()); return s && s.c; };
    /** The same cube turned so that white is up and green in front (the cube's centre frame). */
    function normalise(st) {
        for (const r of ROTS) {
            const s = r ? Core.apply(clone(st), r) : clone(st);
            if (centre(s, [0, 1, 0]) === 'W' && centre(s, [0, 0, 1]) === 'G') return s;
        }
        return st;
    }
    const keyOf = st => st.map(s => s.p.join() + '/' + s.n.join() + s.c).sort().join(';');
    function isSolved(st) {
        const face = {};
        for (const s of st) { const k = s.n.join(); if (face[k] && face[k] !== s.c) return false; face[k] = s.c; }
        return true;
    }

    /** Smart cubes send quarter (or half) face turns; anything else is ignored. */
    const MOVE = /^[URFDLB](2|')?$/;

    class Tracker {
        /** setup: moves as held with yellow on top and green in front ('' = just solve). */
        constructor(setup) {
            this.phys = wcaSolved();
            this.setTarget(setup || '');
        }
        setTarget(setup) {
            this.setup = setup;
            let toks = [];
            try { toks = Core.parse(setup).map(([f, q]) => f + (q === 2 ? '2' : q === -1 ? "'" : '')); } catch (e) { toks = []; }
            this.tokens = toks;
            const st = Core.apply(wcaSolved(), 'z2');
            this.prefix = [keyOf(normalise(st))];
            toks.forEach(t => { Core.apply(st, t); this.prefix.push(keyOf(normalise(st))); });
            this.target = this.prefix[this.prefix.length - 1];
            this.progress = 0;
            this.solveMoves = 0;
            this.phase = toks.length ? 'setup' : 'ready';
            this.sync();
        }
        sync() {
            if (this.phase !== 'setup') return;
            const k = keyOf(this.phys);
            const i = this.prefix.lastIndexOf(k);
            if (i >= 0) this.progress = i;
            if (k === this.target) this.phase = 'ready';
        }
        /** The cube says it is solved now (re-sync). */
        markSolved() { this.phys = wcaSolved(); this.setTarget(this.setup); }
        /** One move from the cube → 'setup' | 'ready' | 'start' | 'move' | 'solved' | 'ignored'. */
        feed(move) {
            const m = String(move || '').trim();
            if (!MOVE.test(m)) return 'ignored';
            Core.apply(this.phys, m);
            if (this.phase === 'setup') { this.sync(); return this.phase === 'ready' ? 'ready' : 'setup'; }
            if (this.phase === 'ready') {
                this.phase = 'solving'; this.solveMoves = 1;
                if (isSolved(this.phys)) { this.phase = 'done'; return 'solved'; }
                return 'start';
            }
            if (this.phase === 'solving') {
                this.solveMoves++;
                if (isSolved(this.phys)) { this.phase = 'done'; return 'solved'; }
                return 'move';
            }
            return 'move';
        }
        solved() { return isSolved(this.phys); }
    }

    // ---- the browser side ---------------------------------------------------------------
    /** 'ios' | 'android' | 'desktop', whether this browser has Web Bluetooth, and a secure page. */
    function platform(nav) {
        const n = nav || (typeof navigator !== 'undefined' ? navigator : {});
        const ua = n.userAgent || '';
        const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints || 0) > 1);
        const android = /Android/.test(ua);
        return {
            os: ios ? 'ios' : android ? 'android' : 'desktop',
            bluetooth: !!(n.bluetooth),
            secure: typeof root.isSecureContext === 'boolean' ? root.isSecureContext : true,
            bluefy: /Bluefy/i.test(ua),
        };
    }

    const CDNS = [
        'https://cdn.cubing.net/v0/js/cubing/bluetooth',
        'https://cdn.jsdelivr.net/npm/cubing@0/bluetooth/+esm',
        'https://esm.sh/cubing@0/bluetooth',
    ];
    const S = { mod: null, puzzle: null, shared: false, connecting: false, name: '', battery: null, moves: new Set(), status: new Set(), unhook: null };
    const emitStatus = () => S.status.forEach(fn => { try { fn(state()); } catch (e) { /* listener */ } });
    const emitMove = m => S.moves.forEach(fn => { try { fn(m); } catch (e) { console.warn('[CubeBT] listener', e); } });
    function state() { return { connected: !!S.puzzle, connecting: S.connecting, name: S.name, battery: S.battery, shared: S.shared }; }

    async function importFirst() {
        let last = null;
        for (const url of CDNS) { try { return await import(url); } catch (e) { last = e; } }
        throw last || new Error('cubing/bluetooth not reachable');
    }
    function hook(puzzle) {
        const fn = e => { const leaf = e && e.latestAlgLeaf; if (leaf) emitMove(leaf.toString()); };
        puzzle.addAlgLeafListener(fn);
        S.unhook = () => { try { puzzle.removeAlgLeafListener && puzzle.removeAlgLeafListener(fn); } catch (e) { /* old cubing.js */ } };
        try { if (typeof puzzle.name === 'function') S.name = puzzle.name() || ''; } catch (e) { S.name = ''; }
    }

    /** Pair a cube (or take the timer's). Throws { code: 'unsupported' | 'cancelled' | 'failed' }. */
    async function connect() {
        if (S.puzzle || S.connecting) return state();
        const timer = root.SmartCube && root.SmartCube.state && root.SmartCube.state.puzzle;
        if (timer) { S.puzzle = timer; S.shared = true; hook(timer); emitStatus(); return state(); }
        if (typeof navigator === 'undefined' || !navigator.bluetooth) { const e = new Error('unsupported'); e.code = 'unsupported'; throw e; }
        S.connecting = true; emitStatus();
        try {
            if (!S.mod) S.mod = await importFirst();
            const puzzle = await S.mod.connectSmartPuzzle();
            S.puzzle = puzzle; S.shared = false;
            hook(puzzle);
            try { if (typeof puzzle.getBattery === 'function') S.battery = await puzzle.getBattery(); } catch (e) { /* not every cube */ }
            if (typeof puzzle.addEventListener === 'function') {
                try { puzzle.addEventListener('disconnect', () => { S.puzzle = null; emitStatus(); }); } catch (e) { /* no event */ }
            }
            return state();
        } catch (e) {
            const err = new Error(e && e.message || 'failed');
            err.code = e && e.name === 'NotFoundError' ? 'cancelled' : 'failed';
            throw err;
        } finally { S.connecting = false; emitStatus(); }
    }
    function disconnect() {
        if (S.unhook) S.unhook();
        if (S.puzzle && !S.shared) { try { S.puzzle.disconnect(); } catch (e) { /* gone */ } }
        S.puzzle = null; S.shared = false; S.name = ''; S.battery = null; S.unhook = null;
        emitStatus();
    }
    /** Listen to moves ('R', "U'", 'F2'…). Returns the function that stops listening. */
    function onMove(fn) { S.moves.add(fn); return () => S.moves.delete(fn); }
    function onStatus(fn) { S.status.add(fn); return () => S.status.delete(fn); }


    // ---- a shared connect panel (the course, Learn ZB, the algorithm sets) -----------------
    const DICT = {
        en: {
            'bt.title': 'Bluetooth cube', 'bt.connect': 'Connect a cube', 'bt.disconnect': 'Disconnect', 'bt.connecting': 'Connecting…',
            'bt.connected': 'Connected: {name}', 'bt.connectedNoName': 'Cube connected', 'bt.shared': '(the timer\'s cube)', 'bt.off': 'No cube connected',
            'bt.cubes': 'Works with GAN, GoCube / Rubik\'s Connected, Giiker and other cubes that cubing.js knows.',
            'bt.unsupported': 'This browser cannot reach Bluetooth devices.', 'bt.cancelled': 'No cube chosen.', 'bt.failed': 'Could not connect: {m}',
            'bt.insecure': 'Bluetooth needs the page over HTTPS.', 'bt.here': 'Your device',
            'bt.ios': 'iPhone and iPad', 'bt.iosText': 'Safari, Chrome and every other iOS browser leave Bluetooth out. Install a browser with Web Bluetooth (for example Bluefy, free on the App Store), open this page in it and connect from there.',
            'bt.copy': 'Copy the link to this page', 'bt.copied': 'Link copied',
            'bt.android': 'Android', 'bt.androidText': 'Use Chrome (or Edge, Opera, Samsung Internet). Turn Bluetooth on and allow "Nearby devices" (and location on older Android) when asked.',
            'bt.pc': 'Computer', 'bt.pcText': 'Use Chrome or Edge on Windows, macOS, Linux or ChromeOS. Firefox and Safari do not have Web Bluetooth.',
            'bt.tip': 'Start with the cube solved, white on top and green in front. If the course loses track, solve the cube and press re-sync.',
            'bt.resync': 'The cube is solved (re-sync)', 'bt.setup': 'Do the scramble on the cube', 'bt.ready': 'Set up: the timer starts with your first move', 'bt.solving': 'Solving… it stops when the cube is solved',
        },
        pt: {
            'bt.title': 'Cubo Bluetooth', 'bt.connect': 'Ligar um cubo', 'bt.disconnect': 'Desligar', 'bt.connecting': 'A ligar…',
            'bt.connected': 'Ligado: {name}', 'bt.connectedNoName': 'Cubo ligado', 'bt.shared': '(o cubo do cronómetro)', 'bt.off': 'Nenhum cubo ligado',
            'bt.cubes': 'Funciona com GAN, GoCube / Rubik\'s Connected, Giiker e outros cubos que o cubing.js conhece.',
            'bt.unsupported': 'Este browser não chega a dispositivos Bluetooth.', 'bt.cancelled': 'Nenhum cubo escolhido.', 'bt.failed': 'Não foi possível ligar: {m}',
            'bt.insecure': 'O Bluetooth precisa da página em HTTPS.', 'bt.here': 'O teu aparelho',
            'bt.ios': 'iPhone e iPad', 'bt.iosText': 'O Safari, o Chrome e todos os outros browsers do iOS não têm Bluetooth. Instala um browser com Web Bluetooth (por exemplo o Bluefy, grátis na App Store), abre esta página nele e liga a partir daí.',
            'bt.copy': 'Copiar o link desta página', 'bt.copied': 'Link copiado',
            'bt.android': 'Android', 'bt.androidText': 'Usa o Chrome (ou Edge, Opera, Samsung Internet). Liga o Bluetooth e permite "Dispositivos próximos" (e a localização nos Android mais antigos) quando pedir.',
            'bt.pc': 'Computador', 'bt.pcText': 'Usa o Chrome ou o Edge no Windows, macOS, Linux ou ChromeOS. O Firefox e o Safari não têm Web Bluetooth.',
            'bt.tip': 'Começa com o cubo resolvido, branco em cima e verde à frente. Se o curso se perder, resolve o cubo e carrega em sincronizar.',
            'bt.resync': 'O cubo está resolvido (sincronizar)', 'bt.setup': 'Faz o scramble no cubo', 'bt.ready': 'Setup feito: o tempo começa com o primeiro movimento', 'bt.solving': 'A resolver… para quando o cubo ficar resolvido',
        },
        es: {
            'bt.title': 'Cubo Bluetooth', 'bt.connect': 'Conectar un cubo', 'bt.disconnect': 'Desconectar', 'bt.connecting': 'Conectando…',
            'bt.connected': 'Conectado: {name}', 'bt.connectedNoName': 'Cubo conectado', 'bt.shared': '(el cubo del cronómetro)', 'bt.off': 'Ningún cubo conectado',
            'bt.cubes': 'Funciona con GAN, GoCube / Rubik\'s Connected, Giiker y otros cubos que conoce cubing.js.',
            'bt.unsupported': 'Este navegador no llega a dispositivos Bluetooth.', 'bt.cancelled': 'No se eligió ningún cubo.', 'bt.failed': 'No se pudo conectar: {m}',
            'bt.insecure': 'El Bluetooth necesita la página en HTTPS.', 'bt.here': 'Tu dispositivo',
            'bt.ios': 'iPhone y iPad', 'bt.iosText': 'Safari, Chrome y todos los demás navegadores de iOS no tienen Bluetooth. Instala un navegador con Web Bluetooth (por ejemplo Bluefy, gratis en la App Store), abre esta página en él y conecta desde ahí.',
            'bt.copy': 'Copiar el enlace de esta página', 'bt.copied': 'Enlace copiado',
            'bt.android': 'Android', 'bt.androidText': 'Usa Chrome (o Edge, Opera, Samsung Internet). Activa el Bluetooth y permite "Dispositivos cercanos" (y la ubicación en Android antiguos) cuando lo pida.',
            'bt.pc': 'Ordenador', 'bt.pcText': 'Usa Chrome o Edge en Windows, macOS, Linux o ChromeOS. Firefox y Safari no tienen Web Bluetooth.',
            'bt.tip': 'Empieza con el cubo resuelto, blanco arriba y verde delante. Si el curso se pierde, resuelve el cubo y pulsa sincronizar.',
            'bt.resync': 'El cubo está resuelto (sincronizar)', 'bt.setup': 'Haz el scramble en el cubo', 'bt.ready': 'Setup hecho: el tiempo empieza con tu primer movimiento', 'bt.solving': 'Resolviendo… se para cuando el cubo quede resuelto',
        },
    };
    function lang() {
        const b = root.AppI18N && root.AppI18N.base ? root.AppI18N.base() : 'en';
        return DICT[b] ? b : 'en';
    }
    function text(key, vars) {
        let s = DICT[lang()][key];
        if (s === undefined) s = DICT.en[key];
        if (s === undefined) return key;
        if (vars) Object.keys(vars).forEach(v => { s = s.split('{' + v + '}').join(vars[v]); });
        return s;
    }
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    /** One line on the cube: connected (name), connecting or none. */
    function statusText() {
        const st = state();
        return st.connected ? (st.name ? text('bt.connected', { name: st.name }) : text('bt.connectedNoName')) : st.connecting ? text('bt.connecting') : text('bt.off');
    }
    /** The panel: status, connect / disconnect / re-sync, and help for this device first. Buttons carry data-cbt. */
    function panelHtml() {
        const pf = platform();
        const st = state();
        const block = (os, title, body, extra) => `<details class="cbt-os"${pf.os === os ? ' open' : ''}><summary>${esc(text(title))}${pf.os === os ? ` <span class="cbt-here">${esc(text('bt.here'))}</span>` : ''}</summary><p>${esc(text(body))}</p>${extra || ''}</details>`;
        // the timer's cube can be taken over even where this page cannot pair one itself
        const timerCube = !!(root.SmartCube && root.SmartCube.state && root.SmartCube.state.puzzle);
        const can = pf.bluetooth || timerCube;
        const msg = st.connected || timerCube ? '' : !pf.secure ? text('bt.insecure') : !pf.bluetooth ? text('bt.unsupported') : '';
        return `<div class="cbt">
            <div class="cbt-row"><span class="cbt-dot${st.connected ? ' is-on' : ''}"></span><strong>${esc(statusText())}</strong>${st.shared ? ` <span class="cbt-muted">${esc(text('bt.shared'))}</span>` : ''}</div>
            <div class="cbt-row">${st.connected
                ? `<button type="button" class="btn btn-secondary" data-cbt="off">${esc(text('bt.disconnect'))}</button><button type="button" class="btn btn-secondary" data-cbt="sync">${esc(text('bt.resync'))}</button>`
                : `<button type="button" class="btn btn-primary" data-cbt="on"${can && !st.connecting ? '' : ' disabled'}>${esc(text('bt.connect'))}</button>`}</div>
            ${msg ? `<p class="cbt-msg">${esc(msg)}</p>` : ''}<p class="cbt-msg" data-cbt-err hidden></p>
            ${block('ios', 'bt.ios', 'bt.iosText', `<button type="button" class="btn btn-secondary" data-cbt="copy">${esc(text('bt.copy'))}</button>`)}
            ${block('android', 'bt.android', 'bt.androidText')}
            ${block('desktop', 'bt.pc', 'bt.pcText')}
            <p class="cbt-muted">${esc(text('bt.cubes'))} ${esc(text('bt.tip'))}</p>
        </div>`;
    }
    const resyncers = new Set();
    /** Called when the person says the cube is solved: each trainer re-syncs its tracker. */
    function onResync(fn) { resyncers.add(fn); return () => resyncers.delete(fn); }
    /** A data-cbt button was pressed inside `scope`. */
    async function panelAction(kind, scope) {
        const err = scope && scope.querySelector('[data-cbt-err]');
        if (kind === 'on') {
            try { await connect(); } catch (e) {
                if (err) { err.hidden = false; err.textContent = e.code === 'unsupported' ? text('bt.unsupported') : e.code === 'cancelled' ? text('bt.cancelled') : text('bt.failed', { m: e.message || '' }); }
            }
        } else if (kind === 'off') disconnect();
        else if (kind === 'sync') resyncers.forEach(fn => { try { fn(); } catch (e) { /* listener */ } });
        else if (kind === 'copy') {
            const b = scope && scope.querySelector('[data-cbt="copy"]');
            try { navigator.clipboard.writeText(location.href).then(() => { if (b) b.textContent = text('bt.copied'); }, () => {}); } catch (e) { /* no clipboard */ }
        }
    }

    const api = { Tracker, platform, normalise, isSolved, keyOf, connect, disconnect, onMove, onStatus, onResync, state, text, statusText, panelHtml, panelAction, _dict: DICT, _emit: emitMove };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.CubeBT = api;
})(typeof window !== 'undefined' ? window : globalThis);
