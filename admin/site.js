/* ============================================================
   Admin panel — the site itself: who is on it, is it up, and what visitors
   ran into
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, announce, page, lead, screens, button, link, outside, card, chip, wide, facts, when, ago, plural, number, nameOf, learn, onlineCards } = window.Panel;

    const HOME = 'https://www.thecubinghq.com';
    const DAY = 24 * 60 * 60 * 1000;

    const checkRows = ({ checks }) => el('ul', { class: 'rows' }, ...checks.map(c => el('li', { class: 'row' }, el('span', { class: 'row-title' }, outside(`${HOME}${c.path}`, c.name)),
        c.ok ? chip('Funciona', 'good') : chip('Com problemas', 'bad'), el('span', { class: 'row-facts' }, c.ok ? `respondeu em ${number.format(c.ms)} ms` : c.problem))));

    /** Something a visitor sent, with what to do about it. */
    function letter(list, item, title, extra, redraw) {
        return el('li', { class: `letter ${item.open ? '' : 'is-done'}`.trim() }, el('div', { class: 'letter-top' }, el('strong', {}, title || 'Sem assunto'), item.at && when(item.at)),
            item.text && el('p', { class: 'text' }, item.text), extra && extra.filter(Boolean).length > 0 && el('p', { class: 'soft' }, extra.filter(Boolean).join(' · ')),
            el('div', { class: 'actions' }, button(item.open ? 'Marcar como tratado' : 'Voltar a abrir', async () => {
                await api('visitors-done', { method: 'POST', body: { list, id: item.id, done: item.open } });
                announce(item.open ? 'Marcado como tratado' : 'Aberto outra vez');
                await redraw({ quietly: true });
            })));
    }
    /** Those still open, and the others behind a fold. */
    function letters(title, none, list, items, draw, redraw) {
        const open = items.filter(i => i.open), done = items.filter(i => !i.open);
        const rows = (some) => el('ul', { class: 'letters' }, ...some.map(i => letter(list, i, ...draw(i), redraw)));
        return card(open.length ? `${title} (${open.length})` : title, open.length ? rows(open) : el('p', { class: 'soft' }, none),
            done.length > 0 && el('details', {}, el('summary', {}, plural(done.length, 'já tratado', 'já tratados')), rows(done)));
    }

    function errors(all) {
        const now = Date.now();
        return card('Erros que os visitantes encontraram', el('p', { class: 'soft' }, 'O site anota sozinho os erros que acontecem no browser de quem o usa.'),
            all.length ? el('ul', { class: 'errors' }, ...all.map(e => el('li', {}, el('details', {},
                el('summary', {}, el('span', { class: 'error-text' }, e.msg), now - e.first < DAY && chip('Novo', 'bad'), el('span', { class: 'soft' }, `${plural(e.count, 'vez', 'vezes')}, ${ago(e.last)}`)),
                facts([['Ficheiro', e.src && `${e.src}${e.line ? `:${e.line}` : ''}`], ['Primeira vez', when(e.first)], ['Última vez', when(e.last)], ['Páginas', e.pages.join(', ')], ['Área', e.area && nameOf(e.area)]]),
                e.stack && el('pre', { tabindex: '0' }, e.stack))))) : el('p', {}, 'Nenhum erro registado.'));
    }

    screens.site = () => {
        const redraw = page('Site', async () => {
            const [overview, visitors, runs] = await Promise.all([api('overview'), api('visitors'), api('runs')]);
            learn(runs);
            return { overview, visitors };
        }, ({ overview: { site }, visitors: v }) => {
            const down = site ? site.checks.filter(c => !c.ok).length : 0;
            lead(link('lancar/bugs', { class: 'btn main' }, icon('play'), 'Procurar bugs'));
            return [
                ...people,
                wide(card('O site agora', ...(!site ? [el('p', {}, 'Não consegui verificar. Tenta daqui a um minuto.')] : [el('p', {}, down ? `${plural(down, 'parte do site não responde como devia', 'partes do site não respondem como deviam')}.` : 'Tudo a responder.', ` Verificado ${ago(site.at)}.`), checkRows(site)]),
                    site && site.cron && el('p', { class: 'soft' }, 'Última tarefa diária do servidor: ', when(site.cron), '.')),
                errors(v.errors)),
                wide(letters('Problemas comunicados', 'Nenhum problema por tratar.', 'problems', v.problems, p => [p.reason, [p.page, p.browser, p.email]], redraw),
                    letters('Mensagens de contacto', 'Nenhuma mensagem por tratar.', 'messages', v.messages, m => [m.subject, [m.name, m.email]], redraw)),
                letters('Queixas sobre pessoas', 'Nenhuma queixa por tratar.', 'abuse', v.abuse, a => [a.reason, [a.about && `Sobre ${a.about}`, a.quote && `“${a.quote}”`]], redraw),
                el('p', { class: 'soft' }, 'O que está aqui é só para ti. As mensagens de contacto nunca seguem para os agentes.'),
            ];
        });
        // Made once: the screen is drawn again around it, and it goes on counting.
        const people = onlineCards();
    };
})();
