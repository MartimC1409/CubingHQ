/* ============================================================
   CubingHQ — Trainer: algorithm course (step by step, mobile first)
   ------------------------------------------------------------
   A path of short lessons per course (PLL, OLL, COLL, ZBLL): each
   lesson brings two to four new cases and goes through them in small
   exercises: meet the case, recognise it, pick its algorithm, build
   the algorithm from tiles and do it on the cube. A wrong answer
   comes back at the end of the lesson. A checkpoint closes each unit
   and "skip ahead" tests a block of units at once.

   Around it: experience points, a daily goal, a streak of days,
   hearts (lost on mistakes, back with time or with practice) and a
   strength per case that drops with time, so "Practise" brings the
   weakest and the overdue ones back.

   "Do it on the cube" follows a Bluetooth smart cube when one is
   connected (cube-bt.js: setup, then the timer starts on the first
   move and stops when the cube is solved); otherwise a tap timer and
   an honest "got it / missed it".

   Status and times go through AlgProgress with the same keys as the
   Algorithms page and the other trainers. The course building, the
   exercise maker and the score keeping are pure and checked by
   scripts/test_trainers.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR || !TR.algs) return;
    const Core = TR.Core;
    const { t, esc } = TR;

    TR.text({
        en: {
            'path.title': 'Algorithm course', 'path.desc': 'Learn PLL, OLL, COLL and ZBLL in short lessons, with streaks, hearts and a daily goal. Works with a Bluetooth smart cube.',
            'path.unit': 'Unit {n}', 'path.checkpoint': 'Checkpoint', 'path.lesson': 'Lesson {n}', 'path.start': 'Start', 'path.again': 'Practise again',
            'path.skip': 'Skip here', 'path.skipAsk': 'A test on the cases before this unit. Pass it and everything before is marked done.',
            'path.practice': 'Practise', 'path.practiceDesc': 'Weak and overdue cases. +1 heart.', 'path.practiceNone': 'Finish a lesson first: practice uses the cases you have met.',
            'path.streak': '{n}-day streak', 'path.streak1': '1-day streak', 'path.xpToday': '{x} of {g} XP today', 'path.hearts': '{n} hearts', 'path.heartsInf': 'Unlimited hearts',
            'path.nextHeart': 'Next heart in {m} min', 'path.noHearts': 'Out of hearts', 'path.noHeartsDesc': 'Practise to win one back, or wait {m} min.',
            'path.settings': 'Settings', 'path.goal': 'Daily goal (XP)', 'path.unlimited': 'Unlimited hearts', 'path.cubeEx': 'Exercises on the cube', 'path.reset': 'Reset this course',
            'path.resetAsk': 'Reset the progress of this course?', 'path.done': '{d} of {n} lessons',
            'path.q.intro': 'New case', 'path.q.name': 'Which case is this?', 'path.q.spot': 'Which case does this algorithm solve?',
            'path.q.pick': 'Which algorithm solves this case?', 'path.q.build': 'Build the algorithm', 'path.q.do': 'Do it on the cube',
            'path.introTip': 'Do it slowly a few times, then look away and say it in your head.',
            'path.check': 'Check', 'path.continue': 'Continue', 'path.gotIt': 'Got it',
            'path.ok1': 'Nice!', 'path.ok2': 'Correct!', 'path.ok3': 'Great!', 'path.ok4': 'Spot on!',
            'path.bad': 'Correct answer:', 'path.again2': 'It comes back at the end.',
            'path.tapTiles': 'Tap the tiles in order.', 'path.clear': 'Clear',
            'path.close': 'Close', 'path.quitAsk': 'Leave the lesson? This lesson\'s progress is lost.',
            'path.end': 'Lesson complete!', 'path.endCp': 'Checkpoint passed!', 'path.endPractice': 'Practice done!', 'path.endJump': 'Skipped ahead!',
            'path.xp': 'XP', 'path.accuracy': 'Accuracy', 'path.time': 'Time', 'path.goalMet': 'Daily goal reached!', 'path.heartBack': '+1 heart',
            'path.failed': 'Out of hearts', 'path.failedDesc': 'This lesson stops here. Practise to win a heart back.',
            'path.do.setup': 'Set up the case (yellow on top, green in front):', 'path.do.ready': 'Ready: the timer starts with your first move.',
            'path.do.solving': 'Solving…', 'path.do.solved': 'Solved in {t} ({m} moves)', 'path.do.resync': 'The cube is solved (re-sync)',
            'path.do.tap': 'Set it up, then tap the timer to start and again when done.', 'path.do.how': 'How did it go?',
            'path.do.hit': 'Got it', 'path.do.miss': 'Missed it', 'path.do.later': 'No cube now', 'path.do.showAlg': 'Show the algorithm',
            'bt.title': 'Bluetooth cube', 'bt.connect': 'Connect a cube', 'bt.disconnect': 'Disconnect', 'bt.connecting': 'Connecting…',
            'bt.connected': 'Connected: {name}', 'bt.connectedNoName': 'Cube connected', 'bt.shared': '(the timer\'s cube)', 'bt.off': 'No cube connected',
            'bt.cubes': 'Works with GAN, GoCube / Rubik\'s Connected, Giiker and other cubes that cubing.js knows.',
            'bt.unsupported': 'This browser cannot reach Bluetooth devices.', 'bt.cancelled': 'No cube chosen.', 'bt.failed': 'Could not connect: {m}',
            'bt.insecure': 'Bluetooth needs the page over HTTPS.', 'bt.here': 'Your device',
            'bt.ios': 'iPhone and iPad', 'bt.iosText': 'Safari, Chrome and every other iOS browser leave Bluetooth out. Install a browser with Web Bluetooth (for example Bluefy, free on the App Store), open this page in it and connect from there.',
            'bt.copy': 'Copy the link to this page', 'bt.copied': 'Link copied',
            'bt.android': 'Android', 'bt.androidText': 'Use Chrome (or Edge, Opera, Samsung Internet). Turn Bluetooth on and allow "Nearby devices" (and location on older Android) when asked.',
            'bt.pc': 'Computer', 'bt.pcText': 'Use Chrome or Edge on Windows, macOS, Linux or ChromeOS. Firefox and Safari do not have Web Bluetooth.',
            'bt.tip': 'Start with the cube solved, white on top and green in front. If the course loses track, solve the cube and press re-sync.',
        },
        pt: {
            'path.title': 'Curso de algoritmos', 'path.desc': 'Aprende PLL, OLL, COLL e ZBLL em lições curtas, com sequência de dias, corações e meta diária. Funciona com cubo Bluetooth.',
            'path.unit': 'Unidade {n}', 'path.checkpoint': 'Teste da unidade', 'path.lesson': 'Lição {n}', 'path.start': 'Começar', 'path.again': 'Praticar outra vez',
            'path.skip': 'Saltar para aqui', 'path.skipAsk': 'Um teste aos casos antes desta unidade. Se passares, tudo o que vem antes fica feito.',
            'path.practice': 'Praticar', 'path.practiceDesc': 'Casos fracos e atrasados. +1 coração.', 'path.practiceNone': 'Acaba primeiro uma lição: a prática usa os casos que já viste.',
            'path.streak': '{n} dias seguidos', 'path.streak1': '1 dia seguido', 'path.xpToday': '{x} de {g} XP hoje', 'path.hearts': '{n} corações', 'path.heartsInf': 'Corações ilimitados',
            'path.nextHeart': 'Próximo coração em {m} min', 'path.noHearts': 'Sem corações', 'path.noHeartsDesc': 'Pratica para ganhar um, ou espera {m} min.',
            'path.settings': 'Definições', 'path.goal': 'Meta diária (XP)', 'path.unlimited': 'Corações ilimitados', 'path.cubeEx': 'Exercícios no cubo', 'path.reset': 'Recomeçar este curso',
            'path.resetAsk': 'Apagar o progresso deste curso?', 'path.done': '{d} de {n} lições',
            'path.q.intro': 'Caso novo', 'path.q.name': 'Que caso é este?', 'path.q.spot': 'Que caso resolve este algoritmo?',
            'path.q.pick': 'Que algoritmo resolve este caso?', 'path.q.build': 'Monta o algoritmo', 'path.q.do': 'Faz no cubo',
            'path.introTip': 'Faz devagar algumas vezes; depois desvia o olhar e di-lo de cabeça.',
            'path.check': 'Verificar', 'path.continue': 'Continuar', 'path.gotIt': 'Percebi',
            'path.ok1': 'Boa!', 'path.ok2': 'Certo!', 'path.ok3': 'Excelente!', 'path.ok4': 'Em cheio!',
            'path.bad': 'Resposta certa:', 'path.again2': 'Volta no fim da lição.',
            'path.tapTiles': 'Toca nas peças pela ordem.', 'path.clear': 'Limpar',
            'path.close': 'Fechar', 'path.quitAsk': 'Sair da lição? Perdes o progresso desta lição.',
            'path.end': 'Lição concluída!', 'path.endCp': 'Unidade concluída!', 'path.endPractice': 'Prática feita!', 'path.endJump': 'Saltaste em frente!',
            'path.xp': 'XP', 'path.accuracy': 'Acerto', 'path.time': 'Tempo', 'path.goalMet': 'Meta diária cumprida!', 'path.heartBack': '+1 coração',
            'path.failed': 'Sem corações', 'path.failedDesc': 'Esta lição acaba aqui. Pratica para ganhar um coração.',
            'path.do.setup': 'Faz o setup do caso (amarelo em cima, verde à frente):', 'path.do.ready': 'Pronto: o tempo começa com o primeiro movimento.',
            'path.do.solving': 'A resolver…', 'path.do.solved': 'Resolvido em {t} ({m} movimentos)', 'path.do.resync': 'O cubo está resolvido (sincronizar)',
            'path.do.tap': 'Faz o setup e toca no tempo para começar e outra vez no fim.', 'path.do.how': 'Como correu?',
            'path.do.hit': 'Saiu bem', 'path.do.miss': 'Falhei', 'path.do.later': 'Agora não tenho cubo', 'path.do.showAlg': 'Mostrar o algoritmo',
            'bt.title': 'Cubo Bluetooth', 'bt.connect': 'Ligar um cubo', 'bt.disconnect': 'Desligar', 'bt.connecting': 'A ligar…',
            'bt.connected': 'Ligado: {name}', 'bt.connectedNoName': 'Cubo ligado', 'bt.shared': '(o cubo do cronómetro)', 'bt.off': 'Nenhum cubo ligado',
            'bt.cubes': 'Funciona com GAN, GoCube / Rubik\'s Connected, Giiker e outros cubos que o cubing.js conhece.',
            'bt.unsupported': 'Este browser não chega a dispositivos Bluetooth.', 'bt.cancelled': 'Nenhum cubo escolhido.', 'bt.failed': 'Não foi possível ligar: {m}',
            'bt.insecure': 'O Bluetooth precisa da página em HTTPS.', 'bt.here': 'O teu aparelho',
            'bt.ios': 'iPhone e iPad', 'bt.iosText': 'O Safari, o Chrome e todos os outros browsers do iOS não têm Bluetooth. Instala um browser com Web Bluetooth (por exemplo o Bluefy, grátis na App Store), abre esta página nele e liga a partir daí.',
            'bt.copy': 'Copiar o link desta página', 'bt.copied': 'Link copiado',
            'bt.android': 'Android', 'bt.androidText': 'Usa o Chrome (ou Edge, Opera, Samsung Internet). Liga o Bluetooth e permite "Dispositivos próximos" (e a localização nos Android mais antigos) quando pedir.',
            'bt.pc': 'Computador', 'bt.pcText': 'Usa o Chrome ou o Edge no Windows, macOS, Linux ou ChromeOS. O Firefox e o Safari não têm Web Bluetooth.',
            'bt.tip': 'Começa com o cubo resolvido, branco em cima e verde à frente. Se o curso se perder, resolve o cubo e carrega em sincronizar.',
        },
        es: {
            'path.title': 'Curso de algoritmos', 'path.desc': 'Aprende PLL, OLL, COLL y ZBLL en lecciones cortas, con racha de días, corazones y meta diaria. Funciona con cubo Bluetooth.',
            'path.unit': 'Unidad {n}', 'path.checkpoint': 'Prueba de la unidad', 'path.lesson': 'Lección {n}', 'path.start': 'Empezar', 'path.again': 'Practicar otra vez',
            'path.skip': 'Saltar hasta aquí', 'path.skipAsk': 'Una prueba con los casos antes de esta unidad. Si la pasas, todo lo anterior queda hecho.',
            'path.practice': 'Practicar', 'path.practiceDesc': 'Casos flojos y atrasados. +1 corazón.', 'path.practiceNone': 'Termina primero una lección: la práctica usa los casos que ya has visto.',
            'path.streak': 'Racha de {n} días', 'path.streak1': 'Racha de 1 día', 'path.xpToday': '{x} de {g} XP hoy', 'path.hearts': '{n} corazones', 'path.heartsInf': 'Corazones ilimitados',
            'path.nextHeart': 'Próximo corazón en {m} min', 'path.noHearts': 'Sin corazones', 'path.noHeartsDesc': 'Practica para recuperar uno, o espera {m} min.',
            'path.settings': 'Ajustes', 'path.goal': 'Meta diaria (XP)', 'path.unlimited': 'Corazones ilimitados', 'path.cubeEx': 'Ejercicios con el cubo', 'path.reset': 'Reiniciar este curso',
            'path.resetAsk': '¿Borrar el progreso de este curso?', 'path.done': '{d} de {n} lecciones',
            'path.q.intro': 'Caso nuevo', 'path.q.name': '¿Qué caso es este?', 'path.q.spot': '¿Qué caso resuelve este algoritmo?',
            'path.q.pick': '¿Qué algoritmo resuelve este caso?', 'path.q.build': 'Monta el algoritmo', 'path.q.do': 'Hazlo en el cubo',
            'path.introTip': 'Hazlo despacio unas cuantas veces; luego aparta la vista y repítelo de memoria.',
            'path.check': 'Comprobar', 'path.continue': 'Continuar', 'path.gotIt': 'Entendido',
            'path.ok1': '¡Bien!', 'path.ok2': '¡Correcto!', 'path.ok3': '¡Genial!', 'path.ok4': '¡Exacto!',
            'path.bad': 'Respuesta correcta:', 'path.again2': 'Vuelve al final de la lección.',
            'path.tapTiles': 'Toca las piezas en orden.', 'path.clear': 'Borrar',
            'path.close': 'Cerrar', 'path.quitAsk': '¿Salir de la lección? Pierdes el progreso de esta lección.',
            'path.end': '¡Lección completada!', 'path.endCp': '¡Unidad completada!', 'path.endPractice': '¡Práctica hecha!', 'path.endJump': '¡Has saltado adelante!',
            'path.xp': 'XP', 'path.accuracy': 'Acierto', 'path.time': 'Tiempo', 'path.goalMet': '¡Meta diaria cumplida!', 'path.heartBack': '+1 corazón',
            'path.failed': 'Sin corazones', 'path.failedDesc': 'Esta lección termina aquí. Practica para recuperar un corazón.',
            'path.do.setup': 'Haz el setup del caso (amarillo arriba, verde delante):', 'path.do.ready': 'Listo: el tiempo empieza con tu primer movimiento.',
            'path.do.solving': 'Resolviendo…', 'path.do.solved': 'Resuelto en {t} ({m} movimientos)', 'path.do.resync': 'El cubo está resuelto (sincronizar)',
            'path.do.tap': 'Haz el setup y toca el tiempo para empezar y otra vez al terminar.', 'path.do.how': '¿Qué tal ha ido?',
            'path.do.hit': 'Me salió', 'path.do.miss': 'Fallé', 'path.do.later': 'Ahora no tengo cubo', 'path.do.showAlg': 'Mostrar el algoritmo',
            'bt.title': 'Cubo Bluetooth', 'bt.connect': 'Conectar un cubo', 'bt.disconnect': 'Desconectar', 'bt.connecting': 'Conectando…',
            'bt.connected': 'Conectado: {name}', 'bt.connectedNoName': 'Cubo conectado', 'bt.shared': '(el cubo del cronómetro)', 'bt.off': 'Ningún cubo conectado',
            'bt.cubes': 'Funciona con GAN, GoCube / Rubik\'s Connected, Giiker y otros cubos que conoce cubing.js.',
            'bt.unsupported': 'Este navegador no llega a dispositivos Bluetooth.', 'bt.cancelled': 'No se eligió ningún cubo.', 'bt.failed': 'No se pudo conectar: {m}',
            'bt.insecure': 'El Bluetooth necesita la página en HTTPS.', 'bt.here': 'Tu dispositivo',
            'bt.ios': 'iPhone y iPad', 'bt.iosText': 'Safari, Chrome y todos los demás navegadores de iOS no tienen Bluetooth. Instala un navegador con Web Bluetooth (por ejemplo Bluefy, gratis en la App Store), abre esta página en él y conecta desde ahí.',
            'bt.copy': 'Copiar el enlace de esta página', 'bt.copied': 'Enlace copiado',
            'bt.android': 'Android', 'bt.androidText': 'Usa Chrome (o Edge, Opera, Samsung Internet). Activa el Bluetooth y permite "Dispositivos cercanos" (y la ubicación en Android antiguos) cuando lo pida.',
            'bt.pc': 'Ordenador', 'bt.pcText': 'Usa Chrome o Edge en Windows, macOS, Linux o ChromeOS. Firefox y Safari no tienen Web Bluetooth.',
            'bt.tip': 'Empieza con el cubo resuelto, blanco arriba y verde delante. Si el curso se pierde, resuelve el cubo y pulsa sincronizar.',
        },
    });

    // OLL families, named for the unit headers.
    TR.text({
        en: { 'path.f.ocll': 'Cross (OCLL)', 'path.f.corners': 'Corners done', 'path.f.t': 'T shapes', 'path.f.square': 'Squares', 'path.f.c': 'C shapes', 'path.f.w': 'W shapes', 'path.f.p': 'P shapes', 'path.f.i': 'Lines', 'path.f.fish': 'Fish', 'path.f.knight': 'Knights', 'path.f.awkward': 'Awkward', 'path.f.lightning': 'Lightning', 'path.f.bigL': 'Big L', 'path.f.dot': 'Dots', 'path.f.edges': 'Edges only', 'path.f.corners3': 'Corners and edges', 'path.f.diag': 'Diagonal swaps', 'path.f.adj': 'Adjacent swaps' },
        pt: { 'path.f.ocll': 'Cruz (OCLL)', 'path.f.corners': 'Cantos feitos', 'path.f.t': 'Formas em T', 'path.f.square': 'Quadrados', 'path.f.c': 'Formas em C', 'path.f.w': 'Formas em W', 'path.f.p': 'Formas em P', 'path.f.i': 'Linhas', 'path.f.fish': 'Peixes', 'path.f.knight': 'Cavalos', 'path.f.awkward': 'Estranhos', 'path.f.lightning': 'Raios', 'path.f.bigL': 'L grandes', 'path.f.dot': 'Pontos', 'path.f.edges': 'Só arestas', 'path.f.corners3': 'Cantos e arestas', 'path.f.diag': 'Trocas na diagonal', 'path.f.adj': 'Trocas adjacentes' },
        es: { 'path.f.ocll': 'Cruz (OCLL)', 'path.f.corners': 'Esquinas hechas', 'path.f.t': 'Formas de T', 'path.f.square': 'Cuadrados', 'path.f.c': 'Formas de C', 'path.f.w': 'Formas de W', 'path.f.p': 'Formas de P', 'path.f.i': 'Líneas', 'path.f.fish': 'Peces', 'path.f.knight': 'Caballos', 'path.f.awkward': 'Raros', 'path.f.lightning': 'Rayos', 'path.f.bigL': 'L grandes', 'path.f.dot': 'Puntos', 'path.f.edges': 'Solo aristas', 'path.f.corners3': 'Esquinas y aristas', 'path.f.diag': 'Cambios en diagonal', 'path.f.adj': 'Cambios adyacentes' },
    });

    // ---- the courses ------------------------------------------------------------------
    const PLL_UNITS = [
        [['edges', ['Ua', 'Ub', 'H', 'Z']]],
        [['corners3', ['Aa', 'Ab', 'E']]],
        [['adj', ['T', 'F', 'Ja', 'Jb', 'Ra', 'Rb']]],
        [['adj', ['Ga', 'Gb', 'Gc', 'Gd']]],
        [['diag', ['V', 'Y', 'Na', 'Nb']]],
    ];
    const OLL_UNITS = [
        [['ocll', [21, 22, 23, 24, 25, 26, 27]]],
        [['corners', [28, 57]], ['t', [33, 45]], ['square', [5, 6]]],
        [['c', [34, 46]], ['w', [36, 38]]],
        [['p', [31, 32, 43, 44]], ['i', [51, 52, 55, 56]]],
        [['fish', [9, 10, 35, 37]], ['knight', [13, 14, 15, 16]]],
        [['awkward', [29, 30, 41, 42]], ['lightning', [7, 8, 11, 12, 39, 40]]],
        [['bigL', [47, 48, 49, 50, 53, 54]]],
        [['dot', [1, 2, 3, 4, 17, 18, 19, 20]]],
    ];
    const COLL_GROUPS = ['H', 'Pi', 'U', 'T', 'L', 'S', 'AS'];
    const ZBLL_GROUPS = ['T', 'U', 'L', 'Pi', 'H', 'S', 'AS'];

    /** n items into ceil(n/size) runs as even as possible (7 by 2 → 2,2,2,1). */
    function chunk(list, size) {
        const parts = Math.max(1, Math.ceil(list.length / size));
        const out = [];
        let i = 0;
        for (let p = 0; p < parts; p++) {
            const len = Math.ceil((list.length - i) / (parts - p));
            out.push(list.slice(i, i + len));
            i += len;
        }
        return out.filter(x => x.length);
    }
    const byName = cases => { const m = new Map(); cases.forEach(c => m.set(c.name, c)); return m; };

    /** A unit from families [[label, [case names]]]: lessons of `size` new cases, then a checkpoint. */
    function unitOf(courseId, u, families, size, title, sub) {
        const lessons = [];
        families.forEach(([, names]) => chunk(names, size).forEach(part => lessons.push(part)));
        const all = lessons.flat();
        return {
            id: `${courseId}:${u}`, n: u + 1, title, sub,
            lessons: lessons.map((cs, i) => ({ id: `${courseId}:${u}:${i}`, kind: 'lesson', cases: cs })).concat([{ id: `${courseId}:${u}:cp`, kind: 'checkpoint', cases: all }]),
            cases: all,
        };
    }

    /** The courses on the sets of TR.algs.buildSets(ALGORITHMS). */
    function buildCourses(sets) {
        const out = [];
        const get = id => sets.find(s => s.id === id);
        const pll = get('3x3/PLL');
        if (pll) {
            const have = byName(pll.cases);
            const units = PLL_UNITS.map((fams, u) => {
                const f = fams.map(([k, names]) => [k, names.filter(n => have.has(n))]);
                return unitOf('pll', u, f, 2, f.map(x => x[1].join(', ')).join(' · '), f.map(x => 'path.f.' + x[0]));
            });
            out.push({ id: 'pll', label: 'PLL', set: pll, units });
        }
        const oll = get('3x3/OLL');
        if (oll) {
            const have = byName(oll.cases);
            const units = OLL_UNITS.map((fams, u) => {
                const f = fams.map(([k, nums]) => [k, nums.map(n => 'OLL ' + n).filter(n => have.has(n))]);
                return unitOf('oll', u, f, 2, null, f.map(x => 'path.f.' + x[0]));
            });
            out.push({ id: 'oll', label: 'OLL', set: oll, units });
        }
        const coll = get('3x3/COLL');
        if (coll) {
            const groups = COLL_GROUPS.filter(g => coll.cases.some(c => c.group === g));
            const units = groups.map((g, u) => unitOf('coll', u, [[g, coll.cases.filter(c => c.group === g).map(c => c.name)]], 2, `COLL ${g}`, []));
            out.push({ id: 'coll', label: 'COLL', set: coll, units });
        }
        const zbll = get('3x3/ZBLL');
        if (zbll) {
            // One unit per corner case (as COLL), lessons of up to four.
            const collByKey = new Map();
            if (coll) coll.cases.forEach(c => { const x = TR.algs.caseLL(c.alg); if (x) collByKey.set(Core.cornerKey(x.ll), c.name); });
            const units = [];
            ZBLL_GROUPS.forEach(g => {
                const groups = new Map();
                zbll.cases.filter(c => c.group === g).forEach(c => {
                    const x = TR.algs.caseLL(c.alg);
                    const k = x ? Core.cornerKey(x.ll) : 'x';
                    if (!groups.has(k)) groups.set(k, []);
                    groups.get(k).push(c.name);
                });
                let i = 0;
                groups.forEach((names, k) => {
                    i++;
                    const label = collByKey.get(k) || `${g} ${i}`;
                    units.push(unitOf('zbll', units.length, [[g, names]], 4, `ZBLL ${g} · ${label.replace(/^COLL /, '')}`, []));
                });
            });
            out.push({ id: 'zbll', label: 'ZBLL', set: zbll, units });
        }
        return out;
    }

    // ---- exercises --------------------------------------------------------------------
    const tokens = alg => String(alg || '').trim().split(/\s+/).filter(Boolean);
    /** The tiles of an algorithm: one per move, or runs of three when it is longer than nine. */
    function tilesOf(alg) {
        const toks = tokens(alg);
        if (toks.length <= 9) return toks;
        const out = [];
        for (let i = 0; i < toks.length; i += 3) out.push(toks.slice(i, i + 3).join(' '));
        return out;
    }
    const VARIANT = m => m.endsWith("'") ? m.slice(0, -1) : m.endsWith('2') ? m.slice(0, -1) + "'" : m + "'";
    /** Two wrong tiles that look like the right ones. */
    function decoys(tiles, rnd) {
        const out = [];
        for (let k = 0; k < 40 && out.length < 2; k++) {
            const tile = tiles[Math.floor(rnd() * tiles.length)];
            const parts = tile.split(' ');
            const j = Math.floor(rnd() * parts.length);
            parts[j] = VARIANT(parts[j]);
            const d = parts.join(' ');
            if (!tiles.includes(d) && !out.includes(d)) out.push(d);
        }
        return out;
    }
    const sameTiles = (a, b) => a.join(' ').replace(/\s+/g, ' ') === b.join(' ').replace(/\s+/g, ' ');

    function shuffle(a, rnd) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
    /** k others from pool (near ones first), shuffled in with the answer. */
    function options(answer, near, far, k, rnd, val) {
        const v = val || (c => c.name);
        const seen = new Set([v(answer)]);
        const pickFrom = list => shuffle(list, rnd).filter(c => { const x = v(c); if (seen.has(x)) return false; seen.add(x); return true; });
        const others = pickFrom(near).concat(pickFrom(far)).slice(0, k);
        return shuffle([answer].concat(others), rnd);
    }

    /**
     * The exercises of a lesson.
     * lesson: { kind: 'lesson' | 'checkpoint' | 'practice' | 'jump', cases: [names] }
     * ctx: { course, unitCases: [names], rnd, cube: bool }
     */
    function makeExercises(lesson, ctx) {
        const rnd = ctx.rnd || Math.random;
        const all = ctx.course.set.cases;
        const map = byName(all);
        const cs = lesson.cases.map(n => map.get(n)).filter(Boolean);
        const near = (ctx.unitCases || []).map(n => map.get(n)).filter(Boolean);
        const named = ctx.course.id !== 'zbll'; // ZBLL names are numbers: recognise by picture instead
        const ex = [];
        const recog = (c, i) => named && i % 2 === 0
            ? { type: 'name', c: c.name, options: options(c, near, all, 3, rnd).map(x => x.name) }
            : { type: 'spot', c: c.name, options: options(c, near, all, 2, rnd).map(x => x.name) };
        const pick = c => ({ type: 'pick', c: c.name, options: options(c, near, all, 2, rnd, x => x.alg).map(x => x.name) });
        const build = c => { const tiles = tilesOf(c.alg); return { type: 'build', c: c.name, tiles, bank: shuffle(tiles.concat(decoys(tiles, rnd)), rnd) }; };
        const doIt = c => ({ type: 'do', c: c.name });
        if (lesson.kind === 'lesson') {
            cs.forEach(c => { ex.push({ type: 'intro', c: c.name }); ex.push(pick(c)); });
            const mix = [];
            cs.forEach((c, i) => { mix.push(recog(c, i)); mix.push(build(c)); });
            ex.push(...shuffle(mix, rnd));
            if (ctx.cube) cs.forEach(c => ex.push(doIt(c)));
        } else {
            const cap = lesson.kind === 'practice' ? 5 : 8;
            const pool = lesson.kind === 'practice' ? cs.slice(0, cap) : shuffle(cs, rnd).slice(0, cap);
            const mix = [];
            pool.forEach((c, i) => { mix.push(i % 3 === 0 ? pick(c) : recog(c, i)); mix.push(build(c)); });
            ex.push(...shuffle(mix, rnd).slice(0, 12));
            if (ctx.cube) pool.slice(0, 2).forEach(c => ex.push(doIt(c)));
        }
        return ex;
    }

    /** Is the answer right? (intro and do are judged elsewhere) */
    function judge(ex, answer, course) {
        const c = byName(course.set.cases).get(ex.c);
        if (ex.type === 'name' || ex.type === 'spot') return answer === ex.c;
        if (ex.type === 'pick') { const a = byName(course.set.cases).get(answer); return !!a && !!c && a.alg === c.alg; }
        if (ex.type === 'build') return Array.isArray(answer) && sameTiles(answer, ex.tiles);
        return true;
    }

    // ---- score keeping (pure: state in, state out) ------------------------------------
    const MAX_HEARTS = 5;
    const HEART_MS = 30 * 60 * 1000;
    const DAY = 86400000;
    const INTERVALS = [0, 1, 2, 4, 8, 16];   // days until a case is due again, by strength
    const XP = { lesson: 10, perfect: 5, checkpoint: 20, jump: 20, practice: 10 };

    const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const prevDay = ts => { const d = new Date(ts); d.setDate(d.getDate() - 1); return dayKey(d.getTime()); };
    function blank() { return { xp: 0, days: {}, streak: { n: 0, last: '' }, goal: 20, hearts: { n: MAX_HEARTS, at: 0 }, unlimited: false, cube: true, done: {}, cases: {}, course: 'pll' }; }
    function tidy(p) {
        const b = blank();
        const x = Object.assign(b, p && typeof p === 'object' ? p : {});
        ['days', 'done', 'cases'].forEach(k => { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; });
        if (!x.streak || typeof x.streak !== 'object') x.streak = { n: 0, last: '' };
        if (!x.hearts || typeof x.hearts !== 'object') x.hearts = { n: MAX_HEARTS, at: 0 };
        if (![10, 20, 30, 50].includes(x.goal)) x.goal = 20;
        return x;
    }
    /** Hearts now, with one back every 30 min since the last loss. */
    function hearts(p, now) {
        const h = p.hearts;
        if (h.n >= MAX_HEARTS) return { n: MAX_HEARTS, next: 0 };
        const back = Math.floor((now - h.at) / HEART_MS);
        const n = Math.min(MAX_HEARTS, h.n + Math.max(0, back));
        return { n, next: n >= MAX_HEARTS ? 0 : HEART_MS - ((now - h.at) % HEART_MS) };
    }
    function settleHearts(p, now) {
        const h = hearts(p, now);
        if (h.n !== p.hearts.n) {
            const used = Math.floor((now - p.hearts.at) / HEART_MS);
            p.hearts = { n: h.n, at: h.n >= MAX_HEARTS ? 0 : p.hearts.at + used * HEART_MS };
        }
        return p;
    }
    function loseHeart(p, now) {
        if (p.unlimited) return p;
        settleHearts(p, now);
        if (p.hearts.n >= MAX_HEARTS) p.hearts.at = now;
        p.hearts.n = Math.max(0, p.hearts.n - 1);
        return p;
    }
    function gainHeart(p, now) {
        settleHearts(p, now);
        p.hearts.n = Math.min(MAX_HEARTS, p.hearts.n + 1);
        if (p.hearts.n >= MAX_HEARTS) p.hearts.at = 0;
        return p;
    }
    /** Days in a row with XP, as it stands today (0 once a day is missed). */
    function streak(p, now) {
        const today = dayKey(now);
        return p.streak.last === today || p.streak.last === prevDay(now) ? p.streak.n : 0;
    }
    function addXp(p, n, now) {
        const today = dayKey(now);
        p.xp += n;
        p.days[today] = (p.days[today] || 0) + n;
        if (p.streak.last !== today) {
            p.streak = { n: p.streak.last === prevDay(now) ? p.streak.n + 1 : 1, last: today };
        }
        // keep two months of days
        const keys = Object.keys(p.days).sort();
        while (keys.length > 62) delete p.days[keys.shift()];
        return p;
    }
    const xpToday = (p, now) => p.days[dayKey(now)] || 0;
    /** One answer on a case: stronger when right, weaker when wrong; due again by strength. */
    function caseResult(p, key, ok, now) {
        const e = p.cases[key] || { s: 0, due: now };
        e.s = ok ? Math.min(5, e.s + 1) : Math.max(0, e.s - 1);
        e.due = now + INTERVALS[e.s] * DAY;
        p.cases[key] = e;
        return e;
    }
    function meet(p, key, now) { if (!p.cases[key]) p.cases[key] = { s: 0, due: now }; return p.cases[key]; }
    /** Practice: met cases, overdue and weak first. */
    function practicePick(p, keys, now, n) {
        return keys.filter(k => p.cases[k])
            .map(k => ({ k, late: now - p.cases[k].due, s: p.cases[k].s }))
            .sort((a, b) => (b.late >= 0) - (a.late >= 0) || a.s - b.s || b.late - a.late)
            .slice(0, n).map(x => x.k);
    }
    /** The path in order (lessons and checkpoints), and which one is next. */
    function flat(course) { return course.units.flatMap((u, ui) => u.lessons.map(l => Object.assign({ unit: ui }, l))); }
    function nextIndex(course, p) { const f = flat(course); const i = f.findIndex(l => !p.done[l.id]); return i < 0 ? f.length : i; }
    /** Skip ahead to unit u: test on the cases before it; passing marks them done. */
    function jumpLesson(course, p, u) {
        const from = flat(course)[nextIndex(course, p)];
        const start = from ? from.unit : 0;
        const cases = course.units.slice(start, u).flatMap(x => x.cases);
        return { id: `${course.id}:jump${u}`, kind: 'jump', unit: u, cases };
    }
    function markJump(course, p, u) { course.units.slice(0, u).forEach(x => x.lessons.forEach(l => { p.done[l.id] = true; })); return p; }
    function lessonXp(kind, mistakes) { return kind === 'lesson' ? XP.lesson + (mistakes ? 0 : XP.perfect) : XP[kind] || 0; }

    const pure = { buildCourses, chunk, tilesOf, decoys, makeExercises, judge, blank, tidy, hearts, loseHeart, gainHeart, streak, addXp, xpToday, caseResult, meet, practicePick, flat, nextIndex, jumpLesson, markJump, lessonXp, dayKey, MAX_HEARTS, HEART_MS, INTERVALS, XP };
    TR.path = pure;
    // Registered here so the list (and the tests) know it even without a page.
    let mountPage = null;
    TR.register({ id: 'path', cat: 'algs', title: 'path.title', desc: 'path.desc', mount: el => mountPage(el), featured: true, maintenance: true });

    // ---- the page ---------------------------------------------------------------------
    if (typeof document === 'undefined') return;
    const BT = () => root.CubeBT || null;
    const Prog = () => root.AlgProgress || null;

    const I = {
        star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" fill="currentColor"/></svg>',
        check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
        trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="currentColor"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.5-5 0 2 1 3 2 3-1-3 0-6 .5-9z" fill="currentColor"/></svg>',
        bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor"/></svg>',
        heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="currentColor"/></svg>',
        bt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10-5 4V3l5 4L7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
        dumbbell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    };
    const ZIG = [0, 1, 1.4, 1, 0, -1, -1.4, -1];

    let COURSES = null;
    const courses = () => {
        if (!COURSES) { try { COURSES = buildCourses(TR.algs.buildSets(typeof ALGORITHMS !== 'undefined' ? ALGORITHMS : root.ALGORITHMS)); } catch (e) { console.warn('[path]', e); COURSES = []; } }
        return COURSES;
    };
    const keyOf = (course, name) => { const P = Prog(); return P ? P.key('3x3', course.set.set, name) : `3x3|${course.set.set}|${name}`; };
    const caseOf = (course, name) => course.set.cases.find(c => c.name === name);
    /** The picture of a case; `quiz` drops its name from the label (it would give the answer away). */
    const pic = (course, name, quiz) => { const c = caseOf(course, name); const s = c ? TR.algs.picture(course.set, c) : ''; return quiz ? s.replace(/aria-label="[^"]*"/, 'aria-label=""') : s; };
    const streakText = n => (n === 1 ? t('path.streak1') : t('path.streak', { n }));
    const algHtml = alg => `<span class="tp-alg">${tokens(alg).map(m => `<span>${esc(m)}</span>`).join(' ')}</span>`;

    function mount(el) {
        let P = tidy(TR.load('path', null));
        const save = () => TR.save('path', P);
        const S = { panel: '', L: null, overlay: null, unsub: [], keyFn: null, tick: 0 };
        const course = () => courses().find(c => c.id === P.course) || courses()[0];

        // ---- smart cube ----
        function btState() { const b = BT(); return b ? b.state() : { connected: false }; }
        function btPanel() {
            const b = BT();
            const pf = b ? b.platform() : { os: 'desktop', bluetooth: false, secure: true };
            const st = btState();
            const block = (os, title, text, extra) => `<details class="tp-bt-os"${pf.os === os ? ' open' : ''}><summary>${esc(t(title))}${pf.os === os ? ` <span class="tp-here">${esc(t('bt.here'))}</span>` : ''}</summary><p>${esc(t(text))}</p>${extra || ''}</details>`;
            const msg = st.connected ? '' : !pf.secure ? t('bt.insecure') : !pf.bluetooth ? t('bt.unsupported') : '';
            return `<div class="tp-bt">
                <div class="tp-bt-row"><span class="tp-bt-dot${st.connected ? ' is-on' : ''}"></span>
                    <strong>${esc(st.connected ? (st.name ? t('bt.connected', { name: st.name }) : t('bt.connectedNoName')) : st.connecting ? t('bt.connecting') : t('bt.off'))}</strong>
                    ${st.shared ? `<span class="tr-muted">${esc(t('bt.shared'))}</span>` : ''}</div>
                <div class="tp-bt-row">
                    ${st.connected ? `<button type="button" class="btn btn-secondary" data-bt="off">${esc(t('bt.disconnect'))}</button><button type="button" class="btn btn-secondary" data-bt="sync">${esc(t('path.do.resync'))}</button>`
                        : `<button type="button" class="btn btn-primary" data-bt="on"${pf.bluetooth && !st.connecting ? '' : ' disabled'}>${esc(t('bt.connect'))}</button>`}
                </div>
                ${msg ? `<p class="tp-bt-msg">${esc(msg)}</p>` : ''}<p class="tp-bt-msg" data-bt-err hidden></p>
                ${block('ios', 'bt.ios', 'bt.iosText', `<button type="button" class="btn btn-secondary" data-bt="copy">${esc(t('bt.copy'))}</button>`)}
                ${block('android', 'bt.android', 'bt.androidText')}
                ${block('desktop', 'bt.pc', 'bt.pcText')}
                <p class="tr-muted">${esc(t('bt.cubes'))} ${esc(t('bt.tip'))}</p>
            </div>`;
        }
        async function btAction(kind, scope) {
            const b = BT();
            if (!b) return;
            const err = scope.querySelector('[data-bt-err]');
            if (kind === 'on') {
                try { await b.connect(); } catch (e) {
                    if (err) { err.hidden = false; err.textContent = e.code === 'unsupported' ? t('bt.unsupported') : e.code === 'cancelled' ? t('bt.cancelled') : t('bt.failed', { m: e.message || '' }); }
                    return;
                }
            } else if (kind === 'off') b.disconnect();
            else if (kind === 'sync') { if (S.L && S.L.tracker) S.L.tracker.markSolved(); if (S.L) renderEx(); }
            else if (kind === 'copy') {
                const done = () => { const x = scope.querySelector('[data-bt="copy"]'); if (x) x.textContent = t('bt.copied'); };
                try { navigator.clipboard.writeText(location.href).then(done, () => {}); } catch (e) { /* no clipboard */ }
            }
        }

        // ---- the path ----
        function render() {
            const now = Date.now();
            settleHearts(P, now);
            const cs = courses();
            const C = course();
            if (!C) { el.innerHTML = `<p class="tr-muted">${esc(t('alg.noCases'))}</p>`; return; }
            const f = flat(C);
            const next = nextIndex(C, P);
            const h = hearts(P, now);
            const today = xpToday(P, now);
            const goalPct = Math.min(100, Math.round(today / P.goal * 100));
            const st = btState();
            let idx = 0;
            const units = C.units.map((u, ui) => {
                const first = idx;
                const locked = first > next;
                const nodes = u.lessons.map((l, li) => {
                    const i = idx++;
                    const state = P.done[l.id] ? 'done' : i === next ? 'now' : 'locked';
                    const icon = l.kind === 'checkpoint' ? I.trophy : state === 'done' ? I.check : state === 'now' ? I.star : I.lock;
                    const label = l.kind === 'checkpoint' ? t('path.checkpoint') : `${t('path.lesson', { n: li + 1 })}: ${l.cases.join(', ')}`;
                    return `<div class="tp-node-wrap${state === 'now' ? ' is-now' : ''}" style="--x:${ZIG[i % ZIG.length]}">
                        ${state === 'now' ? `<span class="tp-bubble">${esc(t('path.start'))}</span>` : ''}
                        <button type="button" class="tp-node is-${state}${l.kind === 'checkpoint' ? ' is-cp' : ''}" data-lesson="${esc(l.id)}" aria-label="${esc(label)}" title="${esc(label)}"${state === 'locked' ? ' aria-disabled="true"' : ''}>${icon}</button>
                    </div>`;
                }).join('');
                const sub = (u.sub || []).map(k => t(k)).join(' · ');
                const title = u.title || u.cases.map(n => n.replace('OLL ', '')).join(', ');
                return `<section class="tp-unit${locked ? ' is-locked' : ''}" style="--hue:${(ui * 47 + 140) % 360}">
                    <header class="tp-unit-head">
                        <div><span class="tp-unit-k">${esc(t('path.unit', { n: u.n }))}${sub ? ' · ' + esc(sub) : ''}</span><h3>${esc(title)}</h3></div>
                        ${locked ? `<button type="button" class="tp-skip" data-jump="${ui}" title="${esc(t('path.skipAsk'))}">${esc(t('path.skip'))}</button>` : ''}
                    </header>
                    <div class="tp-nodes">${nodes}</div>
                </section>`;
            }).join('');
            const doneN = f.filter(l => P.done[l.id]).length;
            el.innerHTML = `<div class="tp">
                <div class="tp-top">
                    <div class="tp-courses" role="group">${cs.map(c => { const ff = flat(c); const d = ff.filter(l => P.done[l.id]).length; return `<button type="button" class="tp-course" data-course="${c.id}" aria-pressed="${c.id === C.id}">${esc(c.label)}<small>${Math.round(d / ff.length * 100)}%</small></button>`; }).join('')}</div>
                    <div class="tp-stats">
                        <span class="tp-stat tp-streak${streak(P, now) ? ' is-on' : ''}" title="${esc(streakText(streak(P, now)))}">${I.flame}${streak(P, now)}</span>
                        <span class="tp-stat tp-xp" title="${esc(t('path.xpToday', { x: today, g: P.goal }))}">${I.bolt}<span class="tp-goal"><i style="width:${goalPct}%"></i></span>${today}/${P.goal}</span>
                        <span class="tp-stat tp-heart" title="${esc(P.unlimited ? t('path.heartsInf') : h.n < MAX_HEARTS ? t('path.nextHeart', { m: Math.ceil(h.next / 60000) }) : t('path.hearts', { n: h.n }))}">${I.heart}${P.unlimited ? '∞' : h.n}</span>
                        <button type="button" class="tp-stat tp-btbtn${st.connected ? ' is-on' : ''}" data-panel="bt" aria-pressed="${S.panel === 'bt'}" aria-label="${esc(t('bt.title'))}" title="${esc(t('bt.title'))}">${I.bt}</button>
                        <button type="button" class="tp-stat" data-panel="set" aria-pressed="${S.panel === 'set'}" aria-label="${esc(t('path.settings'))}" title="${esc(t('path.settings'))}">${I.gear}</button>
                    </div>
                </div>
                ${S.panel === 'bt' ? `<div class="tp-panel">${btPanel()}</div>` : ''}
                ${S.panel === 'set' ? `<div class="tp-panel tp-set">
                    <label class="tr-opt">${esc(t('path.goal'))}<select data-set="goal">${[10, 20, 30, 50].map(g => `<option value="${g}"${g === P.goal ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
                    <label class="tp-check"><input type="checkbox" data-set="unlimited"${P.unlimited ? ' checked' : ''}> ${esc(t('path.unlimited'))}</label>
                    <label class="tp-check"><input type="checkbox" data-set="cube"${P.cube ? ' checked' : ''}> ${esc(t('path.cubeEx'))}</label>
                    <button type="button" class="btn btn-secondary" data-set="reset">${esc(t('path.reset'))}</button>
                </div>` : ''}
                <div class="tp-head2">
                    <span class="tr-muted">${esc(t('path.done', { d: doneN, n: f.length }))}</span>
                    <button type="button" class="tp-practice" data-practice="1">${I.dumbbell}<span><strong>${esc(t('path.practice'))}</strong><small>${esc(t('path.practiceDesc'))}</small></span></button>
                </div>
                <p class="tr-muted" data-path-msg hidden></p>
                <div class="tp-path">${units}</div>
            </div>`;
            const now2 = el.querySelector('.tp-node.is-now');
            if (now2 && !S.scrolled) { S.scrolled = true; setTimeout(() => { try { now2.scrollIntoView({ block: 'center' }); } catch (e) { /* old browser */ } }, 0); }
        }
        function say(msg) { const m = el.querySelector('[data-path-msg]'); if (m) { m.hidden = false; m.textContent = msg; } }

        el.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b || !el.contains(b)) return;
            const C = course();
            if (b.dataset.course) { P.course = b.dataset.course; save(); S.scrolled = false; render(); return; }
            if (b.dataset.panel) { S.panel = S.panel === b.dataset.panel ? '' : b.dataset.panel; render(); return; }
            if (b.dataset.bt) { btAction(b.dataset.bt, el); return; }
            if (b.dataset.set === 'reset') {
                if (!root.confirm || root.confirm(t('path.resetAsk'))) { flat(C).forEach(l => { delete P.done[l.id]; }); save(); render(); }
                return;
            }
            if (b.dataset.practice) {
                const keys = C.set.cases.map(c => keyOf(C, c.name));
                const pick = practicePick(P, keys, Date.now(), 5);
                if (!pick.length) { say(t('path.practiceNone')); return; }
                const names = pick.map(k => C.set.cases.find(c => keyOf(C, c.name) === k).name);
                start({ id: `${C.id}:practice`, kind: 'practice', cases: names }, []);
                return;
            }
            if (b.dataset.jump) {
                const u = +b.dataset.jump;
                const l = jumpLesson(C, P, u);
                if (!l.cases.length) return;
                if (!heartsOk()) return;
                start(l, l.cases);
                return;
            }
            if (b.dataset.lesson) {
                const f = flat(C);
                const i = f.findIndex(l => l.id === b.dataset.lesson);
                if (i < 0 || i > nextIndex(C, P)) return;
                if (!heartsOk()) return;
                start(f[i], C.units[f[i].unit].cases);
            }
        });
        el.addEventListener('change', e => {
            const x = e.target.closest('[data-set]');
            if (!x) return;
            if (x.dataset.set === 'goal') P.goal = +x.value;
            if (x.dataset.set === 'unlimited') P.unlimited = x.checked;
            if (x.dataset.set === 'cube') P.cube = x.checked;
            save(); render();
        });
        function heartsOk() {
            if (P.unlimited) return true;
            const h = hearts(P, Date.now());
            if (h.n > 0) return true;
            say(`${t('path.noHearts')}. ${t('path.noHeartsDesc', { m: Math.ceil(h.next / 60000) })}`);
            return false;
        }

        // ---- a lesson ----
        function start(lesson, unitCases) {
            const C = course();
            const cubeOff = P.cubeOffUntil && P.cubeOffUntil > Date.now();
            const ex = makeExercises(lesson, { course: C, unitCases, cube: P.cube && !cubeOff });
            S.L = { lesson, C, queue: ex.slice(), total: ex.length, doneN: 0, mistakes: 0, answers: 0, right: 0, t0: Date.now(), ex: null, sel: null, built: [], state: 'ask', tracker: null, timer: null };
            openOverlay();
            nextEx();
        }
        function openOverlay() {
            closeOverlay();
            const o = document.createElement('div');
            o.className = 'tp-lesson';
            o.setAttribute('role', 'dialog');
            o.setAttribute('aria-modal', 'true');
            o.setAttribute('aria-label', t('path.title'));
            o.innerHTML = `<div class="tp-l-in">
                <div class="tp-l-top"><button type="button" class="tp-x" data-l="quit" aria-label="${esc(t('path.close'))}">${I.x}</button>
                    <div class="tp-bar"><i></i></div><span class="tp-l-hearts">${I.heart}<b></b></span></div>
                <div class="tp-l-body" aria-live="polite"></div>
                <div class="tp-l-foot"><div class="tp-fb"></div><button type="button" class="tp-go" data-l="go"></button></div>
            </div>`;
            document.body.appendChild(o);
            document.documentElement.classList.add('tp-open');
            S.overlay = o;
            o.addEventListener('click', onOverlayClick);
            S.keyFn = onKey;
            document.addEventListener('keydown', S.keyFn);
            const b = BT();
            if (b) S.unsub.push(b.onMove(onCubeMove), b.onStatus(() => { if (S.L && S.L.ex && S.L.ex.type === 'do') renderEx(); }));
        }
        function closeOverlay() {
            stopTimers();
            S.unsub.forEach(f => f()); S.unsub = [];
            if (S.keyFn) document.removeEventListener('keydown', S.keyFn);
            S.keyFn = null;
            if (S.overlay) S.overlay.remove();
            S.overlay = null;
            document.documentElement.classList.remove('tp-open');
        }
        function stopTimers() { if (S.L && S.L.raf) cancelAnimationFrame(S.L.raf); if (S.L) S.L.raf = 0; }
        const q = sel => S.overlay && S.overlay.querySelector(sel);

        function nextEx() {
            const L = S.L;
            stopTimers();
            if (!L.queue.length) return finish(true);
            L.ex = L.queue.shift();
            L.sel = null; L.built = []; L.state = 'ask'; L.tracker = null; L.timing = null; L.result = null; L.showAlg = false;
            if (L.ex.type === 'intro') { const P2 = Prog(); const k = keyOf(L.C, L.ex.c); meet(P, k, Date.now()); if (P2 && P2.status(k) === 'new') P2.setStatus(k, 'learning'); save(); }
            if (L.ex.type === 'do') { const c = caseOf(L.C, L.ex.c); const Bt = BT(); L.setup = TR.simplify(Core.invert(c.alg)).replace(/(\s*[xyz][2']?)+$/, ''); if (Bt) L.tracker = new Bt.Tracker(L.setup); }
            renderEx();
        }
        function renderEx() {
            const L = S.L;
            if (!L || !S.overlay) return;
            const C = L.C, ex = L.ex, c = caseOf(C, ex.c);
            const h = hearts(P, Date.now());
            q('.tp-bar i').style.width = `${Math.round(L.doneN / Math.max(1, L.total) * 100)}%`;
            q('.tp-l-hearts b').textContent = P.unlimited || L.lesson.kind === 'practice' ? '∞' : h.n;
            const body = q('.tp-l-body');
            let html = '';
            const title = k => `<h2 class="tp-q">${esc(t(k))}</h2>`;
            // after Check: the right choice in green, a wrong pick in red
            const mark = n => (L.state === 'ok' || L.state === 'bad') ? (n === ex.c || (ex.type === 'pick' && caseOf(C, n).alg === c.alg) ? ' is-right' : n === L.sel ? ' is-wrong' : '') : '';
            if (ex.type === 'intro') {
                html = `${title('path.q.intro')}<div class="tp-case">${pic(C, ex.c)}</div><p class="tp-cname">${esc(ex.c)}</p>${algHtml(c.alg)}<p class="tr-muted tp-tip">${esc(t('path.introTip'))}</p>`;
            } else if (ex.type === 'name') {
                html = `${title('path.q.name')}<div class="tp-case">${pic(C, ex.c, true)}</div><div class="tp-opts">${ex.options.map((n, i) => `<button type="button" class="tp-opt${mark(n)}" data-opt="${esc(n)}" aria-pressed="${L.sel === n}"><kbd>${i + 1}</kbd>${esc(n)}</button>`).join('')}</div>`;
            } else if (ex.type === 'spot') {
                html = `${title('path.q.spot')}<div class="tp-algbox">${algHtml(c.alg)}</div><div class="tp-opts tp-opts-pic">${ex.options.map((n, i) => `<button type="button" class="tp-opt${mark(n)}" data-opt="${esc(n)}" aria-pressed="${L.sel === n}" aria-label="${i + 1}"><kbd>${i + 1}</kbd>${pic(C, n, true)}</button>`).join('')}</div>`;
            } else if (ex.type === 'pick') {
                html = `${title('path.q.pick')}<div class="tp-case">${pic(C, ex.c)}</div><div class="tp-opts tp-opts-alg">${ex.options.map((n, i) => `<button type="button" class="tp-opt${mark(n)}" data-opt="${esc(n)}" aria-pressed="${L.sel === n}"><kbd>${i + 1}</kbd>${algHtml(caseOf(C, n).alg)}</button>`).join('')}</div>`;
            } else if (ex.type === 'build') {
                const used = L.built.slice();
                html = `${title('path.q.build')}<div class="tp-case tp-case-sm">${pic(C, ex.c)}</div>
                    <div class="tp-built" aria-label="${esc(t('path.tapTiles'))}">${L.built.length ? L.built.map((i, j) => `<button type="button" class="tp-tile" data-unbuild="${j}">${esc(ex.bank[i])}</button>`).join('') : `<span class="tr-muted">${esc(t('path.tapTiles'))}</span>`}</div>
                    <div class="tp-bank">${ex.bank.map((tile, i) => `<button type="button" class="tp-tile${used.includes(i) ? ' is-used' : ''}" data-build="${i}"${used.includes(i) ? ' disabled' : ''}>${esc(tile)}</button>`).join('')}</div>`;
            } else if (ex.type === 'do') {
                html = `${title('path.q.do')}<div class="tp-case tp-case-sm">${pic(C, ex.c)}</div>${doHtml(c)}`;
            }
            body.innerHTML = html;
            renderFoot();
        }
        function doHtml(c) {
            const L = S.L, st = btState();
            const showAlg = `<details class="tp-showalg"${L.showAlg ? ' open' : ''}><summary>${esc(t('path.do.showAlg'))}</summary>${algHtml(c.alg)}</details>`;
            if (st.connected && L.tracker) {
                const tr = L.tracker;
                const setup = tokens(L.setup).map((m, i) => `<span class="${i < tr.progress ? 'is-done' : i === tr.progress && tr.phase === 'setup' ? 'is-now' : ''}">${esc(m)}</span>`).join(' ');
                const phase = tr.phase === 'setup' ? `<p>${esc(t('path.do.setup'))}</p><p class="tp-setup">${setup}</p>`
                    : tr.phase === 'ready' ? `<p class="tp-ready">${esc(t('path.do.ready'))}</p>`
                        : tr.phase === 'solving' ? `<p>${esc(t('path.do.solving'))}</p>`
                            : `<p class="tp-ready">${esc(t('path.do.solved', { t: TR.fmt(L.result || 0), m: tr.solveMoves }))}</p>`;
                return `<div class="tp-do">${phase}<div class="tp-clock" data-clock>${TR.fmt(L.timing ? performance.now() - L.timing : L.result || 0)}</div>${tr.phase === 'done' ? '' : showAlg}
                    <div class="tp-do-row"${tr.phase === 'done' ? ' hidden' : ''}><button type="button" class="tp-link" data-bt="sync">${esc(t('path.do.resync'))}</button><button type="button" class="tp-link" data-l="later">${esc(t('path.do.later'))}</button></div></div>`;
            }
            const timing = L.state === 'timing';
            const after = L.state === 'judge';
            return `<div class="tp-do"><p>${esc(t('path.do.tap'))}</p><p class="tp-setup">${tokens(L.setup).map(m => `<span>${esc(m)}</span>`).join(' ')}</p>
                <button type="button" class="tp-clock tp-pad${timing ? ' is-on' : ''}" data-l="pad" data-clock>${TR.fmt(timing ? performance.now() - L.timing : L.result || 0)}</button>
                ${showAlg}
                ${after ? `<p>${esc(t('path.do.how'))}</p>` : ''}
                <div class="tp-do-row"><button type="button" class="tp-link" data-l="bt">${I.bt} ${esc(t('bt.connect'))}</button><button type="button" class="tp-link" data-l="later">${esc(t('path.do.later'))}</button></div>
                ${L.btOpen ? btPanel() : ''}</div>`;
        }
        function renderFoot() {
            const L = S.L, ex = L.ex;
            const foot = q('.tp-l-foot'), go = q('.tp-go'), fb = q('.tp-fb');
            foot.classList.remove('is-ok', 'is-bad');
            fb.innerHTML = '';
            go.hidden = false; go.disabled = false;
            if (L.state === 'ok' || L.state === 'bad') {
                foot.classList.add(L.state === 'ok' ? 'is-ok' : 'is-bad');
                const c = caseOf(L.C, ex.c);
                fb.innerHTML = L.state === 'ok' ? `<strong>${esc(t(['path.ok1', 'path.ok2', 'path.ok3', 'path.ok4'][Math.floor(Math.random() * 4)]))}</strong>`
                    : `<strong>${esc(t('path.bad'))}</strong> ${ex.type === 'build' || ex.type === 'pick' ? algHtml(c.alg) : esc(ex.c)}<br><small>${esc(t('path.again2'))}</small>`;
                go.textContent = t('path.continue');
                return;
            }
            if (ex.type === 'intro') { go.textContent = t('path.gotIt'); return; }
            if (ex.type === 'do') {
                const st = btState();
                if (st.connected && L.tracker) { go.hidden = true; return; }
                if (L.state === 'judge') {
                    fb.innerHTML = `<div class="tp-judge"><button type="button" class="tp-go tp-go-bad" data-l="miss">${esc(t('path.do.miss'))}</button><button type="button" class="tp-go" data-l="hit">${esc(t('path.do.hit'))}</button></div>`;
                    go.hidden = true;
                    return;
                }
                go.hidden = true;
                return;
            }
            go.textContent = t('path.check');
            go.disabled = ex.type === 'build' ? !L.built.length : !L.sel;
        }

        function answer(ok) {
            const L = S.L, ex = L.ex, now = Date.now();
            L.answers++;
            const k = keyOf(L.C, ex.c);
            const e = caseResult(P, k, ok, now);
            const P2 = Prog();
            if (P2 && e.s >= 4 && P2.status(k) !== 'known') P2.setStatus(k, 'known');
            else if (P2 && P2.status(k) === 'new') P2.setStatus(k, 'learning');
            if (ok) { L.right++; L.doneN++; L.state = 'ok'; } else {
                L.mistakes++; L.state = 'bad';
                // the same case comes back at the end, with fresh choices
                const again = makeExercises({ kind: 'practice', cases: [ex.c] }, { course: L.C, unitCases: L.C.set.cases.map(x => x.name), cube: false }).find(x => x.type === ex.type) || ex;
                L.queue.push(ex.type === 'do' ? ex : again);
                if (L.lesson.kind !== 'practice') loseHeart(P, now);
            }
            save();
            renderEx();
            if (!ok && L.lesson.kind !== 'practice' && !P.unlimited && hearts(P, now).n <= 0) { L.outOfHearts = true; }
        }
        function go() {
            const L = S.L;
            if (!L) return;
            if (L.state === 'ok' || L.state === 'bad') { if (L.outOfHearts) return finish(false); return nextEx(); }
            const ex = L.ex;
            if (ex.type === 'intro') { L.doneN++; return nextEx(); }
            if (ex.type === 'build') { if (!L.built.length) return; return answer(judge(ex, L.built.map(i => ex.bank[i]), L.C)); }
            if (ex.type === 'name' || ex.type === 'spot' || ex.type === 'pick') { if (!L.sel) return; return answer(judge(ex, L.sel, L.C)); }
        }
        function tickClock() {
            const L = S.L;
            if (!L || !L.timing) return;
            const c = q('[data-clock]');
            if (c) c.textContent = TR.fmt(performance.now() - L.timing);
            L.raf = requestAnimationFrame(tickClock);
        }
        function padTap() {
            const L = S.L;
            if (L.state === 'ask') { L.state = 'timing'; L.timing = performance.now(); renderEx(); L.raf = requestAnimationFrame(tickClock); }
            else if (L.state === 'timing') { stopTimers(); L.result = performance.now() - L.timing; L.timing = null; L.state = 'judge'; renderEx(); }
        }
        function doneDo(ok) {
            const L = S.L;
            if (ok && L.result) { const P2 = Prog(); if (P2) P2.record(keyOf(L.C, L.ex.c), Math.round(L.result)); }
            answer(ok);
        }
        function onCubeMove(m) {
            const L = S.L;
            if (!L || !L.ex || L.ex.type !== 'do' || !L.tracker || L.state !== 'ask') return;
            const r = L.tracker.feed(m);
            if (r === 'start') { L.timing = performance.now(); L.raf = requestAnimationFrame(tickClock); renderEx(); return; }
            if (r === 'solved') {
                stopTimers();
                L.result = L.timing ? performance.now() - L.timing : 0; L.timing = null;
                doneDo(true);
                return;
            }
            if (r === 'setup' || r === 'ready') renderEx();
        }
        function onOverlayClick(e) {
            const b = e.target.closest('button');
            if (!b || !S.L) return;
            const L = S.L;
            if (b.dataset.l === 'quit') { if (L.state === 'done' || !L.answers || !root.confirm || root.confirm(t('path.quitAsk'))) { closeOverlay(); S.L = null; render(); } return; }
            if (b.dataset.l === 'end') { closeOverlay(); S.L = null; render(); return; }
            if (b.dataset.l === 'go') return go();
            if (b.dataset.l === 'pad') return padTap();
            if (b.dataset.l === 'hit') return doneDo(true);
            if (b.dataset.l === 'miss') return doneDo(false);
            if (b.dataset.l === 'bt') { L.btOpen = !L.btOpen; return renderEx(); }
            if (b.dataset.l === 'later') {
                P.cubeOffUntil = Date.now() + 3600000; save();
                const kept = L.queue.filter(x => x.type !== 'do');
                L.total -= L.queue.length - kept.length;
                L.queue = kept;
                L.doneN++;
                return nextEx();
            }
            if (b.dataset.bt) { btAction(b.dataset.bt, S.overlay).then(() => renderEx()); return; }
            if (L.state !== 'ask') return;
            if (b.dataset.opt) { L.sel = b.dataset.opt; renderEx(); return; }
            if (b.dataset.build) { L.built.push(+b.dataset.build); renderEx(); return; }
            if (b.dataset.unbuild) { L.built.splice(+b.dataset.unbuild, 1); renderEx(); return; }
        }
        function onKey(e) {
            const L = S.L;
            if (!L || !S.overlay) return;
            if (e.target.closest && e.target.closest('input, textarea, select')) return;
            if (e.key === 'Escape') { e.preventDefault(); q('[data-l="quit"]').click(); return; }
            if (L.ex && L.ex.type === 'do' && L.state !== 'ok' && L.state !== 'bad') {
                if (e.key === ' ' && !e.repeat && !btState().connected) { e.preventDefault(); padTap(); }
                return;
            }
            if (e.key === 'Enter') { e.preventDefault(); if (L.state === 'done') q('[data-l="end"]').click(); else go(); return; }
            if (L.state === 'ask' && L.ex && L.ex.options && /^[1-9]$/.test(e.key)) {
                const n = L.ex.options[+e.key - 1];
                if (n) { L.sel = n; renderEx(); }
            }
        }

        function finish(passed) {
            const L = S.L, now = Date.now();
            stopTimers();
            L.state = 'done';
            const before = xpToday(P, now);
            let xp = 0, heart = false;
            if (passed) {
                xp = lessonXp(L.lesson.kind, L.mistakes);
                if (L.lesson.kind === 'jump') markJump(L.C, P, L.lesson.unit);
                else if (L.lesson.kind !== 'practice') P.done[L.lesson.id] = true;
                if (L.lesson.kind === 'practice') { gainHeart(P, now); heart = true; }
                addXp(P, xp, now);
                save();
            }
            const goalMet = passed && before < P.goal && xpToday(P, now) >= P.goal;
            const acc = L.answers ? Math.round(L.right / L.answers * 100) : 100;
            const secs = Math.round((now - L.t0) / 1000);
            const head = !passed ? 'path.failed' : { lesson: 'path.end', checkpoint: 'path.endCp', practice: 'path.endPractice', jump: 'path.endJump' }[L.lesson.kind];
            q('.tp-bar i').style.width = passed ? '100%' : q('.tp-bar i').style.width;
            q('.tp-l-body').innerHTML = `<div class="tp-end${passed ? '' : ' is-fail'}">
                <div class="tp-end-icon">${passed ? I.star : I.heart}</div>
                <h2>${esc(t(head))}</h2>
                ${passed ? `<div class="tp-end-stats">
                    <div><span>${esc(t('path.xp'))}</span><strong>+${xp}</strong></div>
                    <div><span>${esc(t('path.accuracy'))}</span><strong>${acc}%</strong></div>
                    <div><span>${esc(t('path.time'))}</span><strong>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</strong></div>
                </div>
                <p class="tp-end-streak">${I.flame} ${esc(streakText(streak(P, now)))}${heart ? ` · ${esc(t('path.heartBack'))}` : ''}</p>
                ${goalMet ? `<p class="tp-end-goal">${esc(t('path.goalMet'))}</p>` : ''}` : `<p>${esc(t('path.failedDesc'))}</p>`}
            </div>`;
            const foot = q('.tp-l-foot');
            foot.classList.remove('is-ok', 'is-bad');
            q('.tp-fb').innerHTML = '';
            const g = q('.tp-go');
            g.hidden = false; g.disabled = false; g.dataset.l = 'end'; g.textContent = t('path.continue');
            g.focus();
        }

        render();
        // hearts refill while the page is open
        S.tick = setInterval(() => { if (!S.L && el.isConnected) { const before = P.hearts.n; settleHearts(P, Date.now()); if (P.hearts.n !== before) { save(); render(); } } }, 60000);
        const offStatus = BT() ? BT().onStatus(() => { if (!S.L && S.panel === 'bt') render(); }) : null;
        return {
            pause() { stopTimers(); },
            leave() { closeOverlay(); S.L = null; clearInterval(S.tick); if (offStatus) offStatus(); },
        };
    }

    mountPage = mount;
})(typeof window !== 'undefined' ? window : globalThis);
