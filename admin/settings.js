/* ============================================================
   Admin panel — settings, connections and the activity log
   ============================================================ */
(function () {
    'use strict';

    const { el, api, announce, page, screens, ask, button, busy, card, chip, field, choice, when, money, plural, problem, withPassword, leave, sessionOver, here, EFFORTS } = window.Panel;

    const STATES = { ok: ['Pronto', 'good'], missing: ['Por criar'], outdated: ['Desatualizado', 'bad'] };
    const post = (action, body) => api(action, { method: 'POST', body });
    const save = (change) => withPassword(() => post('settings-save', { change }));

    screens.definicoes = () => {
        const redraw = page('Definições', () => api('settings'), (data) => [
            connections(data, redraw), agents(data, redraw), theSwitch(data, redraw), limits(data, redraw), research(data, redraw), reports(data, redraw), sessions(), activity(),
        ]);
    };

    /* ---- connections ---------------------------------------------------- */

    function connections({ connections: c }) {
        const service = (name, ready, what, ...more) => el('li', {}, el('h3', {}, name, ' ', chip(ready ? 'Configurado' : 'Em falta', ready ? 'good' : 'bad')), !ready && el('p', {}, what), ...more);
        const verdict = el('div', { 'aria-live': 'polite' });
        const test = button('Testar a ligação', async () => {
            const { test: result } = await api('settings', { query: { test: '1' } });
            verdict.replaceChildren(result.ok ? el('p', {}, result.message) : problem(result));
        });
        return card('Ligações', el('ul', { class: 'plain' },
            service('Anthropic', c.anthropic, 'Cria uma chave na Claude Console e guarda-a na Vercel com o nome ANTHROPIC_API_KEY, só no ambiente Production. Depois publica de novo.',
                c.anthropic && el('div', { class: 'actions' }, test), verdict),
            service('Avisos da Anthropic', c.webhook, 'Cria um webhook na Claude Console para https://www.thecubinghq.com/api/admin/webhook e guarda a chave dele na Vercel com o nome ANTHROPIC_WEBHOOK_SIGNING_KEY, só no ambiente Production. Depois publica de novo.',
                c.webhook && el('p', { class: 'soft' }, c.lastWebhook ? 'Último aviso: ' : 'Ainda não chegou nenhum aviso. Chega o primeiro quando uma execução acabar.', c.lastWebhook && when(c.lastWebhook)))),
        el('p', { class: 'soft' }, 'O valor das chaves nunca aparece aqui. As sessões dos agentes ficam guardadas na Anthropic até as apagares na Claude Console.'));
    }

    /* ---- the agent ----------------------------------------------------------- */

    function agents({ agents: a, connections: c }, redraw) {
        const states = Object.values(a);
        const ready = states.every(s => s === 'ok');
        const fresh = states.every(s => s === 'missing');
        const names = { scout: 'Scout, o agente', dev: 'Máquina para procurar bugs', research: 'Máquina para procurar ideias' };
        return card('Agentes', el('ul', { class: 'plain' }, ...Object.entries(names).map(([key, name]) => el('li', {}, name, ' ', chip(...STATES[a[key]])))),
            !ready && el('p', {}, fresh ? 'Cria o agente e as duas máquinas na tua conta da Anthropic. Não gasta dinheiro.' : 'Há uma versão nova das instruções ou da lista de sites. Atualiza para as próximas execuções a usarem. Não gasta dinheiro.'),
            !ready && el('div', { class: 'actions' }, button(fresh ? 'Configurar agentes' : 'Atualizar agentes', async () => {
                await post('agents-setup');
                announce('Agentes prontos');
                await redraw({ quietly: true });
            }, { kind: 'main', disabled: !c.anthropic })));
    }

    function theSwitch({ settings: { paused }, month }, redraw) {
        const run = async () => {
            if (!paused) {
                const sure = await ask('Pausar todos os agentes?', [el('p', {}, month.open.length ? `${plural(month.open.length, 'execução para', 'execuções param')} já, e o que tiver sido provado fica guardado. ` : '', 'Nenhuma execução nova arranca até tirares a pausa.')], 'Pausar todos os agentes', { bad: true });
                if (!sure) return;
            }
            const { unreached = [] } = await save({ paused: !paused });
            await redraw({ quietly: true });
            if (unreached.length) throw new Error(`A pausa está ligada, mas não consegui parar ${plural(unreached.length, 'execução', 'execuções')}. Abre as Execuções e carrega em “Parar”.`);
            announce(paused ? 'Pausa desligada' : 'Agentes em pausa');
        };
        return card('Interruptor geral', el('p', {}, paused ? 'Os agentes estão em pausa: nenhuma execução arranca.' : 'Para tudo o que está a decorrer e impede execuções novas.'),
            el('div', { class: 'actions' }, paused ? button('Tirar a pausa', run, { kind: 'main' }) : button('Pausar todos os agentes', run, { kind: 'bad' })));
    }

    /* ---- what can be changed ------------------------------------------------------ */

    /** A card with fields that are saved together. */
    function form(title, nodes, read, redraw) {
        const send = el('button', { class: 'btn main' }, 'Guardar');
        const done = el('p', { role: 'status' });
        return el('form', { class: 'card', oninput: () => { done.textContent = ''; }, onsubmit: (event) => {
            event.preventDefault();
            busy(send, async () => {
                const { changed } = await save(read());
                if (changed.length) await redraw({ quietly: true });
                else done.textContent = 'Já estava assim.';
                if (changed.length) announce('Definições guardadas');
            });
        } }, el('h2', {}, title), ...nodes, el('div', { class: 'actions' }, send), done);
    }

    function limits({ settings: s, models, efforts, runLimit, month }, redraw) {
        const model = choice(models.map(m => [m.id, m.name]), s.model), effort = choice(efforts.map(e => [e, EFFORTS[e]]), s.effort);
        const amount = (cents, min, max) => { const input = el('input', { type: 'number', min: min / 100, max: max / 100, step: 'any', required: true, inputmode: 'decimal' }); input.value = cents / 100; return input; };
        const amounts = {
            limitBugs: ['Limite ao procurar bugs', amount(s.limitBugs, runLimit.min, runLimit.max)], limitFeatures: ['Limite ao procurar ideias', amount(s.limitFeatures, runLimit.min, runLimit.max)],
            limitBoth: ['Limite ao procurar as duas coisas', amount(s.limitBoth, runLimit.min, runLimit.max)], limitMonth: ['Teto do mês', amount(s.limitMonth, 0, 50000)],
        };
        return form('Modelo e limites', [
            el('p', { class: 'soft' }, `Valores em dólares, a preço de tabela. Além do modelo, cada hora de trabalho custa ${money(8)} e cada 1000 pesquisas na web ${money(1000)}; tudo conta para o limite. A fatura oficial está na Claude Console, e este gasto é separado da subscrição do Claude. Este mês restam ${money(month.left)}.`),
            field('Modelo de partida', model), field('Esforço de partida', effort), ...Object.values(amounts).map(([label, input]) => field(label, input)),
            el('p', { class: 'soft' }, 'Subir um limite pede a password.'),
        ], () => ({ model: model.value, effort: effort.value, ...Object.fromEntries(Object.entries(amounts).map(([name, [, input]]) => [name, Math.round(Number(input.value) * 100)])) }), redraw);
    }

    function research({ settings: s }, redraw) {
        const hosts = el('textarea', { rows: 9, maxlength: 4000, spellcheck: 'false', class: 'code' });
        hosts.value = s.researchHosts;
        return form('Sites que o agente pode consultar', [
            el('p', {}, 'Só ao procurar ideias. Para procurar bugs, o agente só chega ao CubingHQ. O endereço da base de dados não é aceite.'),
            field('Um site por linha', hosts, 'Depois de guardar, carrega em “Atualizar agentes”.'),
        ], () => ({ researchHosts: hosts.value }), redraw);
    }

    function reports({ settings: { visitorReports } }, redraw) {
        const preview = button('Ver o que seria enviado', async () => {
            const { text } = await post('run-context', { mode: 'both', area: 'timer', reports: true });
            await ask('Exemplo para a área do timer', [el('p', {}, 'Os reports dos visitantes estão no fim, já sem emails, telefones, perfis nem endereços.'), el('pre', { tabindex: '0' }, text)], null, { no: 'Fechar' });
        });
        const change = button(visitorReports ? 'Deixar de incluir' : 'Incluir os reports dos visitantes', async () => {
            if (!visitorReports) {
                const sure = await ask('Incluir os reports dos visitantes?', [el('p', {}, 'O texto que os visitantes escreveram em “Comunicar um problema” passa a seguir para a Anthropic em cada execução.'),
                    el('p', {}, 'Liga isto só depois de a política de privacidade o dizer. A limpeza tira emails e telefones, mas o texto livre pode ter dados pessoais que ela não apanha.')], 'Incluir os reports');
                if (!sure) return;
            }
            await save({ visitorReports: !visitorReports });
            await redraw({ quietly: true });
        });
        return card('Reports dos visitantes', el('p', {}, visitorReports ? 'Os reports dos últimos 90 dias seguem para o agente, já limpos.' : 'Os reports não seguem para o agente. As mensagens de contacto nunca seguem.'),
            el('div', { class: 'actions' }, preview, change));
    }

    /* ---- sessions and the log ---------------------------------------------------------- */

    function sessions() {
        return card('Sessões do painel', el('p', {}, 'Deixaste o painel aberto noutro computador? Termina tudo aqui.'),
            el('div', { class: 'actions' }, button('Terminar todas as sessões', async () => {
                const sure = await ask('Terminar todas as sessões?', [el('p', {}, 'Todos os aparelhos saem do painel, incluindo este. Para voltar a entrar é preciso a password.')], 'Terminar todas as sessões', { bad: true });
                if (sure) await leave('sessions-revoke', 'Todas as sessões foram terminadas.');
            }, { kind: 'bad' })));
    }

    const DONE = {
        login: 'Entrada no painel', logout: 'Saída do painel', 'sessions-revoke': 'Todas as sessões terminadas',
        'run-start': 'Execução lançada', 'run-stop': 'Execução parada', 'run-sync': 'Execução recolhida', 'run-budget': 'Limite de uma execução aumentado',
        'finding-update': 'Bug alterado', 'finding-create': 'Bug registado', 'idea-update': 'Ideia alterada', 'idea-create': 'Ideia registada',
        'settings-save': 'Definições alteradas', 'agents-setup': 'Agentes configurados',
    };
    const FAILED = {
        wrong_password: 'Entrada recusada: password errada',
        wrong_code: 'Entrada recusada: código errado',   // from before the panel had a password
        locked: 'Entrada bloqueada durante 15 minutos: 5 tentativas erradas',
    };

    function activity() {
        const list = el('ol', { class: 'log' });
        const state = el('p', { role: 'status' });
        const more = el('button', { type: 'button', class: 'btn', onclick: load }, 'Mostrar mais');
        const stillHere = here();
        let before = null;
        async function load() {
            state.textContent = 'A carregar…';
            more.hidden = true;
            try {
                const page = await api('audit', { query: before && { before } });
                if (!stillHere()) return;
                list.append(...page.entries.map(line));
                before = page.next;
                state.textContent = list.children.length ? '' : 'Ainda não há atividade registada.';
                more.textContent = 'Mostrar mais';
                more.hidden = !before;
            } catch (err) {
                if (!stillHere() || sessionOver(err)) return;
                state.textContent = err.message;
                more.textContent = 'Tentar outra vez';
                more.hidden = false;
            }
        }
        load();
        return card('Registo de atividade', list, state, more);
    }

    function line(entry) {
        const bad = Object.hasOwn(FAILED, entry.result);
        const what = bad ? FAILED[entry.result] : Object.hasOwn(DONE, entry.action) ? DONE[entry.action] : `${entry.action}: ${entry.result}`;
        return el('li', {},
            el('span', { class: bad && 'is-bad' }, what),
            el('span', { class: 'soft' }, when(entry.at)),
            el('span', { class: 'who soft' }, [entry.uid, entry.target].filter(Boolean).join(' · ')));
    }
})();
