/* ============================================================
   CubingHQ — fingertricks for a case (window.TR.fingers)
   ------------------------------------------------------------
   A panel any trainer can put next to a case: the algorithm played on
   a 3D cube (guide-cube.js), slowed down and on repeat, with which
   finger makes the move under way; and a video of real hands, filmed
   or chosen by the visitor, played in slow motion on repeat. That
   video is kept in this browser (IndexedDB) and never sent anywhere.

   The site's own films, when there are any, go in FILMS below.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    if (!TR) return;
    const { t, esc, Core } = TR;

    // 'event|set|case' → a video file of the site ('fingertricks/oll-21.mp4').
    const FILMS = {};

    TR.text({
        en: {
            'fing.title': 'Fingertricks', 'fing.speed': 'Speed', 'fing.video': 'Hands on video', 'fing.add': 'Film or choose a video', 'fing.del': 'Remove video',
            'fing.local': 'Film your own hands (or a friend\'s) and compare them in slow motion. The video stays in this browser.', 'fing.fail': 'This browser could not keep the video.',
            'fing.alg': 'Algorithm', 'fing.start': 'Press play to see which finger makes each move.',
            'fing.ri': 'right index', 'fing.li': 'left index', 'fing.ri2': 'right index, then middle', 'fing.li2': 'left index, then middle', 'fing.rw': 'right wrist', 'fing.rw2': 'right wrist, half turn', 'fing.lw': 'left wrist', 'fing.lw2': 'left wrist, half turn',
            'fing.rr': 'right ring finger', 'fing.lr': 'left ring finger', 'fing.rt': 'right thumb', 'fing.lm2': 'left ring, then middle', 'fing.rot': 'turn the whole cube', 'fing.f': 'right index, pushing from the top', 'fing.b': 'right index at the back',
        },
        pt: {
            'fing.title': 'Fingertricks', 'fing.speed': 'Velocidade', 'fing.video': 'Mãos em vídeo', 'fing.add': 'Filmar ou escolher um vídeo', 'fing.del': 'Tirar o vídeo',
            'fing.local': 'Filma as tuas mãos (ou as de um amigo) e compara em câmara lenta. O vídeo fica neste browser.', 'fing.fail': 'Este browser não conseguiu guardar o vídeo.',
            'fing.alg': 'Algoritmo', 'fing.start': 'Carrega em reproduzir para ver que dedo faz cada jogada.',
            'fing.ri': 'indicador direito', 'fing.li': 'indicador esquerdo', 'fing.ri2': 'indicador direito e depois o médio', 'fing.li2': 'indicador esquerdo e depois o médio', 'fing.rw': 'pulso direito', 'fing.rw2': 'pulso direito, meia volta', 'fing.lw': 'pulso esquerdo', 'fing.lw2': 'pulso esquerdo, meia volta',
            'fing.rr': 'anelar direito', 'fing.lr': 'anelar esquerdo', 'fing.rt': 'polegar direito', 'fing.lm2': 'anelar esquerdo e depois o médio', 'fing.rot': 'roda o cubo inteiro', 'fing.f': 'indicador direito, a empurrar de cima', 'fing.b': 'indicador direito, atrás',
        },
        es: {
            'fing.title': 'Fingertricks', 'fing.speed': 'Velocidad', 'fing.video': 'Manos en vídeo', 'fing.add': 'Grabar o elegir un vídeo', 'fing.del': 'Quitar el vídeo',
            'fing.local': 'Graba tus manos (o las de un amigo) y compáralas a cámara lenta. El vídeo se queda en este navegador.', 'fing.fail': 'Este navegador no pudo guardar el vídeo.',
            'fing.alg': 'Algoritmo', 'fing.start': 'Pulsa reproducir para ver qué dedo hace cada movimiento.',
            'fing.ri': 'índice derecho', 'fing.li': 'índice izquierdo', 'fing.ri2': 'índice derecho y luego el medio', 'fing.li2': 'índice izquierdo y luego el medio', 'fing.rw': 'muñeca derecha', 'fing.rw2': 'muñeca derecha, media vuelta', 'fing.lw': 'muñeca izquierda', 'fing.lw2': 'muñeca izquierda, media vuelta',
            'fing.rr': 'anular derecho', 'fing.lr': 'anular izquierdo', 'fing.rt': 'pulgar derecho', 'fing.lm2': 'anular izquierdo y luego el medio', 'fing.rot': 'gira el cubo entero', 'fing.f': 'índice derecho, empujando desde arriba', 'fing.b': 'índice derecho, detrás',
        },
    });

    // The usual way to turn each face for someone holding the cube with both hands.
    const FINGER = {
        U: 'ri', "U'": 'li', U2: 'ri2', D: 'lr', "D'": 'rr', D2: 'lm2',
        R: 'rw', "R'": 'rw', R2: 'rw2', L: 'lw', "L'": 'lw', L2: 'lw2',
        F: 'f', "F'": 'rt', F2: 'ri2', B: 'b', "B'": 'li', B2: 'li2',
        M: 'lr', "M'": 'lr', M2: 'lm2', S: 'ri', "S'": 'li', E: 'lr', "E'": 'rr',
        u: 'ri', "u'": 'li', u2: 'ri2', d: 'lr', "d'": 'rr', d2: 'lm2', f: 'f', "f'": 'rt',
    };
    /** "R'" → the text key of the finger that makes it. */
    function fingerOf(token) {
        if (/^[xyz]/.test(token)) return 'fing.rot';
        if (/^[rl]/.test(token)) return fingerOf(token[0].toUpperCase() + token.slice(1));
        return 'fing.' + (FINGER[token] || FINGER[token[0]] || 'ri');
    }

    // ---- the visitor's own videos ---------------------------------------------------
    function db() {
        return new Promise((ok, no) => {
            if (!root.indexedDB) { no(new Error('no idb')); return; }
            const r = root.indexedDB.open('cubinghq_hands', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('v');
            r.onsuccess = () => ok(r.result);
            r.onerror = () => no(r.error);
        });
    }
    async function store(mode, fn) {
        const d = await db();
        try {
            return await new Promise((ok, no) => {
                const tx = d.transaction('v', mode);
                const rq = fn(tx.objectStore('v'));
                tx.oncomplete = () => ok(rq.result);
                tx.onerror = tx.onabort = () => no(tx.error);
            });
        } finally { d.close(); }
    }

    const SPEEDS = [0.25, 0.5, 1];
    /** Fill `box` with the panel for a case. → { destroy() } */
    function panel(box, o) {
        const toks = Core.parse(o.alg).map(([f, q]) => f + (q === -1 ? "'" : q === 2 ? '2' : ''));
        let speed = TR.load('fing_speed', 0.5), url = '', dead = false;
        if (!SPEEDS.includes(speed)) speed = 0.5;
        box.innerHTML = `<div class="ft">
            <div class="ft-play" data-ft-cube></div>
            <p class="ft-now" data-ft-now aria-live="off">${esc(t('fing.start'))}</p>
            <div class="tr-seg ft-speed" role="group" aria-label="${esc(t('fing.speed'))}">${SPEEDS.map(s => `<button type="button" class="tr-chip" data-ft-speed="${s}" aria-pressed="${s === speed}">${s}×</button>`).join('')}</div>
            <div class="ft-hands" data-ft-hands></div></div>`;
        const now = box.querySelector('[data-ft-now]');
        let P = null;
        if (root.GuideCube) {
            const show = i => { now.innerHTML = `<b>${esc(toks[i])}</b> ${esc(t(fingerOf(toks[i])))}`; };
            P = root.GuideCube.create({ alg: toks.join(' '), setup: `z2 ${Core.invert(o.alg)}`, focus: 'all' }, { label: o.name, speed, loop: true, onMove: show });
            box.querySelector('[data-ft-cube]').appendChild(P.root);
            if (o.autoplay) root.GuideCube.play(P);
        }
        const hands = box.querySelector('[data-ft-hands]');
        function drawHands(src, own) {
            if (dead) return;
            hands.innerHTML = `<p class="tr-label">${esc(t('fing.video'))}</p>
                ${src ? `<video class="ft-video" src="${esc(src)}" loop muted playsinline autoplay controls></video>` : `<p class="tr-muted">${esc(t('fing.local'))}</p>`}
                <div class="tr-strip"><label class="tr-chip ft-file">${esc(t('fing.add'))}<input type="file" accept="video/*" capture="environment" data-ft-file></label>
                ${own ? `<button type="button" class="tr-chip" data-ft-del="1">${esc(t('fing.del'))}</button>` : ''}</div>`;
            const v = hands.querySelector('video');
            if (v) { v.defaultPlaybackRate = speed; v.playbackRate = speed; }
        }
        async function loadHands() {
            if (url) { URL.revokeObjectURL(url); url = ''; }
            let blob = null;
            try { blob = await store('readonly', s => s.get(o.id)); } catch (e) { /* no storage: only the site's film */ }
            if (dead) return;
            if (blob) url = URL.createObjectURL(blob);
            drawHands(url || FILMS[o.id] || '', !!blob);
        }
        drawHands(FILMS[o.id] || '', false);
        loadHands();
        const click = async e => {
            const b = e.target.closest('[data-ft-speed], [data-ft-del]'); if (!b) return;
            if (b.dataset.ftSpeed) {
                speed = +b.dataset.ftSpeed; TR.save('fing_speed', speed);
                if (P) P.speed = speed;
                box.querySelectorAll('[data-ft-speed]').forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.ftSpeed === speed)));
                const v = hands.querySelector('video'); if (v) v.playbackRate = speed;
            } else { try { await store('readwrite', s => s.delete(o.id)); } catch (err) { /* nothing kept */ } loadHands(); }
        };
        const change = async e => {
            if (!e.target.matches('[data-ft-file]')) return;
            const f = e.target.files[0]; if (!f) return;
            try { await store('readwrite', s => s.put(f, o.id)); await loadHands(); } catch (err) { hands.insertAdjacentHTML('beforeend', `<p class="tr-bad">${esc(t('fing.fail'))}</p>`); }
        };
        box.addEventListener('click', click);
        box.addEventListener('change', change);
        return {
            destroy() {
                dead = true;
                box.removeEventListener('click', click); box.removeEventListener('change', change);
                if (url) URL.revokeObjectURL(url);
                if (P && root.GuideCube) { root.GuideCube.stop(P); const i = root.GuideCube._players.indexOf(P); if (i >= 0) root.GuideCube._players.splice(i, 1); }
                box.innerHTML = '';
            },
        };
    }

    TR.fingers = { fingerOf, panel, FILMS };
    if (typeof module !== 'undefined' && module.exports) module.exports = TR.fingers;
})(typeof window !== 'undefined' ? window : globalThis);
