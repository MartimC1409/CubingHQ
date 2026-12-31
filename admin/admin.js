/* ============================================================
   CubingHQ — admin panel
   ------------------------------------------------------------
   A page of its own: it shares no script with the site, and the headers
   it is served with let it load and talk to nothing but this origin.

   This file is the way in, the address of each screen (#bugs/<id>) and
   what they are built with, on window.Panel. The screens themselves are
   in runs.js, items.js and settings.js.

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
        if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
        else delete root.dataset.theme;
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
        $('view').replaceChildren(heading, ...children.filter(Boolean));
        const inside = name === 'inside';
        $('logout').hidden = !inside;
        $('nav').hidden = !inside;
        document.title = `${title} · Painel do CubingHQ`;
        scrollTo(0, 0);
        heading.focus({ preventScroll: true });
    }
    const announce = (text) => { $('live').textContent = text; };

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
            el('a', { class: 'btn main', href: '/' }, 'Ir para o CubingHQ'));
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
                else item.append(el('p', {}, 'Entra na tua conta do CubingHQ e volta a esta página para veres aqui o teu identificador.'), el('a', { class: 'btn', href: '/' }, 'Ir para o CubingHQ'));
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
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    let me = null;
    const screens = {};

    function enter(who) {
        me = who;
        go();
    }

    /** Draws the screen the address asks for: #name or #name/param. */
    function go() {
        const [name, param = ''] = location.hash.slice(1).split('/');
        const known = Object.hasOwn(screens, name) ? name : 'inicio';
        screens[known](/^[A-Za-z0-9-]*$/.test(param) ? param : '');
        const section = { 'nova-execucao': 'execucoes', 'novo-bug': 'bugs', 'nova-ideia': 'ideias' }[known] || known;
        for (const a of $('nav').children) {
            if (a.hash === `#${section}`) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        }
    }
    const isInside = () => screen === 'inside';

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
        const rename = (text) => { heading.textContent = text; document.title = `${text} · Painel do CubingHQ`; };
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
        const node = el('button', { type: 'button', class: `btn ${kind}`.trim(), ...props, onclick: () => busy(node, run) }, label);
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
    const bullets = (items, tag = 'ul') => el(tag, { class: 'bullets' }, ...items.map(item => el('li', {}, item)));
    const when = (at, format = dateTime) => el('time', { datetime: new Date(at).toISOString() }, format.format(at));
    /** [[label, value], …], without the ones that have no value */
    const facts = (pairs) => el('dl', { class: 'facts' }, ...pairs.filter(([, value]) => value != null && value !== false && value !== '')
        .map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value))));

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
            el('p', {}, 'Esta ação mexe no que o agente pode ver. A password vale durante 10 minutos.'),
            field('Password do painel', input),
        ], 'Continuar', { submit: () => api('login', { method: 'POST', body: { password: input.value }, asSiteUser: true }).catch((err) => {
            // Said in the dialog: a 401 here is about the site's account, not this session.
            throw Object.assign(new Error(err.message), { code: err.code });
        }) });
        if (!given) throw new Error('Não foi feito, porque faltou a password.');
        return action();
    }

    /* ---- the first screen -------------------------------------------------- */

    screens.inicio = () => page(`Olá, ${me.name}`, async () => {
        const [runs, bugs, ideas] = await Promise.all([api('runs'), api('findings', { query: { status: 'new' } }), api('ideas', { query: { status: 'new' } })]);
        return { runs, bugs, ideas };
    }, ({ runs, bugs, ideas }) => {
        const urgent = bugs.rows.filter(b => b.severity === 'critical' || b.severity === 'high').length;
        const open = runs.rows.filter(r => !r.ended);
        Panel.learn(runs);
        const quiet = open.filter(r => r.quiet);
        const waiting = [
            quiet.length && link(quiet.length > 1 ? 'execucoes' : `execucoes/${quiet[0].id}`, {}, plural(quiet.length, 'execução sem notícias', 'execuções sem notícias')),
            urgent && link('bugs', {}, plural(urgent, 'bug crítico ou alto por ver', 'bugs críticos ou altos por ver')),
            bugs.total > urgent && link('bugs', {}, urgent ? plural(bugs.total - urgent, 'outro bug novo', 'outros bugs novos') : plural(bugs.total, 'bug novo', 'bugs novos')),
            ideas.total && link('ideias', {}, plural(ideas.total, 'ideia nova', 'ideias novas')),
        ].filter(Boolean);
        return [
            Panel.agentNotice(runs),
            card('Precisa de ti', waiting.length ? bullets(waiting) : el('p', {}, 'Nada por ver. Podes lançar uma execução para procurar bugs ou ideias.'),
                el('div', { class: 'actions' },
                    link('nova-execucao/bugs', { class: 'btn main' }, 'Procurar bugs'), link('nova-execucao/features', { class: 'btn' }, 'Procurar ideias'))),
            card('Agente', open.length ? Panel.runRows(open) : el('p', {}, 'Nada a decorrer.')),
            el('p', { class: 'soft' }, `A sessão termina às ${time.format(me.endsAt)}, ou depois de ${me.idleMs / 60000} minutos sem uso.`),
        ];
    });

    /* ---- the way out ----------------------------------------------------------- */

    async function leave(action, notice) {
        await api(action, { method: 'POST' }).catch((err) => { if (err.status !== 401) throw err; });
        askPassword(notice);
    }

    const Panel = window.Panel = {
        el, api, announce, page, screens, onLeave, isInside, leave, sessionOver, withPassword, ask,
        problem, button, busy, link, outside, card, chip, copyable, bullets, facts, field, choice, when, plural, day, time, dateTime,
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
        window.addEventListener('hashchange', () => { if (isInside()) go(); });
        boot();
    });

    // Back to the tab: signed in on the site meanwhile, or signed out here.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (screen === 'signin' && siteToken()) boot();
        else if (isInside()) api('me').catch(sessionOver);
    });
    window.addEventListener('pageshow', (event) => { if (event.persisted) boot(); });
})();
