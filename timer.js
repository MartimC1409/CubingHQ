/* ============================================================
   CubingHQ — csTimer-Compatible Timer Module
   ============================================================ */

(function () {
    'use strict';

    // ========== EVENT / PUZZLE DEFINITIONS ==========
    const EVENT_INFO = {
        '333':    { name: '3x3x3',    faces: ['U','D','R','L','F','B'], length: 20, format: 'ao5', puzzle: '3x3x3' },
        '222':    { name: '2x2x2',    faces: ['U','R','F'],              length: 11, format: 'ao5', puzzle: '2x2x2' },
        '444':    { name: '4x4x4',    useBigCube: true,                 length: 40, format: 'ao5', puzzle: '4x4x4' },
        '555':    { name: '5x5x5',    useBigCube: true,                 length: 60, format: 'ao5', puzzle: '5x5x5' },
        '666':    { name: '6x6x6',    useBigCube: true,                 length: 80, format: 'mo3', puzzle: '6x6x6' },
        '777':    { name: '7x7x7',    useBigCube: true,                 length: 100, format: 'mo3', puzzle: '7x7x7' },
        '333oh':  { name: '3x3 OH',   faces: ['U','D','R','L','F','B'], length: 20, format: 'ao5', puzzle: '3x3x3' },
        'pyram':  { name: 'Pyraminx', faces: ['U','R','L','B','u','r','l','b'], modifiers: ['', "'"], length: 11, format: 'ao5', puzzle: 'pyraminx' },
        'skewb':  { name: 'Skewb',    faces: ['U','R','L','B'],         modifiers: ['', "'"], length: 11, format: 'ao5', puzzle: 'skewb' },
        'sq1':    { name: 'Square-1', puzzle: 'square1', format: 'ao5' },
        'minx':   { name: 'Megaminx', faces: ['R','D','U'],     modifiers: ['', "'", '++', '--'], length: 77, format: 'ao5', puzzle: 'megaminx' },
        'clock':  { name: 'Clock',    puzzle: 'clock', format: 'mo3' },
    };

    const ALL_EVENT_IDS = ['333','222','444','555','666','777','333oh','pyram','skewb','sq1','minx','clock'];
    const DEFAULT_EVENT = '333';

    // i18n helper — falls back to the English default when i18n.js
    // isn't loaded (e.g. embedded uses of this module).
    function T(key, fallback) {
        return window.AppI18N ? window.AppI18N.t(key, fallback) : fallback;
    }

    // A session keeps the name it was created with, so one made while the
    // site was in Portuguese is stored as "Sessão 1". The default names are
    // shown in the current language; a name the user typed is shown as is.
    function sessionLabel(sess) {
        const name = sess && sess.name != null ? String(sess.name) : '';
        const m = /^(?:Session|Sessão)\s+(\d+)$/.exec(name.trim());
        return m ? T('timer.sessionN', 'Session {n}').replace('{n}', m[1]) : name;
    }

    // ========== SCRAMBLE GENERATION ==========
    // All scrambles come from the shared ScrambleEngine (scramble-engine.js):
    // official cubing.js random-state scrambles with local offline fallbacks.
    async function generateScramble(event) {
        if (window.ScrambleEngine) return window.ScrambleEngine.get(event);
        // Extremely defensive fallback if engine script failed to load.
        return 'R U R\' U\'';
    }

    // Roll a fresh scramble for the given event and (safely) publish it.
    // A token guards against out-of-order async completion when the user
    // switches events/sessions quickly.
    let _scrambleToken = 0;
    async function rollScramble(event) {
        const token = ++_scrambleToken;
        TSTATE.currentScramble = '';
        renderScramble();
        renderTwisty();
        const scramble = await generateScramble(event);
        if (token !== _scrambleToken) return; // superseded by a newer request
        TSTATE.currentScramble = scramble;
        renderScramble();
        renderTwisty();
        // Let listeners (e.g. the smart cube module) react to a new scramble.
        document.dispatchEvent(new CustomEvent('cs-scramble-changed', {
            detail: { scramble, event },
        }));
    }

    // ========== UTILITIES ==========
    // Formatting and the phase machine live in timer-core.js, shared with
    // Cube Fights so the two timers cannot disagree about a time or a rule.
    const Core = window.TimerCore;
    const fmt = Core.fmt;

    function fmtMean(msAvg) {
        if (msAvg === Infinity || isNaN(msAvg)) return 'DNF';
        return fmt(msAvg);
    }

    function trimScramble(s) {
        if (!s) return '';
        // Show ~14 chars for compact display
        return s.length > 14 ? s.slice(0, 13) + '…' : s;
    }    function uid() { return Math.random().toString(36).slice(2, 11); }

    function nowIso() { return new Date().toISOString(); }

    function $ (s){return document.querySelector(s);}
    function $$ (s){return document.querySelectorAll(s);}

    // Escape any user-controlled string so it's safe to interpolate into innerHTML.
    function esc(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ========== STATE ==========
    const TSTATE = {
        // Sessions: indexed by session id
        sessions: {},
        activeSession: null,
        // Order of session ids for tab display
        sessionOrder: [],
        // Settings (global + per-session overrides handled inside session)
        settings: {
            spacebarHold: 300,        // ms, 0 = none
            inspection: 'off',        // 'off' | 'wca' (+2 at 15s, DNF at 17s) | 'on' (strict: DNF at 15s)
            voiceCues: 'off',         // 'off' | 'on'
            hideTimeDuring: false,
            hideScrambleDuring: false,
            useManualEntry: false,
            showAllSolves: 0,         // 0 = all; >0 = last N
            manualAvgInBg: false,
            timerFont: 'normal',      // 'normal' | 'large' | 'huge'
            pbNotice: true,           // "New PB!" when a solve beats a record
            // Theme is handled by body[data-theme] attribute (shared with app)
        },
        // Live runtime. `phase` is read from the solve timer below:
        // idle | inspecting | holding | ready | running | stopped | inspection_dnf
        frameRaf: null,
        currentScramble: '',
        inspectionRemaining: 15,
        voiceSpokenAt: {},           // second -> true if spoken this session
        loaded: false,
    };

    // ========== STORAGE ==========
    const STORAGE_KEY = 'cstimer_data_v2';

    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (data && data.sessions) {
                _lastRaw = raw;
                TSTATE.sessions = data.sessions;
                TSTATE.sessionOrder = data.sessionOrder || Object.keys(data.sessions);
                if (data.settings) Object.assign(TSTATE.settings, data.settings);
                if (data.activeSession && TSTATE.sessions[data.activeSession]) {
                    TSTATE.activeSession = data.activeSession;
                } else if (TSTATE.sessionOrder.length) {
                    TSTATE.activeSession = TSTATE.sessionOrder[0];
                }
                return true;
            }
        } catch (e) { console.warn('Failed to load timer data', e); }
        return false;
    }

    // What this tab last read from the storage or wrote to it. When something
    // else is there, another tab has saved since.
    let _lastRaw = null;

    /**
     * Brings in what another tab saved since this one last looked: a session
     * changed only there is taken as it is there, one changed in both is
     * merged solve by solve, as the account sync does. Without this, each tab
     * would write its own list over the other's.
     */
    function takeStored() {
        let stored, base;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw || raw === _lastRaw) return;
            stored = JSON.parse(raw);
            if (!stored || !stored.sessions) return;
            base = (_lastRaw && JSON.parse(_lastRaw)) || { sessions: {} };
            _lastRaw = raw;
        } catch (e) { return; }
        const active = getSession(), event = active && active.event;
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const merge = window.ChqSync && window.ChqSync.mergeSession;
        const sessions = {};
        for (const id of new Set([...Object.keys(TSTATE.sessions), ...Object.keys(stored.sessions)])) {
            const here = TSTATE.sessions[id], there = stored.sessions[id], was = base.sessions[id];
            if (same(there, was)) { if (here) sessions[id] = here; }          // not touched there
            else if (same(here, was)) { if (there) sessions[id] = there; }    // not touched here
            else if (here && there && merge) sessions[id] = merge(here, there);
            else sessions[id] = here || there;                                // deleted on one side, changed on the other
        }
        // Each tab deleted what the other had left: one session has to stay.
        if (!Object.keys(sessions).length) return;
        const order = same(TSTATE.sessionOrder, base.sessionOrder) ? stored.sessionOrder || [] : TSTATE.sessionOrder;
        TSTATE.sessionOrder = [...new Set([...order, ...Object.keys(sessions)])].filter(id => sessions[id]);
        TSTATE.sessions = sessions;
        if (_pbNotice) _pbNotice.sess = sessions[_pbNotice.sess.id] || _pbNotice.sess;
        if (!sessions[TSTATE.activeSession]) TSTATE.activeSession = TSTATE.sessionOrder[0];
        if (pbCache) pbCache.invalidate();
        // A scramble of another event is no use to the session now open.
        const now = getSession();
        if (now && now.event !== event && !isBusy()) rollScramble(now.event);
        renderAll();
    }

    let saveTimer = null;

    // Sessions are saved to this browser and nowhere else.
    //
    // There used to be a second write here: every save was also PUT to
    // timer_data/<uid> in the public Realtime Database, keyed on the
    // signed-in person's WCA id — so a whole solve history sat at a
    // guessable path. Nothing ever read it back; no code in this repo,
    // client or server, fetched that subtree. It was a copy of everyone's
    // practice history taken for no feature, which is the definition of
    // data collected without a purpose. Removed rather than documented.
    //
    // If cross-device sync is wanted later it needs the opposite shape:
    // authenticated writes under the account's own id, rules that let
    // only that account read it, and a switch the person controls.
    function saveState(debouncedMs = 0) {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            if (!writeNow()) warnUnsaved();
            // The account sync (sync.js) takes it from here.
            document.dispatchEvent(new CustomEvent('cs-timer-saved'));
        }, debouncedMs);
    }

    // Up for as long as the times made here are not being saved.
    let _unsaved = null;

    function hideUnsaved() {
        if (_unsaved) _unsaved.remove();
        _unsaved = null;
    }

    function warnUnsaved() {
        const surface = timerTapSurface();
        if (_unsaved || !surface) return;
        _unsaved = document.createElement('div');
        _unsaved.className = 'cs-unsaved';
        _unsaved.setAttribute('role', 'alert');
        surface.parentNode.insertBefore(_unsaved, surface);
        renderUnsaved();
    }

    function renderUnsaved() {
        if (!_unsaved) return;
        const text = document.createElement('p');
        text.textContent = T('timer.unsaved', "Your new times are not being saved: this browser's storage is full or blocked. Export a copy before you close this page.");
        const button = (label, onClick) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cs-undo-btn';
            btn.textContent = label;
            btn.addEventListener('click', onClick);
            return btn;
        };
        _unsaved.textContent = '';
        _unsaved.append(text,
            button(T('timer.unsavedExport', 'Export a copy'), exportJSON),
            button(T('timer.unsavedFree', 'Free up space'), freeSpace));
    }

    // Scrambles take most of the room. The older solves give theirs up, and
    // only when asked: the times stay.
    function freeSpace() {
        if (!confirm(T('timer.unsavedFreeConfirm', 'Remove the scrambles of your older times? The times stay, and so do the scrambles of the latest 200 in each session. If you are signed in, they are removed from your account too.'))) return;
        const taken = [];
        for (const sess of Object.values(TSTATE.sessions)) {
            for (const s of sess.solves.slice(0, -200)) { taken.push([s, s.scramble]); delete s.scramble; }
        }
        if (!writeNow()) {
            // For nothing: they go back.
            for (const [s, scramble] of taken) s.scramble = scramble;
            alert(T('timer.unsavedStill', 'There is still not enough room. Export a copy, and delete a session you no longer need.'));
        }
        renderSolveList();
    }

    // ========== SESSION HELPERS ==========
    function getSession() {
        return TSTATE.sessions[TSTATE.activeSession] || null;
    }

    async function newSession(name = 'Session', event = DEFAULT_EVENT) {
        const id = 'sess_' + uid();
        const session = {
            id,
            name,
            event,
            createdAt: Date.now(),
            solves: [],
            // Per-session settings overrides can go here later
        };
        TSTATE.sessions[id] = session;
        TSTATE.sessionOrder.push(id);
        TSTATE.activeSession = id;
        rollScramble(event);
        saveState();
        return session;
    }

    async function switchSession(id) {
        if (!TSTATE.sessions[id]) return;
        TSTATE.activeSession = id;
        rollScramble(TSTATE.sessions[id].event);
        saveState();
        renderAll();
    }

    async function deleteSession(id) {
        if (TSTATE.sessionOrder.length <= 1) return;
        delete TSTATE.sessions[id];
        hideUndo();
        pbsChanged();
        TSTATE.sessionOrder = TSTATE.sessionOrder.filter(sid => sid !== id);
        if (TSTATE.activeSession === id) {
            TSTATE.activeSession = TSTATE.sessionOrder[0];
            rollScramble(TSTATE.sessions[TSTATE.activeSession].event);
        }
        saveState();
        renderAll();
    }

    function renameSession(id, name) {
        if (!TSTATE.sessions[id] || !name.trim()) return;
        TSTATE.sessions[id].name = name.trim().slice(0, 24);
        TSTATE.sessions[id].updatedAt = Date.now();
        saveState();
        renderSessionTabs();
    }

    // ========== STATISTICS ==========
    // The maths lives in cube-stats.js so the AI Coach computes its
    // numbers with exactly this code rather than a second copy that
    // could drift. Local aliases keep every call site below unchanged.
    // The inline fallbacks only fire if cube-stats.js failed to load;
    // they return empty rather than wrong values, so a missing script
    // shows dashes instead of a plausible-looking lie.
    const _stats = (typeof window !== 'undefined' && window.CubeStats) || null;
    const _noStats = () => null;

    const effectiveMs     = _stats ? _stats.effectiveMs     : _noStats;
    const getBestSingle   = _stats ? _stats.getBestSingle   : _noStats;
    const getWorstSingle  = _stats ? _stats.getWorstSingle  : _noStats;
    const getMean         = _stats ? _stats.getMean         : _noStats;
    const getAverage      = _stats ? _stats.getAverage      : _noStats;
    const getAverageParts = _stats ? _stats.getAverageParts : _noStats;
    const getBestAverageAt = _stats ? _stats.getBestAverageAt : _noStats;
    const getBestAverage  = _stats ? _stats.getBestAverage  : _noStats;
    const getStdDev       = _stats ? _stats.getStdDev       : _noStats;
    const getSuccessRate  = _stats ? _stats.getSuccessRate  : _noStats;
    const getTotalSolves  = _stats ? _stats.getTotalSolves  : (s => (s ? s.length : 0));

    if (!_stats) console.error('[Timer] cube-stats.js did not load — statistics disabled.');

    // ========== PERSONAL BESTS (every session) ==========
    // timer-pbs.js: the best single, ao5, ao12 and ao100 of an event over
    // all its sessions. Worked out once, then kept up to date one solve at
    // a time; anything else that changes solves starts it again.
    const isMo3Event = ev => (EVENT_INFO[ev] || {}).format === 'mo3';
    const pbCache = window.TimerPBs
        ? window.TimerPBs.createCache(() => TSTATE.sessionOrder.map(id => TSTATE.sessions[id]).filter(Boolean), isMo3Event)
        : null;
    function pbsChanged() { if (pbCache) pbCache.invalidate(); hidePBToast(); }

    let _pbToastTimer = null;
    let _pbNotice = null;        // { sess, id, gained, btn, sharing, tabbed, had }, while the notice is up
    function hidePBToast() {
        clearTimeout(_pbToastTimer);
        _pbNotice = null;
        const el = document.getElementById('cs-pb-toast');
        if (el) el.hidden = true;
    }
    /** @param all what the solve beat before its penalty was changed */
    function showNewPB(gained, all = gained) {
        const el = document.getElementById('cs-pb-toast');
        if (!el || !gained.length || TSTATE.settings.pbNotice === false) return;
        const name = { single: T('pb.single', 'Single'), ao5: isMo3Event(getSession().event) ? 'Mean-3' : 'Ao5', ao12: 'Ao12', ao100: 'Ao100' };
        const show = (k, v) => (k === 'single' ? fmt(v) : fmtMean(v));
        const parts = gained.map(g => `<span class="cs-pb-item"><b>${esc(name[g.kind])} ${esc(show(g.kind, g.value))}</b> <small>${esc(T('pb.before', 'was {t}').replace('{t}', show(g.kind, g.before)))}</small></span>`);
        el.innerHTML = `<svg class="cs-pb-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a4 4 0 0 1-4 4M7 5H4v2a4 4 0 0 0 4 4"/></svg>`
            + `<span class="cs-pb-title">${esc(T('pb.new', 'New PB!'))}</span>${parts.join('')}`;
        const sess = getSession();
        const notice = _pbNotice = { sess, id: sess.solves[sess.solves.length - 1].id, gained: all, btn: null, sharing: false, tabbed: false };
        if (window.TimerShare) {
            window.TimerShare.prepare();
            notice.btn = pbShareButton(notice, pbCard(gained, sess, name, show));
            el.appendChild(notice.btn);
        }
        el.hidden = false;
        expirePBToast();
    }

    function expirePBToast() {
        clearTimeout(_pbToastTimer);
        _pbToastTimer = setTimeout(() => {
            // Not from under somebody about to press it, nor with the share menu open.
            const { btn, sharing } = _pbNotice;
            if (sharing || (btn && btn === document.activeElement)) expirePBToast();
            else hidePBToast();
        }, 7000);
    }

    /** A penalty changed on the solve of the notice: it may still be a record, with another time. */
    function recheckPB(notice, solveId) {
        if (!notice || notice.id !== solveId) return;
        const { sess, gained } = notice;
        if (sess.solves[sess.solves.length - 1].id !== solveId) return;
        // Zero, which nothing beats, where it was no record.
        const pbs = { single: 0, ao5: 0, ao12: 0, ao100: 0 };
        for (const g of gained) pbs[g.kind] = g.before;
        showNewPB(window.TimerPBs.afterSolve(pbs, sess.solves, isMo3Event(sess.event)), gained);
        showMilestones(notice.had, sess.event, gained);
    }

    /** What goes in the picture (timer-share.js): the first record whole, the others in a line each. */
    function pbCard(gained, sess, name, show) {
        const [main, ...others] = gained;
        const was = g => T('pb.before', 'was {t}').replace('{t}', show(g.kind, g.before));
        const mo3 = isMo3Event(sess.event);
        const last = sess.solves[sess.solves.length - 1];
        const size = { ao5: mo3 ? 3 : 5, ao12: 12, ao100: 100 }[main.kind];
        const parts = size && getAverageParts(sess.solves, size, mo3);
        return {
            heading: T('pb.new', 'New PB!'),
            event: (EVENT_INFO[sess.event] || {}).name || sess.event,
            name: name[main.kind],
            time: parts ? show(main.kind, main.value) : averageTime(last),
            before: was(main),
            others: others.map(g => `${name[g.kind]} ${show(g.kind, g.value)} · ${was(g)}`),
            scrambleLabel: T('common.scramble', 'Scramble'),
            scramble: parts ? '' : last.scramble || '',
            times: parts ? parts.solves.map((s, i) => ({ text: averageTime(s, parts.excluded[i]), excluded: parts.excluded[i] })) : [],
        };
    }

    function pbShareButton(notice, card) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cs-pb-share';
        btn.textContent = T('pb.share', 'Share');
        btn.addEventListener('click', async (e) => {
            if (notice.sharing) return;
            notice.sharing = true;
            // Pressed with a finger or a mouse, it does not keep the keys.
            if (e.detail) btn.blur();
            let done = '';
            try { done = await window.TimerShare.share(card); } catch (err) { btn.textContent = T('pb.shareFail', 'The image could not be created'); }
            notice.sharing = false;
            if (_pbNotice !== notice) return;
            // Out of the way once it is done, so Space is the timer's again.
            if (done === 'shared' || done === 'saved') hidePBToast(); else expirePBToast();
        });
        return btn;
    }

    // A milestone (timer-achievements.js) goes in the same notice as a PB: a solve
    // never gives two. What there was before it, and then what it gave.
    function milestonesBefore(event) {
        hidePBToast();
        return window.Achievements ? window.Achievements.earned(event) : null;
    }
    /** @param all as in showNewPB, for a notice without a PB */
    function showMilestones(had, event, all = []) {
        const el = document.getElementById('cs-pb-toast');
        if (!el || !had || TSTATE.settings.pbNotice === false) return;
        const text = window.Achievements.notice(had, event);
        if (text) {
            if (!_pbNotice) {
                const sess = getSession();
                el.innerHTML = '';
                _pbNotice = { sess, id: sess.solves[sess.solves.length - 1].id, gained: all, btn: null, sharing: false, tabbed: false };
            }
            const item = `<span class="cs-pb-item">${window.Achievements.ICON}<b>${esc(T('ach.new', 'Achievement: {name}').replace('{name}', text))}</b></span>`;
            if (_pbNotice.btn) _pbNotice.btn.insertAdjacentHTML('beforebegin', item);
            else el.insertAdjacentHTML('beforeend', item);
            el.hidden = false;
            expirePBToast();
        }
        // For recheckPB.
        if (_pbNotice) _pbNotice.had = had;
    }

    // ========== PHASE / TIMER LOGIC ==========
    // The transitions themselves (inspection, hold delay, start, stop) are
    // TimerCore's. This file reacts to them: classes on the display, the
    // phase badge, voice cues, and recording the solve.
    const solveTimer = Core.createSolveTimer({
        holdMs: () => TSTATE.settings.spacebarHold,
        inspection: () => ['wca', 'on'].includes(TSTATE.settings.inspection),
        // 'on' is what was saved before there was a choice: DNF at 15s.
        inspectionRule: () => (TSTATE.settings.inspection === 'wca' ? 'wca' : 'strict'),
        onChange: onPhaseChange,
    });
    Object.defineProperty(TSTATE, 'phase', { get: () => solveTimer.phase, enumerable: true });

    function stopFrames() {
        if (TSTATE.frameRaf) cancelAnimationFrame(TSTATE.frameRaf);
        TSTATE.frameRaf = null;
    }

    function exitAnyPhase() {
        stopFrames();
        solveTimer.reset();
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    }

    function resetPhaseToIdle() {
        exitAnyPhase();
        TSTATE.voiceSpokenAt = {};
    }

    // Cache display element to avoid DOM queries inside rAF loops
    let _timerDisplayEl = null;
    function getTimerDisplay() {
        if (!_timerDisplayEl || !_timerDisplayEl.isConnected) {
            _timerDisplayEl = $('#timer-display-text');
        }
        return _timerDisplayEl;
    }

    function setDisplayClass(cls) {
        const display = getTimerDisplay();
        if (!display) return null;
        display.classList.remove('cs-holding', 'cs-ready', 'cs-running');
        if (cls) display.classList.add(cls);
        return display;
    }

    function onPhaseChange(phase, prev, info) {
        document.dispatchEvent(new CustomEvent('cs-phase', { detail: { phase } }));
        switch (phase) {
            case 'inspecting':
                hideSolveActions();
                hidePBToast();
                setDisplayClass(null);
                if (prev === 'idle') {
                    TSTATE.inspectionRemaining = 15;
                    TSTATE.voiceSpokenAt = {};
                }
                renderPhaseBadge();
                startFrames();
                break;
            case 'holding': {
                hideSolveActions();
                hidePBToast();
                // The previous solve's time has been on screen until now; this
                // is the moment the next solve begins, so clear it.
                const display = setDisplayClass('cs-holding');
                if (display) display.textContent = '0.00';
                renderPhaseBadge();
                break;
            }
            case 'ready':
                setDisplayClass('cs-ready');
                renderPhaseBadge('READY');
                break;
            case 'running':
                // A tap anywhere stops the clock: nothing may be in its way.
                hideUndo();
                hidePBToast();
                closeSolveCard();
                closeAverage();
                setDisplayClass('cs-running');
                renderPhaseBadge();
                startFrames();
                break;
            case 'stopped':
                stopFrames();
                setDisplayClass(null);
                recordSolve(info.ms, info.penalty);
                break;
            case 'inspection_dnf': {
                stopFrames();
                const display = setDisplayClass(null);
                renderPhaseBadge('DNF');
                if (display) display.textContent = 'DNF';
                break;
            }
            case 'idle': {
                stopFrames();
                const display = setDisplayClass(null);
                // Let go during the hold delay with no inspection running.
                if (prev === 'holding' && display) display.textContent = '0.00';
                renderPhaseBadge();
                break;
            }
        }
    }

    // One animation loop for inspection and the running clock.
    function startFrames() {
        if (TSTATE.frameRaf) return;
        const frame = () => {
            TSTATE.frameRaf = null;
            const t = performance.now();
            const phase = solveTimer.tick(t);
            const display = getTimerDisplay();
            if (display && solveTimer.pendingPenalty(t) === '+2' && ['inspecting', 'holding', 'ready'].includes(phase)) {
                display.textContent = '+2';
            } else if (phase === 'inspecting') {
                const remaining = Math.max(0, solveTimer.inspectionLeft(t) / 1000);
                TSTATE.inspectionRemaining = remaining;
                if (display) display.textContent = remaining > 0 ? remaining.toFixed(2) : '0.00';
                voiceCues(remaining);
            } else if (phase === 'running') {
                if (display) display.textContent = fmt(solveTimer.elapsed(t));
            } else if (phase !== 'holding' && phase !== 'ready') {
                return;   // stopped, DNF or idle: the loop is done
            }
            TSTATE.frameRaf = requestAnimationFrame(frame);
        };
        TSTATE.frameRaf = requestAnimationFrame(frame);
    }

    function voiceCues(remaining) {
        if (TSTATE.settings.voiceCues !== 'on') return;
        if (remaining <= 8 && remaining > 7 && !TSTATE.voiceSpokenAt[8]) {
            speak(T('voice.8s', '8 seconds'));
            TSTATE.voiceSpokenAt[8] = true;
        }
        if (remaining <= 12 && remaining > 11 && !TSTATE.voiceSpokenAt[12]) {
            speak(T('voice.12s', '12 seconds'));
            TSTATE.voiceSpokenAt[12] = true;
        }
    }

    // ---------- Post-solve actions ----------
    // The solve is recorded the moment the timer stops, with no penalty. This
    // bar only exists for the times a +2 or a DNF is needed, so it sits inline
    // under the display and never blocks the page.
    let _lastStoppedSolveId = null;

    function showSolveActions(solveId) {
        _lastStoppedSolveId = solveId;
        const bar = $('#cs-solve-actions');
        if (!bar) return;
        bindSolveActionEvents();
        bar.style.display = 'flex';
        syncSolveActions();
    }

    function hideSolveActions() {
        const bar = $('#cs-solve-actions');
        if (bar) bar.style.display = 'none';
    }

    // Reflect the solve's current penalty, so the buttons read as toggles
    // rather than fire-and-forget.
    function syncSolveActions() {
        const sess = getSession();
        const solve = sess && _lastStoppedSolveId
            ? sess.solves.find(x => x.id === _lastStoppedSolveId)
            : null;
        const pen = solve ? (solve.penalty || '') : '';
        const p2 = $('#cs-act-plus2');
        const dnf = $('#cs-act-dnf');
        if (p2) p2.classList.toggle('is-active', pen === '+2');
        if (dnf) dnf.classList.toggle('is-active', pen === 'DNF');
    }

    let _solveActionsBound = false;
    function bindSolveActionEvents() {
        if (_solveActionsBound) return;
        const bar = $('#cs-solve-actions');
        if (!bar) return;
        _solveActionsBound = true;

        // Pressing the penalty that is already set clears it back to OK.
        const toggle = pen => {
            if (!_lastStoppedSolveId) return;
            const sess = getSession();
            const solve = sess && sess.solves.find(x => x.id === _lastStoppedSolveId);
            if (!solve) return;
            setSolvePenalty(_lastStoppedSolveId, (solve.penalty || '') === pen ? '' : pen);
            syncSolveActions();
        };
        const p2 = $('#cs-act-plus2');
        const dnf = $('#cs-act-dnf');
        const del = $('#cs-act-delete');
        if (p2) p2.addEventListener('click', () => toggle('+2'));
        if (dnf) dnf.addEventListener('click', () => toggle('DNF'));
        if (del) del.addEventListener('click', () => {
            if (_lastStoppedSolveId) deleteSolveById(_lastStoppedSolveId);
            _lastStoppedSolveId = null;
            hideSolveActions();
            const display = $('#timer-display-text');
            if (display) display.textContent = '0.00';
        });
    }

    function stopTimer() {
        return solveTimer.stop(performance.now());
    }

    // The solve is in: store it, then roll the next scramble.
    function recordSolve(elapsed, penalty) {
        const display = getTimerDisplay();
        const sess = getSession();
        if (sess) {
            const solve = {
                id: uid(),
                time: Math.round(elapsed),
                scramble: TSTATE.currentScramble,
                event: sess.event,
                penalty: penalty || '',
                timestamp: Date.now(),
            };
            const had = milestonesBefore(sess.event);
            if (pbCache) pbCache.get(sess.event);        // the records before this solve
            sess.solves.push(solve);
            if (pbCache) showNewPB(pbCache.solveAdded(sess));
            showMilestones(had, sess.event);
            // Let listeners (the AI Coach's drill runner) react to a finished
            // solve without polling the session array.
            document.dispatchEvent(new CustomEvent('cs-solve-recorded', {
                detail: { solve, sessionId: sess.id, solveCount: sess.solves.length },
            }));
            showSolveActions(solve.id);
            saveState(50);
            // The solve is in. Leave the time on the display — it stays until
            // the next solve starts, so it can actually be read.
            if (display) display.textContent = fmt(elapsed);

            // After short delay, roll next scramble and re-render list with focus on last solve
            setTimeout(() => {
                rollScramble(sess.event);
                renderAll();
                resetToIdleForNext();
            }, 50);
        } else {
            resetPhaseToIdle();
            renderPhaseBadge();
        }
    }

    function resetToIdleForNext() {
        // Classes only — the time itself stays put and is cleared when the
        // next solve actually starts.
        resetPhaseToIdle();
        setDisplayClass(null);
        renderPhaseBadge();
    }

    function speak(text) {
        try {
            if ('speechSynthesis' in window) {
                const u = new SpeechSynthesisUtterance(text);
                u.rate = 1.1;
                // The inspection cues are translated, so the voice has to
                // match — an English voice reading "8 segundos" is unusable.
                u.lang = (window.AppI18N && window.AppI18N.locale) ? window.AppI18N.locale() : 'en-US';
                window.speechSynthesis.cancel();
                window.speechSynthesis.speak(u);
            }
        } catch (e) { /* ignore */ }
    }

    function clearCurrentSession() {
        const sess = getSession();
        if (!sess || sess.solves.length === 0) return;
        if (confirm(T('confirm.clearSolves', 'Clear all {n} solves in "{name}"?')
            .replace('{n}', sess.solves.length).replace('{name}', sessionLabel(sess)))) {
            sess.solves = [];
            sess.clearedAt = Date.now();
            hideUndo();
            pbsChanged();
            saveState();
            renderSolveList();
            renderStatsPanel();
        }
    }

    // ========== EVENT BINDINGS ==========
    // Bind only once per page lifetime to prevent listener accumulation on
    // repeated navigations to #timer-view (initTimerView calls us via onEnter).
    let _globalListenersBound = false;
    function bindEvents() {
        if (_globalListenersBound) {
            // Re-attach only the per-view pointer handlers (safe to redo).
            const wrap = timerTapSurface();
            if (wrap && !wrap._csBtnBound) {
                wrap.addEventListener('mousedown', onPointerDown);
                wrap.addEventListener('touchstart', onPointerDown, { passive: false });
                wrap._csBtnBound = true;
            }
            return;
        }
        _globalListenersBound = true;
        document.addEventListener('keydown', onGlobalKeydown, true);
        document.addEventListener('keyup', onGlobalKeyup, true);
        document.addEventListener('mouseup', onPointerUp);
        document.addEventListener('touchend', onPointerUp);

        const wrap = timerTapSurface();
        if (wrap && !wrap._csBtnBound) {
            wrap.addEventListener('mousedown', onPointerDown);
            wrap.addEventListener('touchstart', onPointerDown, { passive: false });
            wrap._csBtnBound = true;
        }
    }

    // Only the area between the scramble and the stats starts a solve. Binding
    // the whole centre column meant a tap on the event or session picker ran
    // preventDefault() — which is exactly what stops a native <select> from
    // opening — and started the timer instead of showing the list.
    function timerTapSurface() {
        return $('#cs-timer-display-area') || $('.cstimer-center');
    }

    function isTypingTarget(t) {
        if (!t) return false;
        if (t.closest && t.closest('input')) return true; // any <input> (text, number, etc.)
        if (t.tagName === 'TEXTAREA') return true;
        if (t.isContentEditable) return true;
        return false;
    }

    function onGlobalKeydown(e) {
        // Only handle when on timer view
        const timerView = $('#timer-view');
        if (!timerView || !timerView.classList.contains('active')) return;
        // Nor what is pressed on the times of an average: Escape closes that,
        // not the sheet under it.
        if (_average) { e.stopImmediatePropagation(); return; }
        if (_card && _card.el.contains(e.target)) {
            if (e.key === 'Escape') {
                // Back to the list, and not out of the phone's sheet as well.
                e.preventDefault();
                e.stopImmediatePropagation();
                closeSolveCard();
                return;
            }
            if (isCardKey(e)) return;
        }
        // Don't intercept typing
        if (isTypingTarget(e.target)) return;
        // Keys pressed on the Undo button are the button's.
        if (_undo && _undo.bar.contains(e.target)) return;
        if (_unsaved && _unsaved.contains(e.target)) return;
        // It is up for seconds only: the first Tab goes straight to it.
        if (e.key === 'Tab' && !e.shiftKey && _undo && !_undo.tabbed) {
            e.preventDefault();
            _undo.tabbed = true;
            _undo.btn.focus();
            return;
        }
        // The same for the "Share" of a record.
        const share = _pbNotice && _pbNotice.btn;
        if (share && e.target === share) return;
        if (share && e.key === 'Tab' && !e.shiftKey && !_pbNotice.tabbed) {
            e.preventDefault();
            _pbNotice.tabbed = true;
            share.focus();
            return;
        }
        // Block inspection time handlers we'll set up first
        if (TSTATE.settings.useManualEntry) return;

        if (e.code === 'Space') {
            e.preventDefault();
            e.stopPropagation();
            // A key held down repeats: that is one press, not a phase after another.
            if (e.repeat && TSTATE.phase === 'running' && window.TimerPhases && window.TimerPhases.enabled()) return;
            spaceAction('down');
        } else if (['Digit1','Numpad1'].includes(e.code) || e.key === '1') {
            e.preventDefault(); markLastSolvePenalty('OK');
        } else if (['Digit2','Numpad2'].includes(e.code) || e.key === '2') {
            e.preventDefault(); markLastSolvePenalty('+2');
        } else if (['Digit3','Numpad3'].includes(e.code) || e.key === '3') {
            e.preventDefault(); markLastSolvePenalty('DNF');
        } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
            e.preventDefault(); deleteLastSolve();
        } else if (e.key === 'Escape') {
            hideSolveActions();
        } else if (e.key === 'Backspace' && e.shiftKey) {
            // Shift+Backspace deletes the just-stopped solve (stop overlay hint)
            if (TSTATE.phase === 'idle' || TSTATE.phase === 'stopped') {
                e.preventDefault();
                deleteLastSolve();
                hideSolveActions();
            }
        } else if (e.key === 'Backspace') {
            // csTimer removes the last solve on Backspace when timer is idle
            if (TSTATE.phase === 'idle') {
                e.preventDefault();
                deleteLastSolve();
            }
        }
    }

    function onGlobalKeyup(e) {
        const timerView = $('#timer-view');
        if (!timerView || !timerView.classList.contains('active')) return;
        if (_average || isTypingTarget(e.target)) return;
        if (_undo && _undo.bar.contains(e.target)) return;
        if (_pbNotice && e.target === _pbNotice.btn) return;
        if (_unsaved && _unsaved.contains(e.target)) return;
        if (isCardKey(e)) return;
        if (TSTATE.settings.useManualEntry) return;
        if (e.code === 'Space') {
            e.preventDefault();
            e.stopPropagation();
            spaceAction('up');
        }
    }

    function onPointerDown(e) {
        const timerView = $('#timer-view');
        if (!timerView || !timerView.classList.contains('active')) return;
        if (TSTATE.settings.useManualEntry) return;
        // Don't capture presses on anything interactive.
        if (e.target.closest && e.target.closest('button, select, a[href], label, [role="button"]')) return;
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        spaceAction('down');
    }

    function onPointerUp(e) {
        const timerView = $('#timer-view');
        if (!timerView || !timerView.classList.contains('active')) return;
        if (TSTATE.settings.useManualEntry) return;
        if (TSTATE.phase === 'holding' || TSTATE.phase === 'ready') {
            spaceAction('up');
        }
    }

    function spaceAction(type) {
        const t = performance.now();
        if (type === 'down') {
            // A DNF'd inspection waits for a press to clear it.
            if (TSTATE.phase === 'inspection_dnf') { resetPhaseToIdle(); return; }
            // With phase times on, the first presses mark the phases (timer-phases.js).
            if (TSTATE.phase === 'running' && window.TimerPhases && window.TimerPhases.press(t - solveTimer.runStart)) return;
            solveTimer.press(t);
        } else if (type === 'up') {
            solveTimer.release(t);
        }
    }

    // ========== SOLVE MUTATIONS ==========
    // What the account sync needs to carry a change to other devices: when
    // a solve was edited, and which ones were deleted (sync.js).
    function tombstone(sess, id) {
        if (!id) return;
        sess.deletedIds = (sess.deletedIds || []).concat(id).slice(-2000);
    }

    // The last solve deleted, for as long as the bar that takes it back is up.
    const UNDO_MS = 7000;
    let _undo = null;

    function hideUndo() {
        if (!_undo) return;
        clearTimeout(_undo.timer);
        _undo.bar.remove();
        _undo = null;
    }

    function offerUndo(sess, solve, index) {
        hideUndo();
        const bar = document.createElement('div');
        bar.className = 'cs-undo';
        bar.setAttribute('role', 'alert');
        const text = document.createElement('span');
        text.textContent = T('timer.solveDeleted', 'Time deleted: {t}').replace('{t}', fmt(effectiveMs(solve)));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cs-undo-btn';
        btn.textContent = T('timer.undoDelete', 'Undo');
        btn.addEventListener('click', undoDelete);
        bar.append(text, btn);
        // On a phone the list is a modal sheet: what is outside it is out of
        // a screen reader's reach.
        (document.querySelector('.cs-sheet.open') || document.body).appendChild(bar);
        const before = sess.solves[index - 1];
        _undo = { bar, btn, sessionId: sess.id, solve, index, beforeId: before && before.id, tabbed: false };
        const expire = () => {
            // Not from under somebody about to press it.
            if (bar.contains(document.activeElement)) _undo.timer = setTimeout(expire, UNDO_MS);
            else hideUndo();
        };
        _undo.timer = setTimeout(expire, UNDO_MS);
    }

    function undoDelete() {
        const { sessionId, solve, index, beforeId } = _undo;
        hideUndo();
        const sess = TSTATE.sessions[sessionId];
        if (!sess) return;
        // As a new solve: the account may already know the old id as deleted,
        // and would take it away again.
        const back = Object.assign({}, solve, { id: uid() });
        // After the one it followed; a sync may have moved the others.
        const at = beforeId ? sess.solves.findIndex(s => s.id === beforeId) : -1;
        sess.solves.splice(at === -1 ? index : at + 1, 0, back);
        if (_lastStoppedSolveId === solve.id) _lastStoppedSolveId = back.id;
        pbsChanged();
        saveState(50);
        renderSolveList();
        renderStatsPanel();
    }

    function markLastSolvePenalty(penalty) {
        // A hand on the keyboard to stop the clock must not touch the solve before.
        if (isBusy()) return;
        const sess = getSession();
        if (!sess || sess.solves.length === 0) return;
        const last = sess.solves[sess.solves.length - 1];
        if (penalty === 'OK') {
            last.penalty = '';
        } else {
            last.penalty = penalty;
        }
        last.editedAt = Date.now();
        hideSolveActions();
        const notice = _pbNotice;
        pbsChanged();
        recheckPB(notice, last.id);
        saveState(50);
        renderSolveList();
        renderStatsPanel();
        penaltyChanged(last);
    }

    function deleteLastSolve() {
        const sess = getSession();
        if (!sess || sess.solves.length === 0) return;
        if (TSTATE.phase !== 'idle') return;
        const solve = sess.solves.pop();
        tombstone(sess, solve.id);
        offerUndo(sess, solve, sess.solves.length);
        pbsChanged();
        saveState(50);
        renderSolveList();
        renderStatsPanel();
    }

    function deleteSolveById(solveId) {
        const sess = getSession();
        if (!sess) return;
        const index = sess.solves.findIndex(s => s.id === solveId);
        const solve = sess.solves[index];
        sess.solves = sess.solves.filter(s => s.id !== solveId);
        tombstone(sess, solveId);
        if (solve) offerUndo(sess, solve, index);
        pbsChanged();
        saveState(50);
        renderSolveList();
        renderStatsPanel();
    }

    function setSolveTime(solveId, newTimeMs) {
        const sess = getSession();
        if (!sess) return;
        const s = sess.solves.find(x => x.id === solveId);
        if (!s) return;
        s.time = Math.max(0, Math.round(newTimeMs));
        s.editedAt = Date.now();
        pbsChanged();
        saveState(50);
        renderSolveList();
        renderStatsPanel();
    }

    function setSolvePenalty(solveId, penalty) {
        const sess = getSession();
        if (!sess) return;
        const s = sess.solves.find(x => x.id === solveId);
        if (!s) return;
        s.penalty = penalty;
        s.editedAt = Date.now();
        const notice = _pbNotice;
        pbsChanged();
        recheckPB(notice, s.id);
        saveState(50);
        renderSolveList();
        renderStatsPanel();
        penaltyChanged(s);
    }

    // The daily challenge follows its attempt until it is sent (daily.js).
    function penaltyChanged(solve) {
        document.dispatchEvent(new CustomEvent('cs-solve-penalty', { detail: { solve } }));
    }

    /** A typed time → ms; NaN, 0 or less when it is not one. */
    function parseTime(raw) {
        // Accept formats: "1234" = 12.34s, "1.23", "12:34.5", and "1,23"
        raw = raw.replace(',', '.');
        let ms = null;
        if (raw.includes(':')) {
            const parts = raw.split(':');
            const m = parseInt(parts[0], 10) || 0;
            const s = parseFloat(parts[1]) || 0;
            ms = m * 60000 + Math.round(s * 1000);
        } else if (raw.includes('.')) {
            const s = parseFloat(raw);
            ms = Math.round(s * 1000);
        } else {
            // Treat as raw centiseconds input like csTimer manual: "1234" -> 12.34
            const v = parseInt(raw, 10);
            ms = Math.round(v * 10); // treating as centiseconds -> 100ms increments
            // Actually interpret as X[Y.Z] style — see below fallback
            // If 4+ digits, treat last 2 as decimal
            ms = null;
            if (raw.length >= 4) {
                // 4+ digits: SS.CC (e.g. "1234" = 12.34s)
                const whole = raw.slice(0, -2);
                const cents = raw.slice(-2);
                ms = parseInt(whole, 10) * 1000 + parseInt(cents, 10) * 10;
            } else if (raw.length === 3) {
                // 3 digits: X.YY (e.g. "455" = 4.55s, "123" = 1.23s)
                const whole = raw.slice(0, 1);
                const cents = raw.slice(1);
                ms = parseInt(whole, 10) * 1000 + parseInt(cents, 10) * 10;
            } else {
                // 1-2 digits: whole seconds (e.g. "4" = 4.00s, "45" = 45.00s)
                ms = parseInt(raw, 10) * 1000;
            }
        }
        return ms;
    }

    async function manualEntrySubmit() {
        const input = $('#cs-manual-input');
        if (!input) return;
        const raw = input.value.trim();
        if (!raw) return;
        const ms = parseTime(raw);
        if (!ms || ms <= 0) {
            input.value = '';
            input.placeholder = 'Invalid';
            return;
        }
        const sess = getSession();
        if (!sess) return;
        const had = milestonesBefore(sess.event);
        if (pbCache) pbCache.get(sess.event);
        sess.solves.push({
            id: uid(),
            time: ms,
            scramble: TSTATE.currentScramble,
            event: sess.event,
            penalty: '',
            timestamp: Date.now(),
        });
        if (pbCache) showNewPB(pbCache.solveAdded(sess));
        showMilestones(had, sess.event);
        input.value = '';
        rollScramble(sess.event);
        saveState(50);
        renderAll();
    }

    // ========== RENDERING ==========
    function renderAll() {
        // Settings first: renderSessionTabs() announces the session list to
        // the mobile top bar, which mirrors these controls. Announcing before
        // they hold the current session's event published a stale one.
        renderSettings();
        renderSessionTabs();
        renderHeaderStats();
        renderSolveList();
        renderStatsPanel();
        renderScramble();
        renderTwisty();
        // The idle badge ships as static English in the markup; render it so
        // the first paint is in the chosen language, not just after a solve.
        renderPhaseBadge();
    }

    function renderSessionTabs() {
        // Runs on every renderAll(), so it covers create / switch / rename /
        // delete for anything mirroring the session list (the mobile picker).
        document.dispatchEvent(new CustomEvent('cs-sessions-changed'));
        const wrap = $('#cs-session-tabs');
        if (!wrap) return;
        wrap.innerHTML = '';
        TSTATE.sessionOrder.forEach((sid, idx) => {
            const sess = TSTATE.sessions[sid];
            const btn = document.createElement('button');
            btn.className = 'cs-session-tab' + (sid === TSTATE.activeSession ? ' active' : '');
            btn.dataset.sessionId = sid;
            btn.title = `${sessionLabel(sess)} — ${EVENT_INFO[sess.event]?.name || sess.event}`;
            btn.innerHTML = `
                <span class="cs-session-tab-num">${idx + 1}</span>
                <span class="cs-session-tab-name"></span>
            `;
            // Use textContent for user-controlled session name (avoid XSS from imported JSON)
            btn.querySelector('.cs-session-tab-name').textContent = sessionLabel(sess);
            btn.addEventListener('click', (e) => {
                if (e.target.classList.contains('cs-session-tab-close')) return;
                switchSession(sid);
            });
            // Long press / right-click to delete
            btn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                if (TSTATE.sessionOrder.length <= 1) {
                    alert(T('alert.lastSession', 'Cannot delete the only session.'));
                    return;
                }
                if (confirm(T('confirm.deleteSession', 'Delete session "{name}"? This will remove all its solves.').replace('{name}', sessionLabel(sess))) && (e.target.classList.contains('cs-session-tab-close') || true)) {
                    deleteSession(sid);
                }
            });
            // Close (X) button appears on hover
            const close = document.createElement('span');
            close.className = 'cs-session-tab-close';
            close.textContent = '×';
            close.title = T('timer.deleteSession', 'Delete');
            close.addEventListener('click', (e) => {
                e.stopPropagation();
                if (TSTATE.sessionOrder.length <= 1) {
                    alert(T('alert.lastSession', 'Cannot delete the only session.'));
                    return;
                }
                if (confirm(T('confirm.deleteSession', 'Delete session "{name}"? This will remove all its solves.').replace('{name}', sessionLabel(sess)))) {
                    deleteSession(sid);
                }
            });
            btn.appendChild(close);
            wrap.appendChild(btn);
        });
        // Add (+) button
        const add = document.createElement('button');
        add.className = 'cs-session-tab-add';
        add.textContent = '+';
        add.title = T('timer.newSession', 'New session');
        add.addEventListener('click', async () => {
            const name = prompt(T('prompt.sessionName', 'Session name:'),
                T('timer.sessionN', 'Session {n}').replace('{n}', TSTATE.sessionOrder.length + 1));
            if (name && name.trim()) {
                const sess = getSession();
                await newSession(name.trim(), sess ? sess.event : DEFAULT_EVENT);
                renderAll();
            }
        });
        wrap.appendChild(add);
    }

    function renderHeaderStats() {
        const sess = getSession();
        const titleEl = $('#cs-session-title');
        if (titleEl) {
            titleEl.textContent = sess ? sessionLabel(sess) : '—';
        }
        const eventEl = $('#cs-event-label');
        if (eventEl) {
            const info = sess ? EVENT_INFO[sess.event] : null;
            eventEl.textContent = info ? info.name : (sess ? sess.event : '');
        }
        const nameEl = $('#cs-event-naming');
        if (nameEl) {
            const info = sess ? EVENT_INFO[sess.event] : null;
            nameEl.textContent = (info && info.format === 'mo3')
                ? T('timer.meanOf3', 'Mean of 3')
                : T('timer.avgOf5', 'Average of 5');
        }
    }

    function renderScramble() {
        const disp = $('#cs-scramble-text');
        if (!disp) return;
        disp.textContent = TSTATE.currentScramble || T('timer.generating', 'Generating scramble…');
        // The cross panel (cross-solver.js) follows the scramble.
        document.dispatchEvent(new CustomEvent('cs-scramble-changed', { detail: { scramble: TSTATE.currentScramble, event: (getSession() || {}).event } }));
        // With a smart cube connected, the module re-renders the scramble
        // as per-move tokens so progress can be highlighted.
        if (window.SmartCube && window.SmartCube.decorateScramble) window.SmartCube.decorateScramble();
    }

    function renderTwisty() {
        const sess = getSession();
        const twisty = $('#cs-twisty');
        const sq1Diagram = $('#cs-sq1-diagram');
        if (!twisty || !sess) return;
        const info = EVENT_INFO[sess.event];
        const puzzle = info?.puzzle || '3x3x3';

        // Square-1: csTimer-style flat diagram instead of the 3D player.
        if (sess.event === 'sq1' && sq1Diagram && window.Square1Drawer) {
            twisty.style.display = 'none';
            sq1Diagram.style.display = '';
            window.Square1Drawer.render(sq1Diagram, TSTATE.currentScramble || '');
            return;
        }
        if (sq1Diagram) sq1Diagram.style.display = 'none';
        twisty.style.display = '';

        const engine = window.ScrambleEngine;
        const alg = engine ? engine.normalizeAlgFor(puzzle, TSTATE.currentScramble || '') : (TSTATE.currentScramble || '');
        twisty.setAttribute('puzzle', puzzle);
        if (engine) engine.applyViz(twisty, puzzle);
        twisty.setAttribute('alg', alg);
    }

    function renderPhaseBadge(badgeText) {
        const el = $('#cs-status-text');
        if (!el) return;
        const phases = {
            idle: badgeText || T('timer.phase.idle', 'Hold Space / Tap'),
            inspecting: T('timer.phase.inspecting', 'Inspecting'),
            holding: T('timer.phase.holding', 'Hold to ready'),
            ready: T('timer.phase.ready', 'READY'),
            running: T('timer.phase.running', 'Solve!'),
            stopped: T('timer.phase.stopped', 'Stopped'),
            inspection_dnf: T('timer.phase.dnf', 'DNF'),
        };
        el.textContent = phases[TSTATE.phase] || TSTATE.phase;
        el.className = 'cs-status-text cs-phase-' + TSTATE.phase;
    }

    function renderSolveList() {
        const sess = getSession();
        const list = $('#cs-solve-list');
        if (!list || !sess) return;
        refreshSolveCard();
        const visible = TSTATE.settings.showAllSolves > 0
            ? sess.solves.slice(-TSTATE.settings.showAllSolves)
            : sess.solves;

        if (visible.length === 0) {
            list.innerHTML = `<div class="cs-empty">${esc(T('timer.noSolves', 'No solves yet — press space to start!'))}</div>`;
            return;
        }

        const bestSingle = getBestSingle(sess.solves);
        const worstSingle = getWorstSingle(sess.solves);
        const pbSingle = pbCache ? pbCache.get(sess.event).single : null;

        // Per-solve status: PB, session best, worst
        list.innerHTML = '';

        // Reverse for top-down display (newest first). Build rows defensively
        // (using textContent for user data) to avoid XSS from imported JSON.
        const reversed = [...visible].reverse();
        for (const solve of reversed) {
            const div = document.createElement('div');
            const ms = effectiveMs(solve);
            const classes = ['cs-solve'];
            if (ms === Infinity) classes.push('cs-solve-dnf');
            if (ms !== Infinity && ms === bestSingle) classes.push('cs-solve-best');
            if (ms !== Infinity && pbSingle !== null && ms === pbSingle) classes.push('cs-solve-pb');
            if (ms !== Infinity && ms === worstSingle && sess.solves.length > 1) classes.push('cs-solve-worst');
            div.className = classes.join(' ');
            div.dataset.solveId = solve.id;

            const num = sess.solves.length - sess.solves.indexOf(solve);
            const scramble = solve.scramble || '';

            const del = document.createElement('button');
            del.className = 'cs-solve-del';
            del.title = 'Delete';
            del.textContent = '×';
            div.appendChild(del);

            const numEl = document.createElement('span');
            numEl.className = 'cs-solve-num';
            numEl.textContent = String(num);
            div.appendChild(numEl);

            // A button, so the keyboard opens the card too.
            const timeEl = document.createElement('button');
            timeEl.type = 'button';
            timeEl.className = 'cs-solve-time';
            timeEl.title = T('solve.open', 'See the scramble, the date and the comment');
            timeEl.textContent = fmt(ms);
            div.appendChild(timeEl);

            const penEl = document.createElement('span');
            penEl.className = 'cs-solve-pen';
            penEl.dataset.solveId = solve.id;
            penEl.dataset.pen = solve.penalty || 'OK';
            penEl.title = T('title.changePenalty', 'Click to change penalty');
            penEl.textContent = solve.penalty || 'OK';
            div.appendChild(penEl);

            const scrambEl = document.createElement('span');
            scrambEl.className = 'cs-solve-scramb';
            scrambEl.title = scramble;
            scrambEl.textContent = trimScramble(scramble);
            div.appendChild(scrambEl);

            list.appendChild(div);
        }

        // Bind events on the rendered rows using delegation
        if (!list._csSolveListBound) {
            list.addEventListener('click', (e) => {
                const target = e.target;
                if (target.classList.contains('cs-solve-del') || target.closest('.cs-solve-del')) {
                    e.stopPropagation();
                    const row = target.closest('.cs-solve');
                    if (row) deleteSolveById(row.dataset.solveId);
                    return;
                }
                const penEl = target.closest('.cs-solve-pen');
                if (penEl) {
                    e.stopPropagation();
                    const sid = penEl.dataset.solveId;
                    const cur = getSession()?.solves.find(x => x.id === sid);
                    if (!cur) return;
                    // Cycle: OK -> +2 -> DNF -> OK
                    const cycle = { '': '+2', '+2': 'DNF', 'DNF': '' };
                    setSolvePenalty(sid, cycle[cur.penalty || ''] || '');
                    return;
                }
                const row = target.closest('.cs-solve');
                if (row) openSolveCard(row.dataset.solveId);
            });
            list._csSolveListBound = true;
        }
    }

    // ========== ONE SOLVE ==========
    // What a row of the list opens: the solve whole, in the list's own
    // place, so on a phone it is inside the sheet and not over it.
    const COMMENT_MAX = 200;       // what the csTimer import and the account keep
    let _card = null;              // { el, id, refresh }

    /** Keys pressed in the card are not for the last solve, nor for the timer; Space outside its controls still is. */
    function isCardKey(e) {
        return !!_card && _card.el.contains(e.target) && !(e.code === 'Space' && e.target === _card.el);
    }

    function setSolveComment(solveId, text) {
        const sess = getSession();
        const s = sess && sess.solves.find(x => x.id === solveId);
        if (!s) return;
        const comment = text.trim().slice(0, COMMENT_MAX);
        if (comment === (s.comment || '')) return;
        if (comment) s.comment = comment; else delete s.comment;
        s.editedAt = Date.now();
        saveState(300);
    }

    function closeSolveCard() {
        if (!_card) return;
        const { el, id } = _card;
        const focused = el.contains(document.activeElement);
        _card = null;
        el.parentNode.classList.remove('is-solve-open');
        el.remove();
        const row = focused && [...$$('.cs-solve')].find(r => r.dataset.solveId === id);
        if (row) row.querySelector('.cs-solve-time').focus();
    }

    function refreshSolveCard() {
        if (!_card) return;
        const solve = getSession().solves.find(s => s.id === _card.id);
        if (solve) _card.refresh(solve); else closeSolveCard();
    }

    function openSolveCard(solveId) {
        const panel = $('.cs-solve-list-panel');
        const solve = getSession()?.solves.find(s => s.id === solveId);
        if (!panel || !solve) return;
        closeSolveCard();

        // Text only through textContent and value: scrambles and comments
        // come from imported files.
        const make = (tag, cls, text) => {
            const n = document.createElement(tag);
            n.className = cls;
            if (text !== undefined) n.textContent = text;
            return n;
        };
        const button = (cls, text, onClick) => {
            const n = make('button', cls, text);
            n.type = 'button';
            n.addEventListener('click', onClick);
            return n;
        };
        const field = (tag, cls, text) => {
            const label = make('label', 'cs-card-label', text), input = make(tag, `cs-input ${cls}`);
            label.append(input);
            return { label, input };
        };

        const el = make('div', 'cs-card');
        el.tabIndex = -1;
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', T('solve.details', 'Solve details'));

        const time = make('strong', 'cs-card-time');
        el.append(button('cs-btn-ghost cs-card-back', T('solve.back', 'Back to the list'), closeSolveCard), time);
        if (solve.timestamp) {
            const locale = window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en-GB';
            el.append(make('span', 'cs-card-date', new Date(solve.timestamp).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })));
        }

        const pens = make('div', 'cs-card-pens');
        pens.setAttribute('role', 'group');
        pens.setAttribute('aria-label', T('solve.penalty', 'Penalty'));
        const penButtons = ['', '+2', 'DNF'].map(p => button('cs-btn-ghost cs-card-pen', p || 'OK', () => setSolvePenalty(solveId, p)));
        pens.append(...penButtons);
        el.append(pens);

        if (solve.scramble) {
            const scramble = make('p', 'cs-card-scramble', solve.scramble);
            const copy = button('cs-btn-ghost cs-card-copy', T('algs.copy', 'Copy'), async () => {
                let done = T('fight.copied', 'Copied');
                try {
                    await navigator.clipboard.writeText(solve.scramble);
                } catch (e) {
                    // Selected, it takes one more press.
                    done = T('toast.copyFailed', 'Failed to copy');
                    window.getSelection().selectAllChildren(scramble);
                }
                copy.textContent = done;
                setTimeout(() => { copy.textContent = T('algs.copy', 'Copy'); }, 2000);
            });
            copy.setAttribute('aria-live', 'polite');
            const head = make('div', 'cs-card-head');
            head.append(make('span', 'cs-card-label', T('common.scramble', 'Scramble')), copy);
            el.append(head, scramble);
        }

        if (Array.isArray(solve.phases) && solve.phases.length === 4) {
            const phases = make('ol', 'cs-ph cs-card-phases');
            [['cross', 'Cross'], ['f2l', 'F2L'], ['oll', 'OLL'], ['pll', 'PLL']].forEach(([key, name], i) => {
                const item = make('li', 'cs-ph-i');
                item.append(make('span', '', T(`phases.${key}`, name)), make('b', '', fmt(Number(solve.phases[i]))));
                phases.append(item);
            });
            el.append(phases);
        }

        const comment = field('textarea', 'cs-card-comment', T('solve.comment', 'Comment (up to {n} characters)').replace('{n}', COMMENT_MAX));
        comment.input.maxLength = COMMENT_MAX;
        comment.input.rows = 3;
        comment.input.addEventListener('input', () => setSolveComment(solveId, comment.input.value));

        const raw = field('input', 'cs-card-raw', T('solve.rawTime', 'Time without the penalty'));
        raw.input.type = 'text';
        raw.input.autocomplete = 'off';
        const error = make('span', 'cs-card-error', T('solve.badTime', 'That is not a time. Try 12.34 or 1:02.34.'));
        error.setAttribute('role', 'alert');
        const valid = (ok) => { error.hidden = ok; raw.input.setAttribute('aria-invalid', String(!ok)); };
        valid(true);
        raw.input.addEventListener('change', () => {
            const ms = parseTime(raw.input.value.trim());
            valid(ms > 0);
            if (!(ms > 0)) return;
            raw.input.value = fmt(ms);
            setSolveTime(solveId, ms);
        });

        el.append(comment.label, raw.label, error,
            button('cs-btn-ghost cs-card-delete', T('timer.delete', 'Delete').trim(), () => deleteSolveById(solveId)));

        _card = {
            el, id: solveId,
            refresh(now) {
                time.textContent = fmt(effectiveMs(now));
                penButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(['', '+2', 'DNF'][i] === (now.penalty || ''))));
                // Not under somebody writing.
                if (document.activeElement !== comment.input) comment.input.value = now.comment || '';
                if (error.hidden && document.activeElement !== raw.input) raw.input.value = fmt(now.time);
            },
        };
        _card.refresh(solve);
        panel.appendChild(el);
        panel.classList.add('is-solve-open');
        el.focus();
    }

    // The four headline averages the mobile layout shows. Kept here so the
    // numbers have exactly one source, whichever layout is on screen.
    let _headlineStats = { avgLabel: 'Ao5', ao5: null, ao12: null, ao100: null, mean: null };
    function publishHeadlineStats(stats) {
        _headlineStats = stats;
        document.dispatchEvent(new CustomEvent('cs-stats-updated', { detail: stats }));
    }

    function renderStatsPanel() {
        const sess = getSession();
        const statsEl = $('#cs-stats-summary');
        if (!statsEl || !sess) return;
        const solves = sess.solves;
        const info = EVENT_INFO[sess.event];
        // Mo3 events (6x6, 7x7, FMC, BLD...) use plain average of 3,
        // not the Ao5-style "drop best & worst".
        const isMo3 = info && info.format === 'mo3';

        const count = getTotalSolves(solves);
        const mean = getMean(solves);
        const best = getBestSingle(solves);
        const bestAo5 = getBestAverage(solves, isMo3 ? 3 : 5, isMo3);
        const bestAo12 = getBestAverage(solves, 12, isMo3);
        const bestAo100 = getBestAverage(solves, 100, isMo3);
        const curAo5 = getAverage(solves, isMo3 ? 3 : 5, isMo3);
        const curAo12 = getAverage(solves, 12, isMo3);
        const curAo100 = getAverage(solves, 100, isMo3);
        const stdDev = getStdDev(solves);
        const success = getSuccessRate(solves);

        const avgLabel = info?.format === 'mo3' ? 'Mean-3' : 'Ao5';
        const sessionName = sessionLabel(sess);

        publishHeadlineStats({
            avgLabel,
            ao5: curAo5 === null ? null : fmtMean(curAo5),
            ao12: curAo12 === null ? null : fmtMean(curAo12),
            ao100: curAo100 === null ? null : fmtMean(curAo100),
            mean: mean === null ? null : fmt(mean),
        });

        const L = {
            count: T('stats.count', 'Solve count'),
            best: T('stats.best', 'Best single'),
            mean: T('stats.mean', 'Mean'),
            std: T('stats.std', 'Std dev'),
            bestPfx: T('stats.bestPrefix', 'Best'),
            currPfx: T('stats.currPrefix', 'Curr'),
            success: T('stats.success', 'Success'),
            averages: T('stats.averages', 'Averages'),
        };
        // A blank value is "is-empty", never "cs-empty": that class is the
        // "No solves yet" message, and its padding made each blank row 80px.
        const val = (v, f) => v === null
            ? { cls: 'is-empty', text: '—' }
            : { cls: '', text: f(v) };
        const line = (label, v) => `
            <div class="cs-statline">
                <span class="cs-label">${label}</span>
                <strong class="cs-val ${v.cls}">${v.text}</strong>
            </div>`;
        const cell = (v, avg) => `<td class="${v.cls}"${v.cls ? '' : ` data-avg="${avg}"`}>${v.text}</td>`;
        const avgRow = (label, cur, bestV) => {
            const kind = label === avgLabel ? 'ao5' : label.toLowerCase();
            return `
                <tr><th scope="row">${label}</th>${cell(val(cur, fmtMean), `current ${kind}`)}${cell(val(bestV, fmtMean), `best ${kind}`)}</tr>`;
        };

        // Singles first, then every average as current | best on one row:
        // ten stacked lines became five and a three-row table, and the
        // current Ao100 (computed all along) finally shows.
        statsEl.innerHTML = `
            ${line(L.count, { cls: '', text: String(count) })}
            ${line(L.best, val(best, fmt))}
            ${line(L.mean, val(mean, fmt))}
            ${line(L.std, val(stdDev, fmt))}
            ${line(L.success, val(success, (x) => (x * 100).toFixed(1) + '%'))}
            <table class="cs-avg-table">
                <thead><tr>
                    <th scope="col"><span class="cs-sr">${L.averages}</span></th>
                    <th scope="col">${L.currPfx}</th>
                    <th scope="col">${L.bestPfx}</th>
                </tr></thead>
                <tbody>${avgRow(avgLabel, curAo5, bestAo5)}${avgRow('Ao12', curAo12, bestAo12)}${avgRow('Ao100', curAo100, bestAo100)}
                </tbody>
            </table>
            ${pbBlock(sess.event, avgLabel)}
        `;
        // Every average opens the times behind it. (The tests draw the panel
        // on something that is not an element.)
        const averages = statsEl.querySelectorAll ? statsEl.querySelectorAll('[data-avg]') : [];
        for (const el of averages) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cs-avg-btn';
            btn.textContent = el.textContent;
            btn.setAttribute('aria-label', `${el.textContent}. ${T('avg.open', 'See the times of this average')}`);
            btn.addEventListener('click', () => openAverage(...el.dataset.avg.split(' ')));
            el.replaceChildren(btn);
        }
    }

    // The records of this event over every session (timer-pbs.js).
    function pbBlock(event, avgLabel) {
        if (!pbCache) return '';
        const pb = pbCache.get(event);
        const nSess = TSTATE.sessionOrder.filter(id => TSTATE.sessions[id] && TSTATE.sessions[id].event === event).length;
        const cell = (label, v, f, kind) => `<div><dt>${esc(label)}</dt><dd class="${v === null ? 'is-empty' : ''}"${v !== null && kind ? ` data-avg="pb ${kind}"` : ''}>${v === null ? '—' : esc(f(v))}</dd></div>`;
        const evName = (EVENT_INFO[event] || {}).name || event;
        return `
            <div class="cs-pbs">
                <div class="cs-pbs-head"><span>${esc(T('pb.title', 'Personal bests'))}</span><small>${esc(evName)} · ${esc((nSess === 1 ? T('pb.oneSession', '1 session') : T('pb.sessions', '{n} sessions')).replace('{n}', nSess))}</small></div>
                <dl class="cs-pbs-grid">
                    ${cell(T('pb.single', 'Single'), pb.single, fmt)}${cell(avgLabel, pb.ao5, fmtMean, 'ao5')}${cell('Ao12', pb.ao12, fmtMean, 'ao12')}${cell('Ao100', pb.ao100, fmtMean, 'ao100')}
                </dl>
                ${window.Achievements ? window.Achievements.button() : ''}
            </div>`;
    }

    // ---------- the times behind an average ----------
    let _average = null;         // the dialog, while it is open

    /** 12.34, 14.34+ or DNF, in brackets when it does not count. */
    function averageTime(solve, excluded) {
        const time = fmt(effectiveMs(solve)) + (solve.penalty === '+2' ? '+' : '');
        return excluded ? `(${time})` : time;
    }

    function averageText(title, when, parts) {
        const rows = parts.solves.map((s, i) => `${i + 1}. ${averageTime(s, parts.excluded[i])}${s.scramble ? `   ${s.scramble}` : ''}`);
        return [title, when, '', ...rows].filter((line, i) => i !== 1 || line).join('\n');
    }

    /** When those solves were made: a moment, or from one to another. */
    function averageWhen(solves) {
        const times = solves.map(s => new Date(s.timestamp).getTime()).filter(t => t > 0);
        if (!times.length) return '';
        const locale = window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en';
        return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).formatRange(Math.min(...times), Math.max(...times));
    }

    function closeAverage() {
        if (_average) _average.close();
    }

    /** @param which 'current' or 'best' of this session, or 'pb' of all of them */
    function openAverage(which, kind) {
        let sess = getSession();
        // Never over a running clock.
        if (!sess || _average || isBusy()) return;
        const mo3 = isMo3Event(sess.event);
        let size = { ao5: mo3 ? 3 : 5, ao12: 12, ao100: 100 }[kind];
        let end = sess.solves.length;
        if (which !== 'current') {
            const at = which === 'pb' ? pbCache.find(sess.event, kind) : getBestAverageAt(sess.solves, size, mo3);
            if (!at) return;
            if (which === 'pb') { sess = at.session; size = at.size; }
            end = at.end;
        }
        const parts = getAverageParts(sess.solves.slice(0, end), size, mo3);
        if (!parts) return;

        const label = { ao5: mo3 ? 'Mean-3' : 'Ao5', ao12: 'Ao12', ao100: 'Ao100' }[kind];
        const name = {
            current: T('avg.current', 'Current {name}'),
            best: T('avg.best', 'Best {name} of the session'),
            pb: T('avg.pb', 'Personal best {name}'),
        }[which].replace('{name}', label);
        const evName = (EVENT_INFO[sess.event] || {}).name || sess.event;
        const when = averageWhen(parts.solves);

        const make = (tag, cls, text) => {
            const el = document.createElement(tag);
            el.className = cls;
            if (text) el.textContent = text;
            return el;
        };
        const dialog = make('dialog', 'cs-average');
        dialog.setAttribute('aria-labelledby', 'cs-average-title');
        const title = make('h2', 'cs-average-title', name);
        title.id = 'cs-average-title';
        const close = make('button', 'cs-average-close', '×');
        close.type = 'button';
        close.setAttribute('aria-label', T('aria.close', 'Close'));
        close.addEventListener('click', closeAverage);

        const list = make('ol', 'cs-average-list');
        list.tabIndex = 0;       // so the arrow keys can scroll it
        list.setAttribute('aria-labelledby', 'cs-average-title');
        parts.solves.forEach((s, i) => {
            const row = make('li', parts.excluded[i] ? 'is-excluded' : '');
            row.append(make('span', 'cs-average-num', String(i + 1)), make('strong', 'cs-average-time', averageTime(s, parts.excluded[i])), make('span', 'cs-average-scramble', s.scramble || '—'));
            list.appendChild(row);
        });

        const foot = make('div', 'cs-average-foot');
        const said = make('span', 'cs-average-said');
        said.setAttribute('role', 'status');
        const copy = make('button', 'cs-btn-primary', T('avg.copy', 'Copy'));
        copy.type = 'button';
        copy.addEventListener('click', async () => {
            let ok = true;
            try { await navigator.clipboard.writeText(averageText(`${evName} · ${name}: ${fmtMean(parts.value)}`, when, parts)); } catch (e) { ok = false; }
            said.textContent = ok ? T('avg.copied', 'Copied') : T('avg.copyFail', 'It could not be copied. Select the times and copy them.');
        });
        foot.append(said, copy);

        dialog.append(close, title, make('p', 'cs-average-value', fmtMean(parts.value)),
            make('p', 'cs-average-meta', [evName, sessionLabel(sess), when].filter(Boolean).join(' · ')), list);
        if (parts.excluded.includes(true)) dialog.appendChild(make('p', 'cs-average-note', T('avg.brackets', 'In brackets: times that do not count for the average.')));
        dialog.appendChild(foot);
        // A click outside it lands on the dialog too, as one on its margins does.
        dialog.addEventListener('click', (e) => {
            const box = dialog.getBoundingClientRect();
            const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
            if (e.target === dialog && !inside) closeAverage();
        });
        dialog.addEventListener('close', () => { _average = null; dialog.remove(); });
        document.body.appendChild(dialog);
        _average = dialog;
        dialog.showModal();
        copy.focus();
    }

    function renderSettings() {
        // Sync DOM input states to current settings
        const s = TSTATE.settings;
        if ($('#cs-setting-hold-delay')) $('#cs-setting-hold-delay').value = s.spacebarHold;
        if ($('#cs-setting-inspection')) $('#cs-setting-inspection').value = s.inspection;
        if ($('#cs-setting-voice')) $('#cs-setting-voice').value = s.voiceCues;
        if ($('#cs-setting-hide-time')) $('#cs-setting-hide-time').checked = s.hideTimeDuring;
        if ($('#cs-setting-hide-scramble')) $('#cs-setting-hide-scramble').checked = s.hideScrambleDuring;
        if ($('#cs-setting-manual-mode')) $('#cs-setting-manual-mode').checked = s.useManualEntry;
        if ($('#cs-setting-pb-notice')) $('#cs-setting-pb-notice').checked = s.pbNotice !== false;
        if ($('#cs-setting-show-last')) $('#cs-setting-show-last').value = s.showAllSolves;
        if ($('#cs-setting-event')) {
            const sess = getSession();
            if (sess) $('#cs-setting-event').value = sess.event;
        }
    }

    let _settingsBound = false;
    function bindSettingsEvents() {
        if (_settingsBound) return;
        _settingsBound = true;
        const on = (id, evt, fn) => { const el = $('#' + id); if (el) el.addEventListener(evt, fn); };
        on('cs-setting-hold-delay', 'change', e => {
            TSTATE.settings.spacebarHold = parseInt(e.target.value, 10) || 0;
            saveState();
        });
        on('cs-setting-inspection', 'change', e => {
            TSTATE.settings.inspection = e.target.value;
            saveState();
        });
        on('cs-setting-voice', 'change', e => {
            TSTATE.settings.voiceCues = e.target.value;
            saveState();
        });
        on('cs-setting-hide-time', 'change', e => {
            TSTATE.settings.hideTimeDuring = e.target.checked;
            applyOverlayStates();
            saveState();
        });
        on('cs-setting-hide-scramble', 'change', e => {
            TSTATE.settings.hideScrambleDuring = e.target.checked;
            applyOverlayStates();
            saveState();
        });
        on('cs-setting-pb-notice', 'change', e => {
            TSTATE.settings.pbNotice = e.target.checked;
            if (!e.target.checked) hidePBToast();
            saveState();
        });
        on('cs-setting-manual-mode', 'change', e => {
            TSTATE.settings.useManualEntry = e.target.checked;
            toggleManualMode();
            saveState();
        });
        on('cs-setting-show-last', 'change', e => {
            TSTATE.settings.showAllSolves = parseInt(e.target.value, 10);
            saveState();
            renderSolveList();
        });
        on('cs-setting-event', 'change', e => {
            const sess = getSession();
            if (!sess) return;
            sess.event = e.target.value;
            sess.updatedAt = Date.now();
            pbsChanged();
            rollScramble(sess.event);
            saveState();
            renderAll();
        });

        // Action buttons
        on('cs-btn-new-scramble', 'click', () => {
            const sess = getSession();
            if (!sess) return;
            rollScramble(sess.event);
            saveState();
        });
        on('cs-btn-clear-session', 'click', () => clearCurrentSession());
        on('cs-btn-clear-session-2', 'click', () => clearCurrentSession());
        on('cs-btn-delete-last', 'click', () => deleteLastSolve());
        on('cs-btn-export', 'click', exportJSON);
        on('cs-btn-import', 'click', () => {
            const input = $('#cs-import-file');
            if (input) input.click();
        });
        on('cs-import-file', 'change', importJSON);
        on('cs-btn-import-cstimer', 'click', () => {
            const input = $('#cs-import-file');
            if (input) input.click();
        });
        on('cs-btn-rename-session', 'click', () => {
            const sess = getSession();
            if (!sess) return;
            const n = prompt(T('prompt.renameSession', 'Rename session:'), sessionLabel(sess));
            if (n && n.trim()) renameSession(TSTATE.activeSession, n.trim());
        });
        on('cs-btn-fullscreen', 'click', () => {
            const tv = $('#timer-view');
            if (!tv) return;
            if (document.fullscreenElement) {
                document.exitFullscreen();
            } else {
                tv.requestFullscreen?.();
            }
        });
        // Manual entry submit
        on('cs-manual-submit', 'click', manualEntrySubmit);
        on('cs-manual-input', 'keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); manualEntrySubmit(); }
            if (e.key === 'Escape') { e.target.value = ''; }
        });
    }

    function toggleManualMode() {
        const m = $('#cs-manual-entry');
        const k = $('#cs-timer-display-area');
        if (m) m.style.display = TSTATE.settings.useManualEntry ? 'flex' : 'none';
        if (k) k.style.display = TSTATE.settings.useManualEntry ? 'none' : 'flex';
    }

    function applyOverlayStates() {
        const tv = $('#timer-view');
        if (!tv) return;
        if (TSTATE.settings.hideTimeDuring) tv.classList.add('cs-hide-time'); else tv.classList.remove('cs-hide-time');
        if (TSTATE.settings.hideScrambleDuring) tv.classList.add('cs-hide-scramble'); else tv.classList.remove('cs-hide-scramble');
    }

    // ========== EXPORT / IMPORT ==========
    function exportJSON() {
        const dataStr = JSON.stringify({
            sessions: TSTATE.sessions,
            sessionOrder: TSTATE.sessionOrder,
            settings: TSTATE.settings,
            activeSession: TSTATE.activeSession,
            exportedAt: nowIso(),
            app: 'CubingHQ/csTimer-Clone v1'
        }, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cstimer-backup-${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    function exportCSV() {
        const sess = getSession();
        if (!sess) return;
        const rows = [['Index', 'Time(ms)', 'Time(s)', 'Penalty', 'Scramble', 'Date']];
        sess.solves.forEach((s, i) => {
            rows.push([
                String(i + 1),
                String(s.time),
                (s.time / 1000).toFixed(3),
                s.penalty || 'OK',
                s.scramble || '',
                new Date(s.timestamp).toISOString()
            ]);
        });
        const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cstimer-${sessionLabel(sess)}-${new Date().toISOString().slice(0,10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // ---- importing from csTimer ----------------------------------------
    // csTimer's "Export to file" (cstimer-import.js reads it). Its sessions
    // are added beside the ones here, never in their place. A session
    // imported before (the same csTimer session, known by its first solve)
    // only gets the solves it did not have, so importing again later just
    // brings the new times over.
    function writeNow(from = TSTATE) {
        const seen = _lastRaw;
        takeStored();
        try {
            const raw = JSON.stringify({
                sessions: from.sessions,
                sessionOrder: from.sessionOrder,
                settings: from.settings,
                activeSession: from.activeSession,
            });
            localStorage.setItem(STORAGE_KEY, raw);
            _lastRaw = raw;
            hideUnsaved();
            return true;
        } catch (e) {
            // Nothing was written: what another tab saved is still to be brought in,
            // should this tab go back to what it had (importCsTimer).
            _lastRaw = seen;
            console.warn('Failed to save timer data', e);
            return false;
        }
    }

    function importCsTimer(data) {
        const CI = window.CsTimerImport;
        let res;
        try { res = CI.parse(data); } catch (err) { alert(T('timer.cst.bad', 'This is not a csTimer export.')); return; }
        const fmtN = n => Number(n).toLocaleString(window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en');
        const skippedText = res.skipped.length
            ? '\n\n' + T('timer.cst.skipped', 'Not imported (the timer does not have these events):') + '\n'
                + res.skipped.map(k => `• ${k.name} (${k.label}): ${fmtN(k.count)}`).join('\n')
            : '';
        if (!res.sessions.length) { alert(T('timer.cst.none', 'There are no solves to import in this file.') + skippedText); return; }

        // What is new: whole sessions, and new solves of sessions imported before.
        const byKey = {};
        for (const id of TSTATE.sessionOrder) { const s = TSTATE.sessions[id]; if (s && s.importKey) byKey[s.importKey] = s; }
        const plan = res.sessions.map(cs => {
            const have = byKey[cs.key];
            if (!have) return { cs, have: null, solves: cs.solves };
            const last = have.solves.reduce((m, x) => Math.max(m, x.timestamp || 0), 0);
            return { cs, have, solves: cs.solves.filter(x => (x.timestamp || 0) > last) };
        }).filter(p => p.solves.length);
        if (!plan.length) { alert(T('timer.cst.already', 'These csTimer sessions are already here, with all their solves.') + skippedText); return; }

        const nSess = plan.filter(p => !p.have).length;
        const nSolves = plan.reduce((a, p) => a + p.solves.length, 0);
        const msg = (nSess
            ? T('timer.cst.confirm', 'Import {s} sessions and {n} solves from csTimer? They are added next to your sessions: nothing of yours is replaced.')
            : T('timer.cst.confirmNew', 'Bring {n} new solves from csTimer into the sessions imported before?'))
            .replace('{s}', fmtN(nSess)).replace('{n}', fmtN(nSolves));
        if (!confirm(msg)) return;

        const before = JSON.stringify({ sessions: TSTATE.sessions, sessionOrder: TSTATE.sessionOrder, activeSession: TSTATE.activeSession });
        const added = [];
        let firstNew = null;
        for (const p of plan) {
            const solves = p.solves.map(x => ({
                id: uid(),
                time: x.time,
                scramble: x.scramble,
                event: p.cs.event,
                penalty: x.penalty,
                timestamp: x.timestamp || Date.now(),
                ...(x.comment && x.comment.trim() ? { comment: x.comment.trim() } : {}),
            }));
            if (p.have) {
                // Brought here on purpose: an earlier "clear session", on any
                // device, must not take them away when the account sync merges
                // (that device's clock may be ahead of this one's).
                const addedAt = Math.max(Date.now(), (Number(p.have.clearedAt) || 0) + 1);
                for (const x of solves) x.addedAt = addedAt;
                p.have.solves.push(...solves);
                added.push(solves);
            } else {
                const id = 'sess_' + uid();
                const name = /^\d+$/.test(p.cs.name) ? `csTimer ${p.cs.name}` : p.cs.name;
                TSTATE.sessions[id] = {
                    id,
                    name: name.slice(0, 24),
                    event: p.cs.event,
                    createdAt: solves[0].timestamp,
                    importKey: p.cs.key,
                    solves,
                };
                TSTATE.sessionOrder.push(id);
                added.push(solves);
                if (!firstNew) firstNew = id;
            }
        }
        if (firstNew) TSTATE.activeSession = firstNew;

        // This browser's storage has a limit. If it is full, the older
        // imported solves give up their scrambles (the times stay); if even
        // that is not enough, nothing is imported.
        let ok = writeNow();
        if (!ok) {
            for (const list of added) for (let i = 0; i < list.length - 200; i++) delete list[i].scramble;
            ok = writeNow();
        }
        if (!ok) {
            for (const list of added) for (const x of list) delete x.scramble;
            ok = writeNow();
        }
        if (!ok) {
            const b = JSON.parse(before);
            TSTATE.sessions = b.sessions; TSTATE.sessionOrder = b.sessionOrder; TSTATE.activeSession = b.activeSession;
            writeNow();
            alert(T('timer.cst.full', "There is not enough room in this browser's storage for these solves. Nothing was imported."));
            renderAll();
            return;
        }
        pbsChanged();
        rollScramble(getSession().event);
        renderAll();
        alert((nSess
            ? T('timer.cst.done', 'Imported from csTimer: {s} new sessions and {n} solves.')
            : T('timer.cst.doneNew', 'Imported from csTimer: {n} new solves.'))
            .replace('{s}', fmtN(nSess)).replace('{n}', fmtN(nSolves)) + skippedText);
    }

    // ---- importing a backup of this timer ------------------------------
    const isPlain = o => !!o && typeof o === 'object' && !Array.isArray(o);
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

    // Other timers have "sessions" in their files too. Only what exportJSON
    // writes can take the place of the sessions here: each one under its id,
    // with an event the timer has and solves it can read.
    function isBackup(data) {
        if (!isPlain(data) || !isPlain(data.sessions)) return false;
        const all = Object.entries(data.sessions);
        return all.length > 0 && all.every(([id, s]) => isPlain(s) && s.id === id
            && hasOwn(EVENT_INFO, s.event)
            && Array.isArray(s.solves)
            && s.solves.every(x => isPlain(x) && !!x.id && Number.isFinite(x.time) && x.time >= 0));
    }

    function importBackup(data) {
        const ids = Object.keys(data.sessions);
        const order = Array.isArray(data.sessionOrder) ? data.sessionOrder.filter(id => ids.includes(id)) : [];
        const sessionOrder = [...new Set([...order, ...ids])];
        const next = {
            sessions: data.sessions,
            sessionOrder,
            activeSession: ids.includes(data.activeSession) ? data.activeSession : sessionOrder[0],
            settings: Object.assign({}, TSTATE.settings, isPlain(data.settings) ? data.settings : {}),
        };
        // Saved first: if it does not fit, what is here has not been touched.
        if (!writeNow(next)) {
            alert(T('timer.cst.full', "There is not enough room in this browser's storage for these solves. Nothing was imported."));
            return;
        }
        Object.assign(TSTATE, next);
        hideUndo();
        pbsChanged();
        saveState();
        rollScramble(getSession().event);
        renderAll();
        alert(T('alert.importOk', 'Import successful!'));
    }

    async function importJSON(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
            try {
                const data = JSON.parse(reader.result);
                if (window.CsTimerImport && window.CsTimerImport.isCsTimer(data)) {
                    importCsTimer(data);
                } else if (isBackup(data)) {
                    if (confirm(T('confirm.replaceData', 'Replace all current data with imported data?'))) importBackup(data);
                } else {
                    alert(T('alert.importBad', 'This file is neither a CubingHQ backup nor a csTimer export.'));
                }
            } catch (err) {
                alert(T('alert.importParse', 'Failed to parse JSON:') + ' ' + err.message);
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    }

    // timer.html#session/<id>, from the home page: opens on that session.
    // Only once, so a reload stays on the one picked since.
    function openAskedSession() {
        const asked = /^#session\/(.+)$/.exec((window.location && window.location.hash) || '');
        if (!asked) return;
        try {
            const id = decodeURIComponent(asked[1]);
            if (TSTATE.sessions[id]) TSTATE.activeSession = id;
        } catch (e) { /* not an address of ours */ }
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    // ========== PUBLIC API / INIT ==========
    async function init() {
        if (TSTATE.loaded) {
            // Already inited — just ensure state is current
            rollScramble(getSession()?.event || DEFAULT_EVENT);
            renderAll();
            applyOverlayStates();
            toggleManualMode();
            return;
        }
        TSTATE.loaded = true;
        if (!loadState() || TSTATE.sessionOrder.length === 0) {
            // First time — create default session
            await newSession(T('timer.sessionN', 'Session {n}').replace('{n}', 1), DEFAULT_EVENT);
        } else {
            openAskedSession();
            const sess = getSession();
            rollScramble(sess ? sess.event : DEFAULT_EVENT);
        }
        bindEvents();
        bindSettingsEvents();
        renderAll();
        applyOverlayStates();
        toggleManualMode();
    }

    async function onEnter() {
        // Called every time user navigates to timer view
        rollScramble(getSession()?.event || DEFAULT_EVENT);
        renderAll();
        applyOverlayStates();
        toggleManualMode();
        // Re-attach listeners in case views changed
        bindEvents();
    }

    function onExit() {
        resetPhaseToIdle();
        hideUndo();
        closeSolveCard();
        closeAverage();
        const display = setDisplayClass(null);
        if (display) display.textContent = '0.00';
    }

    // Re-render translated UI when the language changes.
    document.addEventListener('app-language-changed', () => {
        if (!TSTATE.loaded) return;
        closeSolveCard();
        renderAll();
        renderPhaseBadge();
        renderUnsaved();
    });

    // Another tab saved: show its times here too. In the middle of a solve it
    // waits; they are brought in when that solve is saved.
    if (window.addEventListener) window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY && TSTATE.loaded && !isBusy()) takeStored();
    });

    // ---------- Smart cube hooks (used by smartcube.js) ----------
    // Start the timer directly (no hold/inspection) — first move of a
    // physical solve. No-op unless the timer is idle.
    function smartStart() {
        if (TSTATE.phase !== 'idle') return false;
        hideSolveActions();
        return solveTimer.forceStart(performance.now());
    }

    // A competition timer (ext-timers.js: a Stackmat, a GAN Smart Timer)
    // started: `t` is when, a little in the past. Out of inspection the
    // inspection penalty is kept.
    function externalStart(t) {
        if (!['idle', 'inspecting', 'holding', 'ready'].includes(TSTATE.phase)) return false;
        hideSolveActions();
        hidePBToast();
        return solveTimer.externalStart(typeof t === 'number' ? t : performance.now());
    }

    // ...and stopped, with its own reading of the time, which is the one kept.
    function externalStop(ms) {
        if (TSTATE.phase !== 'running') return false;
        return !!solveTimer.externalStop(ms);
    }

    // ---- the daily challenge (daily.js) ------------------------------
    // Its own 3x3 session (made the first time), with the day's scramble
    // on screen: the next solve is the attempt.
    async function startDaily(scramble, name) {
        let id = TSTATE.sessionOrder.find(sid => TSTATE.sessions[sid] && TSTATE.sessions[sid].daily);
        if (!id) {
            const sess = await newSession(String(name || 'Daily challenge').slice(0, 24), '333');
            sess.daily = true;
            id = sess.id;
        }
        TSTATE.activeSession = id;
        TSTATE.sessions[id].event = '333';
        // A random scramble still on its way (a new session asks for one)
        // must not land on top of the day's.
        ++_scrambleToken;
        saveState();
        renderAll();
        TSTATE.currentScramble = scramble;
        renderScramble();
        renderTwisty();
        return id;
    }
    // The penalty chosen in the challenge's panel, whatever session is open.
    function setDailyPenalty({ scramble, time, penalty }) {
        const sess = Object.values(TSTATE.sessions).find(s => s && s.daily);
        const solve = sess && sess.solves.find(x => x.scramble === scramble && x.time === time);
        if (!solve || (solve.penalty || '') === penalty) return;
        solve.penalty = penalty;
        solve.editedAt = Date.now();
        pbsChanged();
        saveState(50);
        renderSolveList();
        renderStatsPanel();
        syncSolveActions();
    }

    // ---- the account sync (sync.js) ---------------------------------
    // The sessions as they are now, read and written back synchronously.
    function getSyncData() {
        takeStored();
        return { sessions: TSTATE.sessions, sessionOrder: TSTATE.sessionOrder };
    }
    async function applySyncData(data) {
        TSTATE.sessions = data.sessions;
        TSTATE.sessionOrder = data.sessionOrder.filter(id => data.sessions[id]);
        if (!TSTATE.sessionOrder.length) {
            await newSession(T('timer.sessionN', 'Session {n}').replace('{n}', 1), DEFAULT_EVENT);
        }
        if (!TSTATE.sessions[TSTATE.activeSession]) TSTATE.activeSession = TSTATE.sessionOrder[0];
        pbsChanged();
        if (!writeNow()) warnUnsaved();
        renderAll();
    }
    function isBusy() {
        return !['idle', 'stopped', 'inspection_dnf'].includes(TSTATE.phase);
    }

    // Stop the timer — the physical cube reached the solved state.
    function smartStop() {
        if (TSTATE.phase !== 'running') return false;
        stopTimer();
        return true;
    }

    // Expose to global scope
    window.TimerModule = {
        init,
        onEnter,
        onExit,
        state: TSTATE,
        EVENT_INFO,
        // Helper functions for callers/testers
        fmt,
        newSession,
        switchSession,
        deleteSession,
        exportJSON,
        exportCSV,
        getHeadlineStats: () => _headlineStats,
        getRecords: (event) => (pbCache ? pbCache.get(event) : null),
        closeSolve: closeSolveCard,
        // Smart cube integration
        smartStart,
        smartStop,
        externalStart,
        externalStop,
        getSyncData,
        applySyncData,
        isBusy,
        startDaily,
        setDailyPenalty,
        getPhase: () => TSTATE.phase,
        getCurrentScramble: () => TSTATE.currentScramble,
        getCurrentEvent: () => getSession()?.event || DEFAULT_EVENT,
        // Used by the AI Coach bridge to read/attach a drill session.
        getSession,
        getSessionById: (id) => TSTATE.sessions[id] || null,
        saveState,
    };
})();
