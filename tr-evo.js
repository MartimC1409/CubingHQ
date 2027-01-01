/* ============================================================
   CubingHQ — how you are doing: weekly diagnosis, today's plan, goal
   ------------------------------------------------------------
   Three pages over the times the timer already keeps in this browser
   (3x3, every session together). Nothing is sent anywhere.

     - Week: the last seven days against the seven before, and which
       CFOP phase is taking more than its share, with what to train.
       Phases come from the timer's "Phases" button or a smart cube.
     - Plan: 15, 30 or 60 minutes split over warming up, the weakest
       phase, algorithms, look-ahead and timed solves, to tick off.
     - Goal: when an average would be reached. Times fall with practice
       along a power law (fast at first, then slower), so the line is
       fitted on log(time) against log(solves done) and turned into a
       date with how much the visitor has been solving lately. With too
       little data, or no improvement, it says so instead of guessing.

   The arithmetic is checked by scripts/test_new_features.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    if (!TR) return;
    const { t, esc } = TR;
    const DAY = 86400000;

    TR.text({
        en: {
            'evo.week.title': 'Weekly diagnosis', 'evo.week.desc': 'Your last seven days, your weakest phase and what to train for it.',
            'evo.plan.title': 'Today\'s training', 'evo.plan.desc': '15, 30 or 60 minutes, made from your times and your goal.',
            'evo.goal.title': 'When will I get there?', 'evo.goal.desc': 'Pick an average and see when you reach it at your pace.',
            'evo.cross': 'Cross', 'evo.f2l': 'F2L', 'evo.oll': 'OLL', 'evo.pll': 'PLL',
            'evo.none': 'No 3x3 solves in the last seven days. Do some on the timer and come back.', 'evo.timer': 'Open the timer',
            'evo.solves': 'Solves', 'evo.avg': 'Average', 'evo.best': 'Best', 'evo.vs': '{d} s vs last week', 'evo.vsN': '{d} vs last week', 'evo.dnf': 'DNF',
            'evo.phases': 'Where your time goes', 'evo.phasesN': 'Average of {n} solves with phases. The mark is the usual share for your average.', 'evo.weak': 'Weakest phase: {p}', 'evo.weakTxt': 'It takes {a} s of your {b} s: about {x} s more than usual at your level.', 'evo.even': 'No phase stands out: your time is well spread.',
            'evo.nophases': 'To know your weakest phase, turn on "Phases" on the timer (Space at the end of each phase) or use a smart cube. {n} of the 5 solves needed so far.',
            'evo.do': 'Train this', 'evo.slow': 'Your slowest cases', 'evo.spread': 'Your times vary a lot ({x}%). Slow, steady solves help more than fast ones right now.',
            'evo.min': '{n} min', 'evo.blocks.warm': 'Warm up: {n} solves without looking at the time', 'evo.blocks.algs': 'Algorithms into your hands', 'evo.blocks.look': 'F2L on the beat', 'evo.blocks.solve': '{n} timed solves, as an average',
            'evo.blocks.cross': 'Plan the whole cross in inspection', 'evo.blocks.xcross': 'Cross and first pair in inspection', 'evo.blocks.f2l': 'F2L cases: the ones you know least', 'evo.blocks.oll': 'OLL in your hands', 'evo.blocks.pll': 'PLL in your hands',
            'evo.open': 'Open', 'evo.done': '{a} of {b} min done', 'evo.all': 'Done for today. See you tomorrow.', 'evo.why': 'Focus: {p}, your weakest phase this week.', 'evo.why0': 'No phase times yet, so the plan covers a bit of everything.', 'evo.focusgoal': 'Goal: sub-{g}.',
            'evo.target': 'Average I want (seconds)', 'evo.g.need': 'I need at least 50 solves on 10 different days to see how you are improving. So far: {n} solves, {d} days.',
            'evo.g.there': 'You already average {a} s: pick a harder goal.', 'evo.g.flat': 'Your average has not been going down lately, so there is no honest date to give. Look at the weekly diagnosis and try again in a couple of weeks.', 'evo.g.idle': 'You have not solved in the last four weeks: with no practice there is no date.',
            'evo.g.far': 'At this pace it takes more than three years. An intermediate goal: sub-{m}.', 'evo.g.date': 'At this pace you are sub-{g} in {d}.', 'evo.g.range': 'Between {a} and {b}, most likely. {n} more solves at {r} a day.', 'evo.g.range2': '{n} more solves at {r} a day.', 'evo.g.now': 'Now: {a} s', 'evo.g.goal': 'Goal: {g} s', 'evo.g.chart': 'Average per day, and where the line goes', 'evo.g.table': 'See the numbers', 'evo.g.day': 'Day',
        },
        pt: {
            'evo.week.title': 'Diagnóstico semanal', 'evo.week.desc': 'Os teus últimos sete dias, a tua fase mais fraca e o que treinar.',
            'evo.plan.title': 'Treino de hoje', 'evo.plan.desc': '15, 30 ou 60 minutos, feitos a partir dos teus tempos e do teu objetivo.',
            'evo.goal.title': 'Quando é que lá chego?', 'evo.goal.desc': 'Escolhe uma média e vê quando a atinges ao teu ritmo.',
            'evo.cross': 'Cruz', 'evo.f2l': 'F2L', 'evo.oll': 'OLL', 'evo.pll': 'PLL',
            'evo.none': 'Não há resoluções de 3x3 nos últimos sete dias. Faz algumas no cronómetro e volta cá.', 'evo.timer': 'Abrir o cronómetro',
            'evo.solves': 'Resoluções', 'evo.avg': 'Média', 'evo.best': 'Melhor', 'evo.vs': '{d} s face à semana passada', 'evo.vsN': '{d} face à semana passada', 'evo.dnf': 'DNF',
            'evo.phases': 'Para onde vai o teu tempo', 'evo.phasesN': 'Média de {n} resoluções com fases. A marca é a parte habitual para a tua média.', 'evo.weak': 'Fase mais fraca: {p}', 'evo.weakTxt': 'Leva {a} s dos teus {b} s: cerca de {x} s a mais do que é habitual no teu nível.', 'evo.even': 'Nenhuma fase se destaca: o teu tempo está bem distribuído.',
            'evo.nophases': 'Para saber a tua fase mais fraca, liga "Fases" no cronómetro (Espaço no fim de cada fase) ou usa um cubo inteligente. Tens {n} das 5 resoluções precisas.',
            'evo.do': 'Treinar isto', 'evo.slow': 'Os teus casos mais lentos', 'evo.spread': 'Os teus tempos variam muito ({x}%). Agora, resoluções lentas e regulares ajudam mais do que rápidas.',
            'evo.min': '{n} min', 'evo.blocks.warm': 'Aquecer: {n} resoluções sem olhar para o tempo', 'evo.blocks.algs': 'Algoritmos para as mãos', 'evo.blocks.look': 'F2L ao ritmo do metrónomo', 'evo.blocks.solve': '{n} resoluções a contar, como numa média',
            'evo.blocks.cross': 'Planear a cruz toda na inspeção', 'evo.blocks.xcross': 'Cruz e primeiro par na inspeção', 'evo.blocks.f2l': 'Casos de F2L: os que sabes menos', 'evo.blocks.oll': 'OLL para as mãos', 'evo.blocks.pll': 'PLL para as mãos',
            'evo.open': 'Abrir', 'evo.done': '{a} de {b} min feitos', 'evo.all': 'Feito por hoje. Até amanhã.', 'evo.why': 'Foco: {p}, a tua fase mais fraca esta semana.', 'evo.why0': 'Ainda não há tempos por fase, por isso o plano tem um pouco de tudo.', 'evo.focusgoal': 'Objetivo: sub-{g}.',
            'evo.target': 'Média que quero (segundos)', 'evo.g.need': 'Preciso de pelo menos 50 resoluções em 10 dias diferentes para ver como estás a melhorar. Até agora: {n} resoluções, {d} dias.',
            'evo.g.there': 'Já fazes média de {a} s: escolhe um objetivo mais difícil.', 'evo.g.flat': 'A tua média não tem descido, por isso não há uma data honesta para te dar. Vê o diagnóstico semanal e volta daqui a umas semanas.', 'evo.g.idle': 'Não resolveste nas últimas quatro semanas: sem treino não há data.',
            'evo.g.far': 'A este ritmo demora mais de três anos. Um objetivo intermédio: sub-{m}.', 'evo.g.date': 'A este ritmo, chegas a sub-{g} em {d}.', 'evo.g.range': 'O mais provável é entre {a} e {b}. Faltam {n} resoluções, a {r} por dia.', 'evo.g.range2': 'Faltam {n} resoluções, a {r} por dia.', 'evo.g.now': 'Agora: {a} s', 'evo.g.goal': 'Objetivo: {g} s', 'evo.g.chart': 'Média por dia, e para onde vai a linha', 'evo.g.table': 'Ver os números', 'evo.g.day': 'Dia',
        },
        es: {
            'evo.week.title': 'Diagnóstico semanal', 'evo.week.desc': 'Tus últimos siete días, tu fase más floja y qué entrenar.',
            'evo.plan.title': 'Entrenamiento de hoy', 'evo.plan.desc': '15, 30 o 60 minutos, hechos a partir de tus tiempos y tu objetivo.',
            'evo.goal.title': '¿Cuándo llegaré?', 'evo.goal.desc': 'Elige una media y mira cuándo la alcanzas a tu ritmo.',
            'evo.cross': 'Cruz', 'evo.f2l': 'F2L', 'evo.oll': 'OLL', 'evo.pll': 'PLL',
            'evo.none': 'No hay resoluciones de 3x3 en los últimos siete días. Haz algunas en el cronómetro y vuelve.', 'evo.timer': 'Abrir el cronómetro',
            'evo.solves': 'Resoluciones', 'evo.avg': 'Media', 'evo.best': 'Mejor', 'evo.vs': '{d} s frente a la semana pasada', 'evo.vsN': '{d} frente a la semana pasada', 'evo.dnf': 'DNF',
            'evo.phases': 'En qué se va tu tiempo', 'evo.phasesN': 'Media de {n} resoluciones con fases. La marca es la parte habitual para tu media.', 'evo.weak': 'Fase más floja: {p}', 'evo.weakTxt': 'Se lleva {a} s de tus {b} s: unos {x} s más de lo habitual en tu nivel.', 'evo.even': 'Ninguna fase destaca: tu tiempo está bien repartido.',
            'evo.nophases': 'Para saber tu fase más floja, activa "Fases" en el cronómetro (Espacio al final de cada fase) o usa un cubo inteligente. Llevas {n} de las 5 resoluciones necesarias.',
            'evo.do': 'Entrenar esto', 'evo.slow': 'Tus casos más lentos', 'evo.spread': 'Tus tiempos varían mucho ({x}%). Ahora ayudan más las resoluciones lentas y regulares que las rápidas.',
            'evo.min': '{n} min', 'evo.blocks.warm': 'Calentar: {n} resoluciones sin mirar el tiempo', 'evo.blocks.algs': 'Algoritmos a las manos', 'evo.blocks.look': 'F2L al ritmo del metrónomo', 'evo.blocks.solve': '{n} resoluciones que cuentan, como en una media',
            'evo.blocks.cross': 'Planear toda la cruz en la inspección', 'evo.blocks.xcross': 'Cruz y primer par en la inspección', 'evo.blocks.f2l': 'Casos de F2L: los que menos sabes', 'evo.blocks.oll': 'OLL a las manos', 'evo.blocks.pll': 'PLL a las manos',
            'evo.open': 'Abrir', 'evo.done': '{a} de {b} min hechos', 'evo.all': 'Hecho por hoy. Hasta mañana.', 'evo.why': 'Foco: {p}, tu fase más floja esta semana.', 'evo.why0': 'Aún no hay tiempos por fase, así que el plan tiene un poco de todo.', 'evo.focusgoal': 'Objetivo: sub-{g}.',
            'evo.target': 'Media que quiero (segundos)', 'evo.g.need': 'Necesito al menos 50 resoluciones en 10 días distintos para ver cómo mejoras. Hasta ahora: {n} resoluciones, {d} días.',
            'evo.g.there': 'Ya haces una media de {a} s: elige un objetivo más difícil.', 'evo.g.flat': 'Tu media no ha bajado últimamente, así que no hay una fecha honesta que darte. Mira el diagnóstico semanal y vuelve en unas semanas.', 'evo.g.idle': 'No has resuelto en las últimas cuatro semanas: sin práctica no hay fecha.',
            'evo.g.far': 'A este ritmo tarda más de tres años. Un objetivo intermedio: sub-{m}.', 'evo.g.date': 'A este ritmo, llegas a sub-{g} en {d}.', 'evo.g.range': 'Lo más probable es entre {a} y {b}. Faltan {n} resoluciones, a {r} al día.', 'evo.g.range2': 'Faltan {n} resoluciones, a {r} al día.', 'evo.g.now': 'Ahora: {a} s', 'evo.g.goal': 'Objetivo: {g} s', 'evo.g.chart': 'Media por día, y hacia dónde va la línea', 'evo.g.table': 'Ver los números', 'evo.g.day': 'Día',
        },
    });

    // ---- the arithmetic -------------------------------------------------------------------
    const PH = ['cross', 'f2l', 'oll', 'pll'];
    const eff = s => (s.penalty === 'DNF' ? Infinity : s.time + (s.penalty === '+2' ? 2000 : 0));
    /** Every 3x3 solve of the timer's data, oldest first. */
    function solvesOf(sessions) {
        const out = [];
        Object.values(sessions || {}).forEach(x => (x && Array.isArray(x.solves) ? x.solves : []).forEach(s => {
            if ((s.event || x.event) === '333' && s.time > 0 && s.timestamp > 0) out.push(s);
        }));
        return out.sort((a, b) => a.timestamp - b.timestamp);
    }
    function summary(list) {
        const ok = list.map(eff).filter(isFinite);
        return { n: list.length, dnf: list.length - ok.length, avg: TR.mean(ok), best: TR.best(ok), sd: TR.sd(ok) };
    }
    // The usual share of each phase, by average: rules of thumb for CFOP, where the
    // last layer weighs more while it is done in two looks.
    const SHARES = [[12000, [.13, .52, .15, .20]], [20000, [.13, .52, .16, .19]], [30000, [.14, .51, .17, .18]], [60000, [.15, .50, .18, .17]]];
    function usualShare(avg) { return (SHARES.find(x => avg <= x[0]) || SHARES[SHARES.length - 1])[1]; }
    /** Which phase takes more than its share? list: solves with phases. */
    function phases(list) {
        const w = list.filter(s => Array.isArray(s.phases) && s.phases.length === 4 && s.penalty !== 'DNF');
        if (!w.length) return { n: 0 };
        const ms = PH.map((_, i) => TR.mean(w.map(s => s.phases[i])));
        const total = ms.reduce((a, b) => a + b, 0), usual = usualShare(total);
        const extra = ms.map((m, i) => m - usual[i] * total);
        // Against its own usual time, so a slow OLL is not hidden behind the size of F2L.
        const ratio = ms.map((m, i) => m / (usual[i] * total));
        const top = ratio.indexOf(Math.max(...ratio));
        return { n: w.length, ms, total, usual, extra, weak: w.length >= 5 && ratio[top] >= 1.08 ? top : -1 };
    }
    function week(all, now) {
        const cur = all.filter(s => s.timestamp > now - 7 * DAY && s.timestamp <= now), prev = all.filter(s => s.timestamp > now - 14 * DAY && s.timestamp <= now - 7 * DAY);
        return { cur: summary(cur), prev: summary(prev), phases: phases(cur) };
    }

    // What to open for each phase, in the trainers.
    const DRILL = { cross: 'cross', f2l: 'algs:3x3/F2L', oll: 'muscle:3x3/OLL', pll: 'muscle:3x3/PLL' };
    /** Today's blocks: { k (text), n, min, open } adding up to `minutes`. weak: 0-3 or -1. */
    function plan(minutes, weak, avg) {
        const a = (avg || 30000) / 1000;
        const perSolve = Math.max(0.5, (a + 25) / 60);      // solving, scrambling, breathing
        const share = { 15: [.15, .4, .15, 0, .3], 30: [.12, .33, .17, .13, .25], 60: [.1, .3, .2, .15, .25] }[minutes];
        const mins = share.map(x => Math.round(x * minutes));
        mins[4] += minutes - mins.reduce((x, y) => x + y, 0);
        const focus = weak >= 0 ? PH[weak] : 'cross';
        const second = weak >= 2 ? 'f2l' : 'pll';
        const xc = focus === 'cross' && a < 20;
        return [
            { k: 'warm', n: Math.max(2, Math.round(mins[0] / perSolve)), min: mins[0], open: 'timer' },
            { k: xc ? 'xcross' : focus, min: mins[1], open: xc ? 'xcross' : DRILL[focus] },
            { k: second, min: mins[2], open: DRILL[second] },
            { k: 'look', min: mins[3], open: 'metro' },
            { k: 'solve', n: Math.max(5, Math.round(mins[4] / perSolve)), min: mins[4], open: 'timer' },
        ].filter(b => b.min > 0);
    }

    const dayOf = now => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
    const minutesDone = p => p.blocks.reduce((s, b, i) => s + ((p.done || []).includes(i) ? b.min : 0), 0);
    /** How far the saved plan is, in minutes: { done, of }; null when it is not today's. */
    function planToday(p, now) {
        if (!p || p.day !== dayOf(now) || !Array.isArray(p.blocks)) return null;
        return { done: minutesDone(p), of: p.min };
    }

    /** One point per day solved: { d (day start), n (solves up to then), avg }. */
    function byDay(all) {
        const m = new Map();
        let n = 0;
        all.forEach(s => {
            n++;
            const d = new Date(s.timestamp); d.setHours(0, 0, 0, 0);
            const k = d.getTime(); if (!m.has(k)) m.set(k, { d: k, n, ts: [] });
            const e = m.get(k); e.n = n; if (isFinite(eff(s))) e.ts.push(eff(s));
        });
        return [...m.values()].filter(e => e.ts.length).map(e => ({ d: e.d, n: e.n, c: e.ts.length, avg: TR.mean(e.ts) }));
    }
    /**
     * When is an average of `target` ms reached?
     * → { kind: 'need' | 'there' | 'idle' | 'flat' | 'far' | 'date', now, ... }
     */
    function forecast(all, target, now) {
        const days = byDay(all);
        const recent = all.slice(-100).map(eff).filter(isFinite);
        const base = { days, solves: all.length, now: TR.mean(recent) };
        if (all.length < 50 || days.length < 10) return Object.assign(base, { kind: 'need' });
        if (base.now <= target) return Object.assign(base, { kind: 'there' });
        const rate = all.filter(s => s.timestamp > now - 28 * DAY && s.timestamp <= now).length / 28;
        if (!rate) return Object.assign(base, { kind: 'idle' });
        // log(avg) = a + b·log(n), each day weighing as many solves as it had.
        const X = days.map(e => Math.log(e.n)), Y = days.map(e => Math.log(e.avg)), W = days.map(e => e.c);
        const sw = W.reduce((p, q) => p + q, 0);
        const mx = X.reduce((s, x, i) => s + W[i] * x, 0) / sw, my = Y.reduce((s, y, i) => s + W[i] * y, 0) / sw;
        const sxx = X.reduce((s, x, i) => s + W[i] * (x - mx) ** 2, 0), sxy = X.reduce((s, x, i) => s + W[i] * (x - mx) * (Y[i] - my), 0);
        const b = sxx ? sxy / sxx : 0;
        const res = Y.map((y, i) => y - my - b * (X[i] - mx));
        const se = sxx ? Math.sqrt(res.reduce((s, r, i) => s + W[i] * r * r, 0) / (days.length - 2) / sxx) : Infinity;
        // From where they are now, down the slope: n·(now/target)^(1/-b).
        const N = all.length;
        const at = slope => (slope < 0 ? N * (Math.pow(base.now / target, -1 / slope) - 1) : Infinity);
        const fit = Object.assign(base, { b, se, rate, N });
        if (!(b < -0.005) || b + se >= 0) return Object.assign(fit, { kind: 'flat' });
        const more = at(b), date = now + more / rate * DAY;
        if (more / rate > 3 * 365) {
            const inYear = base.now * Math.pow((N + rate * 180) / N, b);
            return Object.assign(fit, { kind: 'far', mid: Math.max(Math.ceil(target / 1000), Math.ceil(inYear / 1000)) });
        }
        return Object.assign(fit, { kind: 'date', more: Math.ceil(more), date, early: now + at(b - se) / rate * DAY, late: now + at(b + se) / rate * DAY });
    }
    TR.evo = { solvesOf, summary, phases, week, plan, planToday, forecast, byDay, usualShare };
    if (typeof module !== 'undefined' && module.exports) module.exports = TR.evo;

    // ---- the pages --------------------------------------------------------------------------
    function data() {
        const TM = root.TimerModule;
        if (TM && TM.state && TM.state.loaded) return solvesOf(TM.state.sessions);
        try { return solvesOf((JSON.parse(localStorage.getItem('cstimer_data_v2') || 'null') || {}).sessions); } catch (e) { return []; }
    }
    const s1 = ms => (ms === null || !isFinite(ms) ? '—' : (ms / 1000).toFixed(2));
    const locale = () => (root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : document.documentElement.lang || 'en');
    function go(where) {
        if (where === 'timer') { location.href = 'timer.html'; return; }
        const [id, set] = where.split(':');
        if (set) {
            const k = id === 'algs' ? 'algs' : 'muscle';
            TR.save(k, Object.assign({}, TR.load(k, {}), { set }));
        }
        if (root.TRHub) root.TRHub.openTrainer(id);
    }
    const onGo = el => el.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
    const empty = () => `<div class="tr-panel tr-center"><p>${esc(t('evo.none'))}</p><button type="button" class="btn btn-primary" data-go="timer">${esc(t('evo.timer'))}</button></div>`;

    function phaseBars(P) {
        const max = Math.max(...P.ms, ...P.usual.map(u => u * P.total));
        return `<div class="evo-bars">${PH.map((k, i) => `<div class="evo-bar${i === P.weak ? ' is-weak' : ''}" title="${esc(t('evo.' + k))}: ${s1(P.ms[i])} s (${Math.round(100 * P.ms[i] / P.total)}%)">
            <span>${esc(t('evo.' + k))}</span><div class="evo-track"><i style="width:${(100 * P.ms[i] / max).toFixed(1)}%"></i><em style="left:${(100 * P.usual[i] * P.total / max).toFixed(1)}%"></em></div><b>${s1(P.ms[i])}</b></div>`).join('')}</div>`;
    }
    function mountWeek(el) {
        const w = week(data(), Date.now()), P = w.phases;
        onGo(el);
        if (!w.cur.n) { el.innerHTML = empty(); return {}; }
        const diff = (a, b, d) => (a === null || b === null ? '' : (a - b > 0 ? '+' : '−') + Math.abs(a - b).toFixed(d));
        const tile = (label, val, sub, good) => `<div class="evo-tile"><span>${esc(label)}</span><b>${esc(val)}</b>${sub ? `<small class="${good === null ? '' : good ? 'tr-ok' : 'tr-warn'}">${good === null ? '' : good ? '▼ ' : '▲ '}${esc(sub)}</small>` : ''}</div>`;
        const dAvg = w.prev.avg && w.cur.avg ? diff(w.cur.avg / 1000, w.prev.avg / 1000, 2) : '';
        const slow = slowCases();
        const spread = w.cur.sd && w.cur.n >= 12 ? Math.round(100 * w.cur.sd / w.cur.avg) : 0;
        el.innerHTML = `<div class="evo-tiles">
                ${tile(t('evo.avg'), s1(w.cur.avg), dAvg && t('evo.vs', { d: dAvg }), dAvg ? w.cur.avg <= w.prev.avg : null)}
                ${tile(t('evo.best'), s1(w.cur.best), '', null)}
                ${tile(t('evo.solves'), String(w.cur.n), w.prev.n && w.prev.n !== w.cur.n ? t('evo.vsN', { d: diff(w.cur.n, w.prev.n, 0) }) : '', null)}
                ${tile(t('evo.dnf'), String(w.cur.dnf), '', null)}</div>
            ${P.n >= 5 ? `<section class="tr-panel"><h2 class="evo-h">${esc(P.weak >= 0 ? t('evo.weak', { p: t('evo.' + PH[P.weak]) }) : t('evo.even'))}</h2>
                ${P.weak >= 0 ? `<p>${esc(t('evo.weakTxt', { a: s1(P.ms[P.weak]), b: s1(P.total), x: (P.extra[P.weak] / 1000).toFixed(1) }))}</p>` : ''}
                <p class="tr-label">${esc(t('evo.phases'))}</p>${phaseBars(P)}<p class="tr-muted">${esc(t('evo.phasesN', { n: P.n }))}</p>
                ${P.weak >= 0 ? `<button type="button" class="btn btn-primary" data-go="${DRILL[PH[P.weak]]}">${esc(t('evo.do'))}</button>` : ''}</section>`
                : `<section class="tr-panel"><p>${esc(t('evo.nophases', { n: P.n }))}</p><button type="button" class="btn btn-primary" data-go="timer">${esc(t('evo.timer'))}</button></section>`}
            ${spread >= 18 ? `<p class="tr-panel">${esc(t('evo.spread', { x: spread }))}</p>` : ''}
            ${slow.length ? `<section class="tr-panel"><p class="tr-label">${esc(t('evo.slow'))}</p><table class="tr-table"><tbody>${slow.map(c => `<tr><td>${esc(c.name)}</td><td class="num">${s1(c.avg)}</td></tr>`).join('')}</tbody></table></section>` : ''}`;
        return {};
    }
    /** The five slowest OLL/PLL cases, from the trainers' times. */
    function slowCases() {
        const A = typeof ALGORITHMS !== 'undefined' ? ALGORITHMS['3x3'] : null, Prog = root.AlgProgress; // eslint-disable-line no-undef
        if (!A || !Prog) return [];
        return ['OLL', 'PLL'].flatMap(s => (Array.isArray(A[s]) ? A[s] : []).map(c => ({ name: /^(OLL|PLL)/.test(c.name) ? c.name : s + ' ' + c.name, st: Prog.stats(Prog.key('3x3', s, c.name)) })))
            .filter(c => c.st.count >= 3 && c.st.average).map(c => ({ name: c.name, avg: c.st.average })).sort((a, b) => b.avg - a.avg).slice(0, 5);
    }

    function mountPlan(el) {
        const p = Object.assign({ min: 30 }, TR.load('plan', {}));
        const today = () => dayOf(Date.now());
        function render() {
            const all = data(), w = week(all, Date.now()), weak = w.phases.n >= 5 ? w.phases.weak : -1;
            const avg = w.cur.avg || summary(all.slice(-100)).avg;
            // Today's plan stays put once it is made, whatever the solves of today say.
            if (p.day !== today() || !p.blocks || p.for !== p.min) { p.day = today(); p.for = p.min; p.blocks = plan(p.min, weak, avg); p.weak = weak; p.done = []; TR.save('plan', p); }
            const goal = TR.load('goal', null);
            const doneMin = minutesDone(p);
            el.innerHTML = `<div class="tr-seg">${[15, 30, 60].map(m => `<button type="button" class="tr-chip" data-min="${m}" aria-pressed="${m === p.min}">${esc(t('evo.min', { n: m }))}</button>`).join('')}</div>
                <p>${esc(p.weak >= 0 ? t('evo.why', { p: t('evo.' + PH[p.weak]) }) : t('evo.why0'))}${goal ? ' ' + esc(t('evo.focusgoal', { g: goal })) : ''}</p>
                <div class="tr-progress"><i style="width:${100 * doneMin / p.min}%"></i></div><p class="tr-muted">${esc(doneMin >= p.min ? t('evo.all') : t('evo.done', { a: doneMin, b: p.min }))}</p>
                <ol class="evo-plan">${p.blocks.map((b, i) => `<li class="tr-panel${p.done.includes(i) ? ' is-done' : ''}"><label><input type="checkbox" data-done="${i}"${p.done.includes(i) ? ' checked' : ''}><span class="evo-min">${esc(t('evo.min', { n: b.min }))}</span><span>${esc(t('evo.blocks.' + b.k, { n: b.n }))}</span></label>
                    <button type="button" class="tr-chip" data-go="${b.open}">${esc(t('evo.open'))}</button></li>`).join('')}</ol>`;
        }
        onGo(el);
        el.addEventListener('click', e => { const b = e.target.closest('[data-min]'); if (b) { p.min = +b.dataset.min; TR.save('plan', p); render(); } });
        el.addEventListener('change', e => { const i = e.target.dataset.done; if (i === undefined) return; p.done = e.target.checked ? p.done.concat(+i) : p.done.filter(x => x !== +i); TR.save('plan', p); render(); });
        render();
        return {};
    }

    /** One dot per day, the way ahead dashed, the goal as a line. One series: no legend, labels at the ends. */
    function chart(F, target, now) {
        const W = 640, H = 260, L = 40, R = 74, T = 14, B = 26;
        const end = F.kind === 'date' ? F.date : now, d0 = F.days[0].d;
        const hi = Math.max(...F.days.map(d => d.avg)) / 1000, lo = Math.min(target, ...F.days.map(d => d.avg)) / 1000;
        const y1 = Math.ceil(hi + 1), y0 = Math.max(0, Math.floor(lo - 1));
        const x = d => L + (W - L - R) * (d - d0) / Math.max(DAY, end - d0), y = s => T + (H - T - B) * (y1 - s) / (y1 - y0);
        const step = [1, 2, 5, 10, 20].find(s => (y1 - y0) / s <= 6) || 20;
        let grid = '';
        for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="evo-grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
        const fd = d => new Date(d).toLocaleDateString(locale(), { month: 'short', year: '2-digit' });
        let path = '';
        if (F.kind === 'date') for (let i = 0; i <= 24; i++) { const n = F.N + F.more * i / 24; path += `${i ? 'L' : 'M'}${x(now + (F.date - now) * i / 24).toFixed(1)} ${y(F.now / 1000 * Math.pow(n / F.N, F.b)).toFixed(1)}`; }
        return `<svg class="evo-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('evo.g.chart'))}">${grid}
            <line x1="${L}" x2="${W - R}" y1="${y(target / 1000)}" y2="${y(target / 1000)}" class="evo-goal"/><text x="${W - R + 6}" y="${y(target / 1000) + 4}">sub-${target / 1000}</text>
            ${F.days.map(d => `<circle cx="${x(d.d).toFixed(1)}" cy="${y(d.avg / 1000).toFixed(1)}" r="4" class="evo-dot"><title>${esc(new Date(d.d).toLocaleDateString(locale()))}: ${s1(d.avg)}</title></circle>`).join('')}
            ${path ? `<path d="${path}" class="evo-line"/><circle cx="${x(F.date)}" cy="${y(target / 1000)}" r="6" class="evo-end"/>` : ''}
            <text x="${L}" y="${H - 6}">${esc(fd(d0))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(fd(end))}</text></svg>`;
    }
    function mountGoal(el) {
        const all = data();
        const cur = summary(all.slice(-100)).avg;
        let g = TR.load('goal', null) || (cur ? [60, 45, 30, 25, 20, 15, 12, 10, 9, 8, 7, 6, 5].find(x => x * 1000 < cur) || 5 : 20);
        function render() {
            const now = Date.now(), F = forecast(all, g * 1000, now);
            const month = d => new Date(d).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
            const say = { need: () => t('evo.g.need', { n: F.solves, d: F.days.length }), there: () => t('evo.g.there', { a: s1(F.now) }), idle: () => t('evo.g.idle'), flat: () => t('evo.g.flat'), far: () => t('evo.g.far', { m: F.mid }), date: () => t('evo.g.date', { g, d: month(F.date) }) }[F.kind]();
            const rate = F.rate ? (F.rate >= 10 ? Math.round(F.rate) : F.rate.toFixed(1)) : 0;
            const sub = F.kind !== 'date' ? '' : F.late - now < 3 * 365 * DAY && month(F.early) !== month(F.late) ? t('evo.g.range', { a: month(F.early), b: month(F.late), n: F.more, r: rate }) : t('evo.g.range2', { n: F.more, r: rate });
            el.innerHTML = `<div class="tr-opts"><label class="tr-opt">${esc(t('evo.target'))}<input type="number" class="form-input" data-goal min="4" max="300" step="1" value="${g}" inputmode="numeric"></label></div>
                <section class="tr-panel"><h2 class="evo-h" role="status">${esc(say)}</h2>${sub ? `<p class="tr-muted">${esc(sub)}</p>` : ''}
                ${F.days.length > 1 ? `<p class="tr-label">${esc(t('evo.g.chart'))}</p>${chart(F, g * 1000, now)}
                <details class="tr-details"><summary>${esc(t('evo.g.table'))}</summary><table class="tr-table"><thead><tr><th>${esc(t('evo.g.day'))}</th><th>${esc(t('evo.avg'))}</th><th>${esc(t('evo.solves'))}</th></tr></thead><tbody>${F.days.slice(-30).reverse().map(d => `<tr><td>${esc(new Date(d.d).toLocaleDateString(locale()))}</td><td class="num">${s1(d.avg)}</td><td class="num">${d.c}</td></tr>`).join('')}</tbody></table></details>` : ''}</section>`;
        }
        el.addEventListener('change', e => { if (!('goal' in e.target.dataset)) return; g = Math.max(4, Math.min(300, Math.round(+e.target.value) || g)); TR.save('goal', g); render(); });
        render();
        return {};
    }
    TR.register({ id: 'week', cat: 'evo', title: 'evo.week.title', desc: 'evo.week.desc', mount: mountWeek });
    TR.register({ id: 'plan', cat: 'evo', title: 'evo.plan.title', desc: 'evo.plan.desc', mount: mountPlan });
    TR.register({ id: 'goal', cat: 'evo', title: 'evo.goal.title', desc: 'evo.goal.desc', mount: mountGoal });
})(typeof window !== 'undefined' ? window : globalThis);
