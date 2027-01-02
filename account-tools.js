/* ============================================================
   CubingHQ — your data: a copy of it, or its erasure
   ------------------------------------------------------------
   Account → "Download my data" saves a file with everything the
   server holds for the account (GET /api/auth/export). Account →
   "Delete my account" erases it (POST /api/auth/delete-account),
   after a confirmation: the password for an account made with an
   email, typing DELETE for one made by signing in with the WCA. Then
   this device is signed out and, if asked, its own times go too.
   ============================================================ */
(function (root) {
    'use strict';

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    // Signed-in state, and everything that belongs to it on this device.
    const SIGN_IN_KEYS = ['chq_auth_token', 'wca_access_token', 'chq_nav_profile', 'chq_sync_seen', 'chq_profile_handle', 'chq_profile_published', 'chq_avatar_parts'];
    const TIME_KEYS = ['cstimer_data_v2', 'cubinghq_vcube_times_v1'];
    const DONE_KEY = 'chq_account_deleted';
    // The days of the daily challenge (daily.js): the account's, and the ones done here.
    SIGN_IN_KEYS.push('chq_daily_account');
    TIME_KEYS.push('chq_daily_days', 'chq_daily_done');

    function token() {
        try { return localStorage.getItem('chq_auth_token') || localStorage.getItem('wca_access_token') || null; } catch (e) { return null; }
    }
    function claims() {
        try { const t = localStorage.getItem('chq_auth_token'); return t ? JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) : null; } catch (e) { return null; }
    }
    function say(id, text, bad) {
        const el = $(id);
        if (!el) return;
        el.textContent = text || '';
        el.classList.toggle('is-bad', !!bad);
    }

    async function download() {
        const btn = $('account-export');
        btn.disabled = true;
        say('account-data-msg', T('acct.exporting', 'Preparing your file…'));
        try {
            const res = await fetch('/api/auth/export', { headers: { Authorization: `Bearer ${token()}` } });
            if (!res.ok) throw new Error(String(res.status));
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cubinghq-my-data-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            say('account-data-msg', T('acct.exported', 'Your data was downloaded.'));
        } catch (e) {
            say('account-data-msg', T('acct.exportFailed', 'Your data could not be downloaded just now. Try again shortly.'), true);
        }
        btn.disabled = false;
    }

    let opener = null;
    function openDelete() {
        const close = $('account-close');
        if (close) close.click();
        const modal = $('delete-modal');
        opener = document.activeElement;
        const emailAccount = !!(claims() && claims().email);
        $('del-password-row').hidden = !emailAccount;
        $('del-confirm-row').hidden = emailAccount;
        $('del-password').value = '';
        $('del-confirm').value = '';
        $('del-local').checked = false;
        say('del-msg', '');
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        (emailAccount ? $('del-password') : $('del-confirm')).focus();
    }
    function closeDelete() {
        $('delete-modal').style.display = 'none';
        document.body.style.overflow = '';
        if (opener && document.contains(opener)) opener.focus();
    }

    async function erase() {
        const emailAccount = !$('del-password-row').hidden;
        const body = emailAccount ? { password: $('del-password').value } : { confirm: $('del-confirm').value.trim().toUpperCase() === T('acct.del.word', 'DELETE').toUpperCase() ? 'DELETE' : '' };
        if (emailAccount && !body.password) { say('del-msg', T('acct.del.needPassword', 'Type your password to confirm.'), true); $('del-password').focus(); return; }
        if (!emailAccount && !body.confirm) { say('del-msg', T('acct.del.needWord', 'Type DELETE to confirm.'), true); $('del-confirm').focus(); return; }
        const btn = $('del-go');
        btn.disabled = true;
        say('del-msg', T('acct.del.working', 'Deleting…'));
        try {
            const res = await fetch('/api/auth/delete-account', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            let json = null;
            try { json = await res.json(); } catch (e) { /* none */ }
            if (!res.ok) {
                const code = json && json.error && json.error.code;
                say('del-msg', code === 'bad_password' ? T('acct.del.badPassword', 'That password is not right.')
                    : code === 'partial' ? T('acct.del.partial', 'Part of your data could not be deleted just now. Try again: what is left will go.')
                        : T('acct.del.failed', 'Your account could not be deleted just now. Nothing was deleted; try again shortly.'), true);
                btn.disabled = false;
                return;
            }
            // Gone: sign this device out, and its own times too if asked.
            const keys = SIGN_IN_KEYS.concat($('del-local').checked ? TIME_KEYS : []);
            try { keys.forEach(k => localStorage.removeItem(k)); sessionStorage.setItem(DONE_KEY, '1'); } catch (e) { /* private mode */ }
            location.hash = '#home';
            location.reload();
        } catch (e) {
            say('del-msg', T('acct.del.failed', 'Your account could not be deleted just now. Nothing was deleted; try again shortly.'), true);
            btn.disabled = false;
        }
    }

    // After the reload: say it is done, once.
    function farewell() {
        let done = false;
        try { done = sessionStorage.getItem(DONE_KEY) === '1'; sessionStorage.removeItem(DONE_KEY); } catch (e) { return; }
        if (!done) return;
        const note = document.createElement('div');
        note.className = 'acct-gone';
        note.setAttribute('role', 'status');
        note.textContent = T('acct.del.done', 'Your account was deleted. Thank you for cubing with us.');
        document.body.appendChild(note);
        setTimeout(() => note.remove(), 8000);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const ex = $('account-export');
        if (ex) ex.addEventListener('click', download);
        const del = $('account-delete');
        if (del) del.addEventListener('click', openDelete);
        const modal = $('delete-modal');
        if (modal) {
            $('delete-close').addEventListener('click', closeDelete);
            $('del-cancel').addEventListener('click', closeDelete);
            $('del-go').addEventListener('click', erase);
            modal.addEventListener('click', (e) => { if (e.target === modal) closeDelete(); });
            modal.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') closeDelete();
                if (e.key === 'Enter' && (e.target.id === 'del-password' || e.target.id === 'del-confirm')) erase();
            });
        }
        farewell();
    });
})(typeof self !== 'undefined' ? self : this);
