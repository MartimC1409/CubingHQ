/* ============================================================
   CubingHQ — trainer: muscle memory
   ------------------------------------------------------------
   Algorithms are known by the hands, not by their notation, so nothing
   here asks for one. A case is shown, the visitor does it on a real
   cube, the clock says how long it took. A case is known when it comes
   out clean and under its target time several times running; one
   mistake, a slow one or a look at the algorithm and it is not there yet.

     - a new case starts with the hands: the algorithm in slow motion,
       with the finger of each move (tr-fingers.js), to repeat until it
       flows, and only then is it hidden;
     - a handful of cases at a time; when one is known, the next comes in;
     - with a Bluetooth cube nobody has to say how it went: the setup is
       followed, the clock runs itself, and alg-run.js shows the move
       where the hands stopped or slipped, adding up over the attempts.

   The state and times of each case are the Algorithms page's
   (AlgProgress). Rules checked by scripts/test_new_features.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    if (!TR) return;
    const { t, esc, Core } = TR;

    TR.text({
        en: {
            'mm.title': 'Muscle memory', 'mm.desc': 'See the case, do it on your cube. It only counts as known when your hands do it fast and clean several times running. No notation to pick.',
            'mm.set': 'Set', 'mm.settings': 'Settings', 'mm.tps': 'Target speed (moves per second)', 'mm.reps': 'Clean in a row to know it', 'mm.pool': 'Cases at a time',
            'mm.known': '{n} of {t} known', 'mm.new': 'New case: get it into your hands', 'mm.newHelp': 'Repeat it on your cube with the algorithm in sight, slowly, until it flows. Then hide it.', 'mm.hide': 'It flows, hide it',
            'mm.setup': 'Set the case up', 'mm.target': 'Target: {s} s', 'mm.pad': 'Space or tap to start and to stop.', 'mm.peek': 'See the algorithm', 'mm.peeked': 'You looked: this one does not count.',
            'mm.how': 'How did it go?', 'mm.clean': 'Clean', 'mm.failed': 'I slipped', 'mm.other': 'Another case',
            'mm.r.ok': 'Clean and fast. {s} of {n}.', 'mm.r.slow': 'Clean, but {ms} s: the target is {goal} s.', 'mm.r.fail': 'Slipped. Back to zero, slower next time.', 'mm.r.peek': 'Now without looking.', 'mm.r.known': '{name}: your hands know it.',
            'mm.all': 'You know every case of this set. These are to keep them.', 'mm.fail.at': 'You slipped at move {n}: {m}', 'mm.fail.pause': 'You stopped {s} s before move {n}: {m}', 'mm.fail.none': 'No stops and no slips.', 'mm.fail.weak': 'This keeps happening at {m} (move {n}): repeat it from the move before.',
            'mm.run': 'Your run, move by move', 'mm.bt.on': 'Smart cube connected', 'mm.bt.off': 'Connect a smart cube', 'mm.bt.off2': 'It shows the move where you stop or slip.', 'mm.bt.ready': 'Ready: the clock starts with your first move.', 'mm.bt.go': 'Go!', 'mm.bt.sync': 'My cube is solved: sync', 'mm.bt.fail': 'Could not connect. It needs Bluetooth in Chrome or Edge.', 'mm.bt.held': 'Start from a solved cube, yellow on top and green in front.',
        },
        pt: {
            'mm.title': 'Memória muscular', 'mm.desc': 'Vês o caso e fazes no cubo. Só conta como sabido quando as mãos o fazem depressa e sem falhar várias vezes seguidas. Sem escolher notação.',
            'mm.set': 'Set', 'mm.settings': 'Definições', 'mm.tps': 'Velocidade alvo (jogadas por segundo)', 'mm.reps': 'Limpas seguidas para saber', 'mm.pool': 'Casos de cada vez',
            'mm.known': 'Sabes {n} de {t}', 'mm.new': 'Caso novo: passa-o para as mãos', 'mm.newHelp': 'Repete-o no cubo com o algoritmo à vista, devagar, até sair seguido. Depois esconde-o.', 'mm.hide': 'Já sai, esconder',
            'mm.setup': 'Prepara o caso', 'mm.target': 'Alvo: {s} s', 'mm.pad': 'Espaço ou toque para começar e para parar.', 'mm.peek': 'Ver o algoritmo', 'mm.peeked': 'Espreitaste: esta não conta.',
            'mm.how': 'Como correu?', 'mm.clean': 'Sem falhas', 'mm.failed': 'Falhei', 'mm.other': 'Outro caso',
            'mm.r.ok': 'Limpa e rápida. {s} de {n}.', 'mm.r.slow': 'Limpa, mas em {ms} s: o alvo é {goal} s.', 'mm.r.fail': 'Falhou. Volta ao zero, mais devagar na próxima.', 'mm.r.peek': 'Agora sem olhar.', 'mm.r.known': '{name}: as tuas mãos já sabem.',
            'mm.all': 'Sabes todos os casos deste set. Estes são para não os perderes.', 'mm.fail.at': 'Falhaste na jogada {n}: {m}', 'mm.fail.pause': 'Paraste {s} s antes da jogada {n}: {m}', 'mm.fail.none': 'Sem paragens e sem falhas.', 'mm.fail.weak': 'Acontece-te muitas vezes em {m} (jogada {n}): repete a partir da jogada anterior.',
            'mm.run': 'A tua execução, jogada a jogada', 'mm.bt.on': 'Cubo inteligente ligado', 'mm.bt.off': 'Ligar cubo inteligente', 'mm.bt.off2': 'Mostra a jogada em que paras ou falhas.', 'mm.bt.ready': 'Pronto: o tempo começa no teu primeiro movimento.', 'mm.bt.go': 'Força!', 'mm.bt.sync': 'O meu cubo está resolvido: sincronizar', 'mm.bt.fail': 'Não foi possível ligar. Precisa de Bluetooth no Chrome ou no Edge.', 'mm.bt.held': 'Parte do cubo resolvido, amarelo em cima e verde à frente.',
        },
        es: {
            'mm.title': 'Memoria muscular', 'mm.desc': 'Ves el caso y lo haces en el cubo. Solo cuenta como sabido cuando las manos lo hacen rápido y sin fallos varias veces seguidas. Sin elegir notación.',
            'mm.set': 'Set', 'mm.settings': 'Ajustes', 'mm.tps': 'Velocidad objetivo (movimientos por segundo)', 'mm.reps': 'Limpias seguidas para saberlo', 'mm.pool': 'Casos a la vez',
            'mm.known': 'Sabes {n} de {t}', 'mm.new': 'Caso nuevo: pásalo a las manos', 'mm.newHelp': 'Repítelo en el cubo con el algoritmo a la vista, despacio, hasta que salga seguido. Luego ocúltalo.', 'mm.hide': 'Ya sale, ocultar',
            'mm.setup': 'Prepara el caso', 'mm.target': 'Objetivo: {s} s', 'mm.pad': 'Espacio o toque para empezar y para parar.', 'mm.peek': 'Ver el algoritmo', 'mm.peeked': 'Has mirado: esta no cuenta.',
            'mm.how': '¿Cómo ha ido?', 'mm.clean': 'Sin fallos', 'mm.failed': 'He fallado', 'mm.other': 'Otro caso',
            'mm.r.ok': 'Limpia y rápida. {s} de {n}.', 'mm.r.slow': 'Limpia, pero en {ms} s: el objetivo es {goal} s.', 'mm.r.fail': 'Ha fallado. Vuelve a cero, más despacio la próxima.', 'mm.r.peek': 'Ahora sin mirar.', 'mm.r.known': '{name}: tus manos ya lo saben.',
            'mm.all': 'Sabes todos los casos de este set. Estos son para no perderlos.', 'mm.fail.at': 'Has fallado en el movimiento {n}: {m}', 'mm.fail.pause': 'Has parado {s} s antes del movimiento {n}: {m}', 'mm.fail.none': 'Sin paradas ni fallos.', 'mm.fail.weak': 'Te pasa a menudo en {m} (movimiento {n}): repite desde el movimiento anterior.',
            'mm.run': 'Tu ejecución, movimiento a movimiento', 'mm.bt.on': 'Cubo inteligente conectado', 'mm.bt.off': 'Conectar cubo inteligente', 'mm.bt.off2': 'Muestra el movimiento en el que paras o fallas.', 'mm.bt.ready': 'Listo: el tiempo empieza con tu primer movimiento.', 'mm.bt.go': '¡Vamos!', 'mm.bt.sync': 'Mi cubo está resuelto: sincronizar', 'mm.bt.fail': 'No se pudo conectar. Necesita Bluetooth en Chrome o Edge.', 'mm.bt.held': 'Parte del cubo resuelto, amarillo arriba y verde delante.',
        },
    });

    // ---- the rules ----------------------------------------------------------------------
    const moveCount = alg => Core.parse(alg).filter(([f]) => !/[xyz]/.test(f)).length;
    const targetMs = (alg, tps) => Math.round(1000 * moveCount(alg) / tps);
    const blank = () => ({ s: 0, n: 0, f: 0, intro: false, weak: {} });
    /**
     * One attempt at a case: a = { ms, clean, peeked, worst }, o = { reps, target }.
     * Changes the record `r`. → 'known' | 'ok' | 'slow' | 'fail' | 'peek'
     */
    function judge(r, a, o) {
        r.n++;
        if (a.worst >= 0) r.weak[a.worst] = (r.weak[a.worst] || 0) + 1;
        if (!a.clean) { r.s = 0; r.f++; return 'fail'; }
        if (a.peeked) { r.s = 0; return 'peek'; }
        // Slow but clean keeps what was won: the hands know it, speed comes with it.
        if (a.ms > o.target) return 'slow';
        r.s++;
        if (r.s >= o.reps) { r.s = 0; return 'known'; }
        return 'ok';
    }
    /** The move this case keeps failing at (three times or more, and twice any other). → index or -1 */
    function weakSpot(r) {
        const l = Object.entries(r.weak || {}).sort((a, b) => b[1] - a[1]);
        return l.length && l[0][1] >= 3 && (l.length < 2 || l[0][1] >= 2 * l[1][1]) ? +l[0][0] : -1;
    }
    /** The cases being worked on: those being learnt first, then new ones, `size` of them. */
    function pool(cases, statusOf, size) {
        const learning = cases.filter(c => statusOf(c) === 'learning'), fresh = cases.filter(c => statusOf(c) === 'new');
        return learning.concat(fresh).slice(0, size);
    }

    TR.muscle = { judge, targetMs, weakSpot, pool, blank };
    if (typeof module !== 'undefined' && module.exports) module.exports = TR.muscle;

    // ---- the page ------------------------------------------------------------------------
    function mount(el) {
        const A = typeof ALGORITHMS !== 'undefined' ? ALGORITHMS : root.ALGORITHMS; // eslint-disable-line no-undef
        let sets = TR.algs.buildSets(A);
        const order = ['3x3/PLL', '3x3/OLL', '3x3/F2L'];
        sets = order.map(i => sets.find(s => s.id === i)).filter(Boolean).concat(sets.filter(s => !order.includes(s.id)));
        const p = Object.assign({ set: '3x3/PLL', tps: 4, reps: 5, pool: 4 }, TR.load('muscle', {}));
        const recs = TR.load('muscle_recs', {});
        const Prog = root.AlgProgress;
        const S = { c: null, scr: '', phase: 'ready', peeked: false, last: null, timer: null, fing: null, ms: 0, bt: null, events: [], msg: '', off: [] };

        const set = () => sets.find(s => s.id === p.set) || sets[0];
        const key = c => (Prog ? Prog.key(set().event, set().set, c.name) : set().id + '|' + c.name);
        const status = c => (Prog ? Prog.status(key(c)) : 'new');
        const rec = c => (recs[key(c)] = Object.assign(blank(), recs[key(c)]));
        const save = () => { TR.save('muscle', p); TR.save('muscle_recs', recs); };
        const btOn = () => !!(root.CubeBT && root.CubeBT.state().connected && set().event === '3x3');
        const sec = ms => (ms / 1000).toFixed(2);

        function next() {
            let list = pool(set().cases, status, p.pool);
            S.allKnown = !list.length;
            if (S.allKnown) list = set().cases;
            const rest = list.filter(c => c !== S.c);
            const from = rest.length ? rest : list;
            // One new case at a time: those already in the hands come round first.
            const met = from.filter(c => rec(c).intro || S.allKnown);
            const fresh = from.filter(c => !met.includes(c));
            S.c = met.length && (!fresh.length || Math.random() < 0.6) ? TR.pick(met) : TR.pick(fresh.length ? [fresh[0]] : from);
            S.scr = TR.simplify(Core.invert(S.c.alg));
            S.peeked = false; S.events = []; S.bt = null;
            S.phase = rec(S.c).intro || S.allKnown ? 'ready' : 'intro';
        }

        function dots() {
            const r = rec(S.c);
            return `<div class="mm-dots" role="img" aria-label="${r.s} / ${p.reps}">${Array.from({ length: p.reps }, (_, i) => `<i class="${i < r.s ? 'is-on' : ''}"></i>`).join('')}</div>`;
        }
        function runHtml(L) {
            if (!L || !L.run) return '';
            const top = Math.max(1, ...L.run.tokens.map(x => x.gap || 0));
            const w = L.run.worst, tk = w >= 0 ? L.run.tokens[w] : null;
            const line = !tk ? t('mm.fail.none') : tk.wrong ? t('mm.fail.at', { n: w + 1, m: tk.m }) : t('mm.fail.pause', { n: w + 1, m: tk.m, s: sec(tk.gap) });
            return `<div class="mm-run"><p class="tr-label">${esc(t('mm.run'))} · ${esc(L.c.name)}</p>
                <div class="mm-toks">${L.run.tokens.map((x, i) => `<span class="mm-tok${x.wrong ? ' is-wrong' : x.pause ? ' is-pause' : ''}${i === w ? ' is-worst' : ''}" title="${x.gap === null ? '' : sec(x.gap) + ' s'}"><i style="height:${Math.round(6 + 38 * Math.min(1, (x.gap || 0) / top))}px"></i><b>${esc(x.m)}</b><small>${x.wrong ? '✕' : x.gap ? sec(x.gap) : ''}</small></span>`).join('')}</div>
                <p class="${tk ? (tk.wrong ? 'tr-bad' : 'tr-warn') : 'tr-ok'}">${esc(line)}</p>
                ${L.weak >= 0 && L.run.tokens[L.weak] ? `<p class="tr-muted">${esc(t('mm.fail.weak', { m: L.run.tokens[L.weak].m, n: L.weak + 1 }))}</p>` : ''}</div>`;
        }
        function btHtml() {
            if (!root.CubeBT || set().event !== '3x3') return '';
            if (!btOn()) return `<p class="mm-bt"><button type="button" class="tr-chip" data-bt="on">${esc(t('mm.bt.off'))}</button> <span class="tr-muted">${esc(S.msg || t('mm.bt.off2'))}</span></p>`;
            return `<p class="mm-bt"><span class="tr-ok">● ${esc(t('mm.bt.on'))}</span> <button type="button" class="tr-chip" data-bt="sync">${esc(t('mm.bt.sync'))}</button></p>`;
        }
        function setupHtml() {
            const toks = S.scr.split(' ');
            if (!btOn()) return `<p class="tr-label">${esc(t('mm.setup'))}</p><p class="tr-scramble">${esc(S.scr)}</p>`;
            const b = S.bt || (S.bt = new root.CubeBT.Tracker(S.scr));
            return `<div data-mm-setup><p class="tr-label">${esc(t('mm.setup'))}</p><p class="tr-scramble tr-bt">${b.phase === 'setup' ? toks.map((m, i) => `<span class="${i < b.progress ? 'is-done' : ''}">${esc(m)}</span>`).join(' ') : esc(t(b.phase === 'ready' ? 'mm.bt.ready' : 'mm.bt.go'))}</p><p class="tr-muted">${esc(t('mm.bt.held'))}</p></div>`;
        }

        function clean() {
            if (S.timer) { S.timer.destroy(); S.timer = null; }
            if (S.fing) { S.fing.destroy(); S.fing = null; }
        }
        function render() {
            clean();
            if (!S.c) next();
            const st = set(), known = st.cases.filter(c => status(c) === 'known').length;
            const target = targetMs(S.c.alg, p.tps);
            const L = S.last;
            const intro = S.phase === 'intro' || S.peeked;
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('mm.set'))}<select class="form-input" data-opt="set">${sets.map(s => `<option value="${esc(s.id)}"${s.id === st.id ? ' selected' : ''}>${esc(s.label)} (${s.cases.length})</option>`).join('')}</select></label>
                </div>
                <div class="tr-progress"><i style="width:${(100 * known / st.cases.length).toFixed(1)}%"></i></div>
                <p class="tr-muted">${esc(t('mm.known', { n: known, t: st.cases.length }))}${S.allKnown ? ' · ' + esc(t('mm.all')) : ''}</p>
                <div class="mm-layout${intro ? ' is-intro' : ''}">
                    <div class="tr-panel tr-center mm-main">
                        ${L ? `<p class="mm-res ${{ known: 'tr-ok', ok: 'tr-ok', slow: 'tr-warn', peek: 'tr-warn', fail: 'tr-bad' }[L.res]}" role="status">${esc(t('mm.r.' + L.res, { s: L.s, n: p.reps, ms: sec(L.ms), goal: sec(L.target), name: L.c.name }))}</p>` : ''}
                        ${S.phase === 'intro' ? `<h2 class="mm-h">${esc(t('mm.new'))}</h2><p class="tr-muted">${esc(t('mm.newHelp'))}</p>` : setupHtml()}
                        <div class="tr-case">${TR.algs.picture(st, S.c)}<b>${esc(S.c.name)}</b></div>
                        ${intro ? `<p class="tr-alg mm-alg">${esc(S.c.alg)}</p>` : ''}
                        ${S.phase === 'intro' ? `<button type="button" class="btn btn-primary" data-act="hide">${esc(t('mm.hide'))}</button>` : `
                            ${dots()}
                            <button type="button" class="tr-clock" data-pad="1"${S.phase === 'rate' ? ' disabled' : ''}><span class="tr-time">${S.phase === 'rate' ? TR.fmt(S.ms) : '0.00'}</span><span class="tr-clock-hint">${esc(t('mm.target', { s: sec(target) }))}</span></button>
                            ${S.phase === 'rate' ? `<p>${esc(t('mm.how'))}</p><div class="tr-answers"><button type="button" class="btn btn-secondary" data-act="fail"><kbd>1</kbd> ${esc(t('mm.failed'))}</button><button type="button" class="btn btn-primary" data-act="clean"><kbd>2</kbd> ${esc(t('mm.clean'))}</button></div>`
                                : `<p class="tr-muted">${esc(t(S.peeked ? 'mm.peeked' : 'mm.pad'))}</p><div class="tr-strip">${S.peeked ? '' : `<button type="button" class="tr-chip" data-act="peek">${esc(t('mm.peek'))}</button>`}<button type="button" class="tr-chip" data-act="other">${esc(t('mm.other'))}</button>${btOn() ? `<button type="button" class="tr-chip" data-act="btfail">${esc(t('mm.failed'))}</button>` : ''}</div>`}`}
                        ${btHtml()}
                        ${runHtml(L)}
                    </div>
                    ${intro ? `<aside class="tr-panel mm-side"><p class="tr-label">${esc(t('fing.title'))}</p><div data-fing></div></aside>` : ''}
                </div>
                <details class="tr-details" data-set-open${S.setOpen ? ' open' : ''}><summary>${esc(t('mm.settings'))}</summary><div class="tr-opts">
                    <label class="tr-opt">${esc(t('mm.tps'))}<select class="form-input" data-opt="tps">${[2, 3, 4, 5, 6, 8, 10].map(n => `<option${n === p.tps ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
                    <label class="tr-opt">${esc(t('mm.reps'))}<select class="form-input" data-opt="reps">${[3, 5, 8, 10].map(n => `<option${n === p.reps ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
                    <label class="tr-opt">${esc(t('mm.pool'))}<select class="form-input" data-opt="pool">${[2, 4, 6, 10].map(n => `<option${n === p.pool ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
                </div></details>`;
            const f = el.querySelector('[data-fing]');
            if (f) S.fing = TR.fingers.panel(f, { alg: S.c.alg, name: S.c.name, id: `${st.event}|${st.set}|${S.c.name}`, autoplay: true });
            if (S.phase === 'ready') {
                S.timer = TR.timer({
                    el: el.querySelector('.tr-time'), pad: el.querySelector('[data-pad]'), active: () => TR.visible(el),
                    onStop: ms => { S.ms = ms; if (S.auto) { S.auto = false; return; } S.phase = 'rate'; render(); },
                });
            }
        }
        function finish(clean2, run) {
            const c = S.c, r = rec(c), target = targetMs(c.alg, p.tps);
            if (Prog && S.ms && clean2 && !S.peeked) Prog.record(key(c), S.ms);
            const res = judge(r, { ms: S.ms, clean: clean2, peeked: S.peeked, worst: run ? run.worst : -1 }, { reps: p.reps, target });
            if (Prog) { if (res === 'known') Prog.setStatus(key(c), 'known'); else if (status(c) === 'new' || res === 'fail') Prog.setStatus(key(c), 'learning'); }
            S.last = { c, res, s: r.s, ms: S.ms, target, run, weak: weakSpot(r) };
            S.ms = 0; save(); next(); render();
        }
        /** The attempt so far, with the case's own algorithm. */
        const analyse = () => (S.events.length && root.AlgRun ? root.AlgRun.analyse(S.c.alg, S.events) : null);
        function onMove(m) {
            if (!TR.visible(el) || S.phase !== 'ready' || !btOn() || !S.bt) return;
            const now = performance.now();
            const r = S.bt.feed(m);
            if (r === 'setup' || r === 'ready') { const x = el.querySelector('[data-mm-setup]'); if (x) x.outerHTML = setupHtml(); return; }
            if (r === 'ignored') return;
            if (r === 'start' || S.events.length === 0) { S.t0 = now; S.events = []; if (S.timer) S.timer.start(); }
            S.events.push({ m, t: now - S.t0 });
            if (r === 'solved') {
                S.auto = true; if (S.timer) S.timer.end();
                S.ms = Math.max(1, now - S.t0);
                const run = analyse();
                finish(run ? run.clean : true, run);
            }
        }

        function act(a) {
            if (a === 'hide') { rec(S.c).intro = true; save(); S.phase = 'ready'; S.bt = null; render(); }
            else if (a === 'peek') { S.peeked = true; render(); }
            else if (a === 'other') { S.last = null; next(); render(); }
            else if (a === 'clean' && S.phase === 'rate') finish(true, null);
            else if (a === 'fail' && S.phase === 'rate') finish(false, null);
            else if (a === 'btfail') { const run = analyse(); S.ms = 0; finish(false, run); }
        }
        el.addEventListener('click', async e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.act) act(b.dataset.act);
            else if (b.dataset.bt === 'on') { S.msg = ''; try { await root.CubeBT.connect(); } catch (err) { S.msg = err.code === 'cancelled' ? '' : t('mm.bt.fail'); } render(); }
            else if (b.dataset.bt === 'sync') { S.bt = null; S.events = []; render(); }
        });
        el.addEventListener('toggle', e => { if (e.target.dataset && 'setOpen' in e.target.dataset) S.setOpen = e.target.open; }, true);
        el.addEventListener('change', e => {
            const k = e.target.dataset.opt; if (!k) return;
            p[k] = k === 'set' ? e.target.value : +e.target.value;
            if (k === 'set' || k === 'pool') { S.c = null; S.last = null; }
            save(); render();
        });
        const onKey = e => {
            if (!TR.visible(el) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
            if (S.phase === 'rate' && (e.key === '1' || e.key === '2')) { e.preventDefault(); act(e.key === '1' ? 'fail' : 'clean'); }
        };
        document.addEventListener('keydown', onKey);
        if (root.CubeBT) S.off.push(root.CubeBT.onMove(onMove), root.CubeBT.onStatus(() => { S.bt = null; if (!S.timer || !S.timer.running()) render(); }));
        const onMine = () => { TR.algs.refresh(sets); render(); };
        root.addEventListener('my-algs-changed', onMine);
        TR.algs.refresh(sets);
        render();
        return {
            pause() { if (S.timer) S.timer.stop(); },
            leave() { clean(); S.off.forEach(f => f()); document.removeEventListener('keydown', onKey); root.removeEventListener('my-algs-changed', onMine); },
        };
    }

    TR.register({ id: 'muscle', cat: 'algs', title: 'mm.title', desc: 'mm.desc', mount, featured: true });
})(typeof window !== 'undefined' ? window : globalThis);
