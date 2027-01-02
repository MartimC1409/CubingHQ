/* ============================================================
   CubingHQ — Application Logic (WCA API Integrated)
   ============================================================ */

(function () {
    'use strict';

    // ========== I18N ==========
    // Module-wide shorthand for AppI18N.t(). The English text is always passed
    // as the fallback, so a missing key degrades to the original copy instead
    // of leaking a raw key into the UI.
    const i18nT = (key, fallback) => (window.AppI18N ? window.AppI18N.t(key, fallback) : fallback);

    // ========== STORAGE ==========
    // A browser that blocks site data throws on any use of localStorage, and a
    // full one throws on writing. Neither may stop the page: what cannot be
    // kept only lasts for this visit.
    const storage = {
        get: (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } },
        set: (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* blocked or full */ } },
        remove: (key) => { try { localStorage.removeItem(key); } catch (e) { /* blocked */ } },
    };

    // ========== CONSTANTS ==========
    const WCA_API = 'https://www.worldcubeassociation.org/api/v0';
    const WCA_OAUTH_URL = 'https://www.worldcubeassociation.org/oauth/authorize';
    const WCA_CLIENT_ID = '1JYkddNS-8RmLWFIWcfkzxCDReFBT8lSoOZpY4j4_YY'; // Replace with real Client ID from WCA
    const OAUTH_REDIRECT_URI = window.location.origin + window.location.pathname;

    // Shared with the news generator: record-format.js.
    const EVENT_NAMES = window.RecordFormat.EVENT_NAMES;

    // WCA round-naming convention, given the TOTAL number of rounds an
    // event has: the last round is always the Final, the one before it a
    // Semi-Final (only when there are 3+ rounds), and earlier rounds are
    // numbered.  1→Final · 2→Round 1, Final · 3→Round 1, Semi-Final, Final
    // · 4→Round 1, Round 2, Semi-Final, Final.
    function roundNamesFor(total) {
        const t = Math.max(1, total || 1);
        const final = () => i18nT('round.final', 'Final');
        const numbered = (i) => i18nT('round.n', 'Round {n}').replace('{n}', i);
        if (t === 1) return { 1: final() };
        const names = {};
        for (let i = 1; i <= t; i++) {
            if (i === t) names[i] = final();
            else if (i === t - 1 && t >= 3) names[i] = i18nT('round.semi', 'Semi-Final');
            else names[i] = numbered(i);
        }
        return names;
    }

    // Name of `round` within an event that has `total` rounds (defaults to
    // the active simulation's round count).
    function getRoundName(round, total) {
        const t = total || state.numRounds || 4;
        return roundNamesFor(t)[round] || i18nT('round.n', 'Round {n}').replace('{n}', round);
    }

    // ---------- Competitor pacing ----------
    // How long a simulated competitor waits between attempts, in ms. It was
    // 0-30s, which for a ~38s Megaminx meant a whole five-attempt round in
    // just over four minutes — the top competitors were finished before a real
    // person had done their second solve. In an actual competition you queue,
    // get scrambled for and judged between every attempt.
    const ATTEMPT_GAP_MIN = 60000;
    const ATTEMPT_GAP_MAX = 120000;
    const attemptGap = () => ATTEMPT_GAP_MIN + Math.random() * (ATTEMPT_GAP_MAX - ATTEMPT_GAP_MIN);

    // ---------- Advancement ----------
    // The WCA decides who advances with the round's `advancementCondition`,
    // which the WCIF gives us verbatim. This used to be invented — a table of
    // 75%/50%/33% — which is how a competitor who finished 31st at a
    // competition where only the top 14 advanced was told he had gone through.
    //
    // Worse, the end-of-round message and startNextRound() computed it
    // separately and disagreed: the message used the table, the next round cut
    // at a flat 50%. Everything below goes through one function so they cannot
    // drift apart again.

    // The condition for the round being played, or null for a final (and for
    // any round we have no WCIF for).
    function advancementConditionFor(round) {
        const idx = (round || state.round) - 1;
        const r = (state.wcifRounds || [])[idx];
        return (r && r.advancementCondition) || null;
    }

    // The ranking result for one competitor: the average for Ao5/Mo3 rounds,
    // falling back to the single when there is no average yet.
    function rankingResult(c) {
        if (c.average !== undefined && c.average !== Infinity) return c.average;
        return c.best !== undefined ? c.best : Infinity;
    }

    // How many of `standings` (sorted best-first) advance out of `round`, plus
    // a phrase describing the rule so the message can state it rather than
    // leave the competitor guessing.
    function advancementInfo(standings, round) {
        const total = standings.length;
        const cond = advancementConditionFor(round);
        let count = null;
        let rule = '';

        if (cond) {
            if (cond.type === 'ranking') {
                count = cond.level;
                rule = i18nT('adv.ruleRanking', 'the top {n} advanced').replace('{n}', cond.level);
            } else if (cond.type === 'percent') {
                count = Math.floor((total * cond.level) / 100);
                rule = i18nT('adv.rulePercent', 'the top {n}% advanced').replace('{n}', cond.level);
            } else if (cond.type === 'attemptResult') {
                const limit = cond.level / 100;
                count = standings.filter(c => rankingResult(c) < limit).length;
                rule = i18nT('adv.ruleResult', 'anyone under {t} advanced').replace('{t}', formatTime(limit));
            }
        }

        if (count === null) {
            // No competition loaded: a custom sim still needs a rule, but it
            // gets stated on screen instead of applied silently.
            const fallback = { 1: 0.75, 2: 0.5, 3: 0.33 };
            const rate = fallback[round || state.round] || 0.5;
            count = Math.ceil(total * rate);
            rule = i18nT('adv.ruleEstimated', 'about the top {n}% advanced (no competition data)')
                .replace('{n}', Math.round(rate * 100));
        }

        // WCA Regulation 9p1: never more than three quarters of the round.
        count = Math.min(count, Math.floor(total * 0.75));
        count = Math.max(0, Math.min(count, total));
        return { count, rule, fromWcif: !!cond };
    }

    // Events that use Mean of 3 (instead of Average of 5)
    const MEAN_OF_3_EVENTS = ['666', '777', '333bf', '444bf', '555bf', '333fm', '333mbf'];

    // There is deliberately no pool of invented competitor names here.
    //
    // There used to be: two index-aligned lists built from real cubers, which
    // were then shuffled together. Random pairing re-emitted actual people —
    // "Max Park", "Feliks Zemdegs", "Yiheng Wang" are all reachable, and
    // Yiheng Wang holds a world record in world-records.js — with invented times
    // attached to them on a leaderboard. Filling a field with a real person's
    // name and made-up results is not something a simulator should do.
    //
    // Opponents now come from the competition's own WCIF registrations when
    // it has them, and are numbered placeholders when it does not.

    // Average variations by event
    const EVENT_VARIATION = {
        '333': 0.12, '222': 0.18, '444': 0.10, '555': 0.08,
        '666': 0.07, '777': 0.06, '333oh': 0.13, '333bf': 0.15,
        'pyram': 0.20, 'skewb': 0.20, 'sq1': 0.18,
        'minx': 0.08, 'clock': 0.15
    };

    // Country ISO2 to flag image (works on Windows unlike emoji flags).
    //
    // The alt text is the country's NAME, not its code: a screen reader
    // reading "P T" says nothing, and the flag is often the only place a
    // row states which country someone competes for. Pass alt:'' for the
    // cases where the name is already written next to it, so it is not
    // announced twice.
    function countryFlagImg(iso2, size = 20, altText) {
        if (!iso2 || iso2.length !== 2) return '<span class="flag-placeholder" role="img" aria-label="Unknown country">&#127757;</span>';
        const code = iso2.toLowerCase();
        const W = window.WcaCountries;
        const label = altText !== undefined
            ? altText
            : ((W && W.nameForIso2 && W.nameForIso2(iso2)) || iso2.toUpperCase());
        return `<img src="https://flagcdn.com/${code}.svg" alt="${esc(label)}" class="country-flag" style="width: ${size}px; height: auto" loading="lazy" onerror="this.outerHTML='&#127757;'">`;
    }

    // Escape a string for safe interpolation into innerHTML.
    function esc(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Keep text-only version for non-HTML contexts
    function countryFlag(iso2) {
        if (!iso2 || iso2.length !== 2) return '🌍';
        const codePoints = [...iso2.toUpperCase()].map(c => 0x1F1E6 + c.charCodeAt(0) - 65);
        return String.fromCodePoint(...codePoints);
    }

    // Hardcoded WCA World Records (verified July 2026)
    // Curated holder metadata, shared with admin_records.html so the page
    // that edits the data and the page that renders it can never drift
    // apart again. The empty fallback keeps the records view rendering
    // live times if the script is ever missing.
    const WORLD_RECORDS = (typeof window !== 'undefined' && window.WorldRecords) || {};

    // ========== STATE ==========
    // Synthesized in ambient-noise.js rather than streamed from a file. Same
    // volume/currentTime/play/pause surface, so everything below is unchanged.
    const ambientNoise = window.createAmbientNoise
        ? window.createAmbientNoise()
        : { loop: true, volume: 0, currentTime: 0, play: () => Promise.resolve(), pause: () => {} };
    ambientNoise.loop = true;
    ambientNoise.volume = 0.4;
    let compNoiseMuted = false;
    let compNoiseVolume = 0.4;

    const state = {
        // Config
        compId: '',
        compName: '',
        compData: null,     // Full competition API data
        wcifData: null,     // WCIF data
        wcifRounds: [],     // the selected event's rounds, straight from the WCIF
        wcifRoundsKnown: false, // false when the WCIF could not be fetched
        worldRecords: null, // Cached WCA world records
        event: '333',
        numSolves: 5,
        round: 1,
        numRounds: 4,       // rounds this event has (from WCIF; 4 for custom sims)
        numCompetitors: 30,
        playerName: '',
        playerWcaId: '',
        playerData: null,   // Full WCA person data
        playerAvg: 12,      // From PR
        goalTime: null,
        timeLimit: 600,
        cutoff: 0,
        soundEnabled: true,
        liveMode: false,
        spacebarTimer: false,

        // Runtime
        currentSolve: 0,
        scrambles: [],
        solves: [],
        competitors: [],
        timerState: 'idle',
        timerStart: 0,
        timerValue: 0,
        inspectionStart: 0,
        inspectionValue: 15,
        timerInterval: null,
        inspectionInterval: null,
        rtInterval: null,
        selectedPenalty: 'none',
        currentView: 'home',
        history: [],
        spaceHeld: false,
        holdTimeout: null,
        timerRaf: 0,
    };

    // ========== DOM REFERENCES ==========
    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => document.querySelectorAll(sel);

    // ========== INITIALIZATION ==========
    let initializeAlgorithmsUI = () => { };

    function checkOAuthCallback() {
        const hash = window.location.hash;
        if (hash.includes('access_token=')) {
            const params = new URLSearchParams(hash.substring(1));
            const token = params.get('access_token');
            if (token) {
                storage.set('wca_access_token', token);
                window._justLoggedIn = true;
                // Remove token from URL
                window.history.replaceState(null, null, window.location.pathname);
                // Returned so the caller can tell a fresh redirect from a
                // token that has been sitting in storage since last time —
                // which is the difference between linking an account and
                // simply still being signed in.
                return token;
            }
        }
        return null;
    }

    async function fetchWCAProfile() {
        const token = storage.get('wca_access_token');
        if (!token) return;

        try {
            const res = await fetch(`${WCA_API}/me`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                state.userProfile = data.me;
                updateUIAfterLogin();
                showToast(i18nT('toast.welcomeBack', 'Welcome back, {name}!').replace('{name}', data.me.name.split(' ')[0]), 'success');
                closeLoginModal();
                // Populates the friends badge and lists for this session,
                // without waiting for someone to open the Friends view.
                reloadFriendsList();

                // Automatically load their WCA stats if they have a WCA ID
                if (state.userProfile.wca_id) {
                    await lookupWCAProfile(state.userProfile.wca_id, true);
                    
                    // If they just logged in, switch to stats view!
                    if (window._justLoggedIn) {
                        switchView('statistics');
                        window._justLoggedIn = false;
                    }
                }
            } else if (res.status === 401) {
                // The WCA says the token is no longer valid: that is a
                // real sign-out. Anything else — a rate limit, a WCA
                // outage — used to land here too and deleted a perfectly
                // good sign-in, so every page load during a WCA hiccup
                // signed people out.
                localStorage.removeItem('wca_access_token');
                forgetNavProfile();
            } else {
                console.warn(`[auth] WCA profile unavailable (HTTP ${res.status}); keeping the sign-in`);
            }
        } catch (err) {
            console.error('Failed to fetch WCA profile', err);
        }
    }

    // What timer.html shows in its navbar (nav-session.js):
    // a name and a picture, never a credential. They cannot restore a
    // session themselves, so without this they said "Login" to people who
    // were signed in.
    const NAV_PROFILE_KEY = 'chq_nav_profile';
    function rememberNavProfile() {
        const p = state.userProfile;
        if (!p) return;
        try {
            localStorage.setItem(NAV_PROFILE_KEY, JSON.stringify({
                name: p.name || '',
                picture: p.avatarUrl || (p.avatar && p.avatar.url) || null,
                source: p.source === 'email' ? 'email' : 'wca',
                wcaId: p.wca_id || null,
            }));
        } catch (e) { /* private mode */ }
    }
    function forgetNavProfile() {
        try { localStorage.removeItem(NAV_PROFILE_KEY); } catch (e) { /* private mode */ }
    }

    function updateUIAfterLogin() {
        if (!state.userProfile) return;
        announceAuthChange();
        rememberNavProfile();
        // Only an email account has a link to undo. A WCA sign-in has
        // nothing to unlink — it IS the WCA account, and offering it
        // there would read as a way to delete something.
        const unlinkBtn = $('#unlink-wca-btn');
        if (unlinkBtn) {
            const linked = state.userProfile.source === 'email' && !!state.userProfile.wca_id;
            unlinkBtn.style.display = linked ? '' : 'none';
        }
        refreshStatsOwner();
        let navBtn = $('#nav-login-btn') || $('#nav-profile-btn');
        if (navBtn) {
            // In order: a picture the account uploaded, the WCA's picture
            // for a WCA sign-in, then their initials. The old fallback was
            // the WCA's grey silhouette — a picture of nobody, fetched
            // from someone else's server to say we had nothing.
            const uploaded = state.userProfile.avatarUrl;
            const fromWca = state.userProfile.avatar?.url;

            // Clone the button to remove old login listeners
            const newBtn = navBtn.cloneNode(true);
            const picture = uploaded || fromWca;
            newBtn.innerHTML = picture
                ? `<img src="${esc(picture)}" alt="" class="nav-avatar">`
                : `<span class="nav-avatar nav-avatar--initials" aria-hidden="true">${esc(initialsOf(state.userProfile.name))}</span>`;
            newBtn.title = "Profile";
            newBtn.id = 'nav-profile-btn';
            navBtn.parentNode.replaceChild(newBtn, navBtn);
            
            newBtn.addEventListener('click', async () => {
                // An email account has no statistics view to live in, so
                // this is where its picture, its WCA link and its logout
                // button are. A WCA sign-in already has all three in the
                // statistics view and goes straight there.
                if (state.userProfile && state.userProfile.source === 'email') {
                    openAccountModal();
                } else if (state.userProfile && state.userProfile.wca_id) {
                    await lookupWCAProfile(state.userProfile.wca_id, true);
                    switchView('statistics');
                } else {
                    showToast(i18nT('toast.noWcaLinked', 'No WCA ID linked to this account.'), 'info');
                }
            });
        }
    }

    // ========== EMAIL + PASSWORD ACCOUNTS ==========
    //
    // Sits alongside the WCA sign-in rather than replacing it. The two
    // produce the same thing as far as the rest of the app is concerned:
    // a `state.userProfile` with a name and a stable id. Only the battle
    // room gate and the API header care which one it came from, and only
    // because a session token and a WCA token verify differently on the
    // server.
    const AUTH_TOKEN_KEY = 'chq_auth_token';

    function storedAuthToken() {
        try { return localStorage.getItem(AUTH_TOKEN_KEY) || null; } catch (e) { return null; }
    }

    /**
     * The bearer token for our own API, whichever sign-in is in use.
     *
     * The server tries the cheap local check first and falls back to
     * asking the WCA, so it does not need to be told which kind this is.
     */
    function authToken() {
        const session = storedAuthToken();
        if (session) return session;
        try { return localStorage.getItem('wca_access_token') || null; } catch (e) { return null; }
    }

    function isSignedIn() { return !!state.userProfile; }

    // What Cube Fights (fight-ui.js, fight-online.js) needs from the app,
    // and nothing more: who is signed in, their token, a way to ask them
    // to sign in, and the toast.
    window.CubingHQApp = {
        authToken: () => authToken(),
        profile: () => state.userProfile,
        isSignedIn: () => isSignedIn(),
        openLogin: () => openLoginModal(),
        toast: (message, type) => showToast(message, type),
        // Avatars (avatar-maker.js), which say in their own dialog what went wrong.
        saveAvatar: (dataUrl) => saveAvatar(dataUrl, () => {}),
    };
    function announceAuthChange() {
        document.dispatchEvent(new CustomEvent('chq-auth-changed', { detail: { signedIn: isSignedIn() } }));
        if (isSignedIn()) goBackSignedIn();
    }

    // Another page of ours that needs an account sends people here and
    // writes down where to bring them back to. Installed on a phone there
    // is no address bar to find that page again with. It only lasts half
    // an hour, and only a path on this site is taken.
    const RETURN_KEY = 'chq_return';
    function askedToReturn() {
        try {
            const { to, at } = JSON.parse(sessionStorage.getItem(RETURN_KEY)) || {};
            return Date.now() - at < 30 * 60 * 1000 && /^\/[a-z]+\/$/.test(to) ? to : null;
        } catch (e) { return null; }
    }
    function goBackSignedIn() {
        const to = askedToReturn();
        if (!to) return;
        sessionStorage.removeItem(RETURN_KEY);
        window.location.assign(to);
    }

    function setAccountProfile(user, extra) {
        state.userProfile = Object.assign({
            uid: user.uid,
            name: user.name || 'Cuber',
            email: user.email || null,
            // Present once a WCA account has been linked. The rest of the
            // app reads wca_id and does not care how it got there, so a
            // linked email account behaves like a WCA sign-in everywhere
            // that matters — stats, records, and the battle identity.
            wca_id: user.wcaId || null,
            avatarUrl: user.avatar || null,
            // An email account that has not followed its confirmation
            // link yet (accounts made before confirmation existed have).
            emailVerified: user.emailVerified !== false,
            source: 'email',
        }, extra || {});
    }

    // ----- Confirming the email address, from the welcome email -----
    // #verify_uid=...&verify_token=..., a fragment like the reset link,
    // so the token never reaches a server log.
    function accountNotice(text, bad) {
        const note = document.createElement('div');
        note.className = 'acct-gone' + (bad ? ' is-bad' : '');
        note.setAttribute('role', 'status');
        note.textContent = text;
        document.body.appendChild(note);
        setTimeout(() => note.remove(), 8000);
    }
    async function checkEmailVerifyLink() {
        const hash = window.location.hash;
        if (!hash.includes('verify_uid=') || !hash.includes('verify_token=')) return false;
        const params = new URLSearchParams(hash.substring(1));
        const uid = params.get('verify_uid');
        const token = params.get('verify_token');
        window.history.replaceState(null, null, window.location.pathname + '#home');
        if (!uid || !token) return false;
        try {
            const res = await fetch('/api/auth/verify-email', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uid, token }),
            });
            if (!res.ok) throw new Error(String(res.status));
            accountNotice(i18nT('verify.done', 'Your email is confirmed. Friends, groups and a public profile are open to you.'));
            if (state.userProfile && state.userProfile.uid === uid) {
                state.userProfile.emailVerified = true;
                renderAccountModal();
            }
        } catch (e) {
            accountNotice(i18nT('verify.bad', 'That confirmation link is invalid or has expired. Ask for a new one from your account.'), true);
        }
        return true;
    }

    async function resendVerification() {
        const btn = $('#account-verify-resend');
        const msg = $('#account-verify-msg');
        if (btn) btn.disabled = true;
        try {
            const res = await fetch('/api/auth/resend-verification', { method: 'POST', headers: { Authorization: `Bearer ${storedAuthToken()}` } });
            let body = null;
            try { body = await res.json(); } catch (e) { /* none */ }
            if (body && body.verified) { state.userProfile.emailVerified = true; renderAccountModal(); return; }
            if (msg) msg.textContent = res.ok ? i18nT('verify.sent', 'Sent. Check your inbox (and the spam folder).')
                : res.status === 429 ? i18nT('verify.wait', 'A few links were sent already. Check your inbox, or try again in an hour.')
                    : i18nT('verify.failed', 'The email could not be sent just now. Try again shortly.');
        } catch (e) {
            if (msg) msg.textContent = i18nT('verify.failed', 'The email could not be sent just now. Try again shortly.');
        }
        if (btn) btn.disabled = false;
    }

    /** Turns a stored token back into a signed-in state on page load. */
    async function restoreAccountSession() {
        const token = storedAuthToken();
        if (!token) return false;
        try {
            const res = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) {
                // 401 means expired or revoked; anything else is our
                // problem, and forgetting the token would sign someone out
                // for a server hiccup.
                if (res.status === 401) {
                    localStorage.removeItem(AUTH_TOKEN_KEY);
                    forgetNavProfile();
                }
                return false;
            }
            const body = await res.json();
            if (!body || !body.user) return false;
            // The name was changed on another device: a token that says so.
            if (body.token) { try { localStorage.setItem(AUTH_TOKEN_KEY, body.token); } catch (e) { /* private mode */ } }
            setAccountProfile(body.user);
            updateUIAfterLogin();
            reloadFriendsList();
            return true;
        } catch (e) {
            console.error('[auth] could not restore session', e);
            return false;
        }
    }

    /** Shared by the sign-in and sign-up submissions. */
    async function submitAccountForm(mode) {
        const emailEl = $('#auth-email');
        const passwordEl = $('#auth-password');
        const nameEl = $('#auth-name');
        const button = $('#auth-submit-btn');
        if (!emailEl || !passwordEl || !button) return;

        const email = emailEl.value.trim();
        if (!email) { showAuthError(i18nT('auth.needEmail', 'Enter your email address.'), emailEl); return; }

        if (mode === 'reset-request') { await submitPasswordResetRequest(email, button); return; }

        const password = passwordEl.value;
        if (!password) { showAuthError(i18nT('auth.needPassword', 'Enter your password.'), passwordEl); return; }

        // Both boxes are checked here rather than with the `required`
        // attribute, because the form is novalidate and a browser's own
        // message would not be announced by the error region the rest of
        // this form uses. Focus goes to the box that is missing.
        if (mode === 'signup') {
            const terms = $('#auth-accept-terms');
            const age = $('#auth-confirm-age');
            if (terms && !terms.checked) {
                showAuthError(i18nT('auth.needTerms',
                    'Please agree to the Terms of Use and Privacy Policy.'), terms);
                return;
            }
            if (age && !age.checked) {
                showAuthError(i18nT('auth.needAge',
                    'You need to be 13 or older to create an account.'), age);
                return;
            }
        }

        clearAuthError();
        const label = button.textContent;
        button.disabled = true;
        button.textContent = i18nT('auth.working', 'One moment...');

        let body = null, status = 0;
        try {
            const payload = { email, password };
            if (mode === 'signup' && nameEl && nameEl.value.trim()) payload.name = nameEl.value.trim();
            const res = await fetch(`/api/auth/${mode === 'signup' ? 'signup' : 'login'}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            status = res.status;
            body = await res.json().catch(() => null);
        } catch (e) {
            console.error('[auth] request failed', e);
        } finally {
            button.disabled = false;
            button.textContent = label;
        }

        if (!body || !body.token || !body.user) {
            // The server's message is written to be shown, so prefer it
            // over anything invented here — it is the only one that knows
            // whether this was a wrong password, a taken address or a
            // deployment with accounts switched off.
            const message = (body && body.error && body.error.message)
                || (status === 0
                    ? i18nT('auth.offline', "Couldn't reach the server. Check your connection.")
                    : i18nT('auth.failed', 'That did not work. Try again.'));
            showAuthError(message);
            return;
        }

        try { localStorage.setItem(AUTH_TOKEN_KEY, body.token); } catch (e) { /* private mode */ }
        setAccountProfile(body.user);
        updateUIAfterLogin();
        closeLoginModal();
        showToast(i18nT('toast.welcomeBack', 'Welcome back, {name}!')
            .replace('{name}', String(body.user.name || 'Cuber').split(' ')[0]), 'success');
    }

    /**
     * Requests a reset link.
     *
     * The server answers success whether or not the address has an
     * account — see request-reset.js — so this never has a "wrong
     * email" branch to show. The modal stays open and the confirmation
     * message replaces the usual close-and-toast, because there is
     * nothing to sign in to yet.
     */
    async function submitPasswordResetRequest(email, button) {
        clearAuthError();
        const label = button.textContent;
        button.disabled = true;
        button.textContent = i18nT('auth.working', 'One moment...');

        let ok = false, message = null;
        try {
            const res = await fetch('/api/auth/request-reset', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email }),
            });
            const body = await res.json().catch(() => null);
            ok = res.ok && body && body.sent === true;
            if (!ok) message = body && body.error && body.error.message;
        } catch (e) {
            console.error('[auth] reset request failed', e);
        } finally {
            button.disabled = false;
            button.textContent = label;
        }

        if (!ok) {
            showAuthError(message || i18nT('auth.offline', "Couldn't reach the server. Check your connection."));
            return;
        }
        const sentMsg = $('#auth-reset-sent');
        if (sentMsg) sentMsg.style.display = 'block';
        $('#auth-email').value = '';
    }

    // ----- Setting a new password, from an emailed link -----
    let _resetPasswordUid = null;
    let _resetPasswordToken = null;

    /**
     * Reads #reset_uid=...&reset_token=... from the URL, the same way
     * checkOAuthCallback reads the WCA's #access_token=. A hash
     * fragment, not a query string, so the token never reaches this
     * site's own access logs or a Referer header on the page it opens.
     *
     * @returns true if a reset link was present (and the modal opened)
     */
    function checkPasswordResetLink() {
        const hash = window.location.hash;
        if (!hash.includes('reset_uid=') || !hash.includes('reset_token=')) return false;

        const params = new URLSearchParams(hash.substring(1));
        const uid = params.get('reset_uid');
        const token = params.get('reset_token');
        window.history.replaceState(null, null, window.location.pathname);
        if (!uid || !token) return false;

        _resetPasswordUid = uid;
        _resetPasswordToken = token;
        openResetPasswordModal();
        return true;
    }

    function openResetPasswordModal() {
        const modal = $('#reset-password-modal');
        if (!modal) return;
        const err = $('#reset-password-error');
        if (err) { err.style.display = 'none'; err.textContent = ''; }
        if ($('#reset-password-new')) $('#reset-password-new').value = '';
        if ($('#reset-password-confirm')) $('#reset-password-confirm').value = '';
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const dialog = modal.querySelector('.lu-dialog');
        if (dialog) dialog.focus();
    }

    function closeResetPasswordModal() {
        const modal = $('#reset-password-modal');
        if (modal) { modal.style.display = 'none'; document.body.style.overflow = ''; }
        _resetPasswordUid = null;
        _resetPasswordToken = null;
    }

    async function submitNewPassword() {
        const pw = ($('#reset-password-new') || {}).value || '';
        const confirm = ($('#reset-password-confirm') || {}).value || '';
        const errEl = $('#reset-password-error');
        const button = $('#reset-password-submit');
        const showErr = (msg) => { if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; } };
        if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

        if (!pw) { showErr(i18nT('auth.needPassword', 'Enter your password.')); return; }
        if (pw !== confirm) { showErr(i18nT('auth.passwordsDontMatch', "Those passwords don't match.")); return; }
        if (!_resetPasswordUid || !_resetPasswordToken) {
            showErr(i18nT('auth.resetLinkExpired', 'That reset link is invalid or has expired. Request a new one.'));
            return;
        }

        const label = button.textContent;
        button.disabled = true;
        button.textContent = i18nT('auth.working', 'One moment...');

        let body = null, status = 0;
        try {
            const res = await fetch('/api/auth/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uid: _resetPasswordUid, token: _resetPasswordToken, password: pw }),
            });
            status = res.status;
            body = await res.json().catch(() => null);
        } catch (e) {
            console.error('[auth] reset-password failed', e);
        } finally {
            button.disabled = false;
            button.textContent = label;
        }

        if (!body || !body.token || !body.user) {
            showErr((body && body.error && body.error.message)
                || (status === 0
                    ? i18nT('auth.offline', "Couldn't reach the server. Check your connection.")
                    : i18nT('auth.failed', 'That did not work. Try again.')));
            return;
        }

        try { localStorage.setItem(AUTH_TOKEN_KEY, body.token); } catch (e) { /* private mode */ }
        setAccountProfile(body.user);
        updateUIAfterLogin();
        closeResetPasswordModal();
        showToast(i18nT('toast.passwordReset', 'Password changed — you\'re signed in.'), 'success');
    }

    // ----- The account panel -----
    let _accountOpener = null;

    /** "Ana Silva" -> "AS". One letter is fine; zero falls back. */
    function initialsOf(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '?';
        const first = parts[0][0] || '';
        const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
        return (first + last).toUpperCase();
    }

    function renderAccountModal() {
        const p = state.userProfile;
        if (!p) return;

        const avatar = $('#account-avatar');
        if (avatar) {
            const picture = p.avatarUrl || p.avatar?.url;
            if (picture) {
                avatar.style.backgroundImage = `url("${picture.replace(/"/g, '%22')}")`;
                avatar.textContent = '';
            } else {
                avatar.style.backgroundImage = '';
                avatar.textContent = initialsOf(p.name);
            }
        }
        const clear = $('#account-avatar-clear');
        if (clear) clear.style.display = p.avatarUrl ? '' : 'none';

        const title = $('#account-title');
        if (title) title.textContent = p.name || 'Your account';
        const email = $('#account-email');
        if (email) email.textContent = p.email || '';

        const linked = !!p.wca_id;
        const linkedRow = $('#account-wca-linked');
        if (linkedRow) linkedRow.style.display = linked ? '' : 'none';
        const wcaId = $('#account-wca-id');
        if (wcaId) wcaId.textContent = p.wca_id || '';
        const linkBtn = $('#account-link');
        if (linkBtn) linkBtn.style.display = linked ? 'none' : '';
        const statsBtn = $('#account-stats');
        if (statsBtn) statsBtn.style.display = linked ? '' : 'none';

        const err = $('#account-avatar-error');
        if (err) { err.textContent = ''; err.style.display = 'none'; }

        const verify = $('#account-verify');
        if (verify) {
            const pending = p.source === 'email' && p.emailVerified === false;
            verify.hidden = !pending;
            const t = $('#account-verify-text');
            if (t && pending) t.textContent = i18nT('verify.pending', 'Confirm your email address: we sent a link to {email}. Until then, friends, groups and a public profile wait.').replace('{email}', p.email || '');
        }
    }

    document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#account-verify-resend')) resendVerification(); });

    function openAccountModal() {
        const modal = $('#account-modal');
        if (!modal) return;
        renderAccountModal();
        showNameForm(false);
        _accountOpener = document.activeElement;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const dialog = modal.querySelector('.lu-dialog');
        if (dialog) dialog.focus();
    }

    function closeAccountModal() {
        const modal = $('#account-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (_accountOpener && document.contains(_accountOpener)) _accountOpener.focus();
        _accountOpener = null;
    }

    function showAccountError(message) {
        const el = $('#account-avatar-error');
        if (el) { el.textContent = message; el.style.display = 'block'; }
    }

    // Resized here rather than on the server, because the alternative is
    // sending a 4MB phone photo through a serverless request body to
    // produce an 84px circle. A canvas does it before anything leaves
    // the device.
    const AVATAR_PX = 256;
    const AVATAR_QUALITY = 0.82;

    function fileToSquareDataUrl(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                try {
                    // Centre crop to a square, so a portrait photo does not
                    // arrive squashed into a circle.
                    const side = Math.min(img.width, img.height);
                    const sx = (img.width - side) / 2;
                    const sy = (img.height - side) / 2;
                    const canvas = document.createElement('canvas');
                    canvas.width = canvas.height = AVATAR_PX;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
                    resolve(canvas.toDataURL('image/jpeg', AVATAR_QUALITY));
                } catch (e) { reject(e); }
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image')); };
            img.src = url;
        });
    }

    /** True once it is on the account. */
    async function saveAvatar(dataUrl, onError = showAccountError) {
        const token = storedAuthToken();
        if (!token) return false;

        let body = null;
        try {
            const res = await fetch('/api/auth/avatar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ avatar: dataUrl }),
            });
            body = await res.json().catch(() => null);
        } catch (e) {
            console.error('[auth] saving the picture failed', e);
        }

        if (!body || !body.user) {
            onError((body && body.error && body.error.message)
                || i18nT('account.pictureFailed', "That picture couldn't be saved. Try another one."));
            return false;
        }
        setAccountProfile(body.user);
        updateUIAfterLogin();
        renderAccountModal();
        return true;
    }

    async function pickAvatar(file) {
        if (!file) return;
        let dataUrl;
        try {
            dataUrl = await fileToSquareDataUrl(file);
        } catch (e) {
            showAccountError(i18nT('account.pictureUnreadable', "That file couldn't be read as an image."));
            return;
        }
        await saveAvatar(dataUrl);
    }

    // ----- Changing the display name -----
    function showNameForm(open) {
        const form = $('#account-name-form'), edit = $('#account-name-edit');
        if (!form || !edit) return;
        form.hidden = !open;
        edit.hidden = open;
        sayAboutName('');
        if (open) {
            const input = $('#account-name-input');
            input.value = (state.userProfile && state.userProfile.name) || '';
            input.focus();
            input.select();
        }
    }

    function sayAboutName(text, bad) {
        const msg = $('#account-name-msg');
        if (!msg) return;
        msg.textContent = text;
        msg.classList.toggle('is-bad', !!bad);
    }

    async function saveName() {
        const token = storedAuthToken(), input = $('#account-name-input'), save = $('#account-name-save');
        if (!token || save.disabled) return;
        sayAboutName('');
        save.disabled = true;
        let status = 0, body = null;
        try {
            const res = await fetch('/api/auth/name', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ name: input.value }),
            });
            status = res.status;
            body = await res.json().catch(() => null);
        } catch (e) {
            console.error('[auth] changing the name failed', e);
        }
        save.disabled = false;
        // Signed out while it was on its way: nothing of it stays here.
        if (!state.userProfile || storedAuthToken() !== token) return;

        if (!body || !body.token) {
            const code = body && body.error && body.error.code;
            sayAboutName(code === 'no_name' ? i18nT('account.nameNeeded', 'Write a name.')
                : code === 'bad_name' ? i18nT('account.nameBad', 'Choose another name, with up to 40 characters: no insults, email addresses, phone numbers or links.')
                : status === 429 ? i18nT('account.nameWait', 'You changed it a few times already. Try again in an hour.')
                : status === 401 ? i18nT('account.nameSignIn', 'Sign in again to change your name.')
                : i18nT('account.nameFailed', "The name couldn't be saved. Try again shortly."), true);
            input.focus();
            return;
        }
        try { localStorage.setItem(AUTH_TOKEN_KEY, body.token); } catch (e) { /* private mode */ }
        state.userProfile.name = body.name;
        updateUIAfterLogin();
        renderAccountModal();
        showNameForm(false);
        sayAboutName(i18nT('account.nameSaved', 'Name changed.'));
        $('#account-name-edit').focus();
    }

    function signOut() {
        storage.remove('wca_access_token');
        try { localStorage.removeItem(AUTH_TOKEN_KEY); } catch (e) { /* private mode */ }
        forgetNavProfile();
        state.userProfile = null;
        announceAuthChange();
        closeAccountModal();
        restoreLoginNavButton();
        switchView('home');
        showToast(i18nT('toast.loggedOut', 'Logged out successfully'), 'success');

        // Nothing left to show without a session — a stale badge count or
        // a friends list from the account that just signed out would be
        // shown to whoever uses this browser next.
        friendsState.friends = [];
        friendsState.incoming = [];
        friendsState.outgoing = [];
        friendsState.groups = [];
        friendsState.selectedCompare.clear();
        friendsState.openGroupId = null;
        updateFriendsBadge();
        const requestsSection = $('#friend-requests-section');
        if (requestsSection) requestsSection.style.display = 'none';
        const friendsList = $('#friends-list');
        if (friendsList) friendsList.innerHTML = '';
        const groupsList = $('#friends-groups-list');
        if (groupsList) groupsList.innerHTML = '';
    }

    // ----- Linking a WCA account to an email account -----
    //
    // The WCA hands its token back through a redirect, and a redirect
    // carries no memory of why it was started. So the intent is written
    // down before leaving and read on the way back: without it, someone
    // linking their account would return looking exactly like someone
    // signing in with the WCA, and would be silently switched to a
    // different identity instead of having one attached.
    const LINK_INTENT_KEY = 'chq_wca_link_intent';

    function openLinkWcaModal() {
        const modal = $('#link-wca-modal');
        if (!modal) return;
        _linkOpener = document.activeElement;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const dialog = modal.querySelector('.lu-dialog');
        if (dialog) dialog.focus();
    }

    function closeLinkWcaModal() {
        const modal = $('#link-wca-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (_linkOpener && document.contains(_linkOpener)) _linkOpener.focus();
        _linkOpener = null;
    }

    function startWcaLink() {
        if (!storedAuthToken()) {
            showToast(i18nT('toast.signInFirst', 'Sign in first.'), 'info');
            return;
        }
        try { localStorage.setItem(LINK_INTENT_KEY, '1'); } catch (e) { /* private mode */ }
        closeLinkWcaModal();
        handleWCALogin();
    }

    /**
     * Finishes a link after the WCA redirect.
     *
     * The WCA token is handed to the server and never kept: the account
     * is identified by its own session, the competitor by the token, and
     * what comes back is a new session token that knows about both.
     */
    async function completeWcaLink(wcaToken) {
        try { localStorage.removeItem(LINK_INTENT_KEY); } catch (e) { /* private mode */ }

        const sessionToken = storedAuthToken();
        if (!sessionToken) return false;

        let body = null;
        try {
            const res = await fetch('/api/auth/link-wca', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${sessionToken}`,
                },
                body: JSON.stringify({ wcaToken }),
            });
            body = await res.json().catch(() => null);
        } catch (e) {
            console.error('[auth] linking failed', e);
        }

        if (!body || !body.token || !body.user) {
            showToast((body && body.error && body.error.message)
                || i18nT('toast.linkFailed', "Couldn't link that WCA account. Try again."), 'error');
            return false;
        }

        try { localStorage.setItem(AUTH_TOKEN_KEY, body.token); } catch (e) { /* private mode */ }
        setAccountProfile(body.user);

        // The avatar is the one thing the link response has no reason to
        // carry, and it is what makes the nav button look right. Best
        // effort: the link has already succeeded either way.
        try {
            const meRes = await fetch(`${WCA_API}/me`, { headers: { Authorization: `Bearer ${wcaToken}` } });
            if (meRes.ok) {
                const me = (await meRes.json()).me;
                if (me && me.avatar) setAccountProfile(body.user, { avatar: me.avatar });
            }
        } catch (e) { /* the link stands without it */ }

        updateUIAfterLogin();
        showToast(i18nT('toast.wcaLinked', 'WCA account linked — your records are on the way.'), 'success');
        if (body.user.wcaId) await lookupWCAProfile(body.user.wcaId, true);
        return true;
    }

    async function unlinkWca() {
        const sessionToken = storedAuthToken();
        if (!sessionToken) return;
        let body = null;
        try {
            const res = await fetch('/api/auth/unlink-wca', {
                method: 'POST', headers: { Authorization: `Bearer ${sessionToken}` },
            });
            body = await res.json().catch(() => null);
        } catch (e) { console.error('[auth] unlinking failed', e); }

        if (!body || !body.token || !body.user) {
            showToast(i18nT('toast.unlinkFailed', "Couldn't unlink that account. Try again."), 'error');
            return;
        }
        try { localStorage.setItem(AUTH_TOKEN_KEY, body.token); } catch (e) { /* private mode */ }
        // The WCA token was only ever held for the link; without one it
        // is a stale credential for an account this browser no longer
        // claims to be.
        try { localStorage.removeItem('wca_access_token'); } catch (e) { /* private mode */ }
        setAccountProfile(body.user);
        updateUIAfterLogin();
        showToast(i18nT('toast.wcaUnlinked', 'WCA account unlinked.'), 'success');
    }

    function showAuthError(message, focusEl) {
        const el = $('#auth-error');
        if (el) { el.textContent = message; el.style.display = 'block'; }
        if (focusEl) focusEl.focus();
    }

    function clearAuthError() {
        const el = $('#auth-error');
        if (el) { el.textContent = ''; el.style.display = 'none'; }
    }

    /** Switches the modal between "sign in", "create account" and "forgot password". */
    function setAuthMode(mode) {
        const signup = mode === 'signup';
        const resetRequest = mode === 'reset-request';
        clearAuthError();

        const resetSent = $('#auth-reset-sent');
        if (resetSent) resetSent.style.display = 'none';

        const nameField = $('#auth-name-field');
        if (nameField) nameField.style.display = signup ? 'block' : 'none';

        // Only asked when an account is actually being created. Signing in
        // again is not a fresh opportunity to agree to anything, and the
        // boxes are cleared on every switch so a stale tick from an
        // abandoned sign-up cannot stand in for a new one.
        const consentField = $('#auth-consent-field');
        if (consentField) consentField.style.display = signup ? 'block' : 'none';
        const terms = $('#auth-accept-terms');
        const age = $('#auth-confirm-age');
        if (terms) terms.checked = false;
        if (age) age.checked = false;

        // Forgotten-password mode asks for an email only — there is no
        // password to check yet, that is the whole point of being here.
        const passwordField = $('#auth-password-field');
        if (passwordField) passwordField.style.display = resetRequest ? 'none' : 'block';
        const passwordInput = $('#auth-password');
        if (passwordInput) passwordInput.required = !resetRequest;

        const submit = $('#auth-submit-btn');
        if (submit) {
            submit.textContent = resetRequest
                ? i18nT('auth.sendResetLink', 'Send reset link')
                : signup
                ? i18nT('auth.createAccount', 'Create account')
                : i18nT('auth.signIn', 'Sign in');
            submit.dataset.mode = mode;
        }

        const toggle = $('#auth-toggle-btn');
        if (toggle) {
            toggle.style.display = 'block';
            toggle.textContent = resetRequest
                ? i18nT('auth.backToSignIn', 'Back to sign in')
                : signup
                ? i18nT('auth.haveAccount', 'Already have an account? Sign in')
                : i18nT('auth.noAccount', "No account? Create one");
        }

        // Only a reason to ask when there is a password on screen to
        // have forgotten.
        const forgotLink = $('#auth-forgot-link');
        if (forgotLink) forgotLink.style.display = mode === 'login' ? 'block' : 'none';

        const hint = $('#auth-password-hint');
        if (hint) hint.style.display = signup ? 'block' : 'none';
    }

    function handleWCALogin(e) {
        if (e) e.preventDefault();
        const url = `${WCA_OAUTH_URL}?client_id=${WCA_CLIENT_ID}&redirect_uri=${encodeURIComponent(OAUTH_REDIRECT_URI)}&response_type=token&scope=public`;
        window.location.href = url;
    }

    // ========== LOGIN MODAL ==========
    // Focus is moved into the dialog on open and handed back to whatever
    // opened it on close, and the page behind is locked from scrolling.
    let _loginOpener = null;

    function isLoginModalOpen() {
        const m = $('#login-modal');
        return !!m && m.style.display !== 'none';
    }

    // What counts as a stop on the Tab path. Matches the ARIA authoring
    // practices list; [tabindex="-1"] is excluded because it means
    // "focusable by script, not by Tab".
    const FOCUSABLE_SELECTOR = [
        'a[href]', 'button', 'input', 'select', 'textarea',
        '[tabindex]:not([tabindex="-1"])',
    ].join(', ');

    // Every dialog in the app, in the order they would stack. Each is a
    // full-screen overlay toggled with style.display, so "open" is
    // display !== 'none' — the same test the Escape handler uses.
    const DIALOG_IDS = [
        '#login-modal', '#premium-modal', '#link-wca-modal', '#account-modal',
        '#create-group-modal', '#reset-password-modal',
        '#avatar-modal',
    ];

    /** The open dialog's inner panel, or null when none is open. */
    function openDialogElement() {
        for (const id of DIALOG_IDS) {
            const modal = $(id);
            if (!modal) continue;
            const open = getComputedStyle(modal).display !== 'none';
            if (open) return modal.querySelector('[role="dialog"]') || modal;
        }
        return null;
    }

    function openLoginModal() {
        const modal = $('#login-modal');
        if (!modal) return;
        _loginOpener = document.activeElement;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const dialog = modal.querySelector('.lu-dialog');
        if (dialog) dialog.focus();
    }

    function closeLoginModal() {
        const modal = $('#login-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (_loginOpener && document.contains(_loginOpener)) {
            _loginOpener.focus();
        }
        _loginOpener = null;
        // Otherwise reopening the modal later can land back on "forgot
        // password" or "create account" from whatever was left showing.
        if ($('#auth-submit-btn')) setAuthMode('login');
    }

    // ========== PREMIUM PLAN ==========
    //
    // Off. There is no billing and no entitlement behind any of this, so
    // the nav entry is withdrawn and the modal markup is out of the page,
    // in docs/premium-plan-markup.html, which says how to bring it back.
    //
    // It is not merely unfinished, it said so on the page — an "UNDER
    // CONSTRUCTION" badge over real prices, next to a button that
    // announced a trial and did nothing but write to localStorage.
    // Google's AdSense policies name a site under construction as not
    // ready to carry ads, and this was the only part of CubingHQ making
    // that claim about itself.
    const PREMIUM_ENABLED = false;
    let _premiumOpener = null;
    let _linkOpener = null;
    function openPremiumModal() {
        if (!PREMIUM_ENABLED) return;
        const modal = $('#premium-modal');
        if (!modal) return;
        _premiumOpener = document.activeElement;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        const dialog = modal.querySelector('.premium-dialog');
        if (dialog) dialog.focus();
    }

    function closePremiumModal() {
        const modal = $('#premium-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
        if (_premiumOpener && document.contains(_premiumOpener)) _premiumOpener.focus();
        _premiumOpener = null;
    }

    function setPremiumBilling(period) {
        $$('.premium-billing-option').forEach(button => {
            button.classList.toggle('active', button.dataset.period === period);
        });
        const price = $('#premium-price');
        if (!price) return;
        price.innerHTML = period === 'yearly'
            ? '£4.49 <span>/ month, billed yearly</span>'
            : '£5.99 <span>/ month</span>';
    }


    // Turn the profile button in the nav back into the Login button,
    // restoring the original markup (the person icon and the .nav-btn
    // class) so it matches the rest of the navigation.
    function restoreLoginNavButton() {
        const profileBtn = $('#nav-profile-btn');
        if (!profileBtn) return;
        const loginBtn = document.createElement('button');
        loginBtn.className = 'nav-btn';
        loginBtn.id = 'nav-login-btn';
        loginBtn.title = 'Login';
        loginBtn.setAttribute('data-i18n', 'nav.login');
        loginBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>Login';
        profileBtn.parentNode.replaceChild(loginBtn, profileBtn);
        loginBtn.addEventListener('click', openLoginModal);
        // Re-apply the active language to the freshly built button.
        if (window.AppI18N) window.AppI18N.apply();
    }

    /**
     * Decides which sign-in this page load is resuming.
     *
     * Three cases share one redirect and one token in localStorage, so
     * the order matters:
     *
     *   1. a WCA redirect that was started to LINK an account — the
     *      token belongs to the account already signed in, and must not
     *      replace it;
     *   2. an email session to restore;
     *   3. a WCA sign-in, which is what this always used to be.
     */
    async function bootSession() {
        // Checked first and unconditionally: a reset link carries no
        // access_token, so it cannot collide with the WCA branches
        // below, and opening it does not depend on — or block —
        // whatever else this page load turns out to be.
        checkPasswordResetLink();
        checkEmailVerifyLink();

        const returnedFromWca = checkOAuthCallback();
        let linkIntent = false;
        try { linkIntent = localStorage.getItem(LINK_INTENT_KEY) === '1'; } catch (e) { /* private mode */ }

        if (returnedFromWca && linkIntent && storedAuthToken()) {
            // Restore the account first: the link response names the
            // user, but a failure part-way should still leave someone
            // signed in as who they were.
            await restoreAccountSession();
            if (await completeWcaLink(returnedFromWca)) return;
        }
        // A stale flag would otherwise turn the next ordinary WCA login
        // into a link attempt.
        if (linkIntent && !returnedFromWca) {
            try { localStorage.removeItem(LINK_INTENT_KEY); } catch (e) { /* private mode */ }
        }

        if (storedAuthToken()) {
            if (await restoreAccountSession()) {
                openAccountIfAsked();
                return;
            }
        }
        if (askedToReturn() && !authToken()) openLoginModal();
        fetchWCAProfile();
    }

    // The account button on timer.html (nav-session.js) brings
    // an email account here asking for its account panel.
    function openAccountIfAsked() {
        let asked = false;
        try {
            asked = sessionStorage.getItem('chq_open_account') === '1';
            sessionStorage.removeItem('chq_open_account');
        } catch (e) { /* private mode */ }
        if (asked && state.userProfile && state.userProfile.source === 'email') openAccountModal();
    }

    function init() {
        bootSession();
        loadTheme();
        loadHistory();
        bindEvents();
        updateEventFormatHint();
        initActivityTracker();

        if (tryRestoreSimState()) {
            // State was restored, dashboard is shown
        } else {
            handleHashRoute();
        }
        // The pre-paint rule in index.html has done its job: a real view is
        // now active. Leaving it would pin the page to the boot view.
        dropBootViewStyle();

        window.addEventListener('hashchange', handleHashRoute);
    }

    // Removes the boot-time "show only the routed view" rule injected by the
    // inline script in index.html. Safe to call more than once.
    function dropBootViewStyle() {
        const st = document.getElementById('boot-view-style');
        if (st && st.parentNode) st.parentNode.removeChild(st);
    }

    // ========== THEME ==========
    // theme.js owns appearance + accent and wires the picker to
    // #theme-toggle; these remain as thin fallbacks for the case where it
    // failed to load, so the page is never stuck on the default palette.
    function loadTheme() {
        if (window.AppTheme) return;
        const saved = storage.get('sc-theme') || 'dark';
        document.documentElement.setAttribute('data-theme', saved);
    }

    function toggleTheme() {
        if (window.AppTheme) { window.AppTheme.toggleMode(); return; }
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        storage.set('sc-theme', next);
    }

    // ========== NAVIGATION (Hash-based Routing) ==========
    const VIEW_TO_HASH = {
        'home': '#home', 'setup': '#simulation', 'dashboard': '#simulation',
        'collection': '#collection',
        'statistics': '#stats', 'records': '#records', 'competitions': '#competitions', 'algorithms': '#algorithms', 'practice': '#practice', 'battle': '#battle', 'friends': '#friends', 'sor': '#sor', 'fights': '#fights', 'news': '#news', 'vcube': '#vcube', 'gen3d': '#gen3d', 'tutorial': '#tutorial', 'trainers': '#trainers'
    };
    const HASH_TO_VIEW = {
        '#collection': 'collection',
        '#home': 'home', '#simulation': 'setup', '#stats': 'statistics', '#records': 'records', '#history': 'setup', '#competitions': 'competitions', '#algorithms': 'algorithms', '#practice': 'practice', '#battle': 'battle', '#friends': 'friends', '#sor': 'sor', '#fights': 'fights', '#news': 'news', '#vcube': 'vcube', '#gen3d': 'gen3d', '#tutorial': 'tutorial', '#trainers': 'trainers', '': 'home'
    };

    function switchView(viewName, updateHash = true) {
        if (viewName !== 'dashboard' && state.rtInterval) {
            clearInterval(state.rtInterval);
            state.rtInterval = null;
        }

        // Stop algorithm trainer when leaving practice view to prevent ghost timers
        if (viewName !== 'practice' && trainerState.active) {
            resetTrainerState();
        }

        // A fight in progress belongs to its view: leaving it ends the fight.
        if (viewName !== 'fights' && state.currentView === 'fights' && window.CubeFights) {
            window.CubeFights.leave();
        }
        // So does a duel on the virtual cube.
        if (viewName !== 'vcube' && state.currentView === 'vcube' && window.VCubeDuel && window.VCubeDuel.busy()) {
            window.VCubeDuel.leave();
        }

        dropBootViewStyle();
        $$('.view').forEach(v => v.classList.remove('active'));
        $(`#${viewName}-view`).classList.add('active');
        // Past simulations are listed at the foot of the setup view.
        if (viewName === 'setup') { try { renderHistory(); } catch (e) { /* history not loaded yet */ } }
        if (viewName === 'setup') renderSavedComp();
        // The virtual cube is built the first time it is shown, at its size.
        if (viewName === 'vcube' && window.VCube) window.VCube.open();
        // Its theme, and the page it comes from (collection.js).
        if (viewName === 'vcube' && window.CubingCollection) window.CubingCollection.cubeShown();
        if (viewName === 'collection' && window.CubingCollection) window.CubingCollection.open();
        // Gerar 3D: built the first time it is shown; its preview stops when it is left.
        if (viewName === 'gen3d' && window.Gen3D) window.Gen3D.open();
        else if (state.currentView === 'gen3d' && window.Gen3D) window.Gen3D.leave();
        // The guide: built the first time it is shown; its cubes stop when it is left.
        if (viewName === 'tutorial' && window.Guide) window.Guide.open();
        else if (state.currentView === 'tutorial' && window.Guide) window.Guide.leave();
        if (state.currentView === 'tutorial' && viewName !== 'tutorial' && window.ZBLearn) window.ZBLearn.leave();
        // Trainers: the list is built the first time; a running trainer stops when left.
        if (viewName === 'trainers' && window.TRHub) window.TRHub.open();
        else if (state.currentView === 'trainers' && window.TRHub) window.TRHub.leave();
        // "Today", for somebody with times on this device.
        if (viewName === 'home' && window.HomeToday) window.HomeToday.refresh();
        state.currentView = viewName;
        if (viewName === 'dashboard' && isSimulationActive()) startCompetitorClock();
        
        if (viewName === 'dashboard' && state.soundEnabled) {
            // No seek any more: the bed is generated, so it has no intro to skip.
            ambientNoise.play().catch(e => console.warn('Audio play failed', e));
        } else {
            ambientNoise.pause();
        }

        $$('.nav-btn').forEach(b => b.classList.remove('active'));
        if (viewName === 'setup' || viewName === 'dashboard') {
            $('#nav-simulation-btn').classList.add('active');
        } else if (viewName === 'home') {
            $('#nav-home-btn').classList.add('active');
        } else if (viewName === 'news') {
            if ($('#nav-news-btn')) $('#nav-news-btn').classList.add('active');
        } else if (viewName === 'statistics') {
            if ($('#nav-profile-btn')) $('#nav-profile-btn').classList.add('active');
        } else if (viewName === 'records') {
            $('#nav-records-btn').classList.add('active');
        } else if (viewName === 'sor') {
            if ($('#nav-sor-btn')) $('#nav-sor-btn').classList.add('active');
        } else if (viewName === 'competitions') {
            $('#nav-competitions-btn').classList.add('active');
        } else if (viewName === 'algorithms' || viewName === 'practice') {
            $('#nav-algorithms-btn').classList.add('active');
        } else if (viewName === 'vcube') {
            if ($('#nav-vcube-btn')) $('#nav-vcube-btn').classList.add('active');
        } else if (viewName === 'gen3d') {
            if ($('#nav-generate-btn')) $('#nav-generate-btn').classList.add('active');
        } else if (viewName === 'tutorial') {
            if ($('#nav-tutorial-btn')) $('#nav-tutorial-btn').classList.add('active');
        } else if (viewName === 'trainers') {
            if ($('#nav-trainers-btn')) $('#nav-trainers-btn').classList.add('active');
        } else if (viewName === 'fights') {
            if ($('#nav-fights-btn')) $('#nav-fights-btn').classList.add('active');
        } else if (viewName === 'battle') {
            if ($('#nav-battle-btn')) $('#nav-battle-btn').classList.add('active');
        } else if (viewName === 'friends') {
            if ($('#nav-friends-btn')) $('#nav-friends-btn').classList.add('active');
        }

        // Update URL hash
        if (updateHash) {
            const hash = viewName === 'statistics' ? statsHash() : (VIEW_TO_HASH[viewName] || '#home');
            if (window.location.hash !== hash) {
                window.location.hash = hash;
            }
        }
    }

    function handleHashRoute() {
        // A confirmation link pasted into a tab already open on the site.
        if (/verify_uid=/.test(window.location.hash)) { checkEmailVerifyLink().then(() => handleHashRoute()); return; }
        const hash = window.location.hash || '#home';
        // An invite link: #fight/K7P4QX opens Cube Fights and joins that room.
        const invite = /^#fight\/([A-Za-z0-9]{4,8})$/.exec(hash);
        if (invite) {
            switchView('fights', false);
            if (window.CubeFights) window.CubeFights.enter({ join: invite[1].toUpperCase() });
            return;
        }
        // A duel on the virtual cube: #vduel/K7P4QX joins that room.
        const vduel = /^#vduel\/([A-Za-z0-9]{4,8})$/.exec(hash);
        if (vduel) {
            switchView('vcube', false);
            if (window.VCubeDuel) window.VCubeDuel.enter({ join: vduel[1].toUpperCase() });
            return;
        }
        // A public profile (profile.js).
        const prof = /^#u\/([A-Za-z0-9_-]{3,20})$/.exec(hash);
        if (prof) {
            switchView('profile', false);
            if (window.CubingProfile) window.CubingProfile.show(prof[1].toLowerCase());
            return;
        }
        // A solve on the virtual cube sent as a link: its analysis.
        const vsolve = /^#vsolve\/([A-Za-z0-9_-]{8,})$/.exec(hash);
        if (vsolve) {
            switchView('vcube', false);
            if (window.VCubeReplay) window.VCubeReplay.openCode(vsolve[1]);
            return;
        }
        // One trainer, opened from another page: #trainers/week.
        const trainer = /^#trainers\/([a-z0-9_]+)$/.exec(hash);
        if (trainer) {
            switchView('trainers', false);
            if (window.TRHub) window.TRHub.openTrainer(trainer[1]);
            return;
        }
        // A competitor's WCA profile: #stats/2023CARV02; #stats is your own.
        const wcaProfile = /^#stats(?:\/(.*))?$/.exec(hash);
        if (wcaProfile) {
            switchView('statistics', false);
            showStatsProfile(wcaProfile[1]);
            return;
        }
        // The news, opened on one filter (#news/records) or on one record's
        // story (#news/records/333/single/world, from the records table).
        const news = /^#news(?:\/([a-z]+)(?:\/([a-z0-9]+)\/(single|average)\/([a-z0-9-]+))?)?$/.exec(hash);
        if (news) {
            switchView('news', false);
            if (window.CubingNews) {
                window.CubingNews.enter({
                    filter: news[1] || null,
                    focus: news[2] ? { event: news[2], kind: news[3], region: news[4] } : null,
                    profileIso2: profileCountryIso2(),
                });
            }
            return;
        }
        const targetView = HASH_TO_VIEW[hash] || 'setup';
        // The old History page: past simulations now sit at the foot of the
        // simulation's own view.
        if (hash === '#history' && !isSimulationActive()) {
            switchView('setup', false);
            renderHistory();
            const card = $('#sim-history');
            if (card && card.scrollIntoView) requestAnimationFrame(() => card.scrollIntoView({ block: 'start' }));
            return;
        }

        // If navigating to #home and simulation is active, show dashboard
        if (targetView === 'setup' && isSimulationActive()) {
            switchView('dashboard', false);
        } else {
            switchView(targetView, false);
            if (targetView === 'records') loadWorldRecords();
            if (targetView === 'sor') initSorView();
            if (targetView === 'competitions' && !state.upcomingCompsFetched) fetchUpcomingCompetitions();
            if (targetView === 'algorithms') initializeAlgorithmsUI();
            if (targetView === 'battle') initBattle();
            if (targetView === 'friends') initFriends();
            if (targetView === 'fights' && window.CubeFights) window.CubeFights.enter({});
        }
    }

    // The signed-in WCA profile's country, for the news page's national
    // records. Email accounts carry no country; the page falls back to
    // the browser's locale.
    function profileCountryIso2() {
        const p = state.userProfile;
        if (!p) return '';
        return String(p.country_iso2 || (p.country && p.country.iso2) || '').toUpperCase();
    }

    function isSimulationActive() {
        return state.scrambles.length > 0 && state.currentSolve < state.numSolves;
    }

    // ========== EVENT BINDINGS ==========
    const trainerState = {
        active: false,
        algList: [],      // [{name, alg}]
        selectedIdxs: new Set(),
        currentCase: null,
        times: [],
        timerRunning: false,
        startTime: null,
        timerInterval: null,
        currentEvent: '3x3',
        currentSetName: '',
        lastCase: null,
        spaceHeld: false,
        spaceHoldTimeout: null,
        spaceHoldTime: 500,
        isReadyToStart: false,
    };

    function resetTrainerState() {
        trainerState.active = false;
        cancelAnimationFrame(trainerState.timerRaf || 0);
        trainerState.timerRunning = false;
        if (trainerState.spaceHoldTimeout) clearTimeout(trainerState.spaceHoldTimeout);
        trainerState.spaceHoldTimeout = null;
        trainerState.spaceHeld = false;
        trainerState.isReadyToStart = false;
    }
    function bindEvents() {
        // Login Modal
        if ($('#nav-login-btn')) {
            $('#nav-login-btn').addEventListener('click', openLoginModal);
        }

        if ($('#login-close-btn')) {
            $('#login-close-btn').addEventListener('click', closeLoginModal);
        }
        if ($('#login-skip-btn')) {
            $('#login-skip-btn').addEventListener('click', closeLoginModal);
        }

        // Click on the backdrop (not the dialog) closes it.
        window.addEventListener('click', (e) => {
            if (e.target === $('#login-modal')) closeLoginModal();
        });

        // Tab stays inside whichever dialog is open.
        //
        // Every dialog here already carries role="dialog" aria-modal="true"
        // and takes focus when it opens, but nothing stopped Tab walking
        // straight out of it and into the page behind — which is still
        // rendered, still focusable, and covered by a backdrop the person
        // tabbing cannot see past. For a keyboard or screen reader user
        // that turns "a dialog is open" into a lie: focus leaves and there
        // is no way back except Escape, which they have no reason to
        // expect. Confining Tab is what makes aria-modal true.
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Tab') return;
            const dialog = openDialogElement();
            if (!dialog) return;

            const focusable = [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)]
                .filter(el => !el.disabled && el.offsetParent !== null);
            if (!focusable.length) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;

            // Wrap around at both ends, and pull focus back in if it has
            // somehow escaped already (the dialog itself is focusable, so
            // Tab from it lands here on the first press).
            if (e.shiftKey && (active === first || !dialog.contains(active))) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
                e.preventDefault();
                first.focus();
            }
        });

        // Escape closes the dialog.
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isLoginModalOpen()) {
                e.preventDefault();
                closeLoginModal();
            }
            if (e.key === 'Escape' && $('#premium-modal')?.style.display !== 'none') {
                e.preventDefault();
                closePremiumModal();
            }
            if (e.key === 'Escape' && $('#link-wca-modal')?.style.display !== 'none') {
                e.preventDefault();
                closeLinkWcaModal();
            }
            if (e.key === 'Escape' && $('#account-modal')?.style.display !== 'none') {
                e.preventDefault();
                closeAccountModal();
            }
            if (e.key === 'Escape' && $('#create-group-modal')?.style.display !== 'none') {
                e.preventDefault();
                closeCreateGroupModal();
            }
            if (e.key === 'Escape' && $('#reset-password-modal')?.style.display !== 'none') {
                e.preventDefault();
                closeResetPasswordModal();
            }
        });

        // The account panel.
        if ($('#account-close')) $('#account-close').addEventListener('click', closeAccountModal);
        if ($('#account-logout')) $('#account-logout').addEventListener('click', signOut);
        if ($('#account-link')) $('#account-link').addEventListener('click', () => {
            closeAccountModal();
            openLinkWcaModal();
        });
        if ($('#account-stats')) $('#account-stats').addEventListener('click', async () => {
            closeAccountModal();
            if (state.userProfile && state.userProfile.wca_id) {
                await lookupWCAProfile(state.userProfile.wca_id, true);
                switchView('statistics');
            }
        });
        if ($('#account-unlink')) $('#account-unlink').addEventListener('click', () => {
            if (window.confirm(i18nT('link.confirmUnlink',
                'Unlink your WCA account? Your CubingHQ account, email and password stay as they are.'))) {
                unlinkWca().then(renderAccountModal);
            }
        });
        if ($('#account-avatar-btn') && $('#account-avatar-input')) {
            $('#account-avatar-btn').addEventListener('click', () => $('#account-avatar-input').click());
            $('#account-avatar-input').addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                // Cleared so choosing the same file twice still fires.
                e.target.value = '';
                pickAvatar(file);
            });
        }
        if ($('#account-avatar-clear')) {
            $('#account-avatar-clear').addEventListener('click', () => saveAvatar(null));
        }
        if ($('#account-name-form')) {
            const leave = () => { showNameForm(false); $('#account-name-edit').focus(); };
            $('#account-name-edit').addEventListener('click', () => showNameForm(true));
            $('#account-name-cancel').addEventListener('click', leave);
            $('#account-name-form').addEventListener('submit', (e) => { e.preventDefault(); saveName(); });
            // Escape leaves the name as it was, and the panel open.
            $('#account-name-form').addEventListener('keydown', (e) => {
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(); }
            });
        }
        window.addEventListener('click', (e) => {
            if (e.target === $('#account-modal')) closeAccountModal();
        });

        // Linking a WCA account to an email account.
        if ($('#unlink-wca-btn')) {
            $('#unlink-wca-btn').addEventListener('click', () => {
                // Reversible and cheap, but it does change who other
                // players see in a battle room, so it asks first.
                if (window.confirm(i18nT('link.confirmUnlink',
                    'Unlink your WCA account? Your CubingHQ account, email and password stay as they are.'))) {
                    unlinkWca();
                }
            });
        }
        if ($('#link-wca-start')) $('#link-wca-start').addEventListener('click', startWcaLink);
        if ($('#link-wca-close')) $('#link-wca-close').addEventListener('click', closeLinkWcaModal);
        if ($('#link-wca-cancel')) $('#link-wca-cancel').addEventListener('click', closeLinkWcaModal);
        window.addEventListener('click', (e) => {
            if (e.target === $('#link-wca-modal')) closeLinkWcaModal();
        });

        // Email + password sign-in.
        if ($('#auth-form')) {
            $('#auth-form').addEventListener('submit', (e) => {
                e.preventDefault();
                const mode = ($('#auth-submit-btn') && $('#auth-submit-btn').dataset.mode) || 'login';
                submitAccountForm(mode);
            });
            setAuthMode('login');
        }
        if ($('#auth-toggle-btn')) {
            $('#auth-toggle-btn').addEventListener('click', () => {
                const current = ($('#auth-submit-btn') && $('#auth-submit-btn').dataset.mode) || 'login';
                // Both signup and the forgotten-password screen lead back
                // to sign-in; only sign-in itself offers to go the other
                // way, to create-account.
                setAuthMode(current === 'login' ? 'signup' : 'login');
            });
        }
        if ($('#auth-forgot-link')) {
            $('#auth-forgot-link').addEventListener('click', () => setAuthMode('reset-request'));
        }
        ['#auth-email', '#auth-password', '#auth-name'].forEach(sel => {
            if ($(sel)) $(sel).addEventListener('input', clearAuthError);
        });

        // Setting a new password, from an emailed link.
        if ($('#reset-password-form')) {
            $('#reset-password-form').addEventListener('submit', (e) => {
                e.preventDefault();
                submitNewPassword();
            });
        }
        if ($('#reset-password-close')) $('#reset-password-close').addEventListener('click', closeResetPasswordModal);
        ['#reset-password-new', '#reset-password-confirm'].forEach(sel => {
            if ($(sel)) $(sel).addEventListener('input', () => {
                const err = $('#reset-password-error');
                if (err) { err.style.display = 'none'; err.textContent = ''; }
            });
        });
        window.addEventListener('click', (e) => {
            if (e.target === $('#reset-password-modal')) closeResetPasswordModal();
        });

        if (PREMIUM_ENABLED && $('#nav-premium-btn')) {
            $('#nav-premium-btn').addEventListener('click', openPremiumModal);
        }
        // The rest only exist once the markup is out of its <template>.
        // Guarded on the flag rather than on the elements being missing,
        // so nothing here quietly depends on the feature staying off.
        if (PREMIUM_ENABLED) {
            if ($('#premium-close-btn')) $('#premium-close-btn').addEventListener('click', closePremiumModal);
            if ($('#premium-upgrade-btn')) $('#premium-upgrade-btn').addEventListener('click', () => {
                showToast('Premium is under construction — your free tools are available now.', 'info');
            });
            if ($('#premium-free-btn')) $('#premium-free-btn').addEventListener('click', () => showToast('You are on the Free plan.', 'info'));
            $$('.premium-billing-option').forEach(button => {
                button.addEventListener('click', () => setPremiumBilling(button.dataset.period));
            });
            window.addEventListener('click', (e) => {
                if (e.target === $('#premium-modal')) closePremiumModal();
            });
        }

        if ($('#logout-btn')) {
            // Same signOut the account panel uses. Two buttons meaning
            // the same thing should not be able to mean different things.
            $('#logout-btn').addEventListener('click', signOut);
        }

        $('#stats-search').addEventListener('submit', (e) => {
            e.preventDefault();
            searchStatsPeople($('#stats-query').value);
        });
        // The list goes away with the click: leave the keyboard at the profile.
        $('#stats-results').addEventListener('click', (e) => {
            if (e.target.closest('a')) $('#stats-view-top').focus();
        });

        // Theme (click + keyboard). theme.js binds the same button to open
        // the picker, so only take over when it is absent — otherwise a click
        // would both open the picker and flip the mode behind it.
        if (!window.AppTheme) {
            $('#theme-toggle').addEventListener('click', toggleTheme);
            $('#theme-toggle').addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleTheme(); }
            });
        }

        // Nav
        $('#nav-logo').addEventListener('click', () => {
            switchView('home');
        });
        $('#nav-home-btn').addEventListener('click', () => {
            switchView('home');
        });
        $('#nav-simulation-btn').addEventListener('click', () => {
            if (state.currentView === 'dashboard' || isSimulationActive()) {
                switchView('dashboard');
            } else {
                switchView('setup');
            }
        });
        const timerNav = $('#nav-timer-btn');
        if (timerNav && !timerNav._scBound) {
            timerNav.addEventListener('click', (e) => {
                e.preventDefault();
                window.location.href = 'timer.html';
            });
            timerNav._scBound = true;
        }


        $('#nav-records-btn').addEventListener('click', () => {
            switchView('records');
            loadWorldRecords();
        });
        // switchView moves the hash to #news, and handleHashRoute opens the
        // page from there (news.js loads the feed on its first visit).
        if ($('#nav-news-btn')) {
            $('#nav-news-btn').addEventListener('click', () => {
                if (window.location.hash === '#news') handleHashRoute();
                else switchView('news');
            });
        }
        if ($('#nav-sor-btn')) {
            $('#nav-sor-btn').addEventListener('click', () => {
                switchView('sor');
                initSorView();
            });
        }
        $('#nav-competitions-btn').addEventListener('click', () => {
            switchView('competitions');
            if (!state.upcomingCompsFetched) fetchUpcomingCompetitions();
        });
        $('#nav-algorithms-btn').addEventListener('click', () => {
            switchView('algorithms');
            initializeAlgorithmsUI();
        });
        if ($('#nav-vcube-btn')) $('#nav-vcube-btn').addEventListener('click', () => switchView('vcube'));
        if ($('#nav-generate-btn')) $('#nav-generate-btn').addEventListener('click', () => switchView('gen3d'));
        if ($('#nav-tutorial-btn')) $('#nav-tutorial-btn').addEventListener('click', () => switchView('tutorial'));
        if ($('#nav-trainers-btn')) $('#nav-trainers-btn').addEventListener('click', () => switchView('trainers'));
        if ($('#nav-fights-btn')) {
            $('#nav-fights-btn').addEventListener('click', () => {
                switchView('fights');
                if (window.CubeFights) window.CubeFights.enter({});
            });
        }
        if ($('#nav-battle-btn')) {
            $('#nav-battle-btn').addEventListener('click', () => {
                switchView('battle');
                initBattle();
            });
        }
        if ($('#nav-friends-btn')) {
            $('#nav-friends-btn').addEventListener('click', () => {
                switchView('friends');
                initFriends();
            });
        }
        // Guest battle removed

        // Algorithms View Logic (Native + TwistyPlayer)
        const algEventSelect = $('#alg-event-select');
        const algSubsetContainer = $('#alg-subset-container');
        const algSubgroupSelect = $('#alg-subgroup-select');

        // Currently-selected subgroup (or ALL_SUBGROUP / null). The chip row is
        // the visible control; this is what the trainer reads.
        let algCurrentSubgroup = null;
        let _subgroupChips = null;
        let _zbllNormalised = false;

        // ZBLL ships as one flat array of "ZBLL U 1" … "ZBLL AS 72". Bucket it
        // into the seven sets so the set selector (and the existing
        // object-subgroup machinery + trainer) work — without touching any alg.
        function normaliseZbll() {
            if (_zbllNormalised) return;
            _zbllNormalised = true;
            const z = ALGORITHMS['3x3'] && ALGORITHMS['3x3']['ZBLL'];
            if (!Array.isArray(z)) return;
            const ORDER = ['U', 'T', 'L', 'Pi', 'H', 'S', 'AS'];
            const groups = {};
            ORDER.forEach(g => { groups[g] = []; });
            const other = [];
            z.forEach(item => {
                const m = /^ZBLL\s+([A-Za-z]+)\s/.exec(item.name || '');
                const g = m && m[1];
                if (g && groups[g]) groups[g].push(item);
                else other.push(item);
            });
            const out = {};
            ORDER.forEach(g => { if (groups[g].length) out[g] = groups[g]; });
            if (other.length) out.Other = other;
            ALGORITHMS['3x3']['ZBLL'] = out;
        }

        initializeAlgorithmsUI = function () {
            if (typeof ALGORITHMS === 'undefined') return;
            normaliseZbll();
            const currentEvent = algEventSelect.value;
            // Hide empty sets (e.g. placeholder arrays left in the base db)
            const subsets = Object.keys(ALGORITHMS[currentEvent] || {}).filter(k => {
                const v = ALGORITHMS[currentEvent][k];
                if (Array.isArray(v)) return v.length > 0;
                return v && Object.keys(v).length > 0;
            });

            algSubsetContainer.innerHTML = '';
            algSubgroupSelect.style.display = 'none';
            hideSubgroupChips();

            subsets.forEach((subset, index) => {
                const btn = document.createElement('button');
                btn.className = `btn btn-secondary alg-cat-btn ${index === 0 ? 'active' : ''}`;
                btn.textContent = subset;
                btn.dataset.category = subset;
                btn.addEventListener('click', (e) => {
                    $$('.alg-cat-btn').forEach(b => b.classList.remove('active'));
                    e.target.classList.add('active');
                    handleSubsetSelection(currentEvent, subset);
                });
                algSubsetContainer.appendChild(btn);
            });

            if (subsets.length > 0) {
                handleSubsetSelection(currentEvent, subsets[0]);
            } else {
                $('#algorithms-grid').innerHTML = `<p style="color: var(--clr-text-muted);">${esc(i18nT('algs.noneForEvent', 'No algorithms found for this event.'))}</p>`;
            }
        }

        function handleSubsetSelection(event, subset) {
            const data = ALGORITHMS[event][subset];
            if (!data) return;

            if (Array.isArray(data)) {
                algSubgroupSelect.style.display = 'none';
                hideSubgroupChips();
                algCurrentSubgroup = null;
                renderAlgorithms(event, subset, null);
                return;
            }

            const subgroups = Object.keys(data);

            // Keep the native <select> populated as an accessible fallback and
            // as the value the trainer used to read; the chip row is the
            // visible control.
            algSubgroupSelect.innerHTML = '';
            const allOpt = document.createElement('option');
            allOpt.value = ALL_SUBGROUP;
            allOpt.textContent = `${subset} — ${i18nT('alg.all', 'All')}`;
            algSubgroupSelect.appendChild(allOpt);
            subgroups.forEach(sub => {
                const opt = document.createElement('option');
                opt.value = sub;
                opt.textContent = `${subset} ${sub}`;
                algSubgroupSelect.appendChild(opt);
            });
            algSubgroupSelect.style.display = 'none';
            algSubgroupSelect.onchange = (e) => selectSubgroup(event, subset, e.target.value);

            // Large sets (ZBLL, 7 sets) default to the first set rather than
            // "All", so we never render hundreds of live previews at once.
            const heavy = subgroups.length > 3;
            const initial = heavy ? subgroups[0] : ALL_SUBGROUP;

            renderSubgroupChips(event, subset, subgroups, heavy, initial);
            selectSubgroup(event, subset, initial);
        }

        function ensureSubgroupChips() {
            if (_subgroupChips) return _subgroupChips;
            const row = document.createElement('div');
            row.id = 'alg-subgroup-chips';
            row.className = 'alg-subgroup-chips';
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', i18nT('aria.algSet', 'Algorithm set'));
            algSubgroupSelect.parentNode.insertBefore(row, algSubgroupSelect);
            _subgroupChips = row;
            return row;
        }

        function hideSubgroupChips() {
            if (_subgroupChips) { _subgroupChips.style.display = 'none'; _subgroupChips.innerHTML = ''; }
        }

        function renderSubgroupChips(event, subset, subgroups, heavy, initial) {
            const row = ensureSubgroupChips();
            row.style.display = 'flex';
            row.innerHTML = '';
            const values = heavy ? subgroups.slice() : [ALL_SUBGROUP].concat(subgroups);
            values.forEach(val => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'alg-group-chip' + (val === initial ? ' active' : '');
                chip.dataset.subgroup = val;
                chip.textContent = val === ALL_SUBGROUP ? i18nT('alg.all', 'All') : val;
                chip.setAttribute('aria-pressed', val === initial ? 'true' : 'false');
                chip.addEventListener('click', () => {
                    row.querySelectorAll('.alg-group-chip').forEach(c => {
                        c.classList.remove('active');
                        c.setAttribute('aria-pressed', 'false');
                    });
                    chip.classList.add('active');
                    chip.setAttribute('aria-pressed', 'true');
                    selectSubgroup(event, subset, val);
                });
                row.appendChild(chip);
            });
        }

        function selectSubgroup(event, subset, val) {
            algCurrentSubgroup = val;
            if (algSubgroupSelect) algSubgroupSelect.value = val;
            renderAlgorithms(event, subset, val);
        }

        if (algEventSelect) {
            algEventSelect.addEventListener('change', initializeAlgorithmsUI);
        }

        // ---- Professional case previews --------------------------------
        // Cube-shaped events are displayed the way algorithm sheets are
        // read: yellow on top, green in front (z2 from the standard
        // white-top scheme the renderer starts in). Note: twisty-player's
        // built-in stickering masks are defined against the white-top
        // scheme and mis-color the case when combined with a z2 setup, so
        // previews use full colors on purpose.
        function caseOrientationFor(event, subset, subgroup) {
            if (event === '2x2' || event === '3x3' || event === '4x4' || event === '5x5' || event === 'Skewb') return 'z2';
            return '';
        }

        // Pyraminx previews mimic SpeedCubeDB: a 3D view looking down at
        // the top vertex (three faces visible around the tip), plus a
        // small back view for the hidden face.
        function tunePlayerForEvent(el, twistyPuzzleId) {
            if (twistyPuzzleId !== 'pyraminx') return;
            el.setAttribute('visualization', '3D');
            el.setAttribute('back-view', 'top-right');
            el.setAttribute('camera-latitude', '90');
            el.setAttribute('camera-latitude-limit', '90');
        }

        // Apply the display orientation to a live twisty-player element
        // (used by the trainer / hint players).
        function applyCaseAppearance(el, event) {
            const rot = caseOrientationFor(event, trainerState.currentSubset, trainerState.currentSubgroup);
            if (rot) el.setAttribute('experimental-setup-alg', rot);
            else el.removeAttribute('experimental-setup-alg');
        }

        // The rotation a case is drawn from: the event's display orientation,
        // then the case's own `view`. An algorithm that turns the whole cube
        // (a leading y, or a three-layer turn that acts as a rotation) would
        // otherwise be drawn with the centres somewhere else — green on top
        // for 5x5 L2E 12. With `view` the case shows the usual way up and
        // the algorithm is done as written.
        function caseViewRotation(caseRot, item) {
            const view = item && typeof item.view === 'string' && /^[xyz](2|')?( [xyz](2|')?)*$/.test(item.view) ? item.view : '';
            return [caseRot, view].filter(Boolean).join(' ');
        }

        // Draw a case on a live twisty-player, preferring the case's SETUP
        // (reproduces the exact scrambled case with corners/centres solved).
        // Falls back to the solving alg with anchor="end" when no setup exists.
        function applyCasePreviewToPlayer(el, item, event) {
            const puzzle = getPuzzleName(event);
            const caseRot = caseOrientationFor(event, trainerState.currentSubset, trainerState.currentSubgroup);
            if (item.setup) {
                let s = event === 'Skewb' ? expandSkewbMacros(item.setup) : item.setup;
                if (window.ScrambleEngine) s = window.ScrambleEngine.normalizeAlgFor(puzzle, s);
                el.removeAttribute('experimental-setup-anchor');
                el.setAttribute('alg', '');
                el.setAttribute('experimental-setup-alg', (caseRot ? caseRot + ' ' : '') + s);
            } else {
                let a = event === 'Skewb' ? expandSkewbMacros(item.alg) : item.alg;
                if (window.ScrambleEngine) a = window.ScrambleEngine.normalizeAlgFor(puzzle, a);
                el.setAttribute('experimental-setup-anchor', 'end');
                const rot = caseViewRotation(caseRot, item);
                if (rot) el.setAttribute('experimental-setup-alg', rot);
                else el.removeAttribute('experimental-setup-alg');
                el.setAttribute('alg', a);
            }
        }

        // Lazily instantiate twisty-player previews as cards scroll into view
        // (critical for big sets like ZBLL — 472 cases).
        let _algObserver = null;
        function ensureAlgObserver() {
            if (_algObserver) return _algObserver;
            _algObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    const holder = entry.target;
                    _algObserver.unobserve(holder);
                    if (holder.dataset.loaded) return;
                    holder.dataset.loaded = '1';
                    const player = document.createElement('twisty-player');
                    player.setAttribute('puzzle', holder.dataset.puzzle);
                    if (holder.dataset.previewSetup) {
                        // Show the case exactly as its setup produces it.
                        player.setAttribute('experimental-setup-alg', holder.dataset.previewSetup);
                    } else {
                        player.setAttribute('alg', holder.dataset.alg);
                        // Anchor at the end: the player shows the state the alg
                        // SOLVES (i.e. the case), for every notation incl. SQ1.
                        player.setAttribute('experimental-setup-anchor', 'end');
                        if (holder.dataset.setupRot) player.setAttribute('experimental-setup-alg', holder.dataset.setupRot);
                    }
                    // Square-1 has no 2D net in the renderer — 3D (with back view).
                    if (window.ScrambleEngine) {
                        window.ScrambleEngine.applyViz(player, holder.dataset.puzzle);
                    } else {
                        player.setAttribute('visualization', '2D');
                    }
                    tunePlayerForEvent(player, holder.dataset.puzzle);
                    player.setAttribute('background', 'none');
                    player.setAttribute('control-panel', 'none');
                    player.setAttribute('viewer-link', 'none');
                    player.style.width = '100%';
                    player.style.height = '100%';
                    holder.textContent = '';
                    holder.appendChild(player);
                });
            }, { rootMargin: '300px' });
            return _algObserver;
        }

        // Track current selection so the search box can re-render.
        let _algCurrent = { event: null, subset: null, subgroup: null };

        // Sentinel subgroup value meaning "show every case across all subgroups".
        const ALL_SUBGROUP = '__ALL__';

        // The cases of a set as shown: one subgroup, every subgroup, or a
        // set stored as a flat list.
        function casesFor(event, subset, subgroup) {
            const subsetData = ALGORITHMS[event] && ALGORITHMS[event][subset];
            if (!subsetData) return [];
            if (Array.isArray(subsetData)) return subsetData;
            if (subgroup === ALL_SUBGROUP || !subgroup) return Object.values(subsetData).flat();
            return subsetData[subgroup] || [];
        }

        // ---- Progress on cases (alg-progress.js) ------------------------
        // Each case is "not learnt", "learning" or "known", set by the
        // visitor; the trainer adds their recent times. Signed in, what was
        // marked is kept on the account too (sync.js). The panel above the
        // grid sums up the cases on show and filters them by status.
        const AlgProg = window.AlgProgress || null;
        const PROG_FALLBACK = { new: 'Not learnt', learning: 'Learning', known: 'Known' };
        let algStatusFilter = 'all';
        let _algProgCtx = null;

        function progLabel(status) {
            return i18nT('algs.prog.' + status, PROG_FALLBACK[status] || status);
        }
        function caseKey(event, set, item) {
            return AlgProg ? AlgProg.key(event, set, item.name) : '';
        }
        function progStatLine(key) {
            const st = AlgProg ? AlgProg.stats(key) : null;
            if (!st || !st.count || st.average === null) return '';
            return i18nT('algs.prog.stat', '{avg} s avg · {n}×')
                .replace('{avg}', formatTimeSec(st.average))
                .replace('{n}', st.count);
        }

        // The visitor's own algorithm for a case (my-algs.js): checked, then used everywhere.
        function myAlgEditor(event, subset, item, code) {
            const M = window.MyAlgs;
            const box = document.createElement('details');
            box.className = 'alg-mine';
            const sum = document.createElement('summary');
            const form = document.createElement('form');
            const input = document.createElement('input');
            const save = document.createElement('button');
            const note = document.createElement('p');
            input.type = 'text'; input.className = 'form-input'; input.maxLength = 200;
            input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('autocapitalize', 'off');
            input.setAttribute('aria-label', `${i18nT('myalg.edit', 'My algorithm')}: ${item.name}`);
            input.placeholder = item.alg;
            save.className = 'btn btn-secondary btn-sm'; save.textContent = i18nT('myalg.save', 'Save');
            note.setAttribute('role', 'status'); note.textContent = i18nT('myalg.help', 'Checked on the cube before it is saved. Empty: ours again.');
            const paint = () => { const m = M.get(event, subset, item.name); sum.textContent = m ? i18nT('myalg.on', 'My algorithm ✓') : i18nT('myalg.edit', 'My algorithm'); input.value = m; code.textContent = m || item.alg; };
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const r = M.set(event, subset, item, input.value);
                note.textContent = r === 'ok' ? i18nT('myalg.ok', 'It solves this case: saved.') : r === 'bad' ? i18nT('myalg.bad', 'That does not solve this case.') : i18nT('myalg.cleared', 'Back to our algorithm.');
                note.classList.toggle('is-bad', r === 'bad');
                if (r !== 'bad') paint();
            });
            paint();
            form.append(input, save);
            box.append(sum, form, note);
            return box;
        }

        function paintStatusButton(btn, status, name) {
            btn.dataset.status = status;
            btn.querySelector('.alg-status-text').textContent = progLabel(status);
            btn.setAttribute('aria-label', i18nT('algs.prog.statusAria', '{name}: {status}. Change status')
                .replace('{name}', name).replace('{status}', progLabel(status)));
            btn.title = i18nT('algs.prog.statusTitle', 'Click to change: Not learnt → Learning → Known');
        }

        // Where the marks are kept: here, or on the account too.
        function renderAlgProgressNote() {
            const note = $('#alg-progress-note'), S = window.ChqSync;
            if (!note) return;
            const [key, text] = !S || !S.signedIn() ? ['algs.prog.local', 'Saved on this device only.']
                : S.status() === 'error' ? ['algs.prog.waiting', 'Saved on this device. Your account does not have the latest changes yet.']
                    : ['algs.prog.account', 'Saved on this device and on your account.'];
            note.dataset.i18n = key;
            note.textContent = i18nT(key, text);
        }
        window.addEventListener('chq-sync-status', renderAlgProgressNote);
        document.addEventListener('chq-auth-changed', renderAlgProgressNote);
        // Marks came from another device: the cards on show change where they are.
        window.addEventListener('alg-progress-changed', (e) => {
            if (!e.detail || !e.detail.synced) return;
            document.querySelectorAll('#algorithms-grid .alg-card[data-case]').forEach((card) => {
                const status = AlgProg.status(card.dataset.case);
                card.dataset.status = status;
                paintStatusButton(card.querySelector('.alg-status'), status, card.querySelector('.alg-card-name').textContent);
            });
            renderAlgProgress();
        });

        function renderAlgProgress() {
            const panel = $('#alg-progress');
            if (!panel) return;
            const ctx = _algProgCtx;
            if (!AlgProg || !ctx || !ctx.algs.length) { panel.hidden = true; return; }
            panel.hidden = false;
            renderAlgProgressNote();
            const { event, subset, subgroup, algs } = ctx;
            const keys = algs.map(item => caseKey(event, subset, item));
            const sum = AlgProg.summary(keys);
            const isGroup = subgroup && subgroup !== ALL_SUBGROUP && !Array.isArray(ALGORITHMS[event][subset]);
            const title = isGroup ? `${subset} ${subgroup}` : subset;

            $('#alg-progress-title').textContent = title;
            $('#alg-progress-count').textContent = i18nT('algs.prog.summary', '{known} of {total} known · {learning} learning')
                .replace('{known}', sum.known).replace('{total}', sum.total).replace('{learning}', sum.learning);
            const setEl = $('#alg-progress-set');
            if (isGroup) {
                const all = AlgProg.summary(casesFor(event, subset, ALL_SUBGROUP).map(item => caseKey(event, subset, item)));
                setEl.textContent = i18nT('algs.prog.setSummary', 'All of {set}: {known}/{total}')
                    .replace('{set}', subset).replace('{known}', all.known).replace('{total}', all.total);
                setEl.hidden = false;
            } else {
                setEl.textContent = '';
                setEl.hidden = true;
            }

            const bar = $('#alg-progress-bar');
            const pct = n => (sum.total ? (100 * n / sum.total) : 0).toFixed(2) + '%';
            bar.querySelector('[data-status="known"]').style.width = pct(sum.known);
            bar.querySelector('[data-status="learning"]').style.width = pct(sum.learning);
            bar.setAttribute('aria-label', i18nT('algs.prog.barAria', '{known} known, {learning} learning and {new} not learnt, out of {total}')
                .replace('{known}', sum.known).replace('{learning}', sum.learning)
                .replace('{new}', sum.new).replace('{total}', sum.total));

            const filter = $('#alg-progress-filter');
            filter.textContent = '';
            [['all', i18nT('algs.prog.all', 'All'), sum.total]]
                .concat(['new', 'learning', 'known'].map(st => [st, progLabel(st), sum[st]]))
                .forEach(([value, label, n]) => {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'alg-group-chip alg-filter-chip' + (algStatusFilter === value ? ' active' : '');
                    chip.dataset.status = value;
                    chip.setAttribute('aria-pressed', algStatusFilter === value ? 'true' : 'false');
                    const dot = document.createElement('span');
                    dot.className = 'alg-status-dot';
                    dot.setAttribute('aria-hidden', 'true');
                    if (value !== 'all') chip.appendChild(dot);
                    chip.appendChild(document.createTextNode(`${label} `));
                    const count = document.createElement('span');
                    count.className = 'alg-filter-n';
                    count.textContent = n;
                    chip.appendChild(count);
                    chip.addEventListener('click', () => {
                        algStatusFilter = value;
                        if (_algCurrent.event) renderAlgorithms(_algCurrent.event, _algCurrent.subset, _algCurrent.subgroup);
                    });
                    filter.appendChild(chip);
                });

            $('#alg-progress-reset').disabled = !(sum.known || sum.learning || keys.some(k => AlgProg.stats(k).count));
            $('#alg-progress-reset').onclick = () => {
                const msg = i18nT('algs.prog.resetConfirm', 'Forget what you marked and your practice times for the {n} cases of {set}?')
                    .replace('{n}', keys.length).replace('{set}', title);
                const everywhere = window.ChqSync && window.ChqSync.signedIn()
                    ? '\n\n' + i18nT('algs.prog.resetAccount', 'What you marked is also reset on your account and on your other devices.') : '';
                if (!window.confirm(msg + everywhere)) return;
                AlgProg.reset(keys);
                showToast(i18nT('algs.prog.resetDone', 'Progress reset'), 'success');
                if (_algCurrent.event) renderAlgorithms(_algCurrent.event, _algCurrent.subset, _algCurrent.subgroup);
            };
        }

        // Render logic
        function renderAlgorithms(event, subset, subgroup) {
            const grid = $('#algorithms-grid');
            if (!grid || typeof ALGORITHMS === 'undefined') return;
            _algCurrent = { event, subset, subgroup };

            grid.innerHTML = '';
            const algs = casesFor(event, subset, subgroup);
            _algProgCtx = { event, subset, subgroup, algs };
            renderAlgProgress();

            const searchEl = $('#alg-search');
            const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
            let filtered = q
                ? algs.filter(a => (a.name || '').toLowerCase().includes(q) || (a.alg || '').toLowerCase().includes(q))
                : algs;
            if (AlgProg && algStatusFilter !== 'all') {
                filtered = filtered.filter(a => AlgProg.status(caseKey(event, subset, a)) === algStatusFilter);
            }

            const countEl = $('#alg-count');
            if (countEl) countEl.textContent = (filtered.length === 1 ? i18nT('algs.caseN', '{n} case') : i18nT('algs.casesN', '{n} cases')).replace('{n}', filtered.length);

            if (filtered.length === 0) {
                const msg = (AlgProg && algStatusFilter !== 'all' && !q)
                    ? i18nT('algs.prog.noneFilter', 'No cases with this status here.')
                    : i18nT('algs.noMatches', 'No cases match your search.');
                grid.innerHTML = `<p style="color: var(--clr-text-muted);">${esc(msg)}</p>`;
                return;
            }

            const puzzleName = getPuzzleName(event);
            const obs = ensureAlgObserver();
            const frag = document.createDocumentFragment();

            filtered.forEach(item => {
                const card = document.createElement('div');
                card.className = 'setup-card alg-card';

                const holder = document.createElement('div');
                holder.className = 'alg-card-viz';

                let previewAlg = event === 'Skewb' ? expandSkewbMacros(item.alg) : item.alg;
                if (window.ScrambleEngine) previewAlg = window.ScrambleEngine.normalizeAlgFor(puzzleName, previewAlg);
                if (event === 'Square-1' && window.Square1Drawer) {
                    // Flat square diagram (sarah-style). The pictured case is
                    // the state the solving alg starts from = inverse of the alg.
                    const caseState = item.setup ? item.setup : getInverse(item.alg, event);
                    const drawn = window.Square1Drawer.render(holder, caseState);
                    const svg = holder.querySelector('svg');
                    if (svg) { svg.style.maxWidth = 'none'; svg.style.width = 'auto'; svg.style.height = '100%'; svg.style.margin = '0'; }
                    // A few stored algorithms are not valid sequences from
                    // solved, so the state above is one the puzzle can never
                    // reach — every real case is in cube shape. Mark it instead
                    // of letting a wrong picture look authoritative.
                    if (drawn && !drawn.legal) {
                        const warn = document.createElement('span');
                        warn.className = 'alg-card-warn';
                        warn.textContent = i18nT('algs.badDiagram', 'Diagram unavailable');
                        warn.title = i18nT('algs.badDiagramHint',
                            'The stored algorithm is not a valid sequence from solved, so this picture is not a real case.');
                        holder.appendChild(warn);
                    }
                } else if (event === '3x3' && subset === 'F2L' && window.TR && window.TR.algs) {
                    // The pair and its slot, the rest of the last layer in grey (tr-algs.js).
                    holder.classList.add('alg-f2l');
                    holder.innerHTML = window.TR.algs.picture({ kind: 'f2l' }, item);
                } else if (isPreviewable(event, item.alg)) {
                    holder.dataset.puzzle = puzzleName;
                    const caseRot = caseOrientationFor(event, subset, subgroup);
                    // Prefer the case's own SETUP for the picture: it reproduces
                    // the exact scrambled case with corners/centres left solved.
                    // (Deriving it from the solving alg via anchor="end" leaves
                    // corners scrambled whenever the alg carries an AUF — that was
                    // the "Super Hedge looks broken" bug.)
                    if (item.setup) {
                        let setupAlg = event === 'Skewb' ? expandSkewbMacros(item.setup) : item.setup;
                        if (window.ScrambleEngine) setupAlg = window.ScrambleEngine.normalizeAlgFor(puzzleName, setupAlg);
                        holder.dataset.previewSetup = (caseRot ? caseRot + ' ' : '') + setupAlg;
                    } else {
                        holder.dataset.alg = previewAlg;
                        const rot = caseViewRotation(caseRot, item);
                        if (rot) holder.dataset.setupRot = rot;
                    }
                    holder.innerHTML = '<span style="color:var(--clr-text-muted);font-size:0.75rem;">…</span>';
                    obs.observe(holder);
                } else {
                    holder.innerHTML = '<span style="color:var(--clr-text-muted);font-size:2.2rem;" aria-hidden="true">🧩</span>';
                    holder.title = i18nT('algs.no2d', 'No 2D preview for this notation');
                }
                card.appendChild(holder);

                const h3 = document.createElement('h3');
                h3.className = 'alg-card-name';
                h3.textContent = item.name;
                card.appendChild(h3);

                const code = document.createElement('code');
                code.className = 'alg-card-alg';
                const myAlg = () => (window.MyAlgs && window.MyAlgs.supports(event, subset) ? window.MyAlgs.get(event, subset, item.name) : '');
                code.textContent = myAlg() || item.alg;
                card.appendChild(code);

                const copyBtn = document.createElement('button');
                copyBtn.className = 'btn btn-secondary btn-sm alg-copy-btn';
                copyBtn.textContent = i18nT('algs.copy', 'Copy');
                copyBtn.setAttribute('aria-label', i18nT('aria.copyAlg', 'Copy algorithm for {name}').replace('{name}', item.name));
                copyBtn.addEventListener('click', () => {
                    navigator.clipboard && navigator.clipboard.writeText(code.textContent)
                        .then(() => showToast(i18nT('toast.algCopied', 'Algorithm copied'), 'success'))
                        .catch(() => {});
                });

                if (AlgProg) {
                    const key = caseKey(event, subset, item);
                    const status = AlgProg.status(key);
                    card.dataset.status = status;
                    card.dataset.case = key;

                    const statLine = progStatLine(key);
                    if (statLine) {
                        const stat = document.createElement('span');
                        stat.className = 'alg-card-stat';
                        stat.textContent = statLine;
                        stat.title = i18nT('algs.prog.statTitle', 'Average of your last 5 practice times · times practised');
                        card.appendChild(stat);
                    }

                    const foot = document.createElement('div');
                    foot.className = 'alg-card-foot';
                    const statusBtn = document.createElement('button');
                    statusBtn.type = 'button';
                    statusBtn.className = 'alg-status';
                    statusBtn.innerHTML = '<span class="alg-status-dot" aria-hidden="true"></span><span class="alg-status-text"></span>';
                    paintStatusButton(statusBtn, status, item.name);
                    statusBtn.addEventListener('click', () => {
                        const next = AlgProg.cycle(key);
                        card.dataset.status = next;
                        paintStatusButton(statusBtn, next, item.name);
                        renderAlgProgress();
                    });
                    foot.appendChild(statusBtn);
                    foot.appendChild(copyBtn);
                    card.appendChild(foot);
                } else {
                    card.appendChild(copyBtn);
                }
                if (window.MyAlgs && window.MyAlgs.supports(event, subset)) card.appendChild(myAlgEditor(event, subset, item, code));

                frag.appendChild(card);
            });
            grid.appendChild(frag);
        }

        // Live search over the currently selected set
        const algSearchInput = $('#alg-search');
        if (algSearchInput) {
            algSearchInput.addEventListener('input', () => {
                if (_algCurrent.event) renderAlgorithms(_algCurrent.event, _algCurrent.subset, _algCurrent.subgroup);
            });
        }

        // ====== PRACTICE TRAINER ======


        function getPuzzleName(event) {
            if (event === '2x2') return '2x2x2';
            if (event === '4x4') return '4x4x4';
            if (event === '5x5') return '5x5x5';
            if (event === 'Pyraminx') return 'pyraminx';
            if (event === 'Megaminx') return 'megaminx';
            if (event === 'Square-1') return 'square1';
            if (event === 'Skewb') return 'skewb';
            return '3x3x3';
        }

        // Sarah's Skewb notation macros: S = sledge, H = hedge.
        function expandSkewbMacros(alg) {
            return alg.trim().split(/\s+/).map(m => {
                if (m === 'S') return "R' L R L'";
                if (m === 'H') return "L R' L' R";
                if (m === 'SS') return "R' L R L' R' L R L'";
                return m;
            }).join(' ');
        }

        // Can twisty-player draw this alg for this event?
        function isPreviewable(event, alg) {
            if (!alg || alg === 'skip') return false;
            if (event === 'Square-1') return true;
            if (event === 'Skewb') {
                // WCA skewb moves (R L U B) plus F (used by Sarah's method) and rotations.
                const expanded = expandSkewbMacros(alg);
                return expanded.split(/\s+/).every(m => /^[RLUBFxyz](2'?|'2?|2|')?$/.test(m) || /^[RLUBFxyz]$/.test(m));
            }
            return true;
        }

        // Notation-aware inverse (cube/pyraminx/skewb/megaminx/sq1).
        function invertSq1(alg) {
            const parts = alg.split('/').map(s => s.trim());
            return parts.reverse().map(seg => {
                if (!seg) return '';
                const m = seg.match(/\(?\s*(-?\d+)\s*,\s*(-?\d+)\s*\)?/);
                if (!m) return seg;
                return `(${-parseInt(m[1], 10)},${-parseInt(m[2], 10)})`;
            }).join(' / ').trim();
        }

        function getInverse(alg, event) {
            if (!alg || alg === 'skip') return '';
            if (alg.trim() === '/') return '/';
            if (event === 'Square-1' || /^[\s()\/\d,+-]+$/.test(alg)) return invertSq1(alg);
            const moves = alg.trim().split(/\s+/);
            return moves.reverse().map(m => {
                if (m === 'S') return 'H';       // skewb sledge <-> hedge
                if (m === 'H') return 'S';
                if (m === 'SS') return 'H H';
                if (m.endsWith('++')) return m.slice(0, -2) + '--';
                if (m.endsWith('--')) return m.slice(0, -2) + '++';
                if (m.endsWith("'")) return m.slice(0, -1);
                if (m.endsWith('2')) return m;
                return m + "'";
            }).join(' ');
        }

        // Preferred trainer scramble: the scraped setup when available,
        // otherwise the computed inverse of the algorithm.
        function getCaseSetup(item, event) {
            if (item.setup) return item.setup;
            return getInverse(item.alg, event);
        }

        function formatTimeSec(ms) {
            const s = ms / 1000;
            return s.toFixed(2);
        }

        // Open case selection modal
        function openCaseSelectModal() {
            if (typeof ALGORITHMS === 'undefined') return;
            const event = algEventSelect.value;
            const activeBtn = document.querySelector('.alg-cat-btn.active');
            const subset = activeBtn ? activeBtn.dataset.category : null;
            const subgroupVal = algCurrentSubgroup;

            if (!subset) { showToast(i18nT('toast.pickCategory', 'Select an algorithm category first'), 'error'); return; }

            let algData = ALGORITHMS[event] && ALGORITHMS[event][subset];
            if (!algData) return;
            // A set stored as a flat list has no subgroups to name, so it is
            // "Pyraminx L4E" rather than "Pyraminx L4E — All".
            const flatSet = Array.isArray(algData);
            if (!flatSet) {
                if (subgroupVal === ALL_SUBGROUP) algData = Object.values(algData).flat();
                else if (subgroupVal) algData = algData[subgroupVal];
            }
            if (!Array.isArray(algData)) { showToast(i18nT('toast.pickSubgroup', 'Select a subgroup first'), 'error'); return; }

            const validAlgs = algData.filter(a => a.alg && a.alg !== 'skip');
            trainerState.algList = validAlgs;
            trainerState.currentEvent = event;
            trainerState.currentSubset = subset;
            trainerState.currentSubgroup = (subgroupVal === ALL_SUBGROUP) ? null : subgroupVal;

            const label = flatSet ? subset
                : (subgroupVal && subgroupVal !== ALL_SUBGROUP) ? `${subset} ${subgroupVal}`
                : `${subset} — All`;
            trainerState.currentSetName = `${event} ${label}`;

            // Select all by default
            trainerState.selectedIdxs = new Set(validAlgs.map((_, i) => i));
            const weak = $('#case-select-weak');
            if (weak) {
                weak.checked = AlgProg ? AlgProg.pref('weakFirst', true) !== false : false;
                weak.disabled = !AlgProg;
            }

            renderCaseSelectGrid();
            $('#case-select-title').textContent = `${i18nT('algs.selectCases', 'Select Cases to Practice')} — ${trainerState.currentSetName}`;
            $('#alg-case-select-modal').style.display = 'flex';
            updateCaseSelectCount();
        }

        function renderCaseSelectGrid() {
            const grid = $('#alg-case-select-grid');
            grid.innerHTML = '';
            trainerState.algList.forEach((alg, i) => {
                const card = document.createElement('div');
                card.className = 'case-select-card' + (trainerState.selectedIdxs.has(i) ? ' selected' : '');
                card.dataset.idx = i;
                const status = AlgProg ? AlgProg.status(trainerKey(alg)) : '';
                card.innerHTML = `
                    <div class="case-select-checkbox"></div>
                    <div class="case-select-name">${esc(alg.name)}</div>
                    ${status ? `<span class="case-select-status alg-status-dot" data-status="${status}" title="${esc(progLabel(status))}"><span class="alg-sr">${esc(progLabel(status))}</span></span>` : ''}
                `;
                card.addEventListener('click', () => {
                    if (trainerState.selectedIdxs.has(i)) {
                        trainerState.selectedIdxs.delete(i);
                        card.classList.remove('selected');
                    } else {
                        trainerState.selectedIdxs.add(i);
                        card.classList.add('selected');
                    }
                    updateCaseSelectCount();
                });
                grid.appendChild(card);
            });
        }

        // The key of a case in the trainer's list (its set is the one open).
        function trainerKey(item) {
            return AlgProg && item ? AlgProg.key(trainerState.currentEvent, trainerState.currentSubset, item.name) : '';
        }

        // Select only the cases whose status passes `keep`.
        function selectCasesWhere(keep) {
            trainerState.selectedIdxs.clear();
            trainerState.algList.forEach((item, i) => {
                if (keep(AlgProg ? AlgProg.status(trainerKey(item)) : 'new')) trainerState.selectedIdxs.add(i);
            });
            document.querySelectorAll('.case-select-card').forEach(c => {
                c.classList.toggle('selected', trainerState.selectedIdxs.has(Number(c.dataset.idx)));
            });
            updateCaseSelectCount();
        }

        function updateCaseSelectCount() {
            $('#case-select-count-label').textContent = i18nT('algs.nSelected', '{n} selected').replace('{n}', trainerState.selectedIdxs.size);
        }

        // Start trainer session
        function startTrainerSession() {
            if (trainerState.selectedIdxs.size === 0) {
                showToast(i18nT('toast.pickOneCase', 'Select at least 1 case'), 'error');
                return;
            }
            $('#alg-case-select-modal').style.display = 'none';
            trainerState.times = [];
            trainerState.timerRunning = false;
            trainerState.active = true;
            trainerState.lastCase = null;
            trainerState.lastSolved = null;
            renderLastCase();
            clearInterval(trainerState.timerInterval);

            // Show view
            switchView('practice');

            // Update header
            $('#trainer-set-name').textContent = trainerState.currentSetName;
            $('#trainer-case-count').textContent = i18nT('algs.casesN', '{n} cases').replace('{n}', trainerState.selectedIdxs.size);

            // Update puzzle type (Square-1 needs 3D — no 2D net available)
            const puzzle = getPuzzleName(trainerState.currentEvent);
            $('#trainer-twisty').setAttribute('puzzle', puzzle);
            $('#hint-twisty').setAttribute('puzzle', puzzle);
            if (window.ScrambleEngine) {
                window.ScrambleEngine.applyViz($('#trainer-twisty'), puzzle);
                window.ScrambleEngine.applyViz($('#hint-twisty'), puzzle);
            }
            tunePlayerForEvent($('#trainer-twisty'), puzzle);
            tunePlayerForEvent($('#hint-twisty'), puzzle);

            renderTimeList();
            loadNextCase();
        }

        // The next case. With progress available it is dealt by
        // AlgProgress.pick: weak cases more often when the visitor asked for
        // that, and never the case just shown twice running.
        function getRandomCase() {
            const idxs = Array.from(trainerState.selectedIdxs);
            if (idxs.length === 0) return null;
            if (!AlgProg) return trainerState.algList[idxs[Math.floor(Math.random() * idxs.length)]];
            const keys = idxs.map(i => trainerKey(trainerState.algList[i]));
            const j = AlgProg.pick(keys, {
                weighted: AlgProg.pref('weakFirst', true) !== false,
                avoid: trainerState.lastCase ? trainerKey(trainerState.lastCase) : null,
            });
            return trainerState.algList[idxs[j < 0 ? 0 : j]];
        }

        // The case just timed, with buttons (and keys 1-3) to mark it.
        function renderLastCase() {
            const box = $('#trainer-last-case');
            if (!box) return;
            const c = trainerState.lastSolved;
            if (!AlgProg || !c) { box.hidden = true; return; }
            box.hidden = false;
            $('#trainer-last-name').textContent = c.name;
            const status = AlgProg.status(trainerKey(c));
            box.querySelectorAll('.alg-status-seg button').forEach(b => {
                const on = b.dataset.status === status;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }

        function markLastCase(status) {
            if (!AlgProg || !trainerState.lastSolved) return;
            AlgProg.setStatus(trainerKey(trainerState.lastSolved), status);
            renderLastCase();
        }

        function loadNextCase(forceCase = null) {
            const c = forceCase || getRandomCase();
            if (!c) return;
            trainerState.currentCase = c;
            trainerState.lastCase = c;

            const event = trainerState.currentEvent;

            // Show scramble (scraped setup when available, else computed inverse)
            const scramble = getCaseSetup(c, event);
            $('#trainer-scramble').textContent = scramble || i18nT('algs.noScramble', '(no scramble)');

            // Show the case state in the twisty-player. Using
            // experimental-setup-anchor="end" draws the state that the
            // algorithm solves — correct for every notation (incl. SQ1).
            const twisty = $('#trainer-twisty');
            if (isPreviewable(event, c.alg)) {
                twisty.style.visibility = 'visible';
                applyCasePreviewToPlayer(twisty, c, event);
            } else {
                twisty.setAttribute('alg', '');
                twisty.style.visibility = 'hidden';
            }

            // Reset timer display
            resetTimerDisplay();
        }

        function resetTimerDisplay() {
            $('#trainer-timer-time').textContent = '0.00';
            $('#trainer-timer-time').className = 'trainer-timer-time';
            $('#trainer-timer-status').textContent = i18nT('algs.pressSpace', 'Press Space to start');
            $('#trainer-timer-status').style.color = '';
            trainerState.timerRunning = false;
            clearInterval(trainerState.timerInterval);
        }

        function startTimer() {
            trainerState.startTime = performance.now();
            trainerState.timerRunning = true;
            const timeEl = $('#trainer-timer-time');
            const statusEl = $('#trainer-timer-status');
            timeEl.className = 'trainer-timer-time running';
            statusEl.textContent = i18nT('algs.solving', 'Solving...');
            statusEl.style.color = '';
            cancelAnimationFrame(trainerState.timerRaf || 0);
            function tick() {
                if (!trainerState.timerRunning) return;
                const elapsed = performance.now() - trainerState.startTime;
                if (timeEl) timeEl.textContent = formatTimeSec(elapsed);
                trainerState.timerRaf = requestAnimationFrame(tick);
            }
            trainerState.timerRaf = requestAnimationFrame(tick);
        }

        function stopTimer() {
            if (!trainerState.timerRunning) return;
            cancelAnimationFrame(trainerState.timerRaf || 0);
            trainerState.timerRunning = false;
            const elapsed = performance.now() - trainerState.startTime;
            const timeEl = $('#trainer-timer-time');
            if (timeEl) {
                timeEl.textContent = formatTimeSec(elapsed);
                timeEl.className = 'trainer-timer-time';
            }
            const statusEl = $('#trainer-timer-status');
            if (statusEl) {
                statusEl.textContent = i18nT('algs.pressSpaceNext', 'Press Space for next case');
                statusEl.style.color = '';
            }
            addTime(elapsed, trainerState.currentCase ? trainerState.currentCase.name : '?');
            if (AlgProg && trainerState.currentCase) {
                AlgProg.record(trainerKey(trainerState.currentCase), elapsed);
                trainerState.lastSolved = trainerState.currentCase;
                renderLastCase();
            }
        }

        function addTime(ms, caseName) {
            const isPB = trainerState.times.length === 0 || ms < Math.min(...trainerState.times.map(t => t.ms));
            trainerState.times.unshift({ ms, caseName, isPB });
            renderTimeList();
        }

        function renderTimeList() {
            const list = $('#trainer-times-list');
            const times = trainerState.times;
            if (times.length === 0) {
                list.innerHTML = `<div class="trainer-times-empty">${esc(i18nT('algs.noSolves', 'No solves yet — start practicing!'))}</div>`;
                $('#trainer-stat-mean').textContent = '—';
                $('#trainer-stat-best').textContent = '—';
                $('#trainer-stat-count').textContent = '0';
                return;
            }

            list.innerHTML = times.map((t, i) => `
                <div class="trainer-time-entry">
                    <span class="trainer-time-num">${times.length - i}</span>
                    <span class="trainer-time-case" title="${t.caseName}">${t.caseName}</span>
                    <span class="trainer-time-val${t.isPB ? ' pb' : ''}">${formatTimeSec(t.ms)}</span>
                </div>
            `).join('');

            const msArr = times.map(t => t.ms);
            const mean = msArr.reduce((a, b) => a + b, 0) / msArr.length;
            const best = Math.min(...msArr);
            $('#trainer-stat-mean').textContent = formatTimeSec(mean);
            $('#trainer-stat-best').textContent = formatTimeSec(best);
            $('#trainer-stat-count').textContent = times.length;
        }

        function showHintModal() {
            const c = trainerState.currentCase;
            if (!c) return;
            const event = trainerState.currentEvent;
            $('#alg-hint-case-name').textContent = c.name;
            $('#alg-hint-alg').textContent = (window.MyAlgs && window.MyAlgs.get(event, trainerState.currentSubset || '', c.name)) || c.alg || '—';
            const hintTwisty = $('#hint-twisty');
            if (isPreviewable(event, c.alg)) {
                const puzzle = getPuzzleName(event);
                hintTwisty.style.visibility = 'visible';
                hintTwisty.setAttribute('puzzle', puzzle);
                if (window.ScrambleEngine) window.ScrambleEngine.applyViz(hintTwisty, puzzle);
                tunePlayerForEvent(hintTwisty, puzzle);
                applyCasePreviewToPlayer(hintTwisty, c, event);
            } else {
                hintTwisty.setAttribute('alg', '');
                hintTwisty.style.visibility = 'hidden';
            }
            $('#alg-hint-modal').style.display = 'flex';
        }

        function closeHintModal() {
            $('#alg-hint-modal').style.display = 'none';
        }



        function exitTrainer() {
            resetTrainerState();
            switchView('algorithms');
            // The practice just done changed times and maybe statuses.
            if (_algCurrent.event) renderAlgorithms(_algCurrent.event, _algCurrent.subset, _algCurrent.subgroup);
        }

        // Trainer button events
        $('#alg-practice-btn').addEventListener('click', openCaseSelectModal);
        $('#case-select-close').addEventListener('click', () => { $('#alg-case-select-modal').style.display = 'none'; });
        $('#case-select-cancel-btn').addEventListener('click', () => { $('#alg-case-select-modal').style.display = 'none'; });
        $('#case-select-start-btn').addEventListener('click', startTrainerSession);
        $('#case-select-all-btn').addEventListener('click', () => {
            trainerState.algList.forEach((_, i) => trainerState.selectedIdxs.add(i));
            document.querySelectorAll('.case-select-card').forEach(c => c.classList.add('selected'));
            updateCaseSelectCount();
        });
        $('#case-select-none-btn').addEventListener('click', () => {
            trainerState.selectedIdxs.clear();
            document.querySelectorAll('.case-select-card').forEach(c => c.classList.remove('selected'));
            updateCaseSelectCount();
        });
        $('#case-select-unknown-btn').addEventListener('click', () => selectCasesWhere(st => st !== 'known'));
        $('#case-select-learning-btn').addEventListener('click', () => selectCasesWhere(st => st === 'learning'));
        $('#case-select-weak').addEventListener('change', (e) => {
            if (AlgProg) AlgProg.setPref('weakFirst', !!e.target.checked);
        });
        $('#trainer-last-status').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-status]');
            if (b) markLastCase(b.dataset.status);
        });

        $('#trainer-back-btn').addEventListener('click', exitTrainer);
        $('#trainer-hint-btn').addEventListener('click', showHintModal);
        $('#trainer-skip-btn').addEventListener('click', () => { loadNextCase(); });
        $('#trainer-redo-btn').addEventListener('click', () => {
            if (trainerState.lastCase) loadNextCase(trainerState.lastCase);
        });
        $('#trainer-clear-times-btn').addEventListener('click', () => {
            trainerState.times = [];
            renderTimeList();
        });

        // Hint modal close
        $('#alg-hint-close').addEventListener('click', closeHintModal);
        $('#alg-hint-modal').addEventListener('click', (e) => {
            if (e.target === $('#alg-hint-modal')) closeHintModal();
        });

        // Space bar timer + keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (!trainerState.active) return;
            if ($('#alg-hint-modal').style.display !== 'none' || $('#alg-case-select-modal').style.display !== 'none') return;

            if (e.code === 'Space') {
                e.preventDefault();
                if (trainerState.timerRunning) {
                    stopTimer();
                    setTimeout(() => loadNextCase(), 800);
                } else if (!trainerState.spaceHeld) {
                    trainerState.spaceHeld = true;
                    trainerState.isReadyToStart = false;
                    $('#trainer-timer-status').textContent = i18nT('battle.holding', 'Holding...');
                    $('#trainer-timer-status').style.color = 'var(--clr-warning)';
                    
                    if (trainerState.spaceHoldTime > 0) {
                        trainerState.spaceHoldTimeout = setTimeout(() => {
                            trainerState.isReadyToStart = true;
                            $('#trainer-timer-status').textContent = i18nT('algs.ready', 'Ready!');
                            $('#trainer-timer-status').style.color = 'var(--clr-success)';
                        }, trainerState.spaceHoldTime);
                    } else {
                        trainerState.isReadyToStart = true;
                        $('#trainer-timer-status').textContent = i18nT('algs.ready', 'Ready!');
                        $('#trainer-timer-status').style.color = 'var(--clr-success)';
                    }
                }
            } else if ((e.key === '1' || e.key === '2' || e.key === '3') && !trainerState.timerRunning && !e.ctrlKey && !e.metaKey && !e.altKey) {
                markLastCase(['new', 'learning', 'known'][Number(e.key) - 1]);
            } else if (e.key === 'h' || e.key === 'H') {
                showHintModal();
            } else if (e.key === 's' || e.key === 'S') {
                if (!trainerState.timerRunning) loadNextCase();
            } else if (e.key === 'Escape') {
                closeHintModal();
            }
        });

        document.addEventListener('keyup', (e) => {
            if (!trainerState.active || e.code !== 'Space') return;
            e.preventDefault();

            if (trainerState.spaceHeld && !trainerState.timerRunning) {
                clearTimeout(trainerState.spaceHoldTimeout);
                if (trainerState.isReadyToStart) {
                    startTimer();
                } else {
                    $('#trainer-timer-status').textContent = i18nT('algs.pressSpace', 'Press Space to start');
                    $('#trainer-timer-status').style.color = '';
                }
            }
            trainerState.spaceHeld = false;
            trainerState.isReadyToStart = false;
        });

        $('#hold-time-select').addEventListener('change', (e) => {
            trainerState.spaceHoldTime = parseInt(e.target.value, 10);
        });

        // Click on main area = space bar equivalent
        const overlay = $('#alg-trainer-overlay');
        
        function handlePointerDown(e) {
            if (!trainerState.active) return;
            const target = e.target;
            if (target.closest('button') || target.closest('.alg-trainer-sidebar') || target.closest('.alg-trainer-topbar') || target.closest('.alg-trainer-scramble-bar') || target.closest('.trainer-last-case')) return;
            
            if (trainerState.timerRunning) {
                stopTimer();
                setTimeout(() => loadNextCase(), 800);
            } else if (!trainerState.spaceHeld) {
                trainerState.spaceHeld = true;
                trainerState.isReadyToStart = false;
                $('#trainer-timer-status').textContent = i18nT('battle.holding', 'Holding...');
                $('#trainer-timer-status').style.color = 'var(--clr-warning)';
                
                if (trainerState.spaceHoldTime > 0) {
                    trainerState.spaceHoldTimeout = setTimeout(() => {
                        trainerState.isReadyToStart = true;
                        $('#trainer-timer-status').textContent = i18nT('algs.ready', 'Ready!');
                        $('#trainer-timer-status').style.color = 'var(--clr-success)';
                    }, trainerState.spaceHoldTime);
                } else {
                    trainerState.isReadyToStart = true;
                    $('#trainer-timer-status').textContent = i18nT('algs.ready', 'Ready!');
                    $('#trainer-timer-status').style.color = 'var(--clr-success)';
                }
            }
        }
        
        function handlePointerUp(e) {
            if (!trainerState.active) return;
            if (trainerState.spaceHeld && !trainerState.timerRunning) {
                clearTimeout(trainerState.spaceHoldTimeout);
                if (trainerState.isReadyToStart) {
                    startTimer();
                } else {
                    $('#trainer-timer-status').textContent = i18nT('algs.pressSpace', 'Press Space to start');
                    $('#trainer-timer-status').style.color = '';
                }
            }
            trainerState.spaceHeld = false;
            trainerState.isReadyToStart = false;
        }

        // The algorithm grid, the case count and the trainer status are all
        // written from here, so a language switch has to redraw them. The event
        // is fired by the global language handler, which cannot see this scope.
        document.addEventListener('cs-algorithms-relabel', () => {
            try {
                const active = document.querySelector('.alg-cat-btn.active');
                const prevGroup = algCurrentSubgroup;
                if (active) handleSubsetSelection(algEventSelect.value, active.dataset.category);
                // handleSubsetSelection opens a set on its first chip; put the
                // visitor back on the one they were looking at.
                if (prevGroup && prevGroup !== algCurrentSubgroup && _subgroupChips) {
                    const chip = Array.from(_subgroupChips.querySelectorAll('.alg-group-chip')).find(c => c.dataset.subgroup === prevGroup);
                    if (chip) chip.click();
                }
                if (trainerState.active) renderTimeList();
                renderLastCase();
            } catch (e) { /* algorithms view never opened */ }
        });

        overlay.addEventListener('mousedown', handlePointerDown);
        overlay.addEventListener('touchstart', handlePointerDown);
        overlay.addEventListener('mouseup', handlePointerUp);
        overlay.addEventListener('touchend', handlePointerUp);
        overlay.addEventListener('mouseleave', handlePointerUp);


        $$('.event-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                if (chip.classList.contains('disabled')) return;
                $$('.event-chip').forEach(c => c.classList.remove('selected'));
                chip.classList.add('selected');
                state.event = chip.dataset.event;
                updateEventFormatHint();
                updatePRDisplay();
                updateEventCompInfo();
            });
        });

        // WCA API lookups
        $('#search-comp-btn').addEventListener('click', lookupCompetition);
        $('#search-wca-btn').addEventListener('click', lookupWCAProfile);

        // The competition kept by Competition day
        $('#saved-comp-btn').addEventListener('click', () => {
            const day = savedCompDay();
            if (day) prepareSimulation(day.id, day.wcaId);
        });

        // Past competitions lookup
        $('#search-past-comps-btn').addEventListener('click', fetchPastCompetitions);

        // Also trigger on Enter key
        $('#comp-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupCompetition(); } });
        $('#wca-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupWCAProfile(); } });
        $('#past-comp-wca-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fetchPastCompetitions(); } });

        // Upcoming competitions by WCA ID lookup
        $('#search-upcoming-comps-btn').addEventListener('click', fetchUpcomingCompetitionsForWCA);
        $('#upcoming-comp-wca-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fetchUpcomingCompetitionsForWCA(); } });

        // Setup form
        $('#setup-form').addEventListener('submit', handleSetupSubmit);

        // Dashboard buttons
        $('#back-to-setup-btn').addEventListener('click', () => { clearSimState(); switchView('setup'); });
        $('#fullscreen-btn').addEventListener('click', toggleFullscreen);

        // In-simulation Spacebar Timer toggle (moved here from the setup card).
        const dashSpaceToggle = $('#dash-spacebar-toggle');
        if (dashSpaceToggle) {
            dashSpaceToggle.addEventListener('change', () => {
                state.spacebarTimer = dashSpaceToggle.checked;
                resetTimer();
                saveSimState();
            });
        }

        // Volume control
        const volSlider = $('#comp-volume-slider');
        const muteBtn = $('#mute-noise-btn');
        const muteOn = $('#mute-icon-on');
        const muteOff = $('#mute-icon-off');

        if (volSlider) {
            // Restore saved volume
            const savedVol = storage.get('sc-comp-volume');
            if (savedVol !== null) {
                compNoiseVolume = parseFloat(savedVol);
                ambientNoise.volume = compNoiseVolume;
                volSlider.value = Math.round(compNoiseVolume * 100);
            }
            // Restore saved mute state
            const savedMuted = storage.get('sc-comp-muted');
            if (savedMuted === 'true') {
                compNoiseMuted = true;
                ambientNoise.volume = 0;
                if (muteOn) muteOn.style.display = 'none';
                if (muteOff) muteOff.style.display = 'block';
                if (muteBtn) {
                    muteBtn.style.color = 'var(--clr-danger)';
                    muteBtn.title = i18nT('title.unmuteNoise', 'Unmute competition noise');
                }
            }

            volSlider.addEventListener('input', () => {
                compNoiseVolume = parseInt(volSlider.value) / 100;
                if (!compNoiseMuted) {
                    ambientNoise.volume = compNoiseVolume;
                }
                storage.set('sc-comp-volume', compNoiseVolume);
            });
        }

        if (muteBtn) {
            muteBtn.addEventListener('click', () => {
                compNoiseMuted = !compNoiseMuted;
                storage.set('sc-comp-muted', compNoiseMuted);
                if (compNoiseMuted) {
                    ambientNoise.volume = 0;
                    if (muteOn) muteOn.style.display = 'none';
                    if (muteOff) muteOff.style.display = 'block';
                    muteBtn.style.color = 'var(--clr-danger)';
                    muteBtn.title = i18nT('title.unmuteNoise', 'Unmute competition noise');
                } else {
                    ambientNoise.volume = compNoiseVolume;
                    if (muteOn) muteOn.style.display = 'block';
                    if (muteOff) muteOff.style.display = 'none';
                    muteBtn.style.color = '';
                    muteBtn.title = i18nT('title.muteNoiseOn', 'Mute competition noise');
                }
            });
        }

        // Toggle scramble colors
        const toggleColorsBtn = $('#toggle-scramble-colors-btn');
        if (toggleColorsBtn) {
            toggleColorsBtn.addEventListener('click', () => {
                const visual = $('#scramble-visual');
                if (visual) visual.classList.toggle('show-colors');
            });
        }

        // Penalty buttons
        $$('.penalty-btn').forEach(btn => {
            btn.addEventListener('click', () => selectPenalty(btn.dataset.penalty));
        });

        // Submit solve
        $('#submit-solve-btn').addEventListener('click', submitSolve);

        // Manual input
        const timeInput = $('#manual-time-input');
        if (timeInput) {
            timeInput.addEventListener('input', (e) => {
                let val = e.target.value.replace(/\D/g, '');
                if (!val) {
                    e.target.value = '';
                    return;
                }
                const num = parseInt(val, 10);
                e.target.value = (num / 100).toFixed(2);
            });
            timeInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    $('#submit-solve-btn').click();
                }
            });
        }

        // Spacebar timer (simulation dashboard) — only active when the
        // Spacebar Timer setting is on and the dashboard is showing.
        document.addEventListener('keydown', (e) => { if (e.code === 'Space') simSpaceDown(e); });
        document.addEventListener('keyup', (e) => { if (e.code === 'Space') simSpaceUp(e); });
        // Touch / click on the big timer display acts like the spacebar.
        const spaceTimerEl = $('#sim-space-timer');
        if (spaceTimerEl) {
            const down = (e) => {
                if (!state.spacebarTimer) return;
                e.preventDefault();
                if (state.timerState === 'running') simTimerStop();
                else if (state.timerState === 'stopped') submitSolve();
                else if (state.timerState === 'idle' && !state.spaceHeld) { state.spaceHeld = true; simTimerReady(); }
            };
            const up = (e) => {
                if (!state.spacebarTimer) return;
                e.preventDefault();
                if (state.timerState === 'ready') simTimerStart();
                state.spaceHeld = false;
            };
            spaceTimerEl.addEventListener('mousedown', down);
            spaceTimerEl.addEventListener('mouseup', up);
            spaceTimerEl.addEventListener('touchstart', down, { passive: false });
            spaceTimerEl.addEventListener('touchend', up, { passive: false });
        }

        // Round end
        $('#next-round-btn').addEventListener('click', startNextRound);
        $('#new-sim-btn').addEventListener('click', () => {
            clearSimState();
            $('#round-end-overlay').style.display = 'none';
            switchView('setup');
        });
        $('#copy-results-btn').addEventListener('click', copyResults);

        // History
        $('#clear-history-btn').addEventListener('click', clearHistory);


    }

    // ========== WCA API: COMPETITION LOOKUP ==========
    async function lookupCompetition() {
        const compId = $('#comp-id').value.trim();
        if (!compId) { showToast(i18nT('toast.needCompId', 'Please enter a competition ID'), 'error'); return; }

        // Show loading
        $('#comp-info-display').style.display = 'none';
        $('#comp-error-display').style.display = 'none';
        $('#comp-loading').style.display = 'flex';
        $('#search-comp-btn').classList.add('loading');

        try {
            const res = await fetch(`${WCA_API}/competitions/${compId}`);
            if (!res.ok) throw new Error('Not found');
            const data = await res.json();

            state.compData = data;
            state.compId = data.id;
            state.compName = data.name;
            state.numCompetitors = data.competitor_limit || 30;

            // Drop the previous competition's rounds before fetching the new
            // ones. Without this, a WCIF that fails after one that succeeded
            // leaves the old competition's round count and cutoffs in place.
            state.wcifData = null;
            state.wcifRounds = [];
            state.wcifRoundsKnown = false;

            // Display info
            $('#comp-display-name').textContent = data.name;
            $('#comp-display-date').textContent = `${data.start_date}${data.end_date !== data.start_date ? ' → ' + data.end_date : ''}`;

            // Parse venue from markdown link if needed
            let venue = data.venue || '';
            const venueMatch = venue.match(/\[([^\]]+)\]/);
            if (venueMatch) venue = venueMatch[1];
            $('#comp-display-venue').textContent = venue || 'N/A';

            $('#comp-display-city').textContent = `${data.city || ''}, ${data.country_iso2 || ''}`;
            $('#comp-display-limit').textContent = `Competitor limit: ${data.competitor_limit || 'None'}`;
            $('#comp-display-events').textContent = `Events: ${(data.event_ids || []).map(e => EVENT_NAMES[e] || e).join(', ')}`;

            // Update event chips - enable only events at this comp
            if (data.event_ids) {
                updateAvailableEvents(data.event_ids);
            }

            // Fetch WCIF for round/cutoff/time-limit data. Awaited: it is what
            // fills in the round list, and firing it off unawaited meant the
            // dropdown could still be showing the hardcoded four rounds when
            // the competition was announced as loaded.
            await fetchWCIF(compId);

            $('#comp-info-display').style.display = 'block';
            $('#comp-error-display').style.display = 'none';
            showToast(`✅ ${i18nT('toast.found', 'Found')}: ${data.short_name || data.name}`, 'success');

        } catch (err) {
            console.error('Error fetching competition:', err);
            state.compData = null;
            $('#comp-info-display').style.display = 'none';
            $('#comp-error-display').style.display = 'flex';
            $('#comp-error-text').textContent = `Competition "${compId}" not found. Error: ${err.message}`;
        } finally {
            $('#comp-loading').style.display = 'none';
            $('#search-comp-btn').classList.remove('loading');
        }
    }

    async function fetchWCIF(compId) {
        try {
            const res = await fetch(`${WCA_API}/competitions/${compId}/wcif/public`);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            state.wcifData = data;

            // Count actual competitors for this event
            updateEventCompInfo();

        } catch (err) {
            // Not every competition exposes a public WCIF. Say so rather than
            // quietly pretending every event has four rounds — the round list
            // is the one thing only the WCIF can tell us.
            console.warn('[Sim] WCIF unavailable for', compId, err);
            state.wcifData = null;
            updateEventCompInfo();
            showToast(i18nT('toast.noWcif',
                'Round data unavailable for this competition — rounds and cutoffs are estimated.'), 'info');
        }
    }

    function updateAvailableEvents(eventIds) {
        $$('.event-chip').forEach(chip => {
            const event = chip.dataset.event;
            if (eventIds.includes(event)) {
                chip.classList.remove('disabled');
            } else {
                chip.classList.add('disabled');
                chip.classList.remove('selected');
            }
        });

        // If currently selected event isn't available, select the first available
        const selectedChip = $('.event-chip.selected');
        if (!selectedChip || selectedChip.classList.contains('disabled')) {
            const firstAvailable = $(`.event-chip:not(.disabled)`);
            if (firstAvailable) {
                firstAvailable.classList.add('selected');
                firstAvailable.querySelector('input').checked = true;
                state.event = firstAvailable.dataset.event;
                updateEventFormatHint();
                updatePRDisplay();
            }
        }
    }

    // Rebuild the "Starting Round" dropdown so it only offers rounds that
    // actually exist for the current event (state.numRounds), with the
    // correct WCA names. Keeps the current pick if still valid, otherwise
    // clamps it to the last existing round.
    function updateRoundOptions() {
        const sel = $('#round-select');
        if (!sel) return;
        const total = Math.max(1, state.numRounds || 4);
        const names = roundNamesFor(total);
        const prev = parseInt(sel.value, 10) || 1;
        sel.innerHTML = '';
        for (let i = 1; i <= total; i++) {
            const opt = document.createElement('option');
            opt.value = String(i);
            opt.textContent = names[i];
            sel.appendChild(opt);
        }
        sel.value = String(Math.min(prev, total));
    }

    function updateEventCompInfo() {
        const infoPanel = $('#event-comp-info');

        if (!state.wcifData) {
            // No competition loaded — allow a generic multi-round custom sim.
            state.wcifRounds = [];
            state.wcifRoundsKnown = false;
            state.numRounds = 4;
            updateRoundOptions();
            infoPanel.style.display = 'none';
            return;
        }

        // Find the selected event in WCIF
        const eventData = (state.wcifData.events || []).find(e => e.id === state.event);
        if (!eventData || !eventData.rounds || eventData.rounds.length === 0) {
            state.wcifRounds = [];
            state.wcifRoundsKnown = false;
            state.numRounds = 4;
            updateRoundOptions();
            infoPanel.style.display = 'none';
            return;
        }

        // Keep the rounds themselves, not just how many there are: the
        // advancement condition for each one lives in here.
        state.wcifRounds = eventData.rounds;
        state.wcifRoundsKnown = true;

        // The limits belong to the round being played. Reading round 1's for a
        // simulation starting at round 2 gave the wrong cutoff, and later
        // rounds routinely drop the cutoff altogether.
        const startRound = Math.min(
            parseInt(($('#round-select') || {}).value, 10) || 1,
            eventData.rounds.length,
        );
        const round1 = eventData.rounds[startRound - 1] || eventData.rounds[0];

        // Time limit
        const timeLimit = round1.timeLimit;
        if (timeLimit) {
            const tlSeconds = timeLimit.centiseconds / 100;
            state.timeLimit = tlSeconds;
            $('#event-time-limit').textContent = formatTime(tlSeconds);
        } else {
            $('#event-time-limit').textContent = '10:00';
            state.timeLimit = 600;
        }

        // Cutoff
        const cutoff = round1.cutoff;
        if (cutoff) {
            const cutSeconds = cutoff.attemptResult / 100;
            state.cutoff = cutSeconds;
            $('#event-cutoff').textContent = formatTime(cutSeconds) + ` (best of ${cutoff.numberOfAttempts})`;
        } else {
            state.cutoff = 0;
            $('#event-cutoff').textContent = 'None';
        }

        // Number of rounds for this event — drives the round dropdown so
        // the user can't pick a round the competition doesn't have.
        state.numRounds = eventData.rounds.length;
        $('#event-rounds-count').textContent = `${eventData.rounds.length} round${eventData.rounds.length > 1 ? 's' : ''}`;
        updateRoundOptions();

        // Count competitors registered for this event
        const registeredForEvent = (state.wcifData.persons || []).filter(p =>
            p.registration && p.registration.status === 'accepted' &&
            p.registration.eventIds && p.registration.eventIds.includes(state.event)
        ).length;
        state.numCompetitors = Math.max(registeredForEvent, 2);
        $('#event-competitor-count').textContent = `${registeredForEvent} registered`;

        infoPanel.style.display = 'block';
    }

    // ========== WCA API: RECORDS ==========
    let activeRecordEvent = null;
    let fetchedWorldRecords = null;
    // Whole /records payload: world + continental + national buckets, each
    // { eventId: { single: <raw>, average: <raw> } }.
    let liveWcaRecords = null;

    // Records view filter state. `region` is 'world', a continent id
    // ('_Europe') or a WCA country id ('Portugal').
    const recordsFilter = { event: 'all', region: 'world', type: 'both' };

    // Fixed WCA display order for the events we cover.
    const RECORDS_EVENT_ORDER = [
        '333', '222', '444', '555', '666', '777',
        '333bf', '333fm', '333oh', 'clock', 'minx',
        'pyram', 'skewb', 'sq1', '444bf', '555bf', '333mbf'
    ];

    // Convert a raw WCA record value into the format used by our record store.
    // record-format.js holds the rules, shared with the news generator.
    function wcaRawToDisplay(eventId, raw, isAverage) {
        return window.RecordFormat.toDisplay(eventId, raw, isAverage);
    }

    /**
     * One side of a live record entry, normalised to a raw value and, if
     * the feed happens to carry one, the holder.
     *
     * The v0 endpoint has only ever returned bare numbers, which is the
     * whole reason holder names are typed by hand — and why every record
     * that changes hands loses its name until someone notices. If the feed
     * ever carries a name, take it: a live name cannot be stale, so it
     * always beats the curated one and the treadmill ends on its own.
     *
     * Strict about what it accepts. An unrecognised object yields nothing
     * rather than an undefined value, because `undefined / 100` is NaN and
     * a NaN would render into the table as a time.
     */
    function liveSide(entry) {
        if (typeof entry === 'number') return { raw: entry };
        if (!entry || typeof entry !== 'object') return null;

        const raw = [entry.value, entry.best, entry.result, entry.time]
            .find(v => typeof v === 'number' && isFinite(v));
        if (raw === undefined) return null;

        const holder = entry.name || entry.personName
            || (entry.person && entry.person.name) || null;
        if (!holder) return { raw };

        return {
            raw,
            meta: {
                holder,
                country: entry.country || entry.countryId
                    || (entry.person && entry.person.country) || '',
                competition: entry.competition || entry.competitionId || '',
            },
        };
    }

    // Live record TIMES from the official WCA API. (The v0 endpoint has no
    // holder names, so holder/competition metadata comes from our stored
    // list and is refreshed via the admin page — see liveSide for what
    // happens if that ever changes.)
    async function fetchLiveWcaRecords() {
        if (liveWcaRecords) return liveWcaRecords;
        try {
            const res = await fetch('https://www.worldcubeassociation.org/api/v0/records');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (data && data.world_records) {
                liveWcaRecords = {
                    world: data.world_records,
                    continental: data.continental_records || {},
                    national: data.national_records || {},
                };
            }
        } catch (err) {
            console.warn('Live WCA records unavailable, using stored records:', err);
        }
        return liveWcaRecords;
    }

    // Live records for the selected region, as { eventId: { single, average } }.
    // Returns null when we have no live data at all (offline / API down), which
    // makes the table fall back to the curated world records.
    function recordsForRegion(region) {
        if (!liveWcaRecords) return null;
        if (!region || region === 'world') return liveWcaRecords.world || null;
        if (region.startsWith('_')) return (liveWcaRecords.continental || {})[region] || {};
        return (liveWcaRecords.national || {})[region] || {};
    }

    // WR / CR / NR, matching the region being shown.
    function recordLevelLabel(region) {
        if (!region || region === 'world') return 'WR';
        return region.startsWith('_') ? 'CR' : 'NR';
    }

    // Record holders by region, from data/records/<region>.json — built
    // daily from the WCA results export by scripts/build_wca_data.js. The
    // WCA records API gives times only; this is where the names come from,
    // for continental and national records as well as world ones.
    // regionId -> { eventId: { single: [holder], average: [holder] } }, or
    // null when the file could not be loaded.
    const recordHolders = new Map();

    async function loadRecordHolders(region) {
        const id = region || 'world';
        if (recordHolders.has(id)) return recordHolders.get(id);
        const W = window.WcaCountries;
        const key = W && W.fileKey ? W.fileKey(id) : (id === 'world' ? 'world' : '');
        let records = null;
        if (key) {
            try {
                const res = await fetch(`data/records/${key}.json`);
                if (res.ok) records = (await res.json()).records || null;
            } catch (e) { /* fall back to the curated list below */ }
        }
        recordHolders.set(id, records);
        return records;
    }

    // One side of a generated record as the table's { time, holder, ... }
    // shape. Ties are real (FMC single has several holders), so every
    // holder is kept and the first one fills the single-name fields.
    function holderSide(eventId, list, isAverage) {
        if (!Array.isArray(list) || !list.length) return null;
        const display = wcaRawToDisplay(eventId, list[0].value, isAverage);
        if (!display) return null;
        return Object.assign(display, {
            raw: list[0].value,
            holder: list[0].name,
            country: list[0].iso2 || '',
            competition: list[0].competition || '',
            // When the record was last set or equalled, for the news link.
            date: list.reduce((d, h) => (String(h.date || '') > d ? String(h.date) : d), ''),
            holders: list.map(h => ({
                name: h.name, country: h.iso2 || '', wcaId: h.id || '',
                competition: h.competition || '',
            })),
        });
    }

    // Build the record for one event in the active region: live times from the
    // WCA overlaid on holder/competition metadata. The metadata comes from the
    // generated holder files first, and — worldwide only — from the admin
    // overrides and the curated world-records.js after that.
    function buildRecordFor(eventId, regionRecords, isWorld, holders) {
        const generated = holders && holders[eventId];
        const fromData = generated ? {
            single: holderSide(eventId, generated.single, false),
            average: holderSide(eventId, generated.average, true),
        } : null;
        const stored = (fetchedWorldRecords && fetchedWorldRecords[eventId])
            ? fetchedWorldRecords[eventId]
            : WORLD_RECORDS[eventId];

        // Every source that could name the holder, best first.
        const sources = [fromData, isWorld ? stored : null].filter(Boolean);

        const live = regionRecords && regionRecords[eventId];
        if (!live) {
            // No live data for this region/event. Show what the generated
            // file (or, worldwide, the curated list) says.
            const fallback = sources.find(src => src.single || src.average);
            return fallback ? { single: fallback.single || null, average: fallback.average || null } : null;
        }

        const rec = { single: null, average: null };
        const liveS = liveSide(live.single);
        const liveA = liveSide(live.average);
        const liveSingle = liveS ? wcaRawToDisplay(eventId, liveS.raw, false) : null;
        const liveAvg = liveA ? wcaRawToDisplay(eventId, liveA.raw, true) : null;

        // The live feed carries times but no names, so holder and competition
        // come from the sources above. Those are only trusted while they still
        // describe the time being shown: when a record changes hands before
        // the data catches up, the live time is shown with no name rather
        // than credit the previous holder with somebody else's result.
        const matches = (side, liveVal, liveRaw) => {
            if (!side) return false;
            if (typeof side.raw === 'number') return side.raw === liveRaw;
            if (liveVal.isMulti) return side.time === liveVal.time;
            return typeof side.time === 'number' && Math.abs(side.time - liveVal.time) <= 0.005;
        };
        const metaFor = (key, liveVal, liveRaw) => {
            const src = sources.find(s => matches(s[key], liveVal, liveRaw));
            if (!src) return {};
            const { holder, country, competition, holders: all, date } = src[key];
            const meta = all ? { holder, country, competition, holders: all } : { holder, country, competition };
            if (date) meta.date = date;
            return meta;
        };

        // A live name, where one exists, is layered over the stored one:
        // it cannot be stale, so it always wins.
        if (liveSingle) {
            rec.single = Object.assign(
                { holder: '—', country: '', competition: '' },
                metaFor('single', liveSingle, liveS.raw),
                (liveS && liveS.meta) || {},
                liveSingle,
            );
        } else if (sources[0]) {
            rec.single = sources[0].single || null;
        }
        if (liveAvg) {
            rec.average = Object.assign(
                { holder: '—', country: '', competition: '' },
                metaFor('average', liveAvg, liveA.raw),
                (liveA && liveA.meta) || {},
                liveAvg,
            );
        } else if (sources[0]) {
            rec.average = sources[0].average || null;
        }
        return (rec.single || rec.average) ? rec : null;
    }

    async function loadWorldRecords() {
        if (!fetchedWorldRecords || !liveWcaRecords) {
            $('#records-loading').style.display = 'flex';
            $('#records-table').style.display = 'none';
            const [customRes] = await Promise.allSettled([
                fetch('https://simulatecubing-default-rtdb.firebaseio.com/records.json').then(r => r.json()),
                fetchLiveWcaRecords(),
                loadRecordHolders(recordsFilter.region),
            ]);
            if (customRes.status === 'fulfilled' && customRes.value) {
                fetchedWorldRecords = customRes.value;
            }
        }
        buildRecordsFilters();
        renderRecordsTable();
        fetchUpcomingCompetitions();
    }

    // Populate the event/region selects once, then keep them in sync with
    // the active language.
    let _recordsFiltersBuilt = false;
    function buildRecordsFilters() {
        const eventSel = $('#records-event-filter');
        const regionSel = $('#records-region-filter');
        if (!eventSel || !regionSel) return;

        // Events
        eventSel.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = i18nT('records.allEvents', 'All events');
        eventSel.appendChild(allOpt);
        RECORDS_EVENT_ORDER.forEach(id => {
            if (!EVENT_NAMES[id]) return;
            const o = document.createElement('option');
            o.value = id;
            o.textContent = EVENT_NAMES[id];
            eventSel.appendChild(o);
        });
        eventSel.value = recordsFilter.event;

        // Regions: World, then continents, then countries
        const W = window.WcaCountries;
        regionSel.innerHTML = '';
        const world = document.createElement('option');
        world.value = 'world';
        world.textContent = i18nT('records.world', 'World');
        regionSel.appendChild(world);
        if (W) {
            const contGroup = document.createElement('optgroup');
            contGroup.label = i18nT('records.continents', 'Continents');
            W.continents.forEach(c => {
                const o = document.createElement('option');
                o.value = c.id;
                o.textContent = c.name;
                contGroup.appendChild(o);
            });
            regionSel.appendChild(contGroup);

            const countryGroup = document.createElement('optgroup');
            countryGroup.label = i18nT('records.countries', 'Countries');
            W.countries.forEach(c => {
                const o = document.createElement('option');
                o.value = c.id;
                o.textContent = c.name;
                countryGroup.appendChild(o);
            });
            regionSel.appendChild(countryGroup);
        }
        regionSel.value = recordsFilter.region;

        if (_recordsFiltersBuilt) return;
        _recordsFiltersBuilt = true;

        eventSel.addEventListener('change', () => {
            recordsFilter.event = eventSel.value;
            renderRecordsTable();
        });
        regionSel.addEventListener('change', async () => {
            const region = regionSel.value;
            recordsFilter.region = region;
            if (!recordHolders.has(region)) {
                renderRecordsTable();                 // times first, names when they land
                await loadRecordHolders(region);
                if (recordsFilter.region !== region) return;
            }
            renderRecordsTable();
        });
        $$('.records-filter-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                $$('.records-filter-chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                recordsFilter.type = chip.dataset.type;
                renderRecordsTable();
            });
        });
    }

    // Everything this module writes into the DOM itself — option labels,
    // table bodies, badges, empty states — is invisible to data-i18n, so it
    // has to be rebuilt when the language changes. Each renderer bails out on
    // its own when its view has never been opened, and a failure in one must
    // not stop the rest, hence the per-call guard.
    document.addEventListener('app-language-changed', () => {
        const redraw = (fn) => { try { fn(); } catch (e) { /* view not ready */ } };
        if (_recordsFiltersBuilt) {
            redraw(buildRecordsFilters);
            redraw(renderRecordsTable);
        }
        redraw(updateRoundOptions);
        redraw(updateEventFormatHint);
        redraw(updateScorecard);
        if (isSimulationActive()) redraw(updateDashboardHeader);
        redraw(updateGoalTracker);
        redraw(renderLeaderboard);
        redraw(renderHistory);
        // The sign-in form's two buttons are written by setAuthMode, not
        // by their data-i18n attributes, so a language change would put
        // "Sign in" on a form that is still in create-account mode.
        redraw(() => {
            const submit = $('#auth-submit-btn');
            if (submit) setAuthMode(submit.dataset.mode || 'login');
        });
        // Drawn at all, even if only to say the database is unreachable
        // (lastLobbyData is null then): that message needs redrawing too.
        if (battleState.lobbyDrawn) redraw(() => renderBattleLobby(battleState.lastLobbyData));
        if (battleState.currentRoomData) redraw(() => renderBattleRoomView(battleState.currentRoomData));
        document.dispatchEvent(new CustomEvent('cs-algorithms-relabel'));
    });

    // Events that have no average under WCA rules: there is nothing to
    // show, so the cells stay empty (and phones, which lay a row out as a
    // card, drop them — see .rec-none).
    const NO_AVERAGE_EVENTS = new Set(['333mbf']);

    // Format one side of a record for the table. FMC counts moves: a single is
    // a whole number, a mean always carries two decimals (WCA convention).
    function formatRecordValue(rec, isAverage, eventId) {
        if (isAverage && NO_AVERAGE_EVENTS.has(eventId)) return '';
        if (!rec) return '—';
        if (rec.isMulti) return rec.time;
        if (rec.isMoves) {
            if (typeof rec.time !== 'number') return String(rec.time);
            return isAverage ? rec.time.toFixed(2) : String(rec.time);
        }
        return formatTime(rec.time);
    }

    /**
     * The holder cell.
     *
     * A bare dash here reads as broken data, and it is not: the times come
     * live from the WCA while the names come from a list maintained by hand,
     * so whenever a record changes hands the name is deliberately dropped
     * rather than credit the previous holder with someone else's result (see
     * metaFor). Saying that outright is the difference between a page that
     * looks stale and one that looks wrong.
     */
    function formatRecordHolder(rec, eventId, isAverage) {
        if (isAverage && NO_AVERAGE_EVENTS.has(eventId)) return '';
        if (!rec) return '—';
        if (!rec.holder || rec.holder === '—') {
            return `<span class="rec-holder-pending" title="${esc(i18nT('records.pendingHint',
                'The time is live from the WCA. The holder is confirmed by hand and has not caught up yet.'))}">`
                + `${esc(i18nT('records.pending', 'new record — holder not confirmed'))}</span>`;
        }
        // Tied records have several holders; name them all.
        const list = Array.isArray(rec.holders) && rec.holders.length
            ? rec.holders
            : [{ name: rec.holder, country: rec.country }];
        return list.map(h => `<span class="rec-holder-person">${countryFlagImg(h.country)} ${esc(h.name)}</span>`)
            .join('<span class="rec-holder-sep">, </span>');
    }

    function renderRecordsTable() {
        const tbody = $('#records-table-body');
        if (!tbody) return;
        tbody.innerHTML = '';
        activeRecordEvent = null;

        const region = recordsFilter.region;
        const isWorld = !region || region === 'world';
        const regionRecords = recordsForRegion(region);
        const holders = recordHolders.get(isWorld ? 'world' : region) || null;
        const showSingle = recordsFilter.type !== 'average';
        const showAverage = recordsFilter.type !== 'single';

        // Column visibility follows the type filter. Holder columns need
        // names, which a region only has once its holder file has loaded.
        const table = $('#records-table');
        if (table) {
            table.classList.toggle('hide-single', !showSingle);
            table.classList.toggle('hide-average', !showAverage);
            table.classList.toggle('hide-holders', !isWorld && !holders);
        }

        // Column headings follow the region: WR / CR / NR.
        const level = recordLevelLabel(region);
        const thSingle = $('#records-th-single');
        const thAverage = $('#records-th-average');
        if (thSingle) thSingle.textContent = `${level} ${i18nT('records.col.single', 'Single')}`;
        if (thAverage) thAverage.textContent = `${level} ${i18nT('records.col.average', 'Average')}`;

        const events = recordsFilter.event === 'all'
            ? RECORDS_EVENT_ORDER
            : RECORDS_EVENT_ORDER.filter(id => id === recordsFilter.event);

        const rendered = [];
        events.forEach(eventId => {
            if (!EVENT_NAMES[eventId]) return;
            const rec = buildRecordFor(eventId, regionRecords, isWorld, holders);
            if (!rec) return;
            // Respect the type filter: a row with nothing to show is dropped.
            if (!showSingle && !rec.average) return;
            if (!showAverage && !rec.single) return;

            const tr = document.createElement('tr');
            tr.className = 'records-row';
            tr.dataset.event = eventId;
            const noAvg = NO_AVERAGE_EVENTS.has(eventId) ? ' rec-none' : '';
            tr.innerHTML = `
                <td class="rec-event">
                    <span class="rec-event-name">${EVENT_NAMES[eventId]}</span>
                </td>
                <td class="rec-time rec-single" data-label="${level} ${esc(i18nT('records.col.single', 'Single'))}">${formatRecordValue(rec.single, false, eventId)}</td>
                <td class="rec-holder rec-holder-single">${formatRecordHolder(rec.single, eventId, false)}</td>
                <td class="rec-time rec-average${noAvg}"${noAvg ? '' : ` data-label="${level} ${esc(i18nT('records.col.average', 'Average'))}"`}>${formatRecordValue(rec.average, true, eventId)}</td>
                <td class="rec-holder rec-holder-average${noAvg}">${formatRecordHolder(rec.average, eventId, true)}</td>
                <td class="rec-expand-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg></td>
            `;
            tr.addEventListener('click', () => toggleRecordDetail(eventId, tr, rec));
            tbody.appendChild(tr);
            rendered.push({ eventId, rec });
        });

        renderRecordsSummary(rendered, isWorld);

        const empty = $('#records-empty');
        if (empty) empty.style.display = rendered.length ? 'none' : 'flex';
        const note = $('#records-holder-note');
        if (note) note.style.display = (!isWorld && !holders && rendered.length) ? 'flex' : 'none';

        $('#records-loading').style.display = 'none';
        // Empty string, not 'table': an inline display would beat the mobile
        // stylesheet, which lays the rows out as cards instead.
        if (table) table.style.display = rendered.length ? '' : 'none';
    }

    // Summary cards above the table, reflecting the current selection.
    function renderRecordsSummary(rendered, isWorld) {
        const strip = $('#records-stats-strip');
        if (!strip) return;

        const regionId = recordsFilter.region;
        const W = window.WcaCountries;
        // Country and continent names come from the WCA's own English list and
        // stay as published; only "World" is a plain word we translate.
        const regionName = (!regionId || regionId === 'world')
            ? i18nT('records.world', 'World')
            : (W ? W.name(regionId) : i18nT('records.world', 'World'));
        const iso2 = W ? W.iso2(regionId) : '';
        const regionIcon = iso2
            ? countryFlagImg(iso2, 26)
            : (isWorld ? '🌍' : '🌐');

        // Fastest single / average among the rendered rows (timed events only —
        // FMC counts moves and MBLD is a composite string).
        const timed = rendered.filter(r => r.rec && !(r.rec.single || {}).isMulti && !(r.rec.single || {}).isMoves);
        const best = (key) => {
            const vals = timed.map(r => r.rec[key]).filter(r => r && typeof r.time === 'number');
            if (!vals.length) return null;
            return vals.reduce((a, b) => (a.time <= b.time ? a : b));
        };
        const bestSingle = best('single');
        const bestAverage = best('average');
        const bestSingleEvent = bestSingle ? timed.find(r => r.rec.single === bestSingle) : null;
        const bestAvgEvent = bestAverage ? timed.find(r => r.rec.average === bestAverage) : null;

        const card = (icon, value, label) => `
            <div class="records-stat-card">
                <div class="records-stat-icon">${icon}</div>
                <div class="records-stat-info">
                    <span class="records-stat-value">${value}</span>
                    <span class="records-stat-label">${label}</span>
                </div>
            </div>`;

        strip.innerHTML = [
            card(regionIcon, esc(regionName), i18nT('records.stat.region', 'Region')),
            card('🧩', String(rendered.length), i18nT('records.stat.events', 'Events with records')),
            card('⚡', bestSingle ? `${formatRecordValue(bestSingle, false, bestSingleEvent.eventId)} <small>${esc(EVENT_NAMES[bestSingleEvent.eventId])}</small>` : '—',
                 i18nT('records.stat.fastestSingle', 'Fastest single')),
            card('📊', bestAverage ? `${formatRecordValue(bestAverage, true, bestAvgEvent.eventId)} <small>${esc(EVENT_NAMES[bestAvgEvent.eventId])}</small>` : '—',
                 i18nT('records.stat.fastestAverage', 'Fastest average')),
        ].join('');
    }



    async function fetchUpcomingCompetitions() {
        const listContainer = $('#upcoming-comps-list');
        if (!listContainer) return;

        listContainer.innerHTML = `<div class="upcoming-comps-loading"><div class="spinner"></div><span>${esc(i18nT('comps.loading', 'Loading upcoming competitions...'))}</span></div>`;

        try {
            const today = new Date().toISOString().split('T')[0];
            // The WCA `start` filter is on the competition's END date, so it
            // also returns events that are already under way (and ones that
            // began today). Ask for a bigger page and keep only the ones that
            // have not started yet, so "Upcoming" really means upcoming.
            const res = await fetch(`${WCA_API}/competitions?start=${today}&sort=start_date&per_page=75`);
            if (!res.ok) throw new Error('Failed to fetch');
            const all = await res.json();
            const comps = all
                .filter(c => c.start_date && c.start_date > today)
                .sort((a, b) => a.start_date.localeCompare(b.start_date))
                .slice(0, 20);

            if (comps.length === 0) {
                listContainer.innerHTML = `<div class="upcoming-comps-empty">${esc(i18nT('comps.none', 'No upcoming competitions found.'))}</div>`;
                return;
            }

            listContainer.innerHTML = '';

            comps.forEach(comp => {
                const countryCode = comp.country_iso2 || '';
                const city = comp.city || 'Unknown';
                const limit = comp.competitor_limit || '—';
                const startDate = comp.start_date || '';
                const endDate = comp.end_date || '';
                const dateStr = startDate === endDate ? startDate : `${startDate} → ${endDate}`;
                const shortName = comp.short_name || comp.name || 'Competition';
                const compUrl = `https://www.worldcubeassociation.org/competitions/${comp.id}`;

                const card = document.createElement('a');
                card.className = 'upcoming-comp-item';
                card.href = compUrl;
                card.target = '_blank';
                card.rel = 'noopener noreferrer';
                card.innerHTML = `
                    <div class="upcoming-comp-info">
                        <span class="upcoming-comp-name">${shortName}</span>
                        <span class="upcoming-comp-meta">${countryFlagImg(countryCode, 14)} ${city} · 👥 ${limit}</span>
                    </div>
                    <span class="upcoming-comp-date">${dateStr}</span>
                `;
                listContainer.appendChild(card);
            });
            state.upcomingCompsFetched = true;
        } catch (err) {
            console.error('Error fetching upcoming competitions:', err);
            listContainer.innerHTML = `<div class="upcoming-comps-empty">${esc(i18nT('comps.loadFailed', 'Failed to load upcoming competitions.'))}</div>`;
        }
    }

    // `record` is the merged record the table row was built from, so the
    // expanded detail can never contradict the row above it.
    function toggleRecordDetail(eventId, rowEl, record) {
        // Close any existing detail row
        const existing = document.querySelector('.record-detail-row');
        const wasActive = existing && existing.dataset.event === eventId;

        if (existing) {
            existing.classList.add('closing');
            setTimeout(() => existing.remove(), 300);
            document.querySelectorAll('.records-row.active').forEach(r => r.classList.remove('active'));
        }

        if (wasActive) {
            activeRecordEvent = null;
            return;
        }

        activeRecordEvent = eventId;
        rowEl.classList.add('active');

        const rec = record
            || (fetchedWorldRecords && fetchedWorldRecords[eventId])
            || WORLD_RECORDS[eventId];
        if (!rec) return;

        const detailRow = document.createElement('tr');
        detailRow.className = 'record-detail-row';
        detailRow.dataset.event = eventId;

        // WR / CR / NR, matching the region the table is showing.
        const level = recordLevelLabel(recordsFilter.region);

        // Holder and competition only exist for world records; regional rows
        // carry the time alone.
        const detailMeta = (side) => {
            if (!side.holder || side.holder === '—') return '';
            const list = Array.isArray(side.holders) && side.holders.length
                ? side.holders
                : [{ name: side.holder, country: side.country, competition: side.competition }];
            return list.map(h => {
                let html = `
                    <div class="record-detail-holder">
                        <span class="record-detail-flag">${countryFlagImg(h.country, 28)}</span>
                        <span class="record-detail-name">${esc(h.name)}</span>
                    </div>`;
                if (h.competition) {
                    html += `
                    <div class="record-detail-comp">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        ${esc(h.competition)}
                    </div>`;
                }
                return html;
            }).join('');
        };

        // A record set in the last 90 days has a story on the news page.
        const newsLink = (side, kind) => {
            if (!side || !side.date) return '';
            const age = (Date.now() - Date.parse(`${side.date}T12:00:00Z`)) / 86400000;
            if (!(age <= 90)) return '';
            const W = window.WcaCountries;
            const region = W && W.fileKey ? W.fileKey(recordsFilter.region) : 'world';
            if (!region) return '';
            return `<a class="record-detail-news" href="#news/records/${esc(eventId)}/${kind}/${esc(region)}">${esc(i18nT('records.newsLink', 'Read the news about this record'))} &rarr;</a>`;
        };

        let singleCard = '';
        if (rec.single) {
            let timeDisplay;
            if (rec.single.isMulti) timeDisplay = rec.single.time;
            else if (rec.single.isMoves) timeDisplay = `${rec.single.time} ${i18nT('analysis.moves', 'moves')}`;
            else timeDisplay = formatTime(rec.single.time);

            singleCard = `
                <div class="record-detail-card record-detail-single">
                    <div class="record-detail-badge">${level} SINGLE</div>
                    <div class="record-detail-time">${timeDisplay}</div>
                    ${detailMeta(rec.single)}
                    ${newsLink(rec.single, 'single')}
                </div>
            `;
        }

        let avgCard = '';
        if (rec.average) {
            let timeDisplay;
            if (rec.average.isMoves) timeDisplay = `${rec.average.time.toFixed(2)} ${i18nT('analysis.moves', 'moves')}`;
            else timeDisplay = formatTime(rec.average.time);

            avgCard = `
                <div class="record-detail-card record-detail-average">
                    <div class="record-detail-badge avg-badge">${level} AVERAGE</div>
                    <div class="record-detail-time">${timeDisplay}</div>
                    ${detailMeta(rec.average)}
                    ${newsLink(rec.average, 'average')}
                </div>
            `;
        }

        // Comparison bar (only for timed events with both records)
        let comparisonBar = '';
        if (rec.single && rec.average && !rec.single.isMulti && !rec.single.isMoves) {
            const ratio = Math.min((rec.single.time / rec.average.time) * 100, 100);
            comparisonBar = `
                <div class="record-comparison">
                    <div class="comparison-label">Single vs Average</div>
                    <div class="comparison-bar-wrap">
                        <div class="comparison-bar-fill" style="width: ${ratio}%"></div>
                    </div>
                    <div class="comparison-values">
                        <span>${formatTime(rec.single.time)}</span>
                        <span class="comparison-diff">Δ ${formatTime(rec.average.time - rec.single.time)}</span>
                        <span>${formatTime(rec.average.time)}</span>
                    </div>
                </div>
            `;
        }

        detailRow.innerHTML = `
            <td colspan="6">
                <div class="record-detail-content">
                    <div class="record-detail-cards">
                        ${singleCard}
                        ${avgCard}
                    </div>
                    ${comparisonBar}
                </div>
            </td>
        `;

        rowEl.after(detailRow);
        // Force reflow for animation
        detailRow.offsetHeight;
        detailRow.classList.add('open');
    }

    function decodeMBLD(value) {
        return window.RecordFormat.decodeMBLD(value);
    }

    // ========== WCA PROFILE PAGE ==========
    // #stats/2023CARV02 is that competitor's page; #stats on its own is your
    // own. What it shows is kept apart from state.player*, the person the
    // Simulator and the battle chat use: looking at somebody is not being them.
    const WCA_ID_RE = /^\d{4}[A-Z]{4}\d{2}$/;
    const PAST_EVENT_NAMES = { '333ft': '3x3 With Feet', 'magic': 'Magic', 'mmagic': 'Master Magic', '333mbo': '3x3 Multi-BLD (old)' };
    const statsPage = {
        id: '',              // whose page it is, '' when nobody's
        seq: 0,
        searchSeq: 0,
        cache: new Map(),    // wcaId -> the WCA's answer
    };

    function ownWcaId() {
        return String((state.userProfile && state.userProfile.wca_id) || state.playerWcaId || '').toUpperCase();
    }

    function statsHash() {
        const own = ownWcaId();
        return own ? `#stats/${own}` : '#stats';
    }

    /** One of 'placeholder', 'content' or nothing, and a line of text above it. */
    function setStatsPage(part, message = '') {
        $('#stats-placeholder').style.display = part === 'placeholder' ? 'block' : 'none';
        $('#stats-content').style.display = part === 'content' ? 'block' : 'none';
        $('#stats-status').textContent = message;
    }

    // Logging out and unlinking belong to your own page only.
    function refreshStatsOwner() {
        const mine = String((state.userProfile && state.userProfile.wca_id) || '').toUpperCase();
        $('#logout-container').style.display = mine && mine === statsPage.id ? '' : 'none';
        $('#stats-mine').style.display = mine && mine !== statsPage.id ? '' : 'none';
        $('#stats-mine').href = `#stats/${mine}`;
        // The sign-in can finish after the page opened on nobody.
        if (mine && state.currentView === 'statistics' && !statsPage.id) showStatsProfile();
    }

    async function showStatsProfile(wanted = '') {
        const id = (wanted || ownWcaId()).trim().toUpperCase();
        const seq = ++statsPage.seq;
        statsPage.searchSeq++;
        statsPage.id = id;
        $('#stats-results').innerHTML = '';
        refreshStatsOwner();
        if (!id) { setStatsPage('placeholder'); return; }
        if (!WCA_ID_RE.test(id)) { setStatsPage('', i18nT('sor.notFound', 'No WCA competitor with that ID.')); return; }
        if (window.location.hash !== `#stats/${id}`) history.replaceState(null, '', `#stats/${id}`);

        let data = statsPage.cache.get(id);
        if (!data) {
            setStatsPage('', i18nT('stats.loading', 'Loading profile…'));
            let missing = false;
            try {
                const res = await fetch(`${WCA_API}/persons/${id}`);
                missing = res.status === 404;
                if (res.ok) data = await res.json();
            } catch (e) { /* said below */ }
            if (data) statsPage.cache.set(id, data);
            if (seq !== statsPage.seq) return;   // somebody else was asked for meanwhile
            if (!data) {
                setStatsPage('', missing
                    ? i18nT('sor.notFound', 'No WCA competitor with that ID.')
                    : i18nT('stats.loadFailed', 'The WCA did not answer. Try again in a moment.'));
                return;
            }
        }
        renderStatsProfile(data);
    }

    /** A WCA ID opens that page; a name is searched in the whole WCA database. */
    async function searchStatsPeople(raw) {
        const query = String(raw || '').trim();
        if (!query) return;
        const open = (id) => {
            if (window.location.hash === `#stats/${id}`) showStatsProfile(id);
            else window.location.hash = `#stats/${id}`;
        };
        if (WCA_ID_RE.test(query.toUpperCase())) { open(query.toUpperCase()); return; }

        const seq = ++statsPage.searchSeq;
        const status = $('#stats-status');
        $('#stats-results').innerHTML = '';
        status.textContent = i18nT('stats.searching', 'Searching…');
        let people = null;
        try {
            const res = await fetch(`${WCA_API}/search/users?q=${encodeURIComponent(query)}&persons_table=true`);
            if (res.ok) people = ((await res.json()).result || []).filter(p => WCA_ID_RE.test(p.wca_id));
        } catch (e) { /* said below */ }
        if (seq !== statsPage.searchSeq) return;
        if (!people) { status.textContent = i18nT('stats.loadFailed', 'The WCA did not answer. Try again in a moment.'); return; }
        if (!people.length) { status.textContent = i18nT('stats.nobody', 'No competitor found with that name.'); return; }
        status.textContent = '';
        if (people.length === 1) { open(people[0].wca_id); return; }
        $('#stats-results').innerHTML = people.map(p => `
            <li><a href="#stats/${p.wca_id}">${countryFlagImg(p.country_iso2)}<span>${esc(p.name)}</span><small>${p.wca_id}</small></a></li>`).join('');
    }

    /** The multi-blind of before 2009: 1SSAATTTTT, solved = 99 - SS. */
    function decodeOldMulti(value) {
        const s = String(value);
        return `${99 - Number(s.slice(1, 3))}/${Number(s.slice(3, 5))}`;
    }

    function renderStatsProfile(data) {
        setStatsPage('content');
        if ($('#stats-name')) $('#stats-name').textContent = data.person.name;
        if ($('#stats-country')) $('#stats-country').textContent = data.person.country ? data.person.country.name : 'N/A';
        if ($('#stat-comps-count')) $('#stat-comps-count').textContent = data.competition_count;
        if ($('#stat-gold')) $('#stat-gold').textContent = data.medals.gold;
        if ($('#stat-silver')) $('#stat-silver').textContent = data.medals.silver;
        if ($('#stat-bronze')) $('#stat-bronze').textContent = data.medals.bronze;
        if ($('#stats-wcaid')) $('#stats-wcaid').textContent = data.person.wca_id;

        const genderMap = { 'm': 'Male', 'f': 'Female', 'o': 'Other' };
        if ($('#stats-gender-badge')) {
            if (data.person.gender && genderMap[data.person.gender]) {
                if ($('#stats-gender')) $('#stats-gender').textContent = genderMap[data.person.gender];
                $('#stats-gender-badge').style.display = 'inline-block';
            } else {
                $('#stats-gender-badge').style.display = 'none';
            }
        }

        const totalEvents = Object.keys(data.personal_records).length;
        const totalMedals = data.medals.gold + data.medals.silver + data.medals.bronze;
        if ($('#stats-total-events')) $('#stats-total-events').textContent = totalEvents;
        if ($('#stats-total-medals')) $('#stats-total-medals').textContent = totalMedals;

        // Populate PR Table
        const prBody = $('#stats-pr-body');
        if (prBody) {
            prBody.innerHTML = totalEvents ? '' : `<tr><td colspan="5" style="padding: 1.5rem;">${esc(i18nT('stats.noResults', 'No official results yet.'))}</td></tr>`;
            const prEvents = Object.keys(data.personal_records);
            // The WCA gives no national rank to somebody who changed country.
            const rank = n => (n ? `#${n}` : '—');
            const wcaOrderFull = [
                '333', '222', '444', '555', '666', '777',
                '333bf', '333fm', '333oh', 'clock', 'minx',
                'pyram', 'skewb', 'sq1', '444bf', '555bf', '333mbf'
            ];
            prEvents.sort((a, b) => {
                let idxA = wcaOrderFull.indexOf(a);
                let idxB = wcaOrderFull.indexOf(b);
                if (idxA === -1) idxA = 999;
                if (idxB === -1) idxB = 999;
                return idxA - idxB;
            });

            prEvents.forEach(eventId => {
                const pr = data.personal_records[eventId];
                const tr = document.createElement('tr');

                let singleStr = '—';
                let avgStr = '—';
                let worldRank = null;
                let nationalRank = null;

                if (pr.single) {
                    if (eventId === '333fm') singleStr = String(pr.single.best);
                    else if (eventId === '333mbo') singleStr = decodeOldMulti(pr.single.best);
                    else if (eventId === '333mbf') singleStr = decodeMBLD(pr.single.best);
                    else singleStr = formatTime(pr.single.best / 100);
                    worldRank = pr.single.world_rank;
                    nationalRank = pr.single.country_rank;
                }

                if (pr.average) {
                    if (eventId === '333fm') avgStr = (pr.average.best / 100).toFixed(2);
                    else avgStr = formatTime(pr.average.best / 100);
                    if (!pr.single || (pr.average.world_rank < pr.single.world_rank)) {
                        worldRank = pr.average.world_rank;
                        nationalRank = pr.average.country_rank;
                    }
                }

                tr.innerHTML = `
                    <td class="lb-name" style="font-weight: 600; text-align: center;">${EVENT_NAMES[eventId] || PAST_EVENT_NAMES[eventId] || esc(eventId)}</td>
                    <td class="lb-best" style="font-family: var(--font-mono); font-weight: 500; text-align: center;">${singleStr}</td>
                    <td class="lb-avg" style="font-family: var(--font-mono); font-weight: 500; text-align: center;">${avgStr}</td>
                    <td style="font-family: var(--font-mono); color: var(--clr-primary); font-weight: 600; text-align: center;">${rank(nationalRank)}</td>
                    <td style="font-family: var(--font-mono); color: var(--clr-primary); font-weight: 600; text-align: center;">${rank(worldRank)}</td>
                `;
                prBody.appendChild(tr);
            });
        }

        if ($('#stats-avatar')) {
            const avatar2 = data.person.avatar;
            if (avatar2 && !avatar2.is_default && avatar2.thumb_url) {
                $('#stats-avatar').removeAttribute('src');   // not the last person's face while this one loads
                $('#stats-avatar').src = avatar2.thumb_url;
                $('#stats-avatar').style.display = 'block';
            } else {
                $('#stats-avatar').style.display = 'none';
            }
        }
    }

    // ========== WCA API: PERSON LOOKUP ==========
    async function lookupWCAProfile(overrideWcaId = null, quiet = false) {
        const wcaId = (typeof overrideWcaId === 'string' ? overrideWcaId : ($('#wca-id') ? $('#wca-id').value : '')).trim().toUpperCase();
        if (!wcaId) { showToast(i18nT('toast.needWcaId', 'Please enter a WCA ID'), 'error'); return; }

        if (!quiet) {
            // Show loading
            if ($('#wca-info-display')) $('#wca-info-display').style.display = 'none';
            if ($('#wca-error-display')) $('#wca-error-display').style.display = 'none';
            if ($('#wca-loading')) $('#wca-loading').style.display = 'flex';
            if ($('#search-wca-btn')) $('#search-wca-btn').classList.add('loading');
        }

        try {
            const res = await fetch(`${WCA_API}/persons/${wcaId}`);
            if (!res.ok) throw new Error('Not found');
            const data = await res.json();

            state.playerData = data;
            state.playerWcaId = data.person.wca_id;
            state.playerName = data.person.name;
            statsPage.cache.set(state.playerWcaId, data);
            if (state.currentView === 'statistics' && statsPage.id === state.playerWcaId) renderStatsProfile(data);

            // Display info ALWAYS (so if user visits stats or setup page, it's populated)
            if ($('#wca-display-name')) $('#wca-display-name').textContent = data.person.name;
            if ($('#wca-display-country')) $('#wca-display-country').textContent = data.person.country ? data.person.country.name : 'N/A';
            if ($('#wca-display-medals')) $('#wca-display-medals').textContent = `🥇${data.medals.gold} 🥈${data.medals.silver} 🥉${data.medals.bronze}`;
            if ($('#wca-display-comps')) $('#wca-display-comps').textContent = `${data.competition_count} competitions`;

                // Avatar
                const avatar = data.person.avatar;
                if ($('#wca-avatar')) {
                    if (avatar && !avatar.is_default && avatar.thumb_url) {
                        $('#wca-avatar').src = avatar.thumb_url;
                        $('#wca-avatar').style.display = 'block';
                    } else {
                        $('#wca-avatar').style.display = 'none';
                    }
                }

                // Update PR display for selected event
                updatePRDisplay();

                if ($('#wca-info-display')) $('#wca-info-display').style.display = 'block';
                if ($('#wca-error-display')) $('#wca-error-display').style.display = 'none';
                
                if (!quiet) {
                    showToast(`✅ ${i18nT('toast.found', 'Found')}: ${data.person.name}`, 'success');
                }
            // End of removed if (!quiet) block

        } catch (err) {
            console.error('Error fetching WCA profile:', err);
            state.playerData = null;
            if (!quiet) {
                if ($('#wca-info-display')) $('#wca-info-display').style.display = 'none';
                if ($('#wca-error-display')) $('#wca-error-display').style.display = 'flex';
                if ($('#wca-error-text')) $('#wca-error-text').textContent = `WCA ID "${wcaId}" not found. Error: ${err.message}`;
            }
        } finally {
            if (!quiet) {
                if ($('#wca-loading')) $('#wca-loading').style.display = 'none';
                if ($('#search-wca-btn')) $('#search-wca-btn').classList.remove('loading');
            }
        }
    }

    // ========== WCA API: PAST COMPETITIONS LOOKUP ==========

    async function fetchPastCompetitions() {
        const wcaId = $('#past-comp-wca-id').value.trim().toUpperCase();
        if (!wcaId) { showToast(i18nT('toast.needWcaId', 'Please enter a WCA ID'), 'error'); return; }

        const loadingDiv = $('#past-comps-loading');
        const errorDiv = $('#past-comps-error');
        const resultsDiv = $('#past-comps-results');
        const errorText = $('#past-comps-error-text');
        const btn = $('#search-past-comps-btn');

        loadingDiv.style.display = 'flex';
        errorDiv.style.display = 'none';
        resultsDiv.style.display = 'none';
        btn.classList.add('loading');
        resultsDiv.innerHTML = '';

        try {
            // Check if person exists first to get a clean 404
            const personRes = await fetch(`${WCA_API}/persons/${wcaId}`);
            if (!personRes.ok) throw new Error(`WCA ID ${wcaId} not found.`);

            const resultsRes = await fetch(`${WCA_API}/persons/${wcaId}/results`);
            if (!resultsRes.ok) throw new Error('Could not fetch results.');

            const resultsData = await resultsRes.json();

            if (!resultsData || resultsData.length === 0) {
                resultsDiv.innerHTML = `<div class="comp-info-state">No competitions found for ${wcaId}.</div>`;
                resultsDiv.style.display = 'block';
                return;
            }

            // Extract unique competition IDs in chronological order (WCA API natural order)
            const uniqueComps = new Set();
            resultsData.forEach(r => uniqueComps.add(r.competition_id));

            // Reverse to get latest to oldest
            const compsList = Array.from(uniqueComps).reverse();

            resultsDiv.innerHTML = `<div class="upcoming-comps-title" style="margin-bottom: var(--space-sm); text-align: left;">Past Competitions (${compsList.length})</div>`;

            const compListContainer = document.createElement('div');
            compListContainer.style.display = 'flex';
            compListContainer.style.flexDirection = 'column';
            compListContainer.style.gap = '8px';
            compListContainer.style.textAlign = 'left';

            compsList.forEach(compId => {
                const link = document.createElement('a');
                link.href = `https://www.worldcubeassociation.org/competitions/${compId}`;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.className = "upcoming-comp-item";
                link.style.textDecoration = 'none';
                link.innerHTML = `
                    <div style="flex: 1;">
                        <div class="upcoming-comp-name">${compId}</div>
                        <div class="upcoming-comp-date">${esc(i18nT('comps.viewOnWca', 'View on WCA →'))}</div>
                    </div>
                `;
                compListContainer.appendChild(link);
            });

            resultsDiv.appendChild(compListContainer);
            resultsDiv.style.display = 'block';

        } catch (err) {
            console.error('Error fetching past competitions:', err);
            errorText.textContent = err.message;
            errorDiv.style.display = 'flex';
        } finally {
            loadingDiv.style.display = 'none';
            btn.classList.remove('loading');
        }
    }

    // Fetch upcoming competitions a particular WCA ID is REGISTERED for.
    // Uses the /users/{wcaId}?upcoming_competitions=true endpoint (inspired by
    // upcomingcomps.netlify.app) - a single API call returns the user's profile
    // plus an array of upcoming competitions they're registered for. This is
    // dramatically simpler/faster than the previous WCIF scan approach.
    // Note: returns 404 for WCA IDs without a WCA account (rare; all modern
    // registrations require an account).
    async function fetchUpcomingCompetitionsForWCA() {
        // Guard against Enter-key double-fire while a request is in flight.
        const btnGuard = $('#search-upcoming-comps-btn');
        if (!btnGuard || btnGuard.disabled) return;

        const wcaId = $('#upcoming-comp-wca-id').value.trim().toUpperCase();
        if (!wcaId) { showToast(i18nT('toast.needWcaId', 'Please enter a WCA ID'), 'error'); return; }

        const loadingDiv = $('#upcoming-comps-search-loading');
        const errorDiv   = $('#upcoming-comps-search-error');
        const resultsDiv = $('#upcoming-comps-search-results');
        const errorText  = $('#upcoming-comps-search-error-text');
        const btn        = btnGuard;

        loadingDiv.style.display = 'flex';
        errorDiv.style.display   = 'none';
        resultsDiv.style.display = 'none';
        btn.classList.add('loading');
        btn.disabled = true;
        resultsDiv.innerHTML = '';

        try {
            // Single API call: returns user profile + upcoming_competitions + ongoing_competitions.
            // Inspired by upcomingcomps.netlify.app (open source).
            const res = await fetch(
                `${WCA_API}/users/${wcaId}?upcoming_competitions=true&ongoing_competitions=true`
            );
            if (res.status === 404) {
                // 404 means the WCA ID has no WCA account (all modern registrations
                // require one, so this is rare - mostly affects very old competitors).
                throw new Error(`No WCA account linked to ${wcaId}. Upcoming registrations are only available for competitors with a WCA account.`);
            }
            if (!res.ok) {
                throw new Error(`Could not fetch registrations (HTTP ${res.status}).`);
            }

            const data = await res.json();
            const upcoming = Array.isArray(data.upcoming_competitions)
                ? data.upcoming_competitions
                : [];

            if (upcoming.length === 0) {
                resultsDiv.innerHTML = `<div class="comp-info-state">No upcoming registrations found for ${wcaId}.</div>`;
                resultsDiv.style.display = 'block';
                return;
            }

            // Filter out cancelled comps (cancelled_at != null) - a cancelled
            // comp isn't something the user is meaningfully registered to.
            // Then sort by start_date ascending (lex YYYY-MM-DD = chronological).
            // The API may already do the sort, but be defensive.
            const sortedUpcoming = upcoming
                .filter(c => c && c.start_date && !c.cancelled_at)
                .sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''));

            if (sortedUpcoming.length === 0) {
                resultsDiv.innerHTML = `<div class="comp-info-state">No upcoming registrations found for ${wcaId}.</div>`;
                resultsDiv.style.display = 'block';
                return;
            }

            // Render
            resultsDiv.innerHTML = `<div class="upcoming-comps-title" style="margin-bottom: var(--space-sm); text-align: left; font-weight: 700;">Upcoming Registrations for ${wcaId} (${sortedUpcoming.length})</div>`;

            const compListContainer = document.createElement('div');
            compListContainer.style.display = 'flex';
            compListContainer.style.flexDirection = 'column';
            compListContainer.style.gap = '8px';
            compListContainer.style.textAlign = 'left';

            sortedUpcoming.forEach(c => {
                const countryCode = c.country_iso2 || '';
                const city        = c.city || 'Unknown';
                const startDate   = c.start_date || '';
                const endDate     = c.end_date || '';
                const dateStr     = startDate === endDate ? startDate : `${startDate} \u2192 ${endDate}`;
                const shortName   = c.short_name || c.name || c.id || 'Competition';
                const compUrl     = `https://www.worldcubeassociation.org/competitions/${c.id}`;
                const eventsStr   = (Array.isArray(c.event_ids) ? c.event_ids : [])
                    .map(e => EVENT_NAMES[e] || e)
                    .join(', ') || '\u2014';

                const card = document.createElement('a');
                card.className = 'upcoming-comp-item';
                card.href      = compUrl;
                card.target    = '_blank';
                card.rel       = 'noopener noreferrer';
                card.innerHTML = `
                    <div class="upcoming-comp-info">
                        <span class="upcoming-comp-name">${shortName}</span>
                        <span class="upcoming-comp-meta">${countryFlagImg(countryCode, 14)} ${city}</span>
                        <span class="upcoming-comp-meta" style="font-size: 0.75rem; opacity: 0.85; margin-top: 2px;"><strong style="opacity: 0.7;">Events:</strong> ${eventsStr}</span>
                    </div>
                    <span class="upcoming-comp-date">${dateStr}</span>
                `;
                compListContainer.appendChild(card);
            });

            resultsDiv.appendChild(compListContainer);
            resultsDiv.style.display = 'block';

        } catch (err) {
            console.error('Error fetching upcoming registrations:', err);
            errorText.textContent = err.message;
            errorDiv.style.display = 'flex';
        } finally {
            loadingDiv.style.display = 'none';
            btn.classList.remove('loading');
            btn.disabled = false;
        }
    }

    function updatePRDisplay() {
        if (!state.playerData) return;

        const currentEvent = state.event;
        const prs = state.playerData.personal_records;
        const eventPR = prs[currentEvent];

        // Set playerAvg to a realistic CURRENT average, not just the all-time PR.
        // PR avg is the best ever — current performance is typically ~10-20% slower.
        // For events without an official average (BLD, FMC, MBLD), use single * 1.1 as proxy.
        if (eventPR) {
            let baseAvg = null;
            if (eventPR.average) {
                baseAvg = eventPR.average.best / 100;
            } else if (eventPR.single) {
                baseAvg = eventPR.single.best / 100 * 1.1;
            }
            if (baseAvg !== null) {
                // Apply a small realistic buffer: current performance is slightly above PR
                state.playerAvg = baseAvg * 1.12;
                state.playerPRAvg = baseAvg;      // store the actual PR for display
                state.playerPRSingle = eventPR.single ? eventPR.single.best / 100 : null;
            }
        } else {
            state.playerAvg = 15; // default fallback
            state.playerPRAvg = null;
            state.playerPRSingle = null;
        }

        const prTableBody = $('#pr-table-body');
        if (!prTableBody) return;

        // Show ONLY the personal records for the currently selected event
        const allEvents = Object.keys(prs).filter(evt => evt === currentEvent);

        if (allEvents.length === 0) {
            prTableBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:15px; color:var(--clr-text-muted);">${esc(i18nT('stats.noResults', 'No official results yet.'))}</td></tr>`;
        } else {
            prTableBody.innerHTML = allEvents.map(evt => {
                const rec = prs[evt];
                const s = rec.single;
                const a = rec.average;

                let sTime, aTime;
                if (evt === '333fm') {
                    sTime = s ? String(s.best) : '—';
                    aTime = a ? (a.best / 100).toFixed(2) : '—';
                } else if (evt === '333mbf') {
                    sTime = s ? decodeMBLD(s.best) : '—';
                    aTime = '—';
                } else {
                    sTime = s ? formatTime(s.best / 100) : '—';
                    aTime = a ? formatTime(a.best / 100) : '—';
                }

                const sNR = s ? s.country_rank : '—';
                const aNR = a ? a.country_rank : '—';
                const sWR = s ? s.world_rank : '—';
                const aWR = a ? a.world_rank : '—';

                // Pick the best rank to show (use average's rank if available, else single)
                const dispNR = (aNR !== '—') ? aNR : sNR;
                const dispWR = (aWR !== '—') ? aWR : sWR;

                const isCurrent = evt === currentEvent;
                const activeStyle = isCurrent ? 'background: var(--clr-primary-glow);' : '';

                return `
                    <tr class="records-row" style="${activeStyle}">
                        <td class="rec-event-name">${EVENT_NAMES[evt] || evt}</td>
                        <td class="rec-time rec-single" style="text-align: center;">${sTime}</td>
                        <td class="rec-time" style="text-align: center;">${aTime}</td>
                        <td style="font-size: 0.8rem; color: var(--clr-primary); font-weight: 600; text-align: center;">${dispNR !== '—' ? '#' + dispNR : '—'}</td>
                        <td style="font-size: 0.8rem; color: var(--clr-primary); font-weight: 600; text-align: center;">${dispWR !== '—' ? '#' + dispWR : '—'}</td>
                    </tr>
                `;
            }).join('');
        }

        $('#pr-display').style.display = 'block';
    }

    function updateEventFormatHint() {
        const event = state.event || document.querySelector('input[name="event"]:checked')?.value || '333';
        const isMo3 = MEAN_OF_3_EVENTS.includes(event);
        state.numSolves = isMo3 ? 3 : 5;
        const hint = $('#event-format-hint');
        if (hint) {
            hint.textContent = isMo3 ? i18nT('timer.meanOf3', 'Mean of 3') : i18nT('setup.ao5', 'Average of 5');
        }
    }

    // ========== FROM COMPETITION DAY (tr-comp.js) ==========
    /** The competition kept on this device by Competition day, or null. */
    function savedCompDay() {
        const day = window.TR ? window.TR.load('compday', null) : null;
        return day && day.id ? day : null;
    }

    /** The shortcut to it in the setup form. */
    function renderSavedComp() {
        const day = savedCompDay();
        $('#saved-comp').hidden = !day;
        $('#saved-comp-name').textContent = day ? day.name : '';
    }

    /**
     * Opens the Simulator with a competition and a WCA ID filled in and looked
     * up. Starting is left to the visitor, and a simulation under way is only
     * dropped if they say so.
     */
    function prepareSimulation(compId, wcaId) {
        if (isSimulationActive()) {
            if (!window.confirm(i18nT('sim.confirmReplace', 'You are in the middle of a simulation. Drop it and prepare this competition? Its times will be lost.'))) return;
            state.scrambles = [];
            state.solves = [];
            state.currentSolve = 0;
            clearSimState();
        }
        $('#round-end-overlay').style.display = 'none';
        // Start must not find the previous competition or person while these load.
        state.compId = '';
        state.compName = '';
        state.wcifData = null;
        updateEventCompInfo();
        $('#comp-id').value = compId;
        if (state.currentView !== 'setup') {
            switchView('setup');
            window.scrollTo({ top: 0 });
        }
        lookupCompetition();
        if (wcaId) {
            state.playerData = null;
            $('#wca-id').value = wcaId;
            lookupWCAProfile();
        }
    }
    window.Simulator = { prepare: prepareSimulation };

    // ========== SETUP ==========
    async function handleSetupSubmit(e) {
        e.preventDefault();

        // Validate WCA ID was looked up
        if (!state.playerData) {
            const wcaInput = $('#wca-id').value.trim();
            if (wcaInput) {
                await lookupWCAProfile();
                if (!state.playerData) return;
            } else if (state.userProfile && state.userProfile.wca_id) {
                // User is logged in via WCA OAuth — use their WCA ID automatically
                await lookupWCAProfile(state.userProfile.wca_id, true);
                if (!state.playerData) {
                    showToast('⚠️ ' + i18nT('toast.profileFailed', 'Could not load your WCA profile. Please try again.'), 'error');
                    return;
                }
            } else {
                showToast('⚠️ ' + i18nT('toast.lookupFirst', 'Please enter or look up a WCA ID first'), 'error');
                return;
            }
        }
        
        // Also lookup competition if entered but not searched
        if (!state.wcifData) {
            const compInput = $('#comp-id').value.trim();
            if (compInput) {
                await lookupCompetition();
            }
        }

        // Collect config
        state.event = document.querySelector('input[name="event"]:checked').value;

        // Validate registration if comp is loaded
        if (state.compId && state.wcifData) {
            const isRegistered = (state.wcifData.persons || []).some(p =>
                p.wcaId === state.playerWcaId &&
                p.registration && p.registration.status === 'accepted' &&
                p.registration.eventIds && p.registration.eventIds.includes(state.event)
            );
            if (!isRegistered) {
                showToast('⚠️ ' + i18nT('toast.notRegistered', 'You are not registered for {event} at this competition!').replace('{event}', EVENT_NAMES[state.event] || state.event), 'error');
                return;
            }
        }
        // Clamp to a round that actually exists (the dropdown is already
        // limited, but guard against stale values).
        state.round = Math.min(parseInt($('#round-select').value, 10) || 1, state.numRounds || 4);
        state.goalTime = $('#goal-time').value ? parseFloat($('#goal-time').value) : null;
        state.soundEnabled = $('#sound-toggle').checked;
        state.liveMode = $('#live-mode-toggle')?.checked || false;
        // Spacebar Timer is now toggled inside the simulation, not here —
        // keep whatever the in-dashboard toggle last set (default off).

        // Determine numSolves from event
        state.numSolves = MEAN_OF_3_EVENTS.includes(state.event) ? 3 : 5;

        // Use competition name if available, otherwise use ID
        if (!state.compName && state.compId) {
            state.compName = state.compId;
        } else if (!state.compName) {
            state.compName = i18nT('sim.customComp', 'Custom Competition');
        }

        // Ensure we have a valid numCompetitors
        if (!state.numCompetitors || state.numCompetitors < 2) {
            state.numCompetitors = 30;
        }

        startSimulation();
    }

    // ========== SIMULATION ==========
    async function startSimulation() {
        state.currentSolve = 0;
        state.solves = [];
        state.selectedPenalty = 'none';

        // Generate official random-state scrambles for the whole round
        showToast(i18nT('toast.generatingScrambles', 'Generating official scrambles…'), 'info');
        state.scrambles = await generateScrambleSet(state.event, state.numSolves);

        // Generate competitors
        await generateCompetitors();

        // Update UI
        updateDashboardHeader();
        renderScorecardTemplate();
        updateScrambleDisplay();
        updateGoalTracker();
        renderLeaderboard();
        resetTimer();

        switchView('dashboard');
        showToast(`🏁 ${i18nT('toast.simStarted', 'Simulation started!')} ${EVENT_NAMES[state.event]} - ${getRoundName(state.round)}`, 'info');
        
        saveSimState();
    }

    // ========== SCRAMBLE GENERATION ==========
    // All scrambles come from the shared ScrambleEngine (scramble-engine.js):
    // official cubing.js random-state scrambles with local offline fallbacks.
    async function generateScramble(event) {
        if (window.ScrambleEngine) return window.ScrambleEngine.get(event);
        return 'R U R\' U\'';
    }

    async function generateScrambleSet(event, count) {
        const scrambles = [];
        // Generate sequentially: the scramble worker is single-threaded anyway,
        // and this keeps memory pressure low for big-cube events.
        for (let i = 0; i < count; i++) {
            scrambles.push(await generateScramble(event));
        }
        return scrambles;
    }

    // ========== COMPETITOR GENERATION ==========
    // Is the loaded competition in the past? (Historical-PR mode applies.)
    function isPastComp() {
        const d = state.compData && state.compData.start_date;
        if (!d) return false;
        // Compare date-only; a comp starting today or earlier counts as past.
        const today = new Date().toISOString().slice(0, 10);
        return d < today;
    }

    // Cache of a WCA ID's full results history (chronological, oldest first).
    const _resultsCache = new Map();
    async function fetchPersonResults(wcaId) {
        if (_resultsCache.has(wcaId)) return _resultsCache.get(wcaId);
        const p = fetch(`${WCA_API}/persons/${wcaId}/results`)
            .then(r => r.ok ? r.json() : [])
            .catch(() => []);
        _resultsCache.set(wcaId, p);
        return p;
    }

    // A competitor's PR (single & average, in seconds) ENTERING a given
    // competition. Because /persons/{id}/results is ordered oldest→newest,
    // everything before the target competition's first appearance is
    // "before the comp". Returns null fields if unknown.
    async function historicalPRForCompetitor(wcaId, compId, eventId) {
        const results = await fetchPersonResults(wcaId);
        if (!Array.isArray(results) || results.length === 0) return { single: null, average: null };
        const cutIdx = results.findIndex(r => r.competition_id === compId);
        // If they have no result at this comp (registered DNS, or data gap),
        // fall back to their full history (best estimate we can make).
        const priorResults = cutIdx === -1 ? results : results.slice(0, cutIdx);
        let bestSingle = Infinity, bestAvg = Infinity;
        for (const r of priorResults) {
            if (r.event_id !== eventId) continue;
            if (typeof r.best === 'number' && r.best > 0) bestSingle = Math.min(bestSingle, r.best);
            if (typeof r.average === 'number' && r.average > 0) bestAvg = Math.min(bestAvg, r.average);
        }
        return {
            single: bestSingle === Infinity ? null : bestSingle / 100,
            average: bestAvg === Infinity ? null : bestAvg / 100
        };
    }

    // Run async tasks with a concurrency limit (be gentle with the WCA API).
    async function mapWithConcurrency(items, limit, worker) {
        const out = new Array(items.length);
        let i = 0;
        async function run() {
            while (i < items.length) {
                const idx = i++;
                out[idx] = await worker(items[idx], idx);
            }
        }
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
        return out;
    }

    async function generateCompetitors() {
        state.competitors = [];
        state.fieldIsSimulated = false;

        let wcifCompetitors = [];
        if (state.wcifData && state.wcifData.persons) {
            wcifCompetitors = state.wcifData.persons.filter(p =>
                p.registration && p.registration.status === 'accepted' &&
                p.registration.eventIds && p.registration.eventIds.includes(state.event) &&
                p.wcaId !== state.playerWcaId
            );
        }

        if (wcifCompetitors.length > 0) {
            const toAdd = wcifCompetitors.slice(0, state.numCompetitors - 1);

            // For PAST competitions, replace current PRs with each
            // competitor's PR as it stood entering that competition.
            const historical = new Map();
            if (isPastComp()) {
                // Cap the number of live API lookups so a large past comp
                // doesn't fire 100+ requests / risk rate limits. Competitors
                // beyond the cap fall back to their current WCIF PRs.
                const MAX_HISTORICAL_FETCHES = 60;
                const withId = toAdd.filter(p => p.wcaId).slice(0, MAX_HISTORICAL_FETCHES);
                if (withId.length) {
                    showToast(i18nT('toast.fetchingPrs', 'Fetching historical PRs ({n})…').replace('{n}', withId.length), 'info');
                    await mapWithConcurrency(withId, 8, async (p) => {
                        try {
                            const pr = await historicalPRForCompetitor(p.wcaId, state.compId, state.event);
                            historical.set(p.wcaId, pr);
                        } catch (e) { /* fall back to current PR below */ }
                    });
                }
            }

            for (const p of toAdd) {
                let prAvg = null;
                let prSingle = null;

                const hist = p.wcaId ? historical.get(p.wcaId) : null;
                if (hist && (hist.single !== null || hist.average !== null)) {
                    prAvg = hist.average;
                    prSingle = hist.single;
                } else if (p.personalBests) {
                    const avgObj = p.personalBests.find(pb => pb.eventId === state.event && pb.type === 'average');
                    const singleObj = p.personalBests.find(pb => pb.eventId === state.event && pb.type === 'single');
                    if (avgObj) prAvg = avgObj.best / 100;
                    if (singleObj) prSingle = singleObj.best / 100;
                }

                let compAvg = prAvg || (prSingle ? prSingle * 1.2 : state.playerAvg + (Math.random() * 5));
                compAvg = Math.max(compAvg, 0.5);

                // Don't generate solves yet — they are added progressively
                state.competitors.push({
                    name: p.name,
                    wcaId: p.wcaId || null,
                    country: p.countryIso2 || '',
                    prSingle: prSingle,
                    prAvg: prAvg,
                    avg: compAvg,
                    solves: [],
                    best: Infinity,
                    average: Infinity,
                    status: 'waiting',
                    statusUntil: Date.now() + Math.random() * ATTEMPT_GAP_MAX
                });
            }

            state.numCompetitors = state.competitors.length + 1;
        } else {
            // No WCIF registrations for this event, so the field is invented.
            // It is labelled as such rather than dressed up with names.
            state.fieldIsSimulated = true;
            for (let i = 0; i < state.numCompetitors - 1; i++) {
                const name = i18nT('sim.competitorN', 'Competitor {n}').replace('{n}', i + 1);

                const spread = state.playerAvg * 0.6;
                const compAvg = state.playerAvg + (Math.random() * spread * 2 - spread);
                const clampedAvg = Math.max(compAvg, state.playerAvg * 0.3);

                // Don't generate solves yet — they are added progressively
                state.competitors.push({
                    name,
                    simulated: true,
                    wcaId: null,
                    country: '',
                    prSingle: null,
                    prAvg: clampedAvg,
                    avg: clampedAvg,
                    solves: [],
                    best: Infinity,
                    average: Infinity,
                    status: 'waiting',
                    statusUntil: Date.now() + Math.random() * ATTEMPT_GAP_MAX
                });
            }
        }
    }

    // Update the real-time simulation state for competitors
    let _lastSimRender = 0;
    function updateRealTimeSimulation() {
        if (!state.competitors || state.competitors.length === 0) return;
        if (document.hidden) return;
        // Throttle DOM renders to every 1s to reduce lag
        const nowTs = Date.now();
        const shouldRender = nowTs - _lastSimRender > 1000;

        const now = Date.now();
        let changed = false;

        state.competitors.forEach(comp => {
            if (comp.status === 'finished') return;

            if (now >= comp.statusUntil) {
                if (comp.status === 'waiting') {
                    comp.status = 'solving';
                    comp.nextSolveTime = drawSolveTime(comp);

                    comp.statusUntil = now + (comp.nextSolveTime * 1000);
                    changed = true;
                } else if (comp.status === 'solving') {
                    addCompetitorSolve(comp);

                    comp.best = getCompBest(comp.solves);
                    comp.average = comp.solves.length === state.numSolves ? calculateAverage(comp.solves) : Infinity;

                    if (comp.solves.length >= state.numSolves) {
                        comp.status = 'finished';
                    } else {
                        comp.status = 'waiting';
                        comp.statusUntil = now + attemptGap();
                    }
                    changed = true;
                }
            }
        });

        if (changed && shouldRender) {
            _lastSimRender = nowTs;
            renderLeaderboard();
        }
    }

    /** The competitors only solve while this runs: on the dashboard, with a round under way. */
    function startCompetitorClock() {
        if (state.rtInterval) clearInterval(state.rtInterval);
        state.rtInterval = setInterval(updateRealTimeSimulation, 500);
    }

    function drawSolveTime(comp) {
        const solveVariation = comp.avg * (EVENT_VARIATION[state.event] || 0.12);
        return Math.max(0.5, comp.avg + (Math.random() * solveVariation * 2 - solveVariation));
    }

    // Ends the solve a competitor has under way, or a new one if there is none.
    function addCompetitorSolve(comp) {
        const isDNF = Math.random() < 0.03;
        const isPlus2 = !isDNF && Math.random() < 0.05;
        const time = comp.nextSolveTime || drawSolveTime(comp);
        comp.nextSolveTime = null;

        comp.solves.push({
            time: Math.round(time * 100) / 100,
            penalty: isDNF ? 'dnf' : (isPlus2 ? '+2' : 'none'),
            result: isDNF ? Infinity : (isPlus2 ? Math.round((time + 2) * 100) / 100 : Math.round(time * 100) / 100)
        });
    }

    // The player can be done minutes before the rest of the field. The round
    // is ranked by averages, so everybody does the attempts they still have
    // left; without them they would all count as DNF, behind the player.
    function finishCompetitors() {
        state.competitors.forEach(comp => {
            while (comp.solves.length < state.numSolves) addCompetitorSolve(comp);
            comp.best = getCompBest(comp.solves);
            comp.average = calculateAverage(comp.solves);
            comp.status = 'finished';
        });
    }

    function getCompBest(solves) {
        const valid = solves.filter(s => s.penalty !== 'dnf');
        if (valid.length === 0) return Infinity;
        return Math.min(...valid.map(s => s.result));
    }

    function calculateAverage(solves) {
        if (solves.length === 3) {
            const dnfCount = solves.filter(s => s.penalty === 'dnf').length;
            if (dnfCount > 0) return Infinity;
            const sum = solves.reduce((a, s) => a + s.result, 0);
            return Math.round((sum / 3) * 100) / 100;
        }

        if (solves.length === 5) {
            const dnfCount = solves.filter(s => s.penalty === 'dnf').length;
            if (dnfCount >= 2) return Infinity;
            const results = solves.map(s => s.penalty === 'dnf' ? Infinity : s.result);
            const sorted = [...results].sort((a, b) => a - b);
            const middle = sorted.slice(1, -1);
            const sum = middle.reduce((a, b) => a + b, 0);
            return Math.round((sum / 3) * 100) / 100;
        }

        return Infinity;
    }

    // ========== MANUAL TIMER STATE ==========
    function resetTimer() {
        cancelAnimationFrame(state.timerRaf || 0);
        state.spaceHeld = false;
        const input = $('#manual-time-input');
        const spaceTimer = $('#sim-space-timer');
        const hint = $('#timer-hint');
        const title = $('#timer-card-title');
        const statusEl = $('#timer-status');
        // Keep the in-dashboard toggle in sync with the active mode.
        const spaceToggle = $('#dash-spacebar-toggle');
        if (spaceToggle) spaceToggle.checked = !!state.spacebarTimer;

        if (state.spacebarTimer) {
            // Spacebar timing mode: hide the text input, show the live timer.
            state.timerState = 'idle';
            state.timerValue = 0;
            if (input) input.style.display = 'none';
            if (spaceTimer) {
                spaceTimer.style.display = 'block';
                spaceTimer.textContent = '0.00';
                spaceTimer.className = 'sim-space-timer';
            }
            if (hint) hint.textContent = i18nT('sim.spaceHint', 'Hold Space (or tap) to start · tap again to stop');
            if (title) title.textContent = '⏱️ ' + i18nT('nav.timer', 'Timer');
            if (statusEl) { statusEl.textContent = i18nT('timer.phase.ready', 'READY'); statusEl.className = 'timer-status ready'; }
        } else {
            // Manual entry mode (original behavior).
            state.timerState = 'stopped';
            if (input) {
                input.style.display = '';
                input.readOnly = false;
                input.value = '';
                setTimeout(() => input.focus(), 50);
            }
            if (spaceTimer) spaceTimer.style.display = 'none';
            if (hint) hint.textContent = i18nT('dash.typeHint', 'Type numbers (e.g. 954 for 9.54s) and press Enter');
            if (title) title.textContent = i18nT('dash.enterTime', '⌨️ Enter Time');
            if (statusEl) { statusEl.textContent = i18nT('dash.input', 'INPUT'); statusEl.className = 'timer-status ready'; }
        }
        $('#submit-solve-btn').disabled = false;
        selectPenalty('none');
    }

    // ========== SPACEBAR TIMER (simulation) ==========
    function simTimerReady() {
        if (state.timerState !== 'idle') return;
        state.timerState = 'ready';
        const t = $('#sim-space-timer');
        if (t) { t.textContent = '0.00'; t.className = 'sim-space-timer is-ready'; }
        const s = $('#timer-status');
        if (s) { s.textContent = i18nT('sim.release', 'RELEASE'); s.className = 'timer-status ready'; }
    }

    function simTimerStart() {
        state.timerState = 'running';
        state.timerStart = performance.now();
        const t = $('#sim-space-timer');
        if (t) t.className = 'sim-space-timer is-running';
        const s = $('#timer-status');
        if (s) { s.textContent = i18nT('sim.solving', 'SOLVING'); s.className = 'timer-status running'; }
        const tick = () => {
            if (state.timerState !== 'running') return;
            const elapsed = (performance.now() - state.timerStart) / 1000;
            if (t) t.textContent = elapsed.toFixed(2);
            state.timerRaf = requestAnimationFrame(tick);
        };
        state.timerRaf = requestAnimationFrame(tick);
    }

    function simTimerStop() {
        cancelAnimationFrame(state.timerRaf || 0);
        const elapsed = (performance.now() - state.timerStart) / 1000;
        state.timerValue = Math.round(elapsed * 100) / 100;
        state.timerState = 'stopped';
        const t = $('#sim-space-timer');
        if (t) { t.textContent = state.timerValue.toFixed(2); t.className = 'sim-space-timer is-stopped'; }
        // Mirror into the manual input so submitSolve() reads it unchanged.
        const input = $('#manual-time-input');
        if (input) input.value = state.timerValue.toFixed(2);
        const hint = $('#timer-hint');
        if (hint) hint.textContent = i18nT('sim.submitHint', 'Space to submit · or set +2 / DNF first');
        const s = $('#timer-status');
        if (s) { s.textContent = i18nT('sim.stopped', 'STOPPED'); s.className = 'timer-status ready'; }
        if (state.soundEnabled) playBeep(660, 60);
    }

    // Space handling for the simulation dashboard timer.
    function simSpaceDown(e) {
        if (!state.spacebarTimer) return;
        if (state.currentView !== 'dashboard') return;
        if (state.currentSolve >= state.numSolves) return;
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
        e.preventDefault();
        if (state.timerState === 'running') {
            simTimerStop();
        } else if (state.timerState === 'stopped') {
            // second press submits the recorded solve and advances
            submitSolve();
        } else if (state.timerState === 'idle' && !state.spaceHeld) {
            state.spaceHeld = true;
            simTimerReady();
        }
    }

    function simSpaceUp(e) {
        if (!state.spacebarTimer) return;
        if (state.currentView !== 'dashboard') return;
        e.preventDefault();
        if (state.timerState === 'ready') {
            simTimerStart();
        }
        state.spaceHeld = false;
    }

    // ========== PENALTIES ==========
    function selectPenalty(penalty) {
        state.selectedPenalty = penalty;
        $$('.penalty-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.penalty === penalty);
        });
    }

    // ========== SOLVE SUBMISSION ==========
    function submitSolve() {
        if (state.currentSolve >= state.numSolves) return;

        const val = $('#manual-time-input').value;
        const penalty = state.selectedPenalty;

        if (!val && penalty !== 'dnf') {
            showToast(i18nT('toast.invalidTime', 'Please enter a valid time'), 'error');
            return;
        }

        const time = parseFloat(val) || 0;
        let result;

        if (penalty === 'dnf') {
            result = Infinity;
        } else if (penalty === '+2') {
            result = Math.round((time + 2) * 100) / 100;
        } else {
            result = Math.round(time * 100) / 100;
        }

        state.solves.push({
            time: Math.round(time * 100) / 100,
            penalty, result,
            scramble: state.scrambles[state.currentSolve]
        });

        // Play submit sound
        if (state.soundEnabled) playBeep(880, 80);

        state.currentSolve++;


        updateScorecard();
        updateGoalTracker();
        updateDashboardBadges();
        saveSimState();

        if (state.currentSolve >= state.numSolves) {
            finishRound();
        } else {
            updateScrambleDisplay();
            resetTimer();

            if (state.liveMode) {
                showToast('⏳ ' + i18nT('toast.waitingNext', 'Waiting for next attempt...'), 'info');
                setTimeout(() => showToast('✅ ' + i18nT('toast.readyNext', 'Ready for next attempt!'), 'success'), 5000 + Math.random() * 10000);
            }
        }
    }

    // ========== UI UPDATES ==========
    function updateDashboardHeader() {
        $('#dash-comp-name').textContent = state.compName;
        $('#dash-event-badge').textContent = EVENT_NAMES[state.event];
        $('#dash-round-badge').textContent = getRoundName(state.round);
        updateDashboardBadges();
    }

    function updateDashboardBadges() {
        const current = Math.min(state.currentSolve + 1, state.numSolves);
        const solBadge = $('#dash-solve-badge');
        if (solBadge) solBadge.textContent = i18nT('sim.solveOf', 'Solve {i}/{n}').replace('{i}', current).replace('{n}', state.numSolves);
        const scName = $('#scorecard-name');
        if (scName) scName.textContent = state.playerName;
        const scEvent = $('#scorecard-event');
        if (scEvent) scEvent.textContent = `${EVENT_NAMES[state.event]} — ${getRoundName(state.round)}`;
    }

    function renderScorecardTemplate() {
        const tbody = $('#scorecard-body');
        if (!tbody) return;
        tbody.innerHTML = '';

        for (let i = 0; i < state.numSolves; i++) {
            const tr = document.createElement('tr');
            if (i === state.currentSolve) tr.classList.add('current-solve');
            // Only show scramble for current solve, hide future ones
            const scrambleText = (i === state.currentSolve && state.scrambles[i])
                ? truncateScramble(state.scrambles[i])
                : (i < state.currentSolve && state.scrambles[i])
                    ? truncateScramble(state.scrambles[i])
                    : `<span class="scramble-hidden">${esc(i18nT('sim.hidden', 'Hidden'))}</span>`;
            tr.innerHTML = `
                <td>${i + 1}</td>
                <td class="scramble-cell">${scrambleText}</td>
                <td>—</td>
                <td>—</td>
                <td>—</td>
            `;
            tbody.appendChild(tr);
        }

        const sb = $('#stat-best'); if (sb) sb.textContent = '—';
        const sw = $('#stat-worst'); if (sw) sw.textContent = '—';
        const sa = $('#stat-average'); if (sa) sa.textContent = '—';
    }

    function updateScorecard() {
        const tbody = $('#scorecard-body');
        const rows = tbody.querySelectorAll('tr');

        const validResults = state.solves.filter(s => s.penalty !== 'dnf').map(s => s.result);
        const bestResult = validResults.length > 0 ? Math.min(...validResults) : null;
        const worstResult = state.solves.length > 0 ?
            (state.solves.some(s => s.penalty === 'dnf') ? Infinity :
                (validResults.length > 0 ? Math.max(...validResults) : null)) : null;

        state.solves.forEach((solve, i) => {
            if (!rows[i]) return;
            rows[i].classList.remove('current-solve');
            rows[i].classList.add('completed');

            const cells = rows[i].querySelectorAll('td');
            cells[2].textContent = formatTime(solve.time);
            cells[3].textContent = solve.penalty === 'none' ? '' : solve.penalty.toUpperCase();
            cells[4].textContent = solve.penalty === 'dnf' ? 'DNF' : formatTime(solve.result);

            cells[4].classList.remove('best-time', 'worst-time');
            if (solve.result === bestResult && state.solves.length > 1) cells[4].classList.add('best-time');
            if ((solve.penalty === 'dnf' || solve.result === worstResult) && state.solves.length > 1) cells[4].classList.add('worst-time');
        });

        if (state.currentSolve < state.numSolves && rows[state.currentSolve]) {
            rows[state.currentSolve].classList.add('current-solve');
        }

        if (validResults.length > 0) $('#stat-best').textContent = formatTime(Math.min(...validResults));
        const allResults = state.solves.map(s => s.penalty === 'dnf' ? Infinity : s.result);
        if (allResults.length > 0) {
            if (state.solves.some(s => s.penalty === 'dnf')) {
                $('#stat-worst').textContent = 'DNF';
            } else {
                const finiteWorst = allResults.filter(r => r !== Infinity);
                if (finiteWorst.length > 0) $('#stat-worst').textContent = formatTime(Math.max(...finiteWorst));
            }
        }

        if (state.solves.length === state.numSolves) {
            const avg = calculateAverage(state.solves);
            $('#stat-average').textContent = avg === Infinity ? 'DNF' : formatTime(avg);
        }
    }

    function updateScrambleDisplay() {
        if (state.currentSolve >= state.numSolves) return;
        const scramble = state.scrambles[state.currentSolve];
        const scrambleEl = $('#scramble-text');
        scrambleEl.textContent = scramble;
        renderCubeNet(state.event);
        // Also refresh scorecard to reveal current scramble and hide future
        renderScorecardTemplate();
        // Re-apply completed solves to scorecard
        if (state.solves.length > 0) updateScorecard();
    }

    function renderCubeNet(event) {
        const container = $('#scramble-visual');
        container.innerHTML = '';

        const puzzleMap = {
            '333': '3x3x3',
            '222': '2x2x2',
            '444': '4x4x4',
            '555': '5x5x5',
            '666': '6x6x6',
            '777': '7x7x7',
            '333oh': '3x3x3',
            '333bf': '3x3x3',
            '333fm': '3x3x3',
            'pyram': 'pyraminx',
            'skewb': 'skewb',
            'sq1': 'square1',
            'minx': 'megaminx',
            'clock': 'clock'
        };

        const puzzleType = puzzleMap[event];
        if (!puzzleType) {
            const placeholder = document.createElement('div');
            placeholder.style.cssText = 'color: var(--clr-text-muted); font-size: 0.85rem; text-align: center;';
            placeholder.textContent = i18nT('sim.noPreview', 'Visual preview not available for {event}').replace('{event}', EVENT_NAMES[event] || event);
            container.appendChild(placeholder);
            return;
        }

        const scramble = state.scrambles[state.currentSolve];

        // Square-1: csTimer-style flat diagram instead of the 3D player.
        if (event === 'sq1' && window.Square1Drawer) {
            const holder = document.createElement('div');
            holder.style.cssText = 'width:100%;max-width:300px;height:150px;margin:0 auto;';
            window.Square1Drawer.render(holder, scramble || '');
            container.appendChild(holder);
            return;
        }

        const player = document.createElement('twisty-player');
        player.setAttribute('puzzle', puzzleType);
        player.setAttribute('experimental-setup-alg',
            window.ScrambleEngine ? window.ScrambleEngine.normalizeAlgFor(puzzleType, scramble) : scramble);
        // Square-1 has no 2D net in the renderer — 3D (with back view).
        if (window.ScrambleEngine) {
            window.ScrambleEngine.applyViz(player, puzzleType);
        } else {
            player.setAttribute('visualization', '2D');
        }
        player.setAttribute('background', 'none');
        player.setAttribute('control-panel', 'none');
        if (['222', '333', '444', '555', '666', '777', '333oh', '333bf', '333fm'].includes(event)) {
            player.setAttribute('color-scheme', '{"D": "#FFFFFF"}');
        }
        player.style.width = '100%';
        player.style.height = '150px';
        player.style.maxWidth = '300px';
        player.style.margin = '0 auto';

        container.appendChild(player);
    }

    function updateGoalTracker() {
        // goalTarget is the user-set goal, or if none, the actual PR avg (not the simulation estimate)
        const prAvgForDisplay = state.playerPRAvg || state.playerAvg;
        const goalTarget = state.goalTime || prAvgForDisplay;
        $('#goal-target-avg').textContent = formatTime(goalTarget);

        // Show PR average accurately (from playerPRAvg set in updatePRDisplay)
        if (state.playerData) {
            const eventPR = state.playerData.personal_records[state.event];
            if (eventPR && eventPR.average) {
                $('#goal-pr-avg').textContent = formatTime(eventPR.average.best / 100);
            } else if (eventPR && eventPR.single) {
                $('#goal-pr-avg').textContent = formatTime(eventPR.single.best / 100);
            } else {
                $('#goal-pr-avg').textContent = '—';
            }
        }

        if (state.solves.length === 0) {
            $('#goal-current-avg').textContent = '—';
            $('#goal-status').textContent = i18nT('dash.waiting', 'Waiting...');
            $('#goal-status').className = 'goal-val goal-status';
            updateGoalRing(0);
            return;
        }

        const validSolves = state.solves.filter(s => s.penalty !== 'dnf');
        if (validSolves.length === 0) {
            $('#goal-current-avg').textContent = 'DNF';
            $('#goal-status').textContent = i18nT('goal.allDnf', 'All DNF');
            $('#goal-status').className = 'goal-val goal-status behind';
            updateGoalRing(0);
            return;
        }

        const currentAvg = validSolves.reduce((sum, s) => sum + s.result, 0) / validSolves.length;
        $('#goal-current-avg').textContent = formatTime(currentAvg);

        const progress = Math.min(100, Math.max(0, (1 - (currentAvg - goalTarget) / goalTarget) * 100));
        updateGoalRing(Math.round(progress));

        if (currentAvg <= goalTarget) {
            $('#goal-status').textContent = '✅ ' + i18nT('goal.onTrack', 'On Track!');
            $('#goal-status').className = 'goal-val goal-status on-track';
        } else {
            const diff = (currentAvg - goalTarget).toFixed(2);
            $('#goal-status').textContent = i18nT('goal.behind', '+{n}s behind').replace('{n}', diff);
            $('#goal-status').className = 'goal-val goal-status behind';
        }
    }

    function updateGoalRing(pct) {
        const circumference = 2 * Math.PI * 52;
        const offset = circumference - (pct / 100) * circumference;
        const ring = $('#goal-ring-fill');
        ring.style.strokeDashoffset = offset;

        if (pct >= 80) ring.style.stroke = 'var(--clr-success)';
        else if (pct >= 50) ring.style.stroke = 'var(--clr-primary)';
        else if (pct >= 25) ring.style.stroke = 'var(--clr-warning)';
        else ring.style.stroke = 'var(--clr-danger)';

        $('#ring-pct').textContent = pct + '%';
    }

    function renderLeaderboard() {
        const tbody = $('#leaderboard-body');
        tbody.innerHTML = '';

        // Say where the field came from. A leaderboard is read as a record of
        // who was there, so an invented one has to be labelled — otherwise the
        // only thing distinguishing it from real WCA registrations is that the
        // names happen to be numbers.
        const note = $('#lb-source');
        if (note) {
            note.textContent = state.fieldIsSimulated
                ? i18nT('sim.fieldSimulated', 'Simulated field — not real competitors')
                : i18nT('sim.fieldReal', 'Registered competitors from the WCA');
            note.classList.toggle('is-simulated', !!state.fieldIsSimulated);
        }

        const hasFinished = state.solves.length === state.numSolves;
        const computedAvg = calculateAverage(state.solves);

        let prSingle = Infinity;
        let prAvgPlayer = null;
        if (state.playerData && state.playerData.personal_records[state.event]) {
            if (state.playerData.personal_records[state.event].single) {
                prSingle = state.playerData.personal_records[state.event].single.best / 100;
            }
            if (state.playerData.personal_records[state.event].average) {
                prAvgPlayer = state.playerData.personal_records[state.event].average.best / 100;
            }
        }

        const playerCountry = state.playerData?.person?.country_iso2 || state.playerData?.person?.country?.iso2 || '';

        const playerData = {
            name: state.playerName,
            isPlayer: true,
            country: playerCountry,
            prSingle: prSingle !== Infinity ? prSingle : null,
            prAvg: prAvgPlayer,
            solves: state.solves,
            best: state.solves.length > 0 ? getCompBest(state.solves) : Infinity,
            average: hasFinished ? computedAvg : Infinity
        };

        const all = [...state.competitors, playerData];

        // Sort: by average if everyone is done, otherwise by best single
        const allDone = all.every(c => (c.solves ? c.solves.length : 0) >= state.numSolves);

        all.sort((a, b) => {
            if (allDone) {
                // Sort by average
                if (a.average === Infinity && b.average === Infinity) return 0;
                if (a.average === Infinity) return 1;
                if (b.average === Infinity) return -1;
                return a.average - b.average;
            } else {
                // Sort by best single during the round
                if (a.best === Infinity && b.best === Infinity) return 0;
                if (a.best === Infinity) return 1;
                if (b.best === Infinity) return -1;
                return a.best - b.best;
            }
        });

        all.forEach((comp, i) => {
            const rank = i + 1;
            const tr = document.createElement('tr');
            if (comp.isPlayer) tr.classList.add('user-row');

            let medal = '';
            if (rank === 1) medal = '🥇';
            else if (rank === 2) medal = '🥈';
            else if (rank === 3) medal = '🥉';

            const solvesCompleted = comp.solves ? comp.solves.length : 0;
            const isComplete = solvesCompleted >= state.numSolves;

            const bestStr = comp.best === Infinity ? (solvesCompleted > 0 ? 'DNF' : '—') : formatTime(comp.best);
            const avgStr = isComplete ? (comp.average === Infinity ? 'DNF' : formatTime(comp.average)) : (solvesCompleted > 0 ? `${solvesCompleted}/${state.numSolves}` : '—');
            const prStr = comp.prAvg ? formatTime(comp.prAvg) : (comp.prSingle ? formatTime(comp.prSingle) : '—');
            const flagHtml = comp.country ? countryFlagImg(comp.country, 16) : '';

            let statusBadge = '';
            if (comp.isPlayer) {
                statusBadge = `<span class="status-badge user">${esc(i18nT('home.sim.you', 'You'))}</span>`;
            } else {
                if (comp.status === 'solving') {
                    statusBadge = `<span class="status-badge solving">${esc(i18nT('lb.solving', 'Solving'))}</span>`;
                } else if (comp.status === 'waiting') {
                    statusBadge = `<span class="status-badge waiting">${esc(i18nT('lb.waiting', 'Waiting'))}</span>`;
                } else if (comp.status === 'finished') {
                    statusBadge = `<span class="status-badge finished">${esc(i18nT('lb.finished', 'Finished'))}</span>`;
                }
            }

            tr.innerHTML = `
                <td class="lb-rank">${medal || rank}</td>
                <td class="lb-name">${flagHtml} ${comp.name}${comp.isPlayer ? ' (' + esc(i18nT('home.sim.you', 'You')) + ')' : ''}</td>
                <td class="lb-pr">${prStr}</td>
                <td class="lb-best">${bestStr}</td>
                <td class="lb-avg">${avgStr}</td>
                <td class="lb-status">${statusBadge}</td>
            `;
            tbody.appendChild(tr);
        });

        $('#lb-count').textContent = i18nT('sim.competitors', '{n} competitors').replace('{n}', all.length);
    }

    // ========== ROUND COMPLETION ==========
    function finishRound() {
        if (state.rtInterval) clearInterval(state.rtInterval);
        
        if (state.soundEnabled) playBeep(523, 200);

        const avg = calculateAverage(state.solves);
        const validSolves = state.solves.filter(s => s.penalty !== 'dnf');
        const best = validSolves.length > 0 ? Math.min(...validSolves.map(s => s.result)) : Infinity;

        finishCompetitors();
        renderLeaderboard();

        const playerData = { name: state.playerName, isPlayer: true, best, average: avg };
        const all = [...state.competitors, playerData];
        all.sort((a, b) => {
            if (a.average === Infinity && b.average === Infinity) return 0;
            if (a.average === Infinity) return 1;
            if (b.average === Infinity) return -1;
            return a.average - b.average;
        });

        const placement = all.findIndex(c => c.isPlayer) + 1;
        const total = all.length;

        $('#end-avg').textContent = avg === Infinity ? 'DNF' : formatTime(avg);
        $('#end-placement').textContent = `${placement}/${total}`;
        $('#end-best').textContent = best === Infinity ? 'DNF' : formatTime(best);

        // Is there another round after this one for this event?
        const hasNextRound = state.round < (state.numRounds || 4);

        // One source of truth for who goes through — the same call that
        // startNextRound() makes when it builds the next field.
        const adv = advancementInfo(all, state.round);
        state.lastAdvanceCount = adv.count;
        const advanced = hasNextRound && placement <= adv.count;

        let message = i18nT('end.placed', 'You placed {p} out of {n} competitors.')
            .replace('{p}', placement + getOrdinal(placement))
            .replace('{n}', total);
        if (hasNextRound) message += ' — ' + adv.rule + '.';

        if (placement === 1) {
            message = '🏆 ' + i18nT('end.won', 'INCREDIBLE! You won the round!') + '\n' + message;
        } else if (placement <= 3) {
            message = '🏅 ' + i18nT('end.podium', 'Amazing! Podium finish!') + '\n' + message;
        }

        const nextBtn = $('#next-round-btn');
        if (hasNextRound) {
            nextBtn.style.display = 'inline-flex';
            if (advanced) {
                message = '🎉 ' + i18nT('end.advanced', 'You advanced to {round}!')
                    .replace('{round}', getRoundName(state.round + 1)) + '\n' + message;
                nextBtn.textContent = i18nT('dash.nextRound', 'Next Round →');
            } else {
                // Told plainly, but not locked out: practising the next round
                // is worth more than a closed door, as long as the result is
                // not dressed up as something it wasn't.
                message = i18nT('end.notAdvanced', 'You did not make the cut this time.') + '\n' + message;
                nextBtn.textContent = i18nT('dash.practiceNextRound', 'Practise the next round →');
            }
        } else {
            nextBtn.style.display = 'none';
        }

        if (state.goalTime && avg !== Infinity) {
            if (avg <= state.goalTime) {
                message += '\n\n🎯 ' + i18nT('sim.goalHit', 'Goal achieved! ({a} ≤ {g})').replace('{a}', formatTime(avg)).replace('{g}', formatTime(state.goalTime));
            } else {
                message += '\n\n❌ ' + i18nT('sim.goalMissed', 'Missed goal by {s}s').replace('{s}', (avg - state.goalTime).toFixed(2));
            }
        }

        // Check if PR was beaten
        if (state.playerData && avg !== Infinity) {
            const eventPR = state.playerData.personal_records[state.event];
            if (eventPR && eventPR.average && avg < eventPR.average.best / 100) {
                message += '\n\n🔥 ' + i18nT('sim.newPrAverage', 'NEW PR AVERAGE! (beat {t})').replace('{t}', formatTime(eventPR.average.best / 100));
            }
            if (eventPR && eventPR.single && best < eventPR.single.best / 100) {
                message += '\n\n⚡ ' + i18nT('sim.newPrSingle', 'NEW PR SINGLE! (beat {t})').replace('{t}', formatTime(eventPR.single.best / 100));
            }
        }

        $('#round-end-message').textContent = message;
        $('#round-end-title').textContent = placement <= 3
            ? '🏆 ' + i18nT('end.greatPerf', 'Incredible Performance!')
            : i18nT('dash.roundComplete', 'Round Complete!');
        $('#round-end-overlay').style.display = 'flex';

        const played = { event: state.event, average: avg };
        const against = againstTimer(played);
        $('#round-end-compare').textContent = timerSentence(played, against, true);

        if (placement <= 3) spawnConfetti();
        saveToHistory(avg, placement, total, best, against && against.usual);
        saveSimState();
    }

    async function startNextRound() {
        state.round = Math.min(state.round + 1, state.numRounds || 4);

        state.competitors.sort((a, b) => {
            if (a.average === Infinity && b.average === Infinity) return 0;
            if (a.average === Infinity) return 1;
            if (b.average === Infinity) return -1;
            return a.average - b.average;
        });

        // The field for the next round is exactly the number the end-of-round
        // message just announced. These were computed separately before — the
        // message used one rate and this cut at a flat 50%, which is why
        // everybody appeared to go through.
        // state.lastAdvanceCount is set when the round-end screen is shown,
        // which is the only route here. The fallback covers a restored session
        // whose stored state predates this field.
        const advCount = state.lastAdvanceCount != null
            ? state.lastAdvanceCount
            : advancementInfo(
                [...state.competitors, { isPlayer: true, average: Infinity }],
                state.round - 1,
            ).count;

        // The player takes one of the places, so the rest of the field is one
        // short of the advancing count.
        state.competitors = state.competitors.slice(0, Math.max(advCount - 1, 1));
        state.numCompetitors = state.competitors.length + 1;

        state.competitors.forEach(comp => {
            comp.solves = [];
            comp.best = Infinity;
            comp.average = Infinity;
            comp.status = 'waiting';
            comp.statusUntil = Date.now() + Math.random() * ATTEMPT_GAP_MAX;
        });

        state.currentSolve = 0;
        state.solves = [];
        state.scrambles = await generateScrambleSet(state.event, state.numSolves);

        $('#round-end-overlay').style.display = 'none';
        updateDashboardHeader();
        renderScorecardTemplate();
        updateScrambleDisplay();
        updateGoalTracker();
        renderLeaderboard();
        resetTimer();

        showToast(`🏁 ${i18nT('toast.roundStarted', '{round} started! {n} competitors remaining.').replace('{round}', getRoundName(state.round)).replace('{n}', state.numCompetitors)}`, 'info');
        if (state.currentView === 'dashboard') startCompetitorClock();
        saveSimState();
    }

    // ========== AGAINST THE TIMER ==========
    /**
     * A round's average next to the recent one of the same event on the
     * timer, in seconds: { usual, gap }, or { missing } solves to have one.
     * null when there is nothing to compare: a DNF average, or an event
     * that is not a time. A past round is compared with the timer of its day.
     */
    function againstTimer(entry) {
        const Comp = window.TR && window.TR.comp;
        // JSON has no Infinity: a DNF comes back from storage as null.
        if (!Comp || !Number.isFinite(entry.average) || Comp.SKIP.has(entry.event)) return null;
        let usual = entry.usual;
        if (!usual) {
            const recent = Comp.timerRecent(entry.event, entry.date ? Date.parse(entry.date) : undefined);
            if (recent.missing) return { missing: recent.missing };
            usual = Math.round(recent.mean / 10) / 100;
        }
        return { usual, gap: Math.round((entry.average - usual) * 100) / 100 };
    }

    /** "2.45 s", or "1:03.55" from a minute up. */
    function gapText(gap) {
        const size = Math.abs(gap);
        return size < 60 ? `${formatTime(size)} s` : formatTime(size);
    }

    /** What againstTimer found, in words. now: the round has just ended. */
    function timerSentence(entry, against, now) {
        if (!against) return '';
        const eventStr = EVENT_NAMES[entry.event] || entry.eventName;
        if (against.missing) {
            // Solves done today do not change what the timer had back then.
            if (!now) return i18nT('sim.vs.short', 'The timer did not have enough {event} solves by then to compare.').replace('{event}', eventStr);
            return (against.missing === 1
                ? i18nT('sim.vs.missingOne', 'To compare with the timer you need {n} more {event} solve there.')
                : i18nT('sim.vs.missing', 'To compare with the timer you need {n} more {event} solves there.'))
                .replace('{n}', against.missing).replace('{event}', eventStr);
        }
        const diff = against.gap > 0 ? i18nT('sim.vs.more', '{s} more')
            : against.gap < 0 ? i18nT('sim.vs.less', '{s} less')
                : i18nT('sim.vs.same', 'the same');
        return (now
            ? i18nT('sim.vs.now', 'You did {a}. On the timer, your recent average is {u}: {d} here.')
            : i18nT('sim.vs.then', 'You did {a}. On the timer, your recent average was {u}: {d} here.'))
            .replace('{a}', formatTime(entry.average)).replace('{u}', formatTime(against.usual))
            .replace('{d}', diff.replace('{s}', gapText(against.gap)));
    }

    /** The differences of each event with three rounds or more, oldest first. One round alone says little. */
    function renderSimTrend() {
        const byEvent = new Map();
        state.history.forEach(entry => {
            const against = againstTimer(entry);
            if (!against || against.missing) return;
            byEvent.set(entry.event, [against.gap, ...(byEvent.get(entry.event) || [])]);
        });
        const sign = (gap) => (gap > 0 ? '+' : gap < 0 ? '−' : '');
        const lines = [...byEvent].filter(([, gaps]) => gaps.length >= 3).map(([event, gaps]) => {
            const list = gaps.slice(-6).map(gap => `<span>${esc(sign(gap) + gapText(gap))}</span>`).join(' → ');
            return `<p>${esc(i18nT('sim.trend', 'Difference from the timer in {event}, oldest to newest:').replace('{event}', EVENT_NAMES[event] || event))} ${list}</p>`;
        });
        const box = $('#sim-trend');
        box.innerHTML = lines.join('');
        box.hidden = lines.length === 0;
    }

    // ========== HISTORY ==========
    function saveToHistory(avg, placement, total, best, usual) {
        const entry = {
            id: Date.now(),
            date: new Date().toISOString(),
            compName: state.compName,
            event: state.event,
            eventName: EVENT_NAMES[state.event],
            round: state.round,
            roundName: getRoundName(state.round),
            numRounds: state.numRounds,
            average: avg,
            best: best,
            placement, total,
            solves: [...state.solves],
            goal: state.goalTime,
            wcaId: state.playerWcaId,
            // The timer's recent average on that day, in seconds, if there was one.
            usual: usual || undefined
        };

        state.history.unshift(entry);
        if (state.history.length > 50) state.history = state.history.slice(0, 50);
        storage.set('sc-history', JSON.stringify(state.history));
    }

    function loadHistory() {
        try {
            const saved = localStorage.getItem('sc-history');
            state.history = saved ? JSON.parse(saved) : [];
        } catch { state.history = []; }
    }

    function renderHistory() {
        const list = $('#history-list');
        const empty = $('#history-empty');
        renderSimTrend();

        if (state.history.length === 0) {
            empty.style.display = 'block';
            list.querySelectorAll('.history-item').forEach(el => el.remove());
            return;
        }

        empty.style.display = 'none';
        list.querySelectorAll('.history-item').forEach(el => el.remove());

        const locale = (window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en-GB');
        state.history.forEach(entry => {
            const item = document.createElement('div');
            item.className = 'history-item';
            const dateStr = new Date(entry.date).toLocaleDateString(locale, {
                year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
            });
            // JSON has no Infinity: a DNF comes back from storage as null.
            const timeStr = (v) => (v === Infinity || v === null || v === undefined) ? 'DNF' : formatTime(v);
            // The round's name in today's language where the entry says
            // how many rounds there were; older entries kept only the name
            // in the language of the day they were saved.
            const roundStr = entry.round && entry.numRounds ? getRoundName(entry.round, entry.numRounds) : entry.roundName;
            const eventStr = EVENT_NAMES[entry.event] || entry.eventName;
            const against = againstTimer(entry);
            const sentence = `<p class="history-item-vs">${esc(timerSentence(entry, against, false))}</p>`;
            const attempts = (entry.solves || []).map(s => `<li>${esc(s.penalty === 'dnf' ? 'DNF' : timeStr(s.result) + (s.penalty === '+2' ? ' (+2)' : ''))}</li>`).join('');

            item.innerHTML = `
                <div class="history-item-header">
                    <span class="history-item-title">${esc(entry.compName)} — ${esc(eventStr)}</span>
                    <span class="history-item-date">${esc(dateStr)}</span>
                </div>
                <div class="history-item-stats">
                    <div class="history-stat"><span class="history-stat-label">${esc(i18nT('history.round', 'Round'))}</span><span class="history-stat-value">${esc(roundStr)}</span></div>
                    <div class="history-stat"><span class="history-stat-label">${esc(i18nT('history.average', 'Average'))}</span><span class="history-stat-value">${esc(timeStr(entry.average))}</span></div>
                    <div class="history-stat"><span class="history-stat-label">${esc(i18nT('history.best', 'Best'))}</span><span class="history-stat-value">${esc(timeStr(entry.best))}</span></div>
                    <div class="history-stat"><span class="history-stat-label">${esc(i18nT('history.placement', 'Placement'))}</span><span class="history-stat-value">${esc(`${entry.placement}/${entry.total}`)}</span></div>
                </div>
                ${against && !against.missing ? sentence : ''}
                ${attempts ? `<details class="history-item-solves"><summary>${esc(i18nT('sim.seeTimes', 'See the times'))}</summary><ol>${attempts}</ol>${against && against.missing ? sentence : ''}</details>` : ''}
            `;
            list.appendChild(item);
        });
    }

    function clearHistory() {
        if (confirm(i18nT('confirm.clearHistory', 'Clear all simulation history?'))) {
            state.history = [];
            storage.remove('sc-history');
            renderHistory();
            showToast(i18nT('toast.historyCleared', 'History cleared'), 'info');
        }
    }

    // ========== UTILITIES ==========
    function formatTime(seconds) {
        return window.RecordFormat.formatTime(seconds);
    }

    function truncateScramble(scramble) {
        if (scramble.length <= 30) return scramble;
        return scramble.substring(0, 27) + '...';
    }

    /** What follows a place in the sentence it goes into: only the English and the Portuguese one have something. */
    function getOrdinal(n) {
        const lang = window.AppI18N ? window.AppI18N.base() : 'en';
        if (lang !== 'en') return lang === 'pt' ? '.º' : '';
        const s = ['th', 'st', 'nd', 'rd'];
        const v = n % 100;
        return s[(v - 20) % 10] || s[v] || s[0];
    }

    function getBattleChatUserName() {
        if (state.userProfile && state.userProfile.name) return state.userProfile.name;
        if (state.playerName) return state.playerName;
        return 'Guest';
    }

    function getBattleChatUserId() {
        if (state.userProfile && state.userProfile.wca_id) return state.userProfile.wca_id;
        return battleState.userId;
    }

    // Muted people shown again (safety.js): the room's chat from the start.
    window.addEventListener('chq-unmuted', () => { if (battleChatRoomId) loadBattleChat(battleChatRoomId); });

    function loadBattleChat(roomId) {
        if (!roomId) return;
        battleChatRoomId = roomId;
        battleChatLastTimestamp = 0;
        battleChatSeenIds = new Set();
        const messagesEl = $('#battle-chat-messages');
        if (messagesEl) messagesEl.innerHTML = '<div class="battle-chat-empty">No messages yet \u2014 say hi!</div>';
        updateBattleChatStatus(i18nT('battle.connecting', 'connecting\u2026'));
        pollBattleChat();
        if (battleChatInterval) clearInterval(battleChatInterval);
        battleChatInterval = setInterval(() => {
            if (state.currentView !== 'battle' || !battleState.currentRoomId) {
                clearInterval(battleChatInterval);
                battleChatInterval = null;
                return;
            }
            pollBattleChat();
        }, 3000);
    }

    async function pollBattleChat() {
        if (!battleChatRoomId) return;
        try {
            // Read through the same server-side gateway as room data. The
            // gateway intentionally accepts paths only, so sort and cap the
            // small chat payload in the browser instead of exposing Firebase
            // credentials or depending on an RTDB index.
            const data = await fbGet(`/battle_chats/${battleChatRoomId}`);
            if (data === null) {
                updateBattleChatStatus(i18nT('battle.offline', 'offline'));
                return;
            }
            updateBattleChatStatus(i18nT('battle.liveLower', 'live'));

            if (!data) {
                const el = $('#battle-chat-messages');
                if (el && !el.querySelector('.battle-chat-message')) {
                    el.innerHTML = '<div class="battle-chat-empty">No messages yet \u2014 say hi!</div>';
                }
                return;
            }
            const messages = Object.entries(data)
                .map(([id, m]) => ({ id, ...m }))
                .filter(m => m && m.text && m.timestamp)
                .sort((a, b) => a.timestamp - b.timestamp);

            // Dedupe by message id AND only re-render if there are new messages
            const newOnes = messages.filter(m => !battleChatSeenIds.has(m.id));
            if (newOnes.length > 0) {
                messages.forEach(m => battleChatSeenIds.add(m.id));
                battleChatLastTimestamp = messages[messages.length - 1].timestamp;
                renderBattleChat(messages);
            }
        } catch (e) {
            updateBattleChatStatus(i18nT('battle.offline', 'offline'));
        }
    }

    // Thin wrappers over content-filter.js so a failure to load that file
    // degrades to unfiltered text rather than breaking the chat entirely.
    function filterOnRender(text) {
        const raw = text == null ? '' : String(text);
        if (!window.ContentFilter) return raw;
        const res = window.ContentFilter.cleanMessage(raw);
        return res.blocked ? '[message removed]' : res.text;
    }

    function filterName(name, fallback) {
        const raw = name == null ? '' : String(name);
        if (!window.ContentFilter) return raw || fallback;
        return window.ContentFilter.cleanName(raw, fallback);
    }

    function renderBattleChat(messages) {
        const container = $('#battle-chat-messages');
        if (!container) return;
        // Avoid full re-render; only append new messages
        const frag = document.createDocumentFragment();
        let appended = false;
        const me = getBattleChatUserId();
        messages.forEach(msg => {
            if (battleChatSeenIds.has(msg.id)) return;
            battleChatSeenIds.add(msg.id);
            // Someone muted here (safety.js): not shown.
            if (window.ChqSafety && msg.userId && window.ChqSafety.isMuted(msg.userId)) return;
            // Cap seen IDs to avoid unbounded growth in long-running chats
            if (battleChatSeenIds.size > 200) {
                const it = battleChatSeenIds.values();
                battleChatSeenIds.delete(it.next().value);
            }
            const div = document.createElement('div');
            div.className = 'battle-chat-message';
            // Use textContent for all user-supplied fields to prevent XSS
            const timeStr = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const timeSpan = document.createElement('span');
            timeSpan.className = 'chat-time';
            timeSpan.textContent = timeStr;
            const userSpan = document.createElement('span');
            userSpan.className = 'chat-user';
            userSpan.textContent = filterName(msg.userName, 'Guest') + ':';
            const textSpan = document.createElement('span');
            textSpan.className = 'chat-text';
            // Filtered on render as well as on send. The database is writable
            // by anyone with curl, so anything that skipped the send path is
            // still masked before it reaches the page.
            textSpan.textContent = filterOnRender(msg.text);
            div.appendChild(timeSpan);
            div.appendChild(userSpan);
            div.appendChild(textSpan);
            if (msg.userId) div.dataset.user = msg.userId;
            // Someone else's message: mute them here, or report it.
            if (window.ChqSafety && msg.userId && msg.userId !== me) {
                const acts = document.createElement('span');
                acts.className = 'chat-acts';
                const mute = document.createElement('button');
                mute.type = 'button'; mute.className = 'chat-act';
                mute.textContent = i18nT('safety.mute', 'Mute');
                mute.setAttribute('aria-label', i18nT('safety.muteAria', 'Mute {name}').replace('{name}', msg.userName || ''));
                mute.addEventListener('click', () => {
                    window.ChqSafety.mute(msg.userId, msg.userName);
                    container.querySelectorAll('.battle-chat-message').forEach(el => { if (el.dataset.user === msg.userId) el.remove(); });
                    showToast(i18nT('safety.muted', 'You will not see messages from {name} here.').replace('{name}', filterName(msg.userName, 'Guest')), 'success');
                });
                const rep = document.createElement('button');
                rep.type = 'button'; rep.className = 'chat-act';
                rep.textContent = i18nT('safety.report', 'Report');
                rep.setAttribute('aria-label', i18nT('safety.reportAria', 'Report this message'));
                rep.addEventListener('click', () => window.ChqSafety.report({
                    kind: 'chat',
                    target: { uid: msg.userId, name: msg.userName, text: msg.text, messageId: msg.id, room: battleChatRoomId },
                }));
                acts.append(mute, rep);
                div.appendChild(acts);
            }
            frag.appendChild(div);
            appended = true;
        });
        // Auto-scroll to bottom only when new messages arrive
        if (appended) {
            container.appendChild(frag);
            // Keep the rendered history bounded. Without this a spammed room
            // grows the DOM without limit until the panel becomes unusable.
            while (container.children.length > BATTLE_CHAT_MAX_RENDERED) {
                container.removeChild(container.firstChild);
            }
            container.scrollTop = container.scrollHeight;
        }
    }

    async function sendBattleChatMessage() {
        if (!battleChatRoomId) return;
        const input = $('#battle-chat-input');
        const btn = $('#battle-chat-send-btn');
        if (!input || !btn) return;

        // Collapse absurd runs of one character ("aaaaa…") before length capping,
        // so a spam wall becomes a short message rather than a wall.
        let text = (input.value || '').trim()
            .replace(/(.)\1{19,}/g, (m, c) => c.repeat(20))
            .substring(0, BATTLE_CHAT_MAX_LEN);
        if (!text) return;

        // Slurs are refused; ordinary profanity and contact details are
        // masked in place. Refusing tells the sender why, which stops the
        // "message vanished" confusion a silent drop would cause.
        if (window.ContentFilter) {
            const filtered = window.ContentFilter.cleanMessage(text);
            if (filtered.blocked) {
                showToast(i18nT('toast.msgBlocked', 'That message breaks the chat rules'), 'error');
                return;
            }
            text = filtered.text;
        }

        // Client-side spam brakes: a minimum gap between sends, and no
        // immediate duplicates. (Server rules would be needed to make this
        // airtight; this stops the accidental/casual case.)
        const now = Date.now();
        if (now - battleChatLastSentAt < BATTLE_CHAT_MIN_GAP_MS) {
            showToast(i18nT('toast.slowDown', 'Slow down a moment'), 'error');
            return;
        }
        if (text === battleChatLastSentText && now - battleChatLastSentAt < 10000) {
            showToast(i18nT('toast.duplicateMsg', 'That message was just sent'), 'error');
            return;
        }
        battleChatLastSentAt = now;
        battleChatLastSentText = text;
        input.disabled = true;
        btn.disabled = true;
        try {
            // Who sent it and when are filled in by the server; the name
            // only counts for a guest.
            const payload = {
                userName: filterName(getBattleChatUserName(), 'Guest'),
                text: text
            };
            const result = await fbPush(`/battle_chats/${battleChatRoomId}`, payload);
            if (result && result.name) {
                input.value = '';
                pollBattleChat(); // immediate visual update
            } else {
                console.error('Chat send failed:', fbError());
            }
        } catch (e) {
            console.error('Failed to send chat message', e);
        } finally {
            input.disabled = false;
            btn.disabled = false;
            input.focus();
        }
    }

    function stopBattleChat() {
        if (battleChatInterval) {
            clearInterval(battleChatInterval);
            battleChatInterval = null;
        }
        battleChatRoomId = null;
        battleChatLastTimestamp = 0;
        battleChatSeenIds = new Set();
    }

    function updateBattleChatStatus(status) {
        const el = $('#battle-chat-status');
        if (el) el.textContent = status;
    }

        function showToast(message, type = 'info') {
        const container = $('#toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => { if (toast.parentNode) toast.remove(); }, 3000);
    }

    // Shared AudioContext for sound effects (singleton to avoid browser limits)
    let _audioCtx = null;
    function getAudioContext() {
        if (!_audioCtx) {
            _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        // Resume if suspended (browsers require user gesture)
        if (_audioCtx.state === 'suspended') {
            _audioCtx.resume();
        }
        return _audioCtx;
    }

    function playBeep(freq, duration) {
        try {
            const ctx = getAudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = freq;
            osc.type = 'sine';
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + duration / 1000);
        } catch (e) {
            console.warn('Audio playback failed:', e);
        }
    }

    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => { });
        } else {
            document.exitFullscreen().catch(() => { });
        }
    }

    function spawnConfetti() {
        const container = $('#confetti-container');
        container.innerHTML = '';
        const colors = ['#6366F1', '#F97316', '#10B981', '#F59E0B', '#EF4444', '#22D3EE', '#A855F7'];
        for (let i = 0; i < 50; i++) {
            const piece = document.createElement('div');
            piece.className = 'confetti-piece';
            piece.style.background = colors[Math.floor(Math.random() * colors.length)];
            piece.style.left = Math.random() * 100 + '%';
            piece.style.top = '-10px';
            piece.style.animationDelay = Math.random() * 1 + 's';
            piece.style.animationDuration = (2 + Math.random() * 2) + 's';
            piece.style.width = (4 + Math.random() * 8) + 'px';
            piece.style.height = (4 + Math.random() * 8) + 'px';
            piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
            container.appendChild(piece);
        }
    }

    function copyResults() {
        const avg = calculateAverage(state.solves);
        const validSolves = state.solves.filter(s => s.penalty !== 'dnf');
        const best = validSolves.length > 0 ? Math.min(...validSolves.map(s => s.result)) : Infinity;

        let text = `${i18nT('sim.copyTitle', 'CubingHQ Results')}\n━━━━━━━━━━━━━━━━━━━━━\n`;
        text += `${i18nT('sim.copyComp', 'Competition')}: ${state.compName}\n${i18nT('sim.copyEvent', 'Event')}: ${EVENT_NAMES[state.event]} | ${getRoundName(state.round)}\n`;
        text += `${i18nT('sim.copyPlayer', 'Player')}: ${state.playerName} (${state.playerWcaId})\n━━━━━━━━━━━━━━━━━━━━━\n`;

        state.solves.forEach((solve, i) => {
            const result = solve.penalty === 'dnf' ? 'DNF' :
                (solve.penalty === '+2' ? formatTime(solve.result) + ' (+2)' : formatTime(solve.result));
            text += `${i18nT('sim.solveN', 'Solve {n}').replace('{n}', i + 1)}: ${result}\n`;
        });

        text += `━━━━━━━━━━━━━━━━━━━━━\n${i18nT('common.average', 'Average')}: ${avg === Infinity ? 'DNF' : formatTime(avg)}\n`;
        text += `${i18nT('common.best', 'Best')}: ${best === Infinity ? 'DNF' : formatTime(best)}\n`;

        navigator.clipboard.writeText(text).then(() => {
            showToast('📋 ' + i18nT('toast.resultsCopied', 'Results copied to clipboard!'), 'success');
        }).catch(() => { showToast(i18nT('toast.copyFailed', 'Failed to copy'), 'error'); });
    }

    // ========== STATE PERSISTENCE ==========
    const SIM_STATE_KEY = 'sc-sim-state';
    const LAST_ACTIVITY_KEY = 'sc-last-activity';
    const INACTIVITY_TIMEOUT = 5 * 60 * 1000; // 5 minutes

    function saveSimState() {
        // Only save if there's an active simulation
        if (!state.scrambles || state.scrambles.length === 0) return;

        const stateToSave = {
            compId: state.compId,
            compName: state.compName,
            event: state.event,
            numSolves: state.numSolves,
            round: state.round,
            numRounds: state.numRounds,
            numCompetitors: state.numCompetitors,
            playerName: state.playerName,
            playerWcaId: state.playerWcaId,
            playerAvg: state.playerAvg,
            playerPRAvg: state.playerPRAvg,
            goalTime: state.goalTime,
            timeLimit: state.timeLimit,
            cutoff: state.cutoff,
            soundEnabled: state.soundEnabled,
            liveMode: state.liveMode,
            spacebarTimer: state.spacebarTimer,
            currentSolve: state.currentSolve,
            scrambles: state.scrambles,
            solves: state.solves,
            competitors: state.competitors,
            selectedPenalty: state.selectedPenalty,
            playerData: state.playerData,
        };

        storage.set(SIM_STATE_KEY, JSON.stringify(stateToSave));
        storage.set(LAST_ACTIVITY_KEY, Date.now().toString());
    }

    // JSON has no Infinity: a DNF, or no time yet, comes back from storage as null.
    const storedTime = (value) => value ?? Infinity;
    const storedSolves = (solves) => (solves || []).map(s => ({ ...s, result: storedTime(s.result) }));

    function tryRestoreSimState() {
        try {
            const lastActivity = parseInt(storage.get(LAST_ACTIVITY_KEY), 10);
            if (!lastActivity || (Date.now() - lastActivity) > INACTIVITY_TIMEOUT) {
                clearSimState();
                return false;
            }

            const saved = storage.get(SIM_STATE_KEY);
            if (!saved) return false;

            const restored = JSON.parse(saved);
            if (!restored || !restored.scrambles || restored.scrambles.length === 0) {
                clearSimState();
                return false;
            }

            // If round was already completed, don't restore to dashboard
            if (restored.currentSolve >= restored.numSolves) {
                clearSimState();
                return false;
            }

            const competitors = (restored.competitors || []).map(c => ({
                ...c, solves: storedSolves(c.solves), best: storedTime(c.best), average: storedTime(c.average)
            }));

            // Restore state
            Object.assign(state, {
                compId: restored.compId || '',
                compName: restored.compName || i18nT('sim.customComp', 'Custom Competition'),
                event: restored.event || '333',
                numSolves: restored.numSolves || 5,
                round: restored.round || 1,
                numRounds: restored.numRounds || 4,
                numCompetitors: restored.numCompetitors || 30,
                playerName: restored.playerName || 'Player',
                playerWcaId: restored.playerWcaId || '',
                playerAvg: restored.playerAvg || 12,
                playerPRAvg: restored.playerPRAvg || null,
                goalTime: restored.goalTime || null,
                timeLimit: restored.timeLimit || 600,
                cutoff: restored.cutoff || 0,
                soundEnabled: restored.soundEnabled !== false,
                liveMode: restored.liveMode || false,
                currentSolve: restored.currentSolve || 0,
                scrambles: restored.scrambles,
                solves: storedSolves(restored.solves),
                competitors,
                fieldIsSimulated: competitors.some(c => c.simulated),
                selectedPenalty: restored.selectedPenalty || 'none',
                playerData: restored.playerData || null,
                spacebarTimer: restored.spacebarTimer || false,
            });

            // Rebuild dashboard UI
            updateDashboardHeader();
            renderScorecardTemplate();
            if (state.solves.length > 0) updateScorecard();
            if (state.currentSolve < state.numSolves) updateScrambleDisplay();
            updateGoalTracker();
            renderLeaderboard();
            resetTimer();

            switchView('dashboard');
            startCompetitorClock();
            showToast('🔄 ' + i18nT('toast.simRestored', 'Simulation restored!'), 'info');
            return true;
        } catch (err) {
            console.error('Failed to restore simulation state:', err);
            clearSimState();
            return false;
        }
    }

    function clearSimState() {
        storage.remove(SIM_STATE_KEY);
        storage.remove(LAST_ACTIVITY_KEY);
    }

    function initActivityTracker() {
        const updateActivity = () => {
            storage.set(LAST_ACTIVITY_KEY, Date.now().toString());
        };
        document.addEventListener('click', updateActivity);
        document.addEventListener('keydown', updateActivity);
    }


    // ========== FRIENDS & GROUPS ==========
    //
    // Friends, requests and groups are server state (/api/social) — the
    // request has to reach both people, so it cannot live only in one
    // browser's storage the way the timer's solve history does.
    //
    // The comparison itself is not server state at all. A personal-best
    // table is public WCA data, fetched the same way the statistics view
    // already fetches one person's — this just does it for several
    // people at once and lines the rows up. Nothing about "who compared
    // with whom" is stored anywhere.

    /**
     * This browser's uid, exactly as the server derives it for the
     * social endpoints — used only to decide which buttons to show
     * (leave vs. remove, the owner label). The server re-derives
     * identity from the session on every call regardless, so a wrong
     * answer here could only ever mis-draw a button, never grant an
     * action the server would refuse.
     *
     * Deliberately NOT the battle id (battleState.userId): that one
     * prefers the WCA ID, which is right for battles (the same player
     * whichever sign-in they use) and wrong here. An email account's
     * `uid` is the server's real, stable session id even after linking
     * a WCA account — checking wca_id first would return a DIFFERENT
     * id than the one the server actually authorizes against.
     */
    function myFriendsUid() {
        const p = state.userProfile;
        if (p && p.uid) return p.uid;                          // an email account, linked or not
        if (p && p.wca_id) return 'wca_' + String(p.wca_id).toUpperCase();   // a bare WCA sign-in
        return null;
    }

    const friendsState = {
        initialized: false,
        friends: [],
        incoming: [],
        outgoing: [],
        groups: [],
        selectedCompare: new Set(),
        openGroupId: null,
        wcaCache: new Map(),   // wcaId -> personal_records, or null on failure
        compareType: 'both',   // 'both' | 'single' | 'average' — which result the table shows
        lastCompared: null,    // the people[] last passed to renderComparison, for the type toggle to redraw without a fresh compare click
    };

    async function friendsApi(action, { method = 'GET', body, query = '' } = {}) {
        const token = authToken();
        if (!token) return { ok: false, status: 401, body: null };
        const headers = { Authorization: `Bearer ${token}` };
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        let res, json = null;
        try {
            res = await fetch(`/api/social/${action}${query}`, {
                method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
            });
            json = await res.json().catch(() => null);
        } catch (e) {
            console.error(`[friends] ${action} failed`, e);
            return { ok: false, status: 0, body: null };
        }
        return { ok: res.ok, status: res.status, body: json };
    }

    function friendAvatarHtml(person) {
        const picture = person.avatar && (person.avatar.url || person.avatar);
        if (typeof picture === 'string' && picture) {
            return `<div class="friend-row-avatar" style="background-image:url('${esc(picture)}')"></div>`;
        }
        return `<div class="friend-row-avatar">${esc(initialsOf(person.name))}</div>`;
    }

    function updateFriendsBadge() {
        const badge = $('#friends-badge');
        if (!badge) return;
        const n = friendsState.incoming.length;
        badge.textContent = n > 9 ? '9+' : String(n);
        badge.style.display = n > 0 ? '' : 'none';
    }

    async function initFriends() {
        const signedOut = $('#friends-signed-out');
        const signedIn = $('#friends-signed-in');
        if (!isSignedIn()) {
            if (signedOut) signedOut.style.display = 'block';
            if (signedIn) signedIn.style.display = 'none';
            return;
        }
        if (signedOut) signedOut.style.display = 'none';
        if (signedIn) signedIn.style.display = 'block';

        if (!friendsState.initialized) {
            friendsState.initialized = true;
            bindFriendsEvents();
            if ($('#friends-signin-btn')) $('#friends-signin-btn').addEventListener('click', openLoginModal);
        }
        await Promise.all([reloadFriendsList(), reloadGroupsList()]);
    }

    // ----- Blocking (api/_lib/social.js): someone blocked cannot send
    // friend requests or add me to a group; a friendship ends. -----
    function bindBlockButtons(list) {
        list.querySelectorAll('.friend-block-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!window.confirm(i18nT('safety.confirmBlock', 'Block {name}? They will not be able to send you friend requests or add you to groups, and if you are friends, that ends. They are not told.').replace('{name}', btn.dataset.name || ''))) return;
                const r = await friendsApi('block', { method: 'POST', body: { uid: btn.dataset.uid } });
                if (!r.ok) { showToast(i18nT('friends.actionFailed', 'That did not work. Try again.'), 'error'); return; }
                showToast(i18nT('safety.blocked', '{name} is blocked.').replace('{name}', btn.dataset.name || ''), 'success');
                const report = window.confirm(i18nT('safety.alsoReport', 'Do you also want to report them to us?'));
                if (report && window.ChqSafety) window.ChqSafety.report({ kind: 'user', target: { uid: btn.dataset.uid, name: btn.dataset.name } });
                await reloadFriendsList();
            });
        });
    }

    async function renderBlockedList() {
        const box = $('#friends-blocked');
        if (!box) return;
        const r = await friendsApi('blocked');
        const list = (r.ok && r.body && r.body.blocked) || [];
        box.hidden = !list.length;
        if (!list.length) { box.innerHTML = ''; return; }
        box.innerHTML = `<details class="friends-blocked"><summary>${esc(i18nT('safety.blockedTitle', 'Blocked ({n})').replace('{n}', list.length))}</summary>
            ${list.map(b => `<div class="friend-row"><div class="friend-row-info"><div class="friend-row-name">${esc(b.name)}</div></div>
                <div class="friend-row-actions"><button class="lu-btn lu-btn-ghost friend-unblock-btn" data-uid="${esc(b.uid)}">${esc(i18nT('safety.unblock', 'Unblock'))}</button></div></div>`).join('')}
            </details>`;
        box.querySelectorAll('.friend-unblock-btn').forEach(btn => btn.addEventListener('click', async () => {
            const res = await friendsApi('unblock', { method: 'POST', body: { uid: btn.dataset.uid } });
            if (res.ok) renderBlockedList();
        }));
    }

    async function reloadFriendsList() {
        const r = await friendsApi('list');
        if (!r.ok || !r.body) return;
        friendsState.friends = r.body.friends || [];
        friendsState.incoming = r.body.incoming || [];
        friendsState.outgoing = r.body.outgoing || [];
        // A removed friend cannot stay selected for a comparison.
        const friendUids = new Set(friendsState.friends.map(f => f.uid));
        for (const uid of [...friendsState.selectedCompare]) {
            if (!friendUids.has(uid)) friendsState.selectedCompare.delete(uid);
        }
        updateFriendsBadge();
        renderFriendRequests();
        renderFriendsList();
        renderBlockedList();
    }

    async function reloadGroupsList() {
        const r = await friendsApi('list-groups');
        if (!r.ok || !r.body) return;
        friendsState.groups = r.body.groups || [];
        renderGroupsList();
        // A refresh while a group is open re-renders it too, so an edit
        // by another tab (or a member who left) does not go stale.
        if (friendsState.openGroupId) {
            const still = friendsState.groups.find(g => g.groupId === friendsState.openGroupId);
            if (still) renderGroupDetail(still); else closeGroupDetail();
        }
    }

    function renderFriendRequests() {
        const section = $('#friend-requests-section');
        const list = $('#friend-requests-list');
        if (!section || !list) return;
        const incoming = friendsState.incoming;
        section.style.display = incoming.length ? 'block' : 'none';
        list.innerHTML = incoming.map(req => `
            <div class="friend-row" data-uid="${esc(req.uid)}">
                ${friendAvatarHtml(req)}
                <div class="friend-row-info">
                    <div class="friend-row-name">${esc(req.name)}</div>
                    ${req.wcaId ? `<div class="friend-row-meta">${esc(req.wcaId)}</div>` : ''}
                </div>
                <div class="friend-row-actions">
                    <button class="lu-btn lu-btn-default friend-accept-btn" data-uid="${esc(req.uid)}">${esc(i18nT('friends.accept', 'Accept'))}</button>
                    <button class="lu-btn lu-btn-ghost friend-decline-btn" data-uid="${esc(req.uid)}">${esc(i18nT('friends.decline', 'Decline'))}</button>
                    <button class="lu-btn lu-btn-ghost friend-block-btn" data-uid="${esc(req.uid)}" data-name="${esc(req.name)}">${esc(i18nT('safety.block', 'Block'))}</button>
                </div>
            </div>
        `).join('');
        bindBlockButtons(list);
        list.querySelectorAll('.friend-accept-btn').forEach(btn => {
            btn.addEventListener('click', () => respondToRequest(btn.dataset.uid, true));
        });
        list.querySelectorAll('.friend-decline-btn').forEach(btn => {
            btn.addEventListener('click', () => respondToRequest(btn.dataset.uid, false));
        });
    }

    async function respondToRequest(uid, accept) {
        const r = accept
            ? await friendsApi('accept', { method: 'POST', body: { fromUid: uid } })
            : await friendsApi('decline', { method: 'POST', body: { uid } });
        if (!r.ok) {
            showToast((r.body && r.body.error && r.body.error.message)
                || i18nT('friends.actionFailed', 'That did not work. Try again.'), 'error');
            return;
        }
        await reloadFriendsList();
    }

    function renderFriendsList() {
        const list = $('#friends-list');
        const empty = $('#friends-empty');
        const compareBtn = $('#friends-compare-btn');
        if (!list) return;
        const friends = friendsState.friends;
        empty.style.display = friends.length ? 'none' : 'block';
        list.innerHTML = friends.map(f => `
            <div class="friend-row">
                <label class="friend-row--picker" style="display:flex; align-items:center; gap:12px; flex:1; min-width:0; cursor:pointer;">
                    <input type="checkbox" class="friend-compare-check" data-uid="${esc(f.uid)}" ${friendsState.selectedCompare.has(f.uid) ? 'checked' : ''}>
                    ${friendAvatarHtml(f)}
                    <span class="friend-row-info">
                        <span class="friend-row-name">${esc(f.name)}</span>
                        ${f.wcaId ? `<span class="friend-row-meta">${esc(f.wcaId)}</span>` : `<span class="friend-row-meta">${esc(i18nT('friends.noWca', 'No WCA ID linked'))}</span>`}
                    </span>
                </label>
                <div class="friend-row-actions">
                    <button class="lu-btn lu-btn-ghost friend-remove-btn" data-uid="${esc(f.uid)}" data-name="${esc(f.name)}">${esc(i18nT('friends.remove', 'Remove'))}</button>
                    <button class="lu-btn lu-btn-ghost friend-block-btn" data-uid="${esc(f.uid)}" data-name="${esc(f.name)}">${esc(i18nT('safety.block', 'Block'))}</button>
                </div>
            </div>
        `).join('');
        bindBlockButtons(list);
        list.querySelectorAll('.friend-compare-check').forEach(box => {
            box.addEventListener('change', () => {
                if (box.checked) friendsState.selectedCompare.add(box.dataset.uid);
                else friendsState.selectedCompare.delete(box.dataset.uid);
                if (compareBtn) compareBtn.style.display = friendsState.selectedCompare.size ? '' : 'none';
            });
        });
        list.querySelectorAll('.friend-remove-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!window.confirm(i18nT('friends.confirmRemove', 'Remove {name} from your friends?').replace('{name}', btn.dataset.name))) return;
                friendsApi('remove-friend', { method: 'POST', body: { uid: btn.dataset.uid } })
                    .then(r => { if (r.ok) reloadFriendsList(); });
            });
        });
        if (compareBtn) compareBtn.style.display = friendsState.selectedCompare.size ? '' : 'none';
    }

    async function addFriendSubmit() {
        const input = $('#friend-add-input');
        const btn = $('#friend-add-btn');
        if (!input) return;
        const identifier = input.value.trim();
        const errEl = $('#friend-add-error');
        if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
        if (!identifier) return;

        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = i18nT('auth.working', 'One moment...');
        const r = await friendsApi('request', { method: 'POST', body: { identifier } });
        btn.disabled = false;
        btn.textContent = label;

        if (!r.ok) {
            if (errEl) {
                errEl.textContent = (r.body && r.body.error && r.body.error.message)
                    || i18nT('friends.actionFailed', 'That did not work. Try again.');
                errEl.style.display = 'block';
            }
            return;
        }
        input.value = '';
        const msg = r.body && r.body.becameFriends
            ? i18nT('friends.nowFriends', "You're now friends!")
            : i18nT('friends.requestSent', 'Request sent — CubingHQ will let you know if it goes through.');
        showToast(msg, 'success');
        await reloadFriendsList();
    }

    /* ---- comparing results ------------------------------------------ */

    // WCA event order and formatting mirror the statistics view exactly
    // (lookupWCAProfile), which is the only other place in the app that
    // reads this shape of data. 333fm is a move count, not a time;
    // 333mbf is packed into one integer WCA-side and needs decoding.
    const WCA_EVENT_ORDER = ['333', '222', '444', '555', '666', '777',
        '333bf', '333fm', '333oh', 'clock', 'minx', 'pyram', 'skewb', 'sq1',
        '444bf', '555bf', '333mbf'];

    function formatWcaBest(eventId, best, isAverage) {
        if (!best) return null;
        if (eventId === '333fm') return isAverage ? (best / 100).toFixed(2) : String(best);
        if (eventId === '333mbf') return isAverage ? null : decodeMBLD(best);
        return formatTime(best / 100);
    }

    async function fetchWcaPersonalRecords(wcaId) {
        if (!wcaId) return null;
        if (friendsState.wcaCache.has(wcaId)) return friendsState.wcaCache.get(wcaId);
        let data = null;
        try {
            const res = await fetch(`${WCA_API}/persons/${wcaId}`);
            if (res.ok) data = (await res.json()).personal_records || {};
        } catch (e) { /* treated as "no data" below */ }
        friendsState.wcaCache.set(wcaId, data);
        return data;
    }

    async function renderComparison(people) {
        const wrap = $('#friends-compare-table-wrap');
        const section = $('#friends-compare-section');
        if (!wrap || !section) return;
        // Kept so the Single/Average/Both chips can redraw the same
        // comparison without asking the person to reselect and click
        // "Compare" again — WCA results are already cached by wcaId, so
        // this costs nothing extra even for a fresh fetch.
        friendsState.lastCompared = people;
        section.style.display = 'block';
        wrap.innerHTML = `<div class="records-loading-state"><span>${esc(i18nT('friends.loadingResults', 'Fetching results…'))}</span></div>`;

        const withWca = people.filter(p => p.wcaId);
        const withoutWca = people.filter(p => !p.wcaId);
        const records = await Promise.all(withWca.map(p => fetchWcaPersonalRecords(p.wcaId)));

        const events = new Set();
        records.forEach(pr => { if (pr) Object.keys(pr).forEach(e => events.add(e)); });
        const orderedEvents = [...events].sort((a, b) => {
            const ia = WCA_EVENT_ORDER.indexOf(a), ib = WCA_EVENT_ORDER.indexOf(b);
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
        });

        if (!withWca.length) {
            wrap.innerHTML = `<p class="friends-empty-state">${esc(i18nT('friends.noneLinked', 'None of the people you picked have a WCA ID linked yet.'))}</p>`;
            return;
        }

        const head = withWca.map(p => `<th><span class="compare-person-head">${friendAvatarHtml(p)}<span>${esc(p.name)}</span></span></th>`).join('');

        const rows = orderedEvents.map(eventId => {
            let bestSingle = Infinity, bestAvg = Infinity;
            withWca.forEach((p, i) => {
                const pr = records[i] && records[i][eventId];
                if (pr && pr.single && pr.single.best && eventId !== '333mbf') bestSingle = Math.min(bestSingle, pr.single.best);
                if (pr && pr.average && pr.average.best) bestAvg = Math.min(bestAvg, pr.average.best);
            });
            const showSingle = friendsState.compareType !== 'average';
            const showAvg = friendsState.compareType !== 'single';
            const cells = withWca.map((p, i) => {
                const pr = records[i] && records[i][eventId];
                const single = pr && pr.single ? formatWcaBest(eventId, pr.single.best, false) : null;
                const avg = pr && pr.average ? formatWcaBest(eventId, pr.average.best, true) : null;
                const singleIsBest = pr && pr.single && pr.single.best === bestSingle && eventId !== '333mbf';
                const avgIsBest = pr && pr.average && pr.average.best === bestAvg;

                // "Both" stacks single over a smaller average, matching the
                // per-person statistics table's own layout. Picking one
                // shows just that value, still highlighted the same way.
                if (!showAvg) return `<td class="${singleIsBest ? 'compare-best' : ''}">${esc(single || '—')}</td>`;
                if (!showSingle) return `<td class="${avgIsBest ? 'compare-best' : ''}">${esc(avg || '—')}</td>`;
                return `<td class="${singleIsBest ? 'compare-best' : ''}">${esc(single || '—')}${avg ? `<br><small class="${avgIsBest ? 'compare-best' : ''}">${esc(avg)}</small>` : ''}</td>`;
            }).join('');
            return `<tr><td>${esc(EVENT_NAMES[eventId] || eventId)}</td>${cells}</tr>`;
        }).join('');

        const skippedNote = withoutWca.length
            ? `<p class="friends-empty-state" style="margin-top:12px;">${esc(i18nT('friends.someUnlinked', '{names} have no WCA ID linked, so they are not in this table.').replace('{names}', withoutWca.map(p => p.name).join(', ')))}</p>`
            : '';

        wrap.innerHTML = orderedEvents.length
            ? `<table class="compare-table"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table>${skippedNote}`
            : `<p class="friends-empty-state">${esc(i18nT('friends.noResults', 'No official results for anyone selected yet.'))}</p>${skippedNote}`;
    }

    function meAsComparisonPerson() {
        const p = state.userProfile || {};
        return { uid: 'me', name: p.name || 'You', avatar: p.avatarUrl ? { url: p.avatarUrl } : p.avatar, wcaId: p.wca_id || null };
    }

    async function compareSelectedFriends() {
        const people = [meAsComparisonPerson(), ...friendsState.friends.filter(f => friendsState.selectedCompare.has(f.uid))];
        await renderComparison(people);
        const section = $('#friends-compare-section');
        if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    /* ---- groups -------------------------------------------------------- */

    function renderGroupsList() {
        const list = $('#friends-groups-list');
        const empty = $('#friends-groups-empty');
        if (!list) return;
        const groups = friendsState.groups;
        empty.style.display = groups.length ? 'none' : 'block';
        list.innerHTML = groups.map(g => `
            <div class="friend-row">
                <div class="friend-row-info">
                    <div class="friend-row-name">${esc(g.name)}</div>
                    <div class="friend-row-meta">${esc(String(Object.keys(g.members || {}).length))} ${esc(i18nT('friends.members', 'members'))}</div>
                </div>
                <div class="friend-row-actions">
                    <button class="lu-btn lu-btn-ghost friend-open-group-btn" data-id="${esc(g.groupId)}">${esc(i18nT('friends.open', 'Open'))}</button>
                </div>
            </div>
        `).join('');
        list.querySelectorAll('.friend-open-group-btn').forEach(btn => {
            btn.addEventListener('click', () => openGroupDetail(btn.dataset.id));
        });
    }

    async function openGroupDetail(groupId) {
        const r = await friendsApi('group', { query: `?id=${encodeURIComponent(groupId)}` });
        if (!r.ok || !r.body) {
            showToast(i18nT('friends.groupGone', 'That group is no longer available.'), 'error');
            return;
        }
        friendsState.openGroupId = groupId;
        renderGroupDetail(r.body);
        const section = $('#friends-group-detail-section');
        if (section) { section.style.display = 'block'; section.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }

    function closeGroupDetail() {
        friendsState.openGroupId = null;
        const section = $('#friends-group-detail-section');
        if (section) section.style.display = 'none';
    }

    function renderGroupDetail(group) {
        const meUid = myFriendsUid();
        const amOwner = group.ownerUid === meUid;

        const title = $('#friends-group-detail-title');
        if (title) title.textContent = group.name;
        const deleteBtn = $('#friends-group-delete-btn');
        if (deleteBtn) deleteBtn.style.display = amOwner ? '' : 'none';
        const addRow = $('#friends-group-add-row');
        if (addRow) addRow.style.display = amOwner ? 'flex' : 'none';

        if (amOwner) {
            const select = $('#friends-group-add-select');
            const memberUids = new Set(Object.keys(group.members || {}));
            const options = friendsState.friends.filter(f => !memberUids.has(f.uid));
            if (select) {
                select.innerHTML = options.length
                    ? options.map(f => `<option value="${esc(f.uid)}">${esc(f.name)}</option>`).join('')
                    : `<option value="">${esc(i18nT('friends.noneToAdd', 'No more friends to add'))}</option>`;
                select.disabled = !options.length;
            }
            const addBtn = $('#friends-group-add-btn');
            if (addBtn) addBtn.disabled = !options.length;
        }

        const members = Object.values(group.members || {});
        const list = $('#friends-group-members-list');
        if (list) {
            list.innerHTML = members.map(m => `
                <div class="friend-row">
                    ${friendAvatarHtml(m)}
                    <div class="friend-row-info">
                        <div class="friend-row-name">${esc(m.name)}${m.uid === group.ownerUid ? ` <small>(${esc(i18nT('friends.owner', 'owner'))})</small>` : ''}</div>
                        ${m.wcaId ? `<div class="friend-row-meta">${esc(m.wcaId)}</div>` : ''}
                    </div>
                    <div class="friend-row-actions">
                        ${(amOwner && m.uid !== group.ownerUid) || m.uid === meUid && m.uid !== group.ownerUid
                            ? `<button class="lu-btn lu-btn-ghost friend-group-remove-btn" data-uid="${esc(m.uid)}">${esc(m.uid === meUid ? i18nT('friends.leave', 'Leave') : i18nT('friends.remove', 'Remove'))}</button>`
                            : ''}
                    </div>
                </div>
            `).join('');
            list.querySelectorAll('.friend-group-remove-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const r = await friendsApi('remove-from-group', {
                        method: 'POST', body: { groupId: group.groupId, memberUid: btn.dataset.uid },
                    });
                    if (r.ok) { await reloadGroupsList(); if (btn.dataset.uid === meUid) closeGroupDetail(); }
                });
            });
        }

        const compareBtn = $('#friends-group-compare-btn');
        if (compareBtn) {
            compareBtn.onclick = () => {
                const people = members.map(m => m.uid === meUid ? meAsComparisonPerson() : m);
                renderComparison(people);
                const section = $('#friends-compare-section');
                if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            };
        }
    }

    function openCreateGroupModal() {
        const modal = $('#create-group-modal');
        if (!modal) return;
        const nameInput = $('#create-group-name');
        if (nameInput) nameInput.value = '';
        const err = $('#create-group-error');
        if (err) { err.style.display = 'none'; err.textContent = ''; }
        const picker = $('#create-group-members');
        if (picker) {
            picker.innerHTML = friendsState.friends.length
                ? friendsState.friends.map(f => `
                    <label class="friend-row friend-row--picker">
                        <input type="checkbox" class="group-member-check" value="${esc(f.uid)}">
                        ${friendAvatarHtml(f)}
                        <span class="friend-row-info"><span class="friend-row-name">${esc(f.name)}</span></span>
                    </label>
                `).join('')
                : `<p class="friends-empty-state">${esc(i18nT('friends.noFriendsYet', 'No friends yet — add one above.'))}</p>`;
        }
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function closeCreateGroupModal() {
        const modal = $('#create-group-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
    }

    async function submitCreateGroup() {
        const name = ($('#create-group-name') || {}).value || '';
        const memberUids = [...document.querySelectorAll('.group-member-check:checked')].map(cb => cb.value);
        const err = $('#create-group-error');
        const btn = $('#create-group-submit');
        if (err) { err.style.display = 'none'; err.textContent = ''; }

        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = i18nT('auth.working', 'One moment...');
        const r = await friendsApi('create-group', { method: 'POST', body: { name, memberUids } });
        btn.disabled = false;
        btn.textContent = label;

        if (!r.ok) {
            if (err) {
                err.textContent = (r.body && r.body.error && r.body.error.message)
                    || i18nT('friends.actionFailed', 'That did not work. Try again.');
                err.style.display = 'block';
            }
            return;
        }
        closeCreateGroupModal();
        await reloadGroupsList();
        showToast(i18nT('friends.groupCreated', 'Group created.'), 'success');
    }

    function bindFriendsEvents() {
        if ($('#friend-add-btn')) $('#friend-add-btn').addEventListener('click', addFriendSubmit);
        if ($('#friend-add-input')) $('#friend-add-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') addFriendSubmit();
        });
        if ($('#friends-compare-btn')) $('#friends-compare-btn').addEventListener('click', compareSelectedFriends);
        if ($('#friends-compare-close')) $('#friends-compare-close').addEventListener('click', () => {
            const section = $('#friends-compare-section');
            if (section) section.style.display = 'none';
        });
        $$('#friends-compare-type-group .records-filter-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                $$('#friends-compare-type-group .records-filter-chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                friendsState.compareType = chip.dataset.type;
                if (friendsState.lastCompared) renderComparison(friendsState.lastCompared);
            });
        });
        if ($('#friends-create-group-btn')) $('#friends-create-group-btn').addEventListener('click', openCreateGroupModal);
        if ($('#create-group-close')) $('#create-group-close').addEventListener('click', closeCreateGroupModal);
        if ($('#create-group-submit')) $('#create-group-submit').addEventListener('click', submitCreateGroup);
        window.addEventListener('click', (e) => {
            if (e.target === $('#create-group-modal')) closeCreateGroupModal();
        });
        if ($('#friends-group-close-btn')) $('#friends-group-close-btn').addEventListener('click', closeGroupDetail);
        if ($('#friends-group-delete-btn')) $('#friends-group-delete-btn').addEventListener('click', async () => {
            if (!friendsState.openGroupId) return;
            if (!window.confirm(i18nT('friends.confirmDeleteGroup', 'Delete this group? This cannot be undone.'))) return;
            const r = await friendsApi('delete-group', { method: 'POST', body: { groupId: friendsState.openGroupId } });
            if (r.ok) { closeGroupDetail(); await reloadGroupsList(); }
        });
        if ($('#friends-group-add-btn')) $('#friends-group-add-btn').addEventListener('click', async () => {
            const select = $('#friends-group-add-select');
            const memberUid = select && select.value;
            if (!memberUid || !friendsState.openGroupId) return;
            const r = await friendsApi('add-to-group', {
                method: 'POST', body: { groupId: friendsState.openGroupId, memberUid },
            });
            if (r.ok) await reloadGroupsList();
        });
    }

    // ========== BATTLE SYSTEM (Real-time Firebase) ==========
    const RTDB = 'https://simulatecubing-default-rtdb.firebaseio.com';

    // Battle room chat state (RTDB-backed, polled every 3s)
    let battleChatInterval = null;
    let battleChatLastTimestamp = 0;
    let battleChatRoomId = null;
    let battleChatSeenIds = new Set();

    // Spam guards for room creation.
    const BATTLE_ROOM_NAME_MIN = 3;
    const BATTLE_ROOM_NAME_MAX = 40;
    const BATTLE_ROOM_COOLDOWN_MS = 30000;
    const BATTLE_ROOM_LAST_KEY = 'chq_last_room_created';

    // Spam guards for the room chat.
    const BATTLE_CHAT_MAX_RENDERED = 100;   // messages kept in the DOM
    const BATTLE_CHAT_MAX_LEN = 300;        // characters per message
    const BATTLE_CHAT_MIN_GAP_MS = 1200;    // minimum gap between sends
    let battleChatLastSentAt = 0;
    let battleChatLastSentText = '';
    const BATTLE_PATH = '/battle/rooms';

    const BATTLE_EVENTS = {
        '3x3':   { label: '3x3',      puzzle: '3x3x3',    color: '#FF6B35' },
        '2x2':   { label: '2x2',      puzzle: '2x2x2',    color: '#F7C948' },
        '4x4':   { label: '4x4',      puzzle: '4x4x4',    color: '#2ECC71' },
        '5x5':   { label: '5x5',      puzzle: '5x5x5',    color: '#3498DB' },
        '6x6':   { label: '6x6',      puzzle: '6x6x6',    color: '#9B59B6' },
        '7x7':   { label: '7x7',      puzzle: '7x7x7',    color: '#1ABC9C' },
        'oh':    { label: 'OH',        puzzle: '3x3x3',    color: '#E74C3C' },
        'clock': { label: 'Clock',     puzzle: 'clock',    color: '#FF9FF3' },
        'mega':  { label: 'Mega',      puzzle: 'megaminx', color: '#FEA47F' },
        'pyra':  { label: 'Pyra',      puzzle: 'pyraminx', color: '#6C5CE7' },
        'skewb': { label: 'Skewb',     puzzle: 'skewb',    color: '#00CEC9' },
        'sq1':   { label: 'Sq-1',      puzzle: 'square1',  color: '#FDCB6E' },
    };

    // ----- Firebase REST helpers -----
    //
    // These used to `return await r.json()` whatever the HTTP status, so a
    // Firebase refusal — `401 {"error":"Permission denied"}` — came back
    // looking exactly like data. Nothing logged, nothing surfaced, and the
    // callers went on to read `.name` off an error body.
    //
    // The visible cost was battles: the lobby rendered "No rooms found."
    // for a database that was actually refusing to answer, and creating a
    // room said "try again" for a permission error that retrying can never
    // fix. Every other unauthenticated path — records, algorithms, timer
    // sync — failed the same silent way.
    //
    // The signatures are unchanged (a value, or null) so no call site has
    // to change; the difference is that a refusal is now null instead of a
    // plausible-looking object, and it is recorded.

    // Last failure seen, for callers that want to say WHY rather than just
    // that something went wrong. 'denied' means the rules refused us —
    // a configuration answer, not a transient one.
    let fbLastError = null;
    function fbError() { return fbLastError; }

    async function fbRequest(method, path, data) {
        const opts = { method };
        if (data !== undefined) {
            opts.headers = { 'Content-Type': 'application/json' };
            opts.body = JSON.stringify(data);
        }

        // Battle data is routed through our serverless gateway. The
        // browser must not carry the Firebase database credential, and
        // the database rules intentionally reject anonymous writes.
        const isBattlePath = path === '/battle/rooms'
            || path.startsWith('/battle/rooms/')
            || path === '/battle_chats'
            || path.startsWith('/battle_chats/');

        let r;
        try {
            if (isBattlePath) {
                // Creating a room needs an account; everything else here
                // is open to guests. The header goes on every call rather
                // than only that one, so the server can tell who is acting
                // without the client deciding when it matters.
                const headers = { 'Content-Type': 'application/json' };
                const token = (typeof authToken === 'function') && authToken();
                if (token) headers.Authorization = `Bearer ${token}`;
                const guest = (typeof battleGuestKey === 'function') && battleGuestKey();
                if (guest) headers['X-CHQ-Guest'] = guest;
                r = await fetch('/api/battle', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ method, path, data })
                });
            } else {
                r = await fetch(`${RTDB}${path}.json`, opts);
            }
        } catch (e) {
            fbLastError = 'network';
            console.error(`[fb] ${method} ${path} → network error`, e);
            return null;
        }

        if (!r.ok) {
            let body = '';
            try { body = (await r.text()).slice(0, 200); } catch (e) { /* nothing to add */ }
            // 401/403 is the rules refusing us. Worth its own kind: it is
            // the one failure where "try again" is actively wrong advice.
            //
            // So is a 404 on a battle path. That path does not address a
            // room — it addresses /api/battle — so a 404 means the gateway
            // itself is not there, which is what happened when the client
            // was switched over to it before the endpoint existed: every
            // room creation failed, and the only thing on screen was
            // "try again". Its own kind, so it can say so.
            fbLastError = (r.status === 401 || r.status === 403) ? 'denied'
                : (isBattlePath && r.status === 404) ? 'no_gateway'
                : 'error';
            // The gateway's own answer about a room, not a refusal of the database.
            if (isBattlePath && body.includes('"wrong_password"')) fbLastError = 'wrong_password';
            console.error(`[fb] ${method} ${path} → HTTP ${r.status} ${body}`);
            return null;
        }

        let json;
        try { json = await r.json(); } catch (e) {
            fbLastError = 'error';
            console.error(`[fb] ${method} ${path} → unreadable response`, e);
            return null;
        }

        // Belt and braces: some Firebase errors arrive with a 200. An
        // object whose only content is a string `error` is never real data
        // here — every node this app reads is a record or a map of them.
        if (json && typeof json === 'object' && typeof json.error === 'string'
            && Object.keys(json).length === 1) {
            fbLastError = /permission/i.test(json.error) ? 'denied' : 'error';
            console.error(`[fb] ${method} ${path} → ${json.error}`);
            return null;
        }

        fbLastError = null;
        return json;
    }

    function fbGet(path)          { return fbRequest('GET', path); }
    function fbSet(path, data)    { return fbRequest('PUT', path, data); }
    function fbUpdate(path, data) { return fbRequest('PATCH', path, data); }
    function fbPush(path, data)   { return fbRequest('POST', path, data); } // { name: "-NxyzId" }
    function fbDelete(path)       { return fbRequest('DELETE', path); }

    // ----- User identity -----
    // What a guest is recognised by: a random secret, sent only to our own
    // server, which answers with the public id it stands for (the one in
    // battleState.userId). Ids saved here by older versions are too short
    // to be one, so they are replaced.
    let battleGuestMem = null;      // when the browser keeps no storage
    function battleGuestKey() {
        let key = battleGuestMem;
        try { key = localStorage.getItem('battle_uid') || key; } catch (e) { /* private mode */ }
        if (!/^[A-Za-z0-9_-]{24,64}$/.test(key || '')) {
            key = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
            try { localStorage.setItem('battle_uid', key); } catch (e) { /* private mode */ }
        }
        battleGuestMem = key;
        return key;
    }

    // ----- State -----
    const battleState = {
        initialized: false,
        filterEvent: 'all',
        currentRoomId: null,
        userId: null,          // who we are in the room, as the server says
        isHost: false,
        lobbyPollId: null,
        roomPollId: null,
        timerRunning: false,
        timerArmed: false,
        spaceHeld: false,
        spaceHoldTimeout: null,
        startTime: null,
        timerInterval: null,
        pendingRoomId: null,
        currentRoomData: null,
        inputMode: 'keyboard', // 'keyboard' | 'typing'
        lastSeenScrambleIndex: -1,
        autoAdvancedIndex: -1,
        lastLobbyData: null,
        lobbyDrawn: false,
    };

    // ----- Scramble generator -----
    // Battle scrambles use the shared engine (battle event ids like '3x3',
    // 'oh', 'mega', 'pyra' are normalized inside ScrambleEngine).
    async function generateBattleScramble(event) {
        if (window.ScrambleEngine) return window.ScrambleEngine.get(event);
        return 'R U R\' U\'';
    }

    function battleFormatTime(ms) {
        if (ms >= 60000) { const m = Math.floor(ms/60000), s = ((ms%60000)/1000).toFixed(2); return `${m}:${parseFloat(s)<10?'0':''}${s}`; }
        return (ms/1000).toFixed(2);
    }

    // ----- Init -----
    function initBattle() {
        if ($('#battle-room-view')) $('#battle-room-view').style.display = 'none';

        if ($('#battle-lobby')) $('#battle-lobby').style.display = 'block';

        if (!battleState.initialized) {
            battleState.initialized = true;
            bindBattleEvents();
            document.addEventListener('keydown', battleKeyDown);
            document.addEventListener('keyup', battleKeyUp);
        }
        loadBattleLobby();
        startLobbyPolling();
    }

    // ----- Lobby polling -----
    function startLobbyPolling() {
        stopRoomPolling();
        if (battleState.lobbyPollId) clearInterval(battleState.lobbyPollId);
        battleState.lobbyPollId = setInterval(() => {
            if (state.currentView !== 'battle' || battleState.currentRoomId) {
                clearInterval(battleState.lobbyPollId);
                battleState.lobbyPollId = null;
                return;
            }
            loadBattleLobby();
        }, 4000);
    }
    function stopLobbyPolling() {
        if (battleState.lobbyPollId) { clearInterval(battleState.lobbyPollId); battleState.lobbyPollId = null; }
    }

    // ----- Room polling -----
    function startRoomPolling(roomId) {
        stopLobbyPolling();
        if (battleState.roomPollId) clearInterval(battleState.roomPollId);
        battleState.roomPollId = setInterval(async () => {
            if (state.currentView !== 'battle' || battleState.currentRoomId !== roomId) {
                clearInterval(battleState.roomPollId);
                battleState.roomPollId = null;
                return;
            }
            const data = await fbGet(`${BATTLE_PATH}/${roomId}`);
            if (!data) { leaveBattleRoom(); return; }
            // Avoid re-rendering identical room data to reduce DOM churn
            const dataHash = JSON.stringify(data);
            if (battleState.currentRoomData && battleState.currentRoomDataHash === dataHash) {
                return;
            }
            battleState.currentRoomData = data;
            battleState.currentRoomDataHash = dataHash;
            renderBattleRoomView(data);
            // Auto-advance: when all players submitted, host creates next scramble
            if (battleState.isHost && data.currentScrambleIndex !== undefined) {
                const currentIdx = data.currentScrambleIndex || 0;
                if (currentIdx > battleState.autoAdvancedIndex) {
                    const members = data.members || {};
                    const playerIds = Object.keys(members);
                    const event = data.event || '3x3';
                    const eventSolves = ((data.solves || {})[event]) || {};
                    const allSubmitted = playerIds.length > 0 && playerIds.every(pid => {
                        const s = (eventSolves[currentIdx] || {})[pid];
                        return s && s.time > 0;
                    });
                    if (allSubmitted) {
                        const newIdx = currentIdx + 1;
                        const scramble = await generateBattleScramble(event);
                        await fbPush(`${BATTLE_PATH}/${roomId}/scramble`, { index: newIdx, scramble });
                        battleState.autoAdvancedIndex = currentIdx;
                    }
                }
            }
        }, 2000);
    }
    function stopRoomPolling() {
        if (battleState.roomPollId) { clearInterval(battleState.roomPollId); battleState.roomPollId = null; }
    }

    // ----- Load lobby -----
    async function loadBattleLobby() {
        const grid = $('#battle-rooms-grid');
        if (!grid) return;
        
        const refreshIcon = $('#battle-refresh-btn') ? $('#battle-refresh-btn').querySelector('svg') : null;
        if (refreshIcon) refreshIcon.classList.add('spinning-icon');
        
        const data = await fbGet(BATTLE_PATH);
        // Captured here rather than read inside the render, because the
        // lobby is also redrawn on a language change — by which time some
        // other request will have cleared the flag. An empty database and
        // a refusing one both arrive as null and must not look alike.
        battleState.lobbyError = data === null ? fbError() : null;
        renderBattleLobby(data);

        if (refreshIcon) refreshIcon.classList.remove('spinning-icon');
    }

    function renderBattleLobby(data) {
        const grid = $('#battle-rooms-grid');
        if (!grid) return;
        // Kept so the lobby can be redrawn on a language change without
        // waiting for the next poll.
        battleState.lastLobbyData = data;
        battleState.lobbyDrawn = true;

        // Prune stale rooms (inactive >30 min)
        const rooms = [];
        if (data) {
            const now = Date.now();
            Object.entries(data).forEach(([id, room]) => {
                if (!room || (now - (room.updatedAt || room.createdAt || 0) > 30 * 60 * 1000)) return;
                rooms.push({ id, ...room });
            });
        }

        const filter = battleState.filterEvent;
        const visible = filter === 'all' ? rooms : rooms.filter(r => r.event === filter);

        // A database that refused to answer is not an empty lobby, and
        // showing "No rooms found." for it is how this went unnoticed:
        // the failure was indistinguishable from a quiet evening.
        if (battleState.lobbyError) {
            const why = battleState.lobbyError === 'denied'
                ? i18nT('battle.roomsDenied',
                    'The rooms database is refusing connections, so battles are unavailable right now. This is a server setting, not something you can fix — please report it.')
                : battleState.lobbyError === 'no_gateway'
                ? i18nT('battle.roomsNoGateway',
                    'The rooms service is not running on this deployment, so battles are unavailable right now. This is a server setting, not something you can fix — please report it.')
                : i18nT('battle.roomsUnreachable',
                    "Couldn't reach the rooms database. Check your connection and refresh.");
            grid.innerHTML = `<div class="battle-empty-state">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                <p>${esc(why)}</p>
            </div>`;
            return;
        }

        if (visible.length === 0) {
            grid.innerHTML = `<div class="battle-empty-state">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                <p>${esc(i18nT('battle.noRooms', 'No rooms found.'))} <button class="btn btn-primary" style="margin-left:8px;" onclick="document.getElementById('battle-create-room-btn').click()">${esc(i18nT('battle.createOne', 'Create one!'))}</button></p>
            </div>`;
            return;
        }

        const LOCK_CLOSED = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
        const LOCK_OPEN   = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`;

        grid.innerHTML = visible.map(room => {
            const evtInfo = BATTLE_EVENTS[room.event] || { label: room.event || '?', color: '#888' };
            const memberCount = room.members ? Object.keys(room.members).length : 0;

            return `<div class="battle-room-card" data-room-id="${room.id}" style="--evt-color:${evtInfo.color}">
                <div class="battle-privacy-badge ${room.isPrivate ? 'is-private' : 'is-public'}">
                    ${room.isPrivate ? LOCK_CLOSED : LOCK_OPEN}
                    <span>${esc(room.isPrivate ? i18nT('battle.privateRoom', 'Private Room') : i18nT('battle.publicRoom', 'Public Room'))}</span>
                </div>
                <div class="battle-room-card-event" style="background:${evtInfo.color}22;color:${evtInfo.color};border-color:${evtInfo.color}44">${esc(evtInfo.label)}</div>
                <div class="battle-room-card-name">${esc(room.name || i18nT('battle.unnamedRoom', 'Unnamed Room'))}</div>
                <div class="battle-room-card-host">${esc(i18nT('battle.host', 'Host'))}: ${esc(room.hostName || i18nT('battle.unknown', 'Unknown'))}</div>
                <div class="battle-room-card-footer">
                    <div class="battle-room-card-players">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
                        ${esc((memberCount === 1 ? i18nT('battle.player', '{n} player') : i18nT('battle.players', '{n} players')).replace('{n}', memberCount))}
                    </div>
                    <div class="battle-room-card-status battle-status--waiting">${esc(i18nT('battle.active', 'Active'))}</div>
                </div>
                <button class="battle-join-btn" data-room-id="${room.id}">
                    ${room.isPrivate ? '🔒 ' + esc(i18nT('battle.join', 'Join')) : esc(i18nT('battle.join', 'Join')) + ' →'}
                </button>
            </div>`;
        }).join('');

        $$('.battle-join-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const roomId = btn.dataset.roomId;
                const room = visible.find(r => r.id === roomId);
                if (!room) return;
                if (room.isPrivate) {
                    battleState.pendingRoomId = roomId;
                    $('#battle-pw-input').value = '';
                    $('#battle-pw-error').style.display = 'none';
                    $('#battle-password-modal').style.display = 'flex';
                } else {
                    joinBattleRoom(roomId);
                }
            });
        });
    }

    // Inline validation for the create-room dialog. The message sits next to
    // the field so it is visible while typing, and a toast still fires for
    // anyone whose attention is elsewhere on the page.
    function showCreateRoomError(msg, focusSel) {
        const box = $('#battle-create-error');
        const text = $('#battle-create-error-text');
        if (box && text) {
            text.textContent = msg;
            box.style.display = 'flex';
        }
        if (focusSel) {
            const field = $(focusSel);
            if (field) { field.classList.add('is-invalid'); field.focus(); }
        }
        showToast(msg, 'error');
    }

    function clearCreateRoomError() {
        const box = $('#battle-create-error');
        if (box) box.style.display = 'none';
        ['#battle-room-name-input', '#battle-room-password'].forEach(sel => {
            const f = $(sel);
            if (f) f.classList.remove('is-invalid');
        });
    }

    // ----- Bind static events -----
    function bindBattleEvents() {
        const kbMode = $('#battle-keyboard-mode');
        if (kbMode) {
            kbMode.addEventListener('touchstart', battlePointerDown, { passive: false });
            kbMode.addEventListener('touchend', battlePointerUp, { passive: false });
            kbMode.addEventListener('touchcancel', battlePointerUp, { passive: false });
            kbMode.addEventListener('mousedown', battlePointerDown);
            kbMode.addEventListener('mouseup', battlePointerUp);
            kbMode.addEventListener('mouseleave', battlePointerUp);
        }

        // Refresh button
        $('#battle-refresh-btn').addEventListener('click', loadBattleLobby);

        // Create room
        $('#battle-create-room-btn').addEventListener('click', () => {
            // Rooms belong to an account. Joining, solving and chatting
            // stay open to guests, so this is the only door with a lock
            // on it — and the server enforces the same rule, because a
            // check that lives only in the browser is not a rule.
            if (!isSignedIn()) {
                showToast(i18nT('toast.signInToCreate',
                    'Sign in to create a battle room — joining one stays open to everyone.'), 'info');
                openLoginModal();
                return;
            }
            $('#battle-room-name-input').value = '';
            $('#battle-room-password').value = '';
            clearCreateRoomError();
            $('#battle-password-group').style.display = 'none';
            $('#battle-vis-public').classList.add('active');
            $('#battle-vis-private').classList.remove('active');
            $('#battle-create-modal').style.display = 'flex';
        });
        $('#battle-room-name-input').addEventListener('input', clearCreateRoomError);
        $('#battle-room-password').addEventListener('input', clearCreateRoomError);
        $('#battle-create-close').addEventListener('click', () => $('#battle-create-modal').style.display = 'none');
        $('#battle-create-cancel').addEventListener('click', () => $('#battle-create-modal').style.display = 'none');

        $('#battle-vis-public').addEventListener('click', () => {
            $('#battle-vis-public').classList.add('active');
            $('#battle-vis-private').classList.remove('active');
            $('#battle-password-group').style.display = 'none';
        });
        $('#battle-vis-private').addEventListener('click', () => {
            $('#battle-vis-private').classList.add('active');
            $('#battle-vis-public').classList.remove('active');
            $('#battle-password-group').style.display = 'block';
        });

        $('#battle-create-confirm').addEventListener('click', async () => {
            const name = $('#battle-room-name-input').value.trim().replace(/\s+/g, ' ');
            if (name.length < BATTLE_ROOM_NAME_MIN) {
                showCreateRoomError(
                    i18nT('toast.roomNameShort', 'Room name needs at least {n} characters').replace('{n}', BATTLE_ROOM_NAME_MIN),
                    '#battle-room-name-input');
                return;
            }
            if (name.length > BATTLE_ROOM_NAME_MAX) {
                showCreateRoomError(
                    i18nT('toast.roomNameLong', 'Room name can be at most {n} characters').replace('{n}', BATTLE_ROOM_NAME_MAX),
                    '#battle-room-name-input');
                return;
            }
            // Cooldown between room creations, so the list can't be flooded
            // by one person hammering the button.
            const lastCreated = Number(localStorage.getItem(BATTLE_ROOM_LAST_KEY) || 0);
            const waitMs = BATTLE_ROOM_COOLDOWN_MS - (Date.now() - lastCreated);
            if (waitMs > 0) {
                showCreateRoomError(
                    i18nT('toast.roomCooldown', 'Please wait {n}s before creating another room').replace('{n}', Math.ceil(waitMs / 1000)));
                return;
            }
            const isPrivate = $('#battle-vis-private').classList.contains('active');
            const password = $('#battle-room-password').value.trim();
            if (isPrivate && !password) {
                showCreateRoomError(i18nT('toast.needPassword', 'Please set a password'), '#battle-room-password');
                return;
            }
            clearCreateRoomError();

            const initialEvent = '3x3';

            // The loading state goes up BEFORE the scramble, not after.
            // ScrambleEngine.get never rejects, but it can take tens of
            // seconds — two attempts per CDN, loading a WASM solver — and
            // until now that whole wait happened with the button still
            // idle. Clicking "Create" and watching nothing happen is
            // indistinguishable from a button that does not work.
            const confirmLabel = $('#battle-create-confirm-label');
            $('#battle-create-confirm').disabled = true;
            confirmLabel.textContent = i18nT('battle.creating', 'Creating...');

            let result = null;
            try {
                const scramble = await generateBattleScramble(initialEvent);
                result = await fbPush(BATTLE_PATH, {
                    name, isPrivate,
                    password: isPrivate ? password : null,
                    event: initialEvent,
                    scramble
                });
            } finally {
                // In a finally so the button never stays stuck on
                // "Creating..." if anything above throws.
                $('#battle-create-confirm').disabled = false;
                confirmLabel.textContent = i18nT('battle.createRoom', 'Create Room');
            }

            if (!result || !result.name) {
                // "Try again" is the wrong advice for a permission error —
                // retrying it never once works, and sending someone round
                // that loop is how a server misconfiguration gets mistaken
                // for a flaky button.
                const kind = fbError();
                showCreateRoomError(kind === 'denied'
                    ? i18nT('toast.roomCreateDenied',
                        'The rooms database refused to save this room. That is a server setting on our side — please report it.')
                    : kind === 'no_gateway'
                    ? i18nT('toast.roomCreateNoGateway',
                        'The rooms service is not running on this deployment, so rooms cannot be saved. That is on our side — please report it.')
                    : i18nT('toast.roomCreateFailed', 'Failed to create room. Try again.'));
                return;
            }
            try { localStorage.setItem(BATTLE_ROOM_LAST_KEY, String(Date.now())); } catch (e) { /* private mode */ }
            $('#battle-create-modal').style.display = 'none';
            await enterBattleRoom(result.name, result);
        });

        // Password modal
        $('#battle-pw-close').addEventListener('click', () => { $('#battle-password-modal').style.display = 'none'; battleState.pendingRoomId = null; });
        $('#battle-pw-cancel').addEventListener('click', () => { $('#battle-password-modal').style.display = 'none'; battleState.pendingRoomId = null; });
        $('#battle-pw-confirm').addEventListener('click', async () => {
            const roomId = battleState.pendingRoomId;
            if (!roomId) return;
            const room = await fbGet(`${BATTLE_PATH}/${roomId}`);
            if (!room) { showToast(i18nT('toast.roomNotFound', 'Room not found'), 'error'); return; }
            const entered = $('#battle-pw-input').value;
            $('#battle-pw-error').style.display = 'none';
            // Enter presses this button too: one answer at a time.
            $('#battle-pw-confirm').disabled = true;
            const wrong = await joinBattleRoom(roomId, entered) === 'wrong_password';
            $('#battle-pw-confirm').disabled = false;
            $(wrong ? '#battle-pw-error' : '#battle-password-modal').style.display = wrong ? 'flex' : 'none';
        });
        $('#battle-pw-input').addEventListener('keydown', e => { if (e.key === 'Enter') $('#battle-pw-confirm').click(); });

        // Event filter chips
        $$('.battle-filter-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                $$('.battle-filter-chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                battleState.filterEvent = chip.dataset.event;
                loadBattleLobby();
            });
        });

        // Leave room
        $('#battle-leave-btn').addEventListener('click', leaveBattleRoom);

        // Battle room chat: send on click + Enter key
        const bcSend = $('#battle-chat-send-btn');
        if (bcSend) bcSend.addEventListener('click', sendBattleChatMessage);
        const bcInput = $('#battle-chat-input');
        if (bcInput) {
            bcInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendBattleChatMessage();
                }
            });
        }

        // In-room: event chips (host only)
        $$('.battle-event-chip').forEach(chip => {
            chip.addEventListener('click', async () => {
                if (!battleState.isHost) return;
                const newEvent = chip.dataset.event;
                const roomId = battleState.currentRoomId;
                if (!roomId) return;
                const scramble = await generateBattleScramble(newEvent);
                await fbPush(`${BATTLE_PATH}/${roomId}/event`, { event: newEvent, scramble });
                // Update local UI immediately
                $$('.battle-event-chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
            });
        });

        // New scramble button (host only)
        $('#battle-new-scramble-btn').addEventListener('click', async () => {
            if (!battleState.isHost) return;
            const roomId = battleState.currentRoomId;
            const roomData = battleState.currentRoomData;
            if (!roomId || !roomData) return;
            const event = roomData.event || '3x3';
            const newIdx = (roomData.currentScrambleIndex || 0) + 1;
            const scramble = await generateBattleScramble(event);
            await fbPush(`${BATTLE_PATH}/${roomId}/scramble`, { index: newIdx, scramble });
        });
    }

    // ----- Join room -----
    // Answers 'wrong_password' when that is why it did not happen.
    async function joinBattleRoom(roomId, password) {
        const joined = await fbPush(`${BATTLE_PATH}/${roomId}/join`, { password: password || null });
        if (!joined && fbError() === 'wrong_password') return 'wrong_password';
        if (!joined) { showToast(i18nT('toast.roomJoinFailed', 'Could not join room'), 'error'); return; }
        await enterBattleRoom(roomId, joined);
    }

    // ----- Enter room view -----
    // `uid` is who we are in the room; both come from the server.
    async function enterBattleRoom(roomId, { uid: userId, room: roomData }) {
        battleState.userId = userId;
        battleState.currentRoomId = roomId;
        battleState.isHost = (roomData.host === userId);
        battleState.currentRoomData = roomData;
        battleState.autoAdvancedIndex = -1;

        // Reset timer
        clearInterval(battleState.timerInterval);
        battleState.timerRunning = false;
        battleState.timerArmed = false;
        const timeEl = $('#battle-timer-time');
        if (timeEl) { timeEl.textContent = '0.00'; timeEl.className = 'battle-timer-time'; }
        if ($('#battle-timer-status')) { $('#battle-timer-status').textContent = i18nT('battle.holdSpace', 'Hold Space to start timer'); $('#battle-timer-status').style.color = ''; }

        // Show/hide room UI
        if ($('#battle-lobby')) $('#battle-lobby').style.display = 'none';
        if ($('#battle-room-view')) $('#battle-room-view').style.display = 'flex';

        // Start chat polling for this room
        if (typeof loadBattleChat === 'function') {
            const _chatRoomId = (typeof battleState !== 'undefined' && battleState && battleState.currentRoomId) || null;
            if (_chatRoomId) loadBattleChat(_chatRoomId);
        }

        initBattleInputModeButtons();

        // Init and default mode to keyboard
        initBattleInputModeButtons();
        setBattleInputMode('keyboard');

        // Host controls
        const newScrambleBtn = $('#battle-new-scramble-btn');
        if (newScrambleBtn) newScrambleBtn.style.display = battleState.isHost ? 'flex' : 'none';

        // Enable/disable event chips based on host status
        $$('.battle-event-chip').forEach(c => {
            c.disabled = !battleState.isHost;
            c.style.opacity = battleState.isHost ? '1' : '0.5';
            c.style.cursor = battleState.isHost ? 'pointer' : 'default';
        });

        renderBattleRoomView(roomData);
        startRoomPolling(roomId);
    }


    // ----- Render room view from data -----
    function renderBattleRoomView(roomData) {
        if (!roomData) return;
        const userId = battleState.userId;
        const event = roomData.event || '3x3';
        const evtInfo = BATTLE_EVENTS[event] || { label: event, puzzle: '3x3x3', color: '#888' };
        const currentIdx = roomData.currentScrambleIndex || 0;
        const scrambles = roomData.scrambles || {};
        const members = roomData.members || {};

        // Top bar
        if ($('#battle-room-name-display')) $('#battle-room-name-display').textContent = roomData.name || 'Room';
        const badge = $('#battle-room-event-badge');
        if (badge) {
            badge.textContent = evtInfo.label;
            badge.style.background = evtInfo.color + '22';
            badge.style.color = evtInfo.color;
        }
        if ($('#battle-scores-event-label')) $('#battle-scores-event-label').textContent = `(${evtInfo.label})`;

        // Event chips
        $$('.battle-event-chip').forEach(c => c.classList.toggle('active', c.dataset.event === event));

        // Scramble — from scrambles map (shared for all users)
        const scrambleEl = $('#battle-scramble-text');
        const currentScrambleObj = scrambles[currentIdx];
        const currentScramble = currentScrambleObj ? currentScrambleObj.scramble : null;
        if (scrambleEl) {
            scrambleEl.textContent = currentScramble || i18nT('battle.waitingScramble', 'Waiting for scramble...');
        }
        const twisty = $('#battle-twisty');
        if (twisty && currentScramble) {
            twisty.setAttribute('puzzle', evtInfo.puzzle);
            // Square-1 has no 2D net in the renderer — 3D (with back view).
            if (window.ScrambleEngine) window.ScrambleEngine.applyViz(twisty, evtInfo.puzzle);
            twisty.setAttribute('alg',
                window.ScrambleEngine ? window.ScrambleEngine.normalizeAlgFor(evtInfo.puzzle, currentScramble) : currentScramble);
        }

        // Auto-reset timer when scramble index changes
        if (currentIdx !== battleState.lastSeenScrambleIndex) {
            battleState.lastSeenScrambleIndex = currentIdx;
            clearInterval(battleState.timerInterval);
            battleState.timerRunning = false;
            const timeEl = $('#battle-timer-time');
            if (timeEl) { timeEl.textContent = '0.00'; timeEl.className = 'battle-timer-time'; }
            const statusEl = $('#battle-timer-status');
            if (statusEl) { statusEl.textContent = i18nT('battle.holdSpace', 'Hold Space to start timer'); statusEl.style.color = ''; }
            const typingDisp = $('#battle-typing-display');
            if (typingDisp) { typingDisp.textContent = '0.00'; typingDisp.className = 'battle-timer-time'; }
            const typingInp = $('#battle-typing-input');
            if (typingInp) typingInp.value = '';
        }

        // ---- Cross-table ----
        const tableWrap = $('#battle-cross-table-wrap');
        if (!tableWrap) return;

        // Ordered player IDs: host first, then others, me always highlighted
        const playerIds = Object.keys(members);
        if (playerIds.length === 0) { tableWrap.innerHTML = `<div class="battle-scores-empty">${esc(i18nT('battle.noPlayers', 'No players yet'))}</div>`; return; }

        // Get all scramble indices (newest first)
        const allIndices = Object.keys(scrambles).map(Number).sort((a,b) => b - a);
        const eventSolves = ((roomData.solves || {})[event]) || {};

        // Per-player stats across all scrambles
        function getPlayerTimes(pid) {
            const arr = [];
            allIndices.forEach(idx => {
                const s = (eventSolves[idx] || {})[pid];
                if (s && s.time > 0) arr.push({ idx, time: s.time });
            });
            return arr; // in newest-first order by allIndices
        }

        function calcAo(times, n) {
            // times: array of ms values (already in order, we take last n)
            if (times.length < n) return null;
            const slice = times.slice(0, n); // newest n
            const sorted = slice.slice().sort((a,b) => a-b);
            // Remove best and worst
            const trimmed = sorted.slice(1, -1);
            return trimmed.length ? trimmed.reduce((a,b)=>a+b,0)/trimmed.length : null;
        }

        const playerStats = {}; // pid -> { times, wins, mean, single, ao5, ao12, ao50, ao100 }
        playerIds.forEach(pid => {
            const entries = getPlayerTimes(pid);
            const times = entries.map(e => e.time);
            const sorted = times.slice().sort((a,b)=>a-b);
            playerStats[pid] = {
                times,
                wins: 0,
                mean: times.length ? times.reduce((a,b)=>a+b,0)/times.length : null,
                single: sorted[0] || null,
                ao5:   calcAo(times, 5),
                ao12:  calcAo(times, 12),
                ao50:  calcAo(times, 50),
                ao100: calcAo(times, 100),
            };
        });

        // Count wins per scramble
        allIndices.forEach(idx => {
            const rowData = eventSolves[idx] || {};
            let bestT = Infinity, bestPid = null;
            playerIds.forEach(pid => {
                const s = rowData[pid];
                if (s && s.time > 0 && s.time < bestT) { bestT = s.time; bestPid = pid; }
            });
            if (bestPid) playerStats[bestPid].wins++;
        });

        // Build table HTML
        const fmtStat = (ms) => ms !== null ? battleFormatTime(ms) : '—';

        let html = '<table class="bct">';

        // ---- Header: # | player names ----
        html += '<thead><tr class="bct-header-row"><th class="bct-th-num">#</th>';
        playerIds.forEach((pid, i) => {
            const m = members[pid] || {};
            const isMe = pid === userId;
            const isHost = pid === roomData.host;
            const color = `hsl(${(i * 67 + 180) % 360},55%,45%)`;
            html += `<th class="bct-th-player ${isMe ? 'bct-me' : ''}" style="--pcol:${color}">
                <span class="bct-player-dot" style="background:${color}"></span>
                ${esc(m.name || pid)}${isHost ? ' 👑' : ''}${isMe ? '<br><span class="bct-you-tag">(You)</span>' : ''}
            </th>`;
        });
        html += '</tr></thead><tbody>';

        // ---- Stats rows: mean, wins ----
        const statRows = [
            { label: 'mean',  get: (pid) => fmtStat(playerStats[pid].mean) },
            { label: 'wins',  get: (pid) => playerStats[pid].wins || 0 },
        ];
        statRows.forEach(row => {
            html += `<tr class="bct-stat-row"><td class="bct-td-num">${row.label}</td>`;
            playerIds.forEach(pid => {
                const val = row.get(pid);
                const isBest = row.label === 'mean'
                    ? playerStats[pid].mean !== null && playerIds.every(p2 => p2 === pid || playerStats[p2].mean === null || playerStats[pid].mean <= playerStats[p2].mean)
                    : row.label === 'wins'
                    ? playerIds.every(p2 => p2 === pid || (playerStats[pid].wins || 0) >= (playerStats[p2].wins || 0))
                    : false;
                html += `<td class="bct-td-stat ${isBest && playerIds.length > 1 ? 'bct-best-stat' : ''}">${val}</td>`;
            });
            html += '</tr>';
        });

        // ---- Divider ----
        html += `<tr class="bct-divider-row"><td colspan="${playerIds.length + 1}"></td></tr>`;

        // ---- Solve rows (newest first) ----
        if (allIndices.length === 0) {
            html += `<tr><td colspan="${playerIds.length + 1}" class="bct-empty">${esc(i18nT('battle.noSolvesTable', 'No solves yet — solve the scramble!'))}</td></tr>`;
        } else {
            allIndices.forEach(idx => {
                const rowData = eventSolves[idx] || {};
                const isCurrent = idx === currentIdx;

                // Find winner of this scramble
                let bestT = Infinity, bestPid = null;
                playerIds.forEach(pid => {
                    const s = rowData[pid];
                    if (s && s.time > 0 && s.time < bestT) { bestT = s.time; bestPid = pid; }
                });

                html += `<tr class="bct-row ${isCurrent ? 'bct-current' : ''}">`;
                html += `<td class="bct-td-num">${idx + 1}${isCurrent ? '<span class="bct-current-dot"></span>' : ''}</td>`;
                playerIds.forEach(pid => {
                    const s = rowData[pid];
                    const hasSolve = s && s.time > 0;
                    const isWinner = pid === bestPid && hasSolve && playerIds.length > 1;
                    const isMe = pid === userId;
                    html += `<td class="bct-td-time ${isWinner ? 'bct-winner' : ''} ${isMe ? 'bct-me-time' : ''} ${!hasSolve && isCurrent ? 'bct-pending' : ''}">
                        ${hasSolve ? battleFormatTime(s.time) : (isCurrent ? '·' : '')}
                    </td>`;
                });
                html += '</tr>';
            });
        }

        // ---- Footer: single, ao5, ao12, ao50, ao100 ----
        html += `<tr class="bct-divider-row"><td colspan="${playerIds.length + 1}"></td></tr>`;
        ['single','ao5','ao12','ao50','ao100'].forEach(stat => {
            html += `<tr class="bct-footer-row"><td class="bct-td-num">${stat}</td>`;
            playerIds.forEach(pid => {
                const val = playerStats[pid][stat];
                // Best among players who have this stat
                const vals = playerIds.map(p => playerStats[p][stat]).filter(v => v !== null);
                const isBest = val !== null && (vals.length === 0 || val <= Math.min(...vals)) && playerIds.length > 1;
                html += `<td class="bct-td-stat ${isBest ? 'bct-best-stat' : ''}">${fmtStat(val)}</td>`;
            });
            html += '</tr>';
        });

        html += '</tbody></table>';
        tableWrap.innerHTML = html;
    }

    // ----- Leave room -----
    async function leaveBattleRoom() {
        const roomId = battleState.currentRoomId;

        clearInterval(battleState.timerInterval);
        battleState.timerRunning = false;
        stopRoomPolling();

        if (roomId) {
            // The server hands the room to somebody else when the host
            // leaves, and closes it after the last one.
            await fbPush(`${BATTLE_PATH}/${roomId}/leave`, {});
        }

        battleState.currentRoomId = null;
        battleState.userId = null;
        battleState.isHost = false;
        battleState.currentRoomData = null;
        battleState.currentRoomDataHash = null;
        battleState.autoAdvancedIndex = -1;

        if ($('#battle-room-view')) $('#battle-room-view').style.display = 'none';

        // Stop chat polling
        stopBattleChat();
        if ($('#battle-lobby')) $('#battle-lobby').style.display = 'block';

        loadBattleLobby();
        startLobbyPolling();
    }

    // ----- Timer keyboard handling -----
    // ---- Input mode switching (Keyboard / Typing) ----
    function setBattleInputMode(mode) {
        // mode: 'keyboard' | 'typing'
        battleState.inputMode = mode;
        const kbMode  = $('#battle-keyboard-mode');
        const tyMode  = $('#battle-typing-mode');
        const kbBtn   = $('#battle-mode-keyboard');
        const tyBtn   = $('#battle-mode-typing');

        if (mode === 'keyboard') {
            if (kbMode) kbMode.style.display = '';
            if (tyMode) tyMode.style.display = 'none';
            if (kbBtn) kbBtn.classList.add('active');
            if (tyBtn) tyBtn.classList.remove('active');
        } else {
            if (kbMode) kbMode.style.display = 'none';
            if (tyMode) { tyMode.style.display = 'flex'; }
            if (tyBtn) tyBtn.classList.add('active');
            if (kbBtn) kbBtn.classList.remove('active');
            const inp = $('#battle-typing-input');
            if (inp) { inp.value = ''; inp.focus(); }
            const disp = $('#battle-typing-display');
            if (disp) { disp.textContent = '0.00'; disp.className = 'battle-timer-time'; }
        }
        // Stop any running timer when switching
        if (battleState.timerRunning) {
            clearInterval(battleState.timerInterval);
            battleState.timerRunning = false;
        }
    }

    function initBattleInputModeButtons() {
        const kbBtn = $('#battle-mode-keyboard');
        const tyBtn = $('#battle-mode-typing');
        if (kbBtn && !kbBtn._bound) {
            kbBtn._bound = true;
            kbBtn.addEventListener('click', () => setBattleInputMode('keyboard'));
        }
        if (tyBtn && !tyBtn._bound) {
            tyBtn._bound = true;
            tyBtn.addEventListener('click', () => setBattleInputMode('typing'));
        }

        // Typing input — parse time on every keystroke
        const inp = $('#battle-typing-input');
        const disp = $('#battle-typing-display');
        if (inp && !inp._bound) {
            inp._bound = true;
            inp.addEventListener('input', () => {
                const parsed = parseTypedTime(inp.value);
                if (disp) {
                    disp.textContent = parsed !== null ? battleFormatTime(parsed) : inp.value || '0.00';
                    disp.className = 'battle-timer-time' + (parsed !== null ? ' pb' : '');
                }
            });
            inp.addEventListener('keydown', e => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const submitBtn = $('#battle-typing-submit');
                    if (submitBtn) submitBtn.click();
                }
            });
        }

        const submitBtn = $('#battle-typing-submit');
        if (submitBtn && !submitBtn._bound) {
            submitBtn._bound = true;
            submitBtn.addEventListener('click', async () => {
                const inp2 = $('#battle-typing-input');
                if (!inp2) return;
                const parsed = parseTypedTime(inp2.value);
                if (parsed === null || parsed <= 0) {
                    showToast(i18nT('toast.badTimeFormat', 'Invalid time format. Use digits: 1234 = 12.34s'), 'error');
                    return;
                }
                await submitBattleSolve(parsed);
                inp2.value = '';
                const disp2 = $('#battle-typing-display');
                if (disp2) { disp2.textContent = '0.00'; disp2.className = 'battle-timer-time'; }
            });
        }
    }

    // Parse typed time: digits only, interpreted as centiseconds
    // "1234" → 12.34s = 12340ms
    // "10234" → 1:02.34 = 62340ms
    // "12345" → 1:23.45 = 83450ms
    function parseTypedTime(raw) {
        const digits = raw.replace(/\D/g, '');
        if (!digits || digits.length === 0) return null;
        const n = parseInt(digits, 10);
        // interpret as centiseconds (last 2 digits = cs, rest = seconds)
        const cs = n % 100;
        const totalSec = Math.floor(n / 100);
        const ms = totalSec * 1000 + cs * 10;
        if (ms <= 0 || ms > 3600000) return null; // sanity: >0 and <1hr
        return ms;
    }

    // ---- Keyboard timer ----
    function battleKeyDown(e) {
        if (state.currentView !== 'battle') return;
        if (!battleState.currentRoomId) return;
        if (battleState.inputMode !== 'keyboard') return;
        if (e.code !== 'Space') return;
        // Don't intercept if focus is on an input
        if (document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) return;
        e.preventDefault();

        if (battleState.timerRunning) {
            stopBattleTimer();
        } else if (!battleState.spaceHeld) {
            battleState.spaceHeld = true;
            battleState.timerArmed = false;
            const statusEl = $('#battle-timer-status');
            if (statusEl) { statusEl.textContent = i18nT('battle.holding', 'Holding...'); statusEl.style.color = '#F1C40F'; }
            battleState.spaceHoldTimeout = setTimeout(() => {
                battleState.timerArmed = true;
                if (statusEl) { statusEl.textContent = i18nT('battle.release', 'Release to start!'); statusEl.style.color = '#2ECC71'; }
            }, 500);
        }
    }

    function battleKeyUp(e) {
        if (state.currentView !== 'battle') return;
        if (battleState.inputMode !== 'keyboard') return;
        if (e.code !== 'Space') return;
        if (document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) return;
        e.preventDefault();

        if (battleState.spaceHeld && !battleState.timerRunning) {
            clearTimeout(battleState.spaceHoldTimeout);
            if (battleState.timerArmed) {
                startBattleTimer();
            } else {
                const statusEl = $('#battle-timer-status');
                if (statusEl) { statusEl.textContent = i18nT('battle.holdSpace', 'Hold Space to start timer'); statusEl.style.color = ''; }
            }
        }
        battleState.spaceHeld = false;
        battleState.timerArmed = false;
    }

    
    function battlePointerDown(e) {
        if (state.currentView !== 'battle') return;
        if (!battleState.currentRoomId) return;
        if (battleState.inputMode !== 'keyboard') return;
        if (e.target && e.target.closest && e.target.closest('button')) return;
        if (document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) return;
        e.preventDefault();

        if (battleState.timerRunning) {
            stopBattleTimer();
        } else if (!battleState.spaceHeld) {
            battleState.spaceHeld = true;
            battleState.timerArmed = false;
            const statusEl = $('#battle-timer-status');
            if (statusEl) { statusEl.textContent = i18nT('battle.holding', 'Holding...'); statusEl.style.color = '#F1C40F'; }
            battleState.spaceHoldTimeout = setTimeout(() => {
                battleState.timerArmed = true;
                if (statusEl) { statusEl.textContent = i18nT('battle.release', 'Release to start!'); statusEl.style.color = '#2ECC71'; }
            }, 500);
        }
    }

    function battlePointerUp(e) {
        if (state.currentView !== 'battle') return;
        if (battleState.inputMode !== 'keyboard') return;
        if (e.target && e.target.closest && e.target.closest('button')) return;
        if (document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) return;
        e.preventDefault();

        if (battleState.spaceHeld && !battleState.timerRunning) {
            clearTimeout(battleState.spaceHoldTimeout);
            if (battleState.timerArmed) {
                startBattleTimer();
            } else {
                const statusEl = $('#battle-timer-status');
                if (statusEl) { statusEl.textContent = i18nT('battle.holdToStart', 'Hold Space/Touch to start timer'); statusEl.style.color = ''; }
            }
        }
        battleState.spaceHeld = false;
        battleState.timerArmed = false;
    }
    function startBattleTimer() {
        battleState.startTime = performance.now();
        battleState.timerRunning = true;
        const timeEl = $('#battle-timer-time');
        if (timeEl) timeEl.className = 'battle-timer-time running';
        const statusEl = $('#battle-timer-status');
        if (statusEl) { statusEl.textContent = 'Solving!'; statusEl.style.color = ''; }
        battleState.timerInterval = setInterval(() => {
            const elapsed = performance.now() - battleState.startTime;
            if (timeEl) timeEl.textContent = battleFormatTime(elapsed);
        }, 30);
    }

    async function stopBattleTimer() {
        if (!battleState.timerRunning) return;
        clearInterval(battleState.timerInterval);
        battleState.timerRunning = false;
        const elapsed = performance.now() - battleState.startTime;
        const timeEl = $('#battle-timer-time');
        if (timeEl) { timeEl.textContent = battleFormatTime(elapsed); timeEl.className = 'battle-timer-time pb'; }
        const statusEl = $('#battle-timer-status');
        if (statusEl) { statusEl.textContent = `Done! ${battleFormatTime(elapsed)}`; statusEl.style.color = '#2ECC71'; }
        await submitBattleSolve(elapsed);
        // Reset timer so user can start next attempt (while waiting for others)
        if (timeEl) { timeEl.textContent = '0.00'; timeEl.className = 'battle-timer-time'; }
        if (statusEl) { statusEl.textContent = i18nT('battle.holdSpace', 'Hold Space to start timer'); statusEl.style.color = ''; }
    }

    // ---- Shared submit ----
    async function submitBattleSolve(elapsedMs) {
        const roomId = battleState.currentRoomId;
        const roomData = battleState.currentRoomData;
        if (!roomId || !roomData) return;
        const event = roomData.event || '3x3';
        const idx = roomData.currentScrambleIndex || 0;
        // One solve per person and scramble: sending again replaces it.
        await fbPush(`${BATTLE_PATH}/${roomId}/solve`, { event, index: idx, time: elapsedMs });
        showToast(`${i18nT('toast.solveRecorded', 'Solve recorded')}: ${battleFormatTime(elapsedMs)}`, 'success');
    }

    // ========== SUM OF RANKS ==========
    // The WCA's "sum of ranks" statistic, as cubing.com publishes it: a
    // competitor's rank in every event, added up, lowest total first. An
    // event someone is not ranked in counts as (number of people ranked in
    // it, in that region) + 1 — without that penalty a total would reward
    // competing in fewer events.
    //
    // A board needs every ranked competitor in every event, which no API
    // serves, so the boards are built daily from the WCA results export by
    // scripts/build_wca_data.js into data/sor/<region>-<type>.json:
    //   { events, penalties, competitors, exportDate,
    //     rows: [[pos, wcaId, name, iso2, sum, [rank per event, 0 = unranked]]] }
    // A competitor outside the published rows is looked up on the WCA API
    // and scored against the same penalties.
    const SOR_PAGE_SIZE = 100;
    const SOR_RANK_KEY = { world: 'world_rank', continent: 'continent_rank', country: 'country_rank' };
    const SOR_EVENT_SHORT = {
        '333': '3x3', '222': '2x2', '444': '4x4', '555': '5x5', '666': '6x6', '777': '7x7',
        '333bf': '3BLD', '333fm': 'FMC', '333oh': 'OH', 'clock': 'Clock', 'minx': 'Mega',
        'pyram': 'Pyra', 'skewb': 'Skewb', 'sq1': 'SQ1', '444bf': '4BLD', '555bf': '5BLD', '333mbf': 'MBLD',
    };

    const sorState = {
        region: 'world',     // 'world', a continent id ('_Europe') or a WCA country id ('Portugal')
        type: 'single',
        page: 0,
        board: null,         // the loaded board for region + type
        boards: new Map(),   // 'region|type' -> board, or null when it could not be loaded
        highlight: null,     // wcaId to highlight on the board
        found: null,         // a looked-up competitor outside the board: { person, sor }
        cache: new Map(),    // wcaId -> WCA person, or null when not found
        bound: false,
        seq: 0,
    };

    function sorLevel(region) {
        if (!region || region === 'world') return 'world';
        return region.startsWith('_') ? 'continent' : 'country';
    }

    function sorBoardUrl(region, type) {
        const W = window.WcaCountries;
        const key = W && W.fileKey ? W.fileKey(region) : (region === 'world' ? 'world' : '');
        return key ? `data/sor/${key}-${type}.json` : null;
    }

    async function loadSorBoard(region, type) {
        const id = `${region}|${type}`;
        if (sorState.boards.has(id)) return sorState.boards.get(id);
        let board = null;
        const url = sorBoardUrl(region, type);
        if (url) {
            try {
                const res = await fetch(url);
                if (res.ok) board = await res.json();
            } catch (e) { /* reported by the caller */ }
        }
        if (board && (!Array.isArray(board.rows) || !Array.isArray(board.events))) board = null;
        sorState.boards.set(id, board);
        return board;
    }

    // Full person payload from the WCA API: name, country and the ranks.
    async function fetchWcaPerson(wcaId) {
        const id = String(wcaId || '').trim().toUpperCase();
        if (!id) return null;
        if (sorState.cache.has(id)) return sorState.cache.get(id);
        let person = null;
        try {
            const res = await fetch(`${WCA_API}/persons/${encodeURIComponent(id)}`);
            if (res.ok) {
                const data = await res.json();
                const p = data.person || {};
                const country = p.country || {};
                const W = window.WcaCountries;
                const fromTable = W && country.id ? W.get(country.id) : null;
                person = {
                    wcaId: p.wca_id || id,
                    name: p.name || id,
                    countryId: country.id || '',
                    countryName: country.name || country.id || '',
                    countryIso2: country.iso2 || p.country_iso2 || (fromTable ? fromTable.iso2 : ''),
                    continentId: country.continentId || (fromTable ? fromTable.continent : ''),
                    records: data.personal_records || {},
                };
            }
        } catch (e) { /* treated as "not found" below */ }
        sorState.cache.set(id, person);
        return person;
    }

    /**
     * Scores one WCA person against a board: their rank in each of the
     * board's events for its region level, the board's penalty where they
     * have none. Returns null when they have no ranked result at all.
     */
    function computeSor(person, board, region) {
        const key = SOR_RANK_KEY[sorLevel(region)];
        const type = board.type || sorState.type;
        let sum = 0, ranked = 0;
        const ranks = board.events.map((eventId, i) => {
            const pr = person.records && person.records[eventId];
            const side = pr && pr[type];
            const rank = side && typeof side[key] === 'number' && side[key] > 0 ? side[key] : 0;
            if (rank) { sum += rank; ranked++; } else sum += board.penalties[i];
            return rank;
        });
        return ranked ? { sum, ranks, ranked } : null;
    }

    /** Where a total would place on a board, or null if past its last row. */
    function sorPositionFor(sum, rows) {
        if (!rows.length || sum > rows[rows.length - 1][4]) return null;
        let pos = 1;
        for (const row of rows) { if (row[4] < sum) pos++; else break; }
        return pos;
    }

    function sorInRegion(person, region) {
        const level = sorLevel(region);
        if (level === 'world') return true;
        if (level === 'continent') return person.continentId === region;
        return person.countryId === region;
    }

    function sorRegionName(region) {
        if (!region || region === 'world') return i18nT('records.world', 'World');
        const W = window.WcaCountries;
        return W ? W.name(region) : region;
    }

    function sorTypeLabel() {
        return sorState.type === 'single'
            ? i18nT('records.type.single', 'Single')
            : i18nT('records.type.average', 'Average');
    }

    /* The board is four columns: position, competitor, sum, and every
       event's rank together in one cell, laid out as a grid of two tiers
       (emerald-ui.css, "Sum of Ranks"). With one column per event it was
       up to 17 numbers wide and scrolled sideways at every screen size.
       The heading's event labels sit in the same grid, so each rank still
       lines up under its event. --sor-cols is half the events, rounded
       up, set on the table by sorSizeTable(). */
    function sorHeadHtml(board) {
        const labels = board.events.map(e =>
            `<span class="sor-ev-label" title="${esc(EVENT_NAMES[e] || e)}">${esc(SOR_EVENT_SHORT[e] || e)}</span>`).join('');
        return `<tr>
            <th class="sor-th-pos">#</th>
            <th class="sor-th-name">${esc(i18nT('sor.col.competitor', 'Competitor'))}</th>
            <th class="sor-th-num sor-th-sum">${esc(i18nT('sor.col.sum', 'Sum'))}</th>
            <th class="sor-th-events"><span class="sor-ev-grid">${labels}</span></th>
        </tr>`;
    }

    function sorRowHtml(board, pos, wcaId, name, iso2, sum, ranks) {
        const notRanked = i18nT('sor.unrankedHint', 'Not ranked — counts as {n}');
        // Each rank carries its event's name: hidden beside the heading on
        // wide screens, shown on the phone cards, read out by screen readers.
        const cells = ranks.map((rank, i) => {
            const ev = board.events[i];
            const label = `<span class="sor-ev-name">${esc(SOR_EVENT_SHORT[ev] || ev)}</span>`;
            return rank
                ? `<span class="sor-ev">${label}<span class="sor-ev-rank">${rank.toLocaleString()}</span></span>`
                : `<span class="sor-ev sor-pen" title="${esc(notRanked.replace('{n}', board.penalties[i].toLocaleString()))}">${label}<span class="sor-ev-rank">${board.penalties[i].toLocaleString()}</span></span>`;
        }).join('');
        const href = `https://www.worldcubeassociation.org/persons/${encodeURIComponent(wcaId)}`;
        return `
            <td class="sor-pos">${pos === null ? '—' : pos.toLocaleString()}</td>
            <td class="sor-name-cell">
                <span class="sor-competitor">
                    ${countryFlagImg(iso2, 18)}
                    <a class="sor-competitor-name" href="${href}" target="_blank" rel="noopener">${esc(name)}</a>
                </span>
            </td>
            <td class="sor-num sor-total">${sum.toLocaleString()}</td>
            <td class="sor-events"><span class="sor-ev-grid">${cells}</span></td>`;
    }

    // Two tiers of event ranks: half the events, rounded up, per tier.
    function sorSizeTable(table, board) {
        if (table && table.style && table.style.setProperty) {
            table.style.setProperty('--sor-cols', String(Math.max(1, Math.ceil(board.events.length / 2))));
        }
    }

    function sorSetState(el, message) {
        const loading = $('#sor-loading');
        const error = $('#sor-error');
        if (loading) loading.style.display = el === 'loading' ? 'flex' : 'none';
        if (error) error.style.display = el === 'error' ? 'flex' : 'none';
        if (el === 'error' && $('#sor-error-text')) $('#sor-error-text').textContent = message;
    }

    function renderSor() {
        const results = $('#sor-results');
        const board = sorState.board;
        if (results) results.style.display = board ? 'block' : 'none';
        renderSorFound();
        if (!board) return;

        const title = $('#sor-board-title');
        if (title) {
            title.textContent = `${i18nT('sor.board.title', 'Sum of Ranks')} — ${sorRegionName(sorState.region)} · ${sorTypeLabel()}`;
        }
        const meta = $('#sor-board-meta');
        if (meta) {
            const date = board.exportDate ? String(board.exportDate).slice(0, 10) : '';
            meta.textContent = i18nT('sor.meta', '{n} competitors ranked').replace('{n}', (board.competitors || 0).toLocaleString())
                + (date ? ` · ${i18nT('sor.asOf', 'WCA results as of {date}').replace('{date}', date)}` : '');
        }

        const head = $('#sor-board-head');
        if (head) head.innerHTML = sorHeadHtml(board);
        sorSizeTable($('#sor-board-table'), board);

        const pages = Math.max(1, Math.ceil(board.rows.length / SOR_PAGE_SIZE));
        sorState.page = Math.min(Math.max(0, sorState.page), pages - 1);
        const start = sorState.page * SOR_PAGE_SIZE;

        const body = $('#sor-board-body');
        if (body) {
            body.innerHTML = '';
            board.rows.slice(start, start + SOR_PAGE_SIZE).forEach(([pos, wcaId, name, iso2, sum, ranks]) => {
                const tr = document.createElement('tr');
                tr.className = 'sor-board-row' + (wcaId === sorState.highlight ? ' selected' : '');
                tr.dataset.wcaId = wcaId;
                tr.innerHTML = sorRowHtml(board, pos, wcaId, name, iso2, sum, ranks);
                body.appendChild(tr);
            });
            if (!board.rows.length) {
                body.innerHTML = `<tr><td colspan="4" class="sor-empty-row">${esc(i18nT('sor.noneHere', 'No ranked competitors in this region yet.'))}</td></tr>`;
            }
        }

        const label = $('#sor-page-label');
        if (label) {
            const end = Math.min(board.rows.length, start + SOR_PAGE_SIZE);
            label.textContent = board.rows.length
                ? i18nT('sor.pageOf', '{from}–{to} of {total}')
                    .replace('{from}', (start + 1).toLocaleString())
                    .replace('{to}', end.toLocaleString())
                    .replace('{total}', board.rows.length.toLocaleString())
                : '';
        }
        const prev = $('#sor-prev');
        const next = $('#sor-next');
        if (prev) prev.disabled = sorState.page === 0;
        if (next) next.disabled = sorState.page >= pages - 1;
        const pager = $('#sor-pager');
        if (pager) pager.style.display = pages > 1 ? 'flex' : 'none';
    }

    // A competitor looked up by WCA ID who is not on the published board.
    function renderSorFound() {
        const card = $('#sor-found');
        if (!card) return;
        const found = sorState.found;
        const board = sorState.board;
        if (!found || !board) { card.style.display = 'none'; return; }
        card.style.display = 'block';

        const { person } = found;
        const title = $('#sor-found-title');
        if (title) title.textContent = person.name;
        const head = $('#sor-found-head');
        if (head) head.innerHTML = sorHeadHtml(board);
        sorSizeTable($('#sor-found-table'), board);

        const body = $('#sor-found-body');
        const note = $('#sor-found-note');
        if (!sorInRegion(person, sorState.region)) {
            if (body) body.innerHTML = '';
            if (note) {
                note.textContent = i18nT('sor.otherRegion', '{name} does not compete for {region}.')
                    .replace('{name}', person.name).replace('{region}', sorRegionName(sorState.region));
            }
            return;
        }
        const sor = computeSor(person, board, sorState.region);
        if (!sor) {
            if (body) body.innerHTML = '';
            if (note) {
                note.textContent = i18nT('sor.noneOfType', '{name} has no ranked {type} result.')
                    .replace('{name}', person.name).replace('{type}', sorTypeLabel().toLowerCase());
            }
            return;
        }
        const pos = sorPositionFor(sor.sum, board.rows);
        if (body) {
            body.innerHTML = `<tr class="sor-board-row selected">${sorRowHtml(board, pos, person.wcaId, person.name, person.countryIso2, sor.sum, sor.ranks)}</tr>`;
        }
        if (note) {
            note.textContent = pos === null
                ? i18nT('sor.outside', 'Outside the top {n} shown here, out of {total} ranked competitors.')
                    .replace('{n}', board.rows.length.toLocaleString())
                    .replace('{total}', (board.competitors || 0).toLocaleString())
                : i18nT('sor.liveNote', 'Scored from their live WCA profile, so it may be a little ahead of the board.');
        }
    }

    async function showSorBoard() {
        const seq = ++sorState.seq;
        const cached = sorState.boards.has(`${sorState.region}|${sorState.type}`);
        if (!cached) sorSetState('loading');
        const board = await loadSorBoard(sorState.region, sorState.type);
        if (seq !== sorState.seq) return;   // a newer selection won
        sorState.board = board;
        if (!board) {
            sorSetState('error', i18nT('sor.loadFailed', 'The rankings could not be loaded. Try again in a moment.'));
        } else {
            sorSetState(null);
        }
        renderSor();
    }

    /** Name or WCA ID. Jumps to them on the board, or scores them live. */
    async function findSorCompetitor(raw) {
        const query = String(raw || '').trim();
        if (!query) return;
        const board = sorState.board;
        const asId = query.toUpperCase();
        const isId = /^\d{4}[A-Z]{4}\d{2}$/.test(asId);

        if (board) {
            const needle = query.toLowerCase();
            const idx = board.rows.findIndex(r => isId ? r[1] === asId : String(r[2]).toLowerCase().includes(needle));
            if (idx !== -1) {
                sorState.highlight = board.rows[idx][1];
                sorState.found = null;
                sorState.page = Math.floor(idx / SOR_PAGE_SIZE);
                sorSetState(null);
                renderSor();
                const row = document.querySelector(`#sor-board-body tr[data-wca-id="${board.rows[idx][1]}"]`);
                if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
                return;
            }
        }
        if (!isId) {
            sorSetState('error', i18nT('sor.nameNotFound', 'Nobody by that name on this board. Try their WCA ID, like 2023CARV02.'));
            return;
        }

        sorSetState('loading');
        const person = await fetchWcaPerson(asId);
        if (!person) {
            sorSetState('error', i18nT('sor.notFound', 'No WCA competitor with that ID.'));
            return;
        }
        if (!Object.keys(person.records || {}).length) {
            sorSetState('error', i18nT('sor.noResults', '{name} has no official results yet.').replace('{name}', person.name));
            return;
        }
        sorSetState(null);
        sorState.highlight = person.wcaId;
        sorState.found = { person };
        renderSor();
        const card = $('#sor-found');
        if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function buildSorRegionSelect() {
        const sel = $('#sor-region');
        if (!sel) return;
        const W = window.WcaCountries;
        sel.innerHTML = '';
        const world = document.createElement('option');
        world.value = 'world';
        world.textContent = i18nT('records.world', 'World');
        sel.appendChild(world);
        if (W) {
            const contGroup = document.createElement('optgroup');
            contGroup.label = i18nT('records.continents', 'Continents');
            W.continents.forEach(c => {
                const o = document.createElement('option');
                o.value = c.id;
                o.textContent = c.name;
                contGroup.appendChild(o);
            });
            sel.appendChild(contGroup);
            const countryGroup = document.createElement('optgroup');
            countryGroup.label = i18nT('records.countries', 'Countries');
            W.countries.forEach(c => {
                const o = document.createElement('option');
                o.value = c.id;
                o.textContent = c.name;
                countryGroup.appendChild(o);
            });
            sel.appendChild(countryGroup);
        }
        sel.value = sorState.region;
    }

    function initSorView() {
        if (!sorState.bound) {
            sorState.bound = true;
            buildSorRegionSelect();

            const input = $('#sor-wca-id');
            const search = $('#sor-search-btn');
            if (search && input) {
                search.addEventListener('click', () => findSorCompetitor(input.value));
                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') findSorCompetitor(input.value);
                });
                // A WCA ID is written in capitals, as on the competitions
                // tab; a name is left as typed. An ID starts with its year.
                input.addEventListener('input', () => {
                    const v = input.value;
                    if (!/^\s*\d/.test(v) || v === v.toUpperCase()) return;
                    const a = input.selectionStart, b = input.selectionEnd;
                    input.value = v.toUpperCase();
                    try { input.setSelectionRange(a, b); } catch (e) { /* not focused */ }
                });
            }

            const mine = $('#sor-me-btn');
            if (mine) {
                mine.addEventListener('click', () => {
                    const id = state.userProfile && state.userProfile.wca_id;
                    if (id) findSorCompetitor(id);
                });
            }

            const close = $('#sor-found-close');
            if (close) {
                close.addEventListener('click', () => {
                    sorState.found = null;
                    renderSor();
                });
            }

            const region = $('#sor-region');
            if (region) {
                region.addEventListener('change', () => {
                    sorState.region = region.value;
                    sorState.page = 0;
                    showSorBoard();
                });
            }

            const typeRow = $('#sor-type-chips');
            if (typeRow) {
                typeRow.addEventListener('click', (e) => {
                    const chip = e.target.closest('.records-filter-chip');
                    if (!chip) return;
                    typeRow.querySelectorAll('.records-filter-chip').forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    sorState.type = chip.dataset.type;
                    sorState.page = 0;
                    showSorBoard();
                });
            }

            const prev = $('#sor-prev');
            const next = $('#sor-next');
            const turn = (delta) => {
                sorState.page += delta;
                renderSor();
                const card = document.querySelector('.sor-board-card');
                if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
            };
            if (prev) prev.addEventListener('click', () => turn(-1));
            if (next) next.addEventListener('click', () => turn(1));

            // The board is built in JS, so the language switch has to come
            // back through here — applyTranslations only reaches the markup
            // that shipped with the page.
            document.addEventListener('app-language-changed', () => {
                buildSorRegionSelect();
                if (state.currentView === 'sor') renderSor();
            });
        }

        // The button only makes sense once we know their WCA ID, which
        // arrives with the profile — so this is re-checked on every visit.
        const mine = $('#sor-me-btn');
        if (mine) {
            const id = state.userProfile && state.userProfile.wca_id;
            mine.style.display = id ? '' : 'none';
        }

        if (!sorState.board) showSorBoard();
        else renderSor();
    }

    // ========== START ==========
    // Boots synchronously on purpose. This used to await an algorithm dump
    // from Firebase before doing anything, which held routing — and every
    // click handler on the page — behind a network round trip. Nothing read
    // the result: `ALGORITHMS` is the const declared by algorithms.js, and a
    // global lexical binding wins over a window property of the same name,
    // so the fetched copy was never the one the algorithms view rendered.
    document.addEventListener('DOMContentLoaded', () => {
        init();
    });

    // The home page's world-record ticker ships with the records as they
    // were when the page was written. Bring it up to date from the same
    // generated file the records view reads, once the page is idle.
    async function refreshWrTicker() {
        const items = document.querySelectorAll('.wr-item[data-event]');
        if (!items.length) return;
        const holders = await loadRecordHolders('world');
        if (!holders) return;
        items.forEach(item => {
            const list = holders[item.dataset.event] && holders[item.dataset.event].single;
            if (!list || !list.length) return;
            const rec = wcaRawToDisplay(item.dataset.event, list[0].value, false);
            const time = item.querySelector('b') && item.querySelector('b').nextSibling;
            const who = item.querySelector('i');
            if (!rec || !time || !who) return;
            time.textContent = ` ${formatRecordValue(rec, false, item.dataset.event)} `;
            // "Ziyu Wu (吴子钰)" -> "Ziyu Wu": the ticker is one line of Latin text.
            who.textContent = list[0].name.replace(/\s*\(.*\)\s*$/, '');
        });
    }

    // The home page's gold plate: the newest world record, and the next few
    // after it, from the same daily file the ticker reads. The markup holds
    // a snapshot so the page reads right before this runs.
    let latestRecords = null;
    async function refreshLatestRecords() {
        if (!document.getElementById('vg-wr-plate')) return;
        if (!latestRecords) {
            const holders = await loadRecordHolders('world');
            if (!holders) return;
            const rows = [];
            Object.keys(holders).forEach(ev => ['single', 'average'].forEach(type => {
                const list = holders[ev] && holders[ev][type];
                if (!Array.isArray(list) || !list.length) return;
                // A shared record is news when someone last equalled it, so
                // the newest holder of a tie is the one that counts.
                const rec = list.reduce((a, b) => (String(b.date || '') > String(a.date || '') ? b : a));
                if (!rec.date) return;
                rows.push({ ev, type, rec, tied: list.length });
            }));
            rows.sort((a, b) => String(b.rec.date).localeCompare(String(a.rec.date)));
            latestRecords = rows;
        }
        renderLatestRecords();
    }

    function renderLatestRecords() {
        const rows = latestRecords;
        if (!rows || !rows.length) return;
        const locale = (window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en-GB');
        const value = (r) => {
            const shown = wcaRawToDisplay(r.ev, r.rec.value, r.type === 'average');
            return shown ? String(formatRecordValue(shown, r.type === 'average', r.ev)) : '—';
        };
        const typeLabel = (t) => (t === 'average'
            ? i18nT('records.type.average', 'Average')
            : i18nT('records.type.single', 'Single'));
        const setText = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };

        const top = rows[0];
        const when = new Date(`${top.rec.date}T12:00:00Z`)
            .toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
        setText('#vg-wr-what', `${EVENT_NAMES[top.ev] || top.ev} · ${typeLabel(top.type)} · ${when}`);
        // FMC is counted in moves, not seconds; a bare "16" reads as a time.
        setText('#vg-wr-value', top.ev === '333fm' && top.type === 'single'
            ? `${value(top)} ${i18nT('hero.wr.moves', 'moves')}` : value(top));
        // A shared record names its newest holder and says it is shared.
        const who = top.tied > 1
            ? `${top.rec.name} (${i18nT('hero.wr.tied', 'tied with {n} others').replace('{n}', top.tied - 1)})`
            : top.rec.name;
        setText('#vg-wr-who', top.rec.competition ? `${who} · ${top.rec.competition}` : who);

        const list = $('#vg-wr-list');
        if (list) {
            list.innerHTML = rows.slice(1, 5).map(r => {
                const label = (SOR_EVENT_SHORT[r.ev] || r.ev) +
                    (r.type === 'average' ? ` ${i18nT('hero.wr.avg', 'avg')}` : '');
                return `<li><b>${esc(label)}</b><span>${esc(value(r))}</span></li>`;
            }).join('');
        }
    }

    // How many competitors the WCA ranks, from the daily export's summary.
    let rankedCount = null;
    async function refreshRankedCount() {
        const el = document.getElementById('vg-stat-ranked');
        if (!el) return;
        if (rankedCount === null) {
            const res = await fetch('data/meta.json');
            if (!res.ok) return;
            const meta = await res.json();
            rankedCount = meta && meta.regions && meta.regions.world && meta.regions.world.single;
        }
        if (typeof rankedCount === 'number') {
            el.textContent = rankedCount.toLocaleString((window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en-GB'));
        }
    }

    document.addEventListener('app-language-changed', () => {
        renderLatestRecords();
        refreshRankedCount().catch(() => {});
    });

    window.addEventListener('load', () => {
        const run = () => {
            refreshWrTicker().catch(() => {});
            refreshLatestRecords().catch(() => {});
            refreshRankedCount().catch(() => {});
        };
        if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 });
        else setTimeout(run, 1500);
    });
    // =========================================================================
    // csTimer Clone navigation hook (delegates to timer.js)
    // =========================================================================
    function initTimerView() {
        if (window.TimerModule) {
            if (!window.TimerModule.state || !window.TimerModule.state.loaded) {
                window.TimerModule.init();
            } else {
                window.TimerModule.onEnter();
            }
        }
    }



    // A read-only window onto the simulator's advancement maths, so the rules
    // can be tested against real WCIF conditions without driving a whole round
    // through the UI. Nothing here mutates state.
    window.SimRules = {
        advancementConditionFor,
        advancementInfo,
        attemptGap,
        state: () => ({
            numRounds: state.numRounds,
            round: state.round,
            wcifRounds: state.wcifRounds,
            wcifRoundsKnown: state.wcifRoundsKnown,
            numCompetitors: state.numCompetitors,
            lastAdvanceCount: state.lastAdvanceCount,
        }),
    };
})();
