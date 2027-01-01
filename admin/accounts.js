/* ============================================================
   Admin panel — who has an account
   ------------------------------------------------------------
   The server sends no addresses, pictures or ids (_accounts.js), so what
   is here is all there is: looking and choosing happen in the page.
   ============================================================ */
(function () {
    'use strict';

    const { el, api, page, screens, button, card, chip, field, choice, when, ago, plural, day, number, daily, figure } = window.Panel;

    const SHOW = {
        all: ['Todas', () => true],
        wca: ['Com a WCA', a => a.wca],
        plain: ['Sem a WCA', a => !a.wca],
        unconfirmed: ['Email por confirmar', a => !a.confirmed],
        unnamed: ['Sem nome escolhido', a => !a.name],
    };
    const AT_ONCE = 30;

    // “José” is found by “jose”.
    const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

    function row(a) {
        const facts = [
            a.created ? ['Criada a ', when(a.created, day)] : ['Sem data de criação'],
            a.entered && ['última entrada a ', when(a.entered, day)],
            a.by === 'wca' ? ['criada com a WCA'] : a.wca && ['WCA ligada'],
        ].filter(Boolean);
        return el('li', { class: 'row' }, el('span', { class: `row-title ${a.name ? '' : 'soft'}`.trim() }, a.name || 'Sem nome escolhido'),
            a.confirmed ? el('span') : chip('Email por confirmar', 'wait'),
            el('span', { class: 'row-facts' }, ...facts.flatMap((fact, i) => (i ? [' · ', ...fact] : fact))));
    }

    // Kept while the page is open, so that going back finds the list as it was.
    const filters = { q: '', show: 'all' };

    screens.contas = () => {
        page('Contas', () => api('accounts'), (data) => {
            const all = data.accounts, count = (test) => all.filter(test).length;
            const fresh = data.created.reduce((a, b) => a + b, 0), unconfirmed = count(SHOW.unconfirmed[1]), wca = count(SHOW.wca[1]);
            const said = el('p', { class: 'soft', 'aria-live': 'polite' }), list = el('div');
            let next;
            const more = el('div', { class: 'actions' }, button('Mostrar mais', () => next()));

            function draw() {
                const wanted = plain(filters.q.trim());
                const rows = all.filter(a => SHOW[filters.show][1](a) && (!wanted || (a.name && plain(a.name).includes(wanted))));
                let drawn = 0;
                const ul = el('ul', { class: 'rows' });
                next = () => { ul.append(...rows.slice(drawn, drawn += AT_ONCE).map(row)); more.hidden = drawn >= rows.length; };
                next();
                said.textContent = plural(rows.length, 'conta', 'contas');
                list.replaceChildren(card(null, rows.length ? ul : el('p', {}, all.length ? 'Nenhuma conta com estes filtros.' : 'Ainda não há contas.')));
            }
            draw();

            const search = el('input', { type: 'search', maxlength: 40, autocomplete: 'off', value: filters.q, oninput: () => { filters.q = search.value; draw(); } });
            const pick = choice(Object.entries(SHOW).map(([value, [text]]) => [value, text]), filters.show, { onchange: () => { filters.show = pick.value; draw(); } });
            return [
                data.partial && el('p', { class: 'notice' }, `Há mais contas do que cabem aqui: a lista e os números só contam ${number.format(all.length)}.`),
                el('div', { class: 'figures' },
                    figure({ label: 'Contas', picture: 'users', value: all.length, note: 'que existem agora' }),
                    figure({ label: `Últimos ${data.dates.length} dias`, picture: 'plus', value: fresh, note: `contas novas, ${number.format(data.before)} nos ${data.dates.length} dias antes` }),
                    figure({ label: 'Com a WCA', picture: 'check', value: wca, note: `${number.format(all.length - wca)} sem a WCA` }),
                    figure({ label: 'Por confirmar', picture: 'warning', value: unconfirmed, note: 'não confirmaram o email' })),
                daily({ title: 'Contas novas', note: 'Por dia, sem as que já foram apagadas', dates: data.dates, kind: 'columns', series: [{ name: 'Contas novas', values: data.created }] }),
                el('div', { class: 'filters is-open', role: 'search' }, field('Procurar por nome', search), field('Mostrar', pick)),
                said, list, more,
                card('O que não está aqui', el('p', {}, 'O email, a password, a fotografia, o WCA ID, os amigos e os tempos de cada pessoa ficam no servidor. Os agentes também não recebem esta lista.'),
                    el('p', {}, 'Quem não escolheu um nome ao criar a conta ficou com o início do email como nome, por isso aparece como “Sem nome escolhido”.'),
                    el('p', {}, 'A última entrada é a última vez que a pessoa escreveu a password. Uma sessão dura 30 dias, por isso pode ser mais antiga do que a última visita.')),
                el('p', { class: 'soft' }, `Lido ${ago(data.at)}.`),
            ];
        });
    };
})();
