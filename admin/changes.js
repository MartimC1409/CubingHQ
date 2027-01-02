/* ============================================================
   Admin panel — changes to the site: from a proposal to published
   ------------------------------------------------------------
   #alteracoes              what waits for the owner, and what came of it
   #alteracoes/<id>         one proposal: what it changes, line by line
   #alteracoes/pr-<number>  its pull request: tests, merge, publication

   Two decisions, both the owner's: to approve a proposal, which opens a
   pull request, and to merge it, which publishes it. That another agent's
   change went in first is not one of them: the server puts the two
   together, and these screens ask it to whenever they see it is needed.

   The proposals that wait can also be approved all at once, into one pull
   request (joinAll). When its tests fail an agent can be asked to put it
   right (askFix): what it hands in goes into that same pull request.
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, announce, page, lead, screens, onLeave, pulse, ask, problem, button, link, outside, card, chip, bullets, facts, field, longer, when, ago, plural, withPassword, go, here, face, aboutLinks } = window.Panel;

    const REPO = 'https://github.com/MartimC1409/CubingHQ';
    const DASHBOARD = 'https://vercel.com/dashboard';
    const STATUS = {
        pending: ['À tua espera', 'wait'], answer: ['Resposta do agente', 'wait'], opening: ['A abrir o pull request'], open: ['Pull request aberto', 'good'],
        merged: ['No site', 'good'], closed: ['Fechada sem merge'], rejected: ['Rejeitada'], redo: ['Pedida outra vez'],
    };
    const RESULT = { question: 'O agente precisa de uma resposta tua', not_reproduced: 'O agente não conseguiu repetir o problema', stopped: 'O agente parou antes de acabar' };
    const TESTS = { success: ['Passaram', 'good'], failure: ['Falharam', 'bad'], pending: ['A correr'], missing: ['Por correr'] };
    const PREVIEW = { success: ['Pronta', 'good'], failure: ['Falhou', 'bad'], pending: ['A preparar'], missing: ['Por preparar'] };
    const RELEASE = { publishing: ['A publicar'], live: ['Publicada', 'good'], problem: ['Com problemas', 'bad'] };
    const OPS = { add: 'novo', delete: 'apagado' };

    /* ---- what changes, line by line ------------------------------------------ */

    /** Hunks as { a, b, lines }, each line starting with a space, a + or a −. */
    function lines(hunks) {
        return el('div', { class: 'diff', tabindex: '0', role: 'group', 'aria-label': 'Linhas alteradas' }, el('table', {}, ...hunks.map((hunk) => {
            let { a, b } = hunk;
            return el('tbody', {}, ...hunk.lines.map((line) => {
                const sign = line[0];
                return el('tr', { class: { '+': 'is-new', '-': 'is-old' }[sign] }, el('td', { class: 'line-no' }, sign === '+' ? '' : String(a++)), el('td', { class: 'line-no' }, sign === '-' ? '' : String(b++)),
                    el('td', { class: 'line-sign' }, { '+': '+', '-': '−' }[sign] || ' '), el('td', { class: 'line-text' }, line.slice(1)));
            }));
        })));
    }

    /** One file, folded. The lines are only drawn when it is opened: there can be many. */
    function fileBox({ path, op, was, added, removed, binary, size, cut, versionsOnly, sensitive }, hunks, open) {
        const body = el('div');
        const draw = () => {
            if (body.children.length) return;
            body.append(binary ? el('p', { class: 'soft' }, `Não é texto${size ? ` (${Math.ceil(size / 1024)} KB)` : ''}. Vê-o no GitHub depois de o pull request estar aberto.`)
                : hunks && hunks.length ? lines(hunks) : el('p', { class: 'soft' }, 'Não há linhas para mostrar.'),
            cut && el('p', { class: 'soft' }, 'É muito grande: aqui está só o princípio.') || '');
        };
        const node = el('details', { class: 'file', open, ontoggle: () => { if (node.open) draw(); } },
            el('summary', {}, el('code', {}, was ? `${was} → ${path}` : path), OPS[op] && chip(OPS[op]), sensitive && chip('Sensível', 'bad'),
                versionsOnly ? el('span', { class: 'soft' }, 'só a versão') : !binary && el('span', { class: 'counts' }, el('span', { class: 'is-new' }, `+${added || 0}`), ' ', el('span', { class: 'is-old' }, `−${removed || 0}`))), body);
        if (open) draw();
        return node;
    }
    /** @param opened  the ones that were open or shut by hand, kept from one drawing to the next */
    function filesCard(files, hunksOf, opened = new Map()) {
        const small = files.length <= 3 && files.reduce((sum, f) => sum + (f.added || 0) + (f.removed || 0), 0) < 200;
        // The ones that only carry a new version number say nothing: last.
        const order = files.map((f, n) => [f, n]).sort(([a], [b]) => (a.versionsOnly ? 1 : 0) - (b.versionsOnly ? 1 : 0));
        return card(`O que muda em ${plural(files.length, 'ficheiro', 'ficheiros')}`, el('div', { class: 'files' }, ...order.map(([f, n]) => {
            const box = fileBox(f, hunksOf(f, n), opened.has(f.path) ? opened.get(f.path) : small && !f.versionsOnly);
            box.addEventListener('toggle', () => opened.set(f.path, box.open));
            return box;
        })));
    }

    /* ---- following what ends by itself --------------------------------------------- */

    const SOON = 10000, MINUTE = 60000;

    let mending = null, mendedAt = 0;
    /**
     * Has the server put what is in main into the pull requests it left
     * behind. Once a minute at most, unless something just went in.
     * @returns whether any of them changed
     */
    function mend({ now = false } = {}) {
        if (!mending && (now || Date.now() - mendedAt > MINUTE)) {
            mending = api('pulls-mend', { method: 'POST', body: {} }).then(({ joined, redone }) => {
                if (joined || redone) pulse();
                return joined + redone > 0;
            }).catch(() => false).finally(() => { mending = null; mendedAt = Date.now(); });   // the screen says what is missing, and it is tried again
        }
        return mending || Promise.resolve(false);
    }

    const isMoving = (p) => p.open && (p.mends || p.checking || (!p.conflict && (p.tests === 'missing' || p.tests === 'pending')) || p.preview === 'pending');

    /**
     * A screen with pull requests, which looks again by itself while
     * something is still moving: tests, a preview, a publication.
     * @param fetchIt  () => what it shows
     * @param pullsOf  (data) => the pull requests in it
     * @param render   (data, rename, redraw) => nodes
     */
    function followed(title, fetchIt, pullsOf, render) {
        let timer = 0, fetched = null;
        const load = async () => { const data = fetched || await fetchIt(); fetched = null; return data; };
        const redraw = page(title, load, (data, rename) => {
            const stillHere = here(), pulls = pullsOf(data);
            const tend = () => { if (pulls.some(p => p.mends)) mend().then((did) => { if (did && stillHere()) redraw({ quietly: true }); }); };
            async function look() {
                const now = document.visibilityState === 'visible' && !document.querySelector('dialog') && await fetchIt().catch(() => null);
                if (!stillHere()) return;
                // Drawn again only when there is something new, so nobody loses their place for nothing.
                if (now && JSON.stringify(now) !== JSON.stringify(data)) { fetched = now; redraw({ quietly: true }); return; }
                if (now) tend();
                timer = setTimeout(look, SOON);
            }
            clearTimeout(timer);
            if (pulls.some(isMoving) || (data.release && data.release.state === 'publishing')) timer = setTimeout(look, SOON);
            tend();
            return render(data, rename, redraw);
        });
        onLeave(() => clearTimeout(timer));
    }

    /* ---- the list ---------------------------------------------------------------- */

    const rows = (changes) => el('ul', { class: 'rows' }, ...changes.map(c => el('li', {}, link(c.pr ? `alteracoes/pr-${c.pr}` : `alteracoes/${c.id}`, { class: 'row with-face' }, face(c.agent || { name: 'A', tone: 0 }),
        el('span', { class: 'row-title' }, c.title), chip(...STATUS[c.status]),
        el('span', { class: 'row-facts' }, [c.agent && c.agent.name, ago(c.at), c.files > 0 && plural(c.files, 'ficheiro', 'ficheiros'), c.pr && `pull request ${c.pr}`, c.status === 'pending' && c.error].filter(Boolean).join(' · '))))));

    const stateOf = (p) => (p.ready ? ['Pronto para o merge', 'good'] : p.clash && p.clash.run ? ['A ser refeito'] : p.fix && p.fix.state === 'working' ? ['A ser corrigido'] : p.mends ? ['A juntar'] : p.tests === 'failure' || p.conflict ? ['Precisa de ti', 'bad'] : p.tests === 'pending' || p.tests === 'missing' ? ['A testar'] : ['Ainda não']);
    const pullRows = (pulls) => el('ul', { class: 'rows' }, ...pulls.map(p => el('li', {}, link(`alteracoes/pr-${p.number}`, { class: 'row' },
        el('span', { class: 'row-title' }, p.title), chip(...stateOf(p)),
        el('span', { class: 'row-facts' }, [`Pull request ${p.number}`, p.clash && p.clash.run ? 'Chocava com outra alteração e foi pedida outra vez a um agente.' : p.stops[0] || 'Os testes passaram e não há conflitos.'].join(' · '))))));

    const releaseRows = (releases) => el('ul', { class: 'rows' }, ...releases.map(r => el('li', {}, link(`alteracoes/pr-${r.number}`, { class: 'row' },
        el('span', { class: 'row-title' }, r.title), chip(...RELEASE[r.state]), el('span', { class: 'row-facts' }, [`Pull request ${r.number}`, ago(r.at), r.problem].filter(Boolean).join(' · '))))));

    /**
     * Approves every proposal on the screen into one pull request.
     * @param ready  the ones that wait, as they were when the owner looked
     */
    async function joinAll(ready, redraw) {
        const sensitive = [...new Set(ready.flatMap(c => c.sensitive || []))], hidden = ready.some(c => c.item && c.item.private);
        let done = null;
        await ask(`Juntar ${ready.length} propostas num só pull request?`, [
            el('p', {}, 'Aprovas todas de uma vez e só tens de fazer um merge. Os testes correm com tudo junto.'),
            bullets(ready.map(c => c.title)),
            sensitive.length > 0 && el('p', { class: 'notice' }, `Mexem em partes sensíveis do site: ${sensitive.join(', ')}.`),
            hidden && el('p', { class: 'notice' }, 'Há propostas sobre bugs privados. O título, o texto e o código delas ficam públicos no GitHub antes de a correção estar no site.'),
            el('p', { class: 'soft' }, 'Se alguma não se conseguir juntar às outras, fica à tua espera com o motivo.'),
        ], sensitive.length ? 'Vi e junto todas' : 'Juntar todas', { bad: sensitive.length > 0, submit: async () => { done = await api('changes-join', { method: 'POST', body: { ids: ready.map(c => c.id), confirmed: sensitive.length > 0 } }); } });
        if (!done) return redraw({ quietly: true });   // it may have failed because the list is no longer this one
        announce('Pull request aberto');
        pulse();
        if (done.left.length) {
            await ask(`Pull request aberto, sem ${plural(done.left.length, 'proposta', 'propostas')}`, [el('p', {}, done.left.length === 1 ? 'Esta ficou à tua espera. Aprova-a depois do merge das outras: se for preciso, o painel pede a um agente que a refaça.' : 'Estas ficaram à tua espera. Aprova-as depois do merge das outras: se for preciso, o painel pede a um agente que as refaça.'),
                bullets(done.left.map(c => `${c.title}: ${c.why}`))], null, { no: 'Ver o pull request' });
        }
        go(`alteracoes/pr-${done.pr}`);
    }

    function list() {
        followed('Alterações', async () => {
            // GitHub not answering is no reason not to show what is kept here.
            const [changes, pulls] = await Promise.all([api('changes'), api('pulls').catch((err) => { if (err.status === 401) throw err; return { rows: [], releases: [], failed: err }; })]);
            return { changes, pulls };
        }, ({ pulls }) => pulls.rows, ({ changes, pulls }, rename, redraw) => {
            lead(link('lancar/construtor', { class: 'btn main' }, icon('plus'), 'Pedir', longer(' uma alteração')));
            const waiting = changes.rows.filter(c => ['pending', 'answer', 'opening'].includes(c.status)), shownAbove = pulls.rows.map(p => p.number), past = changes.rows.filter(c => !waiting.includes(c) && !shownAbove.includes(c.pr));
            const ready = changes.rows.filter(c => c.status === 'pending' && !c.fixes);
            const kept = el('div', {}, rows(past));
            let next = changes.next;
            const more = button('Mostrar mais', async () => {
                const older = await api('changes', { query: { before: next } });
                kept.append(rows(older.rows));
                next = older.next;
                more.hidden = !next;
            }, { hidden: !next });
            return [
                pulls.failed && problem(pulls.failed),
                pulls.connection && pulls.connection !== 'ok' && el('p', { class: 'notice' }, 'O painel ainda não está ligado ao GitHub, por isso não consegue abrir pull requests nem fazer merge. ', link('definicoes', {}, 'Abrir as Definições')),
                card('À tua espera', pulls.connection === 'ok' && ready.length > 1 && el('div', { class: 'actions' }, button([icon('pull'), `Juntar todas num só pull request (${ready.length})`], () => joinAll(ready, redraw))), waiting.length ? rows(waiting) : el('p', { class: 'soft' }, 'Nenhuma proposta por decidir.')),
                pulls.connection === 'ok' && card('Pull requests abertos', pulls.rows.length ? pullRows(pulls.rows) : el('p', { class: 'soft' }, 'Nenhum pull request aberto.')),
                pulls.releases.length > 0 && card('Últimas publicações', releaseRows(pulls.releases)),
                past.length > 0 ? card('Já decididas', kept, more) : !changes.rows.length && card(null, el('p', {}, 'Ainda não há propostas. Pede uma alteração a um agente: ele prepara-a e testa-a, e tu decides se vai para o site.')),
            ];
        });
    }

    /* ---- a proposal ------------------------------------------------------------------ */

    const part = (title, ...content) => [el('h3', {}, title), ...content];
    const text = (title, value) => (value ? part(title, el('p', { class: 'text' }, value)) : []);
    const listed = (title, items) => (items && items.length ? part(title, bullets(items)) : []);

    /** The decision, always at hand at the foot of the window while the rest is read. */
    const decide = (...buttons) => el('div', { class: 'decide' }, el('div', { class: 'actions' }, ...buttons));

    /** Another try, with what should be different. @param required  whether it makes no sense without words */
    async function again(id, title, words, required) {
        const reason = el('textarea', { rows: 4, maxlength: 2000, required });
        const key = crypto.randomUUID();
        let run = null;
        await ask(title, [el('p', {}, words), field(required ? 'O que queres diferente' : 'Mais alguma coisa? (opcional)', reason)], 'Pedir outra vez', { submit: async () => { ({ run } = await api('change-redo', { method: 'POST', body: { id, reason: reason.value, key } })); } });
        if (run) { pulse(); go(`execucoes/${run}`); }
    }

    function change(id) {
        const redraw = page('Proposta', () => api('change', { query: { id } }), ({ change: c, diffs }, rename) => {
            rename(c.title);
            const files = c.files || [], sensitive = files.filter(f => f.sensitive), warnings = c.warnings || [];
            const undecided = c.status === 'pending' || c.status === 'answer';
            const approve = async () => {
                if (sensitive.length) {
                    const sure = await ask('Esta proposta mexe em partes sensíveis', [el('p', {}, 'Confirma que viste estes ficheiros, um a um:'), bullets(sensitive.map(f => f.path)), warnings.length > 0 && bullets(warnings)], 'Vi e aprovo', { bad: true });
                    if (!sure) return;
                }
                const { pr } = await api('change-approve', { method: 'POST', body: { id, confirmed: sensitive.length > 0 } });
                announce(c.fixes ? 'Correção junta ao pull request' : 'Pull request aberto');
                pulse();
                go(`alteracoes/pr-${pr}`);
            };
            const reject = async () => {
                const reason = el('textarea', { rows: 3, maxlength: 2000 });
                const sure = await ask('Rejeitar esta proposta?', [el('p', {}, c.item && c.item.kind === 'bugs' ? 'O site fica como está. Os bugs voltam à lista de onde vieram.' : 'O site fica como está. O bug ou a ideia volta à lista de onde veio.'), field('Motivo (opcional)', reason)], 'Rejeitar a proposta', { bad: true, submit: () => api('change-reject', { method: 'POST', body: { id, reason: reason.value } }) });
                if (sure) { announce('Proposta rejeitada'); pulse(); await redraw({ quietly: true }); }
            };
            return [
                facts([['Estado', chip(...STATUS[c.status])], ['Agente', c.agent && el('span', { class: 'who-is' }, face(c.agent), c.agent.name)], ['Entregue', when(c.at)],
                    ['Corrige', c.fixes && link(`alteracoes/pr-${c.fixes.pull}`, {}, `Pull request ${c.fixes.pull}`)], ['Sobre', c.item && c.item.kind !== 'bugs' && aboutLinks(c.item)], ['Pull request', c.pr && link(`alteracoes/pr-${c.pr}`, {}, String(c.pr))],
                    ['Como foi feita', link(`execucoes/${c.id}`, {}, 'Ver a execução')], ['Tentativa anterior', c.from && link(`alteracoes/${c.from}`, {}, 'Ver')], ['Nova tentativa', c.next && link(`execucoes/${c.next}`, {}, 'Ver')], ['A tua resposta', c.reason], ['O que pediste', c.notes]]),
                c.error && problem({ message: `${c.fixes ? 'A correção não entrou no pull request.' : 'O pull request não foi aberto.'} ${c.error}` }),
                c.status === 'pending' && c.item && c.item.private && el('p', { class: 'notice' }, `${c.item.kind === 'bugs' ? 'Há bugs privados entre estes' : 'O bug é privado'}. Se aprovares, o título, o texto e o código desta proposta ficam públicos no GitHub antes de a correção estar no site. Confirma que não explicam como abusar do problema.`),
                c.pr && el('div', { class: 'actions' }, link(`alteracoes/pr-${c.pr}`, { class: 'btn main' }, 'Ver o pull request')),
                c.status === 'opening' && el('p', { class: 'notice' }, c.fixes ? 'A correção está a entrar no pull request. Se continuar assim daqui a dois minutos, volta a abrir este ecrã.' : 'O pull request está a ser criado. Se continuar assim daqui a dois minutos, volta a abrir este ecrã.'),
                c.status === 'opening' && button('Ver outra vez', () => redraw({ quietly: true })),
                c.result !== 'ready' && card(RESULT[c.result] || 'O que o agente respondeu', c.question && el('p', { class: 'text' }, c.question)),
                card(c.result === 'ready' ? 'O que muda' : 'O que o agente viu', el('p', { class: 'text' }, c.summary), ...text('Causa', c.cause), ...text('Como voltar atrás', c.revert)),
                c.item && c.item.kind === 'bugs' && card(c.result === 'ready' ? 'Os bugs que corrige' : 'Os bugs que pediste', aboutLinks(c.item)),
                (c.notFixed || []).length > 0 && card('Ficaram por corrigir', el('p', { class: 'soft' }, 'Estes bugs não estão nesta proposta e voltaram à lista.'),
                    bullets(c.notFixed.map(bug => el('span', { class: 'text' }, link(`bugs/${bug.key}`, {}, bug.title), `: ${bug.why}`)))),
                (warnings.length > 0 || sensitive.length > 0) && card('Vê com atenção', warnings.length > 0 && bullets(warnings), sensitive.length > 0 && el('p', {}, `Mexe em ${plural(sensitive.length, 'ficheiro sensível', 'ficheiros sensíveis')}: ${sensitive.map(f => f.path).join(', ')}.`)),
                files.length > 0 && filesCard(files, (f, n) => diffs[n]),
                ((c.checks || []).length > 0 || (c.tested || []).length > 0 || (c.notTested || []).length > 0) && card('Como foi testado', el('p', { class: 'soft' }, 'É o que o agente diz. Quando o pull request abrir, o GitHub volta a correr os testes todos.'),
                    (c.checks || []).length > 0 && el('ul', { class: 'plain checks' }, ...c.checks.map(k => el('li', {}, chip(k.exitCode === 0 ? 'Passou' : 'Falhou', k.exitCode === 0 ? 'good' : 'bad'), ' ', el('code', {}, k.command)))),
                    ...listed('Experimentado', c.tested), ...listed('Por testar', c.notTested)),
                (c.evidence || []).length > 0 && evidence(c),
                undecided && decide(
                    c.status === 'pending' && button(c.fixes ? `Aprovar e juntar ao pull request ${c.fixes.pull}` : 'Aprovar e abrir o pull request', approve, { kind: 'main' }),
                    button(c.status === 'answer' ? 'Responder' : 'Pedir diferente', () => again(id, c.status === 'answer' ? 'Responder ao agente' : 'O que deve ficar diferente?', c.status === 'answer' ? 'Ele recomeça com a tua resposta.' : 'O agente recomeça a partir desta proposta, com o que escreveres.', true), { kind: c.status === 'answer' ? 'main' : '' }),
                    button('Rejeitar', reject, { kind: 'bad' })),
            ];
        });
    }
    function evidence(c) {
        const { fileUrl, fileLink } = window.Panel;
        return card('Imagens e provas', el('ul', { class: 'proofs' }, ...c.evidence.map(e => el('li', {},
            /\.(png|jpe?g|webp|gif)$/i.test(e.file) && el('button', { type: 'button', class: 'shot', 'aria-label': `Ampliar: ${e.note || e.file}`, onclick: () => ask(e.note || e.file, [el('img', { src: fileUrl(c.id, e.file), alt: e.note || 'Captura de ecrã' })], null, { no: 'Fechar' }) }, el('img', { src: fileUrl(c.id, e.file), alt: '', loading: 'lazy' })),
            e.note && el('p', { class: 'text' }, e.note), fileLink(c.id, e.file)))));
    }

    /** The little of Markdown that a pull request made here has: titles, lists, paragraphs and `code`. */
    function written(body) {
        const inline = (text) => text.split(/`([^`\n]+)`/).map((part, i) => i % 2 ? el('code', {}, part) : part);
        return body.split(/\n{2,}/).map((block) => {
            const [, title] = /^#{1,4} +(.+)$/.exec(block) || [];
            if (title) return el('h3', {}, title);
            const items = block.split('\n');
            if (items.every(line => /^[-*] /.test(line))) return bullets(items.map(line => el('span', {}, ...inline(line.slice(2)))));
            return el('p', { class: 'text' }, ...inline(block.replace(/^---\n/, '')));
        });
    }

    /* ---- its pull request --------------------------------------------------------------- */

    /** The four things on the way to the site, and how far it is. */
    function road(p, release) {
        const step = (name, state, tone) => el('li', { class: tone && `is-${tone}` }, el('span', { class: 'road-mark' }, icon(tone === 'good' ? 'check' : tone === 'bad' ? 'warning' : 'timer')), el('strong', {}, name), el('span', {}, state));
        const merged = p.merged;
        return el('ol', { class: 'road' },
            step('Testes', merged && p.tests === 'missing' ? 'Feitos' : TESTS[p.tests][0], merged ? 'good' : TESTS[p.tests][1]),
            step('Pré-visualização', merged && p.preview === 'missing' ? 'Feita' : PREVIEW[p.preview][0], merged ? 'good' : PREVIEW[p.preview][1]),
            step('Merge', merged ? 'Feito' : !p.open ? 'Fechado sem merge' : p.ready ? 'À tua espera' : 'Ainda não', merged ? 'good' : p.conflict && !p.mends && !(p.clash && p.clash.run) ? 'bad' : ''),
            step('No site', release ? RELEASE[release.state][0] : merged ? 'Sim' : 'Ainda não', release ? RELEASE[release.state][1] : merged ? 'good' : ''));
    }

    function pull(number) {
        const opened = new Map();
        followed(`Pull request ${number}`, () => api('pull', { query: { number } }), data => [data.pull], ({ pull: p, files, release }, rename, redraw) => {
            rename(p.title);
            const send = (action, more) => api(action, { method: 'POST', body: { number, ...more } });
            const after = () => { pulse(); return redraw({ quietly: true }); };
            const merge = async () => {
                const sure = await ask('Fazer o merge e publicar?', [el('p', {}, `“${p.title}” vai para o site a sério, em www.thecubinghq.com.`), el('p', {}, 'A Vercel demora um ou dois minutos a publicar. Depois o painel confirma que o site continua a funcionar.')], 'Fazer o merge');
                if (!sure) return;
                try { await withPassword(() => send('pull-merge', { sha: p.sha })); } catch (err) {
                    if (err.status !== 409) throw err;
                    // Something changed while this was on the screen: it is drawn as it is now, with what is missing.
                    announce(err.message);
                    return after();
                }
                announce('Merge feito');
                // The other agents' changes were made on the site as it was until now.
                mend({ now: true });
                await after();
            };
            const close = async () => {
                const sure = await ask('Fechar sem fazer o merge?', [el('p', {}, p.changes ? 'O site fica como está. As propostas voltam a ficar à tua espera, e podes juntá-las outra vez ou aprová-las uma a uma.' : 'O site fica como está. O ramo continua no GitHub.'), (p.changes || []).some(c => c.fix) && el('p', {}, 'A correção do agente perde-se: foi feita para este conjunto.')], 'Fechar o pull request', { bad: true });
                if (!sure) return;
                await send('pull-close');
                announce('Pull request fechado');
                await after();
            };
            const revert = async () => {
                const sure = await ask('Desfazer esta alteração?', [el('p', {}, 'Abro um pull request que deixa o site como estava antes. Só muda alguma coisa quando fizeres o merge dele.')], 'Preparar o que desfaz');
                if (!sure) return;
                const { number: other } = await send('pull-revert');
                go(`alteracoes/pr-${other}`);
            };
            const askFix = async () => {
                const key = crypto.randomUUID();
                let run = null;
                await ask('Pedir a um agente que corrija?', [
                    el('p', {}, 'O agente recebe o site já com todas estas alterações, corre os testes, corrige o que falha e entrega uma proposta só com a correção.'),
                    el('p', {}, 'Quando a aprovares, ela entra neste pull request e os testes correm outra vez.'),
                    el('p', { class: 'soft' }, 'Gasta uma execução do teu plano.'),
                ], 'Pedir a correção', { submit: async () => { ({ run } = await send('pull-fix', { sha: p.sha, key })); } });
                if (run) { pulse(); go(`execucoes/${run}`); }
            };
            const redoing = p.clash && p.clash.run, fixing = p.fix && p.fix.state;
            const fix = fixing === 'none' ? button('Pedir a um agente que corrija', askFix, { kind: 'main' })
                : fixing === 'working' ? link(`execucoes/${p.fix.run}`, { class: 'btn main' }, 'Ver o agente') : fixing === 'ready' && link(`alteracoes/${p.fix.run}`, { class: 'btn main' }, 'Ver a proposta');
            return [
                road(p, release),
                p.open && !p.ready && el('div', { class: 'card stops' }, el('h2', {}, 'O que falta para o merge'), bullets(p.stops),
                    fix && el('p', {}, { none: 'Um agente pode corrigir o que falha, sem desfazer o pull request.', working: 'Há um agente a corrigir o que falha. Quando acabar, recebes uma proposta para aprovar.', ready: 'O agente já respondeu. A resposta está à tua espera.' }[fixing]), fix && el('div', { class: 'actions' }, fix),
                    redoing && el('div', { class: 'actions' }, link(`execucoes/${redoing}`, { class: 'btn main' }, 'Ver o agente'))),
                release && release.state === 'problem' && el('div', { class: 'card stops' }, el('h2', {}, 'Problema na publicação'), el('p', {}, release.problem),
                    release.checks && bullets(release.checks.filter(k => !k.ok).map(k => `${k.name}: ${k.problem}`)),
                    el('p', {}, 'Para voltares já à versão anterior, abre o projeto na ', outside(DASHBOARD, 'Vercel'), ' e usa “Instant Rollback”. É o caminho mais rápido.'),
                    el('div', { class: 'actions' }, button('Verificar outra vez', async () => { await send('pull-recheck'); await after(); }, { kind: 'main' }))),
                el('div', { class: 'actions' },
                    !p.open && p.previewUrl && outsideButton(p.previewUrl, 'Ver como fica'),
                    p.open && !p.fork && !redoing && button('Trazer o que há de novo em main', async () => { await send('pull-update', { sha: p.sha }); announce('Já tem tudo o que está em main'); await after(); }),
                    p.open && p.change && !redoing && !p.mends && (p.conflict || p.tests === 'failure') && button('Pedir ao agente que refaça', () => again(p.change, 'Pedir ao agente que refaça?', 'Ele recomeça a partir do que está agora em main e entrega uma proposta nova, que substitui esta.', false)),
                    p.merged && release && button('Desfazer esta alteração', revert),
                    p.open && !p.fork && button('Fechar sem merge', close, { kind: 'bad' })),
                facts([['Número', outside(p.url, `Pull request ${p.number}`)], ['Ramo', p.branch], ['Aberto', when(p.at)], ['Autor', p.author], ['Testes', p.testsUrl && outside(p.testsUrl, 'Ver no GitHub')], ['Proposta', p.change && link(`alteracoes/${p.change}`, {}, 'Ver')], ['Tamanho', `${plural(p.files, 'ficheiro', 'ficheiros')}, +${p.added} −${p.removed}`]]),
                p.changes && card('As propostas que junta', bullets(p.changes.map(c => link(`alteracoes/${c.id}`, {}, c.title)))),
                p.body && card('O que diz', ...written(p.body)),
                filesCard(files, f => f.hunks, opened),
                files.length < p.files && el('p', { class: 'soft' }, 'Há mais ficheiros do que os que cabem aqui. ', outside(`${REPO}/pull/${p.number}/files`, 'Ver todos no GitHub')),
                p.open && decide(button('Fazer o merge', merge, { kind: 'main', disabled: !p.ready }), p.previewUrl && outsideButton(p.previewUrl, 'Ver como fica')),
            ];
        });
    }
    function outsideButton(address, label) {
        const a = outside(address, label);
        a.className = 'btn';
        return a;
    }

    Object.assign(window.Panel, { changeRows: rows, mendPulls: mend });
    screens.alteracoes = (id) => {
        const pr = /^pr-(\d{1,7})$/.exec(id || '');
        if (pr) return pull(Number(pr[1]));
        return id ? change(id) : list();
    };
})();
