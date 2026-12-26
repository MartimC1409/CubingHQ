/* ============================================================
   CubingHQ — CFOP phase times without a smart cube
   ------------------------------------------------------------
   With "Phases" on (beside the scramble, 3x3 only), Space or a tap
   during the solve marks the end of the cross, of F2L and of OLL; the
   fourth press stops the clock, which is the end of PLL. The solve
   keeps its four times in `solve.phases` (ms, adding up to its time),
   for the panel here and the weekly diagnosis (tr-evo.js).

   A solve stopped any other way (a Stackmat, a smart cube) has no
   presses to go by and is saved without phases, unless the smart cube
   worked them out itself: those are kept in the same place.

   timer.js asks press() before it stops. Exposes window.TimerPhases.
   ============================================================ */
(function (root) {
    'use strict';
    const KEY = 'chq_phases';
    const NAMES = ['cross', 'f2l', 'oll', 'pll'];
    const MIN_GAP = 200;     // ms: two presses closer than this are one finger bouncing

    /** Marks (ms since the start, one per phase but the last) and the total → four phase times, or null. */
    function split(marks, total) {
        if (!Array.isArray(marks) || marks.length !== NAMES.length - 1 || !(total > 0)) return null;
        const at = [0].concat(marks, total);
        const out = [];
        for (let i = 1; i < at.length; i++) { const d = Math.round(at[i]) - Math.round(at[i - 1]); if (!(d > 0)) return null; out.push(d); }
        return out;
    }
    /** A press at `ms` while the clock runs: does it mark a phase (true) or stop the clock (false)? */
    function takes(marks, ms) { return marks.length < NAMES.length - 1 ? (ms - (marks[marks.length - 1] || 0) >= MIN_GAP ? 'mark' : 'ignore') : (ms - marks[marks.length - 1] >= MIN_GAP ? 'stop' : 'ignore'); }

    const api = { split, takes, NAMES };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    root.TimerPhases = api;

    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const S = { on: false, marks: [], event: '333', phase: 'idle', shown: null };
    try { S.on = localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }
    const is3x3 = () => S.event === '333' || S.event === '333oh';
    const nameOf = k => T('phases.' + k, { cross: 'Cross', f2l: 'F2L', oll: 'OLL', pll: 'PLL' }[k]);
    const fmt = ms => (ms / 1000).toFixed(2);

    /** Called by timer.js on every press while running. → true: the press was a phase, do not stop. */
    api.press = ms => {
        if (!S.on || !is3x3()) return false;
        const r = takes(S.marks, ms);
        if (r === 'mark') { S.marks.push(ms); render(); }
        return r !== 'stop';
    };
    api.enabled = () => S.on && is3x3();

    function render() {
        const btn = document.getElementById('cs-btn-phases'), box = document.getElementById('cs-phases');
        if (btn) { btn.setAttribute('aria-pressed', String(S.on)); btn.hidden = !is3x3(); }
        if (!box) return;
        box.hidden = !S.on || !is3x3();
        if (box.hidden) { box.innerHTML = ''; return; }
        const running = S.phase === 'running';
        const vals = running ? NAMES.map((k, i) => (i < S.marks.length ? S.marks[i] - (S.marks[i - 1] || 0) : null)) : S.shown || NAMES.map(() => null);
        const total = vals.reduce((a, b) => a + (b || 0), 0);
        box.innerHTML = `<ol class="cs-ph">${NAMES.map((k, i) => `<li class="cs-ph-i${running && i === S.marks.length ? ' is-now' : ''}"><span>${nameOf(k)}</span><b>${vals[i] === null ? '–' : fmt(vals[i])}</b>${!running && S.shown ? `<i style="width:${Math.round(100 * vals[i] / total)}%"></i>` : ''}</li>`).join('')}</ol>
            ${running || S.shown ? '' : `<p class="cs-cross-note">${T('phases.help', 'Press Space (or tap) at the end of the cross, F2L and OLL. The fourth press stops the clock.')}</p>`}`;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const TM = root.TimerModule;
        if (TM && TM.getCurrentEvent) S.event = TM.getCurrentEvent();
        const btn = document.getElementById('cs-btn-phases');
        if (btn) btn.addEventListener('click', () => { S.on = !S.on; try { localStorage.setItem(KEY, S.on ? '1' : '0'); } catch (e) { /* private mode */ } render(); btn.blur(); });
        render();
    });
    document.addEventListener('cs-phase', e => {
        const ph = e.detail && e.detail.phase;
        if (ph === 'running') { S.marks = []; S.shown = null; }
        S.phase = ph; render();
    });
    document.addEventListener('cs-scramble-changed', e => { S.event = (e.detail && e.detail.event) || S.event; render(); });
    // The solve was just added to its session: give it its phases before it is saved.
    document.addEventListener('cs-solve-recorded', e => {
        const solve = e.detail && e.detail.solve;
        if (!solve || !S.on || !is3x3()) return;
        const ph = split(S.marks, solve.time);
        S.marks = [];
        if (ph) { solve.phases = ph; S.shown = ph; }
        render();
    });
    // A smart cube knows the phases by itself (smartcube.js, solve-analysis.js).
    document.addEventListener('cs-solve-analyzed', e => {
        const p = e.detail && root.SolveAnalysis ? root.SolveAnalysis.summarize(e.detail) : null, TM = root.TimerModule;
        const sess = TM && TM.getSession && TM.getSession();
        const last = sess && sess.solves[sess.solves.length - 1];
        if (!p || !last || last.phases || Date.now() - last.timestamp > 3000 || !p.cross || !p.oll || !p.pll) return;
        const ph = [p.cross.ms, p.f2l.ms, p.oll.ms, p.pll.ms].map(Math.round);
        if (ph.every(x => x > 0)) { last.phases = ph; TM.saveState(); S.shown = ph; render(); }
    });
    document.addEventListener('app-language-changed', render);
})(typeof self !== 'undefined' ? self : this);
