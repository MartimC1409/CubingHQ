/* ============================================================
   CubingHQ — admin panel
   ------------------------------------------------------------
   A page of its own: it shares no script with the site, and the headers
   it is served with let it load and talk to nothing but this origin.

   Everything on screen is built with el(), which puts text in as text.
   What people and agents write ends up here, so there is no HTML from
   strings anywhere in this file, and scripts/test_admin_page.js keeps it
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

    function show(name, title, ...children) {
        screen = name;
        const heading = el('h1', { tabindex: '-1' }, title);
        $('view').replaceChildren(heading, ...children.filter(Boolean));
        $('logout').hidden = name !== 'home';
        document.title = `${title} · Painel do CubingHQ`;
        heading.focus();
    }
    const announce = (text) => { $('live').textContent = text; };

    async function boot(notice) {
        show('loading', 'A abrir o painel…');
        try {
            home(await api('me', { asSiteUser: true }));
        } catch (err) {
            if (err.code === 'not_configured') setup(err);
            else if (err.status === 401) (siteToken() ? askCode : askSignIn)(notice);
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

    function askCode(notice) {
        const problem = el('p', { class: 'problem', role: 'alert', id: 'code-problem' });
        const input = el('input', {
            id: 'code', name: 'code', class: 'code-input', required: true, maxlength: '7',
            inputmode: 'numeric', autocomplete: 'one-time-code', 'aria-describedby': 'code-problem',
        });
        const button = el('button', { class: 'btn main' }, 'Entrar no painel');
        async function submit(event) {
            event.preventDefault();
            button.disabled = true;
            problem.textContent = '';
            try {
                home(await api('login', { method: 'POST', body: { code: input.value }, asSiteUser: true }));
            } catch (err) {
                if (err.code === 'not_admin') return noAccess(err);
                if (err.code === 'not_configured') return setup(err);
                if (err.status === 401) return askSignIn(err.message);
                problem.textContent = err.message;
                button.disabled = false;
                input.select();
            }
        }
        show('code', 'Código do telemóvel', notice && el('p', { class: 'notice' }, notice), el('form', { class: 'narrow', onsubmit: submit },
            el('p', {}, 'Abre a aplicação de autenticação e escreve o código do CubingHQ.'),
            el('label', { class: 'field', for: 'code' }, 'Código de 6 dígitos', input),
            problem, button));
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

    function copyable(value, ...others) {
        const button = el('button', { type: 'button', class: 'btn', onclick: copy }, 'Copiar');
        async function copy() {
            try { await navigator.clipboard.writeText(value); button.textContent = 'Copiado'; } catch (e) { button.textContent = 'Seleciona e copia à mão'; }
            announce(button.textContent);
        }
        return el('div', {}, el('code', { class: 'value' }, value), el('div', { class: 'actions' }, button, ...others));
    }

    /* ---- before the panel is configured ----------------------------- */

    // Made here, with the browser's own generator, and sent nowhere.
    function makeSecrets() {
        const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
        // 32 letters and 256 values: every letter is equally likely.
        const base32 = Array.from(bytes(32), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b % 32]).join('');
        const hex = Array.from(bytes(32), b => b.toString(16).padStart(2, '0')).join('');
        return { ADMIN_TOTP_SECRET: base32, ADMIN_SESSION_SECRET: hex };
    }

    function setup(err) {
        const made = makeSecrets();
        const steps = (err.problems || []).map(({ name, problem }) => {
            const item = el('li', {}, el('h2', {}, name), problem === 'invalid' && el('p', { class: 'problem' }, 'Já existe, mas o valor não serve. Troca-o.'));
            if (name === 'ADMIN_UIDS') {
                if (err.uid) item.append(el('p', {}, 'O identificador da tua conta:'), copyable(err.uid));
                else item.append(el('p', {}, 'Entra na tua conta do CubingHQ e volta a esta página para veres aqui o teu identificador.'), el('a', { class: 'btn', href: '/' }, 'Ir para o CubingHQ'));
            } else if (name === 'ADMIN_TOTP_SECRET') {
                const link = `otpauth://totp/CubingHQ:admin?secret=${made[name]}&issuer=CubingHQ&algorithm=SHA1&digits=6&period=30`;
                item.append(
                    el('p', {}, 'Junta esta chave à aplicação de autenticação do telemóvel, como conta “CubingHQ” baseada no tempo, e depois cria a variável com o mesmo valor.'),
                    copyable(made[name], el('a', { class: 'btn', href: link }, 'Abrir na aplicação deste telemóvel')));
            } else if (made[name]) {
                item.append(el('p', {}, 'Cria a variável com este valor. Não precisas de o guardar em mais lado nenhum.'), copyable(made[name]));
            } else {
                item.append(el('p', {}, 'O site já costuma ter esta variável. Confirma na Vercel que existe no ambiente Production.'));
            }
            return item;
        });
        show('setup', 'Falta configurar o painel',
            el('p', {}, 'Cria estas variáveis no projeto da Vercel, em Settings, Environment Variables, só no ambiente Production. Depois publica de novo.'),
            el('p', { class: 'soft' }, 'Os segredos foram criados agora neste browser e não são enviados a ninguém. Se recarregares a página aparecem outros, por isso usa os do mesmo ecrã no telemóvel e na Vercel.'),
            el('section', { class: 'card' }, el('ol', { class: 'steps' }, ...steps)));
    }

    /* ---- inside ------------------------------------------------------ */

    const inLisbon = (options) => new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', ...options });
    const dateTime = inLisbon({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const time = inLisbon({ hour: '2-digit', minute: '2-digit' });

    const DONE = { login: 'Entrada no painel', logout: 'Saída do painel', 'sessions-revoke': 'Todas as sessões terminadas' };
    const FAILED = {
        wrong_code: 'Entrada recusada: código errado',
        used_code: 'Entrada recusada: código já usado',
        locked: 'Entrada bloqueada durante 15 minutos: 5 códigos errados',
    };

    function home(me) {
        show('home', `Olá, ${me.name}`,
            el('p', { class: 'soft' }, `A sessão termina às ${time.format(me.endsAt)}, ou depois de ${me.idleMs / 60000} minutos sem uso.`),
            activity(),
            el('section', { class: 'card' },
                el('h2', {}, 'Sessões'),
                el('p', {}, 'Perdeste o telemóvel ou deixaste o painel aberto noutro computador? Termina tudo aqui.'),
                el('button', { type: 'button', class: 'btn bad', onclick: revoke }, 'Terminar todas as sessões')));
    }

    function sessionOver(err) {
        if (err.status !== 401) return false;
        askCode(err.message);
        return true;
    }

    function activity() {
        const list = el('ol', { class: 'log' });
        const state = el('p', { role: 'status' });
        const more = el('button', { type: 'button', class: 'btn', onclick: load }, 'Mostrar mais');
        let before = null;
        async function load() {
            state.textContent = 'A carregar…';
            more.hidden = true;
            try {
                const page = await api('audit', { query: before && { before } });
                list.append(...page.entries.map(line));
                before = page.next;
                state.textContent = list.children.length ? '' : 'Ainda não há atividade registada.';
                more.textContent = 'Mostrar mais';
                more.hidden = !before;
            } catch (err) {
                if (sessionOver(err)) return;
                state.textContent = err.message;
                more.textContent = 'Tentar outra vez';
                more.hidden = false;
            }
        }
        load();
        return el('section', { class: 'card' }, el('h2', {}, 'Registo de atividade'), list, state, more);
    }

    function line(entry) {
        const bad = entry.result !== 'ok';
        const what = (bad ? FAILED[entry.result] : DONE[entry.action]) || `${entry.action}: ${entry.result}`;
        return el('li', {},
            el('span', { class: bad && 'is-bad' }, what),
            el('time', { class: 'soft', datetime: new Date(entry.at).toISOString() }, dateTime.format(entry.at)),
            el('span', { class: 'who soft' }, entry.uid));
    }

    async function leave(action, notice) {
        try { await api(action, { method: 'POST' }); } catch (err) {
            if (err.status !== 401) return announceProblem(err);
        }
        askCode(notice);
    }

    function announceProblem(err) {
        const old = $('problem');
        if (old) old.remove();
        $('view').querySelector('h1').after(el('p', { id: 'problem', class: 'problem', role: 'alert' }, err.message));
    }

    function revoke() {
        const dialog = el('dialog', { 'aria-labelledby': 'revoke-title', onclose: () => dialog.remove() },
            el('h2', { id: 'revoke-title' }, 'Terminar todas as sessões?'),
            el('p', {}, 'Todos os aparelhos saem do painel, incluindo este. Para voltar a entrar é preciso um código novo do telemóvel.'),
            el('div', { class: 'actions' },
                el('button', { type: 'button', class: 'btn main bad', onclick: () => { dialog.close(); leave('sessions-revoke', 'Todas as sessões foram terminadas.'); } }, 'Terminar todas as sessões'),
                el('button', { type: 'button', class: 'btn', autofocus: true, onclick: () => dialog.close() }, 'Cancelar')));
        document.body.append(dialog);
        dialog.showModal();
    }

    document.addEventListener('DOMContentLoaded', () => {
        const theme = $('theme');
        theme.value = root.dataset.theme || '';
        theme.addEventListener('change', () => {
            applyTheme(theme.value);
            try { localStorage.setItem(THEME_KEY, theme.value); } catch (e) { /* private mode: lasts until the page closes */ }
        });
        $('logout').addEventListener('click', () => leave('logout'));
        boot();
    });

    // Back to the tab: signed in on the site meanwhile, or signed out here.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (screen === 'signin' && siteToken()) boot();
        else if (screen === 'home') api('me').catch(sessionOver);
    });
    window.addEventListener('pageshow', (event) => { if (event.persisted) boot(); });
})();
