/* ============================================================
   CubingHQ — Trainer: time attack
   ------------------------------------------------------------
   A row of case cards from one set, done one after the other on a
   single timer (do each case's inverse first, or run the algorithms
   from solved: what you time is your execution). Each card has a
   target time (the same for all, or its own); while the timer runs
   the card you should be on by the targets lights up, so you see if
   you are ahead or behind. Times are kept per list of cards; lists
   can be saved as presets.

   currentIndex and listKey are pure (scripts/test_trainers.js).
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR || !TR.algs) return;
    const { t, esc } = TR;

    TR.text({
        en: {
            'ta.title': 'Time attack', 'ta.desc': 'A row of cases on one timer, with a target per case lighting the one you should be on.',
            'ta.set': 'Set', 'ta.add': 'Add cases', 'ta.addAll': 'Add all', 'ta.clearCards': 'Remove all', 'ta.shuffle': 'Shuffle', 'ta.sort': 'Sort',
            'ta.target': 'Target per case (s)', 'ta.size': 'Card size', 'ta.small': 'Small', 'ta.medium': 'Medium', 'ta.large': 'Large',
            'ta.auf': 'Random AUF on each card', 'ta.empty': 'Add some cases to start.', 'ta.pad': 'Space or tap to start; any key or tap to stop.',
            'ta.total': '{n} cases · target {s}', 'ta.times': 'Times for this list', 'ta.clear': 'Clear', 'ta.dnf': 'DNF', 'ta.ok': 'OK',
            'ta.presets': 'Presets', 'ta.save': 'Save list as…', 'ta.name': 'Preset name', 'ta.up': 'Move up', 'ta.down': 'Move down', 'ta.remove': 'Remove',
            'ta.own': 'Own target (s)',
        },
        pt: {
            'ta.title': 'Contra-relógio', 'ta.desc': 'Uma fila de casos num só cronómetro, com um tempo alvo por caso que acende aquele em que devias estar.',
            'ta.set': 'Set', 'ta.add': 'Acrescentar casos', 'ta.addAll': 'Acrescentar todos', 'ta.clearCards': 'Tirar todos', 'ta.shuffle': 'Baralhar', 'ta.sort': 'Ordenar',
            'ta.target': 'Alvo por caso (s)', 'ta.size': 'Tamanho dos cartões', 'ta.small': 'Pequeno', 'ta.medium': 'Médio', 'ta.large': 'Grande',
            'ta.auf': 'AUF aleatório em cada cartão', 'ta.empty': 'Acrescenta alguns casos para começar.', 'ta.pad': 'Espaço ou toque para começar; qualquer tecla ou toque para parar.',
            'ta.total': '{n} casos · alvo {s}', 'ta.times': 'Tempos desta lista', 'ta.clear': 'Limpar', 'ta.dnf': 'DNF', 'ta.ok': 'OK',
            'ta.presets': 'Predefinições', 'ta.save': 'Guardar lista como…', 'ta.name': 'Nome da predefinição', 'ta.up': 'Subir', 'ta.down': 'Descer', 'ta.remove': 'Tirar',
            'ta.own': 'Alvo próprio (s)',
        },
        es: {
            'ta.title': 'Contrarreloj', 'ta.desc': 'Una fila de casos en un solo cronómetro, con un objetivo por caso que ilumina en el que deberías estar.',
            'ta.set': 'Set', 'ta.add': 'Añadir casos', 'ta.addAll': 'Añadir todos', 'ta.clearCards': 'Quitar todos', 'ta.shuffle': 'Barajar', 'ta.sort': 'Ordenar',
            'ta.target': 'Objetivo por caso (s)', 'ta.size': 'Tamaño de las tarjetas', 'ta.small': 'Pequeño', 'ta.medium': 'Mediano', 'ta.large': 'Grande',
            'ta.auf': 'AUF aleatorio en cada tarjeta', 'ta.empty': 'Añade algunos casos para empezar.', 'ta.pad': 'Espacio o toque para empezar; cualquier tecla o toque para parar.',
            'ta.total': '{n} casos · objetivo {s}', 'ta.times': 'Tiempos de esta lista', 'ta.clear': 'Borrar', 'ta.dnf': 'DNF', 'ta.ok': 'OK',
            'ta.presets': 'Preajustes', 'ta.save': 'Guardar lista como…', 'ta.name': 'Nombre del preajuste', 'ta.up': 'Subir', 'ta.down': 'Bajar', 'ta.remove': 'Quitar',
            'ta.own': 'Objetivo propio (s)',
        },
    });

    /** The card you should be on after `ms`, given each card's target (ms). */
    function currentIndex(targets, ms) {
        let acc = 0;
        for (let i = 0; i < targets.length; i++) { acc += targets[i]; if (ms < acc) return i; }
        return targets.length; // past the last target
    }
    /** A short key for a list of cards (times are kept per list). */
    function listKey(setId, names) {
        let h = 2166136261;
        const s = setId + '|' + names.join(',');
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(36);
    }

    function mount(el) {
        const A = typeof ALGORITHMS !== 'undefined' ? ALGORITHMS : root.ALGORITHMS; // eslint-disable-line no-undef
        const sets = TR.algs.refresh(TR.algs.buildSets(A));
        const p = Object.assign({ set: '3x3/PLL', target: 2, size: 'medium', auf: false, cards: {} }, TR.load('attack', {}));
        const save = () => TR.save('attack', p);
        const S = { phase: 'idle', t0: 0, raf: 0, aufs: [], cur: -1, timesAll: TR.load('attack_times', {}), open: {} };

        const set = () => sets.find(s => s.id === p.set) || sets[0];
        const cards = () => { const l = p.cards[set().id]; return Array.isArray(l) ? l.filter(c => set().cases.some(x => x.name === c.n)) : []; };
        const setCards = l => { p.cards[set().id] = l; save(); };
        const caseOf = n => set().cases.find(x => x.name === n);
        const targetsMs = () => cards().map(c => 1000 * (c.t > 0 ? c.t : p.target));
        const key = () => listKey(set().id, cards().map(c => c.n));
        const times = () => S.timesAll[key()] || [];
        const rollAufs = () => { S.aufs = cards().map(() => (p.auf ? Math.floor(Math.random() * 4) : 0)); };
        const AUF = ['', 'U', 'U2', "U'"];

        function render() {
            const st = set();
            const list = cards();
            const total = targetsMs().reduce((a, b) => a + b, 0);
            const inList = new Set(list.map(c => c.n));
            const presets = TR.load('attack_presets_' + st.id, {});
            const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === v}">${esc(t(k))}</button>`).join('')}</div>`;
            const w = { small: '96px', medium: '130px', large: '180px' }[p.size];
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('ta.set'))}<select class="form-input" data-pick="set">${sets.map(s => `<option value="${esc(s.id)}"${s.id === st.id ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
                    <label class="tr-opt">${esc(t('ta.target'))}<input type="number" class="form-input" data-num="target" min="0.3" max="60" step="0.1" value="${p.target}"></label>
                    <label class="tr-opt">${esc(t('ta.size'))}${seg('size', p.size, [['small', 'ta.small'], ['medium', 'ta.medium'], ['large', 'ta.large']])}</label>
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="auf"${p.auf ? ' checked' : ''}> ${esc(t('ta.auf'))}</label>
                </div>
                <details class="tr-panel tr-details" data-keepopen="add"${(S.open.add !== undefined ? S.open.add : !list.length) ? ' open' : ''}><summary>${esc(t('ta.add'))}</summary>
                    <div class="tr-strip"><button type="button" class="tr-chip" data-addall="1">${esc(t('ta.addAll'))}</button>
                        <button type="button" class="tr-chip" data-clearcards="1">${esc(t('ta.clearCards'))}</button>
                        <button type="button" class="tr-chip" data-shuffle="1">${esc(t('ta.shuffle'))}</button>
                        <button type="button" class="tr-chip" data-sortcards="1">${esc(t('ta.sort'))}</button></div>
                    <div class="tr-casechips" style="margin-top:8px">${st.cases.map(c => `<button type="button" class="tr-chip" data-toggle="${esc(c.name)}" aria-pressed="${inList.has(c.name)}">${esc(c.name)}</button>`).join('')}</div>
                    <p class="tr-label">${esc(t('ta.presets'))}</p>
                    <div class="tr-strip">${Object.keys(presets).map(n => `<button type="button" class="tr-chip" data-preset="${esc(n)}">${esc(n)}</button><button type="button" class="tr-chip" data-delpreset="${esc(n)}" aria-label="×">×</button>`).join('')}
                        <button type="button" class="tr-chip" data-savepreset="1">${esc(t('ta.save'))}</button></div>
                </details>
                ${list.length ? `<div class="tr-layout" style="margin-top:14px"><div class="tr-panel tr-center">
                    <p class="tr-muted">${esc(t('ta.total', { n: list.length, s: TR.fmt(total) }))}</p>
                    <button type="button" class="tr-clock" data-pad="1"><span class="tr-time" id="tr-ta-time">${S.phase === 'idle' && times().length ? (times()[0].dnf ? 'DNF' : TR.fmt(times()[0].ms)) : '0.00'}</span></button>
                    <p class="tr-muted">${esc(t('ta.pad'))}</p>
                    ${times().length ? `<div class="tr-strip"><button type="button" class="tr-chip" data-dnf="1">${esc(times()[0].dnf ? t('ta.ok') : t('ta.dnf'))}</button></div>` : ''}
                </div>
                <aside class="tr-panel"><div class="tr-head"><span>${esc(t('ta.times'))}</span>${times().length ? `<button type="button" class="tr-chip" data-clear="1">${esc(t('ta.clear'))}</button>` : ''}</div>
                    ${TR.statsHtml(times())}
                    <ol class="tr-times">${times().slice(0, 30).map(x => `<li>${x.dnf ? 'DNF' : TR.fmt(x.ms)}</li>`).join('')}</ol></aside></div>
                <div class="tr-cards" style="--tr-card-w:${w}">${list.map((c, i) => {
                    const cs = caseOf(c.n);
                    const q = S.aufs[i] || 0;
                    return `<div class="tr-cardc" data-card="${i}">
                        ${TR.algs.picture(st, cs, q)}
                        <b>${q ? `<span class="tr-muted">${AUF[(4 - q) % 4]}</span> ` : ''}${esc(c.n)}</b>
                        <div class="tr-card-tools">
                            <button type="button" class="tr-chip" data-up="${i}" aria-label="${esc(t('ta.up'))}"${i === 0 ? ' disabled' : ''}>↑</button>
                            <button type="button" class="tr-chip" data-down="${i}" aria-label="${esc(t('ta.down'))}"${i === list.length - 1 ? ' disabled' : ''}>↓</button>
                            <button type="button" class="tr-chip" data-remove="${i}" aria-label="${esc(t('ta.remove'))}">×</button>
                        </div>
                        <input type="number" class="form-input" data-own="${i}" min="0" max="60" step="0.1" value="${c.t > 0 ? c.t : ''}" placeholder="${p.target}" title="${esc(t('ta.own'))}" aria-label="${esc(t('ta.own'))}">
                    </div>`;
                }).join('')}</div>` : `<p class="tr-panel" style="margin-top:14px">${esc(t('ta.empty'))}</p>`}`;
        }

        function light(ms) {
            const i = currentIndex(targetsMs(), ms);
            if (i === S.cur) return;
            S.cur = i;
            el.querySelectorAll('.tr-cardc').forEach(c => { const k = +c.dataset.card; c.classList.toggle('is-now', k === i); c.classList.toggle('is-past', k < i); });
        }
        function tick() {
            if (S.phase !== 'run') return;
            const ms = performance.now() - S.t0;
            const e = el.querySelector('#tr-ta-time'); if (e) e.textContent = TR.fmt(ms);
            light(ms);
            S.raf = requestAnimationFrame(tick);
        }
        function start() { if (!cards().length) return; S.phase = 'run'; S.cur = -1; S.t0 = performance.now(); S.raf = requestAnimationFrame(tick); }
        function stop() {
            if (S.phase !== 'run') return;
            cancelAnimationFrame(S.raf); S.phase = 'idle';
            const k = key();
            S.timesAll[k] = [{ ms: performance.now() - S.t0, dnf: false }].concat(S.timesAll[k] || []).slice(0, 300);
            TR.save('attack_times', S.timesAll);
            rollAufs(); render();
        }
        const saveTimes = () => TR.save('attack_times', S.timesAll);

        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            const d = b.dataset;
            if (d.pad) { e.preventDefault(); if (S.phase === 'run') stop(); else start(); return; }
            if (S.phase === 'run') return;
            const list = cards();
            if (d.set) { p[d.set] = d.val; save(); }
            else if (d.toggle) { const i = list.findIndex(c => c.n === d.toggle); if (i >= 0) list.splice(i, 1); else list.push({ n: d.toggle, t: 0 }); setCards(list); rollAufs(); }
            else if (d.addall) { const have = new Set(list.map(c => c.n)); set().cases.forEach(c => { if (!have.has(c.name)) list.push({ n: c.name, t: 0 }); }); setCards(list); rollAufs(); }
            else if (d.clearcards) { setCards([]); rollAufs(); }
            else if (d.shuffle) { setCards(TR.shuffle(list)); rollAufs(); }
            else if (d.sortcards) { const order = set().cases.map(c => c.name); setCards(list.sort((a, b2) => order.indexOf(a.n) - order.indexOf(b2.n))); rollAufs(); }
            else if (d.up !== undefined) { const i = +d.up; if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; setCards(list); rollAufs(); } }
            else if (d.down !== undefined) { const i = +d.down; if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; setCards(list); rollAufs(); } }
            else if (d.remove !== undefined) { list.splice(+d.remove, 1); setCards(list); rollAufs(); }
            else if (d.dnf) { const x = times(); if (x.length) { x[0].dnf = !x[0].dnf; saveTimes(); } }
            else if (d.clear) { delete S.timesAll[key()]; saveTimes(); }
            else if (d.savepreset) {
                const name = (root.prompt ? root.prompt(t('ta.name')) : '') || '';
                if (!name.trim()) return;
                const pr = TR.load('attack_presets_' + set().id, {}); pr[name.trim().slice(0, 40)] = list;
                TR.save('attack_presets_' + set().id, pr);
            }
            else if (d.preset) { const pr = TR.load('attack_presets_' + set().id, {}); if (pr[d.preset]) { setCards(pr[d.preset]); rollAufs(); } }
            else if (d.delpreset) { const pr = TR.load('attack_presets_' + set().id, {}); delete pr[d.delpreset]; TR.save('attack_presets_' + set().id, pr); }
            else return;
            render();
        });
        el.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.keepopen; if (k) S.open[k] = e.target.open; }, true);
        el.addEventListener('change', e => {
            const x = e.target, d = x.dataset;
            if (d.pick === 'set') { p.set = x.value; save(); rollAufs(); }
            else if (d.bool) { p.auf = x.checked; save(); rollAufs(); }
            else if (d.num) { p.target = Math.max(0.3, Math.min(60, parseFloat(x.value) || 2)); save(); }
            else if (d.own !== undefined) { const l = cards(); const v = parseFloat(x.value); if (l[+d.own]) { l[+d.own].t = v > 0 ? Math.min(60, v) : 0; setCards(l); } }
            else return;
            render();
        });
        const onKey = e => {
            if (!TR.visible(el) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
            if (S.phase === 'run') { e.preventDefault(); stop(); return; }
            if (e.key === ' ' && !e.repeat && cards().length) { e.preventDefault(); start(); }
        };
        document.addEventListener('keydown', onKey);
        rollAufs(); render();
        const halt = () => { cancelAnimationFrame(S.raf); S.phase = 'idle'; };
        return { pause: halt, leave() { halt(); document.removeEventListener('keydown', onKey); } };
    }

    TR.register({ id: 'attack', cat: 'execution', title: 'ta.title', desc: 'ta.desc', mount });
    TR.attack = { currentIndex, listKey };
})(typeof window !== 'undefined' ? window : globalThis);
