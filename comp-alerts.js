/* ============================================================
   CubingHQ — competition alerts (the Competitions page)
   ------------------------------------------------------------
   A card above the upcoming competitions: switch on an email when a
   competition is announced in the countries chosen, and the day
   before its registration opens. Sent once a day at most, as one
   email (api/_lib/comp-alerts.js). Needs an account with a confirmed
   email address; the card says so otherwise.

   Also follows the "switch alerts off" link in every email
   (#alerts_off=<uid>.<sig>), signed in or not.
   ============================================================ */
(function (root) {
    'use strict';

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const MAX = 10;
    const st = { loaded: false, signedIn: false, hasEmail: true, verified: true, on: false, countries: [], newComps: true, registration: true, busy: false, msg: '', bad: false };

    function token() { try { return localStorage.getItem('chq_auth_token') || localStorage.getItem('wca_access_token'); } catch (e) { return null; } }
    const lang = () => (root.AppI18N && root.AppI18N.getLang ? root.AppI18N.getLang() : 'en');
    const locale = () => (root.AppI18N && root.AppI18N.locale ? root.AppI18N.locale() : 'en');
    // Country names in the page's language where the browser knows them.
    function local(iso, fallback) {
        try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(iso) || fallback; } catch (e) { return fallback; }
    }
    const countries = () => ((root.WcaCountries && root.WcaCountries.countries) || [])
        .filter(c => /^[A-Z]{2}$/.test(c.iso2))
        .map(c => ({ iso2: c.iso2, name: local(c.iso2, c.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, locale()));
    const nameOf = iso => local(iso, iso);
    function guessCountry() {
        const loc = (navigator.language || '').split('-')[1];
        if (loc && /^[A-Z]{2}$/i.test(loc)) return loc.toUpperCase();
        return ({ pt: 'PT', 'pt-BR': 'BR' })[lang()] || '';
    }

    async function api(method, body) {
        const tok = token();
        const res = await fetch('/api/auth/alerts', {
            method,
            headers: Object.assign({}, tok ? { Authorization: `Bearer ${tok}` } : {}, body ? { 'Content-Type': 'application/json' } : {}),
            body: body ? JSON.stringify(body) : undefined,
        });
        let json = null;
        try { json = await res.json(); } catch (e) { /* none */ }
        if (!res.ok) { const e = new Error((json && json.error && json.error.message) || String(res.status)); e.status = res.status; e.code = json && json.error && json.error.code; throw e; }
        return json;
    }

    async function load() {
        st.signedIn = !!token();
        if (!st.signedIn) { st.loaded = true; render(); return; }
        try {
            const r = await api('GET');
            const a = r.alerts || {};
            st.on = !!a.on;
            st.countries = Array.isArray(a.countries) && a.countries.length ? a.countries : (guessCountry() ? [guessCountry()] : []);
            st.newComps = a.newComps !== false;
            st.registration = a.registration !== false;
            st.hasEmail = r.hasEmail !== false;
            st.verified = r.verified !== false;
        } catch (e) {
            if (e.status === 401) st.signedIn = false;
        }
        st.loaded = true;
        render();
    }

    function render() {
        const box = $('comp-alerts');
        if (!box) return;
        let h = `<h3 class="ca-title"><span aria-hidden="true">🔔</span> ${esc(T('ca.title', 'Competition alerts'))}</h3>
            <p class="ca-desc">${esc(T('ca.desc', 'An email when a competition is announced in your countries, and the day before its registration opens. One email a day at most.'))}</p>`;
        if (!st.loaded) { box.innerHTML = h; return; }
        if (!st.signedIn) {
            h += `<p class="ca-note">${esc(T('ca.signin', 'Sign in with an email account to get them.'))}</p>`;
        } else if (!st.hasEmail) {
            h += `<p class="ca-note">${esc(T('ca.noEmail', 'They are sent by email, and this account has none (it signs in with the WCA). Make an account with an email address to get them.'))}</p>`;
        } else if (!st.verified) {
            h += `<p class="ca-note">${esc(T('ca.verify', 'Confirm your email address first: follow the link we sent you (your account can send it again).'))}</p>`;
        } else {
            const chips = st.countries.map(c => `<span class="ca-chip">${esc(nameOf(c))}<button type="button" class="ca-chip-x" data-ca-remove="${esc(c)}" aria-label="${esc(T('ca.remove', 'Remove {c}').replace('{c}', nameOf(c)))}">×</button></span>`).join('');
            const options = countries().filter(c => !st.countries.includes(c.iso2)).map(c => `<option value="${esc(c.iso2)}">${esc(c.name)}</option>`).join('');
            h += `<label class="ca-switch"><input type="checkbox" id="ca-on"${st.on ? ' checked' : ''}> ${esc(T('ca.on', 'Email me about competitions'))}</label>
                <div class="ca-fields"${st.on ? '' : ' hidden'}>
                    <div class="ca-countries" aria-label="${esc(T('ca.countries', 'Countries'))}">${chips || `<span class="ca-none">${esc(T('ca.noneYet', 'No country yet'))}</span>`}</div>
                    ${st.countries.length < MAX ? `<label class="ca-add"><span class="cs-sr">${esc(T('ca.add', 'Add a country'))}</span><select id="ca-add" class="form-input"><option value="">${esc(T('ca.add', 'Add a country'))}…</option>${options}</select></label>` : ''}
                    <label class="ca-opt"><input type="checkbox" id="ca-new"${st.newComps ? ' checked' : ''}> ${esc(T('ca.new', 'When a competition is announced'))}</label>
                    <label class="ca-opt"><input type="checkbox" id="ca-reg"${st.registration ? ' checked' : ''}> ${esc(T('ca.reg', 'The day before registration opens'))}</label>
                </div>
                <div class="ca-actions"><button type="button" class="btn btn-primary" id="ca-save"${st.busy ? ' disabled' : ''}>${esc(T('ca.save', 'Save'))}</button></div>`;
        }
        h += `<p class="ca-msg${st.bad ? ' is-bad' : ''}" role="status" aria-live="polite">${esc(st.msg)}</p>`;
        box.innerHTML = h;
    }

    async function save() {
        if (st.on && !st.countries.length) { st.msg = T('ca.needCountry', 'Choose at least one country.'); st.bad = true; render(); return; }
        st.busy = true; st.msg = T('ca.saving', 'Saving…'); st.bad = false; render();
        try {
            await api('POST', { on: st.on, countries: st.countries, newComps: st.newComps, registration: st.registration, lang: lang() });
            st.msg = st.on ? T('ca.saved', 'Saved. You will get an email when there is something to tell.') : T('ca.off', 'Saved. Alerts are off.');
        } catch (e) {
            st.msg = e.code === 'email_unverified' ? T('ca.verify', 'Confirm your email address first: follow the link we sent you (your account can send it again).') : T('ca.failed', 'That could not be saved just now. Try again shortly.');
            st.bad = true;
        }
        st.busy = false;
        render();
    }

    // The link in every email: alerts off, no sign-in needed.
    async function followOffLink() {
        const m = /alerts_off=([A-Za-z0-9_.-]+)/.exec(location.hash);
        if (!m) return false;
        history.replaceState(null, '', location.pathname + '#competitions');
        let ok = false;
        try { await api('POST', { off: m[1] }); ok = true; st.on = false; } catch (e) { ok = false; }
        const note = document.createElement('div');
        note.className = 'acct-gone' + (ok ? '' : ' is-bad');
        note.setAttribute('role', 'status');
        note.textContent = ok ? T('ca.offDone', 'Competition alerts are off. You can switch them on again on this page.') : T('ca.offBad', 'That link did not work. Sign in and switch the alerts off on the Competitions page.');
        document.body.appendChild(note);
        setTimeout(() => note.remove(), 8000);
        render();
        return true;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const box = $('comp-alerts');
        followOffLink();
        if (!box) return;
        load();
        box.addEventListener('change', (e) => {
            const t = e.target;
            if (t.id === 'ca-on') { st.on = t.checked; if (st.on && !st.countries.length && guessCountry()) st.countries = [guessCountry()]; st.msg = ''; render(); }
            else if (t.id === 'ca-new') st.newComps = t.checked;
            else if (t.id === 'ca-reg') st.registration = t.checked;
            else if (t.id === 'ca-add' && t.value) { if (st.countries.length < MAX) st.countries.push(t.value); render(); }
        });
        box.addEventListener('click', (e) => {
            const x = e.target.closest('[data-ca-remove]');
            if (x) { st.countries = st.countries.filter(c => c !== x.dataset.caRemove); render(); return; }
            if (e.target.closest('#ca-save')) save();
        });
    });
    root.addEventListener('hashchange', () => { if (/alerts_off=/.test(location.hash)) followOffLink(); });
    root.addEventListener('storage', (e) => { if (e.key === 'chq_auth_token') load(); });
    document.addEventListener('app-language-changed', render);
    root.ChqCompAlerts = { reload: load };
})(typeof self !== 'undefined' ? self : this);
