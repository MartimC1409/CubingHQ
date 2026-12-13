/* ============================================================
   CubingHQ — Trainer: follow the moves
   ------------------------------------------------------------
   A run of triggers to execute while reading it, from a solved
   cube. A 3-2-1 count, then the timer; the moves can light up at a
   pace (your best TPS here, or a TPS you set) so you learn to read
   ahead. The picture shows how the cube should end up; if it does
   not, mark the time DNF.

   The trigger list is yours to edit (one per line, "moves | name");
   the default ones are the usual finger tricks. makeRun and the TPS
   sums are pure (scripts/test_trainers.js).
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const { t, esc } = TR;

    TR.text({
        en: {
            'fol.title': 'Follow the moves', 'fol.desc': 'Execute a run of triggers as you read it, with the moves lighting up at your pace.',
            'fol.count': 'Triggers', 'fol.show': 'Write as', 'fol.moves': 'Moves', 'fol.brackets': 'Brackets', 'fol.names': 'Names',
            'fol.pace': 'Light up', 'fol.off': 'Off', 'fol.best': 'At my best TPS', 'fol.target': 'At a TPS', 'fol.tps': 'TPS',
            'fol.countdown': '3-2-1 count', 'fol.picture': 'Show the cube at the end',
            'fol.triggers': 'Triggers (one per line: moves | name)', 'fol.reset': 'Default triggers', 'fol.badLine': 'Line {n} is not a move sequence.',
            'fol.pad': 'Space or tap to start; any key or tap to stop.', 'fol.dnf': 'DNF', 'fol.ok': 'OK', 'fol.next': 'New run',
            'fol.times': 'Times', 'fol.clear': 'Clear', 'fol.tpsAll': 'TPS overall', 'fol.tpsBest': 'Best TPS', 'fol.end': 'The cube should end like this',
        },
        pt: {
            'fol.title': 'Seguir as jogadas', 'fol.desc': 'Executa uma série de triggers enquanto a lês, com as jogadas a acender ao teu ritmo.',
            'fol.count': 'Triggers', 'fol.show': 'Escrever como', 'fol.moves': 'Jogadas', 'fol.brackets': 'Parênteses', 'fol.names': 'Nomes',
            'fol.pace': 'Acender', 'fol.off': 'Não', 'fol.best': 'Ao meu melhor TPS', 'fol.target': 'A um TPS', 'fol.tps': 'TPS',
            'fol.countdown': 'Contagem 3-2-1', 'fol.picture': 'Mostrar o cubo no fim',
            'fol.triggers': 'Triggers (um por linha: jogadas | nome)', 'fol.reset': 'Triggers de origem', 'fol.badLine': 'A linha {n} não é uma sequência de jogadas.',
            'fol.pad': 'Espaço ou toque para começar; qualquer tecla ou toque para parar.', 'fol.dnf': 'DNF', 'fol.ok': 'OK', 'fol.next': 'Nova série',
            'fol.times': 'Tempos', 'fol.clear': 'Limpar', 'fol.tpsAll': 'TPS global', 'fol.tpsBest': 'Melhor TPS', 'fol.end': 'O cubo deve acabar assim',
        },
        es: {
            'fol.title': 'Seguir los movimientos', 'fol.desc': 'Ejecuta una serie de triggers mientras la lees, con los movimientos iluminándose a tu ritmo.',
            'fol.count': 'Triggers', 'fol.show': 'Escribir como', 'fol.moves': 'Movimientos', 'fol.brackets': 'Paréntesis', 'fol.names': 'Nombres',
            'fol.pace': 'Iluminar', 'fol.off': 'No', 'fol.best': 'A mi mejor TPS', 'fol.target': 'A un TPS', 'fol.tps': 'TPS',
            'fol.countdown': 'Cuenta 3-2-1', 'fol.picture': 'Mostrar el cubo al final',
            'fol.triggers': 'Triggers (uno por línea: movimientos | nombre)', 'fol.reset': 'Triggers de origen', 'fol.badLine': 'La línea {n} no es una secuencia de movimientos.',
            'fol.pad': 'Espacio o toque para empezar; cualquier tecla o toque para parar.', 'fol.dnf': 'DNF', 'fol.ok': 'OK', 'fol.next': 'Nueva serie',
            'fol.times': 'Tiempos', 'fol.clear': 'Borrar', 'fol.tpsAll': 'TPS global', 'fol.tpsBest': 'Mejor TPS', 'fol.end': 'El cubo debe acabar así',
        },
    });

    const DEFAULT_TRIGGERS = [
        "R U R' U' | Sexy", "U R U' R' | Reverse sexy", "R' F R F' | Sledge", "F R' F' R | Hedge",
        "R U R' | Insert", "R U' R' | Insert'", "R U2 R' | Insert 2", "R' U' R | Pair'",
        "L' U' L U | Left sexy", "r U R' U' | Wide sexy", "R U R' U R U2 R' | Sune", "R2 U R2 U' | R2 U",
    ].join('\n');

    /** "moves | name" lines → [{ moves, name }]; { error: line number } for a bad one. */
    function parseTriggers(textValue) {
        const out = [];
        const lines = String(textValue || '').split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;
            const [moves, name] = line.split('|').map(s => (s || '').trim());
            try { if (!TR.Core.parse(moves).length) return { error: i + 1 }; } catch (e) { return { error: i + 1 }; }
            out.push({ moves, name: name || moves });
        }
        return out.length ? { list: out } : { error: 1 };
    }

    /** A run of `n` triggers (never the same one twice in a row): { parts, moves, count }. */
    function makeRun(list, n) {
        const parts = [];
        for (let i = 0; i < n; i++) {
            let tr;
            do { tr = TR.pick(list); } while (list.length > 1 && parts.length && parts[parts.length - 1] === tr);
            parts.push(tr);
        }
        const moves = parts.map(p => p.moves).join(' ');
        return { parts, moves, count: TR.Core.parse(moves).length };
    }

    /** TPS overall (moves / seconds of the non-DNF runs) and the best single. */
    function tpsStats(times) {
        const ok = times.filter(x => !x.dnf && x.ms > 0);
        const moves = ok.reduce((a, x) => a + x.moves, 0), ms = ok.reduce((a, x) => a + x.ms, 0);
        return { all: ms ? moves / (ms / 1000) : null, best: ok.length ? Math.max(...ok.map(x => x.moves / (x.ms / 1000))) : null };
    }

    function mount(el) {
        const p = Object.assign({ n: 6, show: 'brackets', pace: 'off', tps: 4, countdown: true, picture: true, triggers: DEFAULT_TRIGGERS }, TR.load('follow', {}));
        const S = { times: TR.load('follow_times', []), run: null, phase: 'idle', t0: 0, raf: 0, cd: 0, msg: '' };
        const save = () => TR.save('follow', p);
        const list = () => (parseTriggers(p.triggers).list || parseTriggers(DEFAULT_TRIGGERS).list);

        function newRun() { S.run = makeRun(list(), p.n); }

        // Moves of each part as written (tokens), with a global index for lighting up.
        function runHtml() {
            let k = 0;
            return S.run.parts.map(part => {
                const toks = part.moves.split(/\s+/).filter(Boolean);
                const spans = toks.map(m => `<span class="tr-mv" data-mv="${k++}">${esc(m)}</span>`).join(' ');
                if (p.show === 'names') return `<span class="tr-trig" title="${esc(part.moves)}">${esc(part.name)}</span>`;
                return p.show === 'brackets' ? `(${spans})` : spans;
            }).join(' ');
        }

        function paceTps() {
            if (p.pace === 'target') return Math.max(0.5, +p.tps || 4);
            if (p.pace === 'best') return tpsStats(S.times).best;
            return null;
        }

        function render() {
            const tps = tpsStats(S.times);
            const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === v}">${esc(t(k))}</button>`).join('')}</div>`;
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('fol.count'))}<input type="number" class="form-input" data-num="n" min="1" max="30" value="${p.n}"></label>
                    <label class="tr-opt">${esc(t('fol.show'))}${seg('show', p.show, [['moves', 'fol.moves'], ['brackets', 'fol.brackets'], ['names', 'fol.names']])}</label>
                    <label class="tr-opt">${esc(t('fol.pace'))}${seg('pace', p.pace, [['off', 'fol.off'], ['best', 'fol.best'], ['target', 'fol.target']])}</label>
                    ${p.pace === 'target' ? `<label class="tr-opt">${esc(t('fol.tps'))}<input type="number" class="form-input" data-num="tps" min="0.5" max="20" step="0.5" value="${p.tps}"></label>` : ''}
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="countdown"${p.countdown ? ' checked' : ''}> ${esc(t('fol.countdown'))}</label>
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="picture"${p.picture ? ' checked' : ''}> ${esc(t('fol.picture'))}</label>
                </div>
                <div class="tr-layout">
                    <div class="tr-panel tr-center">
                        <p class="tr-alg tr-run" id="tr-fol-run">${runHtml()}</p>
                        <p class="tr-muted">${S.run.count} ${esc(t('fol.moves').toLowerCase())}</p>
                        <button type="button" class="tr-clock" data-pad="1"><span class="tr-time" id="tr-fol-time">${S.phase === 'idle' && S.times.length ? (S.times[0].dnf ? 'DNF' : TR.fmt(S.times[0].ms)) : '0.00'}</span></button>
                        <p class="tr-muted">${esc(t('fol.pad'))}</p>
                        ${p.picture ? `<details class="tr-details"><summary>${esc(t('fol.end'))}</summary>${TR.isoSvg(TR.faces(TR.scrambled(S.run.moves)), t('fol.end'))}</details>` : ''}
                        <div class="tr-strip">
                            ${S.times.length ? `<button type="button" class="tr-chip" data-dnf="1">${esc(S.times[0].dnf ? t('fol.ok') : t('fol.dnf'))}</button>` : ''}
                            <button type="button" class="tr-chip" data-next="1">${esc(t('fol.next'))}</button>
                        </div>
                    </div>
                    <aside class="tr-panel">
                        <div class="tr-head"><span>${esc(t('fol.times'))}</span>${S.times.length ? `<button type="button" class="tr-chip" data-clear="1">${esc(t('fol.clear'))}</button>` : ''}</div>
                        ${TR.statsHtml(S.times)}
                        <div class="tr-stats"><div><span>${esc(t('fol.tpsAll'))}</span><b>${tps.all ? tps.all.toFixed(2) : '—'}</b></div><div><span>${esc(t('fol.tpsBest'))}</span><b>${tps.best ? tps.best.toFixed(2) : '—'}</b></div></div>
                        <ol class="tr-times">${S.times.slice(0, 50).map(x => `<li>${x.dnf ? 'DNF' : TR.fmt(x.ms)} <span class="tr-muted">${x.dnf ? '' : (x.moves / (x.ms / 1000)).toFixed(2) + ' TPS'}</span></li>`).join('')}</ol>
                    </aside>
                </div>
                <details class="tr-panel tr-details"><summary>${esc(t('fol.triggers'))}</summary>
                    <textarea class="form-input" data-triggers="1" rows="8" spellcheck="false" style="width:100%;font-family:var(--vg-mono,monospace)">${esc(p.triggers)}</textarea>
                    <p class="tr-muted" aria-live="polite">${esc(S.msg)}</p>
                    <button type="button" class="tr-chip" data-reset="1">${esc(t('fol.reset'))}</button>
                </details>`;
        }

        const timeEl = () => el.querySelector('#tr-fol-time');
        function light(ms) {
            const tps = paceTps();
            if (!tps) return;
            const upTo = Math.floor((ms / 1000) * tps);
            el.querySelectorAll('.tr-mv').forEach(s => { const i = +s.dataset.mv; s.classList.toggle('is-done', i < upTo); s.classList.toggle('is-now', i === upTo); });
        }
        function tick() {
            if (S.phase !== 'run') return;
            const ms = performance.now() - S.t0;
            const e = timeEl(); if (e) e.textContent = TR.fmt(ms);
            light(ms);
            S.raf = requestAnimationFrame(tick);
        }
        function go() {
            S.phase = 'run'; S.t0 = performance.now(); S.raf = requestAnimationFrame(tick);
        }
        function start() {
            if (!p.countdown) { go(); return; }
            S.phase = 'count';
            let n = 3;
            const e = timeEl(); if (e) e.textContent = String(n);
            S.cd = setInterval(() => {
                n--;
                if (n > 0) { const x = timeEl(); if (x) x.textContent = String(n); return; }
                clearInterval(S.cd); go();
            }, 700);
        }
        function stop() {
            if (S.phase === 'count') { clearInterval(S.cd); S.phase = 'idle'; render(); return; }
            if (S.phase !== 'run') return;
            cancelAnimationFrame(S.raf);
            S.phase = 'idle';
            S.times.unshift({ ms: performance.now() - S.t0, moves: S.run.count, dnf: false });
            S.times = S.times.slice(0, 500);
            TR.save('follow_times', S.times);
            newRun(); render();
        }
        const toggle = () => (S.phase === 'idle' ? start() : stop());

        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            const d = b.dataset;
            if (d.pad) { e.preventDefault(); toggle(); return; }
            if (S.phase !== 'idle') return;
            if (d.set) { p[d.set] = d.val; save(); render(); }
            else if (d.next) { newRun(); render(); }
            else if (d.dnf && S.times.length) { S.times[0].dnf = !S.times[0].dnf; TR.save('follow_times', S.times); render(); }
            else if (d.clear) { S.times = []; TR.save('follow_times', []); render(); }
            else if (d.reset) { p.triggers = DEFAULT_TRIGGERS; S.msg = ''; save(); newRun(); render(); }
        });
        el.addEventListener('change', e => {
            const x = e.target, d = x.dataset;
            if (d.bool) p[d.bool] = x.checked;
            else if (d.num === 'n') { p.n = Math.max(1, Math.min(30, parseInt(x.value, 10) || 6)); newRun(); }
            else if (d.num === 'tps') p.tps = Math.max(0.5, Math.min(20, parseFloat(x.value) || 4));
            else if (d.triggers) {
                const r = parseTriggers(x.value);
                if (r.error) { S.msg = t('fol.badLine', { n: r.error }); render(); return; }
                p.triggers = x.value; S.msg = ''; newRun();
            } else return;
            save(); render();
        });
        const onKey = e => {
            if (!TR.visible(el) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
            if (S.phase !== 'idle') { e.preventDefault(); stop(); return; }
            if (e.key === ' ' && !e.repeat) { e.preventDefault(); start(); }
        };
        document.addEventListener('keydown', onKey);
        newRun(); render();
        const halt = () => { cancelAnimationFrame(S.raf); clearInterval(S.cd); S.phase = 'idle'; };
        return { pause: halt, leave() { halt(); document.removeEventListener('keydown', onKey); } };
    }

    TR.register({ id: 'follow', cat: 'execution', title: 'fol.title', desc: 'fol.desc', mount });
    TR.follow = { parseTriggers, makeRun, tpsStats, DEFAULT_TRIGGERS };
})(typeof window !== 'undefined' ? window : globalThis);
