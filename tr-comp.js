/* ============================================================
   CubingHQ — competition day, and the podium forecast
   ------------------------------------------------------------
   Both read the public WCIF of a competition from the WCA (the same
   source as the Simulator), with a WCA ID to know who is asking.

     - Competition day: the visitor's groups, stations and staff tasks
       in order with the room and the time there, what comes next, the
       rest of the schedule, a calendar file and a packing list. The day
       is kept in this browser, because venues have bad internet.
     - Podium: the visitor's own average against everybody registered in
       the event. Thousands of finals are drawn at random and counted.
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
    const API = 'https://www.worldcubeassociation.org/api/v0';
    TR.text({
        en: {
            'day.title': 'Competition day', 'day.desc': 'Your groups, schedule, staff tasks and packing list, kept on your phone.', 'pod.title': 'Podium forecast', 'pod.desc': 'Your average against everyone registered: which place to expect.',
            'day.id': 'Your WCA ID', 'day.find': 'My competitions', 'day.loading': 'Asking the WCA…', 'day.err': 'The WCA did not answer. Check your connection and try again.', 'day.err404': 'There is no WCA account with that ID.', 'day.badid': 'That is not a WCA ID (like 2019SILV01).', 'day.none': 'No upcoming competitions for this ID.', 'day.pick': 'Choose the competition', 'day.link': 'Or paste the competition\'s WCA address', 'day.open': 'Open', 'day.change': 'Another competition', 'day.refresh': 'Update',
            'day.next': 'Next', 'day.now': 'Now', 'day.in': 'in {x}', 'day.compete': 'You compete', 'day.judge': 'Judge', 'day.scramble': 'Scramble', 'day.run': 'Runner', 'day.staff': 'Staff', 'day.group': 'Group {n}', 'day.round': 'Round {n}', 'day.station': 'Station {n}', 'day.over': 'Nothing else of yours today.',
            'day.mine': 'Your groups and tasks', 'day.nogroups': 'The groups are not out yet. This is the schedule of your events; press Update closer to the day.', 'day.notreg': 'This ID is not in the list of competitors, so only the general schedule is shown.', 'day.all': 'Full schedule', 'day.cal': 'Add to my calendar', 'day.saved': 'Kept on this device, {d}. Groups can change: check the venue too.', 'day.tz': 'Times of the venue.',
            'day.pack': 'Packing list', 'day.add': 'Add something', 'day.addBtn': 'Add', 'day.del': 'Remove {x}', 'day.p.id': 'ID document', 'day.p.cube': 'Cube for {e}', 'day.p.spare': 'Spare main cube', 'day.p.lube': 'Lubricant', 'day.p.water': 'Water and something to eat', 'day.p.blind': 'Blindfold', 'day.p.warm': 'Warm layer (halls are cold)', 'day.p.charger': 'Phone charger',
            'pod.event': 'Event', 'pod.mine': 'Your usual average (seconds)', 'pod.place': 'Most likely place: {p}', 'pod.of': 'of {n} registered. Usually between {a} and {b}.', 'pod.podium': 'Podium', 'pod.win': 'Win', 'pod.final': 'Top 8', 'pod.need': 'For the podium to be 50/50 you need an average of about {s}.', 'pod.have': 'You are where the podium is a coin toss or better.', 'pod.rivals': 'Around you', 'pod.you': 'You', 'pod.pb': 'PR average', 'pod.note': 'An estimate, not a promise: 4000 finals drawn at random, each average moving about 5% and everyone else expected 6% above their WCA record. {n} people without an average count as last.', 'pod.few': 'Nobody else is registered in this event yet.', 'pod.noavg': 'Write your usual average to estimate.', 'pod.from': 'From your last solves on the timer.', 'pod.frompb': 'From your WCA record, a little higher.',
        },
        pt: {
            'day.title': 'Dia de competição', 'day.desc': 'Os teus grupos, horário, tarefas de staff e lista do que levar, guardados no telemóvel.', 'pod.title': 'Previsão de pódio', 'pod.desc': 'A tua média contra a de todos os inscritos: que lugar esperar.',
            'day.id': 'O teu WCA ID', 'day.find': 'As minhas competições', 'day.loading': 'A perguntar à WCA…', 'day.err': 'A WCA não respondeu. Vê a tua ligação e tenta outra vez.', 'day.err404': 'Não há nenhuma conta WCA com esse ID.', 'day.badid': 'Isso não é um WCA ID (como 2019SILV01).', 'day.none': 'Este ID não tem competições marcadas.', 'day.pick': 'Escolhe a competição', 'day.link': 'Ou cola o endereço da competição na WCA', 'day.open': 'Abrir', 'day.change': 'Outra competição', 'day.refresh': 'Atualizar',
            'day.next': 'A seguir', 'day.now': 'Agora', 'day.in': 'daqui a {x}', 'day.compete': 'Competes', 'day.judge': 'Juiz', 'day.scramble': 'Baralhar', 'day.run': 'Runner', 'day.staff': 'Staff', 'day.group': 'Grupo {n}', 'day.round': 'Ronda {n}', 'day.station': 'Mesa {n}', 'day.over': 'Já não tens mais nada.',
            'day.mine': 'Os teus grupos e tarefas', 'day.nogroups': 'Os grupos ainda não saíram. Este é o horário das tuas provas; carrega em Atualizar mais perto do dia.', 'day.notreg': 'Este ID não está na lista de competidores, por isso só aparece o horário geral.', 'day.all': 'Horário completo', 'day.cal': 'Pôr no meu calendário', 'day.saved': 'Guardado neste aparelho, {d}. Os grupos podem mudar: confirma também no local.', 'day.tz': 'Horas do local da competição.',
            'day.pack': 'O que levar', 'day.add': 'Acrescentar algo', 'day.addBtn': 'Juntar', 'day.del': 'Tirar {x}', 'day.p.id': 'Documento de identificação', 'day.p.cube': 'Cubo de {e}', 'day.p.spare': 'Cubo principal de reserva', 'day.p.lube': 'Lubrificante', 'day.p.water': 'Água e algo para comer', 'day.p.blind': 'Venda', 'day.p.warm': 'Casaco (os pavilhões são frios)', 'day.p.charger': 'Carregador do telemóvel',
            'pod.event': 'Prova', 'pod.mine': 'A tua média habitual (segundos)', 'pod.place': 'Lugar mais provável: {p}', 'pod.of': 'de {n} inscritos. Quase sempre entre {a} e {b}.', 'pod.podium': 'Pódio', 'pod.win': 'Ganhar', 'pod.final': 'Top 8', 'pod.need': 'Para o pódio ser 50/50 precisas de uma média de cerca de {s}.', 'pod.have': 'Estás no ponto em que o pódio é 50/50 ou melhor.', 'pod.rivals': 'À tua volta', 'pod.you': 'Tu', 'pod.pb': 'Recorde de média', 'pod.note': 'É uma estimativa, não uma promessa: 4000 finais tiradas à sorte, cada média a variar cerca de 5% e os outros 6% acima do recorde WCA deles. {n} pessoas sem média contam como últimas.', 'pod.few': 'Ainda não há mais ninguém inscrito nesta prova.', 'pod.noavg': 'Escreve a tua média habitual para estimar.', 'pod.from': 'Das tuas últimas resoluções no cronómetro.', 'pod.frompb': 'Do teu recorde WCA, um pouco acima.',
        },
        es: {
            'day.title': 'Día de competición', 'day.desc': 'Tus grupos, horario, tareas de staff y lista de lo que llevar, guardados en el móvil.', 'pod.title': 'Previsión de podio', 'pod.desc': 'Tu media contra la de todos los inscritos: qué puesto esperar.',
            'day.id': 'Tu WCA ID', 'day.find': 'Mis competiciones', 'day.loading': 'Preguntando a la WCA…', 'day.err': 'La WCA no ha respondido. Revisa tu conexión e inténtalo de nuevo.', 'day.err404': 'No hay ninguna cuenta WCA con ese ID.', 'day.badid': 'Eso no es un WCA ID (como 2019SILV01).', 'day.none': 'Este ID no tiene competiciones próximas.', 'day.pick': 'Elige la competición', 'day.link': 'O pega la dirección de la competición en la WCA', 'day.open': 'Abrir', 'day.change': 'Otra competición', 'day.refresh': 'Actualizar',
            'day.next': 'A continuación', 'day.now': 'Ahora', 'day.in': 'en {x}', 'day.compete': 'Compites', 'day.judge': 'Juez', 'day.scramble': 'Mezclar', 'day.run': 'Runner', 'day.staff': 'Staff', 'day.group': 'Grupo {n}', 'day.round': 'Ronda {n}', 'day.station': 'Mesa {n}', 'day.over': 'Ya no te queda nada.',
            'day.mine': 'Tus grupos y tareas', 'day.nogroups': 'Los grupos aún no han salido. Este es el horario de tus pruebas; pulsa Actualizar más cerca del día.', 'day.notreg': 'Este ID no está en la lista de competidores, así que solo se ve el horario general.', 'day.all': 'Horario completo', 'day.cal': 'Añadir a mi calendario', 'day.saved': 'Guardado en este dispositivo, {d}. Los grupos pueden cambiar: confírmalo también en el lugar.', 'day.tz': 'Horas del lugar de la competición.',
            'day.pack': 'Qué llevar', 'day.add': 'Añadir algo', 'day.addBtn': 'Añadir', 'day.del': 'Quitar {x}', 'day.p.id': 'Documento de identidad', 'day.p.cube': 'Cubo de {e}', 'day.p.spare': 'Cubo principal de repuesto', 'day.p.lube': 'Lubricante', 'day.p.water': 'Agua y algo de comer', 'day.p.blind': 'Antifaz', 'day.p.warm': 'Abrigo (los pabellones son fríos)', 'day.p.charger': 'Cargador del móvil',
            'pod.event': 'Prueba', 'pod.mine': 'Tu media habitual (segundos)', 'pod.place': 'Puesto más probable: {p}', 'pod.of': 'de {n} inscritos. Casi siempre entre {a} y {b}.', 'pod.podium': 'Podio', 'pod.win': 'Ganar', 'pod.final': 'Top 8', 'pod.need': 'Para que el podio sea 50/50 necesitas una media de unos {s}.', 'pod.have': 'Estás en el punto en que el podio es 50/50 o mejor.', 'pod.rivals': 'A tu alrededor', 'pod.you': 'Tú', 'pod.pb': 'Récord de media', 'pod.note': 'Es una estimación, no una promesa: 4000 finales al azar, cada media varía un 5% y los demás un 6% por encima de su récord WCA. {n} personas sin media cuentan como últimas.', 'pod.few': 'Aún no hay nadie más inscrito en esta prueba.', 'pod.noavg': 'Escribe tu media habitual para estimar.', 'pod.from': 'De tus últimas resoluciones en el cronómetro.', 'pod.frompb': 'De tu récord WCA, un poco por encima.',
        },
    });

    // ---- reading a competition ---------------------------------------------------------------
    const NAMES = { 222: '2x2', 333: '3x3', 444: '4x4', 555: '5x5', 666: '6x6', 777: '7x7', '333bf': '3x3 BLD', '333oh': '3x3 OH', '333fm': 'FMC', clock: 'Clock', minx: 'Megaminx', pyram: 'Pyraminx', skewb: 'Skewb', sq1: 'Square-1', '444bf': '4x4 BLD', '555bf': '5x5 BLD', '333mbf': 'Multi-BLD' };
    const evName = id => NAMES[id] || id;
    const WCAID = /^\d{4}[A-Z]{4}\d{2}$/;
    const normId = s => String(s || '').trim().toUpperCase();
    /** The competition's id from its id or its WCA address → '' when it is neither. */
    function compIdOf(s) {
        const x = String(s || '').trim(), m = /competitions\/([A-Za-z0-9]+)/.exec(x);
        return m ? m[1] : /^[A-Za-z0-9]{4,40}$/.test(x) ? x : '';
    }
    /** "333-r1-g2" → { event, round, group } */
    function codeOf(code) {
        const p = String(code || '').split('-'), out = { event: p[0], round: 0, group: 0 };
        p.slice(1).forEach(x => { if (/^r\d+$/.test(x)) out.round = +x.slice(1); if (/^g\d+$/.test(x)) out.group = +x.slice(1); });
        return out;
    }
    /** Every activity of the schedule, with its room and time zone. */
    function flat(wcif) {
        const out = [];
        ((wcif.schedule && wcif.schedule.venues) || []).forEach(v => (v.rooms || []).forEach(r => {
            const add = (a, depth) => { out.push({ id: a.id, name: a.name, code: a.activityCode, start: a.startTime, end: a.endTime, room: r.name, tz: v.timezone, depth }); (a.childActivities || []).forEach(c => add(c, depth + 1)); };
            (r.activities || []).forEach(a => add(a, 0));
        }));
        return out;
    }
    const roleOf = code => (code === 'competitor' ? 'compete' : code === 'staff-judge' ? 'judge' : code === 'staff-scrambler' ? 'scramble' : code === 'staff-runner' ? 'run' : 'staff');
    /**
     * The person's day: { name, registered, groups (are they out?), events, mine: [{ role, event, round, group, station, start, end, room, tz }], all }
     */
    function dayOf(wcif, wcaId) {
        const acts = flat(wcif), byId = new Map(acts.map(a => [a.id, a]));
        const me = (wcif.persons || []).find(p => p.wcaId === wcaId && p.registration && p.registration.status === 'accepted') || (wcif.persons || []).find(p => p.wcaId === wcaId) || null;
        const events = (me && me.registration && me.registration.eventIds) || [];
        const order = (a, b) => a.start.localeCompare(b.start);
        const all = acts.filter(a => a.depth === 0).map(a => Object.assign({ name: a.name, start: a.start, end: a.end, room: a.room, tz: a.tz }, codeOf(a.code))).sort(order);
        let mine = ((me && me.assignments) || []).map(x => {
            const a = byId.get(x.activityId);
            return a ? Object.assign({ role: roleOf(x.assignmentCode), station: x.stationNumber || 0, name: a.name, start: a.start, end: a.end, room: a.room, tz: a.tz }, codeOf(a.code)) : null;
        }).filter(Boolean).sort(order);
        const groups = mine.length > 0;
        if (!groups) mine = all.filter(a => a.round === 1 && events.includes(a.event)).map(a => Object.assign({ role: 'compete', station: 0 }, a));
        return { id: wcif.id, name: wcif.name, person: me ? me.name : '', registered: !!me, groups, events, mine, all };
    }
    /** What is on now and what comes next, at `now` (ms). */
    function nextUp(mine, now) {
        return { now: mine.filter(m => Date.parse(m.start) <= now && now < Date.parse(m.end)), next: mine.find(m => Date.parse(m.start) > now) || null };
    }
    /** An .ics calendar of the person's groups and tasks. */
    function ics(day, label) {
        const z = s => new Date(s).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
        const x = s => String(s).replace(/[\\;,]/g, c => '\\' + c).replace(/\n/g, '\\n');
        return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CubingHQ//Competition day//EN'].concat(...day.mine.map((m, i) => ['BEGIN:VEVENT', `UID:${day.id}-${i}-${z(m.start)}@cubinghq`, `DTSTAMP:${z(m.start)}`, `DTSTART:${z(m.start)}`, `DTEND:${z(m.end)}`, `SUMMARY:${x(label(m))}`, `LOCATION:${x(m.room + ' · ' + day.name)}`, 'END:VEVENT']), 'END:VCALENDAR').join('\r\n') + '\r\n';
    }

    // ---- the podium --------------------------------------------------------------------------
    const SINGLE = new Set(['333bf', '444bf', '555bf']);     // ranked by best attempt
    const SKIP = new Set(['333mbf', '333fm']);               // not a time
    const RECORD = 1.06, SPREAD = 0.05;
    /** Everyone else in the event: { list: [{ name, wcaId, country, pb (ms) }] best first, unknown: how many without a result } */
    function field(wcif, event, wcaId) {
        const type = SINGLE.has(event) ? 'single' : 'average';
        const list = [];
        let unknown = 0, mine = null;
        (wcif.persons || []).forEach(p => {
            if (!p.registration || p.registration.status !== 'accepted' || !(p.registration.eventIds || []).includes(event)) return;
            const b = (p.personalBests || []).find(x => x.eventId === event && x.type === type);
            const pb = b && b.best > 0 ? b.best * 10 : null;
            if (p.wcaId && p.wcaId === wcaId) { mine = pb; return; }
            if (pb) list.push({ name: p.name, wcaId: p.wcaId || '', country: p.countryIso2 || '', pb }); else unknown++;
        });
        return { list: list.sort((a, b) => a.pb - b.pb), unknown, mine };
    }
    /** `rounds` finals drawn at random. usual: my usual average (ms). → { place, low, high, win, podium, top8 } */
    function simulate(list, usual, rounds, rnd) {
        const r = rnd || Math.random;
        const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
        const places = new Int32Array(rounds);
        const mus = list.map(p => Math.log(p.pb * RECORD)), mu = Math.log(usual);
        for (let k = 0; k < rounds; k++) {
            const x = mu + SPREAD * gauss();
            let place = 1;
            for (const m of mus) {
                if (m > x + 5 * SPREAD) break;               // sorted: nobody after can be faster
                if (m + SPREAD * gauss() < x) place++;
            }
            places[k] = place;
        }
        places.sort();
        const at = q => places[Math.min(rounds - 1, Math.floor(q * rounds))], share = n => { let c = 0; while (c < rounds && places[c] <= n) c++; return c / rounds; };
        const count = {}; let mode = places[0];
        places.forEach(p => { count[p] = (count[p] || 0) + 1; if (count[p] > count[mode]) mode = p; });
        return { place: mode, low: at(0.1), high: at(0.9), win: share(1), podium: share(3), top8: share(8) };
    }
    /** The usual average (ms) that makes the podium a coin toss. */
    function needFor(list, rnd) {
        if (list.length < 3) return null;
        let lo = list[2].pb * 0.7, hi = list[2].pb * 1.4;
        for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (simulate(list, mid, 1500, rnd).podium >= 0.5) lo = mid; else hi = mid; }
        return Math.round((lo + hi) / 2);
    }
    TR.comp = { compIdOf, codeOf, flat, dayOf, nextUp, ics, field, simulate, needFor, RECORD, SINGLE, SKIP };
    if (typeof module !== 'undefined' && module.exports) module.exports = TR.comp;

    // ---- the pages ------------------------------------------------------------------------------
    const locale = () => (root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : document.documentElement.lang || 'en');
    const hm = (iso, tz) => { try { return new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', timeZone: tz }); } catch (e) { return new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }); } };
    const dayName = (iso, tz) => { const o = { weekday: 'long', day: 'numeric', month: 'long' }; try { return new Date(iso).toLocaleDateString(locale(), Object.assign({ timeZone: tz }, o)); } catch (e) { return new Date(iso).toLocaleDateString(locale(), o); } };
    const what = m => (m.event && m.event !== 'other' ? `${evName(m.event)}${m.round ? ' · ' + t('day.round', { n: m.round }) : ''}${m.group ? ' · ' + t('day.group', { n: m.group }) : ''}` : m.name);
    async function getJson(url) {
        const res = await fetch(url);
        if (!res.ok) { const e = new Error('http'); e.status = res.status; throw e; }
        return res.json();
    }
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
        async function open(id) {
            S.busy = true; S.msg = t('day.loading'); render();
            try { const w = await getJson(`${API}/competitions/${id}/wcif/public`); S.busy = false; S.msg = ''; onOpen(w, S.wcaId); } catch (e) { fail({}); }
        }
        el.addEventListener('submit', async e => {
            e.preventDefault();
            if ('link' in e.target.dataset) { const id = compIdOf(e.target.u.value); if (id) open(id); return; }
            if (!('find' in e.target.dataset)) return;
            S.wcaId = normId(e.target.elements.id.value);
            if (!WCAID.test(S.wcaId)) { S.busy = false; S.msg = t('day.badid'); render(); return; }
            TR.save('comp', Object.assign(TR.load('comp', {}), { wcaId: S.wcaId }));
            S.busy = true; S.msg = t('day.loading'); render();
            try {
                const u = await getJson(`${API}/users/${S.wcaId}?upcoming_competitions=true&ongoing_competitions=true`);
                S.comps = [].concat(u.ongoing_competitions || [], u.upcoming_competitions || []).filter(c => c && c.id && c.start_date && !c.cancelled_at).sort((a, b) => a.start_date.localeCompare(b.start_date));
                S.busy = false; S.msg = ''; render();
            } catch (err) { fail(err); }
        });
        el.addEventListener('click', e => { const b = e.target.closest('[data-comp]'); if (b) open(b.dataset.comp); });
        return { html, open };
    }

    function mountDay(el) {
        const S = { wcaId: savedId(), comps: null, msg: '', busy: false, day: TR.load('compday', null) };
        let pack = TR.load('comppack', null);
        const P = picker(el, S, render, (w, id) => {
            const old = S.day && S.day.id;
            S.day = dayOf(w, id); S.day.at = Date.now(); TR.save('compday', S.day);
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
        function render() {
            const D = S.day;
            if (!D) { el.innerHTML = P.html(); return; }
            const now = Date.now(), up = nextUp(D.mine, now);
            const openAll = el.querySelector('[data-all]') && el.querySelector('[data-all]').open;
            el.innerHTML = `<div class="day-top"><h2 class="evo-h">${esc(D.name)}</h2><div class="tr-strip"><button type="button" class="tr-chip" data-a="refresh">${esc(t('day.refresh'))}</button>${D.mine.length ? `<button type="button" class="tr-chip" data-a="cal">${esc(t('day.cal'))}</button>` : ''}<button type="button" class="tr-chip" data-a="change">${esc(t('day.change'))}</button></div></div>
                ${S.msg ? `<p class="${S.busy ? 'tr-muted' : 'tr-bad'}" role="status">${esc(S.msg)}</p>` : ''}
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
        el.addEventListener('change', e => { const i = e.target.dataset.pack; if (i !== undefined) { pack[+i].ok = e.target.checked; TR.save('comppack', pack); render(); } });
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.del !== undefined) { pack.splice(+b.dataset.del, 1); TR.save('comppack', pack); render(); }
            else if (b.dataset.a === 'change') { S.day = null; S.comps = null; S.msg = ''; render(); }
            else if (b.dataset.a === 'refresh') P.open(S.day.id);
            else if (b.dataset.a === 'cal') {
                const url = URL.createObjectURL(new Blob([ics(S.day, m => `${t('day.' + m.role)}: ${what(m)}`)], { type: 'text/calendar' }));
                const a = document.createElement('a'); a.href = url; a.download = `${S.day.id}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
            }
        });
        render();
        const tick = setInterval(() => { if (S.day && TR.visible(el) && !el.contains(document.activeElement)) render(); }, 30000);
        return { leave() { clearInterval(tick); } };
    }

    /** The visitor's recent average on the timer in an event (ms), or null. */
    function timerAvg(event) {
        const TM = root.TimerModule;
        let ss = TM && TM.state && TM.state.sessions;
        if (!ss) { try { ss = (JSON.parse(localStorage.getItem('cstimer_data_v2') || 'null') || {}).sessions; } catch (e) { ss = null; } }
        const v = Object.values(ss || {}).flatMap(x => (x.solves || []).filter(s => (s.event || x.event) === event && s.penalty !== 'DNF')).sort((a, b) => a.timestamp - b.timestamp).slice(-50).map(s => s.time + (s.penalty === '+2' ? 2000 : 0));
        return v.length >= 5 ? TR.mean(v) : null;
    }
    const ord = n => (TR.lang() === 'en' ? n + ([, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th') : n + 'º');
    const clock = ms => { const s = ms / 1000; return s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}` : s.toFixed(2); };
    function mountPodium(el) {
        const S = { wcaId: savedId(), comps: null, msg: '', busy: false, w: null, event: '333', usual: null, from: '' };
        const P = picker(el, S, render, w => { S.w = w; const evs = events(); const me = (w.persons || []).find(p => p.wcaId === S.wcaId); const mine = (me && me.registration && me.registration.eventIds) || []; S.event = evs.find(x => mine.includes(x) && x === '333') || evs.find(x => mine.includes(x)) || evs[0] || '333'; guess(); render(); });
        const events = () => ((S.w && S.w.events) || []).map(e => e.id).filter(id => NAMES[id] && !SKIP.has(id));
        function guess() {
            const F = field(S.w, S.event, S.wcaId), T = timerAvg(S.event);
            S.usual = T || (F.mine ? F.mine * RECORD : null); S.from = T ? 'pod.from' : F.mine ? 'pod.frompb' : '';
        }
        function render() {
            if (!S.w) { el.innerHTML = P.html(); return; }
            const F = field(S.w, S.event, S.wcaId), n = F.list.length + F.unknown + 1;
            const R = S.usual && F.list.length ? simulate(F.list, S.usual, 4000) : null, need = R ? needFor(F.list) : null;
            const pct = x => (x > 0 && x < 0.01 ? '<1%' : x > 0.99 && x < 1 ? '>99%' : Math.round(100 * x) + '%');
            const meter = (k, v) => `<div class="pod-m"><span>${esc(t(k))}</span><div class="evo-track"><i style="width:${(100 * v).toFixed(1)}%"></i></div><b>${pct(v)}</b></div>`;
            let near = '';
            if (R) {
                const l = F.list.map(p => ({ name: p.name, v: p.pb * RECORD, pb: p.pb })).concat({ me: true, name: t('pod.you'), v: S.usual, pb: F.mine }).sort((a, b) => a.v - b.v), i = l.findIndex(x => x.me);
                const idx = [...new Set([0, 1, 2].concat([i - 2, i - 1, i, i + 1, i + 2]))].filter(x => x >= 0 && x < l.length).sort((a, b) => a - b);
                near = `<p class="tr-label">${esc(t('pod.rivals'))}</p><table class="tr-table"><thead><tr><th>#</th><th></th><th>${esc(t('pod.pb'))}</th></tr></thead><tbody>${idx.map((x, k) => `${k && idx[k - 1] !== x - 1 ? '<tr><td colspan="3" class="tr-muted">…</td></tr>' : ''}<tr${l[x].me ? ' class="is-me"' : ''}><td>${x + 1}</td><td>${esc(l[x].name)}</td><td class="num">${l[x].pb ? clock(l[x].pb) : '—'}</td></tr>`).join('')}</tbody></table>`;
            }
            el.innerHTML = `<div class="day-top"><h2 class="evo-h">${esc(S.w.name)}</h2><button type="button" class="tr-chip" data-a="change">${esc(t('day.change'))}</button></div>
                <div class="tr-opts"><label class="tr-opt">${esc(t('pod.event'))}<select class="form-input" data-ev>${events().map(x => `<option value="${esc(x)}"${x === S.event ? ' selected' : ''}>${esc(evName(x))}</option>`).join('')}</select></label>
                <label class="tr-opt">${esc(t('pod.mine'))}<input type="number" class="form-input" data-usual min="0.5" max="1200" step="0.01" inputmode="decimal" value="${S.usual ? (S.usual / 1000).toFixed(2) : ''}"></label></div>
                ${S.from ? `<p class="tr-muted">${esc(t(S.from))}</p>` : ''}
                ${!F.list.length ? `<p class="tr-panel">${esc(t('pod.few'))}</p>` : !R ? `<p class="tr-panel">${esc(t('pod.noavg'))}</p>` : `<div class="tr-layout"><section class="tr-panel"><h2 class="evo-h pod-h" role="status">${esc(t('pod.place', { p: ord(R.place) }))}</h2><p>${esc(t('pod.of', { n, a: ord(R.low), b: ord(R.high) }))}</p>
                    ${meter('pod.win', R.win)}${meter('pod.podium', R.podium)}${meter('pod.final', R.top8)}
                    <p>${esc(R.podium >= 0.5 || !need ? t('pod.have') : t('pod.need', { s: clock(need) }))}</p><p class="tr-muted">${esc(t('pod.note', { n: F.unknown }))}</p></section><aside class="tr-panel">${near}</aside></div>`}`;
        }
        el.addEventListener('change', e => {
            if ('ev' in e.target.dataset) { S.event = e.target.value; guess(); render(); }
            else if ('usual' in e.target.dataset) { const v = parseFloat(e.target.value); S.usual = v > 0 ? v * 1000 : null; S.from = ''; render(); }
        });
        el.addEventListener('click', e => { const b = e.target.closest('[data-a="change"]'); if (b) { S.w = null; S.comps = null; render(); } });
        render();
        return {};
    }
    TR.register({ id: 'compday', cat: 'comp', title: 'day.title', desc: 'day.desc', mount: mountDay });
    TR.register({ id: 'podium', cat: 'comp', title: 'pod.title', desc: 'pod.desc', mount: mountPodium });
})(typeof window !== 'undefined' ? window : globalThis);
