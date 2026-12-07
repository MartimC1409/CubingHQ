/* ============================================================
   CubingHQ — case training on the virtual cube: the page
   ------------------------------------------------------------
   The "Cases" mode of the virtual cube. It deals OLL or PLL cases on
   the cube, the ones marked "learning" on the Algorithms page first
   (alg-progress.js), weighted the same way the trainer there does:
   slow and new cases come up more.

   The case appears at once (its scramble is never seen), turned by a
   random U. The clock starts with it: the time to the first move is
   recognition, the rest execution. Doing the case by any moves counts
   (vcube-cases.js judges it); the time goes to the case's progress,
   the same times the Algorithms page shows, unless the algorithm was
   looked at first.
   ============================================================ */
(function () {
    'use strict';

    const C = window.VCubeCases;
    const Model = window.VCubeModel;
    if (!C || !Model) return;

    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const V = () => window.VCube;
    const P = () => window.AlgProgress || null;
    const $ = id => document.getElementById(id);
    const sec = ms => (ms === null || ms === undefined ? '—' : (ms / 1000).toFixed(2));
    const AUF_UNDO = ['', "U'", 'U2', 'U'];
    const PREF = 'vcubeCases';

    const tr = {
        on: false,
        set: 'OLL',
        source: 'learning',
        cur: null,          // { c, auf, shown, first, last, moves, helped, result, lostShown }
        lastKey: null,
        session: { n: 0, sum: 0 },
        showing: null,
        raf: 0,
    };

    function algorithms() {
        try { return typeof ALGORITHMS !== 'undefined' ? ALGORITHMS : null; } catch (e) { return null; } // eslint-disable-line no-undef
    }
    const allCases = () => C.cases(algorithms(), tr.set);
    const statusOf = k => (P() ? P().status(k) : 'new');
    const learningCases = () => allCases().filter(c => statusOf(c.key) === 'learning');
    function pool() {
        return tr.source === 'learning' ? learningCases() : allCases();
    }

    function loadPrefs() {
        const p = P() ? P().pref(PREF, null) : null;
        if (p && C.SETS.includes(p.set)) tr.set = p.set;
        if (p && ['learning', 'all'].includes(p.source)) tr.source = p.source;
    }
    function savePrefs() { if (P()) P().setPref(PREF, { set: tr.set, source: tr.source }); }

    // ---- dealing ---------------------------------------------------------
    function next() {
        stopShow();
        const list = pool();
        if (!list.length) { tr.cur = null; V().setCube(Model.applyAlg(Model.solved(), C.HOLD)); V().lock(true); render(); return; }
        const keys = list.map(c => c.key);
        const i = P() ? P().pick(keys, { avoid: tr.lastKey }) : Math.floor(Math.random() * keys.length);
        const c = list[Math.max(0, i)];
        tr.lastKey = c.key;
        deal(c, Math.floor(Math.random() * 4));
    }

    function deal(c, auf) {
        stopShow();
        tr.cur = { c, auf, shown: 0, first: null, last: null, moves: [], helped: false, result: null, revealed: false };
        V().setCube(C.caseCube(c.alg, auf));
        V().lock(false);
        tr.cur.shown = performance.now();
        render();
        tick();
    }

    function again() {
        if (!tr.cur) return;
        const { c, auf, helped, revealed } = tr.cur;
        deal(c, auf);
        // Looked at once, it stays looked at: this time is not saved.
        tr.cur.helped = helped || revealed;
        tr.cur.revealed = revealed;
        render();
    }

    function onMove(e) {
        const d = e.detail || {};
        const cur = tr.cur;
        if (!tr.on || !cur || cur.result || (d.source !== 'user' && d.source !== 'show')) return;
        const now = performance.now();
        if (d.source === 'user') {
            // Only a layer turn ends the recognition: turning the whole
            // cube to look at the case is still recognising it.
            if (cur.first === null && !/^[xyz]/.test(d.name)) cur.first = now;
            cur.last = now;
            cur.moves.push(d.name);
        }
        const cube = V().cube();
        if (C.done(tr.set, cube)) {
            if (d.source === 'show' && tr.showing) return;      // the shown algorithm ends on its own
            finish(cube);
        } else if (d.source === 'user' && !cur.lostShown && C.lost(cur.c, cur.moves)) {
            cur.lostShown = true;
            render();
        }
    }

    function finish(cube) {
        const cur = tr.cur;
        cur.result = C.judge(tr.set, cur.c, cube, cur.moves, { shown: cur.shown, first: cur.first, last: cur.last });
        const timed = cur.result.ok && !cur.helped && !cur.revealed && cur.result.totalMs !== null;
        if (timed) {
            if (P()) P().record(cur.c.key, cur.result.totalMs);
            tr.session.n++;
            tr.session.sum += cur.result.totalMs;
        }
        cur.result.saved = timed;
        V().lock(true);
        render();
    }

    // ---- showing the algorithm on the cube ----------------------------------
    function show() {
        if (!tr.cur) return;
        const { c, auf } = tr.cur;
        deal(c, auf);
        tr.cur.helped = true;
        tr.cur.revealed = true;
        V().lock(true);
        const moves = `${AUF_UNDO[auf]} ${c.alg}`.trim().split(/\s+/);
        tr.showing = { timer: 0 };
        V()._setTurnMs(320);
        let i = 0;
        const step = () => {
            if (!tr.showing) return;
            if (i >= moves.length) {
                tr.showing = null;
                V()._setTurnMs(0);
                finish(V().cube());
                return;
            }
            V().turn(moves[i++], 'show');
            tr.showing.timer = setTimeout(step, 520);
        };
        tr.showing.timer = setTimeout(step, 500);
        render();
    }
    function stopShow() {
        if (!tr.showing) return;
        clearTimeout(tr.showing.timer);
        tr.showing = null;
        V()._setTurnMs(0);
    }

    // ---- the clock -------------------------------------------------------------
    function tick() {
        cancelAnimationFrame(tr.raf);
        const step = () => {
            const el = $('vc-clock');
            const cur = tr.cur;
            if (!tr.on || !cur || cur.result) return;
            if (el) {
                const text = sec(performance.now() - cur.shown);
                if (el.textContent !== text) el.textContent = text;
            }
            tr.raf = requestAnimationFrame(step);
        };
        tr.raf = requestAnimationFrame(step);
    }

    // ---- the panel ---------------------------------------------------------------
    function chips(list, act, current, label) {
        return `<div class="records-chip-group vc-chips" role="group" aria-label="${esc(label)}">${list.map(([v, text]) =>
            `<button type="button" class="records-filter-chip${v === current ? ' active' : ''}" aria-pressed="${v === current}" data-vc="${act}" data-v="${esc(v)}">${esc(text)}</button>`).join('')}</div>`;
    }

    function algHtml(cur) {
        const pre = cur.auf ? `<span class="vt-chip vc-auf" title="${esc(T('vc.aufTitle', 'Turn the top first'))}">${esc(AUF_UNDO[cur.auf])}</span>` : '';
        const moves = cur.c.alg.split(/\s+/).map(m => `<span class="vt-chip">${esc(m)}</span>`).join('');
        return `<div class="vt-alg"><span class="vt-label">${esc(T('vc.alg', 'Algorithm'))}</span><span class="vt-chips">${pre}${moves}</span></div>`;
    }

    function render() {
        const panel = $('vc-panel');
        const actions = $('vc-actions');
        if (!panel || !tr.on) return;
        const all = allCases();
        const learning = learningCases();
        let h = `<div class="vc-row">${chips(C.SETS.map(s => [s, s]), 'set', tr.set, T('vc.setAria', 'Set'))}
            ${chips([['learning', fill(T('vc.learning', 'Learning ({n})'), { n: learning.length })], ['all', fill(T('vc.all', 'All ({n})'), { n: all.length })]], 'source', tr.source, T('vc.sourceAria', 'Which cases'))}</div>`;
        const btns = [];
        const btn = (act, label, primary, extra) => btns.push(`<button type="button" class="btn ${primary ? 'btn-primary' : 'btn-secondary'}" data-vc="${act}"${extra || ''}>${esc(label)}</button>`);
        const cur = tr.cur;

        if (!cur) {
            h += `<p class="vd-text">${esc(fill(T('vc.noneLearning', 'No {set} case is marked "learning" yet. Mark the ones you are learning on the Algorithms page, or train them all.'), { set: tr.set }))}</p>
                <p class="vd-text"><a href="#algorithms">${esc(T('vc.toAlgorithms', 'Open the Algorithms page'))}</a></p>`;
            btn('source', fill(T('vc.trainAll', 'Train all {set}'), { set: tr.set }), true, ' data-v="all"');
        } else if (!cur.result) {
            h += `<div class="vc-now"><div><p class="vc-ask">${esc(tr.showing ? T('vc.showing', 'Watch the algorithm…') : cur.revealed ? cur.c.name : fill(T('vc.which', 'Which {set} is it? Solve it.'), { set: tr.set }))}</p>
                <p class="vd-text">${esc(cur.first === null ? T('vc.recognise', 'The clock is running: recognise the case, then do it.') : fill(T('vc.movesSoFar', '{n} moves'), { n: C.turns(cur.moves) }))}</p></div>
                <span class="vc-clock" id="vc-clock" aria-hidden="true">${sec(performance.now() - cur.shown)}</span></div>`;
            if (cur.revealed) h += algHtml(cur);
            if (cur.lostShown) h += `<p class="vt-msg" data-kind="warn">${esc(T('vc.lost', 'Lost? Put the case back and try again.'))}</p>`;
            if (!cur.revealed) btn('reveal', T('vc.reveal', 'See the algorithm'), false);
            btn('show', T('vc.show', 'Show me'), false, tr.showing ? ' disabled' : '');
            btn('again', T('vc.again', 'Put the case back'), false);
            btn('next', T('vc.skip', 'Skip'), false);
        } else {
            const r = cur.result;
            const st = P() ? P().stats(cur.c.key) : null;
            h += `<p class="vc-result">${esc(cur.c.name)} <span class="vc-ok">✓</span></p>`;
            if (r.saved) {
                h += `<dl class="vc-times"><div><dt>${esc(T('vc.recog', 'Recognise'))}</dt><dd>${sec(r.recognitionMs)}</dd></div>
                    <div><dt>${esc(T('vc.exec', 'Execute'))}</dt><dd>${sec(r.executionMs)}</dd></div>
                    <div><dt>${esc(T('vc.total', 'Total'))}</dt><dd><b>${sec(r.totalMs)}</b></dd></div>
                    <div><dt>${esc(T('vc.avg', 'Your average'))}</dt><dd>${st && st.average ? sec(st.average) : '—'}</dd></div></dl>`;
            } else {
                h += `<p class="vd-text">${esc(T('vc.notSaved', 'The algorithm was shown, so this time is not saved.'))}</p>`;
            }
            h += `<p class="vd-text">${esc(fill(T('vc.movesVs', '{n} moves (the algorithm has {a})'), { n: r.moves, a: r.algMoves }))}${r.longWay ? ` — ${esc(T('vc.longWay', 'done, but a longer way round: learn the algorithm below.'))}` : ''}</p>`;
            h += algHtml(cur);
            if (P()) {
                const s = P().status(cur.c.key);
                const label = s === 'known' ? T('vc.markLearning', 'Mark as learning') : T('vc.markKnown', 'Mark as known');
                h += `<p class="vd-text vc-status">${esc(fill(T('vc.statusNow', 'On your list: {s}'), { s: T(`algs.prog.${s}`, s) }))} <button type="button" class="vt-msg-btn" data-vc="mark">${esc(label)}</button></p>`;
            }
            btn('next', T('vc.next', 'Next case'), true);
            btn('again', T('vc.repeat', 'This case again'), false);
        }
        if (tr.session.n) h += `<p class="vd-sub vc-session">${esc(fill(tr.session.n === 1 ? T('vc.sessionOne', 'This session: 1 case · {m} s') : T('vc.session', 'This session: {n} cases · mean {m} s'), { n: tr.session.n, m: sec(tr.session.sum / tr.session.n) }))}</p>`;
        panel.innerHTML = h;
        actions.innerHTML = btns.join('');
    }

    function onClick(e) {
        const b = e.target.closest('[data-vc]');
        if (!b || b.disabled) return;
        const act = b.dataset.vc;
        if (act === 'set') { tr.set = b.dataset.v; tr.lastKey = null; savePrefs(); next(); }
        else if (act === 'source') { tr.source = b.dataset.v; savePrefs(); next(); }
        else if (act === 'next') next();
        else if (act === 'again') again();
        else if (act === 'reveal' && tr.cur) { tr.cur.revealed = true; render(); }
        else if (act === 'show') show();
        else if (act === 'mark' && tr.cur && P()) {
            const k = tr.cur.c.key;
            P().setStatus(k, P().status(k) === 'known' ? 'learning' : 'known');
            render();
        }
    }

    // ---- the mode ------------------------------------------------------------------
    function onMode(e) {
        const on = !!(e.detail && e.detail.mode === 'cases');
        tr.on = on;
        const panel = $('vc-panel');
        const actions = $('vc-actions');
        if (panel) panel.hidden = !on;
        if (actions) actions.hidden = !on;
        if (on) {
            V().open();
            loadPrefs();
            if (tr.source === 'learning' && !learningCases().length) tr.source = 'all';
            next();
        } else {
            stopShow();
            cancelAnimationFrame(tr.raf);
            tr.cur = null;
            V().lock(false);
        }
    }

    document.addEventListener('vcube-move', onMove);
    document.addEventListener('vcube-mode', onMode);
    document.addEventListener('app-language-changed', () => { if (tr.on) render(); });
    window.addEventListener('alg-progress-changed', () => { if (tr.on) render(); });
    document.addEventListener('keydown', (e) => {
        if (!tr.on || !tr.cur || !tr.cur.result || e.repeat) return;
        if ((e.key === 'Enter' || e.key === ' ') && !(e.target && e.target.closest && e.target.closest('button, a, input, select, textarea'))) {
            e.preventDefault();
            next();
        }
    });
    document.addEventListener('DOMContentLoaded', () => {
        const root = $('vcube-view');
        if (root) root.addEventListener('click', (e) => { if (e.target.closest('#vc-panel, #vc-actions')) onClick(e); });
    });

    window.VCubeTrainer = { state: () => tr, next, deal };
})();
