/* ============================================================
   Admin panel — what Google says: AdSense and Search Console
   ------------------------------------------------------------
   Also where the owner lands when coming back from signing in with
   Google: what Google put in the address is taken out of it at once, and
   handed to the server when this screen opens.
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, announce, page, lead, screens, here, sessionOver, problem, link, outside, card, chip, parts, when, ago, plural, number, daily, figure } = window.Panel;

    const back = new URLSearchParams(location.search);
    let arrival = back.has('state') ? { code: back.get('code'), state: back.get('state'), refused: back.get('error') } : null;
    if (arrival) history.replaceState(null, '', `${location.pathname}#estatisticas`);

    const percent = new Intl.NumberFormat('pt-PT', { style: 'percent', maximumFractionDigits: 1 });
    const place = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const cents = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 });
    const dayOf = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const dayName = (date) => dayOf.format(new Date(`${date}T12:00:00Z`)).replace('.', '');
    const shareOf = (value) => (value == null ? '—' : percent.format(value));

    /** How a number compares with the same number of days before. */
    function against(now, before, days) {
        if (!before) return now ? `nada nos ${days} dias antes` : `igual aos ${days} dias antes`;
        const change = (now - before) / before;
        return `${change < 0 ? '−' : '+'}${percent.format(Math.abs(change))} face aos ${days} dias antes`;
    }
    /** An address of ours by its path; any other stays whole. */
    function pathOf(address) {
        try { const url = new URL(address); return /(^|\.)thecubinghq\.com$/.test(url.hostname) ? url.pathname + url.search : address; } catch (e) { return address; }
    }

    /** The first ones of something, with their numbers. columns: [[heading, row => text], …] */
    function listing(title, first, rows, columns, name = (row) => row.name || 'Desconhecido') {
        return card(title, rows.length ? el('table', { class: 'listing' },
            el('thead', {}, el('tr', {}, ...[first, ...columns.map(([heading]) => heading)].map(h => el('th', { scope: 'col' }, h)))),
            el('tbody', {}, ...rows.map(row => el('tr', {}, el('th', { scope: 'row' }, name(row)), ...columns.map(([, value]) => el('td', {}, value(row)))))))
            : el('p', { class: 'soft' }, 'Sem dados neste período.'));
    }
    const ourPage = (row) => outside(row.name, pathOf(row.name));
    const two = (...cards) => el('div', { class: 'columns' }, ...cards);

    /** One of the two: its name, a way to the real thing, and what it says or why it does not. */
    function half(name, address, data, draw) {
        const head = el('div', { class: 'stats-head' }, el('h2', {}, name), outside(address, `Abrir o ${name}`));
        if (!data.problem) return el('section', {}, head, ...draw(data), el('p', { class: 'soft' }, `Lido ${ago(data.at)}.`));
        const { code } = data.problem;
        return el('section', {}, head, el('div', { class: 'card' }, problem(data.problem), ['google_ended', 'google_scope', 'google_other', 'api_off', 'no_google'].includes(code) && el('p', {}, link('definicoes', {}, 'Abrir as Definições'))));
    }

    /* ---- AdSense ------------------------------------------------------------------- */

    const SITE = { READY: ['Aprovado', 'good'], GETTING_READY: ['Em análise', 'wait'], REQUIRES_REVIEW: ['Falta pedir a análise', 'wait'], NEEDS_ATTENTION: ['Precisa de atenção', 'bad'] };
    const ALERT = { SEVERE: ['Grave', 'bad'], WARNING: ['Aviso', 'wait'] };

    function adsense(a) {
        const days = a.dates.length, money = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: a.currency });
        // AdSense writes these itself, in English: “€1,234.57”.
        const asMoney = (text) => (/^\D*[\d,]+(\.\d+)?\D*$/.test(text) && !/-/.test(text) ? money.format(Number(text.replace(/[^\d.]/g, ''))) : text);
        const perThousand = (row) => money.format(row.views ? 1000 * row.earnings / row.views : 0);
        const columns = [['Ganhos', r => money.format(r.earnings)], ['Vistas', r => number.format(r.views)], ['Cliques', r => number.format(r.clicks)]];
        return [
            el('div', { class: 'figures' },
                figure({ label: 'Hoje', picture: 'timer', value: money.format(a.today), note: `até agora, ${money.format(a.yesterday)} ontem` }),
                figure({ label: 'Este mês', picture: 'money', value: money.format(a.month), note: `${money.format(a.monthBefore)} no mês passado` }),
                figure({ label: `Últimos ${days} dias`, picture: 'chart', value: money.format(a.now.earnings), note: against(a.now.earnings, a.before.earnings, days) }),
                figure({ label: 'RPM', picture: 'users', value: perThousand(a.now), note: `por mil vistas: ${number.format(a.now.views)} vistas e ${plural(a.now.clicks, 'clique', 'cliques')}` }),
                figure({ label: 'Por pagar', picture: 'check', value: a.unpaid ? asMoney(a.unpaid) : money.format(0), note: a.paid ? `último pagamento: ${asMoney(a.paid.amount)} a ${dayName(a.paid.date)}` : 'ainda sem pagamentos' })),
            two(card('Estado no AdSense', a.sites.length ? el('ul', { class: 'plain' }, ...a.sites.map(s => el('li', {}, `${s.domain} `, chip(...(SITE[s.state] || ['Sem estado']))))) : el('p', {}, 'O AdSense ainda não tem nenhum site nesta conta.')),
                card('Avisos do AdSense', a.alerts.length ? el('ul', { class: 'plain' }, ...a.alerts.map(w => el('li', {}, chip(...(ALERT[w.severity] || ['Informação'])), ` ${w.text}`))) : el('p', { class: 'soft' }, 'Nenhum aviso.'))),
            two(daily({ title: 'Ganhos', note: 'Por dia, até ontem', dates: a.dates, series: [{ name: 'Ganhos', values: a.earnings }], format: money, axis: cents, last: 'ontem' }),
                daily({ title: 'Páginas vistas', note: 'Só as que o AdSense contou', dates: a.dates, series: [{ name: 'Páginas vistas', values: a.views }], last: 'ontem' })),
            two(listing('Páginas que mais ganham', 'Página', a.pages, columns, ourPage), listing('Países', 'País', a.countries, columns)),
            listing('Aparelhos', 'Aparelho', a.devices, columns),
            el('p', { class: 'soft' }, 'Os ganhos são estimativas até o AdSense fechar o mês.'),
        ];
    }

    /* ---- Search Console ---------------------------------------------------------------- */

    function mapState(m) {
        if (m.errors) return [plural(m.errors, 'erro', 'erros'), 'bad'];
        if (m.warnings) return [plural(m.warnings, 'aviso', 'avisos'), 'wait'];
        return m.pending ? ['Por ler', 'wait'] : ['Lido', 'good'];
    }

    function search(s) {
        const days = s.dates.length, last = dayName(s.dates[days - 1]);
        const { now, before } = s;
        const columns = [['Cliques', r => number.format(r.clicks)], ['Impressões', r => number.format(r.impressions)], ['Posição', r => place.format(r.position)]];
        return [
            el('div', { class: 'figures' },
                figure({ label: 'Cliques', picture: 'site', value: now.clicks, note: against(now.clicks, before.clicks, days), trend: s.clicks }),
                figure({ label: 'Impressões', picture: 'screen', value: now.impressions, note: against(now.impressions, before.impressions, days), trend: s.impressions }),
                figure({ label: 'CTR', picture: 'chart', value: shareOf(now.ctr), note: `cliques por impressão, antes ${shareOf(before.ctr)}` }),
                figure({ label: 'Posição média', picture: 'filter', value: now.position == null ? '—' : place.format(now.position), note: before.position == null ? 'quanto mais baixa, melhor' : `antes ${place.format(before.position)}; mais baixa é melhor` })),
            two(daily({ title: 'Cliques', note: `Vindos da pesquisa, até ${last}`, dates: s.dates, series: [{ name: 'Cliques', values: s.clicks }], last: `a ${last}` }),
                daily({ title: 'Impressões', note: 'Vezes que o site apareceu na pesquisa', dates: s.dates, series: [{ name: 'Impressões', values: s.impressions }], last: `a ${last}` })),
            two(listing('O que pesquisaram', 'Pesquisa', s.queries, columns), listing('Páginas que apareceram', 'Página', s.pages, columns, ourPage)),
            two(listing('Países', 'País', s.countries, columns), listing('Aparelhos', 'Aparelho', s.devices, columns)),
            card('Sitemaps', s.sitemaps.length ? el('ul', { class: 'plain' }, ...s.sitemaps.map(m => el('li', {}, `${pathOf(m.path)} `, chip(...mapState(m)), m.read && el('span', { class: 'soft' }, ' lido a ', when(m.read))))) : el('p', {}, 'Nenhum sitemap enviado. O do site está em /sitemap.xml.')),
            el('p', { class: 'soft' }, `A Google só fecha os números dois ou três dias depois, por isso estes vão até ${last}. Pesquisas feitas por muito pouca gente não aparecem na lista.`),
        ];
    }

    /* ---- the screen ------------------------------------------------------------------------ */

    const PERIODS = [7, 28, 90];
    let days = 28, shown = 'adsense';

    async function arrive() {
        if (!arrival) return;
        const { code, state, refused } = arrival;
        arrival = null;
        if (refused || !code) throw new Error('A Google não recebeu a tua autorização, por isso nada foi ligado.');
        await api('google-finish', { method: 'POST', body: { code, state } });
        announce('Ligado à Google');
    }

    screens.estatisticas = () => {
        const ask = () => api('google', { query: { days } });
        page('Estatísticas', async () => { await arrive(); return ask(); }, (data) => {
            if (!data.connected) return [card('Ainda não está ligado à Google', el('p', {}, 'Liga a tua conta uma vez para veres aqui os ganhos do AdSense e o que traz gente da pesquisa. O painel só pode ler.'), el('div', { class: 'actions' }, link('definicoes', { class: 'btn main' }, icon('settings'), 'Ligar nas Definições')))];
            const stillHere = here(), body = el('div');
            const draw = ({ adsense: a, search: s }) => {
                const halves = [
                    ['adsense', 'AdSense', half('AdSense', 'https://adsense.google.com/', a, adsense)],
                    ['search', 'Search Console', half('Search Console', `https://search.google.com/search-console${s.property ? `?${new URLSearchParams({ resource_id: s.property })}` : ''}`, s, search)],
                ];
                body.replaceChildren(parts(halves, shown, (name) => { shown = name; }).node, ...halves.map(([, , node]) => node));
            };
            const press = () => { for (const b of picker.children) b.setAttribute('aria-pressed', String(Number(b.value) === days)); };
            async function pick(chosen) {
                days = chosen;
                press();
                body.setAttribute('aria-busy', 'true');
                try {
                    const fresh = await ask();
                    // Another one may have been chosen while this was on its way.
                    if (!stillHere() || days !== chosen) return;
                    draw(fresh);
                    announce(`Últimos ${chosen} dias`);
                } catch (err) {
                    if (!stillHere() || days !== chosen || sessionOver(err)) return;
                    body.replaceChildren(problem(err));
                }
                body.removeAttribute('aria-busy');
            }
            const picker = el('div', { class: 'parts always', role: 'group', 'aria-label': 'Período' }, ...PERIODS.map(n => el('button', { type: 'button', value: n, onclick: () => pick(n) }, `${n} dias`)));
            press();
            lead(picker);
            draw(data);
            return [body];
        });
    };
})();
