/* ============================================================
   CubingHQ — reporting, and muting in chat
   ------------------------------------------------------------
   ChqSafety.report({ kind, target }) opens a short form (what is
   wrong, and anything to add) and sends it to /api/auth/report,
   where it is kept and emailed to whoever runs the site. Used by
   the Battle chat (a message), friends (a person) and public
   profiles. No sign-in needed: Battle rooms are open to guests.

   ChqSafety.mute(id, name) hides a person's messages in Battle chat
   on this device; a line under the chat says how many are muted and
   shows them again.
   Blocking an account, which the server enforces, is in friends
   (app.js, api/_lib/social.js).
   ============================================================ */
(function (root) {
    'use strict';

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    const MUTE_KEY = 'chq_chat_muted';
    let current = null;
    let opener = null;

    function muted() { try { return JSON.parse(localStorage.getItem(MUTE_KEY) || '{}') || {}; } catch (e) { return {}; } }
    function isMuted(id) { return !!muted()[id]; }
    function mute(id, name) {
        const m = muted();
        m[id] = { name: String(name || '').slice(0, 40), at: Date.now() };
        try { localStorage.setItem(MUTE_KEY, JSON.stringify(m)); } catch (e) { /* private mode */ }
        renderMuted();
    }
    function unmute(id) {
        const m = muted();
        delete m[id];
        try { localStorage.setItem(MUTE_KEY, JSON.stringify(m)); } catch (e) { /* private mode */ }
    }

    // "You muted 2 people · Show them again", under the chat.
    function renderMuted() {
        const el = $('battle-chat-muted');
        if (!el) return;
        const n = Object.keys(muted()).length;
        el.hidden = !n;
        if (!n) { el.innerHTML = ''; return; }
        el.innerHTML = '';
        const span = document.createElement('span');
        span.textContent = (n === 1 ? T('safety.mutedOne', 'You muted 1 person here.') : T('safety.mutedN', 'You muted {n} people here.').replace('{n}', n)) + ' ';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chat-act';
        btn.textContent = T('safety.unmuteAll', 'Show them again');
        btn.addEventListener('click', () => {
            try { localStorage.removeItem(MUTE_KEY); } catch (e) { /* private mode */ }
            renderMuted();
            root.dispatchEvent(new CustomEvent('chq-unmuted'));
        });
        el.append(span, btn);
    }

    function token() { try { return localStorage.getItem('chq_auth_token') || localStorage.getItem('wca_access_token'); } catch (e) { return null; } }

    function report(opts) {
        const modal = $('report-modal');
        if (!modal) return;
        current = opts || {};
        opener = document.activeElement;
        const what = $('report-what');
        const t = current.target || {};
        if (what) what.textContent = current.kind === 'chat' ? T('safety.what.chat', 'A message from {name}: "{text}"').replace('{name}', t.name || '?').replace('{text}', String(t.text || '').slice(0, 140))
            : current.kind === 'profile' ? T('safety.what.profile', 'The profile @{handle}').replace('{handle}', t.handle || '')
                : T('safety.what.user', '{name}').replace('{name}', t.name || '');
        modal.querySelectorAll('input[name="report-reason"]').forEach(r => { r.checked = false; });
        $('report-details').value = '';
        say('');
        $('report-send').disabled = false;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const first = modal.querySelector('input[name="report-reason"]');
        if (first) first.focus();
    }
    function close() {
        const modal = $('report-modal');
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (opener && document.contains(opener)) opener.focus();
    }
    function say(text, bad) { const el = $('report-msg'); if (el) { el.textContent = text; el.classList.toggle('is-bad', !!bad); } }

    async function send() {
        const reason = (document.querySelector('input[name="report-reason"]:checked') || {}).value;
        if (!reason) { say(T('safety.chooseReason', 'Choose what is wrong.'), true); return; }
        const btn = $('report-send');
        btn.disabled = true;
        say(T('safety.sending', 'Sending…'));
        try {
            const tok = token();
            const res = await fetch('/api/auth/report', {
                method: 'POST',
                headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: `Bearer ${tok}` } : {}),
                body: JSON.stringify({ kind: current.kind, reason, details: $('report-details').value, target: current.target || {} }),
            });
            if (!res.ok) throw new Error(String(res.status));
            say(T('safety.thanks', 'Thank you. We will look at it.'));
            setTimeout(close, 1600);
        } catch (e) {
            say(T('safety.failed', 'The report could not be sent just now. Try again, or write to us from the contact page.'), true);
            btn.disabled = false;
        }
    }

    document.addEventListener('app-language-changed', renderMuted);
    document.addEventListener('DOMContentLoaded', () => {
        renderMuted();
        const modal = $('report-modal');
        if (!modal) return;
        $('report-close').addEventListener('click', close);
        $('report-cancel').addEventListener('click', close);
        $('report-send').addEventListener('click', send);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        modal.addEventListener('change', (e) => { if (e.target.name === 'report-reason') say(''); });
    });

    root.ChqSafety = { report, mute, unmute, isMuted, muted };
})(typeof self !== 'undefined' ? self : this);
