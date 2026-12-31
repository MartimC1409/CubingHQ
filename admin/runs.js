/* ============================================================
   Admin panel — runs of the Scout: the list, a new one, one of them
   ============================================================ */
(function () {
    'use strict';

    const { el, api, announce, page, screens, onLeave, withPassword, ask, problem, button, busy, link, outside, card, chip, bullets, facts, field, choice, when, money, plural, day, time, dateTime, sessionOver, go, here } = window.Panel;

    const MODES = { bugs: 'Bugs', features: 'Ideias', both: 'Bugs e ideias' };
    const STATES = {
        reserved: ['A arrancar'], running: ['A decorrer', 'good'], waiting: ['À espera de ti', 'bad'], collecting: ['A recolher', 'good'],
        done: ['Concluída', 'good'], partial: ['Parcial'], stopped: ['Parada'], failed: ['Falhou', 'bad'],
    };
    const EFFORTS = { low: 'Baixo', medium: 'Médio', high: 'Alto (recomendado)', xhigh: 'Muito alto', max: 'Máximo' };
    const GRADES = {
        satisfied: 'Um avaliador à parte confirmou que o relatório cumpre todos os critérios.',
        needs_revision: 'O avaliador ainda pedia melhorias quando a execução acabou.',
        max_iterations_reached: 'O avaliador ainda via melhorias a fazer, mas as revisões acabaram.',
        failed: 'O avaliador não aprovou o relatório. Lê os resultados com cuidado.',
        interrupted: 'A avaliação foi interrompida.',
    };

    const stateChip = (run) => chip(...STATES[run.status]);
    const minutes = (seconds) => (seconds < 60 ? 'menos de 1 min' : seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${Math.floor(seconds / 3600)} h ${Math.round(seconds % 3600 / 60)} min`);
    // What the server calls the areas and the models, from the last list it sent.
    let names = {};
    const nameOf = (id) => names[id] || id;
    const learn = ({ areas, models }) => { names = Object.fromEntries([...areas, ...models].map(x => [x.id, x.name])); };

    const monthLine = (month) => el('p', { class: 'soft' }, `Este mês: ${money(month.spent)} gastos`,
        month.reserved ? ` e ${money(month.reserved)} reservados` : '', `. Restam ${money(month.left)} de ${money(month.cap)}.`);

    function counted({ counts: c }) {
        if (!c) return null;
        const parts = [c.bugs && plural(c.bugs, 'bug', 'bugs'), c.ideas && plural(c.ideas, 'ideia', 'ideias'), c.suspicions && plural(c.suspicions, 'suspeita', 'suspeitas')].filter(Boolean);
        return parts.join(', ') || 'nada a apontar';
    }

    const runRows = (runs) => el('ul', { class: 'rows' }, ...runs.map(run => el('li', {}, link(`execucoes/${run.id}`, { class: 'row' },
        el('span', { class: 'row-title' }, `${MODES[run.mode]} em ${nameOf(run.area)}`), stateChip(run),
        el('span', { class: 'row-facts' }, [dateTime.format(run.at), counted(run), money(run.cost)].filter(Boolean).join(' · '))))));

    /** What stops a run from starting, and where to go about it. */
    function agentNotice({ agents, paused }) {
        const say = (text) => el('p', { class: 'notice' }, `${text} `, link('definicoes', {}, 'Abrir as Definições'));
        if (paused) return say('Os agentes estão em pausa.');
        const states = Object.values(agents);
        if (states.includes('missing')) return say('O agente ainda não está criado.');
        if (states.includes('outdated')) return say('Há uma versão nova das instruções do agente.');
        return null;
    }
    Object.assign(window.Panel, { runRows, monthLine, agentNotice, learn, EFFORTS });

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
                monthLine(data.month),
                data.rows.length ? rows : card(null, el('p', {}, 'Ainda não houve nenhuma execução. Numa execução, o agente analisa uma área do site e traz bugs provados, ideias, ou as duas coisas.')),
                more,
            ];
        });
    }

    /* ---- a new one --------------------------------------------------------- */

    function create(mode) {
        page('Nova execução', () => api('runs'), (data) => {
            learn(data);
            const { defaults, models, limits, month } = data;
            // The same for every try of this form, so a click that was sent twice is one run.
            const key = crypto.randomUUID();
            const seen = (area) => {
                const last = { bugs: area.bugs, features: area.features, both: Math.min(area.bugs || 0, area.features || 0) }[what.value];
                return last ? `analisada a ${day.format(last)}` : 'ainda não analisada';
            };

            const what = choice(Object.entries(MODES), MODES[mode] ? mode : 'bugs', { onchange: () => { limit.value = defaults.limits[what.value] / 100; refresh(); } });
            const area = el('select');
            const model = choice(models.map(m => [m.id, m.name]), defaults.model, { onchange: refresh });
            const effort = choice(data.efforts.map(e => [e, EFFORTS[e]]), defaults.effort);
            const limit = el('input', { type: 'number', min: limits.min / 100, max: limits.max / 100, step: 'any', required: true, inputmode: 'decimal', oninput: refresh });
            limit.value = defaults.limits[what.value] / 100;
            const notes = el('textarea', { rows: 4, maxlength: 2000 });
            const price = el('p', { class: 'hint', 'aria-live': 'polite' });
            const usual = el('span');
            const most = el('p', { 'aria-live': 'polite' });
            const start = el('button', { class: 'btn main' });
            const cents = () => Math.round(Number(limit.value) * 100);

            function refresh() {
                const chosen = area.value || 'auto';
                area.replaceChildren(el('option', { value: 'auto' }, 'Automática: a que está há mais tempo por ver'),
                    ...data.areas.map(a => el('option', { value: a.id }, `${a.name} (${seen(a)})`)));
                area.value = chosen;
                const m = models.find(x => x.id === model.value);
                price.textContent = `${m.note} Cada milhão de tokens custa ${money(m.input * 100)} a ler e ${money(m.output * 100)} a escrever.`;
                usual.textContent = `Acima de ${money(defaults.limits[what.value])} é pedida a password.`;
                most.textContent = `Pode gastar no máximo cerca de ${money(cents())}. Este mês restam ${money(month.left)}.`;
                start.textContent = { bugs: 'Procurar bugs', features: 'Procurar ideias', both: 'Procurar bugs e ideias' }[what.value];
            }
            refresh();

            const preview = button('Ver o que vai ser enviado', async () => {
                const { text } = await api('run-context', { method: 'POST', body: { mode: what.value, area: area.value, notes: notes.value } });
                await ask('Mensagem para o agente', [
                    el('p', {}, 'Isto segue para a Anthropic no início da execução, além das instruções do agente. O código vem do repositório público.'),
                    el('pre', { tabindex: '0' }, text),
                ], null, { no: 'Fechar' });
            });
            const submit = (event) => {
                event.preventDefault();
                busy(start, async () => {
                    const { id } = await withPassword(() => api('run-start', { method: 'POST', body: {
                        mode: what.value, area: area.value, model: model.value, effort: effort.value, limit: cents(), notes: notes.value, key,
                    } }));
                    go(`execucoes/${id}`);
                });
            };
            const blocked = agentNotice(data);
            start.disabled = !!blocked;
            const modelField = field('Modelo', model);
            modelField.append(price);
            return [blocked, el('form', { class: 'form', onsubmit: submit },
                field('O que procurar', what), field('Área', area), modelField,
                field('Esforço', effort, 'Mais esforço dá uma análise mais funda, mais lenta e mais cara.'),
                field('Limite de custo, em dólares', limit, usual),
                field('Notas para o agente (opcional)', notes, 'Por exemplo: “Confirma as médias com DNF”.'),
                most, el('div', { class: 'actions' }, start, preview))];
        });
    }

    /* ---- one of them ---------------------------------------------------------- */

    const SOON = 3000, LATER = 15000, QUIET = 5 * 60 * 1000;

    /** The timeline of a run, followed while it lasts. */
    function follow(id, first, onChange) {
        const lines = el('ol', { class: 'timeline' });
        const state = el('p', { class: 'soft' }, 'A carregar o que o agente fez…');
        const known = new Map();
        const stillHere = here();
        let since = null, timer, last = Date.now(), run = first, stopped = false;

        function add(event) {
            if (known.has(event.id)) return false;
            // The error of a step belongs to the step.
            const step = event.kind === 'error' && known.get(event.of);
            if (step) {
                step.classList.add('is-bad');
                step.querySelector('.what').append(' (deu erro)');
                if (event.detail) step.append(fold('Erro', event.detail));
                known.set(event.id, step);
                return true;
            }
            const line = el('li', { class: `is-${event.kind}` }, event.at && el('time', { class: 'soft', datetime: event.at }, time.format(new Date(event.at))),
                el('span', { class: 'what' }, event.text), event.detail && fold('Detalhe técnico', event.detail));
            known.set(event.id, line);
            lines.prepend(line);
            return true;
        }
        const fold = (label, text) => el('details', {}, el('summary', {}, label), el('pre', {}, text));

        async function poll() {
            clearTimeout(timer);
            let news = false, more = false, failed = false;
            try {
                const answer = await api('run-events', { query: { id, ...(since && { since }) } });
                if (stopped || !stillHere()) return;
                news = answer.events.map(add).some(Boolean);
                since = answer.since;
                more = answer.more && news;
                const before = run.status;
                run = answer.run;
                state.textContent = known.size || more ? '' : 'Ainda não há nada para mostrar.';
                if (run.status !== before) announce(`A execução está agora: ${STATES[run.status][0].toLowerCase()}`);
                onChange(run, run.status !== before);
            } catch (err) {
                if (stopped || !stillHere() || sessionOver(err)) return;
                failed = true;
                state.textContent = `${err.message} Volto a tentar daqui a pouco.`;
            }
            if (news) last = Date.now();
            if (more) return poll();
            if (watching() && (!run.ended || failed)) timer = setTimeout(poll, failed || Date.now() - last > QUIET ? LATER : SOON);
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
                ['Custo', `${money(now.cost)} de ${money(now.limit)}`],
                ['Tempo de trabalho', now.activeSeconds != null && minutes(now.activeSeconds)],
                ['Lançada', when(now.at)],
                ['Modelo', `${nameOf(now.model)}, esforço ${EFFORTS[now.effort].replace(/ \(.*/, '').toLowerCase()}`],
                ['Notas', now.notes],
            ]), ...[now.error && problem({ message: now.error, detail: now.detail })].filter(Boolean));
            describe(run);

            if (line) line.stop();   // the page is being drawn again
            line = follow(id, run, (now, changed) => {
                describe(now);
                // Over, or going again: the rest of the page is another one.
                if (changed && now.ended !== run.ended) redraw({ quietly: true });
            });
            const post = (action, body) => api(action, { method: 'POST', body: { id, ...body } });
            const collect = button(run.ended ? 'Recolher outra vez' : 'Recolher', async () => { await post('run-sync'); await redraw({ quietly: true }); });
            const actions = el('div', { class: 'actions' }, run.session && collect);

            if (!run.ended) {
                actions.prepend(button('Parar', async () => {
                    const sure = await ask('Parar esta execução?', [el('p', {}, 'O agente para no fim do passo em que está. O que já provou fica guardado, e o que gastou não volta.')], 'Parar esta execução', { bad: true });
                    if (!sure) return;
                    await post('run-stop');
                    announce('Pedido enviado. O agente está a parar.');
                }, { kind: 'bad' }));
                line.start();
                return [status, actions, card('O que está a acontecer', line.node)];
            }

            const history = el('details', { class: 'card', ontoggle: () => { if (history.open && !history.dataset.asked) { history.dataset.asked = '1'; line.start(); } } },
                el('summary', {}, el('h2', {}, 'Tudo o que o agente fez')), line.node);
            return [status, actions, run.stopReason === 'budget_reached' && goOn(run, redraw), ...results(run, suspicions, bugs, ideas), run.session && history];
        });
    }

    function goOn(run, redraw) {
        const limit = el('input', { type: 'number', min: (run.cost + 50) / 100, max: 50, step: 'any', required: true, inputmode: 'decimal' });
        limit.value = Math.min(50, Math.ceil(run.limit * 2 / 100));
        const start = el('button', { class: 'btn main' }, 'Aumentar o limite e continuar');
        return el('form', { class: 'card', onsubmit: (event) => {
            event.preventDefault();
            busy(start, async () => {
                await withPassword(() => api('run-budget', { method: 'POST', body: { id: run.id, limit: Math.round(Number(limit.value) * 100) } }));
                await redraw({ quietly: true });
            });
        } }, el('h2', {}, 'Chegou ao limite de custo'),
        el('p', {}, run.counts ? 'O que já estava provado foi recolhido.' : 'O agente parou antes de deixar um relatório.', ' Se quiseres que acabe o trabalho, aumenta o limite: continua de onde ficou.'),
        field('Novo limite total, em dólares', limit, `Já foram gastos ${money(run.cost)}.`), el('div', { class: 'actions' }, start));
    }

    function results(run, suspicions, bugs, ideas) {
        const { itemRows } = window.Panel;
        const c = run.coverage || {}, counts = run.counts || {};
        const refused = run.refused || [], cut = run.cut || [], files = run.files || [];
        const covered = [['Visto a fundo', c.deep], ['Visto por alto', c.light], ['Não foi visto', c.notChecked]].filter(([, items]) => items && items.length);
        return [
            (run.summary || run.grade) && card('Resumo', run.summary && el('p', { class: 'text' }, run.summary),
                counts.again > 0 && el('p', { class: 'soft' }, `${plural(counts.again, 'item já era conhecido e não foi repetido', 'itens já eram conhecidos e não foram repetidos')}.`),
                counts.returned > 0 && el('p', {}, `${plural(counts.returned, 'bug que estava corrigido voltou a aparecer', 'bugs que estavam corrigidos voltaram a aparecer')}.`),
                run.grade && el('p', { class: 'soft' }, GRADES[run.grade.result] || `Avaliação: ${run.grade.result}`),
                run.grade && run.grade.explanation && el('details', {}, el('summary', {}, 'O que disse o avaliador'), el('p', { class: 'text' }, run.grade.explanation))),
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
