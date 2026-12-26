/* ============================================================
   CubingHQ — trainer: planning an xcross
   ------------------------------------------------------------
   Scrambles whose shortest cross-plus-first-pair has the number of
   moves asked for. Look for it in inspection (with the clock, if
   wanted), then write what was found, checked on the cube, or see the
   shortest ones move by move. The solver is xcross-solver.js.
   ============================================================ */
(function (root) {
    'use strict';
    const node = typeof require === 'function' && typeof module !== 'undefined';
    const TR = root.TR || (node ? require('./tr-core.js') : null);
    const X = root.XCrossSolver || (node ? require('./xcross-solver.js') : null);
    if (!TR || !X) return;
    const { t, esc } = TR;
    TR.text({
        en: {
            'xc.title': 'Xcross inspection', 'xc.desc': 'Cross and first pair in one plan. Scrambles from 3 to 8 moves, checked by a solver.',
            'xc.moves': 'Shortest xcross (moves)', 'xc.colour': 'Cross', 'xc.white': 'White', 'xc.yellow': 'Yellow', 'xc.green': 'Green', 'xc.blue': 'Blue', 'xc.red': 'Red', 'xc.orange': 'Orange',
            'xc.hold': 'Hold it with {c} at the bottom ({r}).', 'xc.hold0': 'Hold it with {c} at the bottom, as you scrambled it.', 'xc.pad': 'Space or tap: starts and ends inspection.', 'xc.next': 'Next scramble', 'xc.slot': 'Hint: which slot', 'xc.one': 'Next move', 'xc.all': 'Show all',
            'xc.input': 'Your xcross, as you hold it (Enter)', 'xc.bad': 'Those are not moves.', 'xc.nocross': 'The cross is not done yet.', 'xc.nopair': 'Cross done, but no pair is in its slot.', 'xc.ok': 'Xcross in {n} moves: as short as it gets.', 'xc.long': 'Xcross in {n} moves. There is one in {b}.',
            'xc.FR': 'front right', 'xc.FL': 'front left', 'xc.BR': 'back right', 'xc.BL': 'back left', 'xc.sols': 'Shortest: {n} moves', 'xc.stats': '{ok} of {n} found · {s} s of inspection',
        },
        pt: {
            'xc.title': 'Inspeção de xcross', 'xc.desc': 'Cruz e primeiro par num só plano. Scrambles de 3 a 8 jogadas, verificados por um solver.',
            'xc.moves': 'Xcross mais curta (jogadas)', 'xc.colour': 'Cruz', 'xc.white': 'Branca', 'xc.yellow': 'Amarela', 'xc.green': 'Verde', 'xc.blue': 'Azul', 'xc.red': 'Vermelha', 'xc.orange': 'Laranja',
            'xc.hold': 'Segura-o com a cor {c} em baixo ({r}).', 'xc.hold0': 'Segura-o com a cor {c} em baixo, como o baralhaste.', 'xc.pad': 'Espaço ou toque: começa e acaba a inspeção.', 'xc.next': 'Próximo scramble', 'xc.slot': 'Pista: que slot', 'xc.one': 'Próxima jogada', 'xc.all': 'Mostrar tudo',
            'xc.input': 'A tua xcross, como seguras o cubo (Enter)', 'xc.bad': 'Isso não são jogadas.', 'xc.nocross': 'A cruz ainda não está feita.', 'xc.nopair': 'Cruz feita, mas nenhum par está no slot.', 'xc.ok': 'Xcross em {n} jogadas: não há mais curta.', 'xc.long': 'Xcross em {n} jogadas. Há uma em {b}.',
            'xc.FR': 'frente direita', 'xc.FL': 'frente esquerda', 'xc.BR': 'trás direita', 'xc.BL': 'trás esquerda', 'xc.sols': 'Mais curtas: {n} jogadas', 'xc.stats': '{ok} de {n} encontradas · {s} s de inspeção',
        },
        es: {
            'xc.title': 'Inspección de xcross', 'xc.desc': 'Cruz y primer par en un solo plan. Mezclas de 3 a 8 movimientos, comprobadas por un solver.',
            'xc.moves': 'Xcross más corta (movimientos)', 'xc.colour': 'Cruz', 'xc.white': 'Blanca', 'xc.yellow': 'Amarilla', 'xc.green': 'Verde', 'xc.blue': 'Azul', 'xc.red': 'Roja', 'xc.orange': 'Naranja',
            'xc.hold': 'Sujétalo con el color {c} abajo ({r}).', 'xc.hold0': 'Sujétalo con el color {c} abajo, como lo mezclaste.', 'xc.pad': 'Espacio o toque: empieza y acaba la inspección.', 'xc.next': 'Siguiente mezcla', 'xc.slot': 'Pista: qué slot', 'xc.one': 'Siguiente movimiento', 'xc.all': 'Mostrar todo',
            'xc.input': 'Tu xcross, como sujetas el cubo (Enter)', 'xc.bad': 'Eso no son movimientos.', 'xc.nocross': 'La cruz aún no está hecha.', 'xc.nopair': 'Cruz hecha, pero ningún par está en su slot.', 'xc.ok': 'Xcross en {n} movimientos: no la hay más corta.', 'xc.long': 'Xcross en {n} movimientos. Hay una en {b}.',
            'xc.FR': 'delante derecha', 'xc.FL': 'delante izquierda', 'xc.BR': 'detrás derecha', 'xc.BL': 'detrás izquierda', 'xc.sols': 'Más cortas: {n} movimientos', 'xc.stats': '{ok} de {n} encontradas · {s} s de inspección',
        },
    });
    // Moves done as held after the rotation → the same moves in the scramble's frame.
    const HELD = { '': {}, z2: { U: 'D', D: 'U', R: 'L', L: 'R' }, x: { U: 'F', F: 'D', D: 'B', B: 'U' }, "x'": { U: 'B', F: 'U', D: 'F', B: 'D' }, z: { R: 'U', U: 'L', L: 'D', D: 'R' }, "z'": { R: 'D', U: 'R', L: 'U', D: 'L' } };
    const unhold = (moves, rot) => String(moves || '').split(/\s+/).filter(Boolean).map(m => (HELD[rot || ''][m[0]] || m[0]) + m.slice(1)).join(' ');
    /** A scramble whose shortest xcross of `colour` is exactly n moves. */
    function makeScramble(n, colour) {
        for (let k = 0; k < 400; k++) {
            const base = TR.randomMoves(20), r = X.solve(base, { colour, limit: 1 });
            if (r.length === n) return base;
            // Rare lengths: from a done xcross, go n moves away.
            const scr = TR.simplify(`${base} ${unhold(r.solutions[0].moves, r.rotation)} ${unhold(TR.randomMoves(n), r.rotation)}`);
            if (n < 6 && X.solve(scr, { colour, limit: 1 }).length === n) return scr;
        }
        return TR.randomMoves(20);
    }
    TR.xcross = { makeScramble };
    if (node) module.exports = TR.xcross;

    function mount(el) {
        const p = Object.assign({ n: 6, colour: 'white', ok: 0, tries: 0, insp: 0, inspN: 0 }, TR.load('xcross', {}));
        const save = () => TR.save('xcross', p);
        const S = {};
        function next() { S.scr = makeScramble(p.n, p.colour); S.r = X.solve(S.scr, { colour: p.colour, limit: 3 }); S.shown = 0; S.slot = false; S.msg = null; S.logged = false; S.text = ''; }
        function render() {
            if (S.timer) S.timer.destroy();
            const c = t('xc.' + p.colour), n = S.r.length, first = S.r.solutions[0], all = S.shown >= n;
            el.innerHTML = `<div class="tr-opts">
                <div class="tr-opt">${esc(t('xc.moves'))}<div class="tr-seg">${[3, 4, 5, 6, 7, 8].map(v => `<button type="button" class="tr-chip" data-n="${v}" aria-pressed="${v === p.n}">${v}</button>`).join('')}</div></div>
                <label class="tr-opt">${esc(t('xc.colour'))}<select class="form-input" data-colour>${['white', 'yellow', 'green', 'blue', 'red', 'orange'].map(v => `<option value="${v}"${v === p.colour ? ' selected' : ''}>${esc(t('xc.' + v))}</option>`).join('')}</select></label></div>
                <div class="tr-panel tr-center"><p class="tr-scramble">${esc(S.scr)}</p>${TR.netSvg(TR.faces(TR.scrambled(S.scr)), S.scr)}
                <p class="tr-muted">${esc(S.r.rotation ? t('xc.hold', { c: c.toLowerCase(), r: S.r.rotation }) : t('xc.hold0', { c: c.toLowerCase() }))}</p>
                <button type="button" class="tr-clock" data-pad="1"><span class="tr-time">${S.insp ? TR.fmt(S.insp) : '0.00'}</span><span class="tr-clock-hint">${esc(t('xc.pad'))}</span></button>
                <input type="text" class="form-input mm-alg" data-in value="${esc(S.text)}" placeholder="${esc(t('xc.input'))}" aria-label="${esc(t('xc.input'))}" spellcheck="false" autocomplete="off" autocapitalize="off">
                ${S.msg ? `<p class="${S.msg[0]}" role="status">${esc(S.msg[1])}</p>` : ''}
                ${S.slot || S.shown ? `<p>${esc(t('xc.sols', { n }))} · ${esc(t('xc.' + first.slot))}</p>` : ''}
                ${S.shown ? (all ? S.r.solutions.slice(0, 5).map(s => `<p class="tr-alg">${esc(s.moves)} <span class="tr-muted">${esc(t('xc.' + s.slot))}</span></p>`).join('') : `<p class="tr-alg">${esc(first.moves.split(' ').slice(0, S.shown).join(' '))} …</p>`) : ''}
                <div class="tr-strip">${S.slot || S.shown ? '' : `<button type="button" class="tr-chip" data-a="slot">${esc(t('xc.slot'))}</button>`}${all ? '' : `<button type="button" class="tr-chip" data-a="one">${esc(t('xc.one'))}</button><button type="button" class="tr-chip" data-a="all">${esc(t('xc.all'))}</button>`}<button type="button" class="tr-chip" data-a="next">${esc(t('xc.next'))}</button></div>
                ${p.tries ? `<p class="tr-muted">${esc(t('xc.stats', { ok: p.ok, n: p.tries, s: p.inspN ? (p.insp / p.inspN / 1000).toFixed(1) : '0' }))}</p>` : ''}</div>`;
            S.timer = TR.timer({ el: el.querySelector('.tr-time'), pad: el.querySelector('[data-pad]'), active: () => TR.visible(el), onStop: ms => { S.insp = ms; p.insp += ms; p.inspN++; save(); const i = el.querySelector('[data-in]'); if (i) i.focus({ preventScroll: true }); } });
        }
        function log(ok) { if (S.logged) return; S.logged = true; p.tries++; if (ok) p.ok++; save(); }
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.n) { p.n = +b.dataset.n; save(); S.insp = 0; next(); render(); return; }
            const a = b.dataset.a; if (!a) return;
            if (a === 'next') { S.insp = 0; next(); }
            else if (a === 'slot') S.slot = true;
            else { S.shown = a === 'all' ? 99 : S.shown + 1; log(false); }
            render();
        });
        el.addEventListener('change', e => { if ('colour' in e.target.dataset) { p.colour = e.target.value; save(); next(); render(); } });
        el.addEventListener('keydown', e => {
            if (!('in' in e.target.dataset) || e.key !== 'Enter') return;
            e.preventDefault();
            S.text = e.target.value.replace(/[’´`]/g, "'").trim();
            let len = 0, r = null;
            try { len = TR.Core.parse(S.text).length; r = X.check(S.scr, p.colour, S.text); } catch (err) { r = null; }
            if (!r || !len) S.msg = ['tr-bad', t('xc.bad')];
            else if (!r.cross) S.msg = ['tr-bad', t('xc.nocross')];
            else if (!r.slots.length) S.msg = ['tr-warn', t('xc.nopair')];
            else { S.msg = ['tr-ok', len <= S.r.length ? t('xc.ok', { n: len }) : t('xc.long', { n: len, b: S.r.length })]; log(true); }
            render(); el.querySelector('[data-in]').focus();
        });
        next(); render();
        return { pause() { S.timer.stop(); }, leave() { S.timer.destroy(); } };
    }
    TR.register({ id: 'xcross', cat: 'inspection', title: 'xc.title', desc: 'xc.desc', mount });
})(typeof window !== 'undefined' ? window : globalThis);
