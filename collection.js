/* ============================================================
   CubingHQ — the collection
   ------------------------------------------------------------
   #collection: the coins somebody has for taking part, and what they
   buy: themes for the virtual cube and frames for the public profile.
   Each is drawn on the page as it will look, before it is bought.

   The server side is /api/auth/coins (api/auth/_coins.js), which works
   out the balance and says what there is and what it costs; nothing is
   decided here. The cube's theme is also kept in this browser, so that
   the cube does not wait for an answer. Exposed as
   window.CubingCollection.
   ============================================================ */
(function (root) {
    'use strict';

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    const THEME_KEY = 'chq_cube_theme';
    const COIN = '<svg class="col-coin" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/><path d="M12 6.2 17 9v6l-5 2.8L7 15V9zM7 9l5 2.9L17 9M12 11.9v5.9"/></svg>';

    function token() {
        try {
            const t = localStorage.getItem('chq_auth_token');
            if (t) {
                const c = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                if (c && c.exp > Date.now()) return t;
            }
            return localStorage.getItem('wca_access_token') || null;
        } catch (e) { return null; }
    }

    async function api(body) {
        const tok = token();
        const res = await fetch('/api/auth/coins', {
            method: body ? 'POST' : 'GET',
            headers: Object.assign({}, tok ? { Authorization: `Bearer ${tok}` } : {}, body ? { 'Content-Type': 'application/json' } : {}),
            body: body ? JSON.stringify(body) : undefined,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json) throw Object.assign(new Error('coins'), { code: json && json.error && json.error.code });
        return json;
    }

    // ---- the theme on the virtual cube ------------------------------------
    function paintCube() {
        const view = $('vcube-view');
        if (!view) return;
        let id = null;
        try {
            if (!token()) localStorage.removeItem(THEME_KEY);
            id = localStorage.getItem(THEME_KEY);
        } catch (e) { /* private mode: the plain cube */ }
        if (id) view.dataset.cubeTheme = id; else delete view.dataset.cubeTheme;
    }

    // ---- what the server said -----------------------------------------------
    const S = { data: null, failed: false, busy: false, sure: null, asked: 0 };

    function take(me) {
        S.data.me = me;
        if (!me) return;
        try { if (me.on.cube) localStorage.setItem(THEME_KEY, me.on.cube); else localStorage.removeItem(THEME_KEY); } catch (e) { /* private mode */ }
        paintCube();
    }

    async function load() {
        const mine = ++S.asked;
        S.failed = false;
        render();
        try {
            const json = await api();
            // Signed out, in, or something bought meanwhile: that answer is the one.
            if (mine !== S.asked) return;
            S.data = json;
            take(json.me);
        } catch (e) { if (mine === S.asked) S.failed = true; }
        render();
    }

    async function change(body, done) {
        if (S.busy) return;
        S.busy = true; S.sure = null; S.asked++;
        render();
        try { take((await api(body)).me); say(done); } catch (e) {
            say(e.code === 'too_few_coins' ? T('col.tooFew', 'You do not have enough coins for that yet.')
                : e.code === 'sign_in_required' || e.code === 'account_gone' ? T('col.signin', 'Sign in to earn coins and keep a collection.')
                    : T('col.failed', 'That could not be saved just now. Try again shortly.'), true);
        }
        S.busy = false;
        render();
    }

    function say(text, bad) {
        const el = $('col-msg');
        el.textContent = text || '';
        el.classList.toggle('is-bad', !!bad);
    }

    // ---- the page ---------------------------------------------------------------
    const COLOUR = { W: 'white', Y: 'yellow', G: 'green', B: 'blue', R: 'red', O: 'orange' };
    const FACES = [['top', 'WRWBWOWGY'], ['left', 'GGRYGWOGG'], ['right', 'RBRORYBRW']];
    function drawCube(id) {
        return `<div class="col-cube"${id ? ` data-cube-theme="${esc(id)}"` : ''} aria-hidden="true">${FACES.map(([side, colours]) => `<div class="col-face col-${side}">${[...colours].map(c => `<span><i class="vc-sticker vc-${COLOUR[c]}"></i></span>`).join('')}</div>`).join('')}</div>`;
    }
    function drawFrame(id) {
        let who = {};
        try { who = JSON.parse(localStorage.getItem('chq_nav_profile') || 'null') || {}; } catch (e) { /* nobody's */ }
        const parts = String(who.name || 'Cuber').trim().split(/\s+/);
        const ini = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
        const face = who.avatarUrl ? `<img class="pf-avatar" src="${esc(who.avatarUrl)}" alt="" width="96" height="96">` : `<span class="pf-avatar pf-avatar-ini">${esc(ini)}</span>`;
        return `<div class="col-who" aria-hidden="true">${id ? `<span class="pf-frame pf-frame-${esc(id)}">${face}</span>` : face}</div>`;
    }

    const nameOf = id => T(`col.i.${id}`, id);
    const price = n => `<span class="col-price">${COIN}${n}</span>`;

    /** One thing of a place, or how that place is with nothing on (item null). */
    function card(slot, item) {
        const me = S.data.me, id = item ? item.id : null;
        const has = !item || (me && me.items.includes(id)), on = !!me && me.on[slot] === id;
        const name = item ? nameOf(id) : T('col.plain', 'Original');
        const button = (act, text, kind) => `<button type="button" class="btn ${kind}" data-col="${act}" data-slot="${slot}"${id ? ` data-id="${esc(id)}"` : ''} aria-label="${esc(`${text}: ${name}`)}"${S.busy ? ' aria-disabled="true"' : ''}>${esc(text)}</button>`;
        let foot;
        if (on) foot = `<span class="col-on">${esc(T('col.on', 'In use'))}</span>`;
        else if (has) foot = me ? button('wear', T('col.wear', 'Use'), 'btn-secondary') : '';
        else if (S.sure === id) foot = `<p class="col-sure">${esc(fill(T('col.sure', 'Spend {n} coins?'), { n: item.price }))}</p>${button('buy', T('col.yes', 'Yes, get it'), 'btn-primary')}${button('no', T('col.no', 'Not now'), 'btn-secondary')}`;
        else if (me && me.balance >= item.price) foot = price(item.price) + button('ask', T('col.get', 'Get'), 'btn-primary');
        else foot = price(item.price) + (me ? `<span class="col-short">${esc(fill(T('col.left', '{n} to go'), { n: item.price - me.balance }))}</span>` : '');
        return `<li class="pf-card col-card${on ? ' is-on' : ''}">${slot === 'cube' ? drawCube(id) : drawFrame(id)}<h3>${esc(name)}</h3><div class="col-foot">${foot}</div></li>`;
    }

    function shelf(slot, title, note) {
        return `<section class="pf-sec" aria-labelledby="col-${slot}"><h2 class="pf-sec-title" id="col-${slot}">${esc(title)}</h2><p class="pf-note">${note}</p>
            <ul class="col-grid">${card(slot, null)}${S.data.items.filter(i => i.slot === slot).map(i => card(slot, i)).join('')}</ul></section>`;
    }

    function render() {
        const box = $('col-root');
        if (!box || !$('collection-view').classList.contains('active')) return;
        if (!S.data) {
            box.innerHTML = S.failed
                ? `<p class="pf-note">${esc(T('col.noLoad', 'The collection could not be loaded just now.'))}</p><button type="button" class="btn btn-secondary" data-col="again">${esc(T('col.again', 'Try again'))}</button>`
                : `<p class="pf-note">${esc(T('col.loading', 'Loading the collection…'))}</p>`;
            return;
        }
        // Drawn again after every press: whoever is on a button stays on it.
        const at = box.contains(document.activeElement) ? document.activeElement.closest('[data-col]') : null;
        const { me, earn } = S.data;
        const way = (href, text, n) => `<li><a href="${href}">${esc(text)}</a><span class="col-price">${COIN}+${n}</span></li>`;
        box.innerHTML = `<div class="col-purse pf-card">
                ${me ? `<p class="col-balance">${COIN}<b>${esc(fill(T('col.balance', '{n} coins'), { n: me.balance }))}</b></p>`
                    : `<div class="col-balance"><p>${esc(T('col.signin', 'Sign in to earn coins and keep a collection.'))}</p><button type="button" class="btn btn-primary" data-col="signin">${esc(T('nav.login', 'Login'))}</button></div>`}
                <div><h2 class="col-how">${esc(T('col.how', 'How to earn coins'))}</h2><ul class="col-ways">
                    ${way('timer.html#daily', T('col.daily', 'Do the daily challenge'), earn.daily)}${way('#trainers/league', T('col.league', 'Play the week\'s league'), earn.league)}</ul></div>
            </div>
            ${shelf('cube', T('col.cube', 'Virtual cube themes'), `${esc(T('col.cubeNote', 'Only the look changes: the cube turns the same.'))} <a href="#vcube">${esc(T('col.cubeGo', 'Open the virtual cube'))}</a>`)}
            ${shelf('frame', T('col.frame', 'Profile frames'), `${esc(T('col.frameNote', 'They go around your picture on your public profile.'))}${me ? ` <button type="button" class="col-link" data-col="profile">${esc(T('pf.set.open', 'Public profile'))}</button>` : ''}`)}
            <p class="pf-note col-fine">${esc(T('col.fine', 'Coins are earned by taking part, never by being fast. They cannot be bought with money or traded, and everything on CubingHQ that is free stays free.'))}</p>`;
        if (at) {
            const { col, slot, id } = at.dataset;
            const same = [...box.querySelectorAll('[data-col]')].filter(b => b.dataset.slot === slot && b.dataset.id === id);
            // What was pressed may be gone, "In use" now: the nearest thing to it.
            const to = same.find(b => b.dataset.col === col) || same[0] || box.querySelector(`[data-slot="${slot}"]`);
            if (to) to.focus({ preventScroll: true });
        }
    }

    function press(e) {
        const b = e.target.closest('[data-col]');
        if (!b || S.busy) return;
        const { col, slot, id = null } = b.dataset;
        if (col === 'again') load();
        else if (col === 'signin') root.CubingHQApp.openLogin();
        else if (col === 'profile') root.CubingProfile.openSettings();
        else if (col === 'ask' || col === 'no') { S.sure = col === 'ask' ? id : null; say(''); render(); }
        else if (col === 'buy') change({ buy: id }, fill(T('col.bought', '{name} is yours, and in use.'), { name: nameOf(id) }));
        else if (col === 'wear') change({ wear: { slot, id } }, fill(T('col.worn', '{name} is in use.'), { name: id ? nameOf(id) : T('col.plain', 'Original') }));
    }

    let looked = false;
    root.CubingCollection = {
        /** For the league, which has just earned them. */
        won: n => fill(T('col.won', '+{n} coins for your collection.'), { n }),
        open() { S.sure = null; say(''); load(); },
        /** The virtual cube is on screen: once a visit, what was put on from another device. */
        cubeShown() {
            if (looked || !token()) return;
            looked = true;
            load();
        },
    };

    paintCube();
    document.addEventListener('DOMContentLoaded', () => {
        $('col-root').addEventListener('click', press);
        // The account's window closes before the page changes.
        $('account-collection').addEventListener('click', () => $('account-close').click());
    });
    let who = token();
    document.addEventListener('chq-auth-changed', () => {
        // Also said when a page that was already signed in has checked it.
        if (token() === who) return;
        who = token();
        looked = false;
        S.data = null;
        paintCube();
        if ($('collection-view').classList.contains('active')) load();
    });
    document.addEventListener('app-language-changed', render);
})(window);
