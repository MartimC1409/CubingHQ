/* ============================================================
   Admin panel — settings, connections and the activity log
   ============================================================ */
(function () {
    'use strict';

    const { el, api, announce, page, screens, ask, button, card, chip, wide, copyable, outside, when, plural, withPassword, leave, pulse, sessionOver, here } = window.Panel;

    const save = (change) => withPassword(() => api('settings-save', { method: 'POST', body: { change } }));

    screens.definicoes = () => {
        const redraw = page('Definições', () => api('settings'), (data) => [
            wide(connection(data), toGithub(data)), wide(theSwitch(data, redraw), sessions()), reports(data, redraw), activity(),
        ]);
    };

    /* ---- the connection to Claude ------------------------------------------ */

    const STATES = { ok: ['Configurado', 'good'], missing: ['Em falta', 'bad'], invalid: ['Valor errado', 'bad'] };
    const HOLDS = { SCOUT_URL: 'o endereço da tarefa', SCOUT_TOKEN: 'o token da tarefa', GITHUB_ADMIN_TOKEN: 'o token do GitHub' };
    const site = (address, label) => outside(address, label || address.replace('https://', ''));
    const step = (title, words, value) => el('li', {}, el('h3', {}, title), el('p', {}, ...words), value && copyable(value));
    const states = (connections, names) => el('ul', { class: 'plain' }, ...names.map(name => el('li', {}, `${name}, ${HOLDS[name]} `, chip(...STATES[connections[name]]))));

    function connection({ connections, prompt }) {
        const names = ['SCOUT_URL', 'SCOUT_TOKEN'];
        const ready = names.every(name => connections[name] === 'ok');
        const steps = el('ol', { class: 'steps' },
            step('Cria o ambiente', ['Em ', site('https://claude.ai/code'), ', no seletor de ambientes, cria um só para os agentes, com o nome CubingHQ Scout. Em “Network access” escolhe “Limited”, deixa “Allow package managers” ligado e põe estes dois endereços em “Allowed domains”. O da base de dados não pode lá estar.'], 'www.thecubinghq.com\nthecubinghq.com'),
            step('Cria a tarefa', ['Em ', site('https://claude.ai/code/routines'), ', cria uma tarefa com o nome CubingHQ Scout, o repositório MartimC1409/CubingHQ, o ambiente que acabaste de criar e o modelo que quiseres. Não lhe dês horário. Em “Connectors” retira todos. Nas instruções cola este texto, e volta a colá-lo se ele mudar aqui:'], prompt),
            step('Liga a tarefa ao painel', ['Abre a tarefa, carrega em “Edit” e junta um acionador (“Trigger”) do tipo API. Copia o endereço e carrega em “Generate token”: o token só aparece uma vez. Na Vercel, em Settings, Environment Variables, só no ambiente Production, guarda o endereço com o nome SCOUT_URL e o token com o nome SCOUT_TOKEN. Depois publica de novo.']),
            step('Confirma que nada é cobrado à parte', ['Em ', site('https://claude.ai/settings/usage'), ', confirma que os créditos de utilização extra estão desligados. Com eles desligados, quando o plano chega ao limite os agentes não arrancam ou param, em vez de gastar dinheiro.']));
        const guide = el('details', { open: !ready }, el('summary', {}, 'Como ligar os agentes'), steps);
        return card('Ligação ao Claude',
            el('p', {}, 'Os agentes correm na tua subscrição do Claude e contam para os limites do teu plano. Não usam créditos da API.'),
            states(connections, names),
            el('p', { class: 'soft' }, 'Os valores nunca aparecem aqui. O modelo, a rede e as conversas dos agentes gerem-se no Claude.'), guide);
    }

    /* ---- the connection to GitHub ------------------------------------------ */

    // GitHub's own form, with everything but the repository already chosen.
    const TOKEN_FORM = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
        name: 'CubingHQ painel', description: 'Pull requests e merge a partir do painel', expires_in: '90',
        contents: 'write', pull_requests: 'write', actions: 'read', statuses: 'read', deployments: 'read',
    })}`;

    function toGithub({ connections, github: { problem, expires } }) {
        const ready = connections.GITHUB_ADMIN_TOKEN === 'ok' && !problem;
        const steps = el('ol', { class: 'steps' },
            step('Cria o token', ['Abre ', site(TOKEN_FORM, 'este formulário do GitHub'), ', que já vai preenchido. Em “Repository access” escolhe “Only select repositories” e depois só o CubingHQ. No fim carrega em “Generate token”. O token só aparece uma vez.']),
            step('Guarda-o na Vercel', ['No projeto, em Settings, Environment Variables, cria a variável GITHUB_ADMIN_TOKEN com esse valor, só no ambiente Production. Não o coles em mais lado nenhum, nem numa conversa.']),
            step('Publica de novo', ['Em Deployments, abre o menu da última publicação e carrega em “Redeploy”. Depois volta aqui: deve dizer Configurado.']));
        return card('Ligação ao GitHub',
            el('p', {}, 'Serve para abrir pull requests e fazer o merge a partir do painel. Quem escreve no GitHub é o painel, quando tu aprovas. Os agentes nunca recebem este token.'),
            states(connections, ['GITHUB_ADMIN_TOKEN']),
            problem && el('p', { class: 'problem' }, problem),
            expires && el('p', {}, 'O token acaba a ', when(expires), '. Antes disso cria outro da mesma maneira.'),
            el('details', { open: !ready }, el('summary', {}, 'Como ligar o GitHub'), steps));
    }

    /* ---- what can be changed --------------------------------------------------- */

    function theSwitch({ settings: { paused }, open }, redraw) {
        const run = async () => {
            if (!paused) {
                const sure = await ask('Pausar os agentes?', [el('p', {}, open ? `${plural(open, 'execução acaba', 'execuções acabam')} já, e o que tiver sido guardado fica. ` : '', 'Nenhuma execução nova arranca até tirares a pausa.')], 'Pausar os agentes', { bad: true });
                if (!sure) return;
            }
            const { unreached } = await save({ paused: !paused });
            pulse();
            await redraw({ quietly: true });
            if (unreached.length) throw new Error(`A pausa está ligada, mas não consegui parar ${plural(unreached.length, 'execução', 'execuções')}. Abre as Execuções e carrega em “Parar”.`);
            announce(paused ? 'Pausa desligada' : 'Agentes em pausa');
        };
        return card('Interruptor geral', el('p', {}, paused ? 'Os agentes estão em pausa: nenhum arranca.' : 'Dá por terminado o que está a decorrer e impede que comece mais alguma coisa.'),
            el('div', { class: 'actions' }, paused ? button('Tirar a pausa', run, { kind: 'main' }) : button('Pausar os agentes', run, { kind: 'bad' })));
    }

    function reports({ settings: { visitorReports } }, redraw) {
        const preview = button('Ver o que seria enviado', async () => {
            const { text } = await api('run-context', { method: 'POST', body: { agent: 'bugs', area: 'timer', reports: true } });
            await ask('Exemplo para a área do timer', [el('p', {}, 'Os reports dos visitantes estão no fim, já sem emails, telefones, perfis nem endereços.'), el('pre', { tabindex: '0' }, text)], null, { no: 'Fechar' });
        });
        const change = button(visitorReports ? 'Deixar de incluir' : 'Incluir os reports dos visitantes', async () => {
            if (!visitorReports) {
                const sure = await ask('Incluir os reports dos visitantes?', [el('p', {}, 'O texto que os visitantes escreveram em “Comunicar um problema” passa a seguir para o Claude em cada execução.'),
                    el('p', {}, 'Liga isto só depois de a política de privacidade o dizer. A limpeza tira emails e telefones, mas o texto livre pode ter dados pessoais que ela não apanha.')], 'Incluir os reports');
                if (!sure) return;
            }
            await save({ visitorReports: !visitorReports });
            await redraw({ quietly: true });
        });
        return card('Reports dos visitantes', el('p', {}, visitorReports ? 'Os reports dos últimos 90 dias seguem para os agentes que procuram, já limpos.' : 'Os reports não seguem para os agentes. As mensagens de contacto nunca seguem.'),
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
        'run-start': 'Agente lançado', 'run-stop': 'Agente parado', 'agent-save': 'Agente guardado', 'agent-remove': 'Agente apagado',
        'change-approve': 'Proposta aprovada', 'change-reject': 'Proposta rejeitada', 'change-redo': 'Proposta pedida outra vez',
        'pull-merge': 'Merge feito', 'pull-update': 'Pull request atualizado', 'pulls-mend': 'Pull requests postos em dia', 'pull-close': 'Pull request fechado', 'pull-recheck': 'Publicação verificada', 'pull-revert': 'Pedido para desfazer',
        'visitors-done': 'Mensagem de visitante tratada',
        'finding-update': 'Bug alterado', 'finding-create': 'Bug registado', 'idea-update': 'Ideia alterada', 'idea-create': 'Ideia registada',
        'settings-save': 'Definições alteradas',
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
