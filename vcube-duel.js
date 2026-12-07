/* ============================================================
   CubingHQ — duels on the virtual cube
   ------------------------------------------------------------
   The "Duel" mode of the virtual cube: one against one, online, on
   the same scramble at the same moment. It is a Cube Fight (the same
   rooms, codes, server referee and history: fight-engine.js,
   fight-transport.js, /api/fight) set to the virtual cube:

     - after the 3-2-1 both players get the scrambled cube at once and
       the clock runs from that instant, on the server's time;
     - solving the cube stops it: the time and every move, with when it
       was made, go to the server, which checks they solve the scramble;
     - after the round each can watch the other's solve, move by move,
       at the speed it was done.

   Invite links are #vduel/CODE. Signed in, the duel goes to the Cube
   Fights history; without an account it is played as a guest (a random
   id kept in this browser and a name), and nothing is saved.
   ============================================================ */
(function () {
    'use strict';

    const E = window.FightEngine;
    const FT = window.FightTransport;
    const Model = window.VCubeModel;
    if (!E || !FT || !Model) return;

    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const app = () => window.CubingHQApp || {};
    const signedIn = () => !!(app().isSignedIn && app().isSignedIn());
    const V = () => window.VCube;
    const $ = id => document.getElementById(id);

    // ---- playing as a guest -----------------------------------------------
    const GUEST_KEY = 'chq_vduel_guest';
    function randomId() {
        const a = new Uint8Array(24);
        (window.crypto || window.msCrypto).getRandomValues(a);
        return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    let guestMem = null;      // when the browser keeps no storage
    function loadGuest() {
        let g = guestMem;
        try { g = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null') || g; } catch (e) { /* private window */ }
        if (!g || !/^[A-Za-z0-9_-]{24,64}$/.test(g.id || '')) {
            g = { id: randomId(), tag: String(1000 + Math.floor(Math.random() * 9000)), name: '' };
            saveGuest(g);
        }
        return g;
    }
    function saveGuest(g) {
        guestMem = g;
        try { localStorage.setItem(GUEST_KEY, JSON.stringify(g)); } catch (e) { /* private window */ }
    }
    const guestDefaultName = g => `${T('duel.guestDefault', 'Guest')} ${g.tag || ''}`.trim();
    /** The guest who plays when nobody is signed in: { id, name }. */
    function guestProfile() {
        const g = loadGuest();
        return { id: g.id, name: (g.name || '').trim() || guestDefaultName(g) };
    }

    const duel = {
        on: false,
        tr: null,
        bestOf: 3,
        busy: false,
        error: '',
        pendingJoin: null,
        realCode: null,      // a code for a real-cube fight
        roundKey: '',        // the round whose scramble is on the cube
        prepKey: '',
        moves: [],
        done: false,         // this round: solved or given up here
        myMs: null,
        locked: null,
        replay: null,
        raf: 0,
        key: '',
        copied: false,
        goUntil: 0,
    };

    // ---- small things ------------------------------------------------------
    function fmt(ms) {
        if (ms === null || ms === undefined) return 'DNF';
        const cs = Math.floor(ms / 10);
        const s = Math.floor(cs / 100);
        const c = String(cs % 100).padStart(2, '0');
        return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`;
    }
    const solveText = sv => (!sv ? '—' : (sv.penalty === 'DNF' || sv.ms === null ? 'DNF' : fmt(sv.ms)));

    function errText(code) {
        const map = {
            sign_in_required: 'duel.err.signIn', bad_code: 'duel.err.badCode', no_fight: 'duel.err.noFight',
            full: 'duel.err.full', closed: 'duel.err.closed', rate_limited: 'duel.err.rate', network: 'duel.err.network',
            not_configured: 'duel.err.server', denied: 'duel.err.server', unreachable: 'duel.err.server',
            not_solved: 'duel.err.notSolved',
        };
        return T(map[code] || 'duel.err.generic', 'Something went wrong. Try again.');
    }

    function view() { return E.tick(duel.tr.state, duel.tr.now()); }
    const me = () => duel.tr.seat;
    const them = () => E.other(duel.tr.seat);
    function nameOf(v, seat) {
        const p = v.players[seat];
        return p ? p.name : T('duel.opponent', 'Opponent');
    }

    // ---- create, join, leave -------------------------------------------------
    async function create() {
        if (duel.busy) return;
        const guest = signedIn() ? null : guestProfile();
        duel.busy = true;
        duel.error = '';
        render(true);
        const r = await FT.callApi('create', { settings: { event: '333', bestOf: duel.bestOf, virtual: true } }, 'POST', guest);
        duel.busy = false;
        if (!r.ok) { duel.error = errText(r.error && r.error.code); render(true); return; }
        openFight(r, guest);
    }

    async function join(codeIn) {
        const code = String(codeIn || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) return;
        duel.realCode = null;
        if (duel.busy) return;
        const guest = signedIn() ? null : guestProfile();
        duel.busy = true;
        duel.error = '';
        render(true);
        const r = await FT.callApi('join', { code }, 'POST', guest);
        duel.busy = false;
        if (!r.ok) {
            // A guest asking for a fight on real cubes: send them there.
            if (guest && r.error && r.error.code === 'sign_in_required') { duel.realCode = code; duel.pendingJoin = null; render(true); return; }
            duel.error = errText(r.error && r.error.code); render(true); return;
        }
        if (!r.data.state || !r.data.state.settings || !r.data.state.settings.virtual) {
            duel.realCode = r.data.code;
            render(true);
            return;
        }
        openFight(r, guest);
    }

    function openFight(r, guest) {
        closeFight(false);
        const d = r.data;
        duel.tr = FT.createOnlineTransport({
            fightId: d.fightId, seat: d.seat, code: d.code, state: d.state,
            serverNow: d.serverNow, t0: r.t0, t1: r.t1, guest: guest || null,
        });
        duel.guest = guest || null;
        duel.roundKey = '';
        duel.prepKey = '';
        duel.moves = [];
        duel.done = false;
        duel.error = '';
        duel.pendingJoin = null;
        const hash = `#vduel/${d.code}`;
        if (location.hash !== hash) history.replaceState(null, '', hash);
        duel.tr.subscribe(() => render(true));
        duel.tr.onStatus(() => render(true));
        if (window.AppWakeLock) window.AppWakeLock.acquire();
        render(true);
        loop();
    }

    function closeFight(leave) {
        cancelAnimationFrame(duel.raf);
        duel.raf = 0;
        stopReplay();
        if (duel.tr) {
            if (leave) duel.tr.dispatch({ type: 'LEAVE' });
            duel.tr.close();
            if (window.AppWakeLock && window.AppWakeLock.release) window.AppWakeLock.release();
        }
        duel.tr = null;
        if (duel.on) { V().setCube(Model.solved()); setLock(true); }
        const ov = $('vd-overlay');
        if (ov) ov.hidden = true;
        if (/^#vduel\//.test(location.hash)) history.replaceState(null, '', '#vcube');
    }

    function setLock(on) {
        if (duel.locked === on) return;
        duel.locked = on;
        V().lock(on);
    }

    // ---- the round on the cube ------------------------------------------------
    function loop() {
        duel.raf = requestAnimationFrame(loop);
        if (!duel.tr) return;
        const v = view();
        const round = E.current(v);
        syncCube(v, round);
        overlay(v, round);
        render(false, v);
    }

    function syncCube(v, round) {
        if (!round) { setLock(true); return; }
        const key = `${v.match}:${round.n}`;
        if (v.phase === 'prepare' && duel.prepKey !== key && !duel.replay) {
            // A new round: a solved cube while both get ready.
            duel.prepKey = key;
            V().setCube(Model.solved());
        }
        if ((v.phase === 'countdown' || v.phase === 'solving') && round.scramble && duel.roundKey !== key) {
            // Both get the scrambled cube at the same moment: the countdown.
            duel.roundKey = key;
            stopReplay();
            try { V().setCube(Model.applyAlg(Model.solved(), round.scramble)); } catch (e) { /* not a 3x3 scramble */ }
            duel.moves = [];
            duel.myMs = null;
            duel.done = !!(round.solves && round.solves[me()]);
            duel.goUntil = 0;
        }
        const mine = round.solves && round.solves[me()];
        setLock(!(v.phase === 'solving' && !mine && !duel.done && !duel.replay));
    }

    function onMove(e) {
        if (!duel.tr || duel.done || !e.detail || e.detail.source !== 'user') return;
        const v = view();
        const round = E.current(v);
        if (v.phase !== 'solving' || !round || typeof round.startAt !== 'number') return;
        const t = Math.max(0, Math.round(duel.tr.now() - round.startAt));
        duel.moves.push(`${e.detail.name}@${t}`);
        if (Model.isSolved(V().cube())) finish(t);
    }

    async function finish(ms) {
        duel.done = true;
        duel.myMs = ms;
        setLock(true);
        render(true);
        const err = await duel.tr.dispatch({ type: 'SUBMIT', ms, moves: duel.moves.join(' ') });
        if (err && err !== 'already_done') {
            duel.error = errText(err);
            render(true);
        }
    }

    async function giveUp() {
        if (!duel.tr || duel.done) return;
        duel.done = true;
        setLock(true);
        render(true);
        await duel.tr.dispatch({ type: 'SUBMIT', ms: null });
    }

    // ---- a solve again, analysed (vcube-replay.js) ------------------------------
    function replay(seat) {
        const v = view();
        const round = finishedRound(v);
        const sv = round && round.solves && round.solves[seat];
        const list = sv && sv.moves ? E.parseVirtualMoves(sv.moves) : null;
        if (!list || !list.length || !round.scramble || !window.VCubeReplay) return;
        duel.replay = { seat };
        const opened = window.VCubeReplay.open({ scramble: round.scramble, log: list, totalMs: sv.ms }, {
            who: nameOf(v, seat),
            onClose: () => {
                duel.replay = null;
                duel.locked = null;     // the duel runs the cube again
                duel.prepKey = '';
                render(true);
            },
        });
        if (!opened) duel.replay = null;
    }
    function stopReplay() {
        if (duel.replay && window.VCubeReplay) window.VCubeReplay.close();
        duel.replay = null;
    }
    /** The round just played: the current one in review, the last one at the end. */
    function finishedRound(v) {
        if (v.phase === 'review') return E.current(v);
        if (v.phase === 'ended') {
            const rs = Object.values(v.rounds || {}).filter(r => r.solves && Object.keys(r.solves).length);
            return rs.sort((a, b) => b.n - a.n)[0] || null;
        }
        return null;
    }

    // ---- the countdown and the clock over the cube -----------------------------
    function overlay(v, round) {
        const ov = $('vd-overlay');
        const big = $('vd-big');
        if (!ov || !big) return;
        let text = '';
        let state = '';
        const now = duel.tr.now();
        if (v.phase === 'countdown' && round) {
            const left = E.countdownLeft(v, now);
            if (left !== null && left <= 3000) { text = String(Math.max(1, Math.ceil(left / 1000))); state = 'count'; }
            duel.goUntil = round.startAt + 700;
        } else if (v.phase === 'solving' && round && typeof round.startAt === 'number') {
            const mine = round.solves && round.solves[me()];
            if (now < duel.goUntil && !duel.moves.length) { text = T('duel.go', 'Go!'); state = 'count'; }
            else if (mine) { text = solveText(mine); state = 'time'; }
            else if (duel.done) { text = duel.myMs === null ? 'DNF' : fmt(duel.myMs); state = 'time'; }
            else { text = fmt(Math.max(0, now - round.startAt)); state = 'clock'; }
        }
        if (big.textContent !== text) big.textContent = text;
        if (ov.dataset.state !== state) ov.dataset.state = state;
        const hide = !text;
        if (ov.hidden !== hide) ov.hidden = hide;
    }

    // ---- the panel ------------------------------------------------------------
    function render(force, vIn) {
        if (!duel.on) return;
        const panel = $('vd-panel');
        const actions = $('vd-actions');
        if (!panel || !actions) return;
        const v = duel.tr ? (vIn || view()) : null;
        const round = v ? E.current(v) : null;
        const fr = v ? finishedRound(v) : null;
        const key = JSON.stringify([
            signedIn(), !!duel.tr, duel.busy, duel.error, duel.pendingJoin, duel.realCode, duel.bestOf, duel.copied,
            duel.done, !!duel.replay, duel.tr && duel.tr.status,
            v && [v.phase, v.match, v.round, v.score, v.players.p1 && v.players.p1.ready, v.players.p2 && v.players.p2.ready,
                v.players.p2 && v.players.p2.name, v.rematch, v.result && v.result.winner,
                round && round.cont, round && round.solves && Object.keys(round.solves),
                E.presence(v, them(), duel.tr.now()).away],
        ]);
        if (!force && key === duel.key) {
            const auto = $('vd-auto');
            const left = v && round && autoLeft(v, round);
            if (auto && left !== null) {
                const text = autoText(auto.dataset.last === '1', left);
                if (auto.textContent !== text) auto.textContent = text;
            }
            return;
        }
        duel.key = key;
        const typed = $('vd-code') ? $('vd-code').value : '';
        let body = '';
        const btns = [];
        const btn = (act, label, primary, extra) => btns.push(`<button type="button" class="btn ${primary ? 'btn-primary' : 'btn-secondary'}" data-act="${act}"${extra || ''}>${esc(label)}</button>`);

        if (!duel.tr) {
            body += `<p class="vd-text">${esc(T('duel.intro', 'One against one, online.'))}</p>`;
            const g = signedIn() ? null : loadGuest();
            if (g) {
                // No account: play as a guest, under a name of your choice.
                body += `<p class="vd-text">${esc(T('duel.guestNote', 'Playing as a guest: nothing is saved. Sign in to keep your duels in your Cube Fights history.'))}</p>
                    <div class="vd-row vd-join">
                        <label class="vt-label" for="vd-name">${esc(T('duel.guestName', 'Your name'))}</label>
                        <input id="vd-name" class="vd-code-input vd-name-input" type="text" autocomplete="nickname" spellcheck="false" maxlength="24" value="${esc(g.name || '')}" placeholder="${esc(guestDefaultName(g))}">
                    </div>`;
            }
            if (duel.pendingJoin && !signedIn()) {
                btn('join-pending', fill(T('duel.joinCode', 'Join duel {code}'), { code: duel.pendingJoin }), true, duel.busy ? ' disabled' : '');
            }
            // Come with an invite and no account: just a name and the Join button.
            const inviteOnly = duel.pendingJoin && !signedIn();
            if (!inviteOnly) body += `<div class="vd-row"><span class="vt-label" id="vd-bestof-label">${esc(T('duel.bestOf', 'Best of'))}</span>
                <div class="records-chip-group vd-bestof" role="group" aria-labelledby="vd-bestof-label">${[1, 3, 5].map(n =>
                    `<button type="button" class="records-filter-chip${n === duel.bestOf ? ' active' : ''}" aria-pressed="${n === duel.bestOf}" data-act="bestof" data-n="${n}">${n}</button>`).join('')}</div></div>
                <div class="vd-row vd-join">
                    <label class="vt-label" for="vd-code">${esc(T('duel.joinLabel', 'Got a code?'))}</label>
                    <input id="vd-code" class="vd-code-input" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="${esc(T('duel.codePh', 'Code'))}">
                    <button type="button" class="btn btn-secondary vd-join-btn" data-act="join">${esc(T('duel.join', 'Join'))}</button>
                </div>`;
            if (!inviteOnly) btn('create', T('duel.create', 'Create a duel'), true, duel.busy ? ' disabled' : '');
            if (g) btn('signin', T('duel.signInBtn', 'Sign in'), false);
            if (duel.realCode) {
                body += `<p class="vd-text vd-warn">${esc(T('duel.realFight', 'That code is for a fight on real cubes.'))} <a href="#fight/${esc(duel.realCode)}">${esc(T('duel.openFights', 'Open Cube Fights'))}</a></p>`;
            }
        } else {
            const my = nameOf(v, me());
            const their = nameOf(v, them());
            const sc = shownScore(v, round);
            body += `<div class="vd-players"><span class="vd-name vd-me">${esc(my)}</span><span class="vd-score">${sc[me()]} – ${sc[them()]}</span><span class="vd-name vd-opp">${esc(v.players[them()] ? their : '…')}</span></div>`;
            if (round && !['lobby', 'ended', 'expired'].includes(v.phase)) {
                const b = v.settings.bestOf;
                body += `<p class="vd-sub">${esc(fill(b ? T('duel.round', 'Round {n} · best of {b}') : T('duel.roundOnly', 'Round {n}'), { n: round.n, b }))}</p>`;
            }
            if (duel.tr.status === 'reconnecting') body += `<p class="vd-text vd-warn">${esc(T('duel.reconnecting', 'Reconnecting…'))}</p>`;
            else if (v.players[them()] && E.presence(v, them(), duel.tr.now()).away && !['ended', 'expired'].includes(v.phase)) {
                body += `<p class="vd-text vd-warn">${esc(fill(T('duel.away', '{name} lost connection…'), { name: their }))}</p>`;
            }

            if (v.phase === 'lobby') {
                body += `<p class="vd-code-line"><span class="vt-label">${esc(T('duel.code', 'Room code'))}</span> <span class="vd-code">${esc(duel.tr.code)}</span></p>
                    <p class="vd-text">${esc(T('duel.waiting', 'Waiting for your opponent…'))}</p>`;
                btn('share', duel.copied ? T('duel.copied', 'Link copied') : T('duel.share', 'Share link'), true);
                btn('leave', T('duel.leave', 'Leave'));
            } else if (v.phase === 'prepare') {
                const iReady = v.players[me()] && v.players[me()].ready;
                const theyReady = v.players[them()] && v.players[them()].ready;
                body += `<p class="vd-text">${esc(T('duel.prepare', 'Press Ready.'))}</p>
                    <p class="vd-text vd-strong">${esc(fill(theyReady ? T('duel.oppReady', '{name} is ready') : T('duel.oppNotReady', '{name} is not ready yet'), { name: their }))}</p>`;
                btn('ready', iReady ? T('duel.notReady', 'Not ready') : T('duel.ready', 'Ready'), !iReady);
                btn('leave', T('duel.leave', 'Leave'));
            } else if (v.phase === 'countdown') {
                body += `<p class="vd-text vd-strong">${esc(T('duel.getSet', 'Get set…'))}</p>`;
            } else if (v.phase === 'solving') {
                const theirs = round && round.solves && round.solves[them()];
                if (!duel.done) {
                    body += `<p class="vd-text vd-strong">${esc(T('duel.solve', 'Solve it!'))}</p>`;
                    if (theirs) body += `<p class="vd-text">${esc(fill(T('duel.oppDone', '{name} has finished.'), { name: their }))}</p>`;
                    btn('giveup', T('duel.giveUp', 'Give up (DNF)'));
                } else {
                    body += `<p class="vd-text vd-strong">${esc(fill(T('duel.yourTime', 'Your time: {t}'), { t: duel.myMs === null ? 'DNF' : fmt(duel.myMs) }))}</p>
                        <p class="vd-text">${esc(fill(T('duel.waitOpp', '{name} is still solving…'), { name: their }))}</p>`;
                }
            } else if (v.phase === 'review' && round) {
                const w = round.winner;
                body += `<p class="vd-result">${esc(w === 'tie' ? T('duel.tie', 'A tie!') : w === me() ? T('duel.youWon', 'You won the round!') : fill(T('duel.theyWon', '{name} won the round'), { name: their }))}</p>
                    <p class="vd-times"><span>${esc(my)} <b>${esc(solveText(round.solves[me()]))}</b></span><span>${esc(their)} <b>${esc(solveText(round.solves[them()]))}</b></span></p>`;
                const waiting = round.cont && round.cont[me()];
                const last = w !== 'tie' && sc[w] >= E.winsNeeded(v.settings.bestOf);
                const left = autoLeft(v, round);
                if (left !== null) body += `<p class="vd-sub" id="vd-auto" aria-hidden="true" data-last="${last ? 1 : 0}">${esc(autoText(last, left))}</p>`;
                btn('continue', waiting ? fill(T('duel.waitCont', 'Waiting for {name}…'), { name: their })
                    : last ? T('duel.seeResult', 'See the result') : T('duel.continue', 'Next round'), true, waiting ? ' disabled' : '');
                replayButtons(fr, their, btn);
            } else if (v.phase === 'ended') {
                const res = v.result || {};
                const score = `${v.score[me()]}–${v.score[them()]}`;
                const gaveUp = ['left', 'abandoned', 'disconnect', 'host_left'].includes(res.reason);
                const line = !res.winner && gaveUp ? fill(T('duel.oppLeft', '{name} left the duel.'), { name: their })
                    : !res.winner ? T('duel.matchDraw', 'A draw')
                    : res.winner === me() ? fill(T('duel.matchWon', 'You won the duel {s}!'), { s: score })
                        : fill(T('duel.matchLost', '{name} won the duel {s}'), { name: their, s: score });
                body += `<p class="vd-result">${esc(line)}</p>`;
                if (gaveUp && res.winner === me()) {
                    body += `<p class="vd-text">${esc(fill(T('duel.oppLeft', '{name} left the duel.'), { name: their }))}</p>`;
                }
                const gone = !v.players.p1 || !v.players.p2 || v.players.p1.left || v.players.p2.left || ['left', 'abandoned', 'expired'].includes(res.reason);
                if (!gone) {
                    const asked = v.rematch && v.rematch[me()];
                    if (v.rematch && v.rematch[them()] && !asked) body += `<p class="vd-text vd-strong">${esc(fill(T('duel.rematchAsked', '{name} wants a rematch'), { name: their }))}</p>`;
                    btn('rematch', asked ? fill(T('duel.waitCont', 'Waiting for {name}…'), { name: their }) : T('duel.rematch', 'Rematch'), true, asked ? ' disabled' : '');
                }
                replayButtons(fr, their, btn);
                btn('leave', T('duel.leave', 'Leave'));
            } else if (v.phase === 'expired') {
                body += `<p class="vd-text">${esc(T('duel.expired', 'Nobody joined in time.'))}</p>`;
                btn('new', T('duel.newDuel', 'New duel'), true);
            }
        }
        if (duel.error) body += `<p class="vd-text vd-warn" role="alert">${esc(duel.error)}</p>`;
        panel.innerHTML = body;
        actions.innerHTML = btns.join('');
        if ($('vd-code') && typed) $('vd-code').value = typed;
    }

    /** The score with the round under review counted (the server counts it when both move on). */
    function shownScore(v, round) {
        const sc = { p1: v.score.p1, p2: v.score.p2 };
        if (v.phase === 'review' && round && (round.winner === 'p1' || round.winner === 'p2')) sc[round.winner] += 1;
        return sc;
    }
    const autoText = (last, left) => fill(last ? T('duel.resultIn', 'Result in {s}s') : T('duel.autoIn', 'Next round in {s}s'), { s: left });
    function autoLeft(v, round) {
        if (v.phase !== 'review' || typeof round.phaseAt !== 'number') return null;
        return Math.max(0, Math.ceil((round.phaseAt + E.TIMING.REVIEW_AUTO_MS - duel.tr.now()) / 1000));
    }

    function replayButtons(round, their, btn) {
        if (!round || !round.solves) return;
        if (round.solves[them()] && round.solves[them()].moves) btn('watch-them', fill(T('duel.analyse', 'Analyse {name}'), { name: their }));
        if (round.solves[me()] && round.solves[me()].moves) btn('watch-me', T('duel.analyseMine', 'Analyse mine'));
    }

    async function share() {
        if (!duel.tr) return;
        const link = `${location.origin}${location.pathname}#vduel/${duel.tr.code}`;
        const text = fill(T('duel.shareText', 'Duel me on the virtual cube: code {code}'), { code: duel.tr.code });
        try {
            if (navigator.share) { await navigator.share({ title: 'CubingHQ', text, url: link }); return; }
        } catch (e) { /* cancelled: fall back to copying */ }
        try {
            await navigator.clipboard.writeText(link);
            duel.copied = true;
            render(true);
            setTimeout(() => { duel.copied = false; render(true); }, 2500);
        } catch (e) {
            window.prompt(T('duel.share', 'Share link'), link);
        }
    }

    function onClick(e) {
        const b = e.target.closest('[data-act]');
        if (!b || b.disabled) return;
        const act = b.dataset.act;
        if (act === 'signin') { if (app().openLogin) app().openLogin(); }
        else if (act === 'bestof') { duel.bestOf = Number(b.dataset.n) || 3; render(true); }
        else if (act === 'create') create();
        else if (act === 'join') join($('vd-code') && $('vd-code').value);
        else if (act === 'join-pending') join(duel.pendingJoin);
        else if (act === 'share') share();
        else if (act === 'leave') { closeFight(true); render(true); }
        else if (act === 'new') { closeFight(false); render(true); }
        else if (!duel.tr) return;
        else if (act === 'ready') {
            const v = view();
            duel.tr.dispatch({ type: 'READY', ready: !(v.players[me()] && v.players[me()].ready) });
        } else if (act === 'giveup') giveUp();
        else if (act === 'continue') duel.tr.dispatch({ type: 'CONTINUE' });
        else if (act === 'rematch') duel.tr.dispatch({ type: 'REMATCH' });
        else if (act === 'watch-them') replay(them());
        else if (act === 'watch-me') replay(me());
    }

    // ---- the mode ---------------------------------------------------------------
    function onMode(e) {
        const on = e.detail && e.detail.mode === 'duel';
        duel.on = on;
        const panel = $('vd-panel');
        const actions = $('vd-actions');
        if (panel) panel.hidden = !on;
        if (actions) actions.hidden = !on;
        if (on) {
            V().open();
            if (!duel.tr) { V().setCube(Model.solved()); setLock(true); }
            render(true);
            if (duel.pendingJoin && signedIn()) { const c = duel.pendingJoin; duel.pendingJoin = null; join(c); }
        } else {
            // The other modes run the cube now.
            duel.locked = null;
            V().lock(false);
        }
    }

    /** From the router: #vduel/CODE. */
    function enter(route) {
        const code = route && route.join;
        if (window.VCubeTutor) window.VCubeTutor.setMode('duel');
        if (code && !(duel.tr && duel.tr.code === code)) {
            duel.pendingJoin = code;
            if (duel.on && signedIn()) { duel.pendingJoin = null; join(code); }
            else render(true);
        }
    }

    document.addEventListener('vcube-move', onMove);
    document.addEventListener('vcube-mode', onMode);
    document.addEventListener('app-language-changed', () => render(true));
    document.addEventListener('chq-auth-changed', () => {
        render(true);
        if (duel.on && signedIn() && duel.pendingJoin) { const c = duel.pendingJoin; duel.pendingJoin = null; join(c); }
    });
    document.addEventListener('DOMContentLoaded', () => {
        const root = $('vcube-view');
        if (!root) return;
        root.addEventListener('click', (e) => { if (e.target.closest('#vd-panel, #vd-actions')) onClick(e); });
        root.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target && e.target.id === 'vd-code') join(e.target.value);
        });
        root.addEventListener('input', (e) => {
            if (e.target && e.target.id === 'vd-code') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
            if (e.target && e.target.id === 'vd-name') {
                const g = loadGuest();
                g.name = e.target.value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 24);
                saveGuest(g);
            }
        });
    });

    window.VCubeDuel = {
        enter,
        /** In a fight that is not over: the other modes wait. */
        busy: () => !!duel.tr && !['ended', 'expired'].includes(duel.tr.state.phase),
        leave: () => { closeFight(true); render(true); },
        state: () => duel,
    };
})();
