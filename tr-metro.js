/* ============================================================
   CubingHQ — trainer: look-ahead metronome
   ------------------------------------------------------------
   One turn per beat. Look-ahead is looking for the next pair while the
   hands do this one; at a tempo that never waits there is no time to
   stop and search. The visitor solves the F2L of each scramble on the
   beat and says whether they kept it: kept, the next one is a little
   faster; lost, a little slower. The tempo settles where their
   look-ahead really is.

   Beats are scheduled ahead on the audio clock, so they stay even when
   the page is busy. Rules checked by scripts/test_new_features.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    if (!TR) return;
    const { t, esc } = TR;
    TR.text({
        en: {
            'met.title': 'Look-ahead metronome', 'met.desc': 'One turn per beat, without stopping. Keep the beat through F2L and the tempo goes up little by little.',
            'met.tempo': 'Tempo', 'met.tps': 'turns per second', 'met.start': 'Start the beat', 'met.stop': 'F2L done', 'met.count': 'Get ready…', 'met.go': 'One turn per beat. Look for the next pair while you solve this one.',
            'met.how': 'Did you keep the beat to the end?', 'met.kept': 'Yes, faster', 'met.lost': 'No, I stopped', 'met.sound': 'Sound', 'met.best': 'Best kept', 'met.last': 'Last tries', 'met.next': 'Another scramble', 'met.none': 'Nothing yet.', 'met.accent': 'Accent every 4',
            'met.tip': 'If you stop at every pair, go slower: turning slowly without stopping beats fast turns with pauses.', 'met.slower': 'Slower', 'met.faster': 'Faster',
        },
        pt: {
            'met.title': 'Metrónomo de look-ahead', 'met.desc': 'Uma jogada por batida, sem parar. Aguenta o ritmo no F2L e o tempo sobe aos poucos.',
            'met.tempo': 'Ritmo', 'met.tps': 'jogadas por segundo', 'met.start': 'Começar o ritmo', 'met.stop': 'F2L feito', 'met.count': 'Prepara-te…', 'met.go': 'Uma jogada por batida. Procura o próximo par enquanto resolves este.',
            'met.how': 'Aguentaste o ritmo até ao fim?', 'met.kept': 'Sim, mais rápido', 'met.lost': 'Não, parei', 'met.sound': 'Som', 'met.best': 'Melhor aguentado', 'met.last': 'Últimas tentativas', 'met.next': 'Outro scramble', 'met.none': 'Ainda nada.', 'met.accent': 'Acento a cada 4',
            'met.tip': 'Se paras em cada par, abranda: rodar devagar sem parar ganha a jogadas rápidas com pausas.', 'met.slower': 'Mais lento', 'met.faster': 'Mais rápido',
        },
        es: {
            'met.title': 'Metrónomo de look-ahead', 'met.desc': 'Un movimiento por golpe, sin parar. Aguanta el ritmo en el F2L y el tempo sube poco a poco.',
            'met.tempo': 'Ritmo', 'met.tps': 'movimientos por segundo', 'met.start': 'Empezar el ritmo', 'met.stop': 'F2L hecho', 'met.count': 'Prepárate…', 'met.go': 'Un movimiento por golpe. Busca el siguiente par mientras resuelves este.',
            'met.how': '¿Has aguantado el ritmo hasta el final?', 'met.kept': 'Sí, más rápido', 'met.lost': 'No, he parado', 'met.sound': 'Sonido', 'met.best': 'Mejor aguantado', 'met.last': 'Últimos intentos', 'met.next': 'Otra mezcla', 'met.none': 'Aún nada.', 'met.accent': 'Acento cada 4',
            'met.tip': 'Si paras en cada par, ve más despacio: girar lento sin parar gana a giros rápidos con pausas.', 'met.slower': 'Más lento', 'met.faster': 'Más rápido',
        },
    });

    const MIN = 0.8, MAX = 10;
    const clamp = v => Math.round(Math.max(MIN, Math.min(MAX, v)) * 100) / 100;
    /** The tempo after a try: 4% up when kept, 6% down when lost (so it settles where about 3 in 5 are kept). */
    const nextTempo = (tps, kept) => clamp(tps * (kept ? 1.04 : 0.94));
    TR.metro = { nextTempo, clamp, MIN, MAX };
    if (typeof module !== 'undefined' && module.exports) module.exports = TR.metro;

    function mount(el) {
        const p = Object.assign({ tps: 2, sound: true, accent: true, best: 0, hist: [] }, TR.load('metro', {}));
        const save = () => TR.save('metro', p);
        const S = { phase: 'idle', scr: TR.randomMoves(20), ctx: null, timer: 0, next: 0, n: 0, raf: 0, beats: [], t0: 0 };

        function click(at, n) {
            if (!p.sound || !S.ctx) return;
            const o = S.ctx.createOscillator(), g = S.ctx.createGain();
            const strong = n < 0 ? n === -4 : p.accent && n % 4 === 0;
            o.frequency.value = n < 0 ? 620 : strong ? 1500 : 1050;
            g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(strong ? 0.5 : 0.28, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
            o.connect(g).connect(S.ctx.destination); o.start(at); o.stop(at + 0.06);
        }
        const clock = () => (S.ctx ? S.ctx.currentTime : performance.now() / 1000);
        function schedule() {
            while (S.next < clock() + 0.15) { click(S.next, S.n); S.beats.push({ at: S.next, n: S.n }); S.n++; S.next += S.n <= 0 ? Math.max(0.35, 1 / p.tps) : 1 / p.tps; }
        }
        function paint() {
            if (S.phase !== 'run') return;
            const now = clock();
            while (S.beats.length && S.beats[0].at <= now) {
                const b = S.beats.shift(), dot = el.querySelector('[data-beat]'), num = el.querySelector('[data-num]');
                if (dot && dot.animate) dot.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.72)', opacity: .45 }], { duration: Math.min(320, 900 / p.tps), easing: 'ease-out' });
                if (num) num.textContent = b.n < 0 ? String(-b.n) : String(b.n + 1);
                if (b.n === 0) { const m = el.querySelector('[data-msg]'); if (m) m.textContent = t('met.go'); }
            }
            S.raf = requestAnimationFrame(paint);
        }
        function start() {
            const AC = root.AudioContext || root.webkitAudioContext;
            if (!S.ctx && AC) { try { S.ctx = new AC(); } catch (e) { S.ctx = null; } }
            if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume();
            S.phase = 'run'; S.n = -4; S.beats = []; S.next = clock() + 0.1;
            render();
            S.timer = setInterval(schedule, 40); schedule(); S.raf = requestAnimationFrame(paint);
        }
        function halt() { clearInterval(S.timer); cancelAnimationFrame(S.raf); S.timer = 0; }
        function done() { halt(); S.phase = S.n > 0 ? 'ask' : 'idle'; render(); }
        function answer(kept) {
            p.hist.unshift({ tps: p.tps, kept, d: Date.now() }); p.hist = p.hist.slice(0, 100);
            if (kept && p.tps > p.best) p.best = p.tps;
            p.tps = nextTempo(p.tps, kept); save();
            S.scr = TR.randomMoves(20); S.phase = 'idle'; render();
        }
        function render() {
            const run = S.phase === 'run';
            el.innerHTML = `<div class="tr-layout"><div class="tr-panel tr-center">
                <p class="tr-scramble">${esc(S.scr)}</p>
                <div class="met-dial"><span class="met-beat" data-beat></span><span class="met-num" data-num>${run ? '4' : p.tps.toFixed(2)}</span></div>
                <p class="tr-muted" data-msg>${esc(run ? t('met.count') : t('met.tps'))}</p>
                ${S.phase === 'ask' ? `<p>${esc(t('met.how'))}</p><div class="tr-answers"><button type="button" class="btn btn-secondary" data-a="lost"><kbd>1</kbd> ${esc(t('met.lost'))}</button><button type="button" class="btn btn-primary" data-a="kept"><kbd>2</kbd> ${esc(t('met.kept'))}</button></div>`
                    : run ? `<button type="button" class="btn btn-primary" data-a="stop"><kbd>␣</kbd> ${esc(t('met.stop'))}</button>`
                        : `<div class="tr-answers"><button type="button" class="btn btn-secondary" data-a="down" aria-label="${esc(t('met.slower'))}">−</button><button type="button" class="btn btn-primary" data-a="start"><kbd>␣</kbd> ${esc(t('met.start'))}</button><button type="button" class="btn btn-secondary" data-a="up" aria-label="${esc(t('met.faster'))}">+</button></div>
                        <div class="tr-strip"><button type="button" class="tr-chip" data-a="next">${esc(t('met.next'))}</button><button type="button" class="tr-chip" data-a="sound" aria-pressed="${p.sound}">${esc(t('met.sound'))}</button><button type="button" class="tr-chip" data-a="accent" aria-pressed="${p.accent}">${esc(t('met.accent'))}</button></div>`}
                <p class="tr-muted">${esc(t('met.tip'))}</p></div>
                <aside class="tr-panel"><div class="tr-stats"><div><span>${esc(t('met.tempo'))}</span><b>${p.tps.toFixed(2)}</b></div><div><span>${esc(t('met.best'))}</span><b>${p.best ? p.best.toFixed(2) : '—'}</b></div></div>
                <p class="tr-label">${esc(t('met.last'))}</p>${p.hist.length ? `<div class="tr-strip">${p.hist.slice(0, 16).map(h => `<span class="${h.kept ? 'tr-ok' : 'tr-bad'}">${h.kept ? '✓' : '✕'} ${h.tps.toFixed(2)}</span>`).join('')}</div>` : `<p class="tr-muted">${esc(t('met.none'))}</p>`}</aside></div>`;
        }
        function act(a) {
            if (a === 'start') start(); else if (a === 'stop') done();
            else if (a === 'kept' || a === 'lost') answer(a === 'kept');
            else if (a === 'up' || a === 'down') { p.tps = clamp(p.tps + (a === 'up' ? 0.1 : -0.1)); save(); render(); }
            else if (a === 'next') { S.scr = TR.randomMoves(20); render(); }
            else if (a === 'sound' || a === 'accent') { p[a] = !p[a]; save(); render(); }
        }
        el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a); });
        const onKey = e => {
            if (!TR.visible(el) || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest('input, textarea, select')) return;
            if (e.key === ' ' && S.phase !== 'ask') { e.preventDefault(); act(S.phase === 'run' ? 'stop' : 'start'); }
            else if (S.phase === 'ask' && (e.key === '1' || e.key === '2')) { e.preventDefault(); act(e.key === '1' ? 'lost' : 'kept'); }
        };
        document.addEventListener('keydown', onKey);
        render();
        const pause = () => { if (S.phase === 'run') { halt(); S.phase = 'idle'; render(); } };
        return { pause, leave() { halt(); document.removeEventListener('keydown', onKey); if (S.ctx) S.ctx.close().catch(() => {}); } };
    }
    TR.register({ id: 'metro', cat: 'vision', title: 'met.title', desc: 'met.desc', mount });
})(typeof window !== 'undefined' ? window : globalThis);
