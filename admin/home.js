/* ============================================================
   Admin panel — the first screen: what needs the owner, and how it goes
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, page, lead, screens, here, onLive, newsRows, link, card, plural, me, parts, longer, stations, daily, ranked, figure, followOnline } = window.Panel;

    const DAY = 24 * 60 * 60 * 1000;
    const CONNECT = { missing: 'Liga o GitHub para os agentes poderem mudar o site', invalid: 'O valor da ligação ao GitHub está errado' };

    /** What is waiting for the owner, the most urgent first: [text, where, picture, urgent] */
    function pending(o, live) {
        const quiet = live ? live.runs.filter(r => r.quiet) : [];
        const down = o.site ? o.site.checks.filter(c => !c.ok) : [];
        const leaves = o.github.expires ? Math.floor((o.github.expires - o.at) / DAY) : null;
        return [
            down.length > 0 && [`O site não responde como devia: ${down.map(c => c.name).join(', ')}`, 'site', 'warning', true],
            ...((o.pulls || {}).problems || []).map(p => [`Problema na publicação de “${p.title}”`, `alteracoes/pr-${p.number}`, 'warning', true]),
            o.bugs.urgent > 0 && [plural(o.bugs.urgent, 'bug grave por confirmar', 'bugs graves por confirmar'), 'bugs', 'warning', true],
            o.changes.pending > 0 && [plural(o.changes.pending, 'proposta à espera da tua decisão', 'propostas à espera da tua decisão'), 'alteracoes', 'pull'],
            o.changes.answers > 0 && [plural(o.changes.answers, 'agente à espera de uma resposta', 'agentes à espera de uma resposta'), 'alteracoes', 'agents'],
            o.pulls && o.pulls.ready > 0 && [plural(o.pulls.ready, 'pull request pronto para o merge', 'pull requests prontos para o merge'), 'alteracoes', 'merge'],
            ...quiet.map(r => ['1 execução sem notícias', `execucoes/${r.id}`, 'timer']),
            (o.bugs.new || 0) > 0 && [plural(o.bugs.new, 'bug novo', 'bugs novos'), 'bugs', 'bug'],
            (o.ideas.new || 0) > 0 && [plural(o.ideas.new, 'ideia nova', 'ideias novas'), 'ideias', 'idea'],
            o.visitors && o.visitors.problems + o.visitors.abuse > 0 && [plural(o.visitors.problems + o.visitors.abuse, 'mensagem de visitantes por tratar', 'mensagens de visitantes por tratar'), 'site', 'users'],
            o.errors && o.errors.fresh > 0 && [plural(o.errors.fresh, 'erro novo no site nas últimas 24 horas', 'erros novos no site nas últimas 24 horas'), 'site', 'site'],
            o.github.connection !== 'ok' && [CONNECT[o.github.connection], 'definicoes', 'settings'],
            leaves !== null && leaves < 15 && [leaves < 0 ? 'O token do GitHub já acabou' : `O token do GitHub acaba em ${plural(leaves, 'dia', 'dias')}`, 'definicoes', leaves < 4 ? 'warning' : 'settings', leaves < 4],
        ].filter(Boolean);
    }

    /** @param online  who is on the site now: undefined until it was asked, null when it could not be counted */
    function figures(o, online) {
        const last = (list) => list[list.length - 1];
        const { players, found } = o.series;
        const a = o.accounts, before = a && a.history.filter(h => h.date <= o.dates[o.dates.length - 8]).pop();
        const down = o.site ? o.site.checks.filter(c => !c.ok).length : 0;
        const waiting = o.changes.pending + o.changes.answers + ((o.pulls || {}).ready || 0);
        return el('div', { class: 'figures' },
            figure({ label: 'Contas', picture: 'users', to: 'contas', value: a && a.total, note: before ? `${a.total >= before.total ? '+' : '−'}${Math.abs(a.total - before.total)} em 7 dias` : 'criadas no site', trend: a && a.history.length > 2 ? [...a.history.map(h => h.total), a.total] : null }),
            figure({ label: 'Desafio diário', picture: 'timer', value: players && last(players), note: players && `hoje, ${players[players.length - 2]} ontem`, trend: players }),
            figure({ label: 'Bugs por resolver', picture: 'bug', to: 'bugs', value: o.bugs.open, note: o.bugs.urgent ? plural(o.bugs.urgent, 'grave por confirmar', 'graves por confirmar') : 'nenhum grave por confirmar', trend: found, bad: o.bugs.urgent > 0 }),
            figure({ label: 'À espera de ti', picture: 'pull', to: 'alteracoes', value: waiting, note: o.pulls ? plural(o.pulls.open, 'pull request aberto', 'pull requests abertos') : 'alterações por decidir' }),
            down ? figure({ label: 'Site', picture: 'site', to: 'site', value: plural(down, 'problema', 'problemas'), note: `${o.site.checks.length - down} de ${o.site.checks.length} partes a responder`, bad: true })
                : figure({ label: 'No site agora', picture: 'site', to: 'site', value: online === undefined ? '…' : online && online.total, note: o.site ? 'site no ar' : 'não consegui verificar o site' }));
    }

    screens.inicio = () => {
        page(`Olá, ${me().name || 'administrador'}`, () => api('overview'), (o) => {
            lead(link('lancar', { class: 'btn main' }, icon('play'), 'Lançar', longer(' um agente')));
            const notices = el('div'), todo = el('div', { class: 'scrolls' }), news = el('div', { class: 'scrolls' }), numbers = el('div', { class: 'top' });
            const stillHere = here();
            let told = null, online;
            const drawNumbers = () => numbers.replaceChildren(figures(o, online));
            drawNumbers();
            followOnline(15000, (now) => {
                const before = online && online.total;
                online = now;
                // Only when it is another number: what is under a finger stays there.
                if (!now || now.total !== before) drawNumbers();
            });
            // A merge made outside the panel leaves the others behind just the same.
            if (o.pulls && o.pulls.mends) window.Panel.mendPulls();
            const drawTodo = (live) => {
                const list = pending(o, live);
                todo.replaceChildren(list.length ? el('ul', { class: 'todo' }, ...list.map(([text, to, picture, urgent]) => el('li', { class: urgent && 'is-bad' }, link(to, {}, icon(picture), el('span', {}, text))))) : el('p', { class: 'soft' }, 'Nada à tua espera. Está tudo em dia.'));
            };
            drawTodo(null);
            const working = stations('Ninguém está a trabalhar agora. Quando lançares um agente, vês aqui o ecrã dele em direto.');
            onLive((live) => {
                const said = live.paused ? ['Os agentes estão em pausa.', 'Tirar a pausa nas Definições'] : live.ready ? null : ['O painel ainda não está ligado ao Claude.', 'Abrir as Definições'];
                notices.replaceChildren(...(said ? [el('p', { class: 'notice' }, `${said[0]} `, link('definicoes', {}, said[1]))] : []));
                drawTodo(live);
                // Something happened: the numbers are counted again.
                const now = `${live.feed.length && live.feed[0].id} ${live.waiting}`;
                if (told !== null && now !== told) api('overview').then((fresh) => { if (stillHere()) { o = fresh; drawNumbers(); drawTodo(live); } }, () => { /* the next one tries again */ });
                told = now;
                news.replaceChildren(live.feed.length ? newsRows(live.feed.slice(0, 12)) : el('p', { class: 'soft' }, 'Ainda não aconteceu nada. Aqui aparece o que os agentes fazem e o que é publicado.'));
            });
            const { found, solved, runs, players } = o.series;
            const some = (values) => values.some(v => v > 0);
            const severity = o.bugs.severity;
            const charts = [
                some([...found, ...solved]) && ['Bugs', daily({ title: 'Bugs', note: 'Encontrados e corrigidos em cada dia', dates: o.dates, series: [{ name: 'Encontrados', values: found }, { name: 'Corrigidos', values: solved }] })],
                players && some(players) && ['Desafio diário', daily({ title: 'Desafio diário', note: 'Pessoas que participaram em cada dia', dates: o.dates, kind: 'columns', series: [{ name: 'Participantes', values: players }] })],
                o.bugs.open > 0 && ['Por resolver', ranked('Bugs por resolver', [{ name: 'Críticos', value: severity.critical, tone: 'critical' }, { name: 'Altos', value: severity.high, tone: 'high' }, { name: 'Médios', value: severity.medium, tone: 'medium' }, { name: 'Baixos', value: severity.low, tone: 'low' }], 'Quantos há de cada gravidade')],
                some(runs) && ['Execuções', daily({ title: 'Execuções dos agentes', note: 'Quantas houve em cada dia', dates: o.dates, kind: 'columns', series: [{ name: 'Execuções', values: runs }] })],
            ].filter(Boolean);
            const picture = el('div', { class: 'scrolls' });
            const pick = el('div', { class: 'parts always', role: 'group', 'aria-label': 'Gráfico' }, ...charts.map(([label, chart]) => el('button', { type: 'button', onclick: (event) => put(event.currentTarget, chart) }, label)));
            const put = (chosen, chart) => { for (const b of pick.children) b.setAttribute('aria-pressed', String(b === chosen)); picture.replaceChildren(chart); };
            if (charts.length) put(pick.firstChild, charts[0][1]);
            return [notices, el('div', { class: 'desk home' }, numbers,
                el('section', { class: 'at-work' }, el('h2', { class: 'unseen' }, 'Os agentes, em direto'), working),
                el('section', { class: 'card todo-card' }, el('h2', {}, 'Precisa de ti'), todo),
                el('section', { class: 'card news-card' }, el('h2', {}, 'Notícias'), news),
                el('section', { class: 'card numbers' }, charts.length ? pick : el('h2', {}, 'Gráficos'), charts.length ? picture : el('p', { class: 'soft' }, 'Ainda não há nada para desenhar. Os gráficos aparecem quando houver bugs, execuções ou participantes.')))];
        });
    };
})();
