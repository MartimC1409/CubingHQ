/* ============================================================
   CubingHQ — Trainers: blindfolded (letters)
   ------------------------------------------------------------
   Two trainers on one letter scheme (Speffz by default, editable):

     - Letters: a corner or edge is shown at the top-front-right,
       with the sticker to name on top; type its letter. Optionally
       the letters missed or slow come up more often.
     - Execution: letter pairs to execute from a solved cube (one
       pair, or the full memo of a random scramble traced from the
       buffer with cycle breaks), timed, with DNF.

   Stickers are named per face U L F R B D, four corners then four
   edges each, clockwise from the top-left of the face as drawn on
   the net (tr-core.js FACE_READ). The memo tracer works on a map
   location → sticker and is checked by scripts/test_trainers.js:
   doing the targets as swaps with the buffer solves the pieces.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const { t, esc } = TR;

    TR.text({
        en: {
            'bld.recTitle': 'Blindfolded letters', 'bld.recDesc': 'A piece is shown: type the letter of its top sticker in your scheme.',
            'bld.exeTitle': 'Blindfolded execution', 'bld.exeDesc': 'Execute letter pairs from a solved cube, one pair or a whole memo, against the clock.',
            'bld.pieces': 'Pieces', 'bld.corners': 'Corners', 'bld.edges': 'Edges', 'bld.both': 'Both',
            'bld.smart': 'More often: the letters you miss or are slow on', 'bld.start': 'Start',
            'bld.q': 'Letter of the top sticker?', 'bld.typeHint': 'Type the letter, or tap it.', 'bld.was': 'It was {l}.',
            'bld.score': '{ok} / {n} right · {s} s on average', 'bld.weak': 'Your hardest letters',
            'bld.scheme': 'Letter scheme', 'bld.schemeC': 'Corners (24 letters, U L F R B D)', 'bld.schemeE': 'Edges (24 letters)',
            'bld.schemeReset': 'Back to Speffz', 'bld.schemeBad': 'Each scheme needs 24 letters.',
            'bld.what': 'What to do', 'bld.full': 'Whole memo', 'bld.pair': 'One pair', 'bld.order': 'Order',
            'bld.c': 'Corners', 'bld.e': 'Edges', 'bld.ce': 'Corners, then edges', 'bld.ec': 'Edges, then corners',
            'bld.buffers': 'Buffers', 'bld.threeStyle': 'UFR and UF', 'bld.op': 'UBL and UR',
            'bld.parity': 'Parity', 'bld.twist': 'Buffer twisted', 'bld.flip': 'Buffer flipped',
            'bld.scramble': 'Scramble (to check your memo)', 'bld.pad': 'Space or tap to start; any key or tap to stop.',
            'bld.dnf': 'DNF', 'bld.ok': 'OK', 'bld.next': 'Next', 'bld.clear': 'Clear', 'bld.times': 'Times',
        },
        pt: {
            'bld.recTitle': 'Letras às cegas', 'bld.recDesc': 'Aparece uma peça: escreve a letra do sticker de cima no teu esquema.',
            'bld.exeTitle': 'Execução às cegas', 'bld.exeDesc': 'Executa pares de letras a partir do cubo resolvido, um par ou uma memo inteira, contra o relógio.',
            'bld.pieces': 'Peças', 'bld.corners': 'Cantos', 'bld.edges': 'Arestas', 'bld.both': 'Ambos',
            'bld.smart': 'Mais vezes: as letras que falhas ou em que és lento', 'bld.start': 'Começar',
            'bld.q': 'Letra do sticker de cima?', 'bld.typeHint': 'Escreve a letra, ou toca nela.', 'bld.was': 'Era {l}.',
            'bld.score': '{ok} / {n} certas · {s} s em média', 'bld.weak': 'As tuas letras mais difíceis',
            'bld.scheme': 'Esquema de letras', 'bld.schemeC': 'Cantos (24 letras, U L F R B D)', 'bld.schemeE': 'Arestas (24 letras)',
            'bld.schemeReset': 'Voltar ao Speffz', 'bld.schemeBad': 'Cada esquema precisa de 24 letras.',
            'bld.what': 'O que fazer', 'bld.full': 'Memo inteira', 'bld.pair': 'Um par', 'bld.order': 'Ordem',
            'bld.c': 'Cantos', 'bld.e': 'Arestas', 'bld.ce': 'Cantos e depois arestas', 'bld.ec': 'Arestas e depois cantos',
            'bld.buffers': 'Buffers', 'bld.threeStyle': 'UFR e UF', 'bld.op': 'UBL e UR',
            'bld.parity': 'Paridade', 'bld.twist': 'Buffer torcido', 'bld.flip': 'Buffer virado',
            'bld.scramble': 'Scramble (para verificares a memo)', 'bld.pad': 'Espaço ou toque para começar; qualquer tecla ou toque para parar.',
            'bld.dnf': 'DNF', 'bld.ok': 'OK', 'bld.next': 'Seguinte', 'bld.clear': 'Limpar', 'bld.times': 'Tempos',
        },
        es: {
            'bld.recTitle': 'Letras a ciegas', 'bld.recDesc': 'Aparece una pieza: escribe la letra de su pegatina de arriba en tu esquema.',
            'bld.exeTitle': 'Ejecución a ciegas', 'bld.exeDesc': 'Ejecuta pares de letras desde el cubo resuelto, un par o una memo entera, contra el reloj.',
            'bld.pieces': 'Piezas', 'bld.corners': 'Esquinas', 'bld.edges': 'Aristas', 'bld.both': 'Ambas',
            'bld.smart': 'Más a menudo: las letras que fallas o en las que vas lento', 'bld.start': 'Empezar',
            'bld.q': '¿Letra de la pegatina de arriba?', 'bld.typeHint': 'Escribe la letra, o tócala.', 'bld.was': 'Era {l}.',
            'bld.score': '{ok} / {n} bien · {s} s de media', 'bld.weak': 'Tus letras más difíciles',
            'bld.scheme': 'Esquema de letras', 'bld.schemeC': 'Esquinas (24 letras, U L F R B D)', 'bld.schemeE': 'Aristas (24 letras)',
            'bld.schemeReset': 'Volver a Speffz', 'bld.schemeBad': 'Cada esquema necesita 24 letras.',
            'bld.what': 'Qué hacer', 'bld.full': 'Memo entera', 'bld.pair': 'Un par', 'bld.order': 'Orden',
            'bld.c': 'Esquinas', 'bld.e': 'Aristas', 'bld.ce': 'Esquinas y luego aristas', 'bld.ec': 'Aristas y luego esquinas',
            'bld.buffers': 'Buffers', 'bld.threeStyle': 'UFR y UF', 'bld.op': 'UBL y UR',
            'bld.parity': 'Paridad', 'bld.twist': 'Buffer girado', 'bld.flip': 'Buffer volteado',
            'bld.scramble': 'Mezcla (para comprobar tu memo)', 'bld.pad': 'Espacio o toque para empezar; cualquier tecla o toque para parar.',
            'bld.dnf': 'DNF', 'bld.ok': 'OK', 'bld.next': 'Siguiente', 'bld.clear': 'Borrar', 'bld.times': 'Tiempos',
        },
    });

    // ---- stickers and the letter scheme --------------------------------------------
    const SPEFFZ = 'ABCDEFGHIJKLMNOPQRSTUVWX';
    const FACE_ORDER = 'ULFRBD';
    const SLOTS = { c: [0, 2, 8, 6], e: [1, 5, 7, 3] };
    const NORMAL_FACE = { '0,1,0': 'U', '0,-1,0': 'D', '0,0,1': 'F', '0,0,-1': 'B', '1,0,0': 'R', '-1,0,0': 'L' };
    const FACE_COLOUR = (() => { const fc = TR.faces(TR.wcaSolved()); const o = {}; Object.keys(fc).forEach(f => { o[f] = fc[f][4]; }); return o; })();

    /** The 24 stickers of a kind ('c' | 'e'), index = letter index: { f, i, p, n }. */
    function stickers(kind) {
        const out = [];
        for (const f of FACE_ORDER) {
            const fr = TR.FACE_READ[f];
            for (const i of SLOTS[kind]) out.push({ f, i, p: fr.cell(Math.floor(i / 3), i % 3), n: fr.n });
        }
        return out;
    }
    const ST = { c: stickers('c'), e: stickers('e') };
    const keyOf = (p, n) => p.join() + '|' + n.join();
    const INDEX = { c: {}, e: {} };
    ['c', 'e'].forEach(k => ST[k].forEach((s, i) => { INDEX[k][keyOf(s.p, s.n)] = i; }));
    const pieceOf = (kind, i) => ST[kind][i].p.join();
    const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    const DET_CW = det([0, 1, 0], [1, 0, 0], [0, 0, 1]); // U → R → F is clockwise at UFR

    /** Stickers of the piece of sticker i, starting at i, clockwise (corners). */
    function pieceStickers(kind, i) {
        const s = ST[kind][i];
        const others = ST[kind].map((x, j) => j).filter(j => j !== i && pieceOf(kind, j) === pieceOf(kind, i));
        if (kind === 'c' && det(s.n, ST[kind][others[0]].n, ST[kind][others[1]].n) !== DET_CW) others.reverse();
        return [i].concat(others);
    }

    /** Faces for the picture: the piece of sticker i at UFR (corner) or UF (edge), sticker i on top. */
    function pieceFaces(kind, i) {
        const fc = {}; 'UDFBRL'.split('').forEach(f => { fc[f] = Array(9).fill('X'); });
        const cols = pieceStickers(kind, i).map(j => FACE_COLOUR[NORMAL_FACE[ST[kind][j].n.join()]]);
        if (kind === 'c') { fc.U[8] = cols[0]; fc.R[0] = cols[1]; fc.F[2] = cols[2]; } else { fc.U[7] = cols[0]; fc.F[1] = cols[1]; }
        fc.U[4] = FACE_COLOUR.U; fc.F[4] = FACE_COLOUR.F; fc.R[4] = FACE_COLOUR.R;
        return fc;
    }

    // ---- memo ---------------------------------------------------------------------------
    /** location index → sticker index now there, for one kind, in a cube state. */
    function locationMap(state, kind) {
        const byPos = {};
        state.forEach(s => { (byPos[s.p.join()] = byPos[s.p.join()] || []).push(s); });
        // a sticker's identity: the colours of its piece + its own colour
        const ident = {};
        const solved = TR.wcaSolved();
        const solvedPos = {};
        solved.forEach(s => { (solvedPos[s.p.join()] = solvedPos[s.p.join()] || []).push(s); });
        ST[kind].forEach((s, i) => {
            const set = solvedPos[s.p.join()].map(x => x.c).sort().join('');
            const own = solved.find(x => keyOf(x.p, x.n) === keyOf(s.p, s.n)).c;
            ident[set + ':' + own] = i;
        });
        return ST[kind].map(s => {
            const here = state.find(x => keyOf(x.p, x.n) === keyOf(s.p, s.n));
            const set = byPos[s.p.join()].map(x => x.c).sort().join('');
            return ident[set + ':' + here.c];
        });
    }

    /** Swap the piece at the buffer with the one at location T, the buffer sticker going to T. */
    function swap(kind, at, buffer, T) {
        const b = pieceStickers(kind, buffer), tt = pieceStickers(kind, T);
        const tmp = b.map(x => at[x]);
        b.forEach((x, k) => { at[x] = at[tt[k]]; });
        tt.forEach((x, k) => { at[x] = tmp[k]; });
    }

    /**
     * Trace the targets (letter indices) from a location map, cycle breaks
     * taken in letter order. → { targets, bufferOff } (bufferOff: the buffer
     * piece is left twisted or flipped).
     */
    function trace(kind, map, buffer) {
        const at = map.slice();
        const bufPiece = pieceOf(kind, buffer);
        const targets = [];
        for (let guard = 0; guard < 40; guard++) {
            const s = at[buffer];
            if (pieceOf(kind, s) !== bufPiece) { targets.push(s); swap(kind, at, buffer, s); continue; }
            const open = ST[kind].findIndex((x, i) => pieceOf(kind, i) !== bufPiece && at[i] !== i);
            if (open < 0) break;
            targets.push(open); swap(kind, at, buffer, open);
        }
        return { targets, bufferOff: at[buffer] !== buffer, at };
    }

    function memo(scramble, buffers) {
        const st = TR.scrambled(scramble);
        const c = trace('c', locationMap(st, 'c'), buffers.c);
        const e = trace('e', locationMap(st, 'e'), buffers.e);
        return { c, e, parity: c.targets.length % 2 === 1 };
    }

    const BUFFERS = { '3style': { c: 2, e: 2 }, op: { c: 0, e: 1 } }; // UFR / UF, UBL / UR

    const pairs = (letters) => { const out = []; for (let i = 0; i < letters.length; i += 2) out.push(letters.slice(i, i + 2)); return out.join(' '); };

    function loadScheme() {
        const s = TR.load('bld_scheme', null);
        return s && s.c && s.c.length === 24 && s.e && s.e.length === 24 ? s : { c: SPEFFZ, e: SPEFFZ };
    }

    function schemeHtml(scheme) {
        return `<details class="tr-panel tr-details"><summary>${esc(t('bld.scheme'))}</summary>
            <label class="tr-opt">${esc(t('bld.schemeC'))}<input class="form-input" data-scheme="c" maxlength="24" value="${esc(scheme.c)}" spellcheck="false" autocomplete="off" style="font-family:var(--vg-mono,monospace)"></label>
            <label class="tr-opt">${esc(t('bld.schemeE'))}<input class="form-input" data-scheme="e" maxlength="24" value="${esc(scheme.e)}" spellcheck="false" autocomplete="off" style="font-family:var(--vg-mono,monospace)"></label>
            <button type="button" class="tr-chip" data-scheme-reset="1">${esc(t('bld.schemeReset'))}</button>
            <p class="tr-muted" data-scheme-msg></p></details>`;
    }
    function bindScheme(el, getScheme, setScheme) {
        el.addEventListener('change', e => {
            const k = e.target.dataset && e.target.dataset.scheme;
            if (!k) return;
            const v = e.target.value.replace(/\s+/g, '');
            const msg = el.querySelector('[data-scheme-msg]');
            if (v.length !== 24) { if (msg) msg.textContent = t('bld.schemeBad'); return; }
            const s = getScheme(); s[k] = v; setScheme(s);
        });
        el.addEventListener('click', e => { if (e.target.closest('[data-scheme-reset]')) setScheme({ c: SPEFFZ, e: SPEFFZ }); });
    }
    const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === v}">${esc(t(k))}</button>`).join('')}</div>`;

    // ---- Letters (recognition) ---------------------------------------------------------
    /** Weighted pick of a sticker: misses and slow answers weigh more. */
    function pickSticker(kinds, stats, smart, avoid) {
        const pool = [];
        kinds.forEach(kind => ST[kind].forEach((s, i) => {
            const id = kind + i;
            // buffer-free: every sticker is fair game in recognition
            let w = 1;
            if (smart) {
                const r = stats[id] || { n: 0, miss: 0, ms: 0 };
                const avg = r.n ? r.ms / r.n : 3000;
                w = 1 + 3 * (r.miss / Math.max(1, r.n)) * Math.min(r.n, 5) + Math.min(3, avg / 1500) + (r.n ? 0 : 1);
            }
            if (id !== avoid) pool.push({ kind, i, id, w });
        }));
        let x = Math.random() * pool.reduce((a, b) => a + b.w, 0);
        for (const p of pool) { x -= p.w; if (x <= 0) return p; }
        return pool[pool.length - 1];
    }

    function mountRec(el) {
        const p = Object.assign({ pieces: 'c', smart: true }, TR.load('bldrec', {}));
        let scheme = loadScheme();
        const S = { stats: TR.load('bldrec_stats', {}), cur: null, shown: 0, last: null, n: 0, ok: 0, ms: 0 };
        const kinds = () => (p.pieces === 'both' ? ['c', 'e'] : [p.pieces]);
        const next = () => { S.cur = pickSticker(kinds(), S.stats, p.smart, S.cur && S.cur.id); S.shown = performance.now(); };

        function render() {
            const sch = scheme;
            const letters = kinds().length === 1 ? sch[kinds()[0]] : Array.from(new Set((sch.c + sch.e).split(''))).join('');
            const weak = Object.keys(S.stats).map(id => ({ id, r: S.stats[id] })).filter(x => x.r.n)
                .sort((a, b) => (b.r.miss / b.r.n + b.r.ms / b.r.n / 4000) - (a.r.miss / a.r.n + a.r.ms / a.r.n / 4000)).slice(0, 8);
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('bld.pieces'))}${seg('pieces', p.pieces, [['c', 'bld.corners'], ['e', 'bld.edges'], ['both', 'bld.both']])}</label>
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="smart"${p.smart ? ' checked' : ''}> ${esc(t('bld.smart'))}</label>
                </div>
                <div class="tr-layout">
                    <div class="tr-panel tr-center">
                        <p class="tr-score">${esc(t('bld.score', { ok: S.ok, n: S.n, s: S.n ? (S.ms / S.n / 1000).toFixed(2) : '0.00' }))}</p>
                        ${S.cur ? `${TR.isoSvg(pieceFaces(S.cur.kind, S.cur.i), t('bld.q'))}
                            <p>${esc(t('bld.q'))}</p>
                            <div class="tr-answers tr-letters">${letters.split('').map(l => `<button type="button" class="btn btn-secondary" data-letter="${esc(l)}">${esc(l)}</button>`).join('')}</div>
                            <p class="tr-muted">${esc(t('bld.typeHint'))}</p>`
                        : `<button type="button" class="btn btn-primary" data-start="1">${esc(t('bld.start'))}</button>`}
                        ${S.last ? `<p class="${S.last.ok ? 'tr-ok' : 'tr-bad'}">${S.last.ok ? '✓' : esc(t('bld.was', { l: S.last.letter }))}</p>` : ''}
                    </div>
                    <aside class="tr-panel">
                        <div class="tr-head"><span>${esc(t('bld.weak'))}</span>${weak.length ? `<button type="button" class="tr-chip" data-clear="1">${esc(t('bld.clear'))}</button>` : ''}</div>
                        <table class="tr-table"><tbody>${weak.map(w => `<tr><td><b>${esc(scheme[w.id[0]][+w.id.slice(1)])}</b> ${esc(w.id[0] === 'c' ? t('bld.corners') : t('bld.edges'))}</td><td class="num">${Math.round(100 * (1 - w.r.miss / w.r.n))}%</td><td class="num">${(w.r.ms / w.r.n / 1000).toFixed(2)} s</td></tr>`).join('')}</tbody></table>
                    </aside>
                </div>
                ${schemeHtml(scheme)}`;
        }
        function answer(letter) {
            if (!S.cur) return;
            const right = scheme[S.cur.kind][S.cur.i];
            const ok = letter.toUpperCase() === right.toUpperCase();
            const ms = performance.now() - S.shown;
            const r = S.stats[S.cur.id] = S.stats[S.cur.id] || { n: 0, miss: 0, ms: 0 };
            r.n++; r.ms += Math.min(ms, 20000); if (!ok) r.miss++;
            TR.save('bldrec_stats', S.stats);
            S.n++; if (ok) S.ok++; S.ms += ms;
            S.last = { ok, letter: right };
            next(); render();
        }
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            const d = b.dataset;
            if (d.set) { p[d.set] = d.val; TR.save('bldrec', p); if (S.cur) next(); render(); }
            else if (d.start) { next(); render(); }
            else if (d.letter) answer(d.letter);
            else if (d.clear) { S.stats = {}; TR.save('bldrec_stats', {}); render(); }
        });
        el.addEventListener('change', e => { if (e.target.dataset.bool) { p.smart = e.target.checked; TR.save('bldrec', p); } });
        bindScheme(el, () => Object.assign({}, scheme), s => { scheme = s; TR.save('bld_scheme', s); render(); });
        const onKey = e => {
            if (!TR.visible(el) || !S.cur || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
            if (e.key.length === 1 && /\S/.test(e.key)) { e.preventDefault(); answer(e.key); }
        };
        document.addEventListener('keydown', onKey);
        render();
        return { leave() { document.removeEventListener('keydown', onKey); } };
    }

    // ---- Execution -----------------------------------------------------------------------
    function randomPair(kind, buffer) {
        const bp = pieceOf(kind, buffer);
        const ok = ST[kind].map((s, i) => i).filter(i => pieceOf(kind, i) !== bp);
        const a = TR.pick(ok);
        const b = TR.pick(ok.filter(i => pieceOf(kind, i) !== pieceOf(kind, a)));
        return [a, b];
    }

    function mountExe(el) {
        const p = Object.assign({ what: 'full', order: 'ce', buffers: '3style' }, TR.load('bldexe', {}));
        let scheme = loadScheme();
        const S = { times: TR.load('bldexe_times', []), round: null, timer: null };

        function newRound() {
            const B = BUFFERS[p.buffers];
            const order = { c: ['c'], e: ['e'], ce: ['c', 'e'], ec: ['e', 'c'] }[p.order];
            if (p.what === 'pair') {
                const kind = TR.pick(order);
                S.round = { parts: [{ kind, letters: randomPair(kind, B[kind]).map(i => scheme[kind][i]).join('') }] };
            } else {
                const scr = TR.randomMoves(20);
                const m = memo(scr, B);
                S.round = {
                    scr, parity: m.parity,
                    parts: order.map(kind => ({ kind, letters: m[kind].targets.map(i => scheme[kind][i]).join(''), off: m[kind].bufferOff })),
                };
            }
        }
        function render() {
            const r = S.round;
                        el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('bld.what'))}${seg('what', p.what, [['full', 'bld.full'], ['pair', 'bld.pair']])}</label>
                    <label class="tr-opt">${esc(t('bld.order'))}${seg('order', p.order, [['c', 'bld.c'], ['e', 'bld.e'], ['ce', 'bld.ce'], ['ec', 'bld.ec']])}</label>
                    <label class="tr-opt">${esc(t('bld.buffers'))}${seg('buffers', p.buffers, [['3style', 'bld.threeStyle'], ['op', 'bld.op']])}</label>
                </div>
                <div class="tr-layout">
                    <div class="tr-panel tr-center">
                        ${r.parts.map(part => `<p class="tr-label">${esc(part.kind === 'c' ? t('bld.corners') : t('bld.edges'))}${part.off ? ` · ${esc(part.kind === 'c' ? t('bld.twist') : t('bld.flip'))}` : ''}</p>
                            <p class="tr-alg tr-memo">${esc(pairs(part.letters)) || '—'}</p>`).join('')}
                        ${r.parity ? `<p class="tr-warn">${esc(t('bld.parity'))}</p>` : ''}
                        <button type="button" class="tr-clock" data-pad="1"><span class="tr-time" id="tr-bld-time">0.00</span></button>
                        <p class="tr-muted">${esc(t('bld.pad'))}</p>
                        <div class="tr-strip">
                            ${S.times.length ? `<button type="button" class="tr-chip" data-dnf="1">${esc(S.times[0].dnf ? t('bld.ok') : t('bld.dnf'))}</button>` : ''}
                            <button type="button" class="tr-chip" data-next="1">${esc(t('bld.next'))}</button>
                        </div>
                        ${r.scr ? `<details class="tr-details"><summary>${esc(t('bld.scramble'))}</summary><p class="tr-scramble">${esc(r.scr)}</p></details>` : ''}
                    </div>
                    <aside class="tr-panel">
                        <div class="tr-head"><span>${esc(t('bld.times'))}</span>${S.times.length ? `<button type="button" class="tr-chip" data-clear="1">${esc(t('bld.clear'))}</button>` : ''}</div>
                        ${TR.statsHtml(S.times)}
                        <ol class="tr-times">${S.times.slice(0, 50).map(x => `<li>${x.dnf ? 'DNF' : TR.fmt(x.ms)} <span class="tr-muted">${esc(x.memo)}</span></li>`).join('')}</ol>
                    </aside>
                </div>
                ${schemeHtml(scheme)}`;
            bindTimer();
        }
        function bindTimer() {
            if (S.timer) S.timer.destroy();
            S.timer = TR.timer({
                el: el.querySelector('#tr-bld-time'), pad: el.querySelector('[data-pad]'),
                active: () => TR.visible(el),
                onStop: ms => {
                    S.times.unshift({ ms, dnf: false, memo: S.round.parts.map(x => x.letters).join(' / ') });
                    S.times = S.times.slice(0, 500);
                    TR.save('bldexe_times', S.times);
                    newRound(); render();
                },
            });
        }
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            const d = b.dataset;
            if (d.set) { p[d.set] = d.val; TR.save('bldexe', p); newRound(); render(); }
            else if (d.next) { newRound(); render(); }
            else if (d.dnf && S.times.length) { S.times[0].dnf = !S.times[0].dnf; TR.save('bldexe_times', S.times); render(); }
            else if (d.clear) { S.times = []; TR.save('bldexe_times', []); render(); }
        });
        bindScheme(el, () => Object.assign({}, scheme), s => { scheme = s; TR.save('bld_scheme', s); newRound(); render(); });
        newRound(); render();
        return { leave() { if (S.timer) S.timer.destroy(); }, pause() { if (S.timer) S.timer.stop(); } };
    }

    TR.register({ id: 'bldrec', cat: 'bld', title: 'bld.recTitle', desc: 'bld.recDesc', mount: mountRec });
    TR.register({ id: 'bldexe', cat: 'bld', title: 'bld.exeTitle', desc: 'bld.exeDesc', mount: mountExe });
    TR.bld = { ST, SPEFFZ, stickers, pieceStickers, pieceFaces, locationMap, swap, trace, memo, pickSticker, randomPair, BUFFERS };
})(typeof window !== 'undefined' ? window : globalThis);
