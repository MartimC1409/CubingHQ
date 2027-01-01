/* ============================================================
   Admin panel — bugs and ideas: the lists, one of them, one by hand
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, announce, page, lead, screens, ask, button, busy, link, outside, card, chip, bullets, facts, field, choice, longer, when, plural, day, go, here, sessionOver, problem } = window.Panel;

    const SEVERITIES = { critical: 'Crítico', high: 'Alto', medium: 'Médio', low: 'Baixo' };
    const CATEGORIES = {
        functional: 'Funcionamento', data: 'Dados', security: 'Segurança', privacy: 'Privacidade', accessibility: 'Acessibilidade',
        i18n: 'Traduções', performance: 'Desempenho', visual: 'Aspeto', seo: 'Motores de busca', content: 'Conteúdo',
    };
    const BUG = { new: 'Novo', confirmed: 'Confirmado', in_progress: 'Em correção', in_review: 'Em revisão', resolved: 'Corrigido', wont_fix: 'Não vai ser corrigido', not_a_bug: 'Não é um bug', duplicate: 'Repetido' };
    const IDEA = { new: 'Nova', approved: 'Aprovada', in_progress: 'Em curso', in_review: 'Em revisão', shipped: 'Feita', later: 'Mais tarde', rejected: 'Rejeitada' };
    const STATES = { bug: BUG, idea: IDEA };
    const SCORES = { impact: 'Impacto', reach: 'Alcance', confidence: 'Confiança', effort: 'Esforço' };
    const ADDRESS = { bug: 'bugs', idea: 'ideias' };
    const EFFORTS = { S: 'Pequeno', M: 'Médio', L: 'Grande' };

    const number = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 });
    const severityChip = (severity) => chip(SEVERITIES[severity], severity === 'critical' || severity === 'high' ? 'bad' : '');
    const scores = (score) => Object.entries(SCORES).map(([name, label]) => `${label.toLowerCase()} ${score[name]}`).join(', ');

    function row(kind, item) {
        const said = kind === 'bug'
            ? [CATEGORIES[item.category], BUG[item.status], `visto a ${day.format(item.lastSeen)}`, item.times > 1 && `${item.times} vezes`]
            : [`prioridade ${number.format(item.priority)}`, scores(item.score)];
        return el('li', { 'data-id': item.id }, link(`${ADDRESS[kind]}/${item.id}`, { class: 'row' },
            el('span', { class: 'row-title' }, item.title),
            kind === 'bug' ? severityChip(item.severity) : chip(IDEA[item.status]),
            el('span', { class: 'row-facts' }, item.returned && el('strong', {}, 'Regressou · '), item.visibility === 'private' && el('strong', {}, 'Privado · '), said.filter(Boolean).join(' · '))));
    }
    const itemRows = (kind, items) => el('ul', { class: 'rows' }, ...items.map(item => row(kind, item)));
    Object.assign(window.Panel, { itemRows });

    const post = (kind, body) => api(kind === 'bug' ? 'finding-update' : 'idea-update', { method: 'POST', body });

    /* ---- the list of bugs -------------------------------------------------- */

    // Kept while the page is open, so that going back finds the list as it was.
    const filters = { status: 'open', severity: '', area: '', category: '', q: '' };

    function bugs() {
        const results = el('div', { 'aria-live': 'polite' });
        page('Bugs', () => api('findings', { query: filters }), (first) => {
            const stillHere = here();
            let asked = 0;
            async function refresh() {
                const mine = ++asked;
                results.setAttribute('aria-busy', 'true');
                try {
                    const data = await api('findings', { query: filters });
                    if (mine === asked && stillHere()) draw(data);
                } catch (err) {
                    if (mine !== asked || !stillHere() || sessionOver(err)) return;
                    results.replaceChildren(problem(err), button('Tentar outra vez', refresh));
                } finally { results.removeAttribute('aria-busy'); }
            }
            function draw(data) {
                const rows = el('div', { class: 'card' }, itemRows('bug', data.rows));
                let next = data.next;
                const more = button('Mostrar mais', async () => {
                    const page = await api('findings', { query: { ...filters, from: next } });
                    rows.append(itemRows('bug', page.rows));
                    next = page.next;
                    more.hidden = !next;
                }, { hidden: !next });
                const filtered = filters.severity || filters.area || filters.category || filters.q;
                const known = Object.keys(data.tally).length > 0;
                results.replaceChildren(el('p', { class: 'soft' }, plural(data.total, 'bug', 'bugs')), data.total ? rows : card(null,
                    el('p', {}, filtered ? 'Nenhum bug com estes filtros.' : known ? 'Não há bugs neste estado.' : 'Ainda não há bugs. Lança um agente para os procurar, ou regista um que tenhas visto.'),
                    !filtered && !known && el('div', { class: 'actions' }, link('lancar/bugs', { class: 'btn main' }, 'Procurar bugs'))), more);
            }
            const pick = (name, label, options) => field(label, choice(options, filters[name], { onchange: (e) => { filters[name] = e.target.value; refresh(); } }));
            let typing;
            const search = el('input', { type: 'search', maxlength: 100, value: filters.q, oninput: () => { clearTimeout(typing); typing = setTimeout(() => { filters.q = search.value; refresh(); }, 300); } });
            draw(first);
            lead(first.toFix > 0 && link('lancar/construtor/bugs', { class: 'btn main' }, icon('play'), 'Corrigir todos', longer(` (${first.toFix})`)),
                link('novo-bug', { class: `btn ${first.toFix ? '' : 'main'}`.trim() }, icon('plus'), 'Registar', longer(' um bug')));
            // On a phone only the search is at hand; the others are a touch away.
            const box = el('div', { class: 'filters', role: 'search' },
                el('div', { class: 'filters-first' }, field('Procurar', search), el('button', { type: 'button', class: 'btn filters-more', 'aria-expanded': 'false', onclick: (event) => event.currentTarget.setAttribute('aria-expanded', String(box.classList.toggle('is-open'))) }, icon('filter'), 'Filtros')),
                pick('status', 'Estado', [['open', 'Por resolver'], ['', 'Todos'], ...Object.entries(BUG)]),
                pick('severity', 'Gravidade', [['', 'Todas'], ...Object.entries(SEVERITIES)]),
                pick('area', 'Área', [['', 'Todas'], ...first.areas.map(a => [a.id, a.name])]),
                pick('category', 'Categoria', [['', 'Todas'], ...Object.entries(CATEGORIES)]));
            return [box, results];
        });
    }

    /* ---- the board of ideas ---------------------------------------------------- */

    const COLUMNS = [['new', 'Novas', ['new']], ['approved', 'Aprovadas', ['approved']], [null, 'Em curso', ['in_progress', 'in_review']], ['later', 'Mais tarde', ['later']], ['shipped', 'Feitas', ['shipped']], ['rejected', 'Rejeitadas', ['rejected']]];

    function ideas() {
        const redraw = page('Ideias', async () => {
            const rows = [];
            for (let from = 0; from != null;) {
                const data = await api('ideas', { query: { from } });
                rows.push(...data.rows);
                from = data.next;
            }
            return rows;
        }, (rows) => {
            lead(link('nova-ideia', { class: 'btn main' }, icon('plus'), 'Registar', longer(' uma ideia')));
            if (!rows.length) {
                return [card(null, el('p', {}, 'Ainda não há ideias. Lança um agente para as procurar, ou regista uma tua.'),
                    el('div', { class: 'actions' }, link('lancar/ideias', { class: 'btn main' }, 'Procurar ideias')))];
            }
            const board = el('div', { class: 'board' }, ...COLUMNS.map(([target, title, states]) => {
                const mine = rows.filter(item => states.includes(item.status));
                const column = el('section', { class: `card column ${mine.length ? '' : 'is-empty'}`.trim() }, el('h2', {}, `${title} (${mine.length})`), mine.length ? itemRows('idea', mine) : el('p', { class: 'soft' }, 'Nenhuma'));
                if (target) accept(column, target);
                return column;
            }));
            for (const li of board.querySelectorAll('li')) {
                li.draggable = true;
                li.addEventListener('dragstart', (event) => event.dataTransfer.setData('text/x-chq-idea', li.dataset.id));
            }
            function accept(column, status) {
                const ours = (event) => event.dataTransfer.types.includes('text/x-chq-idea');
                column.addEventListener('dragover', (event) => { if (ours(event)) { event.preventDefault(); column.classList.add('is-over'); } });
                column.addEventListener('dragleave', (event) => { if (!column.contains(event.relatedTarget)) column.classList.remove('is-over'); });
                column.addEventListener('drop', async (event) => {
                    column.classList.remove('is-over');
                    if (!ours(event)) return;
                    event.preventDefault();
                    const id = event.dataTransfer.getData('text/x-chq-idea');
                    const item = rows.find(x => x.id === id);
                    if (!item || item.status === status) return;
                    try { if (await setIdea(item, status)) await redraw({ quietly: true }); } catch (err) { if (!sessionOver(err)) board.before(problem(err)); }
                });
            }
            return [board];
        });
    }

    /** Changes the state of an idea, asking why when it is turned down. @returns whether it was done */
    async function setIdea(item, status) {
        const send = (more) => post('idea', { id: item.id, status, ...more });
        if (status !== 'rejected') { await send(); announce(`Ideia passada para: ${IDEA[status].toLowerCase()}`); return true; }
        const reason = el('textarea', { rows: 3, maxlength: 2000, required: true });
        return ask('Rejeitar esta ideia?', [el('p', {}, item.title), field('Motivo', reason, 'Segue para o agente nas próximas execuções, para não a voltar a propor.')],
            'Rejeitar esta ideia', { submit: () => send({ reason: reason.value }) });
    }

    /* ---- one of them --------------------------------------------------------------- */

    const part = (title, ...content) => [el('h3', {}, title), ...content];
    const text = (title, value) => (value ? part(title, el('p', { class: 'text' }, value)) : []);
    const list = (title, items, tag) => (items && items.length ? part(title, bullets(items, tag)) : []);
    /** One card for the parts that have something to say, or none at all. */
    const together = (title, ...parts) => parts.flat().length > 0 && card(title, ...parts.flat());
    const github = (item, path, line) => outside(`https://github.com/MartimC1409/CubingHQ/blob/${item.commit || 'main'}/${path.split('/').map(encodeURIComponent).join('/')}${line ? `#L${line}` : ''}`, line ? `${path}:${line}` : path);

    function log(kind, item) {
        const names = STATES[kind];
        const say = {
            found: () => 'Encontrado numa execução', created: () => 'Registado à mão', seen: () => 'Visto outra vez numa execução', returned: () => 'Voltou a aparecer depois de corrigido',
            status: (l) => `Passou de “${names[l.from]}” para “${names[l.to]}”${l.reason ? `: ${l.reason}` : ''}`,
            severity: (l) => `Gravidade mudada de “${SEVERITIES[l.from]}” para “${SEVERITIES[l.to]}”`, note: (l) => l.text,
        };
        return card('Histórico', el('ol', { class: 'log' }, ...Object.entries(item.log || {}).sort(([a], [b]) => (a < b ? 1 : -1)).map(([id, l]) => el('li', {},
            el('span', { class: 'text' }, l.what === 'note' && el('strong', {}, 'Nota: '), say[l.what](l)), el('span', { class: 'soft' }, when(Number(id.split('-')[0]))),
            l.run && link(`execucoes/${l.run}`, {}, 'Ver a execução')))));
    }

    function noteForm(kind, item, redraw) {
        const note = el('textarea', { rows: 3, maxlength: 2000, required: true });
        const save = el('button', { class: 'btn' }, 'Guardar nota');
        return el('form', { class: 'card', onsubmit: (event) => {
            event.preventDefault();
            busy(save, async () => { await post(kind, { id: item.id, note: note.value }); announce('Nota guardada'); await redraw({ quietly: true }); });
        } }, field('Acrescentar uma nota', note), el('div', { class: 'actions' }, save));
    }

    function proofs(item, files) {
        if (!item.evidence || !item.evidence.length) return null;
        const base = (path) => path.slice(path.lastIndexOf('/') + 1);
        const kept = new Set(files);
        const { fileUrl, fileLink } = window.Panel;
        return card('Provas', el('ul', { class: 'proofs' }, ...item.evidence.map((e) => {
            const there = kept.has(e.file);
            const picture = there && e.type === 'screenshot';
            const open = () => ask(e.note || base(e.file), [el('img', { src: fileUrl(item.run, e.file), alt: e.note || 'Captura de ecrã' })], null, { no: 'Fechar' });
            return el('li', {},
                picture && el('button', { type: 'button', class: 'shot', onclick: open, 'aria-label': `Ampliar: ${e.note || base(e.file)}` }, el('img', { src: fileUrl(item.run, e.file), alt: '', loading: 'lazy' })),
                e.note && el('p', { class: 'text' }, e.note),
                there ? fileLink(item.run, e.file) : el('span', { class: 'soft' }, `${e.file} (já não está disponível)`));
        })));
    }

    async function pickTwin(item) {
        const original = el('select', { required: true });
        async function find(q) {
            const { rows } = await api('findings', { query: { q } });
            const others = rows.filter(b => b.id !== item.id && b.status !== 'duplicate');
            original.replaceChildren(el('option', { value: '' }, others.length ? 'Escolhe um bug' : 'Nenhum bug encontrado'), ...others.map(b => el('option', { value: b.id }, b.title)));
        }
        await find('');
        const search = el('input', { type: 'search', maxlength: 100, onchange: () => busy(search, () => find(search.value)) });
        return ask('De que bug é repetido?', [field('Procurar pelo título', search), field('Bug original', original)], 'Marcar como repetido',
            { submit: () => post('bug', { id: item.id, status: 'duplicate', duplicateOf: original.value }) });
    }

    /** What an agent can do about it, or is doing. */
    function work(kind, item) {
        const proposal = item.change && link(`alteracoes/${item.change}`, { class: 'btn' }, 'Ver a proposta');
        if (item.status === 'in_progress') return el('div', { class: 'card' }, el('p', {}, item.change ? 'Há uma proposta de um agente para isto. Vê-a e decide.' : 'Um agente está a tratar disto. Quando acabar, recebes a proposta em Alterações.'), el('div', { class: 'actions' }, proposal, link('agentes', { class: 'btn' }, 'Ver os agentes')));
        if (item.status === 'in_review') return el('div', { class: 'card' }, el('p', {}, 'Já há um pull request aberto com isto.'), el('div', { class: 'actions' }, proposal));
        const can = { bug: ['new', 'confirmed'], idea: ['new', 'approved', 'later'] }[kind].includes(item.status);
        if (!can && !proposal) return null;
        return el('div', { class: 'actions' }, can && link(`lancar/construtor/${kind}/${item.id}`, { class: 'btn main' }, icon('play'), kind === 'bug' ? 'Corrigir com um agente' : 'Fazer com um agente'), proposal);
    }

    function bug(id) {
        const redraw = page('Bug', () => api('finding', { query: { id } }), ({ item, files, areaName }, rename) => {
            rename(item.title);
            const set = (status, label, props) => item.status !== status && button(label, async () => {
                await post('bug', { id, status });
                announce(`Bug passado para: ${BUG[status].toLowerCase()}`);
                await redraw({ quietly: true });
            }, props);
            const open = ['new', 'confirmed', 'in_progress', 'in_review'].includes(item.status);
            const severity = choice(Object.entries(SEVERITIES), item.severity, { onchange: () => busy(severity, async () => { await post('bug', { id, severity: severity.value }); announce('Gravidade guardada'); await redraw({ quietly: true }); }) });
            return [
                item.visibility === 'private' && el('p', { class: 'notice' }, 'Privado: não partilhar publicamente antes de estar corrigido.'),
                item.returned && el('p', { class: 'notice' }, 'Regressou: já esteve corrigido e voltou a aparecer.'),
                facts([['Gravidade', severityChip(item.severity)], ['Estado', chip(BUG[item.status])], ['Repetido de', item.duplicateOf && link(`bugs/${item.duplicateOf}`, {}, item.duplicateOf)],
                    ['Área', areaName], ['Categoria', CATEGORIES[item.category]], ['Visto', plural(item.times, 'vez', 'vezes')], ['Última vez', when(item.lastSeen)], ['Trabalho para corrigir', EFFORTS[item.effort]]]),
                work('bug', item),
                el('div', { class: 'actions' }, open && item.status === 'new' && set('confirmed', 'Confirmar'), open && set('resolved', 'Já está corrigido'), open && set('not_a_bug', 'Não é um bug'), open && set('wont_fix', 'Não vou corrigir'),
                    open && button('Repetido de…', async () => { if (await pickTwin(item)) await redraw({ quietly: true }); }), !open && set('new', 'Reabrir')),
                together('O problema', text('O que acontece', item.actual), text('O que devia acontecer', item.expected), list('Como repetir', item.steps, 'ol'),
                    text('Impacto em quem usa o site', item.userImpact), text('Onde foi testado', item.environment)),
                proofs(item, files),
                together('Causa e correção', text('Causa', item.rootCause), list('Ficheiros', (item.locations || []).map(l => github(item, l.path, l.line))),
                    text('Como corrigir', item.suggestedFix), text('Teste para não voltar', item.regressionTest)),
                card(null, field('Mudar a gravidade', severity)),
                noteForm('bug', item, redraw), log('bug', item),
            ];
        });
    }

    function idea(id) {
        const redraw = page('Ideia', () => api('idea', { query: { id } }), ({ item, areaName }, rename) => {
            rename(item.title);
            const set = (status, label, props) => item.status !== status && button(label, async () => { if (await setIdea(item, status)) await redraw({ quietly: true }); }, props);
            const working = item.status === 'in_progress' || item.status === 'in_review';
            return [
                facts([['Estado', chip(IDEA[item.status])], ['Motivo', item.reason], ['Prioridade', number.format(item.priority)], ...Object.entries(SCORES).map(([name, label]) => [label, `${item.score[name]} de 5`]), ['Área', areaName], ['Proposta', plural(item.times, 'vez', 'vezes')]]),
                el('p', { class: 'soft' }, 'Prioridade é impacto × alcance × confiança ÷ esforço.'),
                work('idea', item),
                !working && el('div', { class: 'actions' }, set('approved', 'Aprovar'), set('later', 'Mais tarde'), set('rejected', 'Rejeitar'), set('shipped', 'Já está feita'), item.status !== 'new' && set('new', 'Voltar a nova')),
                together('A ideia', text('Problema', item.problem), text('Proposta', item.proposal), text('Para quem', item.audience), text('O que já existe', item.existing)),
                item.evidence && item.evidence.length > 0 && card('Em que se baseia', el('ul', { class: 'bullets' }, ...item.evidence.map(e => el('li', {},
                    `${{ report: 'Visitantes', code: 'Código', web: 'Web' }[e.source]}: `, e.ref && (e.source === 'web' ? outside(e.ref) : el('span', {}, e.ref)), e.note && el('p', { class: 'text' }, e.note))))),
                together('Como fazer', list('Primeira versão', item.mvp), list('Depois', item.later), list('Está pronto quando', item.acceptance), list('Riscos', item.risks),
                    text('Privacidade', item.privacy), list('Ficheiros', (item.files || []).map(path => github(item, path)))),
                noteForm('idea', item, redraw), log('idea', item),
            ];
        });
    }

    /* ---- by hand ----------------------------------------------------------------------- */

    /** @param build  (areas) → {nodes, read}: the fields, and what they say */
    function byHand(kind, title, label, build) {
        page(title, () => api(kind === 'bug' ? 'findings' : 'ideas'), ({ areas }) => {
            const { nodes, read } = build(areas.map(a => [a.id, a.name]));
            const save = el('button', { class: 'btn main' }, label);
            return [el('form', { class: 'card form', onsubmit: (event) => {
                event.preventDefault();
                busy(save, async () => { const { id } = await post(kind, { create: read() }); go(`${ADDRESS[kind]}/${id}`); });
            } }, ...nodes, el('div', { class: 'actions' }, save, link(ADDRESS[kind], { class: 'btn' }, 'Cancelar')))];
        });
    }
    const words = (max, props) => el('textarea', { rows: 4, maxlength: max, ...props });

    screens['novo-bug'] = () => byHand('bug', 'Registar um bug', 'Guardar bug', (areas) => {
        const c = {
            title: el('input', { type: 'text', maxlength: 200, required: true }), severity: choice(Object.entries(SEVERITIES), 'medium'),
            category: choice(Object.entries(CATEGORIES), 'functional'), area: choice(areas), actual: words(4000, { required: true }), steps: words(4000),
        };
        return {
            nodes: [field('Título', c.title), field('O que acontece', c.actual), field('Como repetir (opcional)', c.steps, 'Um passo por linha.'), field('Gravidade', c.severity), field('Categoria', c.category), field('Área', c.area)],
            read: () => Object.fromEntries(Object.entries(c).map(([name, control]) => [name, control.value])),
        };
    });
    screens['nova-ideia'] = () => byHand('idea', 'Registar uma ideia', 'Guardar ideia', (areas) => {
        const c = { title: el('input', { type: 'text', maxlength: 200, required: true }), area: choice(areas), problem: words(4000, { required: true }), proposal: words(4000, { required: true }) };
        const hints = { impact: 'Quanto melhora a vida de quem a usa.', reach: 'Que parte dos visitantes a usaria.', confidence: 'Quão certo estás disto.', effort: '1 são horas, 5 são várias semanas.' };
        const score = Object.fromEntries(Object.keys(SCORES).map(name => [name, choice([1, 2, 3, 4, 5].map(n => [String(n), String(n)]), '3')]));
        return {
            nodes: [field('Título', c.title), field('Problema que resolve', c.problem), field('Proposta', c.proposal), field('Área', c.area), ...Object.entries(SCORES).map(([name, label]) => field(`${label}, de 1 a 5`, score[name], hints[name]))],
            read: () => ({ ...Object.fromEntries(Object.entries(c).map(([name, control]) => [name, control.value])), score: Object.fromEntries(Object.entries(score).map(([name, control]) => [name, Number(control.value)])) }),
        };
    });

    screens.bugs = (id) => (id ? bug(id) : bugs());
    screens.ideias = (id) => (id ? idea(id) : ideas());
})();
