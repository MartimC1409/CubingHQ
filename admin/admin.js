/* ============================================================
   CubingHQ — admin panel
   ------------------------------------------------------------
   A page of its own: it shares no script with the site, and the headers
   it is served with let it load and talk to nothing but this origin.

   This file is the way in, the address of each screen (#bugs/<id>), what
   they are built with, on window.Panel, and the one question asked over
   and over while the panel is open: what is going on. The screens
   themselves are in home.js, agents.js, changes.js, items.js, site.js,
   accounts.js, stats.js and settings.js, what they draw charts with in
   charts.js, and who is on the site now, with its globe, in online.js.

   Everything on screen is built with el(), which puts text in as text.
   What people and agents write ends up here, so there is no HTML from
   strings anywhere in this folder, and scripts/test_admin_page.js keeps it
   that way.
   ============================================================ */
(function () {
    'use strict';

    const THEME_KEY = 'chq_admin_theme';
    const root = document.documentElement;
    const $ = (id) => document.getElementById(id);

    const stored = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
    // The site's own sign-in, whichever kind it was.
    const siteToken = () => stored('chq_auth_token') || stored('wca_access_token');

    function applyTheme(theme) {
        const chosen = theme === 'light' || theme === 'dark';
        if (chosen) root.dataset.theme = theme;
        else delete root.dataset.theme;
        // The strip a phone draws around the page: the --bg of the sheet.
        for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = { light: '#f2f5f3', dark: '#070b0a' }[chosen ? theme : meta.media.includes('dark') ? 'dark' : 'light'];
    }
    applyTheme(stored(THEME_KEY));

    /** el('p', {class: 'soft', onclick: f}, 'text', node, ...) */
    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(props || {})) {
            if (value === false || value == null) continue;
            if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
            else node.setAttribute(key, value === true ? '' : value);
        }
        node.append(...children.filter(child => child != null && child !== false));
        return node;
    }

    const SVG = 'http://www.w3.org/2000/svg';
    /** The same for a drawing; what is in it is described by its `aria-label`, or it is hidden. */
    function svg(tag, props, ...children) {
        const node = document.createElementNS(SVG, tag);
        for (const [key, value] of Object.entries(props || {})) if (value != null && value !== false) node.setAttribute(key, value);
        node.append(...children.filter(child => child != null && child !== false));
        return node;
    }
    // Lines on a 24 by 24 square.
    const ICONS = {
        home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', agents: 'M12 4V2M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM9 13v1M15 13v1M12 8V4',
        pull: 'M6 8v8M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 16v-6a3 3 0 0 0-3-3h-4M13 4l-3 3 3 3',
        bug: 'M8 9a4 4 0 0 1 8 0M7 9h10v5a5 5 0 0 1-10 0zM12 9v10M3 13h4M17 13h4M4 7l3 3M20 7l-3 3M4 20l3-3M20 20l-3-3', idea: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.6-1 1.200-1 2H9c0-.8-.3-1.400-1-2z',
        site: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', history: 'M4 5v5h5M4.500 14a8 8 0 1 0 1-7L4 10M12 8v4l3 2',
        settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', more: 'M5 12h.01M12 12h.01M19 12h.01', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
        play: 'M8 5v14l11-7z', stop: 'M7 7h10v10H7z', check: 'M5 13l4 4L19 7', warning: 'M12 4 2.500 20h19zM12 10v4M12 17h.01', merge: 'M7 8v8M7 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 8c0 3 4 4 8 4',
        users: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20a6.500 6.500 0 0 1 13 0M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500a6 6 0 0 1 3.500 5.500', timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2 2M10 2h4', screen: 'M4 5h16v11H4zM9 20h6M12 16v4', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18',
        back: 'M15 5l-7 7 7 7', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', chart: 'M4 20h16M7 16v-4M12 16V6M17 16V9', money: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.500 9a4 4 0 1 0 0 6M7 11h6M7 13.500h5', filter: 'M4 6h16M7 12h10M10 18h4',
    };
    const icon = (name) => svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d: ICONS[name] }));

    /* ---- talking to the server ------------------------------------ */

    async function api(action, { method = 'GET', body, query, asSiteUser } = {}) {
        const headers = {};
        if (method !== 'GET') { headers['Content-Type'] = 'application/json'; headers['X-CHQ-Admin'] = '1'; }
        if (asSiteUser && siteToken()) headers.Authorization = `Bearer ${siteToken()}`;
        let res, data;
        try {
            res = await fetch(`/api/admin/${action}${query ? `?${new URLSearchParams(query)}` : ''}`, {
                method, headers, cache: 'no-store', credentials: 'same-origin',
                body: method === 'GET' ? undefined : JSON.stringify(body || {}),
            });
        } catch (e) {
            throw Object.assign(new Error('Sem ligação ao servidor. Confirma a internet e tenta outra vez.'), { code: 'offline' });
        }
        try { data = await res.json(); } catch (e) { data = null; }
        if (res.ok && data) return data;
        const error = (data && data.error) || {};
        throw Object.assign(new Error(error.message || 'O servidor não respondeu como devia. Tenta outra vez.'),
            error, { status: res.status });
    }

    /* ---- screens --------------------------------------------------- */

    let screen = '';
    // Grows with every screen, so an answer that comes late can tell it is
    // no longer wanted.
    let visit = 0;
    let cleanups = [];
    /** Runs when this screen is left: timers, mostly. */
    const onLeave = (fn) => cleanups.push(fn);

    function show(name, title, ...children) {
        cleanups.splice(0).forEach(fn => fn());
        visit++;
        screen = name;
        const heading = el('h1', { tabindex: '-1' }, title);
        const inside = name === 'inside';
        const { section, within } = address();
        $('view').replaceChildren(el('div', { class: 'head' }, inside && within && backLink(section), heading, el('div', { class: 'actions lead' })), ...(inside ? children : [el('div', { class: 'card door' }, ...children.filter(Boolean))]));
        for (const id of ['side', 'tabs', 'bell']) $(id).hidden = !inside;
        root.classList.toggle('is-inside', inside);
        openSide(false);
        if (!inside) { $('working').hidden = true; if ($('news').matches(':popover-open')) $('news').hidePopover(); $('toasts').replaceChildren(); }
        titled(title);
        scrollTo(0, 0);
        heading.focus({ preventScroll: true });
    }
    const announce = (text) => { $('live').textContent = text; };
    /** What this screen is mostly for, next to its title. */
    const lead = (...nodes) => $('view').querySelector('.lead').replaceChildren(...nodes.filter(Boolean));
    // Opened from a phone's home screen the panel has no browser around it,
    // so the way back has to be on the page.
    const backLink = (section) => {
        const name = [...document.querySelector(`#nav a[href="#${section}"]`).childNodes].find(n => n.nodeType === 3).data.trim();
        return link(section, { class: 'btn round back', 'aria-label': `Voltar a ${name}` }, icon('back'), el('span', { class: 'back-word' }, name));
    };
    /** For what belongs to another entry of the menu than its address says. */
    const backTo = (section) => { $('view').querySelector('.back').replaceWith(backLink(section)); lightUp(section); };
    let unread = 0, called = '';
    function titled(text = called) {
        called = text;
        document.title = `${unread ? `(${unread}) ` : ''}${text} · Painel do CubingHQ`;
    }

    async function boot(notice) {
        show('loading', 'A abrir o painel…');
        try {
            enter(await api('me', { asSiteUser: true }));
        } catch (err) {
            if (err.code === 'not_configured') setup(err);
            else if (err.status === 401) (siteToken() ? askPassword : askSignIn)(notice);
            else failed(err);
        }
    }

    function failed(err) {
        show('error', 'Não consegui abrir o painel',
            el('p', { class: 'problem' }, err.message),
            el('button', { type: 'button', class: 'btn main', onclick: () => boot() }, 'Tentar outra vez'));
    }

    function askSignIn(notice) {
        show('signin', 'Entra na tua conta',
            notice && el('p', { class: 'notice' }, notice),
            el('p', {}, 'O painel usa a tua conta do CubingHQ. Entra no site e depois volta a esta página.'),
            el('a', { class: 'btn main', href: '/', onclick: comeBack }, 'Ir para o CubingHQ'));
    }
    /** Asks the site to bring them back here once they are signed in (app.js, goBackSignedIn). */
    function comeBack() {
        try { sessionStorage.setItem('chq_return', JSON.stringify({ to: location.pathname, at: Date.now() })); } catch (e) { /* private mode: they find their own way */ }
    }

    function askPassword(notice) {
        const problem = el('p', { class: 'problem', role: 'alert', id: 'password-problem' });
        const input = el('input', {
            id: 'password', name: 'password', type: 'password', required: true,
            autocomplete: 'current-password', 'aria-describedby': 'password-problem',
        });
        const reveal = el('button', { type: 'button', class: 'btn', 'aria-controls': 'password', onclick: () => {
            const hidden = input.type === 'password';
            input.type = hidden ? 'text' : 'password';
            reveal.textContent = hidden ? 'Esconder password' : 'Mostrar password';
        } }, 'Mostrar password');
        const button = el('button', { class: 'btn main' }, 'Entrar');
        async function submit(event) {
            event.preventDefault();
            button.disabled = true;
            problem.textContent = '';
            try {
                enter(await api('login', { method: 'POST', body: { password: input.value }, asSiteUser: true }));
            } catch (err) {
                if (err.code === 'not_admin') return noAccess(err);
                if (err.code === 'not_configured') return setup(err);
                if (err.status === 401) return askSignIn(err.message);
                problem.textContent = err.message;
                button.disabled = false;
                input.select();
            }
        }
        show('password', 'Entrar no painel', notice && el('p', { class: 'notice' }, notice), el('form', { class: 'narrow', onsubmit: submit },
            el('label', { class: 'field', for: 'password' }, 'Password do painel', input),
            problem, el('div', { class: 'actions' }, button, reveal)));
        input.focus();
        if (notice) announce(notice);
    }

    function noAccess(err) {
        show('denied', 'Esta conta não tem acesso',
            el('p', {}, 'Para lhe dar acesso, junta este identificador à variável ADMIN_UIDS na Vercel, no ambiente Production, e publica de novo.'),
            copyable(err.uid),
            el('p', { class: 'soft' }, 'Se esta não é a tua conta, sai dela no site e entra com a certa.'),
            el('a', { class: 'btn', href: '/' }, 'Ir para o CubingHQ'));
    }

    function copyable(value) {
        const button = el('button', { type: 'button', class: 'btn', onclick: copy }, 'Copiar');
        async function copy() {
            try { await navigator.clipboard.writeText(value); button.textContent = 'Copiado'; } catch (e) { button.textContent = 'Seleciona e copia à mão'; }
            announce(button.textContent);
        }
        return el('div', {}, el('code', { class: 'value' }, value), el('div', { class: 'actions' }, button));
    }

    /* ---- before the panel is configured ----------------------------- */

    // Made here, with the browser's own generator, and sent nowhere.
    const makeSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');

    function setup(err) {
        const steps = (err.problems || []).map(({ name, problem }) => {
            const item = el('li', {}, el('h2', {}, name), problem === 'invalid' && el('p', { class: 'problem' }, 'Já existe, mas o valor não serve. Troca-o.'));
            if (name === 'ADMIN_UIDS') {
                if (err.uid) item.append(el('p', {}, 'O identificador da tua conta:'), copyable(err.uid));
                else item.append(el('p', {}, 'Entra na tua conta do CubingHQ e volta a esta página para veres aqui o teu identificador.'), el('a', { class: 'btn', href: '/', onclick: comeBack }, 'Ir para o CubingHQ'));
            } else if (name === 'ADMIN_PASSWORD') {
                item.append(el('p', {}, 'Escolhe uma password só para o painel, com pelo menos 12 caracteres, e escreve-a no valor da variável. Não uses a de outra conta nem a dos painéis antigos.'));
            } else if (name === 'ADMIN_SESSION_SECRET') {
                item.append(el('p', {}, 'Cria a variável com este valor. Foi criado agora neste browser, não é enviado a ninguém e não precisas de o guardar em mais lado nenhum.'), copyable(makeSecret()));
            } else {
                item.append(el('p', {}, 'O site já costuma ter esta variável. Confirma na Vercel que existe no ambiente Production.'));
            }
            return item;
        });
        show('setup', 'Falta configurar o painel',
            el('p', {}, 'Cria estas variáveis no projeto da Vercel, em Settings, Environment Variables, só no ambiente Production. Depois publica de novo.'),
            el('section', { class: 'card' }, el('ol', { class: 'steps' }, ...steps)));
    }

    /* ---- inside ------------------------------------------------------ */

    const inLisbon = (options) => new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', ...options });
    const dateTime = inLisbon({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const day = inLisbon({ day: 'numeric', month: 'short', year: 'numeric' });
    const time = inLisbon({ hour: '2-digit', minute: '2-digit' });
    /** How long ago, as somebody would say it; after a day, the date. */
    function ago(at) {
        const minutes = Math.floor((Date.now() - at) / 60000);
        if (minutes < 1) return 'agora mesmo';
        if (minutes < 60) return `há ${minutes} min`;
        return minutes < 24 * 60 ? `há ${Math.floor(minutes / 60)} h` : dateTime.format(at);
    }
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    let me = null;
    const screens = {};

    function enter(who) {
        me = who;
        go();
        pulse();
    }

    // Screens that belong to another one of the menu.
    const OWNER = { lancar: 'agentes', agente: 'agentes', 'novo-bug': 'bugs', 'nova-ideia': 'ideias' };
    /** What the address asks for: #name or #name/what/it/is/about, and the entry of the menu it is under. */
    function address() {
        const [name, ...params] = location.hash.slice(1).split('/');
        const known = Object.hasOwn(screens, name) ? name : 'inicio', section = OWNER[known] || known;
        return { known, params: params.map(param => (/^[A-Za-z0-9-]*$/.test(param) ? param : '')), section, within: section !== known || (known !== 'inicio' && params.some(Boolean)) };
    }
    function go() {
        const { known, params, section } = address();
        screens[known](...params);
        lightUp(section);
    }
    function lightUp(section) {
        for (const a of document.querySelectorAll('#nav a, #tabs a')) {
            if (a.hash === `#${section}`) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        }
        $('more').classList.toggle('is-current', !document.querySelector('#tabs [aria-current]'));
    }
    const isInside = () => screen === 'inside';

    /** On a phone the menu is behind “Mais”. */
    function openSide(open) {
        const side = $('side'), was = side.classList.contains('is-open');
        side.classList.toggle('is-open', open);
        $('more').setAttribute('aria-expanded', String(open));
        if (open) side.querySelector('a').focus();
        else if (was && side.contains(document.activeElement)) $('more').focus();
    }

    /* ---- what is going on ------------------------------------------------ */

    const SOON = 5000, LATER = 20000, IDLE_MS = 15 * 60 * 1000;
    const SEEN_KEY = 'chq_admin_seen';
    const NEWS = {
        'run-started': ['play', 'Começou a trabalhar'], 'run-done': ['check', 'Acabou'], 'run-stopped': ['stop', 'Parou'], 'run-waiting': ['timer', 'Ficou pendente'], 'run-resumed': ['play', 'Retomou o trabalho'], 'change-ready': ['pull', 'Trouxe uma proposta'],
        'pull-again': ['agents', 'Pedida outra vez, porque chocava com outra alteração'],
        'pull-fixed': ['check', 'Correção junta ao pull request'],
        'pull-opened': ['pull', 'Pull request aberto'], merged: ['merge', 'Merge feito'], published: ['check', 'Já está no site'], 'release-problem': ['warning', 'Problema na publicação'],
    };
    let latest = null, watchers = [], timer = 0, asking = false, touched = Date.now(), slow = false;

    /** Calls fn with what is going on, now and at every change, until this screen is left. */
    function onLive(fn) {
        watchers.push(fn);
        onLeave(() => { watchers = watchers.filter(w => w !== fn); });
        if (latest) fn(latest);
    }
    /** For a screen that asks by itself what matters to it. */
    function slowDown() { slow = true; onLeave(() => { slow = false; pulse(); }); }

    // Left alone with nothing to follow, it stops asking, and the session ends as it should.
    const inFront = () => isInside() && document.visibilityState === 'visible', rested = () => Date.now() - touched >= IDLE_MS;
    const needed = () => inFront() && ((latest && latest.runs.length > 0) || !rested());
    /** For a screen that asks by itself: whether there is somebody to ask for. */
    const attended = () => inFront() && !rested();
    async function pulse() {
        clearTimeout(timer);
        if (asking || !needed()) return;
        asking = true;
        try {
            const data = await api('live');
            if (isInside()) { tellNews(data.feed); latest = data; drawLive(); watchers.forEach(fn => fn(data)); }
        } catch (err) {
            // The screens say what they could not load; this only tries again.
            if (isInside()) sessionOver(err);
        } finally {
            asking = false;
            clearTimeout(timer);
            timer = setTimeout(pulse, latest && atWork(latest.runs).length && !slow ? SOON : LATER);
        }
    }

    /** The others wait for the plan's usage to come back. */
    const atWork = (runs) => runs.filter(run => run.status !== 'waiting');
    function drawLive() {
        const { runs, feed, waiting } = latest, working = atWork(runs).length, many = working || runs.length;
        const seen = stored(SEEN_KEY) || '';
        unread = feed.filter(line => line.id > seen).length;
        titled();
        $('working').hidden = !runs.length;
        $('working').replaceChildren(el('span', { class: 'dot' }), el('span', {}, String(many), el('span', { class: 'working-who' }, many === 1 ? ' agente' : ' agentes'), working ? ' a trabalhar' : many === 1 ? ' pendente' : ' pendentes'));
        $('working').classList.toggle('is-waiting', !working);
        $('bell').replaceChildren(icon('bell'), ...(unread ? [el('span', { class: 'count' }, String(unread))] : []));
        $('bell').setAttribute('aria-label', unread ? `Notícias, ${plural(unread, 'nova', 'novas')}` : 'Notícias');
        for (const [hash, n, words] of [['#agentes', runs.length, working ? 'a trabalhar' : 'pendentes'], ['#alteracoes', waiting, 'à tua espera']]) {
            for (const a of document.querySelectorAll(`#nav a[href="${hash}"], #tabs a[href="${hash}"]`)) {
                a.querySelector('.count')?.remove();
                if (n) a.append(el('span', { class: 'count' }, String(n), el('span', { class: 'unseen' }, ` ${words}`)));
            }
        }
        if ($('news').matches(':popover-open')) drawNews();
    }
    const newsRows = (feed) => el('ul', { class: 'feed' }, ...feed.map((line) => {
        const [picture, words] = NEWS[line.what] || ['bell', line.what];
        return el('li', { class: line.what === 'release-problem' && 'is-bad' }, link(line.to, { class: 'feed-row' }, el('span', { class: 'feed-icon' }, icon(picture)),
            el('span', { class: 'feed-text' }, el('strong', {}, words), el('span', {}, line.title)), el('time', { class: 'soft', datetime: new Date(line.at).toISOString() }, ago(line.at))));
    }));
    function drawNews() {
        const { feed } = latest || { feed: [] };
        $('news').replaceChildren(el('h2', {}, 'Notícias'), feed.length ? newsRows(feed) : el('p', { class: 'soft' }, 'Ainda não aconteceu nada. Aqui aparece o que os agentes vão fazendo e o que é publicado.'));
        if (feed.length) { try { localStorage.setItem(SEEN_KEY, feed[0].id); } catch (e) { /* private mode: they show as new next time */ } }
    }
    /** What came since the last time, in a corner for a while. */
    function tellNews(feed) {
        if (!latest) return;
        const last = latest.feed.length ? latest.feed[0].id : '';
        const fresh = feed.filter(line => line.id > last && !['run-started', 'run-resumed'].includes(line.what)).slice(0, 3);
        if (!fresh.length || $('news').matches(':popover-open')) return;
        const toast = el('div', { class: 'toast' }, newsRows(fresh), el('button', { type: 'button', class: 'btn round', 'aria-label': 'Fechar', onclick: () => toast.remove() }, icon('close')));
        $('toasts').append(toast);
        announce(fresh.map(line => `${(NEWS[line.what] || [])[1]}: ${line.title}`).join('. '));
        setTimeout(() => toast.remove(), 12000);
    }

    /**
     * A screen that asks the server before it has anything to show: loading,
     * then what render() makes of the answer, or the reason and another try.
     * @param render  (data, rename) => nodes; an empty answer is up to it too
     * @returns a function that asks and draws again
     */
    function page(title, load, render) {
        const body = el('div');
        show('inside', title, body);
        const mine = visit;
        const heading = $('view').querySelector('h1');
        const rename = (text) => { heading.textContent = text; titled(text); };
        const put = (...nodes) => {
            const lostFocus = body.contains(document.activeElement);
            body.replaceChildren(...nodes.flat().filter(Boolean));
            if (lostFocus) heading.focus({ preventScroll: true });
        };
        async function draw({ quietly = false } = {}) {
            if (!quietly) put(el('p', { class: 'soft' }, 'A carregar…'));
            try {
                const data = await load();
                if (mine === visit) put(...render(data, rename));
            } catch (err) {
                if (mine !== visit || sessionOver(err)) return;
                put(problem(err), button('Tentar outra vez', () => draw()));
            }
        }
        draw();
        return draw;
    }

    function sessionOver(err) {
        if (err.status !== 401) return false;
        askPassword(err.message);
        return true;
    }

    /* ---- what screens are made of --------------------------------------- */

    /** The message, and behind a fold what a programmer would ask for. */
    function problem(err) {
        return el('div', { class: 'problem-box', role: 'alert' }, el('p', { class: 'problem' }, err.message),
            err.detail && el('details', {}, el('summary', {}, 'Detalhe técnico'), el('pre', {}, err.detail)));
    }

    /** A button that waits for what it does and says, next to it, when it fails. */
    function button(label, run, { kind = '', ...props } = {}) {
        const node = el('button', { type: 'button', class: `btn ${kind}`.trim(), ...props, onclick: () => busy(node, run) }, ...[label].flat());
        return node;
    }
    async function busy(node, run) {
        const mine = visit;
        const place = node.closest('.actions') || node;
        if (place.nextElementSibling && place.nextElementSibling.matches('.problem-box')) place.nextElementSibling.remove();
        node.disabled = true;
        try { await run(); } catch (err) {
            if (mine !== visit || sessionOver(err)) return;
            const said = problem(err);
            place.after(said);
            said.scrollIntoView({ block: 'nearest' });
        } finally {
            node.disabled = false;
            // A disabled control loses the focus, and what was done may have
            // drawn the screen again without it.
            if (mine === visit && document.activeElement === document.body) (node.isConnected && node.checkVisibility() ? node : $('view').querySelector('h1')).focus({ preventScroll: true });
        }
    }

    const link = (to, props, ...children) => el('a', { ...props, href: `#${to}` }, ...children);
    /** A link to another site, or plain text if the address is not https. */
    function outside(address, label) {
        let url;
        try { url = new URL(address); } catch (e) { url = null; }
        if (!url || url.protocol !== 'https:') return el('span', {}, label || address);
        return el('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer' }, label || address);
    }

    const card = (title, ...children) => el('section', { class: 'card' }, title && el('h2', {}, title), ...children);
    const chip = (text, tone = '') => el('span', { class: `chip ${tone}`.trim() }, text);
    const wide = (...children) => el('div', { class: 'columns' }, ...children.filter(Boolean));
    const bullets = (items, tag = 'ul') => el(tag, { class: 'bullets' }, ...items.map(item => el('li', {}, item)));
    const when = (at, format = dateTime) => el('time', { datetime: new Date(at).toISOString() }, format.format(at));
    /** [[label, value], …], without the ones that have no value */
    const facts = (pairs) => el('dl', { class: 'facts' }, ...pairs.filter(([, value]) => value != null && value !== false && value !== '')
        .map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value))));

    /**
     * Parts of a screen that a phone shows one at a time and a computer all at once.
     * @param parts  [[name, label, node], …]
     * @returns { node, show, label }: the buttons, and ways to press and to rename one from outside
     */
    function parts(all, first, onpick) {
        const buttons = {};
        const show = (name) => { for (const [n, , node] of all) { buttons[n].setAttribute('aria-pressed', String(n === name)); node.classList.toggle('is-away', n !== name); } };
        const node = el('div', { class: 'parts', role: 'group', 'aria-label': 'O que mostrar' }, ...all.map(([name, label]) => (buttons[name] = el('button', { type: 'button', onclick: () => { show(name); if (onpick) onpick(name); } }, label))));
        show(first);
        return { node, show, label: (name, text) => { buttons[name].textContent = text; } };
    }
    /** What a phone has no room for in a button that says enough without it. */
    const longer = (text) => el('span', { class: 'longer' }, text);

    let fields = 0;
    /** A label around its control, with a hint the control is described by. */
    function field(label, control, hint) {
        const id = `field-${++fields}`;
        control.id = id;
        const note = hint && el('p', { class: 'hint', id: `${id}-hint` }, hint);
        if (note) control.setAttribute('aria-describedby', note.id);
        return el('div', { class: 'field' }, el('label', { for: id }, label), control, note);
    }
    /** options: [[value, text], …] */
    const choice = (options, chosen, props) => el('select', props, ...options.map(([value, text]) => el('option', { value, selected: value === chosen }, text)));

    /**
     * Asks before doing. Resolves to true or false.
     * @param content  nodes; a control in there that is required has to be filled in
     */
    function ask(title, content, yes, { bad = false, no = 'Cancelar', submit } = {}) {
        return new Promise((resolve) => {
            let answer = false;
            const main = el('button', { class: `btn main ${bad ? 'bad' : ''}`.trim() }, yes);
            const dialog = el('dialog', { 'aria-labelledby': 'dialog-title', onclose: () => { dialog.remove(); resolve(answer); } },
                el('form', { onsubmit: (event) => {
                    event.preventDefault();
                    busy(main, async () => { if (submit) await submit(); answer = true; dialog.close(); });
                } }, el('h2', { id: 'dialog-title' }, title), ...content.filter(Boolean),
                el('div', { class: 'actions' }, yes && main, el('button', { type: 'button', class: 'btn', autofocus: bad, onclick: () => dialog.close() }, no))));
            document.body.append(dialog);
            dialog.showModal();
            onLeave(() => dialog.close());
        });
    }

    /** Does something that may need the password to have been typed a moment ago. */
    async function withPassword(action) {
        try { return await action(); } catch (err) { if (err.code !== 'password_needed') throw err; }
        const input = el('input', { type: 'password', autocomplete: 'current-password', required: true });
        const given = await ask('Escreve a password outra vez', [
            el('p', {}, 'Esta ação é importante, por isso confirma que és tu. A password vale durante 10 minutos.'),
            field('Password do painel', input),
        ], 'Continuar', { submit: () => api('login', { method: 'POST', body: { password: input.value }, asSiteUser: true }).catch((err) => {
            // Said in the dialog: a 401 here is about the site's account, not this session.
            throw Object.assign(new Error(err.message), { code: err.code });
        }) });
        if (!given) throw new Error('Não foi feito, porque faltou a password.');
        return action();
    }

    /* ---- the way out ----------------------------------------------------------- */

    async function leave(action, notice) {
        await api(action, { method: 'POST' }).catch((err) => { if (err.status !== 401) throw err; });
        latest = null;
        askPassword(notice);
    }

    const Panel = window.Panel = {
        el, svg, icon, api, announce, page, lead, screens, onLeave, onLive, slowDown, attended, pulse, newsRows, isInside, leave, sessionOver, withPassword, ask,
        problem, button, busy, link, outside, card, chip, wide, copyable, bullets, facts, field, choice, parts, longer, backTo, when, ago, plural, day, time, dateTime,
        me: () => me,
        go: (to) => { if (location.hash === `#${to}`) go(); else location.hash = to; },
        /** Whether the screen that asked is still the one on show. */
        here: () => { const mine = visit; return () => mine === visit; },
    };

    document.addEventListener('DOMContentLoaded', () => {
        const theme = $('theme');
        theme.value = root.dataset.theme || '';
        theme.addEventListener('change', () => {
            applyTheme(theme.value);
            try { localStorage.setItem(THEME_KEY, theme.value); } catch (e) { /* private mode: lasts until the page closes */ }
        });
        $('logout').addEventListener('click', () => busy($('logout'), () => leave('logout')));
        for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));
        $('bell').append(icon('bell'));
        $('news').addEventListener('beforetoggle', (event) => { if (event.newState === 'open') { drawNews(); if (latest) drawLive(); } });
        $('news').addEventListener('click', (event) => { if (event.target.closest('a')) $('news').hidePopover(); });
        $('more').addEventListener('click', () => openSide(!$('side').classList.contains('is-open')));
        $('side').addEventListener('click', (event) => { if (event.target.closest('a')) openSide(false); });
        document.addEventListener('keydown', (event) => { if (event.key === 'Escape') openSide(false); });
        document.addEventListener('pointerdown', (event) => { if (!event.target.closest('#side, #more')) openSide(false); });
        for (const kind of ['pointerdown', 'keydown', 'wheel']) {
            document.addEventListener(kind, () => {
                const asleep = !needed();
                touched = Date.now();
                if (asleep) pulse();
            }, { passive: true });
        }
        window.addEventListener('hashchange', () => { if (isInside()) go(); });
        // The entry that is already open: drawn again, which is how a phone's own apps do it.
        for (const id of ['nav', 'tabs']) $(id).addEventListener('click', (event) => { const a = event.target.closest('a'); if (a && a.hash === location.hash && isInside()) go(); });
        boot();
    });

    // Back to the tab: signed in on the site meanwhile, or signed out here.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (screen === 'signin' && siteToken()) boot();
        else if (isInside()) { touched = Date.now(); api('me').catch(sessionOver); pulse(); }
    });
    window.addEventListener('pageshow', (event) => { if (event.persisted) boot(); });
})();
