/* ============================================================
   CubingHQ — competition day, and the podium forecast
   ------------------------------------------------------------
   Both read the public WCIF of a competition from the WCA (the same
   source as the Simulator), with a WCA ID to know who is asking.

     - Competition day: the visitor's groups, stations and staff tasks
       in order with the room and the time there, what comes next, the
       rest of the schedule, the calendar and reminders of the phone, and a packing list. The day
       is kept in this browser, because venues have bad internet.
     - Podium: the visitor's own average against everybody registered in
       the event: the chance of each place, worked out exactly.
       Each average moves about 5% around what the person usually does,
       and a WCA personal best is a good day, not a usual one, so others
       are expected a little (6%) above theirs. The page says all this:
       it is an estimate, not a promise.

   Rules checked by scripts/test_new_features.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    if (!TR) return;
    const { t, esc } = TR;
    const Day = root.CompDay || (typeof require === 'function' ? require('./comp-day.js') : null);
    const { NAMES, evName, WCAID, normId, compIdOf, codeOf, flat, dayOf, nextUp, ics } = Day;
    const API = 'https://www.worldcubeassociation.org/api/v0';
    TR.text({
        en: {
            'day.calTitle': 'On your phone', 'day.lead': 'Warn me', 'day.leadN': '{n} min before', 'day.scope': 'What to put', 'day.scopeMine': 'My groups and tasks', 'day.scopeAll': 'The whole schedule', 'day.calIos': 'iPhone Calendar', 'day.calGoogle': 'Google Calendar', 'day.calFile': 'Calendar file', 'day.calNote': 'In both calendars it is a subscription: if your group changes, the calendar changes. On the iPhone, leave the alarms on when you subscribe. Google can take a day to update and ignores the warnings: turn on notifications for that calendar, or add your groups one by one.', 'day.calOne': 'One by one in Google, with your usual warning', 'day.remHow': 'Reminders: set it up once', 'day.remWhy': 'Apple does not let a website write in Reminders. A shortcut does it for you. The names of the actions may change with your iPhone\'s language.', 'day.rem1': 'In the Shortcuts app, make a new shortcut called exactly CubingHQ.', 'day.rem2': 'Add "Get Dictionary from Input", with the Shortcut Input.', 'day.rem3': 'Add "Get Dictionary Value" for the key items.', 'day.rem4': 'Add "Repeat with Each" over that value.', 'day.rem5': 'Inside it, get the values of the keys title and when from the Repeat Item.', 'day.rem6': 'Still inside, "Add New Reminder": title as the text, and an alert at the time in when.', 'day.remRun': 'Send to Reminders', 'day.remOnce': 'Reminders do not update by themselves. If the groups change, delete them and send again.',
            'day.title': 'Competition day', 'day.desc': 'Your groups, schedule, staff tasks and packing list, kept on your phone.', 'pod.title': 'Podium forecast', 'pod.desc': 'Your average against everyone registered: which place to expect.',
            'day.id': 'Your WCA ID', 'day.find': 'My competitions', 'day.loading': 'Asking the WCA…', 'day.err': 'The WCA did not answer. Check your connection and try again.', 'day.err404': 'There is no WCA account with that ID.', 'day.badid': 'That is not a WCA ID (like 2019SILV01).', 'day.none': 'No upcoming competitions for this ID.', 'day.pick': 'Choose the competition', 'day.link': 'Or paste its address on the WCA or competitiongroups.com', 'day.open': 'Open', 'day.change': 'Another competition', 'day.refresh': 'Update',
            'day.next': 'Next', 'day.now': 'Now', 'day.in': 'in {x}', 'day.compete': 'You compete', 'day.judge': 'Judge', 'day.scramble': 'Scramble', 'day.run': 'Runner', 'day.staff': 'Staff', 'day.group': 'Group {n}', 'day.round': 'Round {n}', 'day.station': 'Station {n}', 'day.over': 'Nothing else of yours today.',
            'day.mine': 'Your groups and tasks', 'day.nogroups': 'The groups are not out yet. This is the schedule of your events; press Update closer to the day.', 'day.notreg': 'This ID is not in the list of competitors, so only the general schedule is shown.', 'day.all': 'Full schedule', 'day.cal': 'Add to my calendar', 'day.saved': 'Kept on this device, {d}. Groups can change: check the venue too.', 'day.tz': 'Times of the venue.',
            'day.pack': 'Packing list', 'day.add': 'Add something', 'day.addBtn': 'Add', 'day.del': 'Remove {x}', 'day.p.id': 'ID document', 'day.p.cube': 'Cube for {e}', 'day.p.spare': 'Spare main cube', 'day.p.lube': 'Lubricant', 'day.p.water': 'Water and something to eat', 'day.p.blind': 'Blindfold', 'day.p.warm': 'Warm layer (halls are cold)', 'day.p.charger': 'Phone charger',
            'pod.event': 'Event', 'pod.mine': 'Your usual average (seconds)', 'pod.place': 'Most likely place: {p}', 'pod.of': 'of {n} registered. Usually between {a} and {b}.', 'pod.podium': 'Podium', 'pod.win': 'Win', 'pod.final': 'Top 8', 'pod.need': 'For the podium to be 50/50 you need an average of about {s}.', 'pod.have': 'You are where the podium is a coin toss or better.', 'pod.rivals': 'Around you', 'pod.you': 'You', 'pod.pb': 'PR average', 'pod.note': 'An estimate, not a promise: each result moves about 5% and everyone else is expected 6% above their WCA record. {n} people without an official result count as last.', 'pod.asof': 'Registrations as of {d}.', 'pod.few': 'Nobody else is registered in this event yet.', 'pod.noavg': 'Write your usual average to estimate.', 'pod.from': 'From your last solves on the timer.', 'pod.frompb': 'From your WCA record, a little higher.',
            'pod.mineb': 'Your usual best in a round (seconds)', 'pod.needb': 'For the podium to be 50/50 you need a best of about {s}.', 'pod.noavgb': 'Write your usual best in a round to estimate.', 'pod.pbb': 'PR single', 'pod.fromb': 'From your last attempts on the timer: the best of three you can expect, DNFs counted.', 'pod.fromyou': 'The value you wrote, kept on this device. Clear it to go back to the automatic one.', 'pod.sure': 'of {n} registered. Almost certainly {a}.', 'pod.nosup': 'This competition only has events without a time to compare (FMC, Multi-Blind), so there is no forecast.', 'pod.nores': 'Nobody else registered in this event has an official result to compare with yet.', 'pod.notin': 'You are not among the accepted registrations for this event. This is the forecast as if you were, and you are counted in the total.', 'pod.est': '≈ no official average: worked out from their single.',
        },
        pt: {
            'day.calTitle': 'No teu telemóvel', 'day.lead': 'Avisar-me', 'day.leadN': '{n} min antes', 'day.scope': 'O que pôr', 'day.scopeMine': 'Os meus grupos e tarefas', 'day.scopeAll': 'O horário todo', 'day.calIos': 'Calendário do iPhone', 'day.calGoogle': 'Google Calendar', 'day.calFile': 'Ficheiro de calendário', 'day.calNote': 'Nos dois calendários é uma subscrição: se o teu grupo mudar, o calendário muda. No iPhone, deixa os avisos ligados quando subscreveres. O Google pode demorar um dia a atualizar e ignora os avisos: liga as notificações desse calendário, ou junta os teus grupos um a um.', 'day.calOne': 'Um a um no Google, com o teu aviso habitual', 'day.remHow': 'Lembretes: preparar uma vez', 'day.remWhy': 'A Apple não deixa um site escrever nos Lembretes. Um atalho faz isso por ti. Os nomes das ações podem mudar com a língua do iPhone.', 'day.rem1': 'Na app Atalhos, cria um atalho chamado exatamente CubingHQ.', 'day.rem2': 'Junta "Obter dicionário da entrada" (Get Dictionary from Input), com a entrada do atalho.', 'day.rem3': 'Junta "Obter valor do dicionário" (Get Dictionary Value) para a chave items.', 'day.rem4': 'Junta "Repetir com cada" (Repeat with Each) sobre esse valor.', 'day.rem5': 'Lá dentro, obtém os valores das chaves title e when do elemento da repetição.', 'day.rem6': 'Ainda lá dentro, "Adicionar novo lembrete" (Add New Reminder): title como texto e um alerta à hora de when.', 'day.remRun': 'Enviar para os Lembretes', 'day.remOnce': 'Os lembretes não se atualizam sozinhos. Se os grupos mudarem, apaga-os e envia outra vez.',
            'day.title': 'Dia de competição', 'day.desc': 'Os teus grupos, horário, tarefas de staff e lista do que levar, guardados no telemóvel.', 'pod.title': 'Previsão de pódio', 'pod.desc': 'A tua média contra a de todos os inscritos: que lugar esperar.',
            'day.id': 'O teu WCA ID', 'day.find': 'As minhas competições', 'day.loading': 'A perguntar à WCA…', 'day.err': 'A WCA não respondeu. Vê a tua ligação e tenta outra vez.', 'day.err404': 'Não há nenhuma conta WCA com esse ID.', 'day.badid': 'Isso não é um WCA ID (como 2019SILV01).', 'day.none': 'Este ID não tem competições marcadas.', 'day.pick': 'Escolhe a competição', 'day.link': 'Ou cola o endereço na WCA ou no competitiongroups.com', 'day.open': 'Abrir', 'day.change': 'Outra competição', 'day.refresh': 'Atualizar',
            'day.next': 'A seguir', 'day.now': 'Agora', 'day.in': 'daqui a {x}', 'day.compete': 'Competes', 'day.judge': 'Juiz', 'day.scramble': 'Baralhar', 'day.run': 'Runner', 'day.staff': 'Staff', 'day.group': 'Grupo {n}', 'day.round': 'Ronda {n}', 'day.station': 'Mesa {n}', 'day.over': 'Já não tens mais nada.',
            'day.mine': 'Os teus grupos e tarefas', 'day.nogroups': 'Os grupos ainda não saíram. Este é o horário das tuas provas; carrega em Atualizar mais perto do dia.', 'day.notreg': 'Este ID não está na lista de competidores, por isso só aparece o horário geral.', 'day.all': 'Horário completo', 'day.cal': 'Pôr no meu calendário', 'day.saved': 'Guardado neste aparelho, {d}. Os grupos podem mudar: confirma também no local.', 'day.tz': 'Horas do local da competição.',
            'day.pack': 'O que levar', 'day.add': 'Acrescentar algo', 'day.addBtn': 'Juntar', 'day.del': 'Tirar {x}', 'day.p.id': 'Documento de identificação', 'day.p.cube': 'Cubo de {e}', 'day.p.spare': 'Cubo principal de reserva', 'day.p.lube': 'Lubrificante', 'day.p.water': 'Água e algo para comer', 'day.p.blind': 'Venda', 'day.p.warm': 'Casaco (os pavilhões são frios)', 'day.p.charger': 'Carregador do telemóvel',
            'pod.event': 'Prova', 'pod.mine': 'A tua média habitual (segundos)', 'pod.place': 'Lugar mais provável: {p}', 'pod.of': 'de {n} inscritos. Quase sempre entre {a} e {b}.', 'pod.podium': 'Pódio', 'pod.win': 'Ganhar', 'pod.final': 'Top 8', 'pod.need': 'Para o pódio ser 50/50 precisas de uma média de cerca de {s}.', 'pod.have': 'Estás no ponto em que o pódio é 50/50 ou melhor.', 'pod.rivals': 'À tua volta', 'pod.you': 'Tu', 'pod.pb': 'Recorde de média', 'pod.note': 'É uma estimativa, não uma promessa: cada resultado varia cerca de 5% e conta-se com os outros 6% acima do recorde WCA deles. {n} pessoas sem resultado oficial contam como últimas.', 'pod.asof': 'Inscritos vistos em {d}.', 'pod.few': 'Ainda não há mais ninguém inscrito nesta prova.', 'pod.noavg': 'Escreve a tua média habitual para estimar.', 'pod.from': 'Das tuas últimas resoluções no cronómetro.', 'pod.frompb': 'Do teu recorde WCA, um pouco acima.',
            'pod.mineb': 'O teu melhor tempo habitual numa ronda (segundos)', 'pod.needb': 'Para o pódio ser 50/50 precisas de um melhor tempo de cerca de {s}.', 'pod.noavgb': 'Escreve o teu melhor tempo habitual numa ronda para estimar.', 'pod.pbb': 'Recorde de single', 'pod.fromb': 'Das tuas últimas tentativas no cronómetro: o melhor de três que podes esperar, já com os DNF.', 'pod.fromyou': 'O valor que escreveste, guardado neste aparelho. Apaga-o para voltar ao automático.', 'pod.sure': 'de {n} inscritos. Quase de certeza {a}.', 'pod.nosup': 'Esta competição só tem provas sem um tempo para comparar (FMC, Multi-Blind), por isso não há previsão.', 'pod.nores': 'Mais nenhum inscrito nesta prova tem ainda um resultado oficial para comparar.', 'pod.notin': 'Não estás entre os inscritos aceites nesta prova. A previsão é como se estivesses, e o total já te inclui.', 'pod.est': '≈ sem média oficial: calculada a partir do single.',
        },
        es: {
            'day.calTitle': 'En tu móvil', 'day.lead': 'Avisarme', 'day.leadN': '{n} min antes', 'day.scope': 'Qué poner', 'day.scopeMine': 'Mis grupos y tareas', 'day.scopeAll': 'Todo el horario', 'day.calIos': 'Calendario del iPhone', 'day.calGoogle': 'Google Calendar', 'day.calFile': 'Archivo de calendario', 'day.calNote': 'En los dos calendarios es una suscripción: si tu grupo cambia, el calendario cambia. En el iPhone, deja los avisos activados al suscribirte. Google puede tardar un día en actualizar e ignora los avisos: activa las notificaciones de ese calendario, o añade tus grupos uno a uno.', 'day.calOne': 'Uno a uno en Google, con tu aviso habitual', 'day.remHow': 'Recordatorios: prepararlo una vez', 'day.remWhy': 'Apple no deja que una web escriba en Recordatorios. Un atajo lo hace por ti. Los nombres de las acciones pueden cambiar con el idioma del iPhone.', 'day.rem1': 'En la app Atajos, crea un atajo llamado exactamente CubingHQ.', 'day.rem2': 'Añade "Obtener diccionario de la entrada" (Get Dictionary from Input), con la entrada del atajo.', 'day.rem3': 'Añade "Obtener valor del diccionario" (Get Dictionary Value) para la clave items.', 'day.rem4': 'Añade "Repetir con cada uno" (Repeat with Each) sobre ese valor.', 'day.rem5': 'Dentro, obtén los valores de las claves title y when del ítem de repetición.', 'day.rem6': 'También dentro, "Añadir recordatorio" (Add New Reminder): title como texto y un aviso a la hora de when.', 'day.remRun': 'Enviar a Recordatorios', 'day.remOnce': 'Los recordatorios no se actualizan solos. Si los grupos cambian, bórralos y envía otra vez.',
            'day.title': 'Día de competición', 'day.desc': 'Tus grupos, horario, tareas de staff y lista de lo que llevar, guardados en el móvil.', 'pod.title': 'Previsión de podio', 'pod.desc': 'Tu media contra la de todos los inscritos: qué puesto esperar.',
            'day.id': 'Tu WCA ID', 'day.find': 'Mis competiciones', 'day.loading': 'Preguntando a la WCA…', 'day.err': 'La WCA no ha respondido. Revisa tu conexión e inténtalo de nuevo.', 'day.err404': 'No hay ninguna cuenta WCA con ese ID.', 'day.badid': 'Eso no es un WCA ID (como 2019SILV01).', 'day.none': 'Este ID no tiene competiciones próximas.', 'day.pick': 'Elige la competición', 'day.link': 'O pega su dirección en la WCA o en competitiongroups.com', 'day.open': 'Abrir', 'day.change': 'Otra competición', 'day.refresh': 'Actualizar',
            'day.next': 'A continuación', 'day.now': 'Ahora', 'day.in': 'en {x}', 'day.compete': 'Compites', 'day.judge': 'Juez', 'day.scramble': 'Mezclar', 'day.run': 'Runner', 'day.staff': 'Staff', 'day.group': 'Grupo {n}', 'day.round': 'Ronda {n}', 'day.station': 'Mesa {n}', 'day.over': 'Ya no te queda nada.',
            'day.mine': 'Tus grupos y tareas', 'day.nogroups': 'Los grupos aún no han salido. Este es el horario de tus pruebas; pulsa Actualizar más cerca del día.', 'day.notreg': 'Este ID no está en la lista de competidores, así que solo se ve el horario general.', 'day.all': 'Horario completo', 'day.cal': 'Añadir a mi calendario', 'day.saved': 'Guardado en este dispositivo, {d}. Los grupos pueden cambiar: confírmalo también en el lugar.', 'day.tz': 'Horas del lugar de la competición.',
            'day.pack': 'Qué llevar', 'day.add': 'Añadir algo', 'day.addBtn': 'Añadir', 'day.del': 'Quitar {x}', 'day.p.id': 'Documento de identidad', 'day.p.cube': 'Cubo de {e}', 'day.p.spare': 'Cubo principal de repuesto', 'day.p.lube': 'Lubricante', 'day.p.water': 'Agua y algo de comer', 'day.p.blind': 'Antifaz', 'day.p.warm': 'Abrigo (los pabellones son fríos)', 'day.p.charger': 'Cargador del móvil',
            'pod.event': 'Prueba', 'pod.mine': 'Tu media habitual (segundos)', 'pod.place': 'Puesto más probable: {p}', 'pod.of': 'de {n} inscritos. Casi siempre entre {a} y {b}.', 'pod.podium': 'Podio', 'pod.win': 'Ganar', 'pod.final': 'Top 8', 'pod.need': 'Para que el podio sea 50/50 necesitas una media de unos {s}.', 'pod.have': 'Estás en el punto en que el podio es 50/50 o mejor.', 'pod.rivals': 'A tu alrededor', 'pod.you': 'Tú', 'pod.pb': 'Récord de media', 'pod.note': 'Es una estimación, no una promesa: cada resultado varía un 5% y se cuenta con los demás un 6% por encima de su récord WCA. {n} personas sin resultado oficial cuentan como últimas.', 'pod.asof': 'Inscritos vistos el {d}.', 'pod.few': 'Aún no hay nadie más inscrito en esta prueba.', 'pod.noavg': 'Escribe tu media habitual para estimar.', 'pod.from': 'De tus últimas resoluciones en el cronómetro.', 'pod.frompb': 'De tu récord WCA, un poco por encima.',
            'pod.mineb': 'Tu mejor tiempo habitual en una ronda (segundos)', 'pod.needb': 'Para que el podio sea 50/50 necesitas un mejor tiempo de unos {s}.', 'pod.noavgb': 'Escribe tu mejor tiempo habitual en una ronda para estimar.', 'pod.pbb': 'Récord de single', 'pod.fromb': 'De tus últimos intentos en el cronómetro: el mejor de tres que puedes esperar, contando los DNF.', 'pod.fromyou': 'El valor que escribiste, guardado en este dispositivo. Bórralo para volver al automático.', 'pod.sure': 'de {n} inscritos. Casi seguro {a}.', 'pod.nosup': 'Esta competición solo tiene pruebas sin un tiempo que comparar (FMC, Multi-Blind), así que no hay previsión.', 'pod.nores': 'Nadie más inscrito en esta prueba tiene aún un resultado oficial con el que comparar.', 'pod.notin': 'No estás entre los inscritos aceptados en esta prueba. La previsión es como si lo estuvieras, y el total ya te incluye.', 'pod.est': '≈ sin media oficial: calculada a partir del single.',
        },
    });

    // ---- the podium --------------------------------------------------------------------------
    const SINGLE = new Set(['333bf', '444bf', '555bf']);     // ranked by best attempt
    const SKIP = new Set(['333mbf', '333fm']);               // not a time
    const RECORD = 1.06, SPREAD = 0.05;
    /**
     * Everyone else in the event: { list: [{ name, wcaId, country, pb (ms), est }] best first,
     * unknown: how many without any result, mine, inside: am I registered }.
     * est: no official average, so worked out from the single, with the usual
     * distance between the two among the others of this event.
     */
    function field(wcif, event, wcaId) {
        const solo = SINGLE.has(event), list = [], ratios = [], singles = [];
        let unknown = 0, mine = null, inside = false;
        (wcif.persons || []).forEach(p => {
            if (!p.registration || p.registration.status !== 'accepted' || !(p.registration.eventIds || []).includes(event)) return;
            const best = type => { const b = (p.personalBests || []).find(x => x.eventId === event && x.type === type); return b && b.best > 0 ? b.best * 10 : null; };
            const single = best('single'), average = solo ? null : best('average'), me = !!p.wcaId && p.wcaId === wcaId;
            if (single && average) ratios.push(average / single);
            if (me) inside = true;
            const pb = solo ? single : average, one = { name: p.name, wcaId: p.wcaId || '', country: p.countryIso2 || '', pb };
            if (pb) { if (me) mine = pb; else list.push(one); }
            else if (single) singles.push({ one, single, me });
            else if (!me) unknown++;
        });
        ratios.sort((a, b) => a - b);
        const ratio = ratios.length >= 5 ? Math.min(1.6, Math.max(1.05, ratios[ratios.length >> 1])) : 1.2;
        singles.forEach(x => { const pb = Math.round(x.single * ratio); if (x.me) mine = pb; else list.push(Object.assign(x.one, { pb, est: true })); });
        return { list: list.sort((a, b) => a.pb - b.pb), unknown, mine, inside };
    }
    /** The best of three attempts to expect (ms). attempts: times, null for a DNF. null when there is too little to go by. */
    function bestOfThree(attempts) {
        const v = attempts.filter(x => x > 0).sort((a, b) => a - b), n = attempts.length;
        if (n < 5 || v.length < 3) return null;
        const under = k => 1 - Math.pow(1 - k / n, 3), half = under(v.length) / 2;      // k of the n attempts this fast or faster
        return v[v.findIndex((x, i) => under(i + 1) >= half)];
    }
    /** The chance that a normal variable is below z. */
    function below(z) {
        const u = 1 / (1 + 0.2316419 * Math.abs(z));
        const tail = Math.exp(-z * z / 2) * 0.3989422804 * u * (0.31938153 + u * (-0.356563782 + u * (1.781477937 + u * (-1.821255978 + u * 1.330274429))));
        return z > 0 ? 1 - tail : tail;
    }
    // My own average, in steps of a quarter of its spread, and how likely each is.
    const STEPS = Array.from({ length: 33 }, (_, i) => -4 + i / 4), WEIGHT = STEPS.map(z => Math.exp(-z * z / 2));
    const TOTAL = WEIGHT.reduce((a, b) => a + b, 0);
    /**
     * The chance of each place: out[k] = k people finish ahead of me. For each
     * average of mine, every rival is ahead with a known chance, and those
     * chances are added up one rival at a time. `most`: the last place wanted.
     */
    function places(list, usual, most) {
        const size = Math.min(list.length, most === undefined ? list.length : most) + 1, out = new Float64Array(size), row = new Float64Array(size);
        const mu = Math.log(usual), gaps = list.map(p => (mu - Math.log(p.pb * RECORD)) / SPREAD);
        STEPS.forEach((z, k) => {
            row.fill(0); row[0] = 1;
            let sure = 0, top = 0;                           // surely ahead; the most there can be of the others
            for (const g of gaps) {
                const d = z + g;
                if (d > 6) { sure++; continue; }
                if (d < -6) break;                           // sorted: nobody after can be ahead
                const p = below(d);
                top = Math.min(top + 1, size - 1);
                for (let i = top; i > 0; i--) row[i] = row[i] * (1 - p) + row[i - 1] * p;
                row[0] *= 1 - p;
            }
            for (let i = 0; i <= top && i + sure < size; i++) out[i + sure] += row[i] * WEIGHT[k] / TOTAL;
        });
        return out;
    }
    /** usual: my usual average (ms). → { place, low, high, win, podium, top8 } */
    function forecast(list, usual) {
        const p = places(list, usual), share = n => Math.min(1, p.slice(0, n).reduce((a, b) => a + b, 0));
        const at = q => { let c = 0; for (let i = 0; i < p.length; i++) { c += p[i]; if (c >= q) return i + 1; } return p.length; };
        return { place: p.indexOf(Math.max(...p)) + 1, low: at(0.1), high: at(0.9), win: share(1), podium: share(3), top8: share(8) };
    }
    /** The usual average (ms) that makes the podium a coin toss. */
    function needFor(list) {
        if (list.length < 3) return null;
        let lo = list[2].pb * 0.7, hi = list[2].pb * 1.4;
        for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2, p = places(list, mid, 2); if (p[0] + p[1] + p[2] >= 0.5) lo = mid; else hi = mid; }
        return Math.round((lo + hi) / 2);
    }
    /** What the forecast needs of a competition, to keep it small on the device. until: when it is over (ms). */
    function slim(w) {
        const d = w.schedule || {}, start = Date.parse(d.startDate + 'T00:00:00Z');
        return { id: w.id, name: w.name, events: (w.events || []).map(e => ({ id: e.id })), until: start ? start + ((d.numberOfDays || 1) + 1) * 864e5 : 0,
            persons: (w.persons || []).filter(p => p.registration && p.registration.status === 'accepted').map(p => ({ name: p.name, wcaId: p.wcaId, countryIso2: p.countryIso2, registration: { status: 'accepted', eventIds: p.registration.eventIds || [] },
                personalBests: (p.personalBests || []).filter(b => !SKIP.has(b.eventId) && (b.type === 'single' || b.type === 'average')).map(b => ({ eventId: b.eventId, type: b.type, best: b.best })) })) };
    }
    TR.comp = { compIdOf, codeOf, flat, dayOf, nextUp, ics, field, bestOfThree, places, forecast, needFor, slim, timerRecent, RECORD, SINGLE, SKIP };
    if (typeof module !== 'undefined' && module.exports) module.exports = TR.comp;

    // ---- the pages ------------------------------------------------------------------------------
    const locale = () => (root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : document.documentElement.lang || 'en');
    const siteText = key => root.AppI18N.t(key);              // the site's own dictionary (i18n.js), in all its languages
    const hm = (iso, tz) => { try { return new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', timeZone: tz }); } catch (e) { return new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }); } };
    const dayName = (iso, tz) => { const o = { weekday: 'long', day: 'numeric', month: 'long' }; try { return new Date(iso).toLocaleDateString(locale(), Object.assign({ timeZone: tz }, o)); } catch (e) { return new Date(iso).toLocaleDateString(locale(), o); } };
    const what = m => (m.event && m.event !== 'other' ? `${evName(m.event)}${m.round ? ' · ' + t('day.round', { n: m.round }) : ''}${m.group ? ' · ' + t('day.group', { n: m.group }) : ''}` : m.name);
    async function getJson(url) {
        const res = await fetch(url);
        if (!res.ok) { const e = new Error('http'); e.status = res.status; throw e; }
        return res.json();
    }
    // The WCA takes seconds to send a big competition, so what was asked for once
    // is not asked for again right away, and is asked for before the click.
    const asked = new Map();                                 // address → { at, answer (a promise) }
    function ask(url, maxAge) {
        const hit = asked.get(url);
        if (hit && Date.now() - hit.at < maxAge) return hit.answer;
        const answer = getJson(url);
        asked.set(url, { at: Date.now(), answer });
        answer.catch(() => { if (asked.get(url) && asked.get(url).answer === answer) asked.delete(url); });
        return answer;
    }
    const MINUTE = 60000;
    const wcif = (id, maxAge) => ask(`${API}/competitions/${id}/wcif/public`, maxAge);
    const ahead = id => { wcif(id, 5 * MINUTE).catch(() => {}); };
    async function compsOf(wcaId) {
        const u = await ask(`${API}/users/${wcaId}?upcoming_competitions=true&ongoing_competitions=true`, 5 * MINUTE);
        return [].concat(u.ongoing_competitions || [], u.upcoming_competitions || []).filter(c => c && c.id && c.start_date && !c.cancelled_at).sort((a, b) => a.start_date.localeCompare(b.start_date));
    }
    // The last competition of the forecast, kept on the device (not in localStorage: that room is the timer's).
    const KEPT = 'chq-podium', KEPT_AT = '/podium-last.json';
    const kept = {
        async read() { try { const r = await (await caches.open(KEPT)).match(KEPT_AT); return r ? await r.json() : null; } catch (e) { return null; } },
        async write(v) { try { await (await caches.open(KEPT)).put(KEPT_AT, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } })); } catch (e) { /* no room or no cache: asked for again next time */ } },
        async drop() { try { await caches.delete(KEPT); } catch (e) { /* nothing to drop */ } },
    };
    function savedId() {
        const mine = TR.load('comp', {}).wcaId;
        if (mine) return mine;
        try { const p = JSON.parse(localStorage.getItem('chq_nav_profile') || 'null'); return (p && (p.wca_id || p.wcaId)) || ''; } catch (e) { return ''; }
    }

    /** The way in, shared by both pages: a WCA ID, its competitions, then onOpen(wcif, wcaId). */
    function picker(el, S, render, onOpen) {
        const html = () => `<form class="tr-panel day-pick" data-find><label class="tr-opt">${esc(t('day.id'))}<input type="text" class="form-input" name="id" value="${esc(S.wcaId)}" maxlength="10" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="2019SILV01"></label>
                <button class="btn btn-primary">${esc(t('day.find'))}</button></form>
            ${S.msg ? `<p class="${S.busy ? 'tr-muted' : 'tr-bad'}" role="status">${esc(S.msg)}</p>` : ''}
            ${S.comps ? `<section class="tr-panel"><p class="tr-label">${esc(t('day.pick'))}</p>${S.comps.length ? `<div class="day-comps">${S.comps.map(c => `<button type="button" class="day-comp" data-comp="${esc(c.id)}"><b>${esc(c.name)}</b><span>${esc(dayName(c.start_date + 'T12:00:00Z'))}${c.city ? ' · ' + esc(c.city) : ''}</span></button>`).join('')}</div>` : `<p>${esc(t('day.none'))}</p>`}
                <form class="day-link" data-link><input type="text" class="form-input" name="u" aria-label="${esc(t('day.link'))}" placeholder="${esc(t('day.link'))}"><button class="btn btn-secondary">${esc(t('day.open'))}</button></form></section>` : ''}`;
        const fail = e => { S.busy = false; S.msg = e && e.status === 404 ? t('day.err404') : t('day.err'); render(); };
        let turn = 0;                                        // only the last thing asked for may answer
        const listed = list => { S.comps = list; list.slice(0, 2).forEach(c => ahead(c.id)); };
        async function open(id, fresh) {
            const me = ++turn;
            S.busy = true; S.msg = t('day.loading'); render();
            try { const w = await wcif(id, fresh ? 0 : 5 * MINUTE); if (me !== turn) return; S.busy = false; S.msg = ''; onOpen(w, S.wcaId); } catch (e) { if (me === turn) fail({}); }
        }
        /** With a WCA ID already known, its competitions without a click. */
        async function start() {
            if (!WCAID.test(S.wcaId)) return;
            const me = ++turn, id = S.wcaId;
            try { const list = await compsOf(id); if (me !== turn || !el.isConnected) return; const box = el.querySelector('[name="id"]'); if (!box || box === document.activeElement || normId(box.value) !== id) return; listed(list); render(); } catch (e) { /* the button still asks */ }
        }
        el.addEventListener('submit', async e => {
            e.preventDefault();
            if ('link' in e.target.dataset) { const id = compIdOf(e.target.u.value); if (id) open(id); return; }
            if (!('find' in e.target.dataset)) return;
            S.wcaId = normId(e.target.elements.id.value);
            if (!WCAID.test(S.wcaId)) { S.busy = false; S.msg = t('day.badid'); render(); return; }
            TR.save('comp', Object.assign(TR.load('comp', {}), { wcaId: S.wcaId }));
            const me = ++turn;
            S.busy = true; S.msg = t('day.loading'); render();
            try { const list = await compsOf(S.wcaId); if (me !== turn) return; listed(list); S.busy = false; S.msg = ''; render(); } catch (err) { if (me === turn) fail(err); }
        });
        el.addEventListener('click', e => { const b = e.target.closest('[data-comp]'); if (b) open(b.dataset.comp); });
        ['pointerover', 'focusin'].forEach(k => el.addEventListener(k, e => { const b = e.target.closest('[data-comp]'); if (b) ahead(b.dataset.comp); }));
        return { html, open, start, stop() { turn++; } };
    }

    function mountDay(el) {
        const S = { wcaId: savedId(), comps: null, msg: '', busy: false, day: TR.load('compday', null) };
        let pack = TR.load('comppack', null);
        const P = picker(el, S, render, (w, id) => {
            const old = S.day && S.day.id;
            S.day = dayOf(w, id); S.day.at = Date.now(); S.day.wcaId = id; TR.save('compday', S.day);
            if (!pack || old !== S.day.id) { pack = defaults(S.day.events).concat((pack || []).filter(x => x.own).map(x => Object.assign({}, x, { ok: false }))); TR.save('comppack', pack); }
            render();
        });
        const defaults = events => [{ k: 'id' }].concat(events.map(e => ({ k: 'cube', e })), events.some(e => /bf$/.test(e)) ? [{ k: 'blind' }] : [], [{ k: 'spare' }, { k: 'lube' }, { k: 'water' }, { k: 'warm' }, { k: 'charger' }]).map(x => Object.assign(x, { ok: false }));
        const packText = x => (x.own ? x.text : t('day.p.' + x.k, { e: x.e ? evName(x.e) : '' }));
        const until = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60 ? m % 60 + ' min' : ''}`.trim() : `${Math.round(m / 1440)} d`; };
        const card = (m, label, extra) => `<div class="day-next day-${m.role}"><span class="tr-label">${esc(label)}</span><b>${esc(t('day.' + m.role))} · ${esc(what(m))}</b><span>${esc(hm(m.start, m.tz))} · ${esc(m.room)}${m.station ? ' · ' + esc(t('day.station', { n: m.station })) : ''}${extra ? ' · ' + esc(extra) : ''}</span></div>`;
        function rows(list, mine) {
            let last = '';
            return list.map(m => {
                const d = dayName(m.start, m.tz), head = d !== last ? `<h3 class="day-date">${esc(d)}</h3>` : ''; last = d;
                const past = Date.parse(m.end) < Date.now();
                return `${head}<div class="day-row${past ? ' is-past' : ''}"><time>${esc(hm(m.start, m.tz))}</time><div><b>${esc(what(m))}</b><small>${esc(m.room)}${m.station ? ' · ' + esc(t('day.station', { n: m.station })) : ''}</small></div>${mine ? `<span class="day-tag day-${m.role}">${esc(t('day.' + m.role))}</span>` : ''}</div>`;
            }).join('');
        }
        // The phone's calendar and reminders (comp-day.js writes them).
        const calOpts = () => { const c = TR.load('compcal', {}); return { lang: TR.lang(), lead: Day.LEADS.includes(c.lead) ? c.lead : 15, all: !!c.all, now: Date.now() }; };
        function calPanel(D) {
            const o = calOpts(), feed = Day.feedUrl(location.host, D, D.wcaId || S.wcaId, o), was = k => { const d = el.querySelector(`[data-keep="${k}"]`); return d && d.open ? ' open' : ''; };
            const soon = Day.entries(D, o.all).filter(m => Date.parse(m.start) > o.now), out = 'target="_blank" rel="noopener noreferrer"';
            return `<section class="tr-panel day-cal"><p class="tr-label">${esc(t('day.calTitle'))}</p>
                <div class="tr-opts"><label class="tr-opt">${esc(t('day.scope'))}<select class="form-select" data-cal="all"><option value="0">${esc(t('day.scopeMine'))}</option><option value="1"${o.all ? ' selected' : ''}>${esc(t('day.scopeAll'))}</option></select></label>
                <label class="tr-opt">${esc(t('day.lead'))}<select class="form-select" data-cal="lead">${Day.LEADS.map(n => `<option value="${n}"${n === o.lead ? ' selected' : ''}>${esc(t('day.leadN', { n }))}</option>`).join('')}</select></label></div>
                <div class="tr-strip"><a class="btn btn-primary" href="${esc(feed)}">${esc(t('day.calIos'))}</a><a class="btn btn-primary" href="${esc(Day.googleFeed(feed))}" ${out}>${esc(t('day.calGoogle'))}</a><button type="button" class="btn btn-secondary" data-a="file">${esc(t('day.calFile'))}</button></div>
                <p class="tr-muted">${esc(t('day.calNote'))}</p>
                <details class="tr-details" data-keep="one"${was('one')}><summary>${esc(t('day.calOne'))}</summary><div class="day-one">${soon.map(m => `<a href="${esc(Day.googleEvent(D, m, o.lang))}" ${out}><time>${esc(hm(m.start, m.tz))}</time> ${esc(Day.label(m, o.lang))}</a>`).join('') || `<p>${esc(t('day.over'))}</p>`}</div></details>
                <details class="tr-details" data-keep="rem"${was('rem')}><summary>${esc(t('day.remHow'))}</summary><p>${esc(t('day.remWhy'))}</p><ol class="day-steps">${[t('day.rem1'), t('day.rem2'), t('day.rem3'), t('day.rem4'), t('day.rem5'), t('day.rem6')].map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>
                ${soon.length ? `<a class="btn btn-secondary" data-rem href="${esc(Day.shortcutUrl(Day.reminders(D, o)))}">${esc(t('day.remRun'))}</a><p class="tr-muted">${esc(t('day.remOnce'))}</p>` : ''}</section>`;
        }
        function render() {
            const D = S.day;
            if (!D) { el.innerHTML = P.html(); return; }
            const now = Date.now(), up = nextUp(D.mine, now);
            const openAll = el.querySelector('[data-all]') && el.querySelector('[data-all]').open;
            el.innerHTML = `<div class="day-top"><h2 class="evo-h">${esc(D.name)}</h2><div class="tr-strip"><button type="button" class="tr-chip" data-a="refresh">${esc(t('day.refresh'))}</button>${D.mine.length ? `<button type="button" class="tr-chip" data-a="cal" aria-expanded="${S.cal ? 'true' : 'false'}">${esc(t('day.cal'))}</button>` : ''}<button type="button" class="tr-chip" data-a="sim" data-i18n="sim.thisComp">${esc(siteText('sim.thisComp'))}</button><button type="button" class="tr-chip" data-a="change">${esc(t('day.change'))}</button></div></div>
                ${S.msg ? `<p class="${S.busy ? 'tr-muted' : 'tr-bad'}" role="status">${esc(S.msg)}</p>` : ''}
                ${S.cal && D.mine.length ? calPanel(D) : ''}
                ${up.now.map(m => card(m, t('day.now'))).join('')}${up.next ? card(up.next, t('day.next'), t('day.in', { x: until(Date.parse(up.next.start) - now) })) : D.mine.length ? `<p class="tr-panel">${esc(t('day.over'))}</p>` : ''}
                <div class="tr-layout"><section class="tr-panel"><p class="tr-label">${esc(t('day.mine'))}</p>
                ${!D.registered ? `<p class="tr-warn">${esc(t('day.notreg'))}</p>` : !D.groups ? `<p class="tr-warn">${esc(t('day.nogroups'))}</p>` : ''}${rows(D.mine, true)}
                <details class="tr-details" data-all${openAll ? ' open' : ''}><summary>${esc(t('day.all'))}</summary>${rows(D.all, false)}</details>
                <p class="tr-muted">${esc(t('day.tz'))} ${esc(t('day.saved', { d: new Date(D.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) }))}</p></section>
                <aside class="tr-panel"><p class="tr-label">${esc(t('day.pack'))} · ${(pack || []).filter(x => x.ok).length}/${(pack || []).length}</p>
                <ul class="day-pack">${(pack || []).map((x, i) => `<li><label class="tr-check"><input type="checkbox" data-pack="${i}"${x.ok ? ' checked' : ''}> <span>${esc(packText(x))}</span></label><button type="button" class="day-x" data-del="${i}" aria-label="${esc(t('day.del', { x: packText(x) }))}">×</button></li>`).join('')}</ul>
                <form class="day-link" data-add><input type="text" class="form-input" name="x" maxlength="60" aria-label="${esc(t('day.add'))}" placeholder="${esc(t('day.add'))}"><button class="btn btn-secondary">${esc(t('day.addBtn'))}</button></form></aside></div>`;
        }
        el.addEventListener('submit', e => { if (!('add' in e.target.dataset)) return; const v = e.target.elements.x.value.trim(); if (v) { pack = (pack || []).concat({ own: true, text: v, ok: false }); TR.save('comppack', pack); render(); el.querySelector('[data-add] input').focus(); } });
        el.addEventListener('change', e => {
            const k = e.target.dataset.cal; if (!k) return;
            TR.save('compcal', Object.assign(TR.load('compcal', {}), { [k]: k === 'all' ? e.target.value === '1' : +e.target.value }));
            render(); el.querySelector(`[data-cal="${k}"]`).focus();
        });
        el.addEventListener('change', e => { const i = e.target.dataset.pack; if (i !== undefined) { pack[+i].ok = e.target.checked; TR.save('comppack', pack); render(); } });
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.del !== undefined) { pack.splice(+b.dataset.del, 1); TR.save('comppack', pack); render(); }
            else if (b.dataset.a === 'change') { S.day = null; S.comps = null; S.msg = ''; render(); P.start(); }
            else if (b.dataset.a === 'refresh') P.open(S.day.id, true);
            else if (b.dataset.a === 'sim') root.Simulator.prepare(S.day.id, S.day.wcaId || S.wcaId);
            else if (b.dataset.a === 'cal') { S.cal = !S.cal; render(); el.querySelector('[data-a="cal"]').focus(); }
            else if (b.dataset.a === 'file') {
                const url = URL.createObjectURL(new Blob([ics(S.day, calOpts())], { type: 'text/calendar' }));
                const a = document.createElement('a'); a.href = url; a.download = `${S.day.id}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
            }
        });
        render();
        if (!S.day) P.start();
        const tick = setInterval(() => { if (S.day && TR.visible(el) && !el.contains(document.activeElement)) render(); }, 30000);
        return { leave() { clearInterval(tick); } };
    }

    /** The last 50 solves of an event on the timer, up to a moment (ms) if there is one; a DNF is null, and left out unless asked for. */
    function timerSolves(event, dnfs, until) {
        const TM = root.TimerModule;
        let ss = TM && TM.state && TM.state.loaded && TM.state.sessions;
        if (!ss) { try { ss = (JSON.parse(localStorage.getItem('cstimer_data_v2') || 'null') || {}).sessions; } catch (e) { ss = null; } }
        return Object.values(ss || {}).flatMap(x => (x.solves || []).filter(s => (s.event || x.event) === event && (dnfs || s.penalty !== 'DNF') && !(s.timestamp > until))).sort((a, b) => a.timestamp - b.timestamp).slice(-50).map(s => (s.penalty === 'DNF' ? null : s.time + (s.penalty === '+2' ? 2000 : 0)));
    }
    /** What the visitor does lately on the timer in an event (ms), as the event is ranked, or null. */
    function timerUsual(event) {
        return SINGLE.has(event) ? bestOfThree(timerSolves(event, true)) : timerRecent(event).mean;
    }
    /** The recent average on the timer (ms), for the Simulator, which averages every event: mean is null while solves are missing. */
    function timerRecent(event, until) {
        const v = timerSolves(event, false, until);
        return { n: v.length, missing: Math.max(0, 5 - v.length), mean: v.length >= 5 ? TR.mean(v) : null };
    }
    // The averages written by hand: { WCA ID: { event: ms } }.
    const written = {
        get(id, event) { const v = (TR.load('compusual', {})[id || '-'] || {})[event]; return v > 0 ? v : null; },
        set(id, event, ms) { const all = TR.load('compusual', {}), mine = Object.assign({}, all[id || '-']); if (ms) mine[event] = ms; else delete mine[event]; TR.save('compusual', Object.assign({}, all, { [id || '-']: mine })); },
    };
    const ord = n => (TR.lang() === 'pl' ? n + '.' : TR.lang() === 'en' ? n + ([, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th') : n + 'º');
    const clock = ms => { const s = ms / 1000; return s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}` : s.toFixed(2); };
    function mountPodium(el) {
        const S = { wcaId: savedId(), comps: null, msg: '', busy: false, w: null, event: '333', usual: null, from: '', at: 0 };
        let gone = false;
        const P = picker(el, S, render, w => { S.w = slim(w); S.at = Date.now(); first(); kept.write({ at: S.at, w: S.w }); });
        /** A competition just opened: my event, my usual average. */
        function first() {
            const evs = events(), me = S.w.persons.find(p => p.wcaId === S.wcaId), mine = (me && me.registration.eventIds) || [];
            S.event = evs.find(x => mine.includes(x) && x === '333') || evs.find(x => mine.includes(x)) || evs[0] || '333';
            guess(); render();
        }
        /** The last competition at once, from the device; then who has registered since. */
        async function again() {
            const k = await kept.read();
            if (gone || S.w || S.busy || S.comps) return;
            if (!k || !k.w || !k.w.id || k.w.until < Date.now()) { if (k) kept.drop(); P.start(); return; }
            S.w = k.w; S.at = k.at; first();
            try {
                const w = slim(await wcif(k.w.id, 5 * MINUTE));
                if (gone || !S.w || S.w.id !== w.id) return;
                const F = field(S.w, S.event, S.wcaId), G = field(w, S.event, S.wcaId), same = JSON.stringify(F) === JSON.stringify(G);
                S.w = w; S.at = Date.now(); kept.write({ at: S.at, w });
                const i = el.querySelector('[data-usual]');
                if (!same && i !== document.activeElement && (S.from === 'pod.frompb' || !S.usual)) { guess(); fill(i); }
                results();
            } catch (e) { /* what is kept stays, with its date */ }
        }
        const events = () => ((S.w && S.w.events) || []).map(e => e.id).filter(id => NAMES[id] && !SKIP.has(id));
        function guess() {
            // Blindfolded events: a record against records comes first; the timer only when there is none.
            const F = field(S.w, S.event, S.wcaId), W = written.get(S.wcaId, S.event), solo = SINGLE.has(S.event), T = solo && F.mine ? null : timerUsual(S.event);
            S.usual = W || T || (F.mine ? F.mine * RECORD : null); S.from = W ? 'pod.fromyou' : T ? (solo ? 'pod.fromb' : 'pod.from') : F.mine ? 'pod.frompb' : '';
        }
        const fill = i => { if (i) i.value = S.usual ? (S.usual / 1000).toFixed(2) : ''; };
        const say = k => t(SINGLE.has(S.event) ? k + 'b' : k);
        function render() {
            if (!S.w) { el.innerHTML = P.html(); return; }
            const none = !events().length;
            el.innerHTML = `<div class="day-top"><h2 class="evo-h">${esc(S.w.name)}</h2><button type="button" class="tr-chip" data-a="change">${esc(t('day.change'))}</button></div>
                ${none ? `<p class="tr-panel">${esc(t('pod.nosup'))}</p>` : `<div class="tr-opts"><label class="tr-opt">${esc(t('pod.event'))}<select class="form-input" data-ev>${events().map(x => `<option value="${esc(x)}"${x === S.event ? ' selected' : ''}>${esc(evName(x))}</option>`).join('')}</select></label>
                <label class="tr-opt">${esc(say('pod.mine'))}<input type="number" class="form-input" data-usual min="0.5" max="1200" step="0.01" inputmode="decimal" value="${S.usual ? (S.usual / 1000).toFixed(2) : ''}"></label></div>
                <div data-out></div>`}`;
            results();
        }
        /** Only what the average changes, so it can follow the typing. */
        function results() {
            const out = el.querySelector('[data-out]'); if (!out) return;
            const F = field(S.w, S.event, S.wcaId), n = F.list.length + F.unknown + 1;
            const R = S.usual && F.list.length ? forecast(F.list, S.usual) : null, need = R ? needFor(F.list) : null;
            const pct = x => (x > 0.0005 && x < 0.01 ? '<1%' : x > 0.99 && x < 0.9995 ? '>99%' : Math.round(100 * x) + '%');
            const meter = (k, v) => `<div class="pod-m"><span>${esc(t(k))}</span><div class="evo-track"><i style="width:${(100 * v).toFixed(1)}%"></i></div><b>${pct(v)}</b></div>`;
            let near = '';
            if (R) {
                const l = F.list.map(p => ({ name: p.name, v: p.pb * RECORD, pb: p.pb, est: p.est })).concat({ me: true, name: t('pod.you'), v: S.usual, pb: F.mine }).sort((a, b) => a.v - b.v), i = l.findIndex(x => x.me);
                const idx = [...new Set([0, 1, 2].concat([i - 2, i - 1, i, i + 1, i + 2]))].filter(x => x >= 0 && x < l.length).sort((a, b) => a - b);
                near = `<p class="tr-label">${esc(t('pod.rivals'))}</p><table class="tr-table"><thead><tr><th>#</th><th></th><th>${esc(say('pod.pb'))}</th></tr></thead><tbody>${idx.map((x, k) => `${k && idx[k - 1] !== x - 1 ? '<tr><td colspan="3" class="tr-muted">…</td></tr>' : ''}<tr${l[x].me ? ' class="is-me"' : ''}><td>${x + 1}</td><td>${esc(l[x].name)}</td><td class="num">${l[x].pb ? (l[x].est ? '≈ ' : '') + clock(l[x].pb) : '—'}</td></tr>`).join('')}</tbody></table>${idx.some(x => l[x].est) ? `<p class="tr-muted">${esc(t('pod.est'))}</p>` : ''}`;
            }
            out.innerHTML = `
                ${S.from ? `<p class="tr-muted">${esc(t(S.from))}</p>` : ''}
                ${F.inside ? '' : `<p class="tr-muted">${esc(t('pod.notin'))}</p>`}
                ${!F.list.length ? `<p class="tr-panel">${esc(t(F.unknown ? 'pod.nores' : 'pod.few'))}</p>` : !R ? `<p class="tr-panel">${esc(say('pod.noavg'))}</p>` : `<div class="tr-layout"><section class="tr-panel"><h2 class="evo-h pod-h" role="status">${esc(t('pod.place', { p: ord(R.place) }))}</h2><p>${esc(t(R.low === R.high ? 'pod.sure' : 'pod.of', { n, a: ord(R.low), b: ord(R.high) }))}</p>
                    ${meter('pod.win', R.win)}${meter('pod.podium', R.podium)}${meter('pod.final', R.top8)}
                    <p>${esc(R.podium >= 0.5 || !need ? t('pod.have') : say('pod.need').replace('{s}', clock(need)))}</p><p class="tr-muted">${esc(t('pod.note', { n: F.unknown }))} ${esc(t('pod.asof', { d: new Date(S.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) }))}</p></section><aside class="tr-panel">${near}</aside></div>`}`;
        }
        el.addEventListener('change', e => {
            if ('ev' in e.target.dataset) { S.event = e.target.value; guess(); render(); }
            else if ('usual' in e.target.dataset && !S.usual) { guess(); fill(e.target); results(); }
        });
        el.addEventListener('click', e => { const b = e.target.closest('[data-a="change"]'); if (b) { S.w = null; S.comps = null; S.busy = false; S.msg = ''; kept.drop(); render(); P.start(); } });
        el.addEventListener('input', e => { if (!('usual' in e.target.dataset)) return; const v = parseFloat(e.target.value); S.usual = v > 0 ? v * 1000 : null; S.from = S.usual ? 'pod.fromyou' : ''; written.set(S.wcaId, S.event, S.usual); results(); });
        render(); again();
        return { leave() { gone = true; P.stop(); } };
    }
    TR.register({ id: 'compday', cat: 'comp', title: 'day.title', desc: 'day.desc', mount: mountDay });
    TR.register({ id: 'podium', cat: 'comp', title: 'pod.title', desc: 'pod.desc', mount: mountPodium });
})(typeof window !== 'undefined' ? window : globalThis);
