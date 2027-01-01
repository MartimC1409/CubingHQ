/* ============================================================
   CubingHQ — Trainer: algorithm sets
   ------------------------------------------------------------
   One engine for the 3x3 and 2x2 sets in algorithms.js (OLL, PLL,
   ZBLL, the 2x2 sets) plus COLL, derived here from the ZBLL list:
   for each corner case, the ZBLL whose edges end up solved (checked
   on the cube model), so its algorithm solves the corners and keeps
   the edges.

   Modes, all on the same case selection (saved per set):
     - Learn: flashcards with in-session spacing; a case answered
       right N times in a row becomes "known".
     - Drill: scramble + timer; normal (random), weighted (slow and
       unknown cases more often, at a chosen strength, with a chance
       for cases never timed) or recap (each case once).
     - Recognise: name the case among N choices (the picture can
       vanish after a flash), or the AUF to do before the algorithm.
     - Predict: OLL → which PLL follows; COLL → which edge PLL.
     - Review: status, count, average and best per case.

   Status and times go through AlgProgress with the same keys as the
   Algorithms page and ZB Learn (event | set | case name), so all
   three share them. buildSets / deriveColl / recognise helpers are
   pure and checked by scripts/test_trainers.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const Core = TR.Core;
    const { t, esc } = TR;

    TR.text({
        en: {
            'alg.title': 'Algorithm sets', 'alg.desc': 'Learn, drill, recognise and predict OLL, PLL, COLL, ZBLL and the 2x2 sets, with your progress shared with the Algorithms page.',
            'alg.set': 'Set', 'alg.cases': 'Cases', 'alg.selected': '{n} of {t} chosen',
            'alg.all': 'All', 'alg.none': 'None', 'alg.onlyNew': 'Not learnt', 'alg.onlyLearning': 'Learning', 'alg.onlyKnown': 'Known',
            'alg.derived': 'COLL is built from the ZBLL list: for each corner case, the algorithm of the ZBLL whose edges end solved.',
            'alg.m.learn': 'Learn', 'alg.m.drill': 'Drill', 'alg.m.recog': 'Recognise', 'alg.m.predict': 'Predict', 'alg.m.review': 'Review',
            'alg.noCases': 'Choose at least one case.',
            'alg.show': 'Show the algorithm', 'alg.miss': 'Not yet', 'alg.hit': 'Got it', 'alg.repeat': 'Right in a row to know it',
            'alg.learnDone': 'Done: every case in the session reached its streak.', 'alg.again': 'Again',
            'alg.learnKeys': 'Space shows the algorithm; 1 not yet, 2 got it.', 'alg.learnLeft': '{n} cases to go',
            'alg.sub': 'Order', 'alg.normal': 'Random', 'alg.weighted': 'Weighted', 'alg.recap': 'Each case once',
            'alg.strength': 'Strength', 'alg.s1': 'Light', 'alg.s2': 'Medium', 'alg.s3': 'Strong', 'alg.s4': 'Extreme',
            'alg.newChance': 'Chance of a case never timed (%)', 'alg.auf': 'Random AUF', 'alg.picture': 'Picture', 'alg.hideAlg': 'Hide the algorithm until I stop',
            'alg.pad': 'Space or tap to start; any key or tap to stop.', 'alg.last': 'Last: {name} in {time}', 'alg.avg': 'average {avg} over {n}',
            'alg.recapLeft': '{n} of {t} left', 'alg.recapDone': 'Recap done. Slowest:', 'alg.restart': 'Start again',
            'alg.rec.name': 'Case name', 'alg.rec.auf': 'AUF before', 'alg.options': 'Choices', 'alg.flash': 'Picture shows for (s, 0 = always)',
            'alg.q.name': 'Which case is this?', 'alg.q.auf': 'Which AUF before the algorithm?', 'alg.noAuf': 'None',
            'alg.right': 'Right', 'alg.wrongWas': 'It was {x}.', 'alg.score': '{ok} / {n} right · {s} s on average',
            'alg.predictOnly': 'Predict works with OLL (which PLL comes next) and COLL (which edge PLL comes next).',
            'alg.q.predict': 'You do {name}: which PLL comes next?', 'alg.skip': 'Skip',
            'alg.col.case': 'Case', 'alg.col.status': 'Status', 'alg.col.count': 'Times', 'alg.col.avg': 'Average', 'alg.col.best': 'Best',
            'alg.st.new': 'Not learnt', 'alg.st.learning': 'Learning', 'alg.st.known': 'Known', 'alg.sort': 'Sort by',
            'alg.resetTimes': 'Clear the times of the chosen cases', 'alg.resetAsk': 'Clear status and times of {n} cases?',
            'alg.presets': 'Presets', 'alg.savePreset': 'Save choice as…', 'alg.presetName': 'Preset name', 'alg.btReady': 'Set up: the timer starts with your first move.', 'alg.btGo': 'Solving: it stops when the cube is solved.',
        },
        pt: {
            'alg.title': 'Sets de algoritmos', 'alg.desc': 'Aprende, treina, reconhece e prevê OLL, PLL, COLL, ZBLL e os sets de 2x2, com o progresso partilhado com a página Algoritmos.',
            'alg.set': 'Set', 'alg.cases': 'Casos', 'alg.selected': '{n} de {t} escolhidos',
            'alg.all': 'Todos', 'alg.none': 'Nenhum', 'alg.onlyNew': 'Por aprender', 'alg.onlyLearning': 'A aprender', 'alg.onlyKnown': 'Sei',
            'alg.derived': 'O COLL é tirado da lista de ZBLL: para cada caso de cantos, o algoritmo do ZBLL cujas arestas acabam resolvidas.',
            'alg.m.learn': 'Aprender', 'alg.m.drill': 'Treinar', 'alg.m.recog': 'Reconhecer', 'alg.m.predict': 'Prever', 'alg.m.review': 'Revisão',
            'alg.noCases': 'Escolhe pelo menos um caso.',
            'alg.show': 'Mostrar o algoritmo', 'alg.miss': 'Ainda não', 'alg.hit': 'Sei', 'alg.repeat': 'Certas seguidas para saber',
            'alg.learnDone': 'Feito: todos os casos da sessão chegaram à sequência pedida.', 'alg.again': 'Outra vez',
            'alg.learnKeys': 'Espaço mostra o algoritmo; 1 ainda não, 2 sei.', 'alg.learnLeft': 'Faltam {n} casos',
            'alg.sub': 'Ordem', 'alg.normal': 'Aleatória', 'alg.weighted': 'Ponderada', 'alg.recap': 'Cada caso uma vez',
            'alg.strength': 'Força', 'alg.s1': 'Leve', 'alg.s2': 'Média', 'alg.s3': 'Forte', 'alg.s4': 'Extrema',
            'alg.newChance': 'Probabilidade de um caso nunca cronometrado (%)', 'alg.auf': 'AUF aleatório', 'alg.picture': 'Imagem', 'alg.hideAlg': 'Esconder o algoritmo até parar',
            'alg.pad': 'Espaço ou toque para começar; qualquer tecla ou toque para parar.', 'alg.last': 'Último: {name} em {time}', 'alg.avg': 'média {avg} em {n}',
            'alg.recapLeft': 'Faltam {n} de {t}', 'alg.recapDone': 'Revisão feita. Os mais lentos:', 'alg.restart': 'Recomeçar',
            'alg.rec.name': 'Nome do caso', 'alg.rec.auf': 'AUF antes', 'alg.options': 'Opções', 'alg.flash': 'A imagem fica (s, 0 = sempre)',
            'alg.q.name': 'Que caso é este?', 'alg.q.auf': 'Que AUF antes do algoritmo?', 'alg.noAuf': 'Nenhum',
            'alg.right': 'Certo', 'alg.wrongWas': 'Era {x}.', 'alg.score': '{ok} / {n} certas · {s} s em média',
            'alg.predictOnly': 'O Prever funciona com OLL (que PLL vem a seguir) e COLL (que PLL de arestas vem a seguir).',
            'alg.q.predict': 'Fazes {name}: que PLL vem a seguir?', 'alg.skip': 'Skip',
            'alg.col.case': 'Caso', 'alg.col.status': 'Estado', 'alg.col.count': 'Vezes', 'alg.col.avg': 'Média', 'alg.col.best': 'Melhor',
            'alg.st.new': 'Por aprender', 'alg.st.learning': 'A aprender', 'alg.st.known': 'Sei', 'alg.sort': 'Ordenar por',
            'alg.resetTimes': 'Apagar os tempos dos casos escolhidos', 'alg.resetAsk': 'Apagar o estado e os tempos de {n} casos?',
            'alg.presets': 'Predefinições', 'alg.savePreset': 'Guardar escolha como…', 'alg.presetName': 'Nome da predefinição', 'alg.btReady': 'Setup feito: o tempo começa com o primeiro movimento.', 'alg.btGo': 'A resolver: para quando o cubo ficar resolvido.',
        },
        es: {
            'alg.title': 'Sets de algoritmos', 'alg.desc': 'Aprende, entrena, reconoce y predice OLL, PLL, COLL, ZBLL y los sets de 2x2, con el progreso compartido con la página Algoritmos.',
            'alg.set': 'Set', 'alg.cases': 'Casos', 'alg.selected': '{n} de {t} elegidos',
            'alg.all': 'Todos', 'alg.none': 'Ninguno', 'alg.onlyNew': 'Por aprender', 'alg.onlyLearning': 'Aprendiendo', 'alg.onlyKnown': 'Lo sé',
            'alg.derived': 'El COLL sale de la lista de ZBLL: para cada caso de esquinas, el algoritmo del ZBLL cuyas aristas acaban resueltas.',
            'alg.m.learn': 'Aprender', 'alg.m.drill': 'Entrenar', 'alg.m.recog': 'Reconocer', 'alg.m.predict': 'Predecir', 'alg.m.review': 'Revisión',
            'alg.noCases': 'Elige al menos un caso.',
            'alg.show': 'Mostrar el algoritmo', 'alg.miss': 'Todavía no', 'alg.hit': 'Lo sé', 'alg.repeat': 'Aciertos seguidos para saberlo',
            'alg.learnDone': 'Hecho: todos los casos de la sesión llegaron a la racha pedida.', 'alg.again': 'Otra vez',
            'alg.learnKeys': 'Espacio muestra el algoritmo; 1 todavía no, 2 lo sé.', 'alg.learnLeft': 'Quedan {n} casos',
            'alg.sub': 'Orden', 'alg.normal': 'Aleatorio', 'alg.weighted': 'Ponderado', 'alg.recap': 'Cada caso una vez',
            'alg.strength': 'Fuerza', 'alg.s1': 'Suave', 'alg.s2': 'Media', 'alg.s3': 'Fuerte', 'alg.s4': 'Extrema',
            'alg.newChance': 'Probabilidad de un caso nunca cronometrado (%)', 'alg.auf': 'AUF aleatorio', 'alg.picture': 'Imagen', 'alg.hideAlg': 'Ocultar el algoritmo hasta parar',
            'alg.pad': 'Espacio o toque para empezar; cualquier tecla o toque para parar.', 'alg.last': 'Último: {name} en {time}', 'alg.avg': 'media {avg} en {n}',
            'alg.recapLeft': 'Quedan {n} de {t}', 'alg.recapDone': 'Repaso hecho. Los más lentos:', 'alg.restart': 'Empezar de nuevo',
            'alg.rec.name': 'Nombre del caso', 'alg.rec.auf': 'AUF antes', 'alg.options': 'Opciones', 'alg.flash': 'La imagen se ve (s, 0 = siempre)',
            'alg.q.name': '¿Qué caso es?', 'alg.q.auf': '¿Qué AUF antes del algoritmo?', 'alg.noAuf': 'Ninguno',
            'alg.right': 'Bien', 'alg.wrongWas': 'Era {x}.', 'alg.score': '{ok} / {n} bien · {s} s de media',
            'alg.predictOnly': 'Predecir funciona con OLL (qué PLL viene después) y COLL (qué PLL de aristas viene después).',
            'alg.q.predict': 'Haces {name}: ¿qué PLL viene después?', 'alg.skip': 'Skip',
            'alg.col.case': 'Caso', 'alg.col.status': 'Estado', 'alg.col.count': 'Veces', 'alg.col.avg': 'Media', 'alg.col.best': 'Mejor',
            'alg.st.new': 'Por aprender', 'alg.st.learning': 'Aprendiendo', 'alg.st.known': 'Lo sé', 'alg.sort': 'Ordenar por',
            'alg.resetTimes': 'Borrar los tiempos de los casos elegidos', 'alg.resetAsk': '¿Borrar el estado y los tiempos de {n} casos?',
            'alg.presets': 'Preajustes', 'alg.savePreset': 'Guardar selección como…', 'alg.presetName': 'Nombre del preajuste', 'alg.btReady': 'Setup hecho: el tiempo empieza con tu primer movimiento.', 'alg.btGo': 'Resolviendo: se para cuando el cubo quede resuelto.',
        },
    });

    TR.text({
        en: { 'alg.mine': 'My algorithm', 'alg.mineOn': 'My algorithm (in use)', 'alg.mineHelp': 'Used everywhere on the site. Leave it empty to go back to ours.', 'alg.mine.ok': 'Checked on the cube: it solves this case. Saved.', 'alg.mine.bad': 'That does not solve this case: not saved.', 'alg.mine.cleared': 'Back to the site\'s algorithm.', 'alg.slots': 'In each slot', 'alg.slot.FR': 'Front right', 'alg.slot.FL': 'Front left', 'alg.slot.BR': 'Back right', 'alg.slot.BL': 'Back left', 'alg.slotsNote': 'Front left and back right are the mirrored case.' },
        pt: { 'alg.mine': 'O meu algoritmo', 'alg.mineOn': 'O meu algoritmo (em uso)', 'alg.mineHelp': 'É usado em todo o site. Deixa vazio para voltar ao nosso.', 'alg.mine.ok': 'Verificado no cubo: resolve este caso. Guardado.', 'alg.mine.bad': 'Não resolve este caso: não foi guardado.', 'alg.mine.cleared': 'De volta ao algoritmo do site.', 'alg.slots': 'Em cada slot', 'alg.slot.FR': 'Frente direita', 'alg.slot.FL': 'Frente esquerda', 'alg.slot.BR': 'Trás direita', 'alg.slot.BL': 'Trás esquerda', 'alg.slotsNote': 'Frente esquerda e trás direita são o caso em espelho.' },
        es: { 'alg.mine': 'Mi algoritmo', 'alg.mineOn': 'Mi algoritmo (en uso)', 'alg.mineHelp': 'Se usa en todo el sitio. Déjalo vacío para volver al nuestro.', 'alg.mine.ok': 'Comprobado en el cubo: resuelve este caso. Guardado.', 'alg.mine.bad': 'No resuelve este caso: no se ha guardado.', 'alg.mine.cleared': 'De vuelta al algoritmo del sitio.', 'alg.slots': 'En cada slot', 'alg.slot.FR': 'Delante derecha', 'alg.slot.FL': 'Delante izquierda', 'alg.slot.BR': 'Detrás derecha', 'alg.slot.BL': 'Detrás izquierda', 'alg.slotsNote': 'Delante izquierda y detrás derecha son el caso en espejo.' },
    });

    // ---- sets ---------------------------------------------------------------------------
    const SIDES_SOLVED = (() => { const ll = Core.lastLayer(Core.solved()); return ['F', 'R', 'B', 'L'].map(f => ll.sides[f][1]); })();
    const groupOf = name => { const w = String(name).split(' '); return w.length >= 3 ? w[1] : ''; };
    const moveCount = alg => Core.parse(alg).filter(([f]) => !/[xyz]/.test(f)).length;
    const auf = q => ['', 'U', 'U2', "U'"][((q % 4) + 4) % 4];

    const llCache = new Map();
    function caseLL(alg) {
        if (!llCache.has(alg)) {
            let v = null;
            try { const st = Core.caseState(alg); v = { state: st, ll: Core.lastLayer(st) }; } catch (e) { v = null; }
            llCache.set(alg, v);
        }
        const v = llCache.get(alg);
        // Core.apply works in place: hand out a copy of the state.
        return v && { state: TR.clone(v.state), ll: v.ll };
    }

    /** Edges of a last layer solved up to an AUF? */
    function edgesSolved(ll) {
        const mids = ['F', 'R', 'B', 'L'].map(f => ll.sides[f][1]);
        return [0, 1, 2, 3].some(k => mids.every((m, i) => m === SIDES_SOLVED[(i + k) % 4]));
    }

    /** COLL from ZBLL: one case per corner case, the shortest algorithm whose edges end solved. */
    function deriveColl(zbll) {
        const byCorner = new Map();
        zbll.forEach(c => {
            const x = caseLL(c.alg);
            if (!x || !Core.f2lSolved(x.state) || !edgesSolved(x.ll)) return;
            const k = Core.cornerKey(x.ll);
            const prev = byCorner.get(k);
            if (!prev || moveCount(c.alg) < moveCount(prev.alg)) byCorner.set(k, c);
        });
        const count = {};
        return Array.from(byCorner.values()).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map(c => {
            const g = groupOf(c.name);
            count[g] = (count[g] || 0) + 1;
            return { name: `COLL ${g} ${count[g]}`, alg: c.alg, group: g, from: c.name };
        });
    }

    /** The sets this trainer offers, from the ALGORITHMS object. */
    function buildSets(A) {
        const out = [];
        if (!A) return out;
        ['3x3', '2x2'].forEach(ev => {
            const E = A[ev];
            if (!E) return;
            Object.keys(E).forEach(sub => {
                const v = E[sub];
                let cases = [];
                if (Array.isArray(v)) cases = v.map(c => ({ name: c.name, alg: c.alg, alts: c.alts, group: c.group || groupOf(c.name) }));
                else if (v && typeof v === 'object') Object.keys(v).forEach(g => { if (Array.isArray(v[g])) v[g].forEach(c => cases.push({ name: c.name, alg: c.alg, group: g })); });
                cases = cases.filter(c => c.alg && c.alg !== 'skip');
                if (!cases.length) return;
                out.push({ id: ev + '/' + sub, event: ev, set: sub, label: ev === '3x3' ? sub : `2x2 ${sub}`, cases, kind: ev !== '3x3' ? 'corners' : sub === 'F2L' ? 'f2l' : 'll' });
            });
        });
        const z = out.find(s => s.id === '3x3/ZBLL');
        if (z) {
            const coll = deriveColl(z.cases);
            if (coll.length) out.splice(out.indexOf(z), 0, { id: '3x3/COLL', event: '3x3', set: 'COLL', label: 'COLL', cases: coll, kind: 'll', derived: true });
        }
        return out;
    }

    function setup(alg, withAuf) {
        const a = withAuf ? Math.floor(Math.random() * 4) : 0, b = withAuf ? Math.floor(Math.random() * 4) : 0;
        return TR.simplify(`${auf(a)} ${Core.invert(alg)} ${auf(b)}`.trim());
    }

    /** Which pre-AUFs make `alg` solve the layer shown (the case turned by q quarter turns of U)? */
    function aufAnswers(ll, q) {
        const shown = Core.aufLayer(ll, q);
        const same = (a, b) => a.top.join() === b.top.join() && ['F', 'R', 'B', 'L'].every(f => a.sides[f].join() === b.sides[f].join());
        return [0, 1, 2, 3].filter(x => same(Core.aufLayer(ll, x), shown)).map(x => (4 - x) % 4);
    }

    /** Predict: a state where `alg` leaves the PLL `next` (after `pre` AUF). → the LL to show. */
    function predictLL(alg, nextAlg, pre) {
        return caseLL(`${alg} ${auf(-pre)} ${nextAlg || ''}`.trim());
    }
    /** The PLL (from a list) that a state leaves after alg: by the layer's full key. */
    function whichPLL(alg, nextAlg, pre, plls) {
        const after = caseLL(`${auf(-pre)} ${nextAlg || ''}`.trim());
        if (!after) return null;
        const k = Core.fullKey(after.ll);
        if (k === Core.fullKey(Core.lastLayer(Core.solved()))) return 'skip';
        const hit = plls.find(p => { const x = caseLL(p.alg); return x && Core.fullKey(x.ll) === k; });
        return hit ? hit.name : null;
    }

    /** Put the visitor's own algorithms (my-algs.js) in the sets. */
    function refresh(sets) { if (root.MyAlgs) root.MyAlgs.applyTo(sets); return sets; }

    // An F2L case as it is held: the cross and the other slots in colour, the pair, and
    // the rest of the last layer grey (it does not matter which case it is).
    function f2lState(alg) {
        const st = Core.solved();
        st.forEach(s => { if (s.p[1] === 1 && s.p.filter(v => v).length > 1) s.c = 'X'; });
        return Core.apply(st, Core.invert(alg));
    }
    // The same algorithm for the other three slots: the back-left one is the cube seen
    // from behind (y2), the front-left and back-right ones are its mirrors.
    const FLIP = { "": "'", "'": '', 2: '2' };
    const SLOTS = {
        FR: { map: {}, flip: false }, BL: { map: { R: 'L', L: 'R', F: 'B', B: 'F' }, flip: false },
        FL: { map: { R: 'L', L: 'R' }, flip: true }, BR: { map: { F: 'B', B: 'F' }, flip: true },
    };
    function forSlot(alg, slot) {
        const S = SLOTS[slot];
        return Core.parse(alg).map(([f, q]) => { const sfx = q === 2 ? '2' : q === -1 ? "'" : ''; return (S.map[f] || f) + (S.flip ? FLIP[sfx] : sfx); }).join(' ');
    }

    // ---- the trainer ------------------------------------------------------------------
    const Prog = () => root.AlgProgress || null;
    const siteText = key => root.AppI18N.t(key);              // the site's own dictionary (i18n.js), in all its languages
    const STRENGTH = { 1: 1, 2: 2, 3: 3, 4: 5 };

    function picture(set, c, q) {
        if (set.kind === 'f2l') {
            const st = f2lState(c.alg);
            return TR.isoSvg(TR.faces(q ? Core.apply(st, auf(q)) : st), c.name);
        }
        const x = caseLL(c.alg);
        if (!x) return '';
        if (set.kind === 'll') return TR.llSvg(q ? Core.aufLayer(x.ll, q) : x.ll, c.name);
        // 2x2: the whole cube, corners only
        let st = x.state;
        if (q) st = Core.apply(st, auf(q));
        const fc = TR.faces(st);
        Object.keys(fc).forEach(f => { fc[f] = fc[f].map((col, i) => (i % 2 === 0 && i !== 4 ? col : 'X')); });
        return TR.netSvg(fc, c.name);
    }

    function mount(el) {
        const A = typeof ALGORITHMS !== 'undefined' ? ALGORITHMS : root.ALGORITHMS; // eslint-disable-line no-undef
        const sets = refresh(buildSets(A));
        const p = Object.assign({ set: '3x3/OLL', mode: 'learn', sub: 'weighted', strength: 2, newChance: 50, auf: true, picture: true, hideAlg: true,
            repeat: 2, rec: 'name', options: 6, flash: 0 }, TR.load('algs', {}));
        const save = () => TR.save('algs', p);
        const S = { sel: null, learn: null, drill: null, rec: null, pred: null, sort: 'avg', timer: null, flashT: 0, open: {} };

        const set = () => sets.find(s => s.id === p.set) || sets[0];
        const key = c => (Prog() ? Prog().key(set().event, set().set, c.name) : set().id + '|' + c.name);
        const status = c => (Prog() ? Prog().status(key(c)) : 'new');
        function loadSel() {
            const saved = TR.load('algs_sel_' + set().id, null);
            const names = new Set(set().cases.map(c => c.name));
            S.sel = new Set(Array.isArray(saved) ? saved.filter(n => names.has(n)) : set().cases.map(c => c.name));
        }
        const saveSel = () => TR.save('algs_sel_' + set().id, Array.from(S.sel));
        const chosen = () => set().cases.filter(c => S.sel.has(c.name));
        const resetModes = () => { S.learn = null; S.drill = null; S.rec = null; S.pred = null; };

        // ---- selection panel
        function selectionHtml() {
            const st = set();
            const groups = {};
            st.cases.forEach(c => { (groups[c.group] = groups[c.group] || []).push(c); });
            const presets = TR.load('algs_presets_' + st.id, {});
            return `<details class="tr-panel tr-details" data-keepopen="sel"${(S.open.sel !== undefined ? S.open.sel : S.sel.size === 0) ? ' open' : ''}><summary>${esc(t('alg.cases'))} · ${esc(t('alg.selected', { n: S.sel.size, t: st.cases.length }))}</summary>
                <div class="tr-strip">
                    <button type="button" class="tr-chip" data-sel="all">${esc(t('alg.all'))}</button>
                    <button type="button" class="tr-chip" data-sel="none">${esc(t('alg.none'))}</button>
                    <button type="button" class="tr-chip" data-sel="new">${esc(t('alg.onlyNew'))}</button>
                    <button type="button" class="tr-chip" data-sel="learning">${esc(t('alg.onlyLearning'))}</button>
                    <button type="button" class="tr-chip" data-sel="known">${esc(t('alg.onlyKnown'))}</button>
                </div>
                ${Object.keys(groups).map(g => `${g ? `<p class="tr-label"><button type="button" class="tr-chip" data-selgroup="${esc(g)}">${esc(g)}</button></p>` : ''}
                    <div class="tr-casechips">${groups[g].map(c => `<button type="button" class="tr-chip" data-case="${esc(c.name)}" data-status="${status(c)}" aria-pressed="${S.sel.has(c.name)}" title="${esc(c.alg)}">${esc(c.name)}</button>`).join('')}</div>`).join('')}
                <p class="tr-label">${esc(t('alg.presets'))}</p>
                <div class="tr-strip">${Object.keys(presets).map(n => `<button type="button" class="tr-chip" data-preset="${esc(n)}">${esc(n)}</button><button type="button" class="tr-chip" data-delpreset="${esc(n)}" aria-label="×">×</button>`).join('')}
                    <button type="button" class="tr-chip" data-savepreset="1">${esc(t('alg.savePreset'))}</button></div>
                ${st.derived ? `<p class="tr-muted">${esc(t('alg.derived'))}</p>` : ''}
            </details>`;
        }

        const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k, raw]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === String(v)}">${esc(raw || t(k))}</button>`).join('')}</div>`;

        function render() {
            if (S.timer) { S.timer.destroy(); S.timer = null; }
            if (S.btOff) { S.btOff(); S.btOff = null; }
            if (S.fing) { S.fing.destroy(); S.fing = null; }
            clearTimeout(S.flashT);
            const modes = [['learn', 'alg.m.learn'], ['drill', 'alg.m.drill'], ['recog', 'alg.m.recog'], ['predict', 'alg.m.predict'], ['review', 'alg.m.review']];
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('alg.set'))}<select class="form-input" data-pick="set">${sets.map(s => `<option value="${esc(s.id)}"${s.id === set().id ? ' selected' : ''}>${esc(s.label)} (${s.cases.length})</option>`).join('')}</select></label>
                    <div class="tr-opt">&nbsp;${seg('mode', p.mode, modes)}</div>
                </div>
                ${selectionHtml()}
                <div class="tr-mode" style="margin-top:14px">${chosen().length || p.mode === 'review' ? modeHtml() : `<p class="tr-panel">${esc(t('alg.noCases'))}</p>`}</div>`;
            if (p.mode === 'drill' && chosen().length) bindTimer();
            if (p.mode === 'recog' && S.rec && S.rec.cur && +p.flash > 0) {
                S.flashT = setTimeout(() => { const pic = el.querySelector('[data-flash]'); if (pic) pic.style.visibility = 'hidden'; }, +p.flash * 1000);
            }
        }
        function modeHtml() {
            if (p.mode === 'learn') return learnHtml();
            if (p.mode === 'drill') return drillHtml();
            if (p.mode === 'recog') return recogHtml();
            if (p.mode === 'predict') return predictHtml();
            return reviewHtml();
        }

        // ---- the case's other algorithms, and the visitor's own
        function slotsHtml(c) {
            if (set().kind !== 'f2l') return '';
            return `<details class="tr-details"><summary>${esc(t('alg.slots'))}</summary>
                <table class="tr-table"><tbody>${['FR', 'FL', 'BR', 'BL'].map(s => `<tr><th>${esc(t('alg.slot.' + s))}</th><td class="tr-alg">${[c.alg].concat((c.alts || []).filter(a => a !== c.alg)).slice(0, 3).map(a => esc(forSlot(a, s))).join('<br>')}</td></tr>`).join('')}</tbody></table>
                <p class="tr-muted">${esc(t('alg.slotsNote'))}</p></details>`;
        }
        function mineHtml(c) {
            if (!root.MyAlgs || !root.MyAlgs.supports(set().event, set().set)) return '';
            const m = S.mineMsg && S.mineMsg.name === c.name ? S.mineMsg : null;
            return `<details class="tr-mine"${m || S.open['mine:' + c.name] ? ' open' : ''} data-keepopen="mine:${esc(c.name)}"><summary>${esc(t(c.mine ? 'alg.mineOn' : 'alg.mine'))}</summary>
                ${(c.alts || []).length ? `<div class="tr-strip">${c.alts.map(a => `<button type="button" class="tr-chip" data-usealg="${esc(a)}" data-for="${esc(c.name)}">${esc(a)}</button>`).join('')}</div>` : ''}
                <input type="text" class="form-input" data-mine="${esc(c.name)}" value="${esc(c.mine ? c.alg : '')}" placeholder="${esc(c.siteAlg || c.alg)}" aria-label="${esc(t('alg.mine'))}: ${esc(c.name)}" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="200">
                <p class="${m && m.r === 'bad' ? 'tr-bad' : 'tr-muted'}" role="status">${esc(t(m ? 'alg.mine.' + m.r : 'alg.mineHelp'))}</p></details>`;
        }
        function saveMine(name, alg) {
            const c = set().cases.find(x => x.name === name); if (!c) return;
            S.mineMsg = { name, r: root.MyAlgs.set(set().event, set().set, c, alg) };
            refresh(sets); S.drill = null; render();
        }

        // ---- Learn
        function learnStart() {
            const pool = chosen();
            const todo = pool.filter(c => status(c) !== 'known');
            S.learn = { queue: TR.shuffle(todo.length ? todo : pool).map(c => ({ c, streak: 0 })), shown: false, done: 0 };
        }
        function learnHtml() {
            if (!S.learn) learnStart();
            const L = S.learn;
            const opts = `<div class="tr-opts"><label class="tr-opt">${esc(t('alg.repeat'))}<input type="number" class="form-input" data-num="repeat" min="1" max="10" value="${p.repeat}"></label></div>`;
            if (!L.queue.length) return opts + `<div class="tr-panel tr-center"><p class="tr-ok">${esc(t('alg.learnDone'))}</p><button type="button" class="btn btn-primary" data-learnagain="1">${esc(t('alg.again'))}</button></div>`;
            const cur = L.queue[0];
            const total = L.done + L.queue.length;
            return opts + `<div class="tr-panel tr-center">
                <div class="tr-progress"><i style="width:${(100 * L.done / total).toFixed(1)}%"></i></div>
                <p class="tr-muted">${esc(t('alg.learnLeft', { n: L.queue.length }))}</p>
                <div class="tr-case">${picture(set(), cur.c)}<b>${esc(cur.c.name)}</b></div>
                ${L.shown ? `<p class="tr-alg">${esc(cur.c.alg)}</p>${slotsHtml(cur.c)}
                    <details class="tr-details" data-fingers="${esc(cur.c.name)}"><summary>${esc(t('fing.title'))}</summary><div data-fing></div></details>
                    <div class="tr-answers"><button type="button" class="btn btn-secondary" data-learn="miss"><kbd>1</kbd> ${esc(t('alg.miss'))}</button>
                    <button type="button" class="btn btn-primary" data-learn="hit"><kbd>2</kbd> ${esc(t('alg.hit'))}</button></div>`
                    : `<div class="tr-answers"><button type="button" class="btn btn-primary" data-learnshow="1">${esc(t('alg.show'))}</button></div>`}
                <p class="tr-muted">${esc(t('alg.learnKeys'))}</p></div>`;
        }
        function learnRate(hit) {
            const L = S.learn; if (!L || !L.queue.length || !L.shown) return;
            const cur = L.queue.shift();
            L.shown = false;
            if (hit) {
                cur.streak++;
                if (cur.streak >= p.repeat) { L.done++; if (Prog()) Prog().setStatus(key(cur.c), 'known'); render(); return; }
                L.queue.splice(Math.min(L.queue.length, 5), 0, cur);
            } else {
                cur.streak = 0;
                if (Prog() && status(cur.c) === 'new') Prog().setStatus(key(cur.c), 'learning');
                L.queue.splice(Math.min(L.queue.length, 2), 0, cur);
            }
            render();
        }

        // ---- Drill
        function drillNext() {
            const pool = chosen();
            const D = S.drill || (S.drill = { last: null, cur: null, recap: null });
            let c;
            if (p.sub === 'recap') {
                if (!D.recap || !D.recap.queue) D.recap = { queue: TR.shuffle(pool), total: pool.length, times: [] };
                c = D.recap.queue.shift() || null;
            } else if (p.sub === 'weighted' && Prog()) {
                const keys = pool.map(key);
                const fresh = pool.filter(x => !Prog().stats(key(x)).count);
                if (fresh.length && fresh.length < pool.length && Math.random() * 100 < p.newChance) c = TR.pick(fresh);
                else {
                    const w = Prog().weights(keys).map(x => Math.pow(x, STRENGTH[p.strength] || 2));
                    if (D.cur) { const j = pool.indexOf(D.cur); if (j >= 0 && pool.length > 1) w[j] = 0; }
                    let r = Math.random() * w.reduce((a, b) => a + b, 0);
                    c = pool[pool.length - 1];
                    for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) { c = pool[i]; break; } }
                }
            } else {
                const i = Prog() ? Prog().pick(pool.map(key), { weighted: false, avoid: D.cur ? key(D.cur) : null }) : Math.floor(Math.random() * pool.length);
                c = pool[i];
            }
            D.cur = c;
            D.scr = c ? setup(c.alg, p.auf) : '';
        }
        function drillHtml() {
            if (!S.drill || S.drill.cur === undefined) drillNext();
            const D = S.drill;
            const opts = `<div class="tr-opts">
                <label class="tr-opt">${esc(t('alg.sub'))}${seg('sub', p.sub, [['normal', 'alg.normal'], ['weighted', 'alg.weighted'], ['recap', 'alg.recap']])}</label>
                ${p.sub === 'weighted' ? `<label class="tr-opt">${esc(t('alg.strength'))}${seg('strength', p.strength, [[1, 'alg.s1'], [2, 'alg.s2'], [3, 'alg.s3'], [4, 'alg.s4']])}</label>
                    <label class="tr-opt">${esc(t('alg.newChance'))}<input type="number" class="form-input" data-num="newChance" min="30" max="70" step="5" value="${p.newChance}"></label>` : ''}
                <label class="tr-opt tr-check"><input type="checkbox" data-bool="auf"${p.auf ? ' checked' : ''}> ${esc(t('alg.auf'))}</label>
                <label class="tr-opt tr-check"><input type="checkbox" data-bool="picture"${p.picture ? ' checked' : ''}> ${esc(t('alg.picture'))}</label>
                <label class="tr-opt tr-check"><input type="checkbox" data-bool="hideAlg"${p.hideAlg ? ' checked' : ''}> ${esc(t('alg.hideAlg'))}</label>
            </div>`;
            if (p.sub === 'recap' && D.recap && !D.cur) {
                const slow = D.recap.times.slice().sort((a, b) => b.ms - a.ms).slice(0, 5);
                return opts + `<div class="tr-panel tr-center"><p class="tr-ok">${esc(t('alg.recapDone'))}</p>
                    <ol class="tr-times" style="text-align:left;max-width:320px;margin:0 auto">${slow.map(x => `<li>${esc(x.name)} <b>${TR.fmt(x.ms)}</b></li>`).join('')}</ol>
                    <button type="button" class="btn btn-primary" data-recapagain="1" style="margin-top:12px">${esc(t('alg.restart'))}</button></div>`;
            }
            const c = D.cur;
            const last = D.last;
            const lastStats = last && Prog() ? Prog().stats(key(last.c)) : null;
            return opts + `<div class="tr-layout"><div class="tr-panel tr-center">
                ${p.sub === 'recap' && D.recap ? `<div class="tr-progress"><i style="width:${(100 * (D.recap.total - D.recap.queue.length - 1) / D.recap.total).toFixed(1)}%"></i></div><p class="tr-muted">${esc(t('alg.recapLeft', { n: D.recap.queue.length + 1, t: D.recap.total }))}</p>` : ''}
                <p class="tr-scramble">${esc(D.scr)}</p>
                ${p.picture ? picture(set(), { name: c.name, alg: Core.invert(D.scr) }) : ''}
                ${p.hideAlg ? '' : `<p class="tr-alg">${esc(c.name)}: ${esc(c.alg)}</p>`}
                ${btLine()}
                <button type="button" class="tr-clock" data-pad="1"><span class="tr-time" id="tr-alg-time">${last ? TR.fmt(last.ms) : '0.00'}</span></button>
                <p class="tr-muted">${esc(t('alg.pad'))}</p>
                ${last ? `<p>${esc(t('alg.last', { name: last.c.name, time: TR.fmt(last.ms) }))}${lastStats && lastStats.average ? ` · ${esc(t('alg.avg', { avg: TR.fmt(lastStats.average), n: lastStats.count }))}` : ''}</p><p class="tr-alg tr-muted">${esc(last.c.alg)}</p>` : ''}
            </div>
            <aside class="tr-panel">${TR.statsHtml((D.times || []).map(ms => ({ ms })))}</aside></div>`;
        }
        // A smart cube (cube-bt.js) runs the drill on its own: set up the scramble,
        // the timer starts with the first move after it and stops when solved.
        const btOn = () => !!(root.CubeBT && root.CubeBT.state().connected && set().event === '3x3');
        function btLine() {
            if (!btOn()) return '';
            const D = S.drill;
            if (!D.bt || D.bt.setup !== D.scr) D.bt = new root.CubeBT.Tracker(D.scr);
            const b = D.bt;
            const toks = D.scr.split(/\s+/).filter(Boolean);
            return `<p class="tr-bt" data-bt-line>${b.phase === 'setup' ? toks.map((m, i) => `<span class="${i < b.progress ? 'is-done' : ''}">${esc(m)}</span>`).join(' ') : esc(t(b.phase === 'ready' ? 'alg.btReady' : 'alg.btGo'))}</p>`;
        }
        function bindCube() {
            const D = S.drill;
            if (!btOn() || !D.bt) return;
            S.btOff = root.CubeBT.onMove(m => {
                if (!TR.visible(el) || !S.timer) return;
                const r = D.bt.feed(m);
                if (r === 'start') S.timer.start();
                else if (r === 'solved') S.timer.end();
                else if (r === 'setup' || r === 'ready') {
                    const line = el.querySelector('[data-bt-line]');
                    if (line) line.outerHTML = btLine();
                }
            });
        }
        function bindTimer() {
            const D = S.drill;
            if (!D || !D.cur) return;
            bindCube();
            S.timer = TR.timer({
                el: el.querySelector('#tr-alg-time'), pad: el.querySelector('[data-pad]'), active: () => TR.visible(el),
                onStop: ms => {
                    const c = D.cur;
                    if (Prog()) Prog().record(key(c), ms);
                    D.times = [ms].concat(D.times || []).slice(0, 500);
                    if (D.recap) D.recap.times.push({ name: c.name, ms });
                    D.last = { c, ms };
                    drillNext(); render();
                },
            });
        }

        // ---- Recognise
        function recNext() {
            const pool = chosen();
            const R = S.rec || (S.rec = { n: 0, ok: 0, ms: 0, last: null });
            const c = TR.pick(pool.length > 1 && R.cur ? pool.filter(x => x !== R.cur.c) : pool);
            if (p.rec === 'auf' && set().kind === 'll') {
                const q = Math.floor(Math.random() * 4);
                R.cur = { c, q, right: aufAnswers(caseLL(c.alg).ll, q) };
            } else {
                const k = Math.max(2, Math.min(10, +p.options || 6));
                const same = TR.shuffle(set().cases.filter(x => x !== c && x.group === c.group));
                const other = TR.shuffle(set().cases.filter(x => x !== c && x.group !== c.group));
                const choices = TR.shuffle([c].concat(same.concat(other).slice(0, k - 1)));
                R.cur = { c, q: Math.floor(Math.random() * 4), choices };
            }
            R.t0 = performance.now();
        }
        function recogHtml() {
            if (!S.rec || !S.rec.cur) recNext();
            const R = S.rec, cur = R.cur;
            const opts = `<div class="tr-opts">
                <label class="tr-opt">${esc(t('alg.m.recog'))}${seg('rec', p.rec, [['name', 'alg.rec.name'], ['auf', 'alg.rec.auf']])}</label>
                ${p.rec === 'name' ? `<label class="tr-opt">${esc(t('alg.options'))}<input type="number" class="form-input" data-num="options" min="2" max="10" value="${p.options}"></label>` : ''}
                <label class="tr-opt">${esc(t('alg.flash'))}<input type="number" class="form-input" data-num="flash" min="0" max="2" step="0.1" value="${p.flash}"></label>
            </div>`;
            const byAuf = p.rec === 'auf' && set().kind === 'll';
            const answers = byAuf
                ? [0, 1, 2, 3].map((q, i) => `<button type="button" class="btn btn-secondary" data-recans="${q}"><kbd>${i + 1}</kbd> ${esc(q ? auf(q) : t('alg.noAuf'))}</button>`).join('')
                : cur.choices.map((x, i) => `<button type="button" class="btn btn-secondary" data-recans="${esc(x.name)}">${i < 9 ? `<kbd>${i + 1}</kbd> ` : ''}${esc(x.name)}</button>`).join('');
            return opts + `<div class="tr-panel tr-center">
                <p class="tr-score">${esc(t('alg.score', { ok: R.ok, n: R.n, s: R.n ? (R.ms / R.n / 1000).toFixed(2) : '0.00' }))}</p>
                <div data-flash="1">${picture(set(), cur.c, cur.q)}</div>
                <p>${esc(t(byAuf ? 'alg.q.auf' : 'alg.q.name'))}${byAuf ? ` <b>${esc(cur.c.name)}</b>` : ''}</p>
                <div class="${byAuf ? 'tr-answers' : 'tr-choices'}">${answers}</div>
                ${R.last ? `<p class="${R.last.ok ? 'tr-ok' : 'tr-bad'}">${esc(R.last.ok ? t('alg.right') : t('alg.wrongWas', { x: R.last.right }))}</p>` : ''}
            </div>`;
        }
        function recAnswer(v) {
            const R = S.rec; if (!R || !R.cur) return;
            const cur = R.cur;
            let ok, right;
            if (cur.right) { ok = cur.right.includes(+v); right = cur.right.map(q => (q ? auf(q) : t('alg.noAuf'))).join(' / '); }
            else { ok = v === cur.c.name; right = cur.c.name; }
            R.n++; if (ok) R.ok++; R.ms += performance.now() - R.t0;
            R.last = { ok, right };
            recNext(); render();
        }

        // ---- Predict
        const plls = () => { const P = A && A['3x3'] && A['3x3'].PLL; return Array.isArray(P) ? P.filter(x => x.alg && x.alg !== 'skip') : []; };
        const nexts = () => (set().set === 'COLL' ? plls().filter(x => /^(Ua|Ub|H|Z)$/.test(x.name)) : plls());
        function predNext() {
            const pool = chosen();
            const P = S.pred || (S.pred = { n: 0, ok: 0, ms: 0, last: null });
            const c = TR.pick(pool);
            const list = nexts();
            const nx = Math.random() < 1 / (list.length + 1) ? null : TR.pick(list);
            const pre = Math.floor(Math.random() * 4);
            P.cur = { c, ll: predictLL(c.alg, nx ? nx.alg : '', pre).ll, right: whichPLL(c.alg, nx ? nx.alg : '', pre, list) };
            P.t0 = performance.now();
        }
        function predictHtml() {
            if (!/^(OLL|COLL)$/.test(set().set)) return `<p class="tr-panel">${esc(t('alg.predictOnly'))}</p>`;
            if (!S.pred || !S.pred.cur) predNext();
            const P = S.pred, cur = P.cur;
            const names = nexts().map(x => x.name).concat('skip');
            return `<div class="tr-panel tr-center">
                <p class="tr-score">${esc(t('alg.score', { ok: P.ok, n: P.n, s: P.n ? (P.ms / P.n / 1000).toFixed(2) : '0.00' }))}</p>
                ${TR.llSvg(cur.ll, cur.c.name)}
                <p>${esc(t('alg.q.predict', { name: cur.c.name }))}</p><p class="tr-alg tr-muted">${esc(cur.c.alg)}</p>
                <div class="tr-choices">${names.map(n => `<button type="button" class="btn btn-secondary" data-predans="${esc(n)}">${esc(n === 'skip' ? t('alg.skip') : n)}</button>`).join('')}</div>
                ${P.last ? `<p class="${P.last.ok ? 'tr-ok' : 'tr-bad'}">${esc(P.last.ok ? t('alg.right') : t('alg.wrongWas', { x: P.last.right === 'skip' ? t('alg.skip') : P.last.right }))}</p>` : ''}
            </div>`;
        }
        function predAnswer(v) {
            const P = S.pred; if (!P || !P.cur) return;
            const ok = v === P.cur.right;
            P.n++; if (ok) P.ok++; P.ms += performance.now() - P.t0;
            P.last = { ok, right: P.cur.right };
            predNext(); render();
        }

        // ---- Review
        function reviewHtml() {
            const rows = chosen().map(c => ({ c, st: Prog() ? Prog().stats(key(c)) : { status: 'new', count: 0, average: null, best: null } }));
            const by = {
                avg: (a, b) => (b.st.average || 0) - (a.st.average || 0),
                count: (a, b) => a.st.count - b.st.count,
                status: (a, b) => ['new', 'learning', 'known'].indexOf(a.st.status) - ['new', 'learning', 'known'].indexOf(b.st.status),
                name: (a, b) => a.c.name.localeCompare(b.c.name, 'en', { numeric: true }),
            }[S.sort];
            rows.sort(by);
            const sortSeg = `<div class="tr-seg">${[['avg', 'alg.col.avg'], ['count', 'alg.col.count'], ['status', 'alg.col.status'], ['name', 'alg.col.case']].map(([v, k]) => `<button type="button" class="tr-chip" data-sort="${v}" aria-pressed="${S.sort === v}">${esc(t(k))}</button>`).join('')}</div>`;
            return `<div class="tr-panel">
                <div class="tr-opts"><label class="tr-opt">${esc(t('alg.sort'))}${sortSeg}</label></div>
                <div style="overflow:auto"><table class="tr-table"><thead><tr><th>${esc(t('alg.col.case'))}</th><th>${esc(t('alg.col.status'))}</th><th>${esc(t('alg.col.count'))}</th><th>${esc(t('alg.col.avg'))}</th><th>${esc(t('alg.col.best'))}</th></tr></thead>
                <tbody>${rows.map(r => `<tr><td><b>${esc(r.c.name)}</b><br><span class="tr-muted">${esc(r.c.alg)}</span>${mineHtml(r.c)}</td>
                    <td><select class="form-input" data-status-of="${esc(r.c.name)}">${['new', 'learning', 'known'].map(s => `<option value="${s}"${r.st.status === s ? ' selected' : ''}>${esc(t('alg.st.' + s))}</option>`).join('')}</select></td>
                    <td class="num">${r.st.count}</td><td class="num">${r.st.average ? TR.fmt(r.st.average) : '—'}</td><td class="num">${r.st.best ? TR.fmt(r.st.best) : '—'}</td></tr>`).join('')}</tbody></table></div>
                <p><button type="button" class="tr-chip" data-resettimes="1">${esc(t('alg.resetTimes'))}</button></p>
            </div>`;
        }

        // ---- events
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            const d = b.dataset;
            if (d.pad) return; // the timer handles it
            if (d.usealg) { saveMine(d.for, d.usealg); return; }
            if (d.set) { p[d.set] = /^\d+$/.test(d.val) ? +d.val : d.val; save(); if (d.set === 'sub') S.drill = null; if (d.set === 'rec') S.rec = null; render(); }
            else if (d.case) { if (S.sel.has(d.case)) S.sel.delete(d.case); else S.sel.add(d.case); saveSel(); resetModes(); render(); }
            else if (d.sel) {
                if (d.sel === 'all') S.sel = new Set(set().cases.map(c => c.name));
                else if (d.sel === 'none') S.sel = new Set();
                else S.sel = new Set(set().cases.filter(c => status(c) === d.sel).map(c => c.name));
                saveSel(); resetModes(); render();
            }
            else if (d.selgroup !== undefined) {
                const g = set().cases.filter(c => c.group === d.selgroup);
                const allOn = g.every(c => S.sel.has(c.name));
                g.forEach(c => (allOn ? S.sel.delete(c.name) : S.sel.add(c.name)));
                saveSel(); resetModes(); render();
            }
            else if (d.savepreset) {
                const name = (root.prompt ? root.prompt(t('alg.presetName')) : '') || '';
                if (!name.trim()) return;
                const pr = TR.load('algs_presets_' + set().id, {}); pr[name.trim().slice(0, 40)] = Array.from(S.sel);
                TR.save('algs_presets_' + set().id, pr); render();
            }
            else if (d.preset) { const pr = TR.load('algs_presets_' + set().id, {}); if (pr[d.preset]) { S.sel = new Set(pr[d.preset]); saveSel(); resetModes(); render(); } }
            else if (d.delpreset) { const pr = TR.load('algs_presets_' + set().id, {}); delete pr[d.delpreset]; TR.save('algs_presets_' + set().id, pr); render(); }
            else if (d.learnshow) { S.learn.shown = true; render(); }
            else if (d.learn) learnRate(d.learn === 'hit');
            else if (d.learnagain) { S.learn = null; render(); }
            else if (d.recapagain) { S.drill = null; render(); }
            else if (d.recans !== undefined) recAnswer(d.recans);
            else if (d.predans) predAnswer(d.predans);
            else if (d.sort) { S.sort = d.sort; render(); }
            else if (d.resettimes) {
                const keys = chosen().map(key);
                const everywhere = root.ChqSync && root.ChqSync.signedIn()
                    ? '\n\n' + siteText('algs.prog.resetAccount') : '';
                if (Prog() && keys.length && (!root.confirm || root.confirm(t('alg.resetAsk', { n: keys.length }) + everywhere))) { Prog().reset(keys); render(); }
            }
        });
        el.addEventListener('toggle', e => {
            const d = e.target.dataset;
            if (d && d.fingers !== undefined) {
                if (S.fing) { S.fing.destroy(); S.fing = null; }
                const c = set().cases.find(x => x.name === d.fingers);
                if (e.target.open && c && TR.fingers) S.fing = TR.fingers.panel(e.target.querySelector('[data-fing]'), { alg: c.alg, name: c.name, id: `${set().event}|${set().set}|${c.name}`, autoplay: true });
                return;
            }
        }, true);
        el.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.keepopen; if (k) S.open[k] = e.target.open; }, true);
        el.addEventListener('change', e => {
            const x = e.target, d = x.dataset;
            if (d.pick === 'set') { p.set = x.value; save(); loadSel(); resetModes(); render(); return; }
            if (d.statusOf) { const c = set().cases.find(y => y.name === d.statusOf); if (c && Prog()) Prog().setStatus(key(c), x.value); return; }
            if (d.mine) { saveMine(d.mine, x.value); return; }
            if (d.bool) { p[d.bool] = x.checked; if (d.bool === 'auf' && S.drill && S.drill.cur) S.drill.scr = setup(S.drill.cur.alg, p.auf); }
            else if (d.num) {
                const lim = { repeat: [1, 10], newChance: [30, 70], options: [2, 10], flash: [0, 2] }[d.num];
                const v = parseFloat(x.value);
                p[d.num] = Math.max(lim[0], Math.min(lim[1], Number.isFinite(v) ? v : lim[0]));
                if (d.num === 'options') S.rec = null;
            } else return;
            save(); render();
        });
        const onKey = e => {
            if (!TR.visible(el) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
            if (p.mode === 'learn' && S.learn && S.learn.queue.length) {
                if (e.key === ' ' && !S.learn.shown) { e.preventDefault(); S.learn.shown = true; render(); }
                else if (S.learn.shown && (e.key === '1' || e.key === '2')) { e.preventDefault(); learnRate(e.key === '2'); }
            } else if (p.mode === 'recog' && S.rec && S.rec.cur && /^[1-9]$/.test(e.key)) {
                const i = +e.key - 1;
                if (S.rec.cur.right && i < 4) { e.preventDefault(); recAnswer(String(i)); }
                else if (S.rec.cur.choices && S.rec.cur.choices[i]) { e.preventDefault(); recAnswer(S.rec.cur.choices[i].name); }
            }
        };
        document.addEventListener('keydown', onKey);
        loadSel(); render();
        return {
            pause() { if (S.timer) S.timer.stop(); },
            leave() { if (S.timer) S.timer.destroy(); if (S.btOff) S.btOff(); if (S.fing) S.fing.destroy(); clearTimeout(S.flashT); document.removeEventListener('keydown', onKey); },
        };
    }

    TR.register({ id: 'algs', cat: 'algs', title: 'alg.title', desc: 'alg.desc', mount });
    TR.algs = { refresh, forSlot, f2lState, buildSets, deriveColl, edgesSolved, caseLL, setup, aufAnswers, predictLL, whichPLL, groupOf, picture };
})(typeof window !== 'undefined' ? window : globalThis);
