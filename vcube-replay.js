/* ============================================================
   CubingHQ — the clock, the analysis and the replay of a solve
   on the virtual cube
   ------------------------------------------------------------
   Free play: after Scramble, the clock starts with the first move and
   stops when the cube is solved; every move is kept with its time.
   Then "See the analysis" (vcube-analysis.js): the time of each CFOP
   phase, split into thinking (the stop before its first move) and
   turning, its moves and TPS, a few tips, and the solve replayed on
   the cube, at its own speed or slower, from any phase.

   A solve can be sent as a link (#vsolve/<code>), with no account:
   the code is the scramble and the timed moves. Duels open their
   solves here too (VCubeReplay.open).
   ============================================================ */
(function () {
    'use strict';

    const A = window.VCubeAnalysis;
    const Model = window.VCubeModel;
    if (!A || !Model) return;

    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const V = () => window.VCube;
    const $ = id => document.getElementById(id);
    const sec = ms => (Math.max(0, ms) / 1000).toFixed(2);
    const SPEEDS = [0.25, 0.5, 1];

    function clock(ms) {
        const cs = Math.floor(Math.max(0, ms) / 10);
        const s = Math.floor(cs / 100);
        const c = String(cs % 100).padStart(2, '0');
        return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`;
    }

    const st = {
        rec: null,          // the solve being timed: { scramble, shownAt, t0, log }
        last: null,         // the last one finished in free play
        open: null,         // what the panel shows: { solve, result, onClose, who }
        play: null,         // the replay: { idx, timer, playing }
        speed: 1,
        copied: false,
        raf: 0,
    };

    const mode = () => ($('vcube-view') && $('vcube-view').dataset.mode) || 'free';

    // ---- the clock in free play ---------------------------------------
    function onScrambled(e) {
        if (st.open) close();
        st.rec = { scramble: (e.detail && e.detail.scramble) || '', shownAt: performance.now(), t0: 0, log: [] };
        renderBar();
    }

    function onMove(e) {
        const d = e.detail || {};
        if (d.source !== 'user' || !st.rec || st.open || mode() !== 'free') return;
        const info = V().info();
        const now = performance.now();
        // Only a layer turn starts the clock. Turning the whole cube
        // before that is inspection: kept in the log (the replay needs
        // it), at 0.
        if (!st.rec.t0) {
            if (/^[xyz]/.test(d.name)) { st.rec.log.push({ move: d.name, ms: 0 }); return; }
            st.rec.t0 = now; st.rec.inspectionMs = Math.round(now - st.rec.shownAt);
            renderBar();                     // the note about the start goes
            tick();
        }
        st.rec.log.push({ move: d.name, ms: Math.round(now - st.rec.t0) });
        if (info.solvedShown) finish();
        else if (!info.scrambled) { st.rec = null; renderBar(); }
    }

    function finish() {
        const r = st.rec;
        st.rec = null;
        st.last = { scramble: r.scramble, log: r.log, totalMs: r.log[r.log.length - 1].ms, inspectionMs: r.inspectionMs };
        renderBar();
        // Kept with the other times (vcube-times.js).
        document.dispatchEvent(new CustomEvent('vcube-solve-done', { detail: st.last }));
    }

    function tick() {
        cancelAnimationFrame(st.raf);
        const step = () => {
            const el = $('va-clock');
            if (!st.rec || !st.rec.t0) return;
            // Reset, or a cube put there by another mode: no solve to time.
            if (!V().info().scrambled || mode() !== 'free') { st.rec = null; renderBar(); return; }
            const text = clock(performance.now() - st.rec.t0);
            if (el && el.textContent !== text) el.textContent = text;
            st.raf = requestAnimationFrame(step);
        };
        st.raf = requestAnimationFrame(step);
    }

    function renderBar() {
        const bar = $('va-bar');
        if (!bar) return;
        if (st.rec) {
            bar.innerHTML = `<span class="va-clock" id="va-clock" aria-hidden="true">${st.rec.t0 ? clock(performance.now() - st.rec.t0) : '0.00'}</span>`
                + (st.rec.t0 ? '' : `<span class="va-bar-note">${esc(T('va.startsOnMove', 'The clock starts with your first move.'))}</span>`);
            bar.hidden = false;
        } else if (st.last && !st.open) {
            const n = st.last.log.filter(x => !/^[xyz]/.test(x.move)).length;
            const tps = st.last.totalMs > 0 ? (n / (st.last.totalMs / 1000)).toFixed(2) : '0';
            bar.innerHTML = `<span class="va-clock va-clock-done">${clock(st.last.totalMs)}</span>`
                + `<span class="va-bar-note">${esc(fill(T('va.tpsShort', '{tps} TPS'), { tps }))}</span>`
                + `<button type="button" class="btn btn-secondary va-open-btn" id="va-open">${esc(T('va.open', 'See the analysis'))}</button>`;
            bar.hidden = false;
        } else {
            bar.innerHTML = '';
            bar.hidden = true;
        }
    }

    // ---- the panel -------------------------------------------------------
    function phaseName(id) {
        const m = /^f2l(\d)$/.exec(id);
        if (m) return fill(T('va.pair', 'Pair {n}'), { n: m[1] });
        return T(`va.phase.${id}`, id.toUpperCase());
    }
    function groupName(id) { return T(`va.phase.${id}`, id.toUpperCase()); }

    function tipText(tip) {
        const o = { n: tip.n, pct: tip.pct, s: tip.ms !== undefined ? sec(tip.ms) : '', phase: tip.phase ? phaseName(tip.phase) : '' };
        const key = tip.n === 1 && tip.key === 'undone' ? 'undoneOne' : tip.key;
        return fill(T(`va.tip.${key}`, key), o);
    }

    /**
     * Show a solve: { scramble, log: [{move, ms}], totalMs, inspectionMs? }.
     * opts: { who: a name for someone else's solve, onClose, share: false to hide the link }.
     */
    function open(solve, opts) {
        const result = A.analyze(solve.scramble, solve.log, { totalMs: solve.totalMs });
        if (!result) return false;
        stop();
        const view = $('vcube-view');
        st.open = { solve, result, opts: opts || {} };
        st.copied = false;
        view.dataset.panel = 'analysis';
        $('va-panel').hidden = false;
        $('va-actions').hidden = false;
        if (V().open) V().open();
        V().lock(true);
        // The cube as it was scrambled, ready to replay.
        V().setCube(cubeAt(0));
        render();
        renderBar();
        return true;
    }

    function close() {
        if (!st.open) return;
        const o = st.open;
        stop();
        st.open = null;
        const view = $('vcube-view');
        delete view.dataset.panel;
        $('va-panel').hidden = true;
        $('va-actions').hidden = true;
        if (/^#vsolve\//.test(location.hash)) history.replaceState(null, '', '#vcube');
        // The cube as the solve left it.
        V().setCube(cubeAt(o.solve.log.length, o.solve));
        V().lock(false);
        renderBar();
        if (o.opts.onClose) o.opts.onClose();
    }

    function cubeAt(idx, solve) {
        const s = solve || st.open.solve;
        const c = Model.applyAlg(Model.solved(), s.scramble);
        for (let i = 0; i < idx; i++) Model.applyMove(c, s.log[i].move);
        return c;
    }

    // ---- the replay ------------------------------------------------------
    /** Play from move `from` (the cube is put there first), or go on from where it paused. */
    function playFrom(from) {
        const log = st.open.solve.log;
        if (!log.length) return;
        if (typeof from === 'number') {
            stop();
            V().setCube(cubeAt(from));
            st.play = { idx: from, timer: 0, playing: false, at: from };
        } else if (!st.play || st.play.idx >= log.length) {
            return playFrom(0);
        }
        st.play.playing = true;
        // Slower replays turn each layer more slowly too.
        V()._setTurnMs(Math.min(450, Math.round(110 / st.speed)));
        const next = (first) => {
            const p = st.play;
            if (!p || !p.playing) return;
            if (p.idx >= log.length) { p.playing = false; V()._setTurnMs(0); render(); return; }
            const gap = first ? 450 : (log[p.idx].ms - log[p.idx - 1].ms) / st.speed;
            p.timer = setTimeout(() => {
                if (!st.play || !st.play.playing) return;
                V().turn(log[p.idx].move, 'replay');
                p.idx++;
                renderNow();
                next(false);
            }, Math.max(0, gap));
        };
        next(true);
        render();
    }
    function pause() {
        if (!st.play) return;
        clearTimeout(st.play.timer);
        st.play.playing = false;
        V()._setTurnMs(0);
        render();
    }
    function stop() {
        if (st.play) clearTimeout(st.play.timer);
        st.play = null;
        V()._setTurnMs(0);
    }

    /** The phase the replay is in, and the moves of it done so far. */
    function replayPhase() {
        if (!st.play) return null;
        const i = st.play.idx;
        const ph = st.open.result.phases.find(p => !p.skip && i >= p.from && i < p.to)
            || st.open.result.phases.slice().reverse().find(p => !p.skip && i >= p.to && p.to > 0);
        return ph || null;
    }

    function render() {
        const panel = $('va-panel');
        const actions = $('va-actions');
        if (!panel || !st.open) return;
        const { result: r, solve, opts } = st.open;
        const groups = A.summary(r);
        const total = r.totalMs || 1;
        const cur = replayPhase();

        let h = `<button type="button" class="vcube-keys-close va-close" data-va="close" aria-label="${esc(T('va.close', 'Close'))}">&times;</button>
            <div class="va-head"><h2 class="va-title">${esc(opts.who ? fill(T('va.who', "{name}'s solve"), { name: opts.who }) : T('va.title', 'Solve analysis'))}</h2>
            <p class="va-total"><b>${clock(r.totalMs)}</b> · ${esc(fill(T('va.summary', '{n} moves · {tps} TPS'), { n: r.moves, tps: r.tps.toFixed(2) }))}${solve.inspectionMs ? ` · ${esc(fill(T('va.inspection', 'inspection {t} s'), { t: sec(solve.inspectionMs) }))}` : ''}</p></div>`;

        // One bar: each phase as long as its time, its thinking part paler.
        h += `<div class="va-timeline" role="img" aria-label="${esc(T('va.barAria', 'Time per phase'))}">`;
        for (const gr of groups) {
            if (gr.ms <= 0) continue;
            const w = gr.ms / total * 100;
            const look = gr.ms > 0 ? gr.recognitionMs / gr.ms * 100 : 0;
            h += `<div class="va-seg" data-g="${esc(gr.id)}" style="flex-basis:${w.toFixed(2)}%" title="${esc(groupName(gr.id))} ${sec(gr.ms)} s">
                <span class="va-seg-look" style="width:${look.toFixed(1)}%"></span><span class="va-seg-name">${w > 9 ? esc(groupName(gr.id)) : ''}</span></div>`;
        }
        h += '</div>';
        h += `<p class="va-legend"><span class="va-key va-key-look"></span>${esc(T('va.legendLook', 'thinking'))} <span class="va-key va-key-do"></span>${esc(T('va.legendDo', 'turning'))}</p>`;
        // The moves of the phase being replayed, the last one done marked.
        h += '<div class="va-moves" id="va-moves">' + movesHtml(cur) + '</div>';

        // The phases, each a button that replays from it.
        h += `<table class="va-table"><thead><tr><th scope="col">${esc(T('va.col.phase', 'Phase'))}</th><th scope="col">${esc(T('va.col.time', 'Time'))}</th><th scope="col">${esc(T('va.col.look', 'Thinking'))}</th><th scope="col">${esc(T('va.col.moves', 'Moves'))}</th><th scope="col">TPS</th></tr></thead><tbody>`;
        for (const ph of r.phases) {
            const on = cur && cur.id === ph.id;
            const name = ph.skip ? `${phaseName(ph.id)} <span class="va-skip">${esc(T('va.skip', 'skip'))}</span>` : esc(phaseName(ph.id));
            h += `<tr class="${on ? 'is-current' : ''}${ph.skip ? ' is-skip' : ''}">
                <th scope="row">${ph.skip ? name : `<button type="button" class="va-phase-btn" data-from="${ph.from}" aria-label="${esc(fill(T('va.fromHere', 'Replay from {phase}'), { phase: phaseName(ph.id) }))}">${name}</button>`}</th>
                <td>${ph.skip ? '—' : sec(ph.ms)}</td><td>${ph.skip ? '—' : sec(ph.recognitionMs)}</td><td>${ph.count}</td><td>${ph.skip ? '—' : ph.tps.toFixed(1)}</td></tr>`;
        }
        h += '</tbody></table>';


        if (r.tips.length) {
            h += `<h3 class="vt-label va-tips-title">${esc(T('va.tipsTitle', 'Tips'))}</h3><ul class="va-tips">${r.tips.map(t => `<li>${esc(tipText(t))}</li>`).join('')}</ul>`;
        }
        if (st.copied) h += `<p class="va-note" role="status">${esc(T('va.copied', 'Link copied'))}</p>`;
        panel.innerHTML = h;

        const playing = st.play && st.play.playing;
        const paused = st.play && !st.play.playing && st.play.idx < solve.log.length && st.play.idx > 0;
        actions.innerHTML = `<button type="button" class="btn btn-primary" data-va="play">${esc(playing ? T('va.pause', 'Pause') : paused ? T('va.resume', 'Continue') : T('va.play', 'Replay'))}</button>
            <div class="records-chip-group va-speed" role="group" aria-label="${esc(T('va.speed', 'Speed'))}">${SPEEDS.map(x =>
                `<button type="button" class="records-filter-chip${x === st.speed ? ' active' : ''}" aria-pressed="${x === st.speed}" data-va="speed" data-x="${x}">${x}×</button>`).join('')}</div>
            ${opts.share === false ? '' : `<button type="button" class="btn btn-secondary" data-va="share">${esc(T('va.share', 'Share'))}</button>`}`;
    }

    function movesHtml(cur) {
        if (!cur || !st.play) return '';
        const log = st.open.solve.log;
        const items = [];
        // A long phase: a window of moves around the one just done.
        const SHOW = window.innerWidth < 400 ? 8 : 12;
        let a = cur.from, b = cur.to;
        if (b - a > SHOW) {
            a = Math.max(cur.from, Math.min(st.play.idx - Math.floor(SHOW / 2), cur.to - SHOW));
            b = a + SHOW;
        }
        if (a > cur.from) items.push('<span class="vt-chip vt-chip-more">\u2026</span>');
        for (let i = a; i < b; i++) {
            const done = i < st.play.idx;
            items.push(`<span class="vt-chip${done ? ' is-done' : ''}${i === st.play.idx - 1 ? ' is-next' : ''}">${esc(log[i].move)}</span>`);
        }
        if (b < cur.to) items.push(`<span class="vt-chip vt-chip-more">+${cur.to - b}</span>`);
        return `<span class="vt-label">${esc(phaseName(cur.id))}</span><span class="vt-chips">${items.join('')}</span>`;
    }

    /** During the replay only the current row and the moves change. */
    function renderNow() {
        if (!st.open) return;
        const cur = replayPhase();
        const rows = $('va-panel').querySelectorAll('.va-table tbody tr');
        st.open.result.phases.forEach((ph, i) => { if (rows[i]) rows[i].classList.toggle('is-current', !!cur && cur.id === ph.id); });
        const mv = $('va-moves');
        if (mv) mv.innerHTML = movesHtml(cur);
    }

    async function share() {
        const s = st.open.solve;
        const link = `${location.origin}${location.pathname}#vsolve/${A.encode(s)}`;
        const text = fill(T('va.shareText', 'My solve on the CubingHQ virtual cube: {t}'), { t: clock(s.totalMs) });
        try {
            if (navigator.share) { await navigator.share({ title: 'CubingHQ', text, url: link }); return; }
        } catch (e) { /* cancelled: copy instead */ }
        try {
            await navigator.clipboard.writeText(link);
            st.copied = true;
            render();
            setTimeout(() => { st.copied = false; if (st.open) render(); }, 2500);
        } catch (e) {
            window.prompt(T('va.share', 'Share'), link);
        }
    }

    /** From the router: #vsolve/<code>. */
    function openCode(code) {
        const solve = A.decode(code);
        if (!solve) {
            const app = window.CubingHQApp;
            if (app && app.toast) app.toast(T('va.bad', 'This solve link is not valid.'), 'error');
            history.replaceState(null, '', '#vcube');
            return false;
        }
        if (window.VCubeTutor && mode() !== 'free') window.VCubeTutor.setMode('free');
        if (mode() !== 'free') return false;            // still in a duel
        return open(solve, {});
    }

    document.addEventListener('vcube-scrambled', onScrambled);
    document.addEventListener('vcube-move', onMove);
    document.addEventListener('vcube-mode', () => { close(); st.rec = null; renderBar(); });
    document.addEventListener('app-language-changed', () => { renderBar(); if (st.open) render(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.open && !e.defaultPrevented && !document.querySelector('#vcube-view .vcube-keys-panel:not([hidden])')) close(); });
    document.addEventListener('DOMContentLoaded', () => {
        const root = $('vcube-view');
        if (!root) return;
        root.addEventListener('click', (e) => {
            if (e.target.closest('#va-open')) { if (st.last) open(st.last, {}); return; }
            const ph = e.target.closest('.va-phase-btn');
            if (ph && st.open) { playFrom(Number(ph.dataset.from)); return; }
            const b = e.target.closest('[data-va]');
            if (!b || !st.open) return;
            const act = b.dataset.va;
            if (act === 'play') { if (st.play && st.play.playing) pause(); else playFrom(); }
            else if (act === 'speed') {
                st.speed = Number(b.dataset.x) || 1;
                if (st.play && st.play.playing) { pause(); playFrom(); } else render();
            } else if (act === 'share') share();
            else if (act === 'close') close();
        });
    });

    window.VCubeReplay = {
        open,
        close,
        openCode,
        isOpen: () => !!st.open,
        last: () => st.last,
        state: () => st,
    };
})();
