/* ============================================================
   Admin panel — the agents, and what each one is doing
   ------------------------------------------------------------
   #agentes          who is at work, live, next to all the agents there are:
                     as big as the window, so nobody is below the fold
   #lancar/<agent>   gives one of them something to do; with /bug/<id> or
                     /idea/<id> it is about that one, with /bugs about all there are to fix
   #agente/<id>      makes an agent, or changes one
   #execucoes        every time one of them worked, and each of those
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, announce, page, lead, screens, onLeave, onLive, slowDown, pulse, ask, problem, button, busy, link, outside, card, chip, bullets, facts, field, choice, parts, longer, backTo, when, ago, plural, day, time, dateTime, sessionOver, go, here, attachments, sizeOf } = window.Panel;

    const WORKS = { bugs: 'Procura bugs', features: 'Procura ideias', both: 'Procura bugs e ideias', change: 'Muda o site' };
    const TONES = ['Verde', 'Violeta', 'Laranja', 'Azul', 'Rosa', 'Cinzento'];
    const STATES = {
        starting: ['A arrancar'], running: ['A decorrer', 'good'], waiting: ['Pendente', 'wait'], collecting: ['A guardar', 'good'],
        done: ['Concluída', 'good'], partial: ['Parcial'], stopped: ['Parada'], failed: ['Falhou', 'bad'],
    };

    const stateChip = (run) => (run.quiet ? chip('Sem notícias', 'bad') : chip(...STATES[run.status]));
    /** When one that waits for the plan's usage goes on: only the hour, if it is today. */
    const goesOn = (run) => `${run.until ? 'retoma' : 'volta a tentar'} ${day.format(run.resumeAt) === day.format(Date.now()) ? 'às' : 'a'} ${(day.format(run.resumeAt) === day.format(Date.now()) ? time : dateTime).format(run.resumeAt)}`;
    /** It can go on in another session: it waits, or nobody knows of it. */
    const canResume = (run) => run.status === 'waiting' || run.quiet;
    const lasted = (ms) => { const all = Math.round(ms / 60000); return all < 1 ? 'menos de 1 min' : all < 60 ? `${all} min` : `${Math.floor(all / 60)} h ${all % 60} min`; };
    // What the server calls the areas, from the last list it sent.
    let names = {};
    const nameOf = (id) => (id === 'site' ? 'Todo o site' : names[id] || id);
    const learn = ({ areas }) => { names = Object.fromEntries((areas || []).map(x => [x.id, x.name])); };
    const face = ({ name, tone }) => el('span', { class: `face tone-${tone || 0}`, 'aria-hidden': 'true' }, name.slice(0, 1).toUpperCase());
    // Runs from before there were several agents have none.
    const agentOf = (run) => run.agent || { id: null, name: 'Scout', tone: 0 };
    /** Where an agent can be sent, by its work: the same the server takes (_agents/areas.js). */
    const placesFor = (work, areas) => [
        work !== 'change' && ['auto', 'Automática: a que está há mais tempo por ver'], work !== 'both' && ['site', 'Todo o site'], ...areas.map(a => [a.id, a.name]),
    ].filter(Boolean);
    const subject = (run) => (run.fixes ? `Corrigir o pull request ${run.fixes.pull}` : run.item ? run.item.title : run.mode === 'change' ? 'Alteração ao site' : `${{ bugs: 'Bugs', features: 'Ideias', both: 'Bugs e ideias' }[run.mode]} em ${run.area === 'site' ? 'todo o site' : nameOf(run.area)}`);

    /** The way to what a run or a change is for. */
    function aboutLinks(item) {
        if (!item) return null;
        if (item.kind === 'bugs') return bullets(item.list.map(bug => link(`bugs/${bug.id}`, {}, bug.title)));
        return link(`${ITEMS[item.kind][1]}/${item.id}`, {}, item.title);
    }

    function counted({ counts: c, mode, change, ended }) {
        if (mode === 'change') return change ? 'entregou uma proposta' : ended ? 'sem proposta' : null;
        if (!c) return null;
        const parts = [c.bugs && plural(c.bugs, 'bug', 'bugs'), c.ideas && plural(c.ideas, 'ideia', 'ideias'), c.suspicions && plural(c.suspicions, 'suspeita', 'suspeitas')].filter(Boolean);
        return parts.join(', ') || 'nada a apontar';
    }

    const runRows = (runs) => el('ul', { class: 'rows' }, ...runs.map(run => el('li', {}, link(`execucoes/${run.id}`, { class: 'row with-face' }, face(agentOf(run)),
        el('span', { class: 'row-title' }, subject(run)), stateChip(run),
        el('span', { class: 'row-facts' }, [agentOf(run).name, dateTime.format(run.at), counted(run)].filter(Boolean).join(' · '))))));

    /** What stops an agent from starting, and where to go about it. */
    function agentNotice({ ready, paused, canChange }, work) {
        const say = (text) => el('p', { class: 'notice' }, `${text} `, link('definicoes', {}, 'Abrir as Definições'));
        if (paused) return say('Os agentes estão em pausa.');
        if (!ready) return say('O painel ainda não está ligado ao Claude.');
        return work === 'change' && !canChange ? say('Para mudar o site falta ligar o GitHub.') : null;
    }

    const fileUrl = (id, name) => `/api/admin/run-file?${new URLSearchParams({ id, name })}`;
    const screenUrl = (id, at) => `/api/admin/run-screen?${new URLSearchParams({ id, at })}`;
    const fileLink = (id, name, label = name) => el('a', { href: fileUrl(id, name), target: '_blank', rel: 'noopener' }, label);

    async function stopRun(id) {
        const sure = await ask('Parar este agente?', [
            el('p', {}, 'O que ele já guardou no painel fica. O resto perde-se.'),
            el('p', {}, 'Ele só dá por isso no passo seguinte. Para o parares já, abre a conversa no Claude e para-a lá.'),
        ], 'Parar este agente', { bad: true });
        if (!sure) return false;
        await api('run-stop', { method: 'POST', body: { id } });
        announce('Agente parado');
        pulse();
        return true;
    }

    async function resumeRun(id) {
        const { run } = await api('run-resume', { method: 'POST', body: { id } });
        pulse();
        if (run.status !== 'waiting') return announce('O agente está a retomar o trabalho');
        await ask('Ainda não deu', [el('p', {}, run.error || 'O Claude ainda não aceita mais trabalho, porque o teu plano continua no limite.'), el('p', {}, `O agente continua pendente e ${goesOn(run)}.`)], null, { no: 'Fechar' });
    }

    /* ---- one agent at work ---------------------------------------------- */

    /**
     * What its browser last showed. The picture is only changed when the new
     * one is ready, so it never blinks.
     */
    function monitor() {
        const empty = el('div', { class: 'monitor-empty' }, icon('screen'), el('span', {}, 'Ainda não abriu o browser'));
        const caption = el('p', { class: 'monitor-caption' });
        const open = el('button', { type: 'button', class: 'monitor-screen', hidden: true, onclick: () => ask(caption.dataset.title || 'Ecrã do agente', [el('img', { src: screenUrl(shown.id, shown.at), alt: 'O que o agente está a ver' })], null, { no: 'Fechar' }) });
        const node = el('div', { class: 'monitor' }, empty, open, caption);
        let shown = {}, wanted = 0;
        return { node, update({ id, screenAt: at, screenTitle: title, ended }) {
            if (!at) { empty.lastChild.textContent = ended ? 'Não abriu o browser' : 'Ainda não abriu o browser'; return; }
            caption.dataset.title = title || '';
            caption.replaceChildren(el('span', {}, title || 'Página sem título'), el('span', { class: 'soft' }, ago(at)));
            if (at === wanted) return;
            wanted = at;
            const next = el('img', { src: screenUrl(id, at), alt: '' });
            next.decode().then(() => {
                if (wanted !== at) return;
                shown = { id, at };
                open.replaceChildren(next);
                open.setAttribute('aria-label', `Ampliar o ecrã do agente${title ? `: ${title}` : ''}`);
                open.hidden = false;
                empty.hidden = true;
            }).catch(() => { if (wanted === at) wanted = 0; });
        } };
    }

    /** The end of what its last command wrote. */
    function terminal() {
        const command = el('p', { class: 'term-command' }), state = el('span', { class: 'term-state' }), out = el('pre', { tabindex: '0', 'aria-label': 'Terminal do agente' });
        const node = el('div', { class: 'term' }, el('div', { class: 'term-top' }, command, state), out);
        let at = 0, following = true;
        // Kept at the end, unless somebody went up to read. While it is
        // hidden it has no height and says nothing about where they were.
        const toEnd = () => { if (following) out.scrollTop = out.scrollHeight; };
        out.addEventListener('scroll', () => { if (out.clientHeight) following = out.scrollHeight - out.scrollTop - out.clientHeight < 40; });
        new ResizeObserver(toEnd).observe(out);
        const update = (term) => {
            command.textContent = term ? `$ ${term.command}` : 'Terminal';
            state.textContent = !term ? '' : term.running ? 'a correr' : term.code === 0 ? 'terminou bem' : 'terminou com erro';
            if (term && term.at === at) return;
            at = term ? term.at : 0;
            out.textContent = term ? term.text || '' : 'Ainda não correu nenhum comando.';
            requestAnimationFrame(toEnd);   // drawn first
        };
        update(null);
        return { node, update };
    }

    const stepRow = (step) => el('li', {}, el('time', { class: 'soft', datetime: new Date(step.at).toISOString() }, time.format(step.at)), el('span', { class: 'what' }, step.text));

    /** A card that follows one of the open runs. How much of it shows depends on the room it gets (admin.css, .station). */
    function station(first) {
        const eye = monitor(), term = terminal();
        const state = el('span'), begun = el('span', { class: 'begun' }), title = link(`execucoes/${first.id}`), steps = el('ol', { class: 'timeline' });
        const agent = agentOf(first), about = `${agent.name}, ${subject(first)}`;
        const resume = button(icon('play'), () => resumeRun(first.id), { kind: 'round', title: 'Retomar já', 'aria-label': `Retomar já: ${about}` });
        const node = el('article', { class: 'card station', 'data-run': first.id }, el('div', { class: 'station-in' },
            el('div', { class: 'station-top' }, face(agent), el('div', {}, el('h3', {}, title), el('p', { class: 'soft' }, state, begun)),
                el('div', { class: 'actions' }, resume, link(`execucoes/${first.id}`, { class: 'btn round see', title: 'Ver tudo', 'aria-label': `Ver tudo: ${about}` }, icon('expand')),
                    button(icon('stop'), () => stopRun(first.id), { kind: 'round bad stop', title: 'Parar', 'aria-label': `Parar: ${about}` }))),
            eye.node, term.node, steps));
        function update(run) {
            title.textContent = subject(run);
            begun.textContent = run.status === 'waiting' ? `${goesOn(run)} · ${agent.name}` : `${agent.name} · ${ago(run.at)}`;
            resume.hidden = !canResume(run);
            node.classList.toggle('can-resume', canResume(run));
            node.classList.toggle('is-waiting', run.status === 'waiting');
            state.replaceChildren(stateChip(run));
            eye.update(run);
            term.update(run.term);
            const { last } = run;
            if (steps.dataset.last !== String(last[0] && last[0].id)) {
                steps.dataset.last = String(last[0] && last[0].id);
                steps.replaceChildren(...(last.length ? last.map(stepRow) : [el('li', { class: 'soft' }, 'O agente demora uns minutos a arrancar.')]));
            }
        }
        update(first);
        return { node, update };
    }

    /**
     * Everybody at work side by side, to go from one to another with a touch.
     * @param make  (run, props, ...inside) => the button or link of one of them
     */
    function strip(make) {
        const node = el('nav', { class: 'strip', 'aria-label': 'Agentes a trabalhar' });
        let drawn = null, on = null;
        const mark = (id) => {
            on = id;
            for (const one of node.children) {
                one.toggleAttribute('aria-current', one.dataset.id === id);
                // With many of them it is wider than the screen; the page itself stays where it is.
                if (one.dataset.id === id && node.scrollWidth > node.clientWidth) node.scrollTo({ left: one.offsetLeft - (node.clientWidth - one.offsetWidth) / 2 });
            }
        };
        return { node, mark, update(runs) {
            const now = runs.map(run => `${run.id}${run.quiet}${run.status === 'waiting'}`).join();
            if (now === drawn) return;
            drawn = now;
            // The same agent can be on two things at once: then what it is on tells them apart.
            const named = (run) => (runs.filter(other => agentOf(other).name === agentOf(run).name).length < 2 ? agentOf(run).name : run.item || run.mode === 'change' ? subject(run) : nameOf(run.area));
            node.replaceChildren(...runs.map(run => make(run, { 'data-id': run.id, class: run.quiet ? 'is-bad' : run.status === 'waiting' && 'is-waiting', title: subject(run), 'aria-label': `${agentOf(run).name}: ${subject(run)}${run.status === 'waiting' ? ', pendente' : ''}` }, face(agentOf(run)), el('span', {}, named(run)))));
            node.hidden = runs.length < 2;
            mark(on);
        } };
    }

    /** What there is to see when nobody works: what was done last. */
    function idle(words) {
        const past = el('div', { class: 'scrolls' });
        const node = el('div', { class: 'card idle' }, el('p', {}, words), past);
        const stillHere = here();
        return { node, async look() {
            const data = await api('runs').catch(() => null);   // it is only an extra
            if (!data || !stillHere()) return;
            learn(data);
            const over = data.rows.filter(run => run.ended).slice(0, 8);
            past.replaceChildren(...(over.length ? [el('h3', {}, 'Últimas execuções'), runRows(over)] : []));
        } };
    }

    /**
     * All of those at work, kept as they are from one answer to the next: side
     * by side where there is room, one at a time and swiped where there is not.
     * @param words  what to say when there is nobody
     */
    function stations(words) {
        const list = el('div', { class: 'stations' }), known = new Map(), nobody = idle(words);
        const who = strip((run, props, ...inside) => el('button', { type: 'button', ...props, onclick: () => known.get(run.id).node.scrollIntoView({ block: 'nearest', inline: 'start' }) }, ...inside));
        const seen = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) who.mark(e.target.dataset.run); }, { root: list, threshold: 0.6 });
        onLeave(() => seen.disconnect());
        let before = null;
        onLive((live) => {
            learn(live);
            for (const [id, one] of known) if (!live.runs.some(run => run.id === id)) { seen.unobserve(one.node); one.node.remove(); known.delete(id); }
            for (const run of live.runs) {
                if (known.has(run.id)) known.get(run.id).update(run);
                else { const one = station(run); known.set(run.id, one); list.append(one.node); seen.observe(one.node); }
            }
            who.update(live.runs);
            nobody.node.hidden = live.runs.length > 0;
            list.hidden = !live.runs.length;
            if (!live.runs.length && before !== 0) nobody.look();
            before = live.runs.length;
        });
        return el('div', { class: 'wall' }, who.node, nobody.node, list);
    }

    /* ---- the agents ----------------------------------------------------------- */

    /** One of the owner's agents: what it is for, when it last worked, and the way to start it. */
    function member(agent) {
        const last = el('span');
        const node = el('li', { class: 'member' }, face(agent), el('div', { title: agent.about || agent.mission }, el('h3', {}, agent.name), el('p', { class: 'soft' }, WORKS[agent.work], last)),
            el('div', { class: 'actions' },
                !agent.builtIn && link(`agente/${agent.id}`, { class: 'btn round', title: 'Editar', 'aria-label': `Editar: ${agent.name}` }, icon('edit')),
                link(`lancar/${agent.id}`, { class: 'btn main round', title: 'Lançar', 'aria-label': `Lançar: ${agent.name}` }, icon('play'))));
        return { node, update(runs) {
            const working = runs.filter(run => agentOf(run).id === agent.id);
            if (working.length) agent.last = { id: working[0].id, at: working[0].at };
            const busyNow = working.filter(run => run.status !== 'waiting');
            node.classList.toggle('is-working', busyNow.length > 0);
            last.replaceChildren(' · ', agent.last ? link(`execucoes/${agent.last.id}`, {}, busyNow.length ? 'a trabalhar agora' : working.length ? 'pendente' : ago(agent.last.at)) : 'ainda não trabalhou');
        } };
    }

    function agents() {
        page('Agentes', () => api('agents'), (data) => {
            learn(data);
            lead(link('agente', { class: 'btn main' }, icon('plus'), 'Criar', longer(' um agente')));
            const team = data.rows.map(member);
            const wall = el('section', { class: 'at-work' }, el('h2', { class: 'unseen' }, 'A trabalhar agora'), stations('Ninguém está a trabalhar. Lança um dos teus agentes: vês aqui o ecrã, o terminal e o que ele diz, em direto.'));
            const crew = el('section', { class: 'card crew' }, el('h2', {}, 'Os teus agentes'), el('ul', { class: 'team scrolls' }, ...team.map(one => one.node)));
            for (const one of team) one.update([]);
            let chosen = false;
            const which = parts([['wall', 'Em direto', wall], ['crew', `Equipa (${team.length})`, crew]], 'crew', () => { chosen = true; });
            onLive(({ runs }) => {
                for (const one of team) one.update(runs);
                which.label('wall', runs.length ? `Em direto (${runs.length})` : 'Em direto');
                if (!chosen) which.show(runs.length ? 'wall' : 'crew');
            });
            return [agentNotice(data), el('div', { class: 'desk pocket agents' }, which.node, wall, crew)].filter(Boolean);
        });
    }

    /* ---- something to do ---------------------------------------------------------- */

    const ITEMS = { bug: ['finding', 'bugs', 'Corrigir este bug'], idea: ['idea', 'ideias', 'Fazer esta ideia'] };

    function launch(chosen, kind, itemId) {
        const every = kind === 'bugs', about = every ? { kind } : Object.hasOwn(ITEMS, kind || '') && itemId ? { kind, id: itemId } : null;
        page('Lançar um agente', async () => {
            const [team, runs, item, bugs] = await Promise.all([api('agents'), api('runs'), about && !every && api(ITEMS[kind][0], { query: { id: itemId } }), every && api('findings', { query: { status: 'to_fix' } })]);
            return { ...runs, team: team.rows.filter(a => !about || a.work === 'change'), item: item && item.item, bugs };
        }, (data) => {
            learn(data);
            const these = every ? data.bugs.rows.slice(0, data.bugs.together) : [];
            if (every && !these.length) return [card(null, el('p', {}, 'Não há bugs por corrigir. Os que já têm um agente ou um pull request não contam.'), el('div', { class: 'actions' }, link('bugs', { class: 'btn main' }, 'Ver os bugs')))];
            // The same for every try of this form, so a click that was sent twice is one run.
            const key = crypto.randomUUID();
            const seen = (id, work) => {
                const area = id === 'site' ? data.whole : data.areas.find(a => a.id === id), o = id === 'site' ? 'o' : 'a';
                const last = { bugs: area.bugs, features: area.features, both: Math.min(area.bugs || 0, area.features || 0) }[work];
                return last ? `analisad${o} a ${day.format(last)}` : `ainda não analisad${o}`;
            };
            const first = data.team.find(a => a.id === chosen) || data.team.find(a => a.id === 'construtor' && about) || data.team[0];
            const who = choice(data.team.map(a => [a.id, a.name]), first.id, { onchange: refresh });
            const area = el('select'), notes = el('textarea', { rows: 5, maxlength: 2000 });
            const start = el('button', { class: 'btn main' }), blocked = el('div'), does = el('p', { class: 'soft' });
            const where = field('Área', area, ' ');
            const wish = field(about ? 'Notas para o agente (opcional)' : 'O que queres que ele faça?', notes, ' ');
            const [wishLabel, , wishHint] = wish.children;
            const files = attachments();
            let agent;

            function refresh() {
                const before = agent;
                agent = data.team.find(a => a.id === who.value);
                const change = agent.work === 'change';
                const all = placesFor(agent.work, data.areas), old = area.value;
                area.replaceChildren(...all.map(([value, text]) => el('option', { value }, change || value === 'auto' ? text : `${text} (${seen(value, agent.work)})`)));
                // What was chosen stays, if this one can be sent there too.
                area.value = before && (before.work === 'change') === change && all.some(([value]) => value === old) ? old : agent.area;
                where.hidden = !!about;
                where.lastChild.hidden = !['bugs', 'features'].includes(agent.work);
                where.lastChild.textContent = 'Em “Todo o site” ele dá uma volta por tudo e vê cada parte menos a fundo.';
                does.textContent = agent.about || agent.mission;
                // An agent with a mission of its own knows what to do without being told.
                const needed = change && !about && !agent.mission;
                notes.required = needed;
                wishLabel.textContent = needed ? 'O que queres que ele mude?' : 'Notas para o agente (opcional)';
                wishHint.textContent = change ? 'Por exemplo: “Troca o texto do botão de começar para Iniciar”. No fim vês a proposta e decides.' : 'Por exemplo: “Confirma as médias com DNF”.';
                start.textContent = every ? (these.length === 1 ? 'Corrigir este bug' : `Corrigir estes ${these.length} bugs`) : about ? ITEMS[kind][2] : { bugs: 'Procurar bugs', features: 'Procurar ideias', both: 'Procurar bugs e ideias', change: 'Pedir a alteração' }[agent.work];
                const notice = agentNotice(data, agent.work);
                blocked.replaceChildren(...(notice ? [notice] : []));
                start.disabled = !!notice;
            }
            refresh();

            const asked = () => ({ agent: agent.id, area: about ? undefined : area.value, notes: notes.value, item: about || undefined, files: files.names() });
            const preview = button('Ver o que vai ser enviado', async () => {
                const { text } = await api('run-context', { method: 'POST', body: asked() });
                await ask('Mensagem para o agente', [
                    el('p', {}, 'Isto segue para o Claude no início. As instruções do agente e o código vêm do repositório público.'),
                    el('pre', { tabindex: '0' }, text),
                ], null, { no: 'Fechar' });
            });
            const submit = (event) => {
                event.preventDefault();
                busy(start, async () => {
                    await files.send(key);
                    const { id } = await api('run-start', { method: 'POST', body: { ...asked(), key } });
                    pulse();
                    go(`execucoes/${id}`);
                });
            };
            return [blocked, every && together(these, data.bugs.total),
                data.item && card(kind === 'bug' ? 'O bug' : 'A ideia', el('p', {}, link(`${ITEMS[kind][1]}/${itemId}`, {}, data.item.title)),
                    data.item.visibility === 'private' && el('p', { class: 'notice' }, 'É privado. A correção vai para um repositório público, por isso o agente não explica nela o problema em pormenor. Lê bem o texto da proposta antes de aprovares.')),
                files.listen(el('form', { class: 'card form', onsubmit: submit },
                    field('Agente', who), does, where, wish, files.node,
                    el('p', { class: 'soft' }, 'Conta para os limites do teu plano do Claude, como uma conversa longa. Se chegar ao limite, fica pendente e continua sozinho quando ele voltar. O modelo é o que escolheste na tarefa, em ', outside('https://claude.ai/code/routines', 'claude.ai'), '.'),
                    el('div', { class: 'actions' }, start, preview)))];
        });
    }

    /** The bugs that one agent is about to be given. @param total  how many there are, when they do not all fit */
    function together(bugs, total) {
        const secret = bugs.filter(bug => bug.visibility === 'private').length;
        return card(bugs.length < total ? `Os ${bugs.length} bugs mais graves de ${total}` : plural(bugs.length, 'bug por corrigir', 'bugs por corrigir'),
            el('p', {}, 'Um só agente corrige-os e traz uma só proposta: aprovas uma vez e fazes um merge. Os que ele não conseguir corrigir voltam à lista, com o motivo.'),
            bugs.length < total && el('p', { class: 'soft' }, `São ${bugs.length} de cada vez, para conseguires ler a proposta. Depois de lançares este agente, podes lançar outro para os que faltam.`),
            secret > 0 && el('p', { class: 'notice' }, `${secret === 1 ? 'Um deles é privado' : `${secret} deles são privados`}. A correção vai para um repositório público. Lê bem o texto da proposta antes de aprovares.`),
            // Folded when there are many: the button to start is below.
            el('details', { open: bugs.length <= 5 }, el('summary', {}, 'Ver quais são'), window.Panel.itemRows('bug', bugs)));
    }

    /* ---- making one ------------------------------------------------------------------ */

    function edit(id) {
        page(id ? 'Editar agente' : 'Criar um agente', () => api('agents'), (data) => {
            const old = id ? data.rows.find(a => a.id === id && !a.builtIn) : null;
            if (id && !old) return [problem({ message: 'Esse agente não existe.' }), link('agentes', { class: 'btn' }, 'Ver os agentes')];
            const name = el('input', { type: 'text', maxlength: 40, required: true, value: old && old.name });
            const work = choice(Object.entries(WORKS), old ? old.work : 'bugs', { onchange: refresh });
            const area = el('select');
            const mission = el('textarea', { rows: 8, maxlength: 4000, required: true });
            mission.value = old ? old.mission : '';
            const tone = choice(TONES.map((label, n) => [String(n), label]), String(old ? old.tone : 3), { onchange: refresh, oninput: refresh });
            const look = el('div', { class: 'station-top' }), missionField = field('Missão', mission, ' ');
            function refresh() {
                const change = work.value === 'change', chosen = area.value || (old && old.area);
                const all = placesFor(work.value, data.areas);
                area.replaceChildren(...all.map(([value, text]) => el('option', { value }, text)));
                area.value = all.some(([value]) => value === chosen) ? chosen : all[0][0];
                missionField.lastChild.textContent = change ? 'O que deve fazer sempre que o lançares. Por exemplo: “Revê os textos em espanhol e corrige os erros de escrita.”' : 'A que deve estar atento. Por exemplo: “Usa o site só com o teclado, num ecrã de telemóvel, e vê onde uma pessoa fica presa.”';
                look.replaceChildren(face({ name: name.value.trim() || '?', tone: tone.value }), el('div', {}, el('strong', {}, name.value.trim() || 'Sem nome'), el('p', { class: 'soft' }, WORKS[work.value])));
            }
            name.addEventListener('input', refresh);
            refresh();
            const save = el('button', { class: 'btn main' }, old ? 'Guardar' : 'Criar o agente');
            return [el('form', { class: 'card form', onsubmit: (event) => {
                event.preventDefault();
                busy(save, async () => {
                    await api('agent-save', { method: 'POST', body: { ...(id && { id }), name: name.value, work: work.value, area: area.value, mission: mission.value, tone: Number(tone.value) } });
                    announce(old ? 'Agente guardado' : 'Agente criado');
                    go('agentes');
                });
            } }, look, field('Nome', name), field('O que faz', work, 'Os que procuram só trazem o que encontraram. Os que mudam o site preparam uma proposta, que só segue se a aprovares.'), missionField,
            field('Área onde costuma trabalhar', area), field('Cor', tone),
            el('p', { class: 'soft' }, 'A missão segue para o Claude e pode aparecer no repositório público. Não escrevas aqui passwords nem dados de pessoas.'),
            el('div', { class: 'actions' }, save, link('agentes', { class: 'btn' }, 'Cancelar'), old && button('Apagar', async () => {
                const sure = await ask('Apagar este agente?', [el('p', {}, `${old.name} deixa de existir. O que ele já fez fica guardado.`)], 'Apagar este agente', { bad: true });
                if (!sure) return;
                await api('agent-remove', { method: 'POST', body: { id } });
                announce('Agente apagado');
                go('agentes');
            }, { kind: 'bad' })))];
        });
    }

    /* ---- every run ------------------------------------------------------------------------ */

    function list() {
        page('Execuções', () => api('runs'), (data) => {
            learn(data);
            lead(link('lancar', { class: 'btn main' }, icon('play'), 'Lançar', longer(' um agente')));
            const rows = el('div', { class: 'card' }, runRows(data.rows));
            let next = data.next;
            const more = button('Mostrar mais', async () => {
                const older = await api('runs', { query: { before: next } });
                rows.append(runRows(older.rows));
                next = older.next;
                more.hidden = !next;
            }, { hidden: !next });
            return [
                agentNotice(data),
                data.rows.length ? rows : card(null, el('p', {}, 'Ainda não houve nenhuma execução. Cada vez que lanças um agente fica aqui o que ele fez, do princípio ao fim.')),
                more,
            ];
        });
    }

    const SOON = 4000, LATER = 20000, SLOW = 10 * 60 * 1000;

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
                    lines.prepend(stepRow(step));
                    after = step.id;
                    last = Date.now();
                }
                const before = run.status;
                run = answer.run;
                state.textContent = lines.children.length ? '' : run.ended ? 'O agente não deixou notícias.' : 'Ainda não há notícias. O agente demora uns minutos a arrancar.';
                if (run.status !== before) announce(`A execução está agora: ${STATES[run.status][0].toLowerCase()}`);
                onChange(run, answer.term);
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

    function detail(id) {
        let line = null;
        const redraw = page('Execução', async () => {
            const [{ run, suspicions }, bugs, ideas, overview] = await Promise.all([
                api('run', { query: { id } }), api('findings', { query: { run: id } }), api('ideas', { query: { run: id } }), Object.keys(names).length ? null : api('runs'),
            ]);
            if (overview) learn(overview);
            return { run, suspicions, bugs, ideas };
        }, ({ run, suspicions, bugs, ideas }, rename) => {
            rename(subject(run));
            const eye = monitor(), term = terminal();
            const status = el('div'), warnings = el('div');
            const describe = (now) => {
                status.replaceChildren(facts([
                    ['Agente', el('span', { class: 'who-is' }, face(agentOf(now)), agentOf(now).name)],
                    ['Estado', stateChip(now)],
                    ['Lançada', when(now.at)],
                    ['Última notícia', !now.ended && now.seenAt && ago(now.seenAt)],
                    ['Duração', now.ended && now.status !== 'failed' && lasted(now.endedAt - now.at)],
                    ['Conversa', now.session && outside(`https://claude.ai/code/${now.session}`, 'Abrir no Claude')],
                    ['Sobre', now.item && (now.item.kind === 'bugs' ? aboutLinks(now.item) : link(`${ITEMS[now.item.kind][1]}/${now.item.id}`, {}, now.item.kind === 'bug' ? 'Um bug' : 'Uma ideia'))],
                    ['Notas', now.notes],
                    ['Anexos', (now.attached || []).length > 0 && bullets(now.attached.map(f => el('span', {}, fileLink(now.id, `attachments/${f.name}`, f.name), ` (${sizeOf(f.size)})`)))],
                ]));
                warnings.replaceChildren(...[
                    now.error && problem({ message: now.error }),
                    now.status === 'waiting' && el('p', { class: 'notice' }, now.error ? 'O que o agente já fez está guardado. ' : 'O teu plano do Claude chegou ao limite de utilização. O que o agente já fez está guardado. ',
                        now.until ? 'Retoma sozinho assim que o limite voltar: ' : 'Volta a tentar sozinho: ', when(now.resumeAt), '.',
                        now.alarm === false && ' Não consegui marcar essa hora no servidor, por isso deixa o painel aberto ou carrega em “Retomar já” quando quiseres.'),
                    now.quiet && el('p', { class: 'notice' }, now.seenAt ? 'O agente não dá notícias há mais de 2 horas. Pode estar à espera de ti na conversa. Se ela parou, retoma: continua noutra conversa, a partir do que ficou guardado.' : 'O agente ainda não deu sinal. Abre a conversa no Claude para veres se arrancou, ou retoma para tentar outra vez.'),
                ].filter(Boolean));
                eye.update(now);
                act(now);
            };
            let acting = null;
            /** What can be done to it changes while it is looked at; the buttons only then. */
            const act = (now) => {
                const which = now.ended ? 'none' : canResume(now) ? 'resume' : 'stop';
                if (which === acting) return;
                if (acting) pulse();   // the top of the page says it too
                acting = which;
                lead(...(which === 'none' ? [] : [which === 'resume' && button(['Retomar', longer(' já')], () => resumeRun(id).finally(() => line.start()), { kind: 'main' }), button(which === 'resume' ? [icon('stop'), longer('Parar')] : 'Parar', async () => { if (await stopRun(id)) await redraw({ quietly: true }); }, { kind: 'bad', 'aria-label': 'Parar' })].filter(Boolean)));
            };
            describe(run);

            if (line) line.stop();   // the page is being drawn again
            line = follow(id, run, (now, written) => {
                describe(now);
                term.update(written);
                // Over: the rest of the page is another one.
                if (now.ended && !run.ended) redraw({ quietly: true });
            });

            if (!run.ended) {
                backTo('agentes');
                line.start();
                const others = strip((other, props, ...inside) => link(`execucoes/${other.id}`, props, ...inside));
                others.mark(id);
                onLive(({ runs }) => others.update(runs));
                const said = card('O que está a acontecer', line.node), typed = card('O terminal', term.node), about = card('Detalhes', status);
                const which = parts([['said', 'O que diz', said], ['typed', 'Terminal', typed], ['about', 'Detalhes', about]], 'said');
                return [others.node, warnings, el('div', { class: 'desk pocket live' }, el('section', { class: 'card eye' }, el('h2', { class: 'unseen' }, 'O ecrã do agente'), eye.node), which.node, said, typed, about)];
            }

            const history = el('details', { class: 'card', ontoggle: () => { if (history.open && !history.dataset.asked) { history.dataset.asked = '1'; line.start(); } } },
                el('summary', {}, el('h2', {}, 'O que o agente foi fazendo')), run.screenAt && eye.node, line.node, run.screenAt && term.node);
            return [status, warnings, ...results(run, suspicions, bugs, ideas), run.steps > 0 && history];
        });
        slowDown();   // it follows its own run
    }

    function results(run, suspicions, bugs, ideas) {
        const { itemRows } = window.Panel;
        const c = run.coverage || {}, counts = run.counts || {};
        const refused = run.refused || [], cut = run.cut || [], files = run.files || [];
        const covered = [['Visto a fundo', c.deep], ['Visto por alto', c.light], ['Não foi visto', c.notChecked]].filter(([, items]) => items && items.length);
        return [
            run.change && card('A proposta', el('p', {}, 'O agente entregou o que lhe pediste. Lê, e decide se segue.'), el('div', { class: 'actions' }, link(`alteracoes/${run.change}`, { class: 'btn main' }, 'Ver a proposta'))),
            run.mode === 'change' && !run.change && run.status !== 'failed' && card(null, el('p', {}, 'Acabou sem entregar uma proposta. O site ficou como estava.')),
            run.summary && card('Resumo', el('p', { class: 'text' }, run.summary),
                counts.again > 0 && el('p', { class: 'soft' }, `${plural(counts.again, 'item já era conhecido e não foi repetido', 'itens já eram conhecidos e não foram repetidos')}.`),
                counts.returned > 0 && el('p', {}, `${plural(counts.returned, 'bug que estava corrigido voltou a aparecer', 'bugs que estavam corrigidos voltaram a aparecer')}.`)),
            bugs.rows.length > 0 && card('Bugs', itemRows('bug', bugs.rows)),
            ideas.rows.length > 0 && card('Ideias', itemRows('idea', ideas.rows)),
            run.mode !== 'change' && run.counts && !bugs.rows.length && !ideas.rows.length && card(null, el('p', {}, 'Não trouxe bugs nem ideias. Vê abaixo o que foi analisado.')),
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
    Object.assign(window.Panel, { agentNotice, learn, nameOf, face, aboutLinks, stations, fileUrl, fileLink });

    screens.agentes = agents;
    screens.agente = edit;
    screens.lancar = launch;
    screens.execucoes = (id) => (id ? detail(id) : list());
})();
