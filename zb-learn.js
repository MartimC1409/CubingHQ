/* ============================================================
   CubingHQ — Learn ZB (the "Learn ZB" tab of #tutorial)
   ------------------------------------------------------------
   The 472 ZBLL of algorithms.js, laid out to be learnt:

     - Cases: by subset (T U L H Pi S AS) and COLL group, each case
       drawn from its algorithm (zb-core.js), with what to look at to
       recognise it, whether two sides are enough, the cases its
       inverse and mirror solve, and room for the visitor's own
       algorithm (checked on the model) and a note.
     - Train, in two modes. Recognise: flashcards on spaced repetition;
       a case is shown in a random AUF, the visitor says to themself what
       it is and the algorithm, then rates the answer. Execute: the
       Algorithms page's timed trainer, for these cases: a scramble, a
       timer, the times kept with the case.
     - Method: how to learn and keep 472 algorithms.

   Progress is the one the Algorithms page uses (alg-progress.js), so
   a case marked known here is known there. The rest (spaced repetition,
   own algorithms, notes) stays in this browser's localStorage.

   Texts are English and European Portuguese (pt-BR reads the latter,
   Spanish the former), kept here rather than in i18n.js: they are long
   and only this tab uses them.

   Exposes window.ZBLearn (open / leave).
   ============================================================ */
