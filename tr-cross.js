/* ============================================================
   CubingHQ — Trainer: cross inspection
   ------------------------------------------------------------
   Scrambles whose shortest cross is exactly N moves (1 to 8), in
   one colour, white/yellow, or any colour (then the best colour is
   N). Plan it in inspection, then:

     - Normal: do it on your cube and reveal the shortest ways (all
       of them, up to six), or one move at a time. Optional timer:
       inspection only, or inspection then execution.
     - Prove it: type your cross; it counts if it solves the cross in
       N moves (checked on the cube model).
     - Batch: a list of scrambles with their shortest crosses, to copy.
     - Review: success rate and average inspection and execution per N.

   How the scramble is made: a random scramble, then its own cross
   solution (so the cross is solved and the rest is not), then the
   inverse of N random moves; kept only if the solver
   (cross-solver.js, already used by the timer) says the shortest
   cross is exactly N. Moves made "as held" (white on the bottom is
   z2) are turned back to the scramble's frame first.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const Solver = root.CrossSolver || (typeof require === 'function' ? require('./cross-solver.js') : null);
    if (!Solver) return;
    const { t, esc } = TR;

    TR.text({
        en: {
            'cx.title': 'Cross inspection', 'cx.desc': 'Scrambles whose shortest cross is exactly the number of moves you choose: plan it, do it, check it.',
            'cx.moves': 'Moves', 'cx.colour': 'Colour', 'cx.white': 'White', 'cx.yellow': 'Yellow', 'cx.green': 'Green', 'cx.blue': 'Blue', 'cx.red': 'Red', 'cx.orange': 'Orange',
            'cx.dual': 'White or yellow', 'cx.any': 'Any colour', 'cx.mode': 'Mode', 'cx.normal': 'Normal', 'cx.prove': 'Prove it', 'cx.batch': 'Batch', 'cx.review': 'Review',
            'cx.timer': 'Timer', 'cx.tOff': 'Off', 'cx.tInsp': 'Inspection', 'cx.tBoth': 'Inspection and execution', 'cx.picture': 'Picture',
            'cx.making': 'Making a scramble…', 'cx.reveal': 'Show the shortest crosses', 'cx.nextMove': 'Next move', 'cx.next': 'Next scramble',
            'cx.solutions': 'Shortest crosses ({n} moves)', 'cx.padInsp': 'Space or tap: start inspection, then stop it.', 'cx.padBoth': 'Space or tap: inspection, then execution, then stop.',
            'cx.insp': 'Inspection', 'cx.exe': 'Execution', 'cx.input': 'Your cross, as held (Enter)', 'cx.ok': 'Solved in {n}: well planned.',
            'cx.long': 'That solves it, in {n} moves: there is one in {best}.', 'cx.notYet': 'The cross is not solved yet.', 'cx.bad': 'Not a move sequence.',
            'cx.count': 'How many', 'cx.make': 'Make', 'cx.copy': 'Copy', 'cx.copied': 'Copied.', 'cx.rate': 'Success', 'cx.avgInsp': 'Inspection', 'cx.avgExe': 'Execution',
            'cx.n': 'Moves', 'cx.tries': 'Tries', 'cx.clear': 'Clear', 'cx.success': 'Solved', 'cx.fail': 'Not solved', 'cx.held': 'Hold: {r}',
        },
        pt: {
            'cx.title': 'Inspeção da cruz', 'cx.desc': 'Scrambles cuja cruz mais curta tem exatamente as jogadas que escolheres: planeia, faz e confirma.',
            'cx.moves': 'Jogadas', 'cx.colour': 'Cor', 'cx.white': 'Branco', 'cx.yellow': 'Amarelo', 'cx.green': 'Verde', 'cx.blue': 'Azul', 'cx.red': 'Vermelho', 'cx.orange': 'Laranja',
            'cx.dual': 'Branco ou amarelo', 'cx.any': 'Qualquer cor', 'cx.mode': 'Modo', 'cx.normal': 'Normal', 'cx.prove': 'Prova', 'cx.batch': 'Lote', 'cx.review': 'Revisão',
            'cx.timer': 'Cronómetro', 'cx.tOff': 'Não', 'cx.tInsp': 'Inspeção', 'cx.tBoth': 'Inspeção e execução', 'cx.picture': 'Imagem',
            'cx.making': 'A preparar o scramble…', 'cx.reveal': 'Mostrar as cruzes mais curtas', 'cx.nextMove': 'Jogada seguinte', 'cx.next': 'Scramble seguinte',
            'cx.solutions': 'Cruzes mais curtas ({n} jogadas)', 'cx.padInsp': 'Espaço ou toque: começa a inspeção e depois para.', 'cx.padBoth': 'Espaço ou toque: inspeção, depois execução, depois parar.',
            'cx.insp': 'Inspeção', 'cx.exe': 'Execução', 'cx.input': 'A tua cruz, com o cubo já virado (Enter)', 'cx.ok': 'Resolvida em {n}: bem planeado.',
            'cx.long': 'Resolve, em {n} jogadas: há uma em {best}.', 'cx.notYet': 'A cruz ainda não está resolvida.', 'cx.bad': 'Isso não é uma sequência de jogadas.',
            'cx.count': 'Quantos', 'cx.make': 'Gerar', 'cx.copy': 'Copiar', 'cx.copied': 'Copiado.', 'cx.rate': 'Sucesso', 'cx.avgInsp': 'Inspeção', 'cx.avgExe': 'Execução',
            'cx.n': 'Jogadas', 'cx.tries': 'Tentativas', 'cx.clear': 'Limpar', 'cx.success': 'Resolvida', 'cx.fail': 'Não resolvida', 'cx.held': 'Segura: {r}',
        },
        es: {
            'cx.title': 'Inspección de la cruz', 'cx.desc': 'Mezclas cuya cruz más corta tiene exactamente los movimientos que elijas: planéala, hazla y compruébala.',
            'cx.moves': 'Movimientos', 'cx.colour': 'Color', 'cx.white': 'Blanco', 'cx.yellow': 'Amarillo', 'cx.green': 'Verde', 'cx.blue': 'Azul', 'cx.red': 'Rojo', 'cx.orange': 'Naranja',
            'cx.dual': 'Blanco o amarillo', 'cx.any': 'Cualquier color', 'cx.mode': 'Modo', 'cx.normal': 'Normal', 'cx.prove': 'Prueba', 'cx.batch': 'Lote', 'cx.review': 'Revisión',
            'cx.timer': 'Cronómetro', 'cx.tOff': 'No', 'cx.tInsp': 'Inspección', 'cx.tBoth': 'Inspección y ejecución', 'cx.picture': 'Imagen',
            'cx.making': 'Preparando la mezcla…', 'cx.reveal': 'Mostrar las cruces más cortas', 'cx.nextMove': 'Siguiente movimiento', 'cx.next': 'Siguiente mezcla',
            'cx.solutions': 'Cruces más cortas ({n} movimientos)', 'cx.padInsp': 'Espacio o toque: empieza la inspección y luego para.', 'cx.padBoth': 'Espacio o toque: inspección, luego ejecución, luego parar.',
            'cx.insp': 'Inspección', 'cx.exe': 'Ejecución', 'cx.input': 'Tu cruz, con el cubo ya girado (Enter)', 'cx.ok': 'Resuelta en {n}: bien planeado.',
            'cx.long': 'Resuelve, en {n} movimientos: hay una en {best}.', 'cx.notYet': 'La cruz aún no está resuelta.', 'cx.bad': 'Eso no es una secuencia de movimientos.',
            'cx.count': 'Cuántas', 'cx.make': 'Generar', 'cx.copy': 'Copiar', 'cx.copied': 'Copiado.', 'cx.rate': 'Éxito', 'cx.avgInsp': 'Inspección', 'cx.avgExe': 'Ejecución',
            'cx.n': 'Movimientos', 'cx.tries': 'Intentos', 'cx.clear': 'Borrar', 'cx.success': 'Resuelta', 'cx.fail': 'No resuelta', 'cx.held': 'Sujeta: {r}',
        },
    });

    // Which face of the scramble's frame a face turned "as held" is, after each rotation.
    const HELD = {
        '': {}, z2: { U: 'D', D: 'U', R: 'L', L: 'R' },
        x: { U: 'F', F: 'D', D: 'B', B: 'U' }, "x'": { U: 'B', F: 'U', D: 'F', B: 'D' },
        z: { R: 'U', U: 'L', L: 'D', D: 'R' }, "z'": { R: 'D', U: 'R', L: 'U', D: 'L' },
    };
    /** Moves done as held after `rotation` → the same moves in the scramble's frame. */
    function unhold(moves, rotation) {
        const map = HELD[rotation || ''] || {};
        return String(moves || '').trim().split(/\s+/).filter(Boolean).map(m => (map[m[0]] || m[0]) + m.slice(1)).join(' ');
    }
    const COLOURS = Solver.COLOURS;
    const coloursFor = c => (c === 'any' ? COLOURS.slice() : c === 'dual' ? ['white', 'yellow'] : [c]);

    function crossLength(scramble, colours) {
        return Math.min(...Solver.solve(scramble, { colours, limit: 1 }).map(r => r.length));
    }

    /** A scramble whose shortest cross (over `colours`) is exactly n. → { scramble, colour } or null. */
    function makeScramble(n, colours, tries) {
        for (let k = 0; k < (tries || 300); k++) {
            const colour = TR.pick(colours);
            const rot = Solver.ROTATION[colour];
            const base = TR.randomMoves(20);
            const sol = Solver.solve(base, { colours: [colour], limit: 1 })[0];
            const fix = unhold(sol.solutions[0] || '', rot);
            const undo = TR.Core.invert(TR.randomMoves(n));
            const scr = TR.simplify(`${base} ${fix} ${unhold(undo, rot)}`);
            if (crossLength(scr, colours) === n) return { scramble: scr, colour };
        }
        // Large n (8) is rare by construction: plain random scrambles instead.
        for (let k = 0; k < 4000; k++) {
            const scr = TR.randomMoves(20);
            if (crossLength(scr, colours) === n) return { scramble: scr, colour: null };
        }
        return null;
    }

    /** Does `held` (moves as held for `colour`) solve the cross of that colour? → { solved, len }. */
    function check(scramble, colour, held) {
        let moves;
        try { moves = TR.Core.parse(held); } catch (e) { return { error: true }; }
        const real = unhold(held, Solver.ROTATION[colour]);
        const r = Solver.solve(`${scramble} ${real}`, { colours: [colour], limit: 1 })[0];
        return { solved: r.length === 0, len: moves.length };
    }

    function mount(el) {
        const p = Object.assign({ n: 5, colour: 'white', mode: 'normal', timer: 'off', picture: false, count: 10 }, TR.load('cross', {}));
        const save = () => TR.save('cross', p);
        const S = { cur: null, reveal: 0, phase: 'idle', t0: 0, insp: 0, raf: 0, hist: TR.load('cross_hist', []), msg: '', batch: null };

        function next() {
            const colours = coloursFor(p.colour);
            const made = makeScramble(p.n, colours) || { scramble: TR.randomMoves(20) };
            const sols = Solver.solve(made.scramble, { colours, limit: 6 });
            S.cur = { scramble: made.scramble, sols, best: sols[0].length, logged: false };
            S.reveal = 0; S.msg = ''; S.phase = 'idle';
        }
        function log(entry) {
            if (S.cur.logged) return;
            S.cur.logged = true;
            S.hist.unshift(Object.assign({ n: S.cur.best, d: Date.now() }, entry));
            S.hist = S.hist.slice(0, 500);
            TR.save('cross_hist', S.hist);
        }

        const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k, raw]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === String(v)}">${esc(raw || t(k))}</button>`).join('')}</div>`;

        function solutionsHtml(limitMoves) {
            const best = S.cur.sols.filter(r => r.length === S.cur.best);
            return `<p class="tr-label">${esc(t('cx.solutions', { n: S.cur.best }))}</p>${best.map(r => `<p class="tr-muted">${esc(t('cx.' + r.colour))}${r.rotation ? ` · ${esc(t('cx.held', { r: r.rotation }))}` : ''}</p>
                ${(limitMoves ? r.solutions.slice(0, 1) : r.solutions).map(s => `<p class="tr-alg">${esc(limitMoves ? s.split(' ').slice(0, limitMoves).join(' ') + (limitMoves < r.length ? ' …' : '') : s)}</p>`).join('')}`).join('')}`;
        }

        function render() {
            const opts = `<div class="tr-opts">
                <label class="tr-opt">${esc(t('cx.moves'))}${seg('n', p.n, [1, 2, 3, 4, 5, 6, 7, 8].map(v => [v, '', String(v)]))}</label>
                <label class="tr-opt">${esc(t('cx.colour'))}<select class="form-input" data-pick="colour">${COLOURS.concat('dual', 'any').map(c => `<option value="${c}"${p.colour === c ? ' selected' : ''}>${esc(t('cx.' + c))}</option>`).join('')}</select></label>
                <label class="tr-opt">${esc(t('cx.mode'))}${seg('mode', p.mode, [['normal', 'cx.normal'], ['prove', 'cx.prove'], ['batch', 'cx.batch'], ['review', 'cx.review']])}</label>
                ${p.mode === 'normal' ? `<label class="tr-opt">${esc(t('cx.timer'))}${seg('timer', p.timer, [['off', 'cx.tOff'], ['insp', 'cx.tInsp'], ['both', 'cx.tBoth']])}</label>` : ''}
                ${p.mode === 'normal' || p.mode === 'prove' ? `<label class="tr-opt tr-check"><input type="checkbox" data-bool="picture"${p.picture ? ' checked' : ''}> ${esc(t('cx.picture'))}</label>` : ''}
            </div>`;
            let body = '';
            if (p.mode === 'batch') body = batchHtml();
            else if (p.mode === 'review') body = reviewHtml();
            else {
                if (!S.cur) next();
                const pic = p.picture ? TR.netSvg(TR.faces(TR.scrambled(S.cur.scramble)), S.cur.scramble) : '';
                body = `<div class="tr-panel tr-center">
                    <p class="tr-scramble">${esc(S.cur.scramble)}</p>${pic}
                    ${p.mode === 'normal' ? normalHtml() : proveHtml()}
                    <div class="tr-strip"><button type="button" class="tr-chip" data-next="1">${esc(t('cx.next'))}</button></div>
                </div>`;
            }
            el.innerHTML = opts + body;
            const inp = el.querySelector('[data-held]');
            if (inp && document.activeElement === document.body) inp.focus({ preventScroll: true });
        }
        function normalHtml() {
            const timerHtml = p.timer === 'off' ? '' : `<button type="button" class="tr-clock" data-pad="1"><span class="tr-time" id="tr-cx-time">${S.phase === 'done' ? TR.fmt(S.insp) : '0.00'}</span></button>
                <p class="tr-muted">${esc(t(p.timer === 'insp' ? 'cx.padInsp' : 'cx.padBoth'))}</p>
                ${S.phase === 'done' && S.exe ? `<p>${esc(t('cx.insp'))} ${TR.fmt(S.insp)} · ${esc(t('cx.exe'))} ${TR.fmt(S.exe)}</p>` : ''}`;
            const showAll = S.reveal >= S.cur.best;
            return `${timerHtml}
                ${S.reveal ? solutionsHtml(showAll ? 0 : S.reveal) : ''}
                <div class="tr-strip">
                    ${showAll ? '' : `<button type="button" class="tr-chip" data-reveal="all">${esc(t('cx.reveal'))}</button><button type="button" class="tr-chip" data-reveal="one">${esc(t('cx.nextMove'))}</button>`}
                    ${S.phase === 'done' || showAll ? `<button type="button" class="tr-chip" data-mark="1">${esc(t('cx.success'))}</button><button type="button" class="tr-chip" data-mark="0">${esc(t('cx.fail'))}</button>` : ''}
                </div>`;
        }
        function proveHtml() {
            const c = S.cur.sols.find(r => r.length === S.cur.best);
            return `<p>${esc(t('cx.' + c.colour))}${c.rotation ? ` · ${esc(t('cx.held', { r: c.rotation }))}` : ''}</p>
                <input type="text" class="form-input" data-held="1" placeholder="${esc(t('cx.input'))}" spellcheck="false" autocomplete="off" autocapitalize="off" style="width:100%;max-width:420px;font-family:var(--vg-mono,monospace)">
                <p class="${/✓/.test(S.msg) ? 'tr-ok' : 'tr-muted'}" aria-live="polite">${esc(S.msg)}</p>
                ${S.reveal ? solutionsHtml(0) : `<button type="button" class="tr-chip" data-reveal="all">${esc(t('cx.reveal'))}</button>`}`;
        }
        function batchHtml() {
            const text = S.batch ? S.batch.map((b, i) => `${i + 1}. ${b.scramble}\n   ${b.solution}`).join('\n') : '';
            return `<div class="tr-panel">
                <div class="tr-opts"><label class="tr-opt">${esc(t('cx.count'))}<input type="number" class="form-input" data-num="count" min="1" max="50" value="${p.count}"></label>
                <button type="button" class="btn btn-primary" data-batch="1">${esc(t('cx.make'))}</button>
                ${S.batch ? `<button type="button" class="btn btn-secondary" data-copy="1">${esc(t('cx.copy'))}</button>` : ''}</div>
                ${S.batch ? `<pre class="tr-alg" style="white-space:pre-wrap;font-size:.9rem">${esc(text)}</pre>` : ''}
                <p class="tr-muted" aria-live="polite">${esc(S.msg)}</p></div>`;
        }
        function reviewHtml() {
            const rows = [1, 2, 3, 4, 5, 6, 7, 8].map(n => {
                const h = S.hist.filter(x => x.n === n);
                if (!h.length) return '';
                const ok = h.filter(x => x.ok).length;
                const ins = TR.mean(h.map(x => x.insp).filter(Boolean)), exe = TR.mean(h.map(x => x.exe).filter(Boolean));
                return `<tr><td class="num">${n}</td><td class="num">${h.length}</td><td class="num">${Math.round(100 * ok / h.length)}%</td><td class="num">${ins ? TR.fmt(ins) : '—'}</td><td class="num">${exe ? TR.fmt(exe) : '—'}</td></tr>`;
            }).join('');
            return `<div class="tr-panel"><div class="tr-head"><span>${esc(t('cx.review'))}</span>${S.hist.length ? `<button type="button" class="tr-chip" data-clear="1">${esc(t('cx.clear'))}</button>` : ''}</div>
                <table class="tr-table"><thead><tr><th>${esc(t('cx.n'))}</th><th>${esc(t('cx.tries'))}</th><th>${esc(t('cx.rate'))}</th><th>${esc(t('cx.avgInsp'))}</th><th>${esc(t('cx.avgExe'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
        }

        // timer: idle → insp → (exe) → done
        function tick() {
            if (S.phase !== 'insp' && S.phase !== 'exe') return;
            const e = el.querySelector('#tr-cx-time'); if (e) e.textContent = TR.fmt(performance.now() - S.t0);
            S.raf = requestAnimationFrame(tick);
        }
        function step() {
            if (p.mode !== 'normal' || p.timer === 'off') return;
            const now = performance.now();
            if (S.phase === 'idle') { S.phase = 'insp'; S.t0 = now; S.exe = 0; S.raf = requestAnimationFrame(tick); return; }
            if (S.phase === 'insp') {
                S.insp = now - S.t0;
                if (p.timer === 'both') { S.phase = 'exe'; S.t0 = now; return; }
                cancelAnimationFrame(S.raf); S.phase = 'done'; render(); return;
            }
            if (S.phase === 'exe') { S.exe = now - S.t0; cancelAnimationFrame(S.raf); S.phase = 'done'; render(); }
        }

        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            const d = b.dataset;
            if (d.pad) { e.preventDefault(); step(); return; }
            if (S.phase === 'insp' || S.phase === 'exe') return;
            if (d.set) { p[d.set] = /^\d+$/.test(d.val) ? +d.val : d.val; save(); if (d.set === 'n') S.cur = null; S.msg = ''; render(); }
            else if (d.next) { next(); render(); }
            else if (d.reveal) { S.reveal = d.reveal === 'all' ? 99 : S.reveal + 1; render(); }
            else if (d.mark) { log({ ok: d.mark === '1', insp: S.insp || 0, exe: S.exe || 0 }); S.insp = 0; next(); render(); }
            else if (d.batch) {
                const colours = coloursFor(p.colour);
                S.batch = [];
                for (let i = 0; i < p.count; i++) {
                    const m = makeScramble(p.n, colours);
                    if (!m) continue;
                    const r = Solver.solve(m.scramble, { colours, limit: 1 })[0];
                    S.batch.push({ scramble: m.scramble, solution: `${t('cx.' + r.colour)}: ${r.rotation ? r.rotation + ' ' : ''}${r.solutions[0]}` });
                }
                S.msg = ''; render();
            }
            else if (d.copy && S.batch) {
                const text = S.batch.map((x, i) => `${i + 1}. ${x.scramble}\n   ${x.solution}`).join('\n');
                const done = () => { S.msg = t('cx.copied'); render(); };
                if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, done); else done();
            }
            else if (d.clear) { S.hist = []; TR.save('cross_hist', []); render(); }
        });
        el.addEventListener('change', e => {
            const x = e.target, d = x.dataset;
            if (d.pick === 'colour') { p.colour = x.value; S.cur = null; }
            else if (d.bool) p.picture = x.checked;
            else if (d.num) p.count = Math.max(1, Math.min(50, parseInt(x.value, 10) || 10));
            else return;
            save(); render();
        });
        el.addEventListener('keydown', e => {
            if (!(e.target.dataset && e.target.dataset.held) || e.key !== 'Enter') return;
            e.preventDefault();
            const c = S.cur.sols.find(r => r.length === S.cur.best);
            const r = check(S.cur.scramble, c.colour, e.target.value);
            if (r.error) S.msg = t('cx.bad');
            else if (!r.solved) S.msg = t('cx.notYet');
            else if (r.len <= S.cur.best) { S.msg = '✓ ' + t('cx.ok', { n: r.len }); log({ ok: true }); }
            else { S.msg = t('cx.long', { n: r.len, best: S.cur.best }); log({ ok: false }); }
            render();
            const inp = el.querySelector('[data-held]'); if (inp) { inp.value = e.target.value; inp.focus(); }
        });
        const onKey = e => {
            if (!TR.visible(el) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
            if (p.mode !== 'normal' || p.timer === 'off') return;
            if (S.phase === 'insp' || S.phase === 'exe' || (e.key === ' ' && !e.repeat)) { e.preventDefault(); step(); }
        };
        document.addEventListener('keydown', onKey);
        render();
        const halt = () => { cancelAnimationFrame(S.raf); if (S.phase === 'insp' || S.phase === 'exe') S.phase = 'idle'; };
        return { pause: halt, leave() { halt(); document.removeEventListener('keydown', onKey); } };
    }

    TR.register({ id: 'cross', cat: 'inspection', title: 'cx.title', desc: 'cx.desc', mount });
    TR.cross = { unhold, makeScramble, crossLength, check, coloursFor };
})(typeof window !== 'undefined' ? window : globalThis);
