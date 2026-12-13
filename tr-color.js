/* ============================================================
   CubingHQ — Trainer: which colour is hidden?
   ------------------------------------------------------------
   Two colours are shown, the third is hidden; the visitor picks it
   from the two colours it can be (the pair of the axis left). Builds
   the reflex of reading a piece without reconstructing the scheme.

     - Centres: the cube in one of its 24 orientations; the U and F
       centres show, R is hidden.
     - Corner: a scrambled cube; only the U-F-R corner shows, with one
       of its stickers hidden (optionally the centres too, held in the
       orientations chosen: fixed, y, x2 y, or all 24).

   Keys: ← and → (the two answers). answerFor / candidates are pure
   and checked by scripts/test_trainers.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const { t, esc } = TR;

    TR.text({
        en: {
            'color.title': 'Which colour is hidden?', 'color.desc': 'Two colours of a corner or two centres are shown: say the third.',
            'color.mode': 'Show', 'color.centres': 'Centres', 'color.corner': 'A corner',
            'color.withCentres': 'Show the centres', 'color.hide': 'Hidden sticker', 'color.random': 'Random',
            'color.top': 'Top', 'color.front': 'Front', 'color.right': 'Right',
            'color.orient': 'Orientations', 'color.fixed': 'Fixed', 'color.y': 'Any y', 'color.dual': 'x2 and y', 'color.all': 'All 24',
            'color.noTop': 'Skip when the top sticker matches the top centre', 'color.timer': 'Time it',
            'color.start': 'Start', 'color.q': 'Which colour is the grey sticker?', 'color.keys': 'Keys ← and →',
            'color.avg': '{s} s per answer', 'color.was': 'It was {c}.',
            'c.W': 'White', 'c.Y': 'Yellow', 'c.G': 'Green', 'c.B': 'Blue', 'c.R': 'Red', 'c.O': 'Orange',
        },
        pt: {
            'color.title': 'Que cor está escondida?', 'color.desc': 'Vês duas cores de um canto, ou dois centros: diz a terceira.',
            'color.mode': 'Mostrar', 'color.centres': 'Centros', 'color.corner': 'Um canto',
            'color.withCentres': 'Mostrar os centros', 'color.hide': 'Sticker escondido', 'color.random': 'Aleatório',
            'color.top': 'Cima', 'color.front': 'Frente', 'color.right': 'Direita',
            'color.orient': 'Orientações', 'color.fixed': 'Fixa', 'color.y': 'Qualquer y', 'color.dual': 'x2 e y', 'color.all': 'Todas as 24',
            'color.noTop': 'Saltar quando o sticker de cima é igual ao centro de cima', 'color.timer': 'Cronometrar',
            'color.start': 'Começar', 'color.q': 'De que cor é o sticker cinzento?', 'color.keys': 'Teclas ← e →',
            'color.avg': '{s} s por resposta', 'color.was': 'Era {c}.',
            'c.W': 'Branco', 'c.Y': 'Amarelo', 'c.G': 'Verde', 'c.B': 'Azul', 'c.R': 'Vermelho', 'c.O': 'Laranja',
        },
        es: {
            'color.title': '¿Qué color está oculto?', 'color.desc': 'Ves dos colores de una esquina, o dos centros: di el tercero.',
            'color.mode': 'Mostrar', 'color.centres': 'Centros', 'color.corner': 'Una esquina',
            'color.withCentres': 'Mostrar los centros', 'color.hide': 'Sticker oculto', 'color.random': 'Aleatorio',
            'color.top': 'Arriba', 'color.front': 'Frente', 'color.right': 'Derecha',
            'color.orient': 'Orientaciones', 'color.fixed': 'Fija', 'color.y': 'Cualquier y', 'color.dual': 'x2 e y', 'color.all': 'Las 24',
            'color.noTop': 'Saltar cuando el sticker de arriba coincide con el centro de arriba', 'color.timer': 'Cronometrar',
            'color.start': 'Empezar', 'color.q': '¿De qué color es el sticker gris?', 'color.keys': 'Teclas ← y →',
            'color.avg': '{s} s por respuesta', 'color.was': 'Era {c}.',
            'c.W': 'Blanco', 'c.Y': 'Amarillo', 'c.G': 'Verde', 'c.B': 'Azul', 'c.R': 'Rojo', 'c.O': 'Naranja',
        },
    });

    const OPP = { W: 'Y', Y: 'W', G: 'B', B: 'G', R: 'O', O: 'R' };
    const Y_ROT = ['', 'y', 'y2', "y'"];
    const ORIENT = {
        fixed: [''],
        y: Y_ROT,
        dual: Y_ROT.concat(Y_ROT.map(r => ('x2 ' + r).trim())),
        all: ['', 'x', 'x2', "x'", 'z', "z'"].reduce((a, b) => a.concat(Y_ROT.map(r => (b + ' ' + r).trim())), []),
    };
    // Where the U-F-R corner's stickers are in TR.faces(): U 8, F 2, R 0.
    const SPOT = { U: 8, F: 2, R: 0 };

    /** The two colours a hidden sticker can be, given the two shown. */
    function candidates(a, b) {
        return ['W', 'G', 'R'].map(c => [c, OPP[c]]).find(([c, o]) => c !== a && c !== b && o !== a && o !== b);
    }

    /** A round: { fc (faces), hide: 'U'|'F'|'R', answer, choices: [c1, c2], mode }. */
    function makeRound(p) {
        for (let i = 0; i < 200; i++) {
            if (p.mode === 'centres') {
                const st = TR.Core.apply(TR.wcaSolved(), TR.pick(ORIENT.all) || '');
                const fc = TR.faces(st);
                return { mode: 'centres', fc, hide: 'R', answer: fc.R[4], choices: candidates(fc.U[4], fc.F[4]) };
            }
            const rot = TR.pick(ORIENT[p.orient] || ORIENT.fixed);
            const st = TR.Core.apply(TR.scrambled(TR.randomMoves(25)), rot || '');
            const fc = TR.faces(st);
            if (p.noTop && fc.U[SPOT.U] === fc.U[4]) continue;
            const hide = p.hide === 'random' ? TR.pick(['U', 'F', 'R']) : p.hide;
            const shown = ['U', 'F', 'R'].filter(f => f !== hide).map(f => fc[f][SPOT[f]]);
            return { mode: 'corner', fc, hide, answer: fc[hide][SPOT[hide]], choices: candidates(shown[0], shown[1]), centres: p.centres };
        }
        return null;
    }

    function maskFor(r) {
        return (f, i) => {
            if (r.mode === 'centres') return f === 'R' || i !== 4 ? f === 'R' : false;
            if (f === r.hide && i === SPOT[f]) return true;
            if (i === SPOT[f]) return false;
            if (i === 4 && r.centres) return false;
            return true;
        };
    }

    function centreFaces(fc) {
        // Centres mode draws each face in its centre's colour (a 1x1 cube).
        const out = {};
        Object.keys(fc).forEach(f => { out[f] = Array(9).fill(fc[f][4]); });
        return out;
    }

    function mount(el) {
        const p = Object.assign({ mode: 'corner', centres: false, hide: 'R', orient: 'fixed', noTop: false, timer: false }, TR.load('color', {}));
        const S = { r: null, ok: 0, n: 0, last: null, t0: 0, total: 0, running: false, shownAt: 0 };
        const save = () => TR.save('color', p);

        function next() { S.r = makeRound(p); S.shownAt = performance.now(); render(); }
        function render() {
            const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === v}">${esc(t(k))}</button>`).join('')}</div>`;
            const r = S.r;
            const pct = S.n ? (100 * S.ok / S.n).toFixed(1) : '0.0';
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('color.mode'))}${seg('mode', p.mode, [['corner', 'color.corner'], ['centres', 'color.centres']])}</label>
                    ${p.mode === 'corner' ? `
                        <label class="tr-opt">${esc(t('color.hide'))}${seg('hide', p.hide, [['R', 'color.right'], ['F', 'color.front'], ['U', 'color.top'], ['random', 'color.random']])}</label>
                        <label class="tr-opt tr-check"><input type="checkbox" data-bool="centres"${p.centres ? ' checked' : ''}> ${esc(t('color.withCentres'))}</label>
                        ${p.centres ? `<label class="tr-opt">${esc(t('color.orient'))}${seg('orient', p.orient, [['fixed', 'color.fixed'], ['y', 'color.y'], ['dual', 'color.dual'], ['all', 'color.all']])}</label>
                        <label class="tr-opt tr-check"><input type="checkbox" data-bool="noTop"${p.noTop ? ' checked' : ''}> ${esc(t('color.noTop'))}</label>` : ''}` : ''}
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="timer"${p.timer ? ' checked' : ''}> ${esc(t('color.timer'))}</label>
                </div>
                <div class="tr-panel tr-center">
                    <p class="tr-score">${S.ok} / ${S.n} = ${pct}%${p.timer && S.n ? ` <span class="tr-muted">· ${esc(t('color.avg', { s: (S.total / S.n / 1000).toFixed(2) }))}</span>` : ''}</p>
                    ${r ? `${TR.isoSvg(r.mode === 'centres' ? centreFaces(r.fc) : r.fc, t('color.q'), maskFor(r))}
                        <p>${esc(t('color.q'))}</p>
                        <div class="tr-answers">${r.choices.map((c, i) => `<button type="button" class="btn btn-secondary" data-ans="${c}" style="border-color:${TR.HEX[c]}"><kbd>${i ? '→' : '←'}</kbd><span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${TR.HEX[c]};margin-right:6px;vertical-align:-2px"></span>${esc(t('c.' + c))}</button>`).join('')}</div>
                        <p class="tr-muted">${esc(t('color.keys'))}</p>` : `<button type="button" class="btn btn-primary" data-start="1">${esc(t('color.start'))}</button>`}
                    ${S.last ? `<p class="${S.last.ok ? 'tr-ok' : 'tr-bad'}">${esc(S.last.ok ? '✓' : '✗ ' + t('color.was', { c: t('c.' + S.last.answer) }))}</p>` : ''}
                </div>`;
        }
        function answer(c) {
            if (!S.r) return;
            const ok = c === S.r.answer;
            S.n++; if (ok) S.ok++;
            S.total += performance.now() - S.shownAt;
            S.last = { ok, answer: S.r.answer };
            next();
        }
        el.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.set) { p[b.dataset.set] = b.dataset.val; save(); if (S.r) next(); else render(); }
            else if (b.dataset.start) { S.ok = 0; S.n = 0; S.total = 0; S.last = null; next(); }
            else if (b.dataset.ans) answer(b.dataset.ans);
        });
        el.addEventListener('change', e => {
            if (!e.target.dataset.bool) return;
            p[e.target.dataset.bool] = e.target.checked; save();
            if (S.r) next(); else render();
        });
        const onKey = e => {
            if (!TR.visible(el) || !S.r || e.target.closest('input, textarea, select')) return;
            if (e.key === 'ArrowLeft') { e.preventDefault(); answer(S.r.choices[0]); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); answer(S.r.choices[1]); }
        };
        document.addEventListener('keydown', onKey);
        render();
        return { leave() { document.removeEventListener('keydown', onKey); } };
    }

    TR.register({ id: 'color', cat: 'vision', title: 'color.title', desc: 'color.desc', mount });
    TR.color = { makeRound, candidates, ORIENT };
})(typeof window !== 'undefined' ? window : globalThis);
