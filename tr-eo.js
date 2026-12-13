/* ============================================================
   CubingHQ — Trainer: edge orientation (FMC / ZZ)
   ------------------------------------------------------------
   Count: a scramble (and, if wanted, its net); say how many edges
   are misoriented on the F/B axis, U/D, R/L, or on all three.
   Write: as many EOs as you can find in a set time. Each line is
   checked on the cube model; moves in brackets are done on the
   inverse scramble (NISS), one bracketed part at most.

   Orientation on an axis: an edge is good when its reference
   sticker (its colour from the first axis in a fixed order that it
   has) faces the reference direction of the place it is in (the
   first axis in the same order along which that place lies off
   centre). The order per axis makes the count change only with
   quarter turns of that axis's faces (scripts/test_trainers.js).
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const Core = TR.Core;
    const { t, esc } = TR;

    TR.text({
        en: {
            'eo.title': 'Edge orientation', 'eo.desc': 'Count the bad edges of a scramble, or write as many EOs as you can against the clock.',
            'eo.mode': 'Mode', 'eo.count': 'Count bad edges', 'eo.write': 'Write EOs',
            'eo.axis': 'Axis', 'eo.all': 'All three', 'eo.show': 'Picture', 'eo.net': 'Net', 'eo.none': 'Scramble only',
            'eo.timer': 'Time it', 'eo.minutes': 'Minutes', 'eo.start': 'Start', 'eo.stop': 'Stop', 'eo.newScramble': 'New scramble',
            'eo.q': 'How many bad edges on {axis}?', 'eo.right': 'Right: {n}.', 'eo.wrongWas': 'It was {n}.',
            'eo.keys': 'Keys: 0 for 0, 1 for 2, 2 for 4 … 6 for 12', 'eo.avg': '{s} s per answer',
            'eo.history': 'History', 'eo.answer': 'Yours', 'eo.correct': 'Right', 'eo.clear': 'Clear',
            'eo.input': 'An EO (moves; brackets for the inverse), then Enter',
            'eo.found': '{n} EOs found', 'eo.okLine': 'EO on {axis} in {n} moves.', 'eo.badLine': 'That does not orient the edges on any axis.',
            'eo.dup': 'Already found.', 'eo.parse': 'Not a move sequence.', 'eo.oneInv': 'Only one bracketed part.',
            'eo.timeUp': 'Time is up.', 'eo.legend': 'F/B: edges with an F/B sticker on F/B or a U/D sticker away from U/D, etc. Always an even number, 0 to 12.',
        },
        pt: {
            'eo.title': 'Orientação das arestas', 'eo.desc': 'Conta as arestas más de um scramble, ou escreve o máximo de EOs que conseguires contra o relógio.',
            'eo.mode': 'Modo', 'eo.count': 'Contar arestas más', 'eo.write': 'Escrever EOs',
            'eo.axis': 'Eixo', 'eo.all': 'Os três', 'eo.show': 'Imagem', 'eo.net': 'Planificação', 'eo.none': 'Só o scramble',
            'eo.timer': 'Cronometrar', 'eo.minutes': 'Minutos', 'eo.start': 'Começar', 'eo.stop': 'Parar', 'eo.newScramble': 'Novo scramble',
            'eo.q': 'Quantas arestas más em {axis}?', 'eo.right': 'Certo: {n}.', 'eo.wrongWas': 'Eram {n}.',
            'eo.keys': 'Teclas: 0 para 0, 1 para 2, 2 para 4 … 6 para 12', 'eo.avg': '{s} s por resposta',
            'eo.history': 'Histórico', 'eo.answer': 'A tua', 'eo.correct': 'Certa', 'eo.clear': 'Limpar',
            'eo.input': 'Uma EO (jogadas; parênteses para o inverso) e depois Enter',
            'eo.found': '{n} EOs encontradas', 'eo.okLine': 'EO em {axis} em {n} jogadas.', 'eo.badLine': 'Isso não orienta as arestas em nenhum eixo.',
            'eo.dup': 'Já tinhas esta.', 'eo.parse': 'Isso não é uma sequência de jogadas.', 'eo.oneInv': 'Só uma parte entre parênteses.',
            'eo.timeUp': 'Acabou o tempo.', 'eo.legend': 'F/B: arestas com um sticker F/B em F/B ou um sticker U/D fora de U/D, etc. Dá sempre um número par, de 0 a 12.',
        },
        es: {
            'eo.title': 'Orientación de aristas', 'eo.desc': 'Cuenta las aristas malas de una mezcla, o escribe tantas EOs como puedas contra el reloj.',
            'eo.mode': 'Modo', 'eo.count': 'Contar aristas malas', 'eo.write': 'Escribir EOs',
            'eo.axis': 'Eje', 'eo.all': 'Los tres', 'eo.show': 'Imagen', 'eo.net': 'Desplegado', 'eo.none': 'Solo la mezcla',
            'eo.timer': 'Cronometrar', 'eo.minutes': 'Minutos', 'eo.start': 'Empezar', 'eo.stop': 'Parar', 'eo.newScramble': 'Nueva mezcla',
            'eo.q': '¿Cuántas aristas malas en {axis}?', 'eo.right': 'Bien: {n}.', 'eo.wrongWas': 'Eran {n}.',
            'eo.keys': 'Teclas: 0 para 0, 1 para 2, 2 para 4 … 6 para 12', 'eo.avg': '{s} s por respuesta',
            'eo.history': 'Historial', 'eo.answer': 'La tuya', 'eo.correct': 'Correcta', 'eo.clear': 'Borrar',
            'eo.input': 'Una EO (movimientos; paréntesis para la inversa) y Enter',
            'eo.found': '{n} EOs encontradas', 'eo.okLine': 'EO en {axis} en {n} movimientos.', 'eo.badLine': 'Eso no orienta las aristas en ningún eje.',
            'eo.dup': 'Ya la tenías.', 'eo.parse': 'Eso no es una secuencia de movimientos.', 'eo.oneInv': 'Solo una parte entre paréntesis.',
            'eo.timeUp': 'Se acabó el tiempo.', 'eo.legend': 'F/B: aristas con un sticker F/B en F/B o un sticker U/D fuera de U/D, etc. Siempre un número par, de 0 a 12.',
        },
    });

    // WCA colours by axis: R/O on x, W/Y on y, G/B on z.
    const COLOUR_AXIS = { R: 0, O: 0, W: 1, Y: 1, G: 2, B: 2 };
    const ORDER = { FB: [1, 2, 0], UD: [0, 1, 2], RL: [1, 0, 2] };
    const AXES = ['FB', 'UD', 'RL'];
    const LABEL = { FB: 'F/B', UD: 'U/D', RL: 'R/L' };

    /** Misoriented edges of a cube state on one axis ('FB' | 'UD' | 'RL'). */
    function badEdges(state, axis) {
        const order = ORDER[axis];
        const edges = {};
        state.forEach(s => {
            if (s.p.filter(v => v).length !== 2) return;
            const k = s.p.join();
            (edges[k] = edges[k] || []).push(s);
        });
        let n = 0;
        Object.keys(edges).forEach(k => {
            const pair = edges[k];
            const p = pair[0].p;
            const posAxis = order.find(a => p[a] !== 0);
            const ref = pair.slice().sort((a, b) => order.indexOf(COLOUR_AXIS[a.c]) - order.indexOf(COLOUR_AXIS[b.c]))[0];
            if (ref.n.findIndex(v => v !== 0) !== posAxis) n++;
        });
        return n;
    }

    /**
     * Read an EO line: normal moves with at most one bracketed part done on
     * the inverse. → { normal, inverse } or { error }.
     */
    function parseLine(line) {
        const parts = String(line || '').split(/[()]/);
        if (parts.length > 3) return { error: 'eo.oneInv' };
        const normal = (parts[0] + ' ' + (parts[2] || '')).trim();
        const inverse = (parts[1] || '').trim();
        try { Core.parse(normal); Core.parse(inverse); } catch (e) { return { error: 'eo.parse' }; }
        if (!normal && !inverse) return { error: 'eo.parse' };
        return { normal, inverse };
    }

    /** The axes on which `line` orients every edge of `scramble`. */
    function eoAxes(scramble, line) {
        const r = parseLine(line);
        if (r.error) return r;
        // Done on the inverse: the state to check is I' · scramble · N.
        const st = TR.scrambled(Core.invert(r.inverse || '') + ' ' + scramble + ' ' + r.normal);
        const len = Core.parse(r.normal).length + Core.parse(r.inverse).length;
        return { axes: AXES.filter(a => badEdges(st, a) === 0), len, r };
    }

    function mount(el) {
        const p = Object.assign({ mode: 'count', axis: 'FB', show: 'net', timer: false, minutes: 10 }, TR.load('eo', {}));
        const S = { scr: null, asked: [], answers: {}, hist: TR.load('eo_hist', []), shownAt: 0, total: 0, n: 0, ok: 0, last: null,
            write: { on: false, end: 0, found: [], msg: '', tick: 0 } };
        const save = () => TR.save('eo', p);

        function newScramble() {
            S.scr = TR.randomMoves(22);
            S.asked = p.axis === 'all' ? AXES.slice() : [p.axis];
            S.answers = {};
            S.shownAt = performance.now();
        }

        function render() {
            const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k, raw]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === v}">${esc(raw || t(k))}</button>`).join('')}</div>`;
            const opts = `<div class="tr-opts">
                <label class="tr-opt">${esc(t('eo.mode'))}${seg('mode', p.mode, [['count', 'eo.count'], ['write', 'eo.write']])}</label>
                ${p.mode === 'count' ? `<label class="tr-opt">${esc(t('eo.axis'))}${seg('axis', p.axis, [['FB', '', 'F/B'], ['UD', '', 'U/D'], ['RL', '', 'R/L'], ['all', 'eo.all']])}</label>` : ''}
                <label class="tr-opt">${esc(t('eo.show'))}${seg('show', p.show, [['net', 'eo.net'], ['none', 'eo.none']])}</label>
                ${p.mode === 'count' ? `<label class="tr-opt tr-check"><input type="checkbox" data-bool="timer"${p.timer ? ' checked' : ''}> ${esc(t('eo.timer'))}</label>`
                    : `<label class="tr-opt">${esc(t('eo.minutes'))}<input type="number" class="form-input" data-num="minutes" min="1" max="60" value="${p.minutes}"></label>`}
            </div>`;
            const pic = S.scr && p.show === 'net' ? TR.netSvg(TR.faces(TR.scrambled(S.scr)), S.scr) : '';
            el.innerHTML = opts + (p.mode === 'count' ? countHtml(pic) : writeHtml(pic));
            const inp = el.querySelector('[data-eoline]');
            if (inp && S.write.on) inp.focus();
        }

        function countHtml(pic) {
            const axis = S.asked.find(a => S.answers[a] === undefined);
            const pct = S.n ? (100 * S.ok / S.n).toFixed(1) : '0.0';
            const buttons = [0, 2, 4, 6, 8, 10, 12].map((v, i) => `<button type="button" class="btn btn-secondary" data-count="${v}"><kbd>${i}</kbd>${v}</button>`).join('');
            const hist = S.hist.slice(0, 30).map(h => `<tr><td>${esc(h.scr)}</td><td>${esc(LABEL[h.axis])}</td><td class="num">${h.you}</td><td class="num ${h.you === h.right ? 'tr-ok' : 'tr-bad'}">${h.right}</td></tr>`).join('');
            return `
                <div class="tr-layout">
                    <div class="tr-panel tr-center">
                        <p class="tr-score">${S.ok} / ${S.n} = ${pct}%${p.timer && S.n ? ` <span class="tr-muted">· ${esc(t('eo.avg', { s: (S.total / S.n / 1000).toFixed(2) }))}</span>` : ''}</p>
                        ${S.scr ? `<p class="tr-scramble">${esc(S.scr)}</p>${pic}
                            <p>${esc(t('eo.q', { axis: LABEL[axis] }))}</p>
                            <div class="tr-answers">${buttons}</div>
                            <p class="tr-muted">${esc(t('eo.keys'))}</p>` : `<button type="button" class="btn btn-primary" data-start="1">${esc(t('eo.start'))}</button>`}
                        ${S.last ? `<p class="${S.last.ok ? 'tr-ok' : 'tr-bad'}">${esc(S.last.ok ? t('eo.right', { n: S.last.right }) : t('eo.wrongWas', { n: S.last.right }))}</p>` : ''}
                        <p class="tr-muted">${esc(t('eo.legend'))}</p>
                    </div>
                    <aside class="tr-panel">
                        <div class="tr-head"><span>${esc(t('eo.history'))}</span>${S.hist.length ? `<button type="button" class="tr-chip" data-clear="1">${esc(t('eo.clear'))}</button>` : ''}</div>
                        <table class="tr-table"><thead><tr><th>Scramble</th><th>${esc(t('eo.axis'))}</th><th>${esc(t('eo.answer'))}</th><th>${esc(t('eo.correct'))}</th></tr></thead><tbody>${hist}</tbody></table>
                    </aside>
                </div>`;
        }

        function writeHtml(pic) {
            const W = S.write;
            const left = W.on ? Math.max(0, W.end - Date.now()) : p.minutes * 60000;
            const mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
            const list = W.found.map((f, i) => `<li><span>${esc(f.line)}</span> <b>${esc(f.axes.map(a => LABEL[a]).join(', '))} · ${f.len}</b></li>`).join('');
            return `
                <div class="tr-layout">
                    <div class="tr-panel tr-center">
                        <p class="tr-time" id="tr-eo-clock">${mm}:${String(ss).padStart(2, '0')}</p>
                        ${S.scr ? `<p class="tr-scramble">${esc(S.scr)}</p>${pic}` : ''}
                        ${W.on ? `<input type="text" class="form-input" data-eoline="1" placeholder="${esc(t('eo.input'))}" spellcheck="false" autocomplete="off" autocapitalize="off" style="width:100%;font-family:var(--vg-mono,monospace)">
                            <p class="tr-muted" aria-live="polite">${esc(W.msg)}</p>
                            <button type="button" class="btn btn-secondary" data-wstop="1">${esc(t('eo.stop'))}</button>`
                        : `<button type="button" class="btn btn-primary" data-wstart="1">${esc(t('eo.start'))}</button> ${W.msg ? `<p>${esc(W.msg)}</p>` : ''}`}
                    </div>
                    <aside class="tr-panel">
                        <div class="tr-head"><span>${esc(t('eo.found', { n: W.found.length }))}</span></div>
                        <ol class="tr-times">${list}</ol>
                    </aside>
                </div>`;
        }

        function answer(v) {
            if (!S.scr) return;
            const axis = S.asked.find(a => S.answers[a] === undefined);
            if (!axis) return;
            const right = badEdges(TR.scrambled(S.scr), axis);
            S.answers[axis] = v;
            const ok = v === right;
            S.n++; if (ok) S.ok++;
            S.last = { ok, right };
            S.hist.unshift({ scr: S.scr, axis, you: v, right });
            S.hist = S.hist.slice(0, 200);
            TR.save('eo_hist', S.hist);
            if (!S.asked.find(a => S.answers[a] === undefined)) { S.total += performance.now() - S.shownAt; newScramble(); }
            render();
        }

        function writeStart() {
            newScramble();
            S.write = { on: true, end: Date.now() + p.minutes * 60000, found: [], msg: '', tick: 0 };
            S.write.tick = setInterval(() => {
                const c = el.querySelector('#tr-eo-clock');
                if (Date.now() >= S.write.end) { writeStop(t('eo.timeUp')); return; }
                if (c) { const left = S.write.end - Date.now(); c.textContent = Math.floor(left / 60000) + ':' + String(Math.floor(left / 1000) % 60).padStart(2, '0'); }
            }, 250);
            render();
        }
        function writeStop(msg) { clearInterval(S.write.tick); S.write.on = false; S.write.msg = msg || ''; render(); }
        function submitLine(line) {
            const res = eoAxes(S.scr, line);
            if (res.error) S.write.msg = t(res.error);
            else if (!res.axes.length) S.write.msg = t('eo.badLine');
            else if (S.write.found.some(f => f.line.replace(/\s+/g, ' ') === line.trim().replace(/\s+/g, ' '))) S.write.msg = t('eo.dup');
            else { S.write.found.push({ line: line.trim(), axes: res.axes, len: res.len }); S.write.msg = t('eo.okLine', { axis: res.axes.map(a => LABEL[a]).join(', '), n: res.len }); }
            render();
        }

        el.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            const d = b.dataset;
            if (d.set) { if (S.write.on) writeStop(); p[d.set] = d.val; save(); if (d.set !== 'show' && p.mode === 'count' && S.scr) newScramble(); render(); }
            else if (d.start) { S.n = 0; S.ok = 0; S.total = 0; S.last = null; newScramble(); render(); }
            else if (d.count !== undefined) answer(+d.count);
            else if (d.clear) { S.hist = []; TR.save('eo_hist', []); render(); }
            else if (d.wstart) writeStart();
            else if (d.wstop) writeStop();
        });
        el.addEventListener('change', e => {
            const x = e.target;
            if (x.dataset.bool) p[x.dataset.bool] = x.checked;
            else if (x.dataset.num) p.minutes = Math.max(1, Math.min(60, parseInt(x.value, 10) || 10));
            else return;
            save(); render();
        });
        el.addEventListener('keydown', e => {
            if (e.target.dataset && e.target.dataset.eoline && e.key === 'Enter') { e.preventDefault(); const v = e.target.value; if (v.trim()) submitLine(v); }
        });
        const onKey = e => {
            if (!TR.visible(el) || p.mode !== 'count' || !S.scr || e.target.closest('input, textarea, select')) return;
            if (/^[0-6]$/.test(e.key)) { e.preventDefault(); answer(2 * +e.key); }
        };
        document.addEventListener('keydown', onKey);
        render();
        return {
            pause() { if (S.write.on) writeStop(); },
            leave() { clearInterval(S.write.tick); document.removeEventListener('keydown', onKey); },
        };
    }

    TR.register({ id: 'eo', cat: 'fmc', title: 'eo.title', desc: 'eo.desc', mount });
    TR.eo = { badEdges, parseLine, eoAxes, ORDER };
})(typeof window !== 'undefined' ? window : globalThis);
