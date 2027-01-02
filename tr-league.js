/* ============================================================
   CubingHQ — weekly leagues and clubs, on the Trainers page
   ------------------------------------------------------------
   Leagues: the week's five scrambles, a clock of their own, and the
   division's table with who goes up and down. Rules in league.js, kept
   by /api/auth/league. The five solves are kept in this browser until
   they are sent, so a closed tab or a lost connection loses nothing.

   Clubs: a school, a city or some friends, with a code to come in; the
   best three league averages of the week are the club's score. Ranking,
   members, and one duel a week between two clubs, over /api/social.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    const L = root.ChqLeague || (typeof require === 'function' ? require('./league.js') : null);
    if (!TR || !L) return;
    const { t, esc } = TR;
    TR.text({
        en: {
            'lg.title': 'Weekly leagues', 'lg.desc': 'Five scrambles, the same for everyone, and five divisions. The best go up, the last go down.', 'cl.title': 'Clubs', 'cl.desc': 'Your school, your city or your friends against the others, with everyone\'s league averages.',
            'lg.tier.0': 'Bronze', 'lg.tier.1': 'Silver', 'lg.tier.2': 'Gold', 'lg.tier.3': 'Platinum', 'lg.tier.4': 'Diamond', 'lg.ends': 'Ends in {x}', 'lg.rules': 'Five solves in one go, an average of five. One try a week. From a division, the best fifth goes up and the last fifth goes down.',
            'lg.start': 'Play this week', 'lg.cont': 'Continue: solve {n} of 5', 'lg.solve': 'Solve {n} of 5', 'lg.pad': 'Space or tap to start and stop. Inspect before.', 'lg.ok': 'Fine', 'lg.plus2': '+2', 'lg.dnf': 'DNF', 'lg.next': 'Next solve', 'lg.send': 'Send my average', 'lg.sending': 'Sending…', 'lg.avg': 'Average: {a}', 'lg.sent': 'You are in the {t} table.', 'lg.first': 'Your first average decides your division.', 'lg.mine': 'You are in {t}.', 'lg.up': 'You went up to {t}!', 'lg.down': 'You went down to {t}. Take it back this week.',
            'lg.signin': 'Sign in to your account to be in the table. Your five solves wait here.', 'lg.verify': 'Confirm your email address first: follow the link we sent you.', 'lg.err': 'The leagues cannot be reached just now. Your solves are kept here.', 'lg.already': 'You already played this week. The next one starts on Monday.', 'lg.over': 'That week is over, so those solves do not count. A new one has started.', 'lg.badtime': 'Those times do not look like five solves.',
            'lg.table': '{t}: this week', 'lg.empty': 'Nobody here yet this week. Be the first.', 'lg.goup': 'go up', 'lg.godown': 'go down', 'lg.best': 'Best', 'lg.a5': 'Average', 'lg.name': 'Name', 'lg.last': 'Last week', 'lg.this': 'This week', 'lg.loading': 'Loading…', 'lg.again': 'Try again',
            'cl.school': 'School', 'cl.city': 'City', 'cl.friends': 'Friends', 'cl.all': 'All', 'cl.new': 'Start a club', 'cl.name': 'Name of the club', 'cl.type': 'What it is', 'cl.make': 'Create', 'cl.join': 'Come into a club', 'cl.code': 'Code (6 characters)', 'cl.joinBtn': 'Join', 'cl.signin': 'Sign in to your account to start or join a club.', 'cl.err': 'The clubs cannot be reached just now.',
            'cl.rank': 'Clubs this week', 'cl.score': 'Mean of the best 3 averages', 'cl.need': '{n} of 3 have played', 'cl.none': 'No club has played this week yet.', 'cl.members': 'Members', 'cl.owner': 'owner', 'cl.invite': 'Code to come in: {c}', 'cl.copy': 'Copy', 'cl.copied': 'Copied', 'cl.leave': 'Leave', 'cl.leaveSure': 'Leave this club?', 'cl.kick': 'Remove {n}', 'cl.kickSure': 'Remove {n}? The club\'s code changes.', 'cl.duel': 'Challenge', 'cl.vs': 'Duel of the week', 'cl.wait': 'Waiting for {n} to accept.', 'cl.asked': '{n} challenges you to a duel this week.', 'cl.accept': 'Accept', 'cl.play': 'Play this week\'s league', 'cl.lead': 'You are ahead.', 'cl.behind': 'They are ahead.', 'cl.notyet': 'Not played', 'cl.you': 'you',
            'cl.e.bad_name': 'Choose another name, with 3 to 40 characters.', 'cl.e.bad_code': 'No club has that code.', 'cl.e.too_many': 'You can be in 5 clubs at most.', 'cl.e.full': 'That club is full.', 'cl.e.busy': 'One of the clubs already has a challenge this week.', 'cl.e.rate_limited': 'Too many tries. Wait a little.', 'cl.e.email_unverified': 'Confirm your email address first: follow the link we sent you.',
        },
        pt: {
            'lg.title': 'Ligas semanais', 'lg.desc': 'Cinco scrambles iguais para todos e cinco divisões. Os melhores sobem, os últimos descem.', 'cl.title': 'Clubes', 'cl.desc': 'A tua escola, a tua cidade ou os teus amigos contra os outros, com as médias de todos na liga.',
            'lg.tier.0': 'Bronze', 'lg.tier.1': 'Prata', 'lg.tier.2': 'Ouro', 'lg.tier.3': 'Platina', 'lg.tier.4': 'Diamante', 'lg.ends': 'Acaba daqui a {x}', 'lg.rules': 'Cinco resoluções de seguida, média de cinco. Uma tentativa por semana. Em cada divisão, o melhor quinto sobe e o último quinto desce.',
            'lg.start': 'Jogar esta semana', 'lg.cont': 'Continuar: resolução {n} de 5', 'lg.solve': 'Resolução {n} de 5', 'lg.pad': 'Espaço ou toque para começar e parar. Inspeciona antes.', 'lg.ok': 'Boa', 'lg.plus2': '+2', 'lg.dnf': 'DNF', 'lg.next': 'Próxima resolução', 'lg.send': 'Enviar a minha média', 'lg.sending': 'A enviar…', 'lg.avg': 'Média: {a}', 'lg.sent': 'Estás na tabela de {t}.', 'lg.first': 'A tua primeira média decide a tua divisão.', 'lg.mine': 'Estás em {t}.', 'lg.up': 'Subiste para {t}!', 'lg.down': 'Desceste para {t}. Recupera-a esta semana.',
            'lg.signin': 'Entra na tua conta para ires para a tabela. As tuas cinco resoluções ficam aqui à espera.', 'lg.verify': 'Confirma primeiro o teu email: segue o link que te enviámos.', 'lg.err': 'Não foi possível chegar às ligas. As tuas resoluções estão guardadas aqui.', 'lg.already': 'Já jogaste esta semana. A próxima começa na segunda-feira.', 'lg.over': 'Essa semana já acabou, por isso essas resoluções não contam. Já começou outra.', 'lg.badtime': 'Esses tempos não parecem cinco resoluções.',
            'lg.table': '{t}: esta semana', 'lg.empty': 'Ainda ninguém jogou aqui esta semana. Abre tu a tabela.', 'lg.goup': 'sobem', 'lg.godown': 'descem', 'lg.best': 'Melhor', 'lg.a5': 'Média', 'lg.name': 'Nome', 'lg.last': 'Semana passada', 'lg.this': 'Esta semana', 'lg.loading': 'A carregar…', 'lg.again': 'Tentar outra vez',
            'cl.school': 'Escola', 'cl.city': 'Cidade', 'cl.friends': 'Amigos', 'cl.all': 'Todos', 'cl.new': 'Criar um clube', 'cl.name': 'Nome do clube', 'cl.type': 'O que é', 'cl.make': 'Criar', 'cl.join': 'Entrar num clube', 'cl.code': 'Código (6 caracteres)', 'cl.joinBtn': 'Entrar', 'cl.signin': 'Entra na tua conta para criar ou entrar num clube.', 'cl.err': 'Não foi possível chegar aos clubes.',
            'cl.rank': 'Clubes esta semana', 'cl.score': 'Média das 3 melhores médias', 'cl.need': 'Jogaram {n} de 3', 'cl.none': 'Ainda nenhum clube jogou esta semana.', 'cl.members': 'Membros', 'cl.owner': 'dono', 'cl.invite': 'Código para entrar: {c}', 'cl.copy': 'Copiar', 'cl.copied': 'Copiado', 'cl.leave': 'Sair', 'cl.leaveSure': 'Sair deste clube?', 'cl.kick': 'Tirar {n}', 'cl.kickSure': 'Tirar {n}? O código do clube muda.', 'cl.duel': 'Desafiar', 'cl.vs': 'Duelo da semana', 'cl.wait': 'À espera que {n} aceite.', 'cl.asked': '{n} desafia-vos para um duelo esta semana.', 'cl.accept': 'Aceitar', 'cl.play': 'Jogar a liga desta semana', 'cl.lead': 'Vão à frente.', 'cl.behind': 'Eles vão à frente.', 'cl.notyet': 'Não jogou', 'cl.you': 'tu',
            'cl.e.bad_name': 'Escolhe outro nome, com 3 a 40 caracteres.', 'cl.e.bad_code': 'Nenhum clube tem esse código.', 'cl.e.too_many': 'Podes estar em 5 clubes, no máximo.', 'cl.e.full': 'Esse clube está cheio.', 'cl.e.busy': 'Um dos clubes já tem um desafio esta semana.', 'cl.e.rate_limited': 'Demasiadas tentativas. Espera um pouco.', 'cl.e.email_unverified': 'Confirma primeiro o teu email: segue o link que te enviámos.',
        },
        es: {
            'lg.title': 'Ligas semanales', 'lg.desc': 'Cinco mezclas iguales para todos y cinco divisiones. Los mejores suben, los últimos bajan.', 'cl.title': 'Clubes', 'cl.desc': 'Tu escuela, tu ciudad o tus amigos contra los demás, con las medias de todos en la liga.',
            'lg.tier.0': 'Bronce', 'lg.tier.1': 'Plata', 'lg.tier.2': 'Oro', 'lg.tier.3': 'Platino', 'lg.tier.4': 'Diamante', 'lg.ends': 'Acaba en {x}', 'lg.rules': 'Cinco resoluciones seguidas, media de cinco. Un intento por semana. En cada división, el mejor quinto sube y el último quinto baja.',
            'lg.start': 'Jugar esta semana', 'lg.cont': 'Continuar: resolución {n} de 5', 'lg.solve': 'Resolución {n} de 5', 'lg.pad': 'Espacio o toque para empezar y parar. Inspecciona antes.', 'lg.ok': 'Bien', 'lg.plus2': '+2', 'lg.dnf': 'DNF', 'lg.next': 'Siguiente resolución', 'lg.send': 'Enviar mi media', 'lg.sending': 'Enviando…', 'lg.avg': 'Media: {a}', 'lg.sent': 'Estás en la tabla de {t}.', 'lg.first': 'Tu primera media decide tu división.', 'lg.mine': 'Estás en {t}.', 'lg.up': '¡Has subido a {t}!', 'lg.down': 'Has bajado a {t}. Recupérala esta semana.',
            'lg.signin': 'Entra en tu cuenta para estar en la tabla. Tus cinco resoluciones esperan aquí.', 'lg.verify': 'Confirma primero tu correo: sigue el enlace que te enviamos.', 'lg.err': 'No se puede llegar a las ligas ahora mismo. Tus resoluciones están guardadas aquí.', 'lg.already': 'Ya has jugado esta semana. La próxima empieza el lunes.', 'lg.over': 'Esa semana ya acabó, así que esas resoluciones no cuentan. Ya ha empezado otra.', 'lg.badtime': 'Esos tiempos no parecen cinco resoluciones.',
            'lg.table': '{t}: esta semana', 'lg.empty': 'Aún no ha jugado nadie aquí esta semana.', 'lg.goup': 'suben', 'lg.godown': 'bajan', 'lg.best': 'Mejor', 'lg.a5': 'Media', 'lg.name': 'Nombre', 'lg.last': 'Semana pasada', 'lg.this': 'Esta semana', 'lg.loading': 'Cargando…', 'lg.again': 'Probar otra vez',
            'cl.school': 'Escuela', 'cl.city': 'Ciudad', 'cl.friends': 'Amigos', 'cl.all': 'Todos', 'cl.new': 'Crear un club', 'cl.name': 'Nombre del club', 'cl.type': 'Qué es', 'cl.make': 'Crear', 'cl.join': 'Entrar en un club', 'cl.code': 'Código (6 caracteres)', 'cl.joinBtn': 'Entrar', 'cl.signin': 'Entra en tu cuenta para crear o entrar en un club.', 'cl.err': 'No se puede llegar a los clubes ahora mismo.',
            'cl.rank': 'Clubes esta semana', 'cl.score': 'Media de las 3 mejores medias', 'cl.need': 'Han jugado {n} de 3', 'cl.none': 'Ningún club ha jugado aún esta semana.', 'cl.members': 'Miembros', 'cl.owner': 'dueño', 'cl.invite': 'Código para entrar: {c}', 'cl.copy': 'Copiar', 'cl.copied': 'Copiado', 'cl.leave': 'Salir', 'cl.leaveSure': '¿Salir de este club?', 'cl.kick': 'Quitar a {n}', 'cl.kickSure': '¿Quitar a {n}? El código del club cambia.', 'cl.duel': 'Desafiar', 'cl.vs': 'Duelo de la semana', 'cl.wait': 'Esperando a que {n} acepte.', 'cl.asked': '{n} os desafía a un duelo esta semana.', 'cl.accept': 'Aceptar', 'cl.play': 'Jugar la liga de esta semana', 'cl.lead': 'Vais por delante.', 'cl.behind': 'Ellos van por delante.', 'cl.notyet': 'No ha jugado', 'cl.you': 'tú',
            'cl.e.bad_name': 'Elige otro nombre, de 3 a 40 caracteres.', 'cl.e.bad_code': 'Ningún club tiene ese código.', 'cl.e.too_many': 'Puedes estar en 5 clubes como máximo.', 'cl.e.full': 'Ese club está lleno.', 'cl.e.busy': 'Uno de los clubes ya tiene un desafío esta semana.', 'cl.e.rate_limited': 'Demasiados intentos. Espera un poco.', 'cl.e.email_unverified': 'Confirma primero tu correo: sigue el enlace que te enviamos.',
        },
    });
    if (typeof module !== 'undefined' && module.exports) module.exports = {};

    const token = () => { try { return localStorage.getItem('chq_auth_token') || localStorage.getItem('wca_access_token'); } catch (e) { return null; } };
    async function api(path, body) {
        const tok = token(), headers = tok ? { Authorization: `Bearer ${tok}` } : {};
        if (body) headers['Content-Type'] = 'application/json';
        const res = await fetch(path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j) { const e = new Error('api'); e.code = (j && j.error && j.error.code) || 'http'; throw e; }
        return j;
    }
    const clock = ms => { if (ms === null || ms === undefined) return 'DNF'; const cs = Math.floor(ms / 10), s = Math.floor(cs / 100), c = String(cs % 100).padStart(2, '0'); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`; };
    const one = s => (s.penalty === 'DNF' ? 'DNF' : clock(s.time + (s.penalty === '+2' ? 2000 : 0)) + (s.penalty === '+2' ? '+' : ''));
    const badge = (k, size) => `<span class="lg-badge lg-${L.TIERS[k]}${size || ''}" aria-hidden="true"><svg viewBox="0 0 24 28" width="24" height="28"><path d="M12 1 23 5v9c0 6-4.6 10.6-11 13C5.6 24.600 1 20 1 14V5z"/><path class="lg-star" d="m12 7 2 4.300 4.700.6-3.500 3.200.9 4.700L12 17.500l-4.100 2.300.9-4.700-3.500-3.200 4.700-.6z"/></svg></span>`;
    const tierName = k => t('lg.tier.' + k);
    function left(ms) { const h = Math.max(0, Math.floor(ms / 3600000)); return h >= 48 ? `${Math.floor(h / 24)} d` : h ? `${h} h` : `${Math.max(1, Math.floor(ms / 60000))} min`; }

    // ---- leagues ------------------------------------------------------------------------------
    function mountLeague(el) {
        const week = () => L.weekOf();
        const S = { view: 'table', tier: null, last: false, data: null, err: false, msg: '', timer: null, pend: null, busy: false };
        const mine = () => { const r = TR.load('league', {}); return r.week === week() ? r : { week: week(), solves: [], sent: false }; };
        const keep = r => TR.save('league', r);
        async function load() {
            S.err = false; S.data = null; render();
            try {
                S.data = await api(`/api/auth/league?week=${S.last ? L.weekBefore(week()) : week()}${S.tier === null ? '' : '&tier=' + S.tier}`);
                if (S.data.me.played) { const r = mine(); if (!r.sent) { r.sent = true; keep(r); } }
            } catch (e) { S.err = true; }
            if (S.view === 'table') render();
        }
        async function send() {
            const r = mine();
            if (r.solves.length !== 5 || r.sent || S.busy) return;
            if (!token()) { S.msg = t('lg.signin'); render(); return; }
            S.busy = true; S.msg = t('lg.sending'); render();
            try { const j = await api('/api/auth/league', { week: r.week, solves: r.solves }); r.sent = true; keep(r); S.tier = j.tier; S.msg = t('lg.sent', { t: tierName(j.tier) }); if (root.CubingCollection) S.msg += ` ${root.CubingCollection.won(j.coins)}`; }
            catch (e) {
                const k = { already: 'lg.already', email_unverified: 'lg.verify', bad_week: 'lg.over', bad_time: 'lg.badtime' }[e.code];
                if (e.code === 'already') { r.sent = true; keep(r); }
                S.msg = t(k || 'lg.err');
            }
            S.busy = false; S.view = 'table'; load();
        }
        function table() {
            const D = S.data;
            if (S.err) return `<p class="tr-muted">${esc(t('lg.err'))}</p><button type="button" class="tr-chip" data-a="reload">${esc(t('lg.again'))}</button>`;
            if (!D) return `<p class="tr-muted">${esc(t('lg.loading'))}</p>`;
            if (!D.entries.length) return `<p class="tr-muted">${esc(t('lg.empty'))}</p>`;
            const cut = (txt, cls) => `<tr class="lg-cut ${cls}"><td colspan="4"><span>${txt}</span></td></tr>`;
            return `<table class="tr-table lg-table"><thead><tr><th>#</th><th>${esc(t('lg.name'))}</th><th>${esc(t('lg.a5'))}</th><th>${esc(t('lg.best'))}</th></tr></thead><tbody>${D.entries.map((e, i) =>
                `${D.down && i === D.count - D.down ? cut('▼ ' + esc(t('lg.godown')), 'is-down') : ''}<tr class="${e.me ? 'is-me' : ''}"><td>${e.rank || '–'}</td><td>${esc(e.name)}</td><td class="num"><b>${clock(e.avg)}</b></td><td class="num">${clock(e.best)}</td></tr>${D.up && i === D.up - 1 ? cut('▲ ' + esc(t('lg.goup')), 'is-up') : ''}`).join('')}</tbody></table>`;
        }
        function render() {
            if (S.timer) { S.timer.destroy(); S.timer = null; }
            const r = mine(), D = S.data, done = r.solves.length;
            if (S.view === 'play' && done < 5) {
                const scr = L.scrambles(r.week)[done];
                el.innerHTML = `<div class="tr-panel tr-center"><p class="tr-label">${esc(t('lg.solve', { n: done + 1 }))}</p><p class="tr-scramble">${esc(scr)}</p>${TR.netSvg(TR.faces(TR.scrambled(scr)), scr)}
                    <button type="button" class="tr-clock" data-pad="1"${S.pend ? ' disabled' : ''}><span class="tr-time">${S.pend ? clock(S.pend) : '0.00'}</span></button>
                    ${S.pend ? `<div class="tr-answers"><button type="button" class="btn btn-secondary" data-pen="DNF">${esc(t('lg.dnf'))}</button><button type="button" class="btn btn-secondary" data-pen="+2">${esc(t('lg.plus2'))}</button><button type="button" class="btn btn-primary" data-pen="">${esc(t('lg.ok'))}</button></div>` : `<p class="tr-muted">${esc(t('lg.pad'))}</p>`}
                    <div class="tr-strip">${r.solves.map(s => `<span class="tr-chip" aria-pressed="false">${one(s)}</span>`).join('')}</div></div>`;
                if (!S.pend) S.timer = TR.timer({ el: el.querySelector('.tr-time'), pad: el.querySelector('[data-pad]'), active: () => TR.visible(el), onStop: ms => { S.pend = Math.round(ms); render(); const b = el.querySelector('[data-pen=""]'); if (b) setTimeout(() => b.focus(), 400); } });
                return;
            }
            const tier = S.tier !== null ? S.tier : D ? D.tier : 0, me = D ? D.me : null;
            const note = !me || me.tier === null ? (r.sent ? '' : t('lg.first')) : me.move > 0 ? t('lg.up', { t: tierName(me.tier) }) : me.move < 0 ? t('lg.down', { t: tierName(me.tier) }) : t('lg.mine', { t: tierName(me.tier) });
            const avg = done === 5 ? L.ao5(r.solves) : null;
            el.innerHTML = `<section class="tr-panel lg-head">${badge(me && me.tier !== null ? me.tier : tier, ' is-big')}<div><h2 class="evo-h">${esc(me && me.tier !== null ? tierName(me.tier) : t('lg.title'))}</h2><p>${esc(note)}</p><p class="tr-muted">${esc(t('lg.ends', { x: left(L.endOf(week()) - Date.now()) }))} · ${esc(week())}</p></div>
                    <div class="lg-act">${r.sent ? (done === 5 ? `<b class="lg-avg">${esc(t('lg.avg', { a: clock(avg) }))}</b>` : '') : done === 5 ? `<b class="lg-avg">${esc(t('lg.avg', { a: clock(avg) }))}</b><button type="button" class="btn btn-primary" data-a="send"${S.busy ? ' disabled' : ''}>${esc(t('lg.send'))}</button>` : `<button type="button" class="btn btn-primary" data-a="play">${esc(done ? t('lg.cont', { n: done + 1 }) : t('lg.start'))}</button>`}</div></section>
                ${done === 5 ? `<div class="tr-strip">${r.solves.map(s => `<span class="tr-chip">${one(s)}</span>`).join('')}</div>` : ''}
                ${S.msg ? `<p class="tr-panel" role="status">${esc(S.msg)}</p>` : ''}
                <div class="lg-tiers">${L.TIERS.map((_, k) => `<button type="button" class="lg-tier" data-tier="${k}" aria-pressed="${k === tier}">${badge(k)}<span>${esc(tierName(k))}</span></button>`).join('')}</div>
                <section class="tr-panel"><div class="day-top"><p class="tr-label">${esc(tierName(tier))}</p><div class="tr-seg"><button type="button" class="tr-chip" data-a="this" aria-pressed="${!S.last}">${esc(t('lg.this'))}</button><button type="button" class="tr-chip" data-a="last" aria-pressed="${S.last}">${esc(t('lg.last'))}</button></div></div>${table()}</section>
                <p class="tr-muted">${esc(t('lg.rules'))}</p>`;
        }
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
            if (d.pen !== undefined && S.pend) { const r = mine(); r.solves.push({ time: S.pend, penalty: d.pen }); S.pend = null; keep(r); if (r.solves.length === 5) { S.view = 'table'; render(); send(); } else render(); }
            else if (d.tier !== undefined) { S.tier = +d.tier; load(); }
            else if (d.a === 'play') { S.view = 'play'; S.msg = ''; render(); }
            else if (d.a === 'send') send();
            else if (d.a === 'reload') load();
            else if (d.a === 'this' || d.a === 'last') { S.last = d.a === 'last'; load(); }
        });
        const onAuth = () => { S.msg = ''; S.tier = null; if (S.view === 'table') load(); };
        document.addEventListener('chq-auth-changed', onAuth);
        load();
        return { pause() { if (S.timer) S.timer.stop(); }, leave() { if (S.timer) S.timer.destroy(); document.removeEventListener('chq-auth-changed', onAuth); } };
    }

    // ---- clubs ---------------------------------------------------------------------------------
    function mountClubs(el) {
        const S = { mine: null, rank: null, type: '', msg: '', err: false, sure: '' };
        async function load() {
            S.err = false;
            try { const r = await Promise.all([api(`/api/social/club-ranking${S.type ? '?type=' + S.type : ''}`), token() ? api('/api/social/clubs').catch(() => ({ clubs: [] })) : { clubs: [] }]); S.rank = r[0].clubs; S.mine = r[1].clubs; } catch (e) { S.err = true; }
            render();
        }
        async function act(path, body, after) {
            S.msg = ''; S.sure = '';
            try { const j = await api('/api/social/' + path, body); if (after) after(j); await load(); }
            catch (e) { const k = 'cl.e.' + e.code, s = t(k); S.msg = s === k ? t('cl.err') : s; render(); }
        }
        const icon = ty => ({ school: 'M12 3 1 9l11 6 9-4.900V17h2V9zM5 13.200v4L12 21l7-3.800v-4L12 17z', city: 'M3 21V9l6-3v3l6-3v5h6v10zm4-3h2v-3H7zm5 0h2v-3h-2zm5 0h2v-3h-2z', friends: 'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8m7.500 0a3.500 3.500 0 1 0 0-7 5.500 5.500 0 0 1 0 7M1 20c0-4 4-6 8-6s8 2 8 6zm18 0h4c0-3-2-5-5-5.700 1 1.400 1 3 1 5.700' })[ty] || '';
        const ico = ty => `<svg class="cl-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="${icon(ty)}"/></svg>`;
        const scoreOf = c => (c.avg !== null ? clock(c.avg) : t('cl.need', { n: c.n }));
        function duelHtml(c) {
            const d = c.duel; if (!d) return '';
            if (!d.on) return `<div class="cl-duel"><p>${esc(t(d.mine ? 'cl.wait' : 'cl.asked', { n: d.name }))}</p>${!d.mine && c.owner ? `<button type="button" class="btn btn-primary" data-duel="${esc(c.id)}" data-opp="${esc(d.id)}">${esc(t('cl.accept'))}</button>` : ''}</div>`;
            const lead = c.avg !== null && d.avg !== null && c.avg !== d.avg ? (c.avg < d.avg ? 'cl.lead' : 'cl.behind') : '';
            return `<div class="cl-duel"><p class="tr-label">${esc(t('cl.vs'))}</p><div class="cl-vs"><div><span>${esc(c.name)}</span><b>${esc(scoreOf(c))}</b></div><i>VS</i><div><span>${esc(d.name)}</span><b>${esc(scoreOf(d))}</b></div></div>${lead ? `<p class="${lead === 'cl.lead' ? 'tr-ok' : 'tr-warn'}">${esc(t(lead))}</p>` : ''}</div>`;
        }
        function clubHtml(c) {
            return `<section class="tr-panel cl-club"><div class="day-top"><h2 class="evo-h">${ico(c.type)} ${esc(c.name)}</h2><b class="lg-avg" title="${esc(t('cl.score'))}">${esc(scoreOf(c))}</b></div>
                <p>${esc(t('cl.invite', { c: c.code }))} <button type="button" class="tr-chip" data-copy="${esc(c.code)}">${esc(t(S.copied === c.code ? 'cl.copied' : 'cl.copy'))}</button></p>
                ${duelHtml(c)}
                <p class="tr-label">${esc(t('cl.members'))} · ${c.members.length}</p>
                <table class="tr-table lg-table"><tbody>${c.members.map(m => `<tr class="${m.me ? 'is-me' : ''}"><td>${esc(m.name)}${m.owner ? ` <small class="tr-muted">${esc(t('cl.owner'))}</small>` : ''}</td><td class="num">${m.avg === null ? `<span class="tr-muted">${esc(t('cl.notyet'))}</span>` : clock(m.avg)}</td>${c.owner ? `<td class="cl-x">${m.me ? '' : `<button type="button" class="day-x" data-kick="${esc(m.uid)}" data-club="${esc(c.id)}" data-name="${esc(m.name)}" aria-label="${esc(t('cl.kick', { n: m.name }))}">×</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>
                <div class="tr-strip"><button type="button" class="tr-chip" data-a="league">${esc(t('cl.play'))}</button><button type="button" class="tr-chip" data-leave="${esc(c.id)}">${esc(t('cl.leave'))}</button></div></section>`;
        }
        function render() {
            const mine = S.mine || [], owned = mine.find(c => c.owner && !(c.duel && c.duel.on));
            const forms = `<div class="cl-forms"><form class="tr-panel" data-join><p class="tr-label">${esc(t('cl.join'))}</p><input type="text" class="form-input" name="code" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="${esc(t('cl.code'))}" aria-label="${esc(t('cl.code'))}" required><button class="btn btn-primary">${esc(t('cl.joinBtn'))}</button></form>
                <form class="tr-panel" data-new><p class="tr-label">${esc(t('cl.new'))}</p><input type="text" class="form-input" name="cname" minlength="3" maxlength="40" placeholder="${esc(t('cl.name'))}" aria-label="${esc(t('cl.name'))}" required><select class="form-input" name="type" aria-label="${esc(t('cl.type'))}">${['school', 'city', 'friends'].map(k => `<option value="${k}">${esc(t('cl.' + k))}</option>`).join('')}</select><button class="btn btn-primary">${esc(t('cl.make'))}</button></form></div>`;
            const rank = S.err ? `<p class="tr-muted">${esc(t('cl.err'))}</p><button type="button" class="tr-chip" data-a="reload">${esc(t('lg.again'))}</button>` : !S.rank ? `<p class="tr-muted">${esc(t('lg.loading'))}</p>` : !S.rank.length ? `<p class="tr-muted">${esc(t('cl.none'))}</p>`
                : `<table class="tr-table lg-table"><tbody>${S.rank.map(c => { const me = mine.some(m => m.id === c.id); return `<tr class="${me ? 'is-me' : ''}"><td>${c.rank || '–'}</td><td><span class="cl-name">${ico(c.type)} ${esc(c.name)}</span></td><td class="num">${c.avg !== null ? `<b>${clock(c.avg)}</b>` : `<small class="tr-muted">${esc(t('cl.need', { n: c.n }))}</small>`}</td>${owned ? `<td>${me ? '' : `<button type="button" class="tr-chip" data-duel="${esc(owned.id)}" data-opp="${esc(c.id)}">${esc(t('cl.duel'))}</button>`}</td>` : ''}</tr>`; }).join('')}</tbody></table>`;
            el.innerHTML = `${S.msg ? `<p class="tr-panel tr-bad" role="status">${esc(S.msg)}</p>` : ''}${S.sure ? `<div class="tr-panel" role="alertdialog"><p>${esc(S.sure.text)}</p><div class="tr-strip"><button type="button" class="btn btn-primary" data-a="yes">${esc(S.sure.yes)}</button><button type="button" class="btn btn-secondary" data-a="no">✕</button></div></div>` : ''}
                ${mine.map(clubHtml).join('')}
                <section class="tr-panel"><div class="day-top"><p class="tr-label">${esc(t('cl.rank'))}</p><div class="tr-seg">${['', 'school', 'city', 'friends'].map(k => `<button type="button" class="tr-chip" data-type="${k}" aria-pressed="${k === S.type}">${esc(t('cl.' + (k || 'all')))}</button>`).join('')}</div></div>${rank}<p class="tr-muted">${esc(t('cl.score'))}</p></section>
                ${token() ? forms : `<p class="tr-panel">${esc(t('cl.signin'))}</p>`}`;
        }
        el.addEventListener('submit', e => {
            e.preventDefault(); const f = e.target;
            if ('join' in f.dataset) act('join-club', { code: f.elements.code.value });
            else if ('new' in f.dataset) act('create-club', { name: f.elements.cname.value, type: f.elements.type.value });
        });
        el.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
            if (d.type !== undefined && b.type === 'button') { S.type = d.type; load(); }
            else if (d.duel) act('challenge-club', { id: d.duel, opponent: d.opp });
            else if (d.leave) { S.sure = { text: t('cl.leaveSure'), yes: t('cl.leave'), go: () => act('leave-club', { id: d.leave }) }; render(); el.scrollIntoView({ block: 'start' }); }
            else if (d.kick) { S.sure = { text: t('cl.kickSure', { n: d.name }), yes: t('cl.kick', { n: d.name }), go: () => act('remove-from-club', { id: d.club, uid: d.kick }) }; render(); el.scrollIntoView({ block: 'start' }); }
            else if (d.copy) { if (navigator.clipboard) navigator.clipboard.writeText(d.copy).then(() => { S.copied = d.copy; render(); }, () => {}); }
            else if (d.a === 'yes' && S.sure) S.sure.go(); else if (d.a === 'no') { S.sure = ''; render(); }
            else if (d.a === 'league' && root.TRHub) root.TRHub.openTrainer('league');
            else if (d.a === 'reload') load();
        });
        const onAuth = () => load();
        document.addEventListener('chq-auth-changed', onAuth);
        render(); load();
        return { leave() { document.removeEventListener('chq-auth-changed', onAuth); } };
    }
    TR.register({ id: 'league', cat: 'social', title: 'lg.title', desc: 'lg.desc', mount: mountLeague });
    TR.register({ id: 'clubs', cat: 'social', title: 'cl.title', desc: 'cl.desc', mount: mountClubs });
})(typeof window !== 'undefined' ? window : globalThis);
