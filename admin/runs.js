/* ============================================================
   Admin panel — runs of the Scout: the list, a new one, one of them
   ============================================================ */
(function () {
    'use strict';

    const { el, api, announce, page, screens, onLeave, ask, problem, button, busy, link, outside, card, chip, bullets, facts, field, choice, when, plural, day, time, dateTime, sessionOver, go, here } = window.Panel;

    const MODES = { bugs: 'Bugs', features: 'Ideias', both: 'Bugs e ideias' };
    const STATES = {
        starting: ['A arrancar'], running: ['A decorrer', 'good'], collecting: ['A guardar', 'good'],
        done: ['Concluída', 'good'], partial: ['Parcial'], stopped: ['Parada'], failed: ['Falhou', 'bad'],
    };

    const stateChip = (run) => (run.quiet ? chip('Sem notícias', 'bad') : chip(...STATES[run.status]));
    const lasted = (ms) => { const all = Math.round(ms / 60000); return all < 1 ? 'menos de 1 min' : all < 60 ? `${all} min` : `${Math.floor(all / 60)} h ${all % 60} min`; };
    // What the server calls the areas, from the last list it sent.
    let names = {};
    const nameOf = (id) => names[id] || id;
    const learn = ({ areas }) => { names = Object.fromEntries(areas.map(x => [x.id, x.name])); };

    function counted({ counts: c }) {
        if (!c) return null;
        const parts = [c.bugs && plural(c.bugs, 'bug', 'bugs'), c.ideas && plural(c.ideas, 'ideia', 'ideias'), c.suspicions && plural(c.suspicions, 'suspeita', 'suspeitas')].filter(Boolean);
        return parts.join(', ') || 'nada a apontar';
    }

    const runRows = (runs) => el('ul', { class: 'rows' }, ...runs.map(run => el('li', {}, link(`execucoes/${run.id}`, { class: 'row' },
        el('span', { class: 'row-title' }, `${MODES[run.mode]} em ${nameOf(run.area)}`), stateChip(run),
        el('span', { class: 'row-facts' }, [dateTime.format(run.at), counted(run)].filter(Boolean).join(' · '))))));

    /** What stops a run from starting, and where to go about it. */
    function agentNotice({ ready, paused }) {
        const say = (text) => el('p', { class: 'notice' }, `${text} `, link('definicoes', {}, 'Abrir as Definições'));
        if (paused) return say('O agente está em pausa.');
        return ready ? null : say('O agente ainda não está ligado ao Claude.');
    }
    Object.assign(window.Panel, { runRows, agentNotice, learn });

    /* ---- the list ------------------------------------------------------- */

    function list() {
        page('Execuções', () => api('runs'), (data) => {
            learn(data);
            const rows = el('div', {}, runRows(data.rows));
            let next = data.next;
            const more = button('Mostrar mais', async () => {
                const older = await api('runs', { query: { before: next } });
                rows.append(runRows(older.rows));
                next = older.next;
                more.hidden = !next;
            }, { hidden: !next });
            return [
                agentNotice(data),
                el('div', { class: 'actions' }, link('nova-execucao', { class: 'btn main' }, 'Nova execução')),
                data.rows.length ? rows : card(null, el('p', {}, 'Ainda não houve nenhuma execução. Numa execução, o agente analisa uma área do site e traz bugs provados, ideias, ou as duas coisas.')),
                more,
            ];
        });
    }

    /* ---- a new one --------------------------------------------------------- */

    function create(mode) {
        page('Nova execução', () => api('runs'), (data) => {
            learn(data);
            // The same for every try of this form, so a click that was sent twice is one run.
            const key = crypto.randomUUID();
            const seen = (area) => {
                const last = { bugs: area.bugs, features: area.features, both: Math.min(area.bugs || 0, area.features || 0) }[what.value];
                return last ? `analisada a ${day.format(last)}` : 'ainda não analisada';
            };

            const what = choice(Object.entries(MODES), MODES[mode] ? mode : 'bugs', { onchange: refresh });
            const area = el('select');
            const notes = el('textarea', { rows: 4, maxlength: 2000 });
            const start = el('button', { class: 'btn main' });

            function refresh() {
                const chosen = area.value || 'auto';
                area.replaceChildren(el('option', { value: 'auto' }, 'Automática: a que está há mais tempo por ver'),
                    ...data.areas.map(a => el('option', { value: a.id }, `${a.name} (${seen(a)})`)));
                area.value = chosen;
                start.textContent = { bugs: 'Procurar bugs', features: 'Procurar ideias', both: 'Procurar bugs e ideias' }[what.value];
            }
            refresh();

            const preview = button('Ver o que vai ser enviado', async () => {
                const { text } = await api('run-context', { method: 'POST', body: { mode: what.value, area: area.value, notes: notes.value } });
                await ask('Mensagem para o agente', [
                    el('p', {}, 'Isto segue para o Claude no início da execução. As instruções do agente e o código vêm do repositório público.'),
                    el('pre', { tabindex: '0' }, text),
                ], null, { no: 'Fechar' });
            });
            const submit = (event) => {
                event.preventDefault();
                busy(start, async () => {
                    const { id } = await api('run-start', { method: 'POST', body: { mode: what.value, area: area.value, notes: notes.value, key } });
                    go(`execucoes/${id}`);
                });
            };
            const blocked = agentNotice(data);
            start.disabled = !!blocked;
            return [blocked, el('form', { class: 'form', onsubmit: submit },
                field('O que procurar', what), field('Área', area),
                field('Notas para o agente (opcional)', notes, 'Por exemplo: “Confirma as médias com DNF”.'),
                el('p', {}, 'Conta para os limites do teu plano do Claude, como uma conversa longa. O modelo é o que escolheste na tarefa, em ', outside('https://claude.ai/code/routines', 'claude.ai'), '.'),
                el('div', { class: 'actions' }, start, preview))];
        });
    }

    /* ---- one of them ---------------------------------------------------------- */

    const SOON = 5000, LATER = 20000, SLOW = 10 * 60 * 1000;

    /** What the agent says it is doing, followed while the run lasts. */
    function follow(id, first, onChange) {
        const lines = el('ol', { class: 'timeline' });
        const state = el('p', { class: 'soft' }, 'A carregar…');
        const stillHere = here();
        let after = null, timer, last = Date.now(), run = first, stopped = false;

        async function poll() {
            clearTimeout(timer);
            let failed = false;
            try {
                const answer = await api('run-steps', { query: { id, ...(after && { after }) } });
                if (stopped || !stillHere()) return;
                for (const step of answer.steps) {
                    lines.prepend(el('li', {}, el('time', { class: 'soft', datetime: new Date(step.at).toISOString() }, time.format(step.at)), el('span', { class: 'what' }, step.text)));
                    after = step.id;
                    last = Date.now();
                }
                const before = run.status;
                run = answer.run;
                state.textContent = lines.children.length ? '' : run.ended ? 'O agente não deixou notícias.' : 'Ainda não há notícias. O agente demora uns minutos a arrancar.';
                if (run.status !== before) announce(`A execução está agora: ${STATES[run.status][0].toLowerCase()}`);
                onChange(run);
            } catch (err) {
                if (stopped || !stillHere() || sessionOver(err)) return;
                failed = true;
                state.textContent = `${err.message} Volto a tentar daqui a pouco.`;
            }
            if (watching() && (!run.ended || failed)) timer = setTimeout(poll, failed || Date.now() - last > SLOW ? LATER : SOON);
        }
        // Nobody is looking: nothing is asked until they are back.
        const watching = () => !stopped && document.visibilityState === 'visible';
        const visible = () => {
            clearTimeout(timer);
            if (watching() && !run.ended) poll();
        };
        document.addEventListener('visibilitychange', visible);
        const stop = () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
        onLeave(stop);
        return { node: el('div', {}, state, lines), start: poll, stop };
    }

    const fileUrl = (id, name) => `/api/admin/run-file?${new URLSearchParams({ id, name })}`;

    function detail(id) {
        let line = null;
        const redraw = page('Execução', async () => {
            const [{ run, suspicions }, bugs, ideas, overview] = await Promise.all([
                api('run', { query: { id } }), api('findings', { query: { run: id } }), api('ideas', { query: { run: id } }), Object.keys(names).length ? null : api('runs'),
            ]);
            if (overview) learn(overview);
            return { run, suspicions, bugs, ideas };
        }, ({ run, suspicions, bugs, ideas }, rename) => {
            rename(`${MODES[run.mode]} em ${nameOf(run.area)}`);
            const status = el('div');
            const describe = (now) => status.replaceChildren(facts([
                ['Estado', stateChip(now)],
                ['Lançada', when(now.at)],
                ['Última notícia', !now.ended && now.seenAt && when(now.seenAt)],
                ['Duração', now.ended && now.status !== 'failed' && lasted(now.endedAt - now.at)],
                ['Conversa', now.session && outside(`https://claude.ai/code/${now.session}`, 'Abrir no Claude')],
                ['Notas', now.notes],
            ]), ...[
                now.error && problem({ message: now.error }),
                now.quiet && el('p', { class: 'notice' }, now.seenAt ? 'O agente não dá notícias há mais de 2 horas. Pode ter chegado ao limite do teu plano, ou estar à espera de ti na conversa.' : 'O agente ainda não deu sinal. Abre a conversa no Claude para veres se arrancou.'),
            ].filter(Boolean));
            describe(run);

            if (line) line.stop();   // the page is being drawn again
            line = follow(id, run, (now) => {
                describe(now);
                // Over: the rest of the page is another one.
                if (now.ended && !run.ended) redraw({ quietly: true });
            });

            if (!run.ended) {
                const end = button('Parar', async () => {
                    const sure = await ask('Parar esta execução?', [
                        el('p', {}, 'O que o agente já guardou no painel fica. O resto perde-se.'),
                        el('p', {}, 'Ele só dá por isso no passo seguinte. Para o parares já, abre a conversa no Claude e para-a lá.'),
                    ], 'Parar esta execução', { bad: true });
                    if (!sure) return;
                    await api('run-stop', { method: 'POST', body: { id } });
                    announce('Execução parada');
                    await redraw({ quietly: true });
                }, { kind: 'bad' });
                line.start();
                return [status, el('div', { class: 'actions' }, end), card('O que está a acontecer', line.node)];
            }

            const history = el('details', { class: 'card', ontoggle: () => { if (history.open && !history.dataset.asked) { history.dataset.asked = '1'; line.start(); } } },
                el('summary', {}, el('h2', {}, 'O que o agente foi fazendo')), line.node);
            return [status, ...results(run, suspicions, bugs, ideas), run.steps > 0 && history];
        });
    }

    function results(run, suspicions, bugs, ideas) {
        const { itemRows } = window.Panel;
        const c = run.coverage || {}, counts = run.counts || {};
        const refused = run.refused || [], cut = run.cut || [], files = run.files || [];
        const covered = [['Visto a fundo', c.deep], ['Visto por alto', c.light], ['Não foi visto', c.notChecked]].filter(([, items]) => items && items.length);
        return [
            run.summary && card('Resumo', el('p', { class: 'text' }, run.summary),
                counts.again > 0 && el('p', { class: 'soft' }, `${plural(counts.again, 'item já era conhecido e não foi repetido', 'itens já eram conhecidos e não foram repetidos')}.`),
                counts.returned > 0 && el('p', {}, `${plural(counts.returned, 'bug que estava corrigido voltou a aparecer', 'bugs que estavam corrigidos voltaram a aparecer')}.`)),
            bugs.rows.length > 0 && card('Bugs', itemRows('bug', bugs.rows)),
            ideas.rows.length > 0 && card('Ideias', itemRows('idea', ideas.rows)),
            run.counts && !bugs.rows.length && !ideas.rows.length && card(null, el('p', {}, 'Não trouxe bugs nem ideias. Vê abaixo o que foi analisado.')),
            suspicions.length > 0 && card('Suspeitas por confirmar', el('p', { class: 'soft' }, 'O agente desconfia, mas não conseguiu provar.'),
                el('ul', { class: 'bullets' }, ...suspicions.map(s => el('li', {}, el('strong', {}, s.title), s.why && el('p', { class: 'text' }, s.why), s.toConfirm && el('p', { class: 'text soft' }, `Para confirmar: ${s.toConfirm}`))))),
            covered.length > 0 && card('O que foi analisado', ...covered.flatMap(([title, items]) => [el('h3', {}, title), bullets(items)]),
                run.commit && el('p', { class: 'soft' }, 'Versão do código: ', outside(`https://github.com/MartimC1409/CubingHQ/commit/${run.commit}`, run.commit.slice(0, 7)))),
            (refused.length > 0 || cut.length > 0) && card('Itens recusados', el('p', { class: 'soft' }, 'Não cumpriam o formato pedido e não foram guardados.'),
                bullets([...refused.map(r => `${r.title}: ${r.reason}`), ...cut])),
            files.length > 0 && el('details', { class: 'card' }, el('summary', {}, el('h2', {}, `Ficheiros (${files.length})`)),
                el('ul', { class: 'bullets' }, ...files.map(f => el('li', {}, fileLink(run.id, f.name))))),
        ];
    }
    const fileLink = (id, name) => el('a', { href: fileUrl(id, name), target: '_blank', rel: 'noopener' }, name);
    Object.assign(window.Panel, { fileUrl, fileLink });

    screens.execucoes = (id) => (id ? detail(id) : list());
    screens['nova-execucao'] = create;
})();