(function () {
    'use strict';

    const Core = window.ZBCore;
    const root = document.getElementById('tut-pane-zb');
    if (!Core || !root || typeof ALGORITHMS === 'undefined') return;

    // ---- texts ------------------------------------------------------------
    const TEXT = {
        en: {
            kicker: 'ZBLL · 3x3 · one-look last layer',
            headA: 'Learn', headB: 'ZB',
            lede: 'All 472 ZBLL, grouped the way they are learnt: by subset and COLL. Each case is drawn from its algorithm, with what to look at to recognise it and a trainer that brings back the cases you are about to forget.',
            factCases: 'cases', factGroups: 'COLL groups', factKnown: 'known', factDue: 'reviews due',
            tabCases: 'Cases', tabTrain: 'Train', tabMethod: 'Method',
            tabsAria: 'Learn ZB sections',
            setsAria: 'ZBLL subsets',
            setTip_T: 'Two corners oriented, side by side; the other two have yellow pointing to opposite sides (the T of OLL 24).',
            setTip_U: 'Two corners oriented, side by side; the other two have yellow on the same side (headlights of yellow, OLL 23).',
            setTip_L: 'Two corners oriented, diagonally (OLL 25).',
            setTip_H: 'No corner oriented, yellow headlights on two opposite sides (OLL 21). Only 40 cases: it is symmetrical.',
            setTip_Pi: 'No corner oriented: yellow headlights on one side, and one yellow on each of the sides next to it (OLL 22).',
            setTip_S: 'One corner oriented, the yellow of the other three turns the Sune way (OLL 27). Its mirror and its inverse are AS cases.',
            setTip_AS: 'One corner oriented, the yellow of the other three turns the Antisune way (OLL 26). Its mirror and its inverse are S cases.',
            setStats: '{two} of {n} cases can be told from two adjacent sides (seen from the right angle; the AUF comes after). The rest need three.',
            moreAlgs: 'More algorithms for {set} on SpeedCubeDB',
            trainSet: 'Train this subset',
            filterAria: 'Show cases',
            fAll: 'All', fNew: 'Not learnt', fLearning: 'Learning', fKnown: 'Known',
            group: 'Group {n}', trainGroup: 'Train group',
            cornersLabel: 'Corners as held:',
            c_headlights: 'headlights', c_opposite: 'opposite colours', c_adjacent: 'adjacent colours', c_yellow: 'yellow',
            st_new: 'Not learnt', st_learning: 'Learning', st_known: 'Known',
            statusTitle: 'Change: not learnt → learning → known',
            moves: '{n} moves',
            face_F: 'Front', face_R: 'Right', face_B: 'Back', face_L: 'Left',
            pair: '2 sides: {a} + {b}', triple: '3 sides: {a} + {b} + {c}',
            looksLike: 'With only {a} + {b} it looks like {list}.',
            asHeld: 'Sides as in the picture (held for the algorithm).',
            s_bar: 'bar of 3 (side solved)',
            s_headlights_opp: 'headlights, edge opposite',
            s_headlights_adj: 'headlights, edge adjacent',
            s_blockLeft: 'block on the left',
            s_blockRight: 'block on the right',
            s_oneYellow_opp: 'yellow corner, the edge is opposite to the other corner',
            s_oneYellow_adj: 'yellow corner, the edge is adjacent to the other corner',
            s_twoYellow: 'two yellow corners',
            s_none_opp: 'no block, corners opposite',
            s_none_adj: 'no block, corners adjacent',
            otherCorner: ' (other corner {rel})', rel_opp: 'opposite', rel_adj: 'adjacent',
            inverse: 'Inverse solves', mirror: 'Mirror solves', same: 'itself',
            mine: 'My algorithm and note',
            myAlg: 'My algorithm (used in the trainer)', myNote: 'Note (a memory hook, the fingers, anything)',
            myOk: 'Solves this case. Saved.', myBad: 'Does not solve this case: not used.', myEmpty: 'The SpeedCubeDB algorithm is used.',
            notePh: 'e.g. "starts like the Sune, ends with a sledge"',
            // trainer
            tPool: 'Cases', tSubset: 'Subset', tGroup: 'Group', tWhich: 'Which', tAllSets: 'All subsets', tAllGroups: 'All groups',
            tNewLimit: 'New cases per session',
            tDue: '{n} due', tNewLeft: '{n} new', tSession: 'This session: {n} seen, {p}% right',
            tShow: 'Show answer', tShowKey: 'Space',
            tAgain: 'Did not know', tHard: 'Hesitated', tGood: 'Knew it',
            tEmpty: 'No case in this selection. Choose another subset, group or filter.',
            tDone: 'Nothing due and no new cases left for this session. Come back later, or train ahead:',
            tAhead: 'Train ahead',
            tAuf: 'AUF first: {auf}', tNoAuf: 'No AUF',
            tHow: 'Look at the case, say its name and algorithm to yourself, then show the answer and be honest. "Knew it" moves the case on (1, 3, 7, 14, 30, 60 days); a case known three times in a row is marked known.',
            modeAria: 'Training mode', mRecog: 'Recognise', mExec: 'Execute (timer)',
            xHow: 'Execution with a timer, like the trainer on the Algorithms page: set up the scramble (yellow on top, green in front), press Space to start, any key to stop. The cases you are learning and the slow ones come up more. Times are kept with the case, also on the Algorithms page.',
            xScramble: 'Scramble', xReady: 'Press Space to start', xRunning: 'Solving…', xDone: 'Space for the next case',
            xTap: 'or tap the timer', xAnswer: 'The case was', xMark: 'Mark it', xKeys: 'Keys 1 · 2 · 3 mark it',
            xMean: 'Mean', xBest: 'Best', xCount: 'Solves', xCaseAvg: 'Average of this case: {avg} s ({n}×)',
            xTimes: 'This session', xNone: 'No solves yet.', xClear: 'Clear', xNext: 'Next case',
            xCube: 'Smart cube', xDoneCube: 'Turn the cube or press Space for the next case', xCubeHow: 'With a Bluetooth smart cube connected the scramble lights up move by move, the timer starts with your first move after it and stops when the cube is solved; the next scramble starts when you turn the cube again.',
            // method
            m1t: 'A plan that holds over months',
            m1: [
                'Learn by COLL group, twelve cases at a time. The twelve share their corners, so once the group is recognised only the edges are left to read.',
                'Three or four new cases a day is a pace that can be kept for months; a group a week finishes ZBLL in under a year. Reviews come first: train the due cases before adding new ones.',
                'Order: T and U first (common, mostly fast algorithms), then L and H, then Pi, then S and AS together: each AS case is the mirror of an S case, and its inverse too.',
                'A case is learnt when it comes out in real solves: recognised in under a second and executed without stopping. Until then it stays "learning".',
            ],
            m2t: 'Recognition in three steps',
            m2: [
                'OCLL: where the yellow is tells the subset; you already do this for OLL.',
                'COLL: the corner stickers on the sides (headlights, opposite or adjacent colours) tell the group. Every case in a group has the same corners: the group header shows them.',
                'Edges: with the corners known, two edges are enough to fix the other two. Compare the front and right edges to the corners next to them: block, headlights with the edge opposite or adjacent, a solved bar.',
                'Each case says which two sides to look at, as the case is drawn. Every case outside H can be told from two adjacent sides seen from the right angle; most of H needs three, because it is symmetrical: the card names its lookalike, learn the sticker that separates them.',
            ],
            m3t: 'Making them stick',
            m3: [
                'Learn the algorithm in chunks (triggers: sexy move, Sune, sledgehammer…) and say it aloud while you do it; the hands learn chunks, not 15 letters.',
                'Use the inverse and the mirror: if you know the algorithm of a case, its inverse solves another case and its mirror a third. Each card names them.',
                'Write a note with a memory hook ("starts like the T-perm", "the one with the double sledge"). Notes you write yourself are remembered.',
                'Drill in three rounds: the new case five times in a row, then mixed with its group, then mixed with the whole subset. Spaced repetition does the rest.',
                'If an algorithm does not sit in your hands, look for another on SpeedCubeDB and save it as yours: it is checked against the case before it is used.',
            ],
            m4t: 'About the algorithms',
            m4: 'The algorithms are the most voted ones on SpeedCubeDB for each case, the same set as on the Algorithms page. Each one was checked here: it leaves the first two layers solved and the case it is drawn as.',
            backToCases: 'See the cases',
            flash: 'Here it is',
        },
        pt: {
            kicker: 'ZBLL · 3x3 · último layer num só look',
            headA: 'Aprender', headB: 'ZB',
            lede: 'Os 472 ZBLL, agrupados como se aprendem: por subset e por COLL. Cada caso é desenhado a partir do seu algoritmo, com o que deves olhar para o reconhecer, e um treino que te traz de volta os casos que estás prestes a esquecer.',
            factCases: 'casos', factGroups: 'grupos COLL', factKnown: 'sabes', factDue: 'revisões para hoje',
            tabCases: 'Casos', tabTrain: 'Treinar', tabMethod: 'Método',
            tabsAria: 'Secções de Aprender ZB',
            setsAria: 'Subsets de ZBLL',
            setTip_T: 'Dois cantos orientados, lado a lado; os outros dois têm o amarelo virado para lados opostos (o T do OLL 24).',
            setTip_U: 'Dois cantos orientados, lado a lado; os outros dois têm o amarelo no mesmo lado (faróis amarelos, OLL 23).',
            setTip_L: 'Dois cantos orientados, na diagonal (OLL 25).',
            setTip_H: 'Nenhum canto orientado, faróis amarelos em dois lados opostos (OLL 21). Só 40 casos: é simétrico.',
            setTip_Pi: 'Nenhum canto orientado: faróis amarelos num lado e um amarelo em cada um dos lados ao lado (OLL 22).',
            setTip_S: 'Um canto orientado; o amarelo dos outros três roda como no Sune (OLL 27). O espelho e o inverso de um caso S são casos AS.',
            setTip_AS: 'Um canto orientado; o amarelo dos outros três roda como no Antisune (OLL 26). O espelho e o inverso de um caso AS são casos S.',
            setStats: '{two} dos {n} casos reconhecem-se com dois lados adjacentes (vistos do ângulo certo; o AUF vem depois). Os outros precisam de três.',
            moreAlgs: 'Mais algoritmos de {set} no SpeedCubeDB',
            trainSet: 'Treinar este subset',
            filterAria: 'Mostrar casos',
            fAll: 'Todos', fNew: 'Por aprender', fLearning: 'A aprender', fKnown: 'Sei',
            group: 'Grupo {n}', trainGroup: 'Treinar grupo',
            cornersLabel: 'Cantos, como seguras:',
            c_headlights: 'faróis', c_opposite: 'cores opostas', c_adjacent: 'cores adjacentes', c_yellow: 'amarelo',
            st_new: 'Por aprender', st_learning: 'A aprender', st_known: 'Sei',
            statusTitle: 'Mudar: por aprender → a aprender → sei',
            moves: '{n} movimentos',
            face_F: 'Frente', face_R: 'Direita', face_B: 'Trás', face_L: 'Esquerda',
            pair: '2 lados: {a} + {b}', triple: '3 lados: {a} + {b} + {c}',
            looksLike: 'Só com {a} + {b} parece {list}.',
            asHeld: 'Lados como no desenho (como seguras para o algoritmo).',
            s_bar: 'barra de 3 (lado feito)',
            s_headlights_opp: 'faróis, aresta oposta',
            s_headlights_adj: 'faróis, aresta adjacente',
            s_blockLeft: 'bloco à esquerda',
            s_blockRight: 'bloco à direita',
            s_oneYellow_opp: 'canto amarelo; a aresta é oposta ao outro canto',
            s_oneYellow_adj: 'canto amarelo; a aresta é adjacente ao outro canto',
            s_twoYellow: 'dois cantos amarelos',
            s_none_opp: 'sem bloco, cantos opostos',
            s_none_adj: 'sem bloco, cantos adjacentes',
            otherCorner: ' (o outro canto é {rel})', rel_opp: 'oposto', rel_adj: 'adjacente',
            inverse: 'O inverso resolve', mirror: 'O espelho resolve', same: 'o próprio caso',
            mine: 'O meu algoritmo e nota',
            myAlg: 'O meu algoritmo (usado no treino)', myNote: 'Nota (uma mnemónica, os dedos, o que quiseres)',
            myOk: 'Resolve este caso. Guardado.', myBad: 'Não resolve este caso: não é usado.', myEmpty: 'É usado o algoritmo do SpeedCubeDB.',
            notePh: 'ex.: "começa como o Sune, acaba com um sledge"',
            tPool: 'Casos', tSubset: 'Subset', tGroup: 'Grupo', tWhich: 'Quais', tAllSets: 'Todos os subsets', tAllGroups: 'Todos os grupos',
            tNewLimit: 'Casos novos por sessão',
            tDue: '{n} para rever', tNewLeft: '{n} novos', tSession: 'Nesta sessão: {n} vistos, {p}% certos',
            tShow: 'Mostrar resposta', tShowKey: 'Espaço',
            tAgain: 'Não sabia', tHard: 'Hesitei', tGood: 'Sabia',
            tEmpty: 'Não há casos nesta seleção. Escolhe outro subset, grupo ou filtro.',
            tDone: 'Nada para rever e sem casos novos para esta sessão. Volta mais tarde, ou treina adiantado:',
            tAhead: 'Treinar adiantado',
            tAuf: 'Primeiro o AUF: {auf}', tNoAuf: 'Sem AUF',
            tHow: 'Olha para o caso, diz para ti o nome e o algoritmo, e depois mostra a resposta e sê honesto. "Sabia" adia o caso (1, 3, 7, 14, 30, 60 dias); um caso que sabes três vezes seguidas fica marcado como "sei".',
            modeAria: 'Modo de treino', mRecog: 'Reconhecer', mExec: 'Executar (cronómetro)',
            xHow: 'Execução com cronómetro, como o treino da página Algoritmos: monta o scramble (amarelo em cima, verde à frente), carrega no Espaço para começar e em qualquer tecla para parar. Os casos que estás a aprender e os mais lentos aparecem mais vezes. Os tempos ficam guardados no caso, também na página Algoritmos.',
            xScramble: 'Scramble', xReady: 'Carrega no Espaço para começar', xRunning: 'A resolver…', xDone: 'Espaço para o próximo caso',
            xTap: 'ou toca no cronómetro', xAnswer: 'O caso era', xMark: 'Marcar como', xKeys: 'Teclas 1 · 2 · 3 marcam o caso',
            xMean: 'Média', xBest: 'Melhor', xCount: 'Solves', xCaseAvg: 'Média deste caso: {avg} s ({n}×)',
            xTimes: 'Nesta sessão', xNone: 'Ainda sem solves.', xClear: 'Limpar', xNext: 'Próximo caso',
            xCube: 'Cubo inteligente', xDoneCube: 'Roda o cubo ou carrega no Espaço para o próximo caso', xCubeHow: 'Com um cubo Bluetooth ligado, o scramble acende jogada a jogada, o tempo começa com o primeiro movimento depois dele e para quando o cubo fica resolvido; o próximo scramble começa quando voltas a rodar o cubo.',
            m1t: 'Um plano que aguenta meses',
            m1: [
                'Aprende por grupo COLL, doze casos de cada vez. Os doze partilham os cantos, por isso depois de reconheceres o grupo só falta ler as arestas.',
                'Três ou quatro casos novos por dia é um ritmo que se aguenta durante meses; um grupo por semana acaba o ZBLL em menos de um ano. As revisões vêm primeiro: treina os casos para rever antes de juntar novos.',
                'Ordem: T e U primeiro (aparecem muito e os algoritmos são quase todos rápidos), depois L e H, depois Pi, e por fim S e AS juntos: cada caso AS é o espelho de um caso S, e o inverso também.',
                'Um caso está aprendido quando sai em solves a sério: reconhecido em menos de um segundo e executado sem parar. Até lá fica "a aprender".',
            ],
            m2t: 'Reconhecer em três passos',
            m2: [
                'OCLL: onde está o amarelo diz o subset; já o fazes no OLL.',
                'COLL: os stickers dos cantos nos lados (faróis, cores opostas ou adjacentes) dizem o grupo. Todos os casos de um grupo têm os mesmos cantos: o cabeçalho do grupo mostra-os.',
                'Arestas: com os cantos conhecidos, duas arestas chegam para saber as outras duas. Compara as arestas da frente e da direita com os cantos ao lado: bloco, faróis com aresta oposta ou adjacente, barra feita.',
                'Cada caso diz que dois lados olhar, tal como está desenhado. Todos os casos fora do H se reconhecem com dois lados adjacentes vistos do ângulo certo; quase todo o H precisa de três, por ser simétrico: o cartão diz qual é o caso parecido, aprende o sticker que os separa.',
            ],
            m3t: 'Para não esquecer',
            m3: [
                'Aprende o algoritmo por blocos (triggers: sexy move, Sune, sledgehammer…) e di-lo em voz alta enquanto o fazes; as mãos aprendem blocos, não 15 letras.',
                'Usa o inverso e o espelho: se sabes o algoritmo de um caso, o inverso resolve outro e o espelho um terceiro. Cada cartão diz quais.',
                'Escreve uma nota com uma mnemónica ("começa como a T-perm", "o do sledge duplo"). O que escreves tu lembras melhor.',
                'Treina em três voltas: o caso novo cinco vezes seguidas, depois misturado com o grupo, depois misturado com o subset todo. A repetição espaçada faz o resto.',
                'Se um algoritmo não te fica bem nas mãos, procura outro no SpeedCubeDB e guarda-o como teu: é verificado no caso antes de ser usado.',
            ],
            m4t: 'Sobre os algoritmos',
            m4: 'Os algoritmos são os mais votados no SpeedCubeDB para cada caso, os mesmos da página Algoritmos. Cada um foi verificado aqui: deixa os dois primeiros layers resolvidos e o caso tal como está desenhado.',
            backToCases: 'Ver os casos',
            flash: 'Está aqui',
        },
    };
    const lang = () => (window.AppI18N && window.AppI18N.base && window.AppI18N.base() === 'pt' ? 'pt' : 'en');
    function t(key, vars) {
        let s = TEXT[lang()][key];
        if (s === undefined) s = TEXT.en[key];
        if (s === undefined) return key;
        if (vars && typeof s === 'string') Object.keys(vars).forEach(v => { s = s.split('{' + v + '}').join(vars[v]); });
        return s;
    }
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ---- what is kept -----------------------------------------------------
    const STORE_KEY = 'cubinghq_zb_v1';
    const DAY = 24 * 3600 * 1000;
    const INTERVALS = [0, 1, 3, 7, 14, 30, 60]; // days, by box
    let store = null;
    function load() {
        if (store) return store;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { s = null; }
        store = s && s.v === 1 ? s : { v: 1 };
        store.srs = store.srs || {};
        store.mine = store.mine || {};
        store.prefs = Object.assign({ tab: 'cases', set: 'T', filter: 'all', tSet: 'T', tGroup: 'all', tWhich: 'notKnown', newLimit: 12, tMode: 'recog' }, store.prefs || {});
        return store;
    }
    function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* full or private: keeps working for this visit */ } }

    const Prog = window.AlgProgress || null;
    const pkey = c => (Prog ? Prog.key('3x3', 'ZBLL', c.name) : c.name);
    const statusOf = c => (Prog ? Prog.status(pkey(c)) : 'new');
    function setStatus(c, s) { if (Prog) Prog.setStatus(pkey(c), s); }

    // ---- the cases ---------------------------------------------------------
    const SETS = ['T', 'U', 'L', 'H', 'Pi', 'S', 'AS'];
    let model = null;
    function data() {
        if (!model) {
            model = Core.analyse(ALGORITHMS['3x3'].ZBLL || []);
            model.byName = new Map(model.cases.map(c => [c.name, c]));
        }
        return model;
    }
    const short = name => name.replace(/^ZBLL /, '');
    function myAlg(c) {
        const m = load().mine[c.name];
        return m && m.alg && m.ok ? m.alg : '';
    }
    const algFor = c => myAlg(c) || c.alg;

    // ---- drawing ------------------------------------------------------------
    const HEX = { Y: '#ffd500', W: '#ffffff', G: '#00a651', O: '#ff7a00', B: '#1f5fd6', R: '#d62a2a' };
    function diagram(ll, label) {
        const cell = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${HEX[c] || '#555'}"/>`;
        let out = '';
        ll.top.forEach((c, i) => { out += cell(12 + (i % 3) * 29, 12 + Math.floor(i / 3) * 29, 28, 28, c); });
        for (let i = 0; i < 3; i++) {
            out += cell(12 + i * 29, 101, 28, 7, ll.sides.F[i]);
            out += cell(101, 12 + (2 - i) * 29, 7, 28, ll.sides.R[i]);
            out += cell(12 + (2 - i) * 29, 2, 28, 7, ll.sides.B[i]);
            out += cell(2, 12 + i * 29, 7, 28, ll.sides.L[i]);
        }
        return `<svg class="zb-svg" viewBox="0 0 110 110" role="img" aria-label="${esc(label)}">${out}</svg>`;
    }

    // ---- what each side shows ----------------------------------------------
    function sideText(info) {
        const opp = info.rel === 2;
        switch (info.kind) {
            case 'bar': return t('s_bar');
            case 'headlights': return t(opp ? 's_headlights_opp' : 's_headlights_adj');
            case 'blockLeft':
            case 'blockRight': {
                const base = t('s_' + info.kind);
                return info.rel > 0 ? base + t('otherCorner', { rel: t(opp ? 'rel_opp' : 'rel_adj') }) : base;
            }
            case 'oneYellow': return t(opp ? 's_oneYellow_opp' : 's_oneYellow_adj');
            case 'twoYellow': return t('s_twoYellow');
            default: return t(opp ? 's_none_opp' : 's_none_adj');
        }
    }
    function recogHtml(c, sides) {
        const face = f => t('face_' + f);
        const faces = c.bestPair || c.triple || Core.SIDES;
        const badge = c.bestPair ? `<span class="zb-badge is-ok">${esc(t('pair', { a: face(faces[0]), b: face(faces[1]) }))}</span>`
            : c.triple ? `<span class="zb-badge is-warn">${esc(t('triple', { a: face(faces[0]), b: face(faces[1]), c: face(faces[2]) }))}</span>` : '';
        const list = (sides || faces).map(f => `<li><b>${esc(face(f))}</b> ${esc(sideText(c.sideInfo[f]))}</li>`).join('');
        const look = !c.bestPair && c.lookalikes.length && c.lookPair
            ? `<p class="zb-look">${esc(t('looksLike', { a: face(c.lookPair[0]), b: face(c.lookPair[1]), list: c.lookalikes.map(short).join(', ') }))}</p>` : '';
        return `<div class="zb-recog">${badge}</div><ul class="zb-sides">${list}</ul>${look}`;
    }
    function relHtml(c) {
        const link = n => (n === c.name ? esc(t('same')) : `<button type="button" class="zb-goto" data-goto="${esc(n)}">${esc(short(n))}</button>`);
        return `<p class="zb-rel">${esc(t('inverse'))}: ${link(c.inverse)} · ${esc(t('mirror'))}: ${link(c.mirror)}</p>`;
    }

    // ---- the page ---------------------------------------------------------
    let built = false;
    let els = {};
    function build() {
        built = true;
        root.innerHTML = `
            <header class="tut-hero zb-hero">
                <p class="tut-kicker" data-zb="kicker"></p>
                <h1 class="tut-title"><span data-zb="headA"></span> <span class="gradient-text" data-zb="headB"></span></h1>
                <p class="tut-lede" data-zb="lede"></p>
                <ul class="tut-facts" id="zb-facts"></ul>
            </header>
            <div class="zb-tabs" role="tablist" id="zb-tabs">
                <button type="button" role="tab" class="zb-tab" id="zb-tab-cases" data-tab="cases" aria-controls="zb-cases" data-zb="tabCases"></button>
                <button type="button" role="tab" class="zb-tab" id="zb-tab-train" data-tab="train" aria-controls="zb-train" data-zb="tabTrain"></button>
                <button type="button" role="tab" class="zb-tab" id="zb-tab-method" data-tab="method" aria-controls="zb-method" data-zb="tabMethod"></button>
            </div>
            <section class="zb-panel" id="zb-cases" role="tabpanel" aria-labelledby="zb-tab-cases"></section>
            <section class="zb-panel" id="zb-train" role="tabpanel" aria-labelledby="zb-tab-train" hidden></section>
            <section class="zb-panel" id="zb-method" role="tabpanel" aria-labelledby="zb-tab-method" hidden></section>`;
        els = {
            facts: root.querySelector('#zb-facts'), tabs: root.querySelector('#zb-tabs'),
            cases: root.querySelector('#zb-cases'), train: root.querySelector('#zb-train'), method: root.querySelector('#zb-method'),
        };
        root.addEventListener('click', onClick);
        root.addEventListener('change', onChange);
        root.addEventListener('input', onInput);
        hookCube();
        render();
    }

    function render() {
        root.querySelectorAll('[data-zb]').forEach(e => { e.textContent = t(e.dataset.zb); });
        els.tabs.setAttribute('aria-label', t('tabsAria'));
        renderFacts();
        showTab(load().prefs.tab, true);
    }

    function dueCount(list) {
        const now = Date.now(), srs = load().srs;
        return list.filter(c => srs[c.name] && srs[c.name].due <= now).length;
    }
    function renderFacts() {
        const d = data();
        const known = d.cases.filter(c => statusOf(c) === 'known').length;
        els.facts.innerHTML = [
            [d.cases.length, t('factCases')], [d.groups.length, t('factGroups')],
            [known, t('factKnown')], [dueCount(d.cases), t('factDue')],
        ].map(([n, l]) => `<li><strong>${n}</strong> ${esc(l)}</li>`).join('');
    }

    function showTab(tab, force) {
        if (['cases', 'train', 'method'].indexOf(tab) < 0) tab = 'cases';
        const p = load().prefs;
        const changed = p.tab !== tab;
        p.tab = tab; save();
        els.tabs.querySelectorAll('.zb-tab').forEach(b => {
            const on = b.dataset.tab === tab;
            b.setAttribute('aria-selected', String(on));
            b.tabIndex = on ? 0 : -1;
        });
        ['cases', 'train', 'method'].forEach(k => { els[k].hidden = k !== tab; });
        if (tab === 'cases') renderCases();
        else if (tab === 'train') { if (force || changed || !trainer.current) renderTrain(); }
        else renderMethod();
    }

    // ---- Cases --------------------------------------------------------------
    function renderCases() {
        const d = data();
        const p = load().prefs;
        if (SETS.indexOf(p.set) < 0) p.set = 'T';
        const chips = SETS.map(s => {
            const list = d.cases.filter(c => c.set === s);
            const known = list.filter(c => statusOf(c) === 'known').length;
            return `<button type="button" class="zb-set" data-set="${s}" aria-pressed="${s === p.set}">${s} <span>${known}/${list.length}</span></button>`;
        }).join('');
        const setCases = d.cases.filter(c => c.set === p.set);
        const two = setCases.filter(c => c.bestPair).length;
        const filters = [['all', 'fAll'], ['new', 'fNew'], ['learning', 'fLearning'], ['known', 'fKnown']]
            .map(([v, k]) => `<button type="button" class="zb-filter" data-filter="${v}" aria-pressed="${p.filter === v}">${esc(t(k))}</button>`).join('');
        const groups = d.groups.filter(g => g.set === p.set).map(groupHtml).join('');
        els.cases.innerHTML = `
            <div class="zb-sets" role="group" aria-label="${esc(t('setsAria'))}">${chips}</div>
            <div class="zb-setinfo">
                <p>${esc(t('setTip_' + p.set))}</p>
                <p class="zb-muted">${esc(t('setStats', { two, n: setCases.length }))}</p>
                <div class="zb-setactions">
                    <button type="button" class="btn btn-primary" data-train-set="${p.set}">${esc(t('trainSet'))}</button>
                    <a class="btn btn-secondary" href="https://speedcubedb.com/a/3x3/ZBLL${p.set}" target="_blank" rel="noopener">${esc(t('moreAlgs', { set: p.set }))}</a>
                </div>
            </div>
            <div class="zb-filters" role="group" aria-label="${esc(t('filterAria'))}">${filters}</div>
            ${groups}`;
    }

    function groupHtml(g) {
        const p = load().prefs;
        const known = g.cases.filter(c => statusOf(c) === 'known').length;
        const corners = Core.SIDES.map(f => `${esc(t('face_' + f))}: ${esc(t('c_' + g.corners[f]))}`).join(' · ');
        const shown = g.cases.filter(c => p.filter === 'all' || statusOf(c) === p.filter);
        if (!shown.length) return '';
        return `
            <section class="zb-group" aria-label="${esc(g.set + ' · ' + t('group', { n: g.n }))}">
                <header class="zb-group-head">
                    <h3>${esc(g.set)} · ${esc(t('group', { n: g.n }))} <span class="zb-count">${known}/${g.cases.length}</span></h3>
                    <p class="zb-muted"><span>${esc(t('cornersLabel'))}</span> ${corners}</p>
                    <button type="button" class="btn btn-secondary zb-small" data-train-group="${esc(g.set)}|${g.n}">${esc(t('trainGroup'))}</button>
                </header>
                <div class="zb-grid">${shown.map(cardHtml).join('')}</div>
            </section>`;
    }

    function cardHtml(c) {
        const st = statusOf(c);
        const m = load().mine[c.name] || {};
        const alg = algFor(c);
        return `
            <article class="zb-card" id="zb-${esc(c.name.replace(/\s+/g, '-'))}" data-case="${esc(c.name)}" data-status="${st}">
                <div class="zb-diagram">${diagram(c.ll, c.name)}</div>
                <div class="zb-card-body">
                    <div class="zb-card-head">
                        <strong>${esc(short(c.name))}</strong>
                        <button type="button" class="zb-status" data-cycle="${esc(c.name)}" data-status="${st}" title="${esc(t('statusTitle'))}">${esc(t('st_' + st))}</button>
                    </div>
                    <code class="zb-alg">${esc(alg)}</code>
                    <span class="zb-muted zb-mv">${esc(t('moves', { n: Core.parse(alg).filter(([f]) => !/[xyz]/.test(f)).length }))}</span>
                    ${recogHtml(c)}
                    ${relHtml(c)}
                    <details class="zb-mine"${m.alg || m.note ? ' open' : ''}>
                        <summary>${esc(t('mine'))}</summary>
                        <label>${esc(t('myAlg'))}<input type="text" class="form-input zb-myalg" data-myalg="${esc(c.name)}" value="${esc(m.alg || '')}" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="${esc(c.alg)}"></label>
                        <p class="zb-mystate zb-muted" aria-live="polite">${esc(m.alg ? t(m.ok ? 'myOk' : 'myBad') : t('myEmpty'))}</p>
                        <label>${esc(t('myNote'))}<textarea class="form-input zb-note" data-note="${esc(c.name)}" rows="2" placeholder="${esc(t('notePh'))}">${esc(m.note || '')}</textarea></label>
                    </details>
                </div>
            </article>`;
    }

    function cycle(name) {
        const c = data().byName.get(name);
        if (!c) return;
        const order = ['new', 'learning', 'known'];
        const next = order[(order.indexOf(statusOf(c)) + 1) % 3];
        setStatus(c, next);
        renderCases();
        renderFacts();
        const btn = els.cases.querySelector(`[data-cycle="${CSS.escape(name)}"]`);
        if (btn) btn.focus();
    }

    function gotoCase(name) {
        const c = data().byName.get(name);
        if (!c) return;
        const p = load().prefs;
        p.set = c.set; p.filter = 'all'; save();
        showTab('cases');
        const card = document.getElementById('zb-' + name.replace(/\s+/g, '-'));
        if (!card) return;
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('is-flash');
        setTimeout(() => card.classList.remove('is-flash'), 1600);
    }

    // ---- Train ----------------------------------------------------------------
    const trainer = { current: null, auf: 0, revealed: false, last: null, seen: 0, right: 0, newShown: 0, ahead: false };

    function pool() {
        const d = data(), p = load().prefs;
        return d.cases.filter(c => (p.tSet === 'all' || c.set === p.tSet)
            && (p.tGroup === 'all' || p.tSet === 'all' || String(c.groupN) === String(p.tGroup))
            && (p.tWhich === 'all' || (p.tWhich === 'notKnown' ? statusOf(c) !== 'known' : statusOf(c) === p.tWhich)));
    }

    function pickNext() {
        const list = pool();
        if (!list.length) return null;
        const srs = load().srs, now = Date.now();
        const notLast = l => (l.length > 1 ? l.filter(c => c !== trainer.last) : l);
        const due = notLast(list.filter(c => srs[c.name] && srs[c.name].due <= now)).sort((a, b) => srs[a.name].due - srs[b.name].due);
        if (due.length) return due[0];
        const fresh = list.filter(c => !srs[c.name]);
        if (fresh.length && trainer.newShown < load().prefs.newLimit) return fresh[0];
        if (trainer.ahead) {
            const seen = notLast(list.filter(c => srs[c.name])).sort((a, b) => srs[a.name].due - srs[b.name].due);
            if (seen.length) return seen[0];
            const any = notLast(list);
            return any[Math.floor(Math.random() * any.length)];
        }
        return null;
    }

    function trainOptions() {
        const d = data(), p = load().prefs;
        const sets = [['all', t('tAllSets')]].concat(SETS.map(s => [s, s]));
        const groups = [['all', t('tAllGroups')]].concat(p.tSet === 'all' ? [] : d.groups.filter(g => g.set === p.tSet).map(g => [String(g.n), t('group', { n: g.n })]));
        const which = [['notKnown', t('fNew') + ' + ' + t('fLearning')], ['learning', t('fLearning')], ['all', t('fAll')], ['known', t('fKnown')]];
        const sel = (id, k, opts, val) => `<label class="zb-opt">${esc(t(k))}<select class="form-input" id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(val) === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        return `<div class="zb-train-opts">
            ${sel('zb-t-set', 'tSubset', sets, p.tSet)}
            ${sel('zb-t-group', 'tGroup', groups, p.tGroup)}
            ${sel('zb-t-which', 'tWhich', which, p.tWhich)}
            ${p.tMode === 'exec' ? '' : `<label class="zb-opt">${esc(t('tNewLimit'))}<input type="number" class="form-input" id="zb-t-new" min="0" max="72" value="${p.newLimit}"></label>`}
        </div>`;
    }

    function modeHtml() {
        const m = load().prefs.tMode;
        return `<div class="zb-modes" role="group" aria-label="${esc(t('modeAria'))}">
            <button type="button" class="zb-filter" data-mode="recog" aria-pressed="${m !== 'exec'}">${esc(t('mRecog'))}</button>
            <button type="button" class="zb-filter" data-mode="exec" aria-pressed="${m === 'exec'}">${esc(t('mExec'))}</button>
        </div>`;
    }

    function renderTrain() {
        if (load().prefs.tMode === 'exec') { renderExec(); return; }
        stopExecClock();
        const list = pool();
        const srs = load().srs;
        const due = dueCount(list);
        const fresh = list.filter(c => !srs[c.name]).length;
        const pct = trainer.seen ? Math.round(100 * trainer.right / trainer.seen) : 0;
        if (!trainer.current || !list.includes(trainer.current)) {
            trainer.current = pickNext();
            trainer.revealed = false;
            trainer.auf = Math.floor(Math.random() * 4);
            if (trainer.current && !srs[trainer.current.name]) trainer.newShown++;
        }
        const c = trainer.current;
        let body;
        if (!list.length) body = `<p class="zb-empty">${esc(t('tEmpty'))}</p>`;
        else if (!c) body = `<p class="zb-empty">${esc(t('tDone'))}</p><button type="button" class="btn btn-primary" data-ahead="1">${esc(t('tAhead'))}</button>`;
        else {
            const shown = Core.aufLayer(c.ll, trainer.auf);
            const auf = ['', "U'", 'U2', 'U'][trainer.auf];
            body = `
                <div class="zb-train-diagram">${diagram(shown, '?')}</div>
                ${trainer.revealed ? `
                    <div class="zb-answer">
                        <h3>${esc(short(c.name))} <span class="zb-muted">· ${esc(c.set)} ${esc(t('group', { n: c.groupN }))}</span></h3>
                        <p class="zb-auf">${esc(auf ? t('tAuf', { auf }) : t('tNoAuf'))}</p>
                        <code class="zb-alg zb-alg-big">${esc(algFor(c))}</code>
                        <div class="zb-held"><div class="zb-diagram">${diagram(c.ll, c.name)}</div><p class="zb-muted">${esc(t('asHeld'))}</p></div>
                        ${(load().mine[c.name] || {}).note ? `<p class="zb-note-show">${esc(load().mine[c.name].note)}</p>` : ''}
                        ${recogHtml(c)}
                        ${relHtml(c)}
                        <div class="zb-rate">
                            <button type="button" class="btn zb-again" data-rate="again"><kbd>1</kbd> ${esc(t('tAgain'))}</button>
                            <button type="button" class="btn btn-secondary" data-rate="hard"><kbd>2</kbd> ${esc(t('tHard'))}</button>
                            <button type="button" class="btn btn-primary" data-rate="good"><kbd>3</kbd> ${esc(t('tGood'))}</button>
                        </div>
                    </div>` : `<button type="button" class="btn btn-primary zb-reveal" data-reveal="1">${esc(t('tShow'))} <kbd>${esc(t('tShowKey'))}</kbd></button>`}`;
        }
        els.train.innerHTML = `
            ${modeHtml()}
            ${trainOptions()}
            <p class="zb-muted zb-how">${esc(t('tHow'))}</p>
            <div class="zb-train-card">
                <p class="zb-train-meta"><span>${esc(t('tDue', { n: due }))}</span> · <span>${esc(t('tNewLeft', { n: fresh }))}</span> · <span>${esc(t('tSession', { n: trainer.seen, p: pct }))}</span></p>
                ${body}
            </div>`;
    }

    // ---- Train: execution with a timer (the Algorithms page's trainer, here) ----
    // The case is set up from a scramble (its algorithm undone, then a random
    // AUF) and timed. Times go to AlgProgress, like the Algorithms trainer, so
    // a case's average is the same on both pages; the cases being learnt and
    // the slow ones are dealt more often (AlgProgress.pick).
    const exec = { current: null, auf: 0, phase: 'ready', start: 0, raf: 0, times: [], last: null, tracker: null, cubeOpen: false };
    const scrambleOf = (c, auf) => { const m = ['', 'U', 'U2', "U'"][auf]; return Core.invert(algFor(c)) + (m ? ' ' + m : ''); };
    const secs = ms => (ms / 1000).toFixed(2);

    function execPick() {
        const list = pool();
        if (!list.length) return null;
        if (!Prog) return list[Math.floor(Math.random() * list.length)];
        const keys = list.map(pkey);
        const j = Prog.pick(keys, { weighted: true, avoid: exec.last ? pkey(exec.last) : null });
        return list[j < 0 ? 0 : j];
    }
    function execNext() {
        stopExecClock();
        exec.current = execPick();
        exec.auf = Math.floor(Math.random() * 4);
        exec.phase = 'ready';
        renderExec();
    }
    function stopExecClock() { cancelAnimationFrame(exec.raf); exec.raf = 0; if (exec.phase === 'running') exec.phase = 'ready'; }

    function renderExec() {
        const list = pool();
        // A case just timed stays on screen until "next", even if marking it
        // took it out of the selection (e.g. marked known while training the
        // ones not known yet).
        if (exec.current && exec.phase !== 'done' && !list.includes(exec.current)) exec.current = null;
        if (!exec.current && list.length) { exec.current = execPick(); exec.auf = Math.floor(Math.random() * 4); exec.phase = 'ready'; }
        const c = exec.current;
        const times = exec.times;
        const mean = times.length ? secs(times.reduce((a, x) => a + x.ms, 0) / times.length) : '—';
        const best = times.length ? secs(Math.min(...times.map(x => x.ms))) : '—';
        let body;
        if (!c) body = `<p class="zb-empty">${esc(t('tEmpty'))}</p>`;
        else {
            const scramble = scrambleOf(c, exec.auf);
            const tr = cubeTracker(scramble);
            const status = { ready: 'xReady', running: 'xRunning', done: 'xDone' }[exec.phase];
            // with a smart cube: the scramble lights up as it is done, and the clock says what the cube waits for
            const cubeStatus = tr ? (exec.phase === 'running' ? Bt().text('bt.solving') : exec.phase === 'ready' ? Bt().text(tr.phase === 'setup' ? 'bt.setup' : 'bt.ready') : t('xDoneCube')) : '';
            const scrambleHtml = tr && exec.phase === 'ready'
                ? scramble.split(/\s+/).map((m, i) => `<span class="${i < tr.progress ? 'is-done' : ''}">${esc(m)}</span>`).join(' ')
                : esc(scramble);
            const st = statusOf(c);
            const stats = Prog ? Prog.stats(pkey(c)) : null;
            const answer = exec.phase === 'done' ? `
                <div class="zb-answer">
                    <h3><span class="zb-muted">${esc(t('xAnswer'))}</span> ${esc(short(c.name))} <span class="zb-muted">· ${esc(c.set)} ${esc(t('group', { n: c.groupN }))}</span></h3>
                    <p class="zb-auf">${esc(exec.auf ? t('tAuf', { auf: ['', "U'", 'U2', 'U'][exec.auf] }) : t('tNoAuf'))}</p>
                    <code class="zb-alg zb-alg-big">${esc(algFor(c))}</code>
                    ${stats && stats.count && stats.average !== null ? `<p class="zb-muted">${esc(t('xCaseAvg', { avg: secs(stats.average), n: stats.count }))}</p>` : ''}
                    <div class="zb-mark" role="group" aria-label="${esc(t('xMark'))}">
                        <span class="zb-muted">${esc(t('xMark'))}:</span>
                        ${['new', 'learning', 'known'].map((k, i) => `<button type="button" class="zb-filter" data-xmark="${k}" aria-pressed="${st === k}"><kbd>${i + 1}</kbd> ${esc(t('st_' + k))}</button>`).join('')}
                    </div>
                    <p class="zb-muted">${esc(t('xKeys'))}</p>
                    ${recogHtml(c)}
                    <button type="button" class="btn btn-primary" data-xnext="1">${esc(t('xNext'))} <kbd>${esc(t('tShowKey'))}</kbd></button>
                </div>` : '';
            body = `
                <div class="zb-x-scramble"><span class="zb-muted">${esc(t('xScramble'))}</span><code class="zb-alg${tr ? ' zb-x-bt' : ''}">${scrambleHtml}</code></div>
                <div class="zb-train-diagram">${diagram(Core.aufLayer(c.ll, exec.auf), '?')}</div>
                <button type="button" class="zb-x-clock" id="zb-x-clock" data-xclock="1" data-phase="${exec.phase}">
                    <span class="zb-x-time" id="zb-x-time">${exec.phase === 'done' && times.length ? secs(times[0].ms) : '0.00'}</span>
                    <span class="zb-x-status">${cubeStatus ? esc(cubeStatus) : `${esc(t(status))} <span class="zb-muted">· ${esc(t('xTap'))}</span>`}</span>
                </button>
                ${answer}`;
        }
        const timeList = times.length
            ? `<ol class="zb-x-times" reversed>${times.slice(0, 50).map(x => `<li><span>${esc(short(x.name))}</span><b>${secs(x.ms)}</b></li>`).join('')}</ol>`
            : `<p class="zb-muted">${esc(t('xNone'))}</p>`;
        els.train.innerHTML = `
            ${modeHtml()}
            ${trainOptions()}
            <p class="zb-muted zb-how">${esc(t('xHow'))}</p>
            ${cubeBarHtml()}
            <div class="zb-x-layout">
                <div class="zb-train-card">${body}</div>
                <aside class="zb-x-side">
                    <div class="zb-x-stats">
                        <div><span class="zb-muted">${esc(t('xMean'))}</span><b>${mean}</b></div>
                        <div><span class="zb-muted">${esc(t('xBest'))}</span><b>${best}</b></div>
                        <div><span class="zb-muted">${esc(t('xCount'))}</span><b>${times.length}</b></div>
                    </div>
                    <div class="zb-x-head"><span>${esc(t('xTimes'))}</span>${times.length ? `<button type="button" class="zb-goto" data-xclear="1">${esc(t('xClear'))}</button>` : ''}</div>
                    ${timeList}
                </aside>
            </div>`;
    }

    // ---- Train / Execute with a smart cube (cube-bt.js) ----------------------------
    // The tracker follows the cube from solved: the scramble is the setup; its
    // first move after starts the clock, a solved cube stops it, and a move
    // while a solve is shown deals the next case (the cube is solved then).
    const Bt = () => window.CubeBT || null;
    const cubeOn = () => !!(Bt() && Bt().state().connected);
    function cubeTracker(scramble) {
        if (!cubeOn()) { exec.tracker = null; return null; }
        if (!exec.tracker || exec.tracker.setup !== scramble) exec.tracker = new (Bt().Tracker)(scramble);
        return exec.tracker;
    }
    function cubeBarHtml() {
        if (!Bt()) return '';
        const on = cubeOn();
        return `<div class="zb-x-cube">
            <button type="button" class="zb-filter" data-xcube="1" aria-expanded="${exec.cubeOpen}"><span class="zb-x-dot${on ? ' is-on' : ''}"></span>${esc(t('xCube'))}: ${esc(Bt().statusText())}</button>
            ${exec.cubeOpen ? `<div class="zb-x-cubepanel"><p class="zb-muted">${esc(t('xCubeHow'))}</p>${Bt().panelHtml()}</div>` : ''}
        </div>`;
    }
    const trainingExec = () => built && !root.hidden && load().prefs.tab === 'train' && load().prefs.tMode === 'exec'
        && (() => { const v = document.getElementById('tutorial-view'); return !v || v.classList.contains('active'); })();
    function onCubeMove(m) {
        if (!trainingExec() || !exec.current) return;
        if (exec.phase === 'done') { execNext(); if (!exec.tracker) return; }
        const tr = exec.tracker || cubeTracker(scrambleOf(exec.current, exec.auf));
        if (!tr) return;
        const r = tr.feed(m);
        if (r === 'start' && exec.phase === 'ready') execToggle();
        else if (r === 'solved') { if (exec.phase === 'ready') execToggle(); if (exec.phase === 'running') execToggle(); }
        else if ((r === 'setup' || r === 'ready') && exec.phase === 'ready') renderExec();
    }
    function hookCube() {
        const b = Bt();
        if (!b || hookCube.done) return;
        hookCube.done = true;
        b.onMove(onCubeMove);
        b.onStatus(() => { if (trainingExec()) renderExec(); });
        b.onResync(() => { if (exec.tracker) { exec.tracker.markSolved(); if (trainingExec() && exec.phase === 'ready') renderExec(); } });
    }

    function execToggle() {
        const c = exec.current;
        if (!c) return;
        if (exec.phase === 'ready') {
            exec.phase = 'running';
            exec.start = performance.now();
            renderExec();
            const tick = () => {
                const el = document.getElementById('zb-x-time');
                if (el && exec.phase === 'running') { el.textContent = secs(performance.now() - exec.start); exec.raf = requestAnimationFrame(tick); }
            };
            exec.raf = requestAnimationFrame(tick);
        } else if (exec.phase === 'running') {
            const ms = performance.now() - exec.start;
            cancelAnimationFrame(exec.raf);
            exec.phase = 'done';
            exec.times.unshift({ name: c.name, ms });
            exec.last = c;
            if (Prog) Prog.record(pkey(c), ms);
            if (statusOf(c) === 'new') setStatus(c, 'learning');
            renderExec();
            renderFacts();
            const next = els.train.querySelector('[data-xnext]');
            if (next) next.focus();
        } else execNext();
    }

    function execMark(status) {
        if (!exec.current || exec.phase !== 'done') return;
        setStatus(exec.current, status);
        renderExec();
        renderFacts();
    }

    function rate(kind) {
        const c = trainer.current;
        if (!c || !trainer.revealed) return;
        const s = load();
        const r = s.srs[c.name] || { box: 0, due: 0, streak: 0 };
        const now = Date.now();
        if (kind === 'again') { r.box = 0; r.streak = 0; r.due = now + 60 * 1000; setStatus(c, 'learning'); }
        else if (kind === 'hard') { r.box = Math.max(1, r.box); r.streak = 0; r.due = now + Math.max(10 * 60 * 1000, INTERVALS[r.box] * DAY / 2); if (statusOf(c) === 'new') setStatus(c, 'learning'); }
        else {
            r.box = Math.min(INTERVALS.length - 1, r.box + 1);
            r.streak = (r.streak || 0) + 1;
            r.due = now + INTERVALS[r.box] * DAY;
            setStatus(c, r.streak >= 3 ? 'known' : (statusOf(c) === 'known' ? 'known' : 'learning'));
            trainer.right++;
        }
        s.srs[c.name] = r;
        save();
        trainer.seen++;
        trainer.last = c;
        trainer.current = null;
        renderTrain();
        renderFacts();
        const focus = els.train.querySelector('[data-reveal]') || els.train.querySelector('[data-ahead]');
        if (focus) focus.focus();
    }

    function reveal() {
        if (!trainer.current || trainer.revealed) return;
        trainer.revealed = true;
        renderTrain();
        const good = els.train.querySelector('[data-rate="good"]');
        if (good) good.focus();
    }

    function startTraining(set, group) {
        const p = load().prefs;
        p.tSet = set; p.tGroup = group || 'all';
        save();
        trainer.current = null; trainer.ahead = false;
        showTab('train', true);
        els.train.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // ---- Method ---------------------------------------------------------------
    function renderMethod() {
        const list = k => `<ul>${t(k).map(s => `<li>${esc(s)}</li>`).join('')}</ul>`;
        els.method.innerHTML = `
            <article class="zb-method">
                <h2>${esc(t('m1t'))}</h2>${list('m1')}
                <h2>${esc(t('m2t'))}</h2>${list('m2')}
                <h2>${esc(t('m3t'))}</h2>${list('m3')}
                <h2>${esc(t('m4t'))}</h2><p>${esc(t('m4'))}</p>
                <button type="button" class="btn btn-primary" data-tab="cases">${esc(t('backToCases'))}</button>
            </article>`;
    }

    // ---- events -----------------------------------------------------------------
    function onClick(e) {
        const b = e.target.closest('button, a');
        if (!b || !root.contains(b)) return;
        const ds = b.dataset;
        if (ds.tab) { showTab(ds.tab); if (b.classList.contains('zb-tab')) b.focus(); }
        else if (ds.set) { load().prefs.set = ds.set; save(); renderCases(); }
        else if (ds.filter) { load().prefs.filter = ds.filter; save(); renderCases(); }
        else if (ds.cycle) cycle(ds.cycle);
        else if (ds.goto) gotoCase(ds.goto);
        else if (ds.trainSet) startTraining(ds.trainSet, 'all');
        else if (ds.trainGroup) { const [s, n] = ds.trainGroup.split('|'); startTraining(s, n); }
        else if (ds.reveal) reveal();
        else if (ds.rate) rate(ds.rate);
        else if (ds.ahead) { trainer.ahead = true; trainer.current = null; renderTrain(); }
        else if (ds.mode) { load().prefs.tMode = ds.mode === 'exec' ? 'exec' : 'recog'; save(); trainer.current = null; exec.current = null; renderTrain(); }
        else if (ds.xclock) execToggle();
        else if (ds.xnext) execNext();
        else if (ds.xmark) execMark(ds.xmark);
        else if (ds.xclear) { exec.times = []; renderExec(); }
        else if (ds.xcube) { exec.cubeOpen = !exec.cubeOpen; renderExec(); }
        else if (ds.cbt && Bt()) Bt().panelAction(ds.cbt, els.train).then(() => { if (load().prefs.tMode === 'exec') renderExec(); });
    }

    function onChange(e) {
        const p = load().prefs;
        const id = e.target.id;
        if (id === 'zb-t-set') { p.tSet = e.target.value; p.tGroup = 'all'; }
        else if (id === 'zb-t-group') p.tGroup = e.target.value;
        else if (id === 'zb-t-which') p.tWhich = e.target.value;
        else if (id === 'zb-t-new') p.newLimit = Math.max(0, Math.min(72, parseInt(e.target.value, 10) || 0));
        else return;
        save();
        trainer.current = null; trainer.ahead = false; trainer.newShown = 0;
        exec.current = null; stopExecClock();
        renderTrain();
        const again = els.train.querySelector('#' + id);
        if (again) again.focus();
    }

    let noteTimer = null;
    function onInput(e) {
        const el = e.target;
        const s = load();
        if (el.dataset.note) {
            const m = s.mine[el.dataset.note] = s.mine[el.dataset.note] || {};
            m.note = el.value.slice(0, 500);
            clearTimeout(noteTimer);
            noteTimer = setTimeout(save, 300);
        } else if (el.dataset.myalg) {
            const c = data().byName.get(el.dataset.myalg);
            if (!c) return;
            const m = s.mine[c.name] = s.mine[c.name] || {};
            const alg = el.value.trim().slice(0, 200);
            m.alg = alg;
            m.ok = !!alg && Core.solvesCase(alg, c);
            save();
            const card = el.closest('.zb-card');
            const msg = card && card.querySelector('.zb-mystate');
            if (msg) msg.textContent = alg ? t(m.ok ? 'myOk' : 'myBad') : t('myEmpty');
            const shown = card && card.querySelector('.zb-alg');
            if (shown) shown.textContent = algFor(c);
        }
    }

    document.addEventListener('keydown', e => {
        if (!built || root.hidden || load().prefs.tab !== 'train') return;
        const view = document.getElementById('tutorial-view');
        if (view && !view.classList.contains('active')) return;
        if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (load().prefs.tMode === 'exec') {
            if (e.repeat) { if (e.key === ' ') e.preventDefault(); return; }
            if (exec.phase === 'running') { e.preventDefault(); execToggle(); return; }
            if (e.key === ' ') { e.preventDefault(); execToggle(); }
            else if (exec.phase === 'done' && (e.key === '1' || e.key === '2' || e.key === '3')) {
                e.preventDefault();
                execMark({ 1: 'new', 2: 'learning', 3: 'known' }[e.key]);
            }
            return;
        }
        if (e.key === ' ' && trainer.current && !trainer.revealed) { e.preventDefault(); reveal(); }
        else if (trainer.revealed && (e.key === '1' || e.key === '2' || e.key === '3')) {
            e.preventDefault();
            rate({ 1: 'again', 2: 'hard', 3: 'good' }[e.key]);
        }
    });

    // Arrow keys move between the three tabs (the usual tablist pattern).
    root.addEventListener('keydown', e => {
        const tab = e.target.closest && e.target.closest('.zb-tab');
        if (!tab || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        const order = ['cases', 'train', 'method'];
        const i = order.indexOf(tab.dataset.tab) + (e.key === 'ArrowRight' ? 1 : -1);
        const next = order[(i + 3) % 3];
        showTab(next);
        const b = els.tabs.querySelector(`[data-tab="${next}"]`);
        if (b) b.focus();
        e.preventDefault();
    });

    // ---- the two tabs of the page: the beginner's guide and Learn ZB -----------
    const LEARN_TAB_KEY = 'cubinghq_learn_tab';
    const guidePane = document.getElementById('tut-pane-guide');
    const learnTabs = Array.from(document.querySelectorAll('[data-learn-tab]'));
    function learnTab(which, focus) {
        const zb = which === 'zb';
        learnTabs.forEach(b => {
            const on = b.dataset.learnTab === which;
            b.setAttribute('aria-selected', String(on));
            b.tabIndex = on ? 0 : -1;
            if (on && focus) b.focus();
        });
        if (guidePane) guidePane.hidden = zb;
        root.hidden = !zb;
        try { localStorage.setItem(LEARN_TAB_KEY, which); } catch (e) { /* private mode */ }
        if (zb) open();
    }
    learnTabs.forEach(b => {
        b.addEventListener('click', () => learnTab(b.dataset.learnTab));
        b.addEventListener('keydown', e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            learnTab(b.dataset.learnTab === 'zb' ? 'guide' : 'zb', true);
        });
    });
    let savedTab = 'guide';
    try { savedTab = localStorage.getItem(LEARN_TAB_KEY) === 'zb' ? 'zb' : 'guide'; } catch (e) { /* private mode */ }

    function open() {
        if (!built) build();
        else { renderFacts(); if (load().prefs.tab === 'cases') renderCases(); }
    }
    function leave() { stopExecClock(); }

    // The page opens on the tab used last; the ZB tab is built only when shown.
    if (savedTab === 'zb') learnTab('zb');

    document.addEventListener('app-language-changed', () => { if (built) render(); });

    window.ZBLearn = { open, leave };
})();
