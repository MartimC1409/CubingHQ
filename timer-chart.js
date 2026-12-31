/* ============================================================
   CubingHQ — the chart of the session
   ------------------------------------------------------------
   Under the session's stats, a panel that opens: every time of the
   session as a dot, the Ao12 as a line (the same Ao12 the stats show,
   from cube-stats.js) and the DNFs as marks under them, off the scale.
   A 3x3 session also links to the weekly diagnosis (tr-evo.js).

   It is drawn only while the panel is open. A long session is joined
   into at most 120 points, so the solve after the ten-thousandth
   waits no longer than the first.

   Exposed as window.TimerChart, and as a CommonJS module for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const node = typeof module !== 'undefined' && module.exports;
    const Stats = node ? require('./cube-stats.js') : root.CubeStats;
    const { fmt } = node ? require('./timer-core.js') : root.TimerCore;

    const MIN = 12;         // solves: the first Ao12
    const MAX_POINTS = 120;
    const STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000, 1800000, 3600000];

    /** How many more solves until there is a chart. */
    function missing(solves) {
        return Math.max(MIN - solves.length, solves.some(s => s.penalty !== 'DNF') ? 0 : 1);
    }

    /**
     * The points, oldest first: { from, to (solve numbers), ms (their mean,
     * null with only DNFs), dnf (how many), ao12 (as of the last one) }.
     */
    function model(solves, mo3) {
        const size = Math.ceil(solves.length / MAX_POINTS), points = [];
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < solves.length; i += size) {
            const part = solves.slice(i, i + size), to = i + part.length;
            const p = {
                from: i + 1, to, ms: Stats.getMean(part), dnf: part.filter(s => s.penalty === 'DNF').length,
                ao12: Stats.getAverage(solves.slice(Math.max(0, to - 12), to), 12, mo3),
            };
            points.push(p);
            for (const v of [p.ms, p.ao12]) if (v !== null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
        }
        return { size, points, lo, hi };
    }

    /** A round number of the scale: 9.5, 12, 1:30. */
    function tick(ms) {
        return ms < 60000 ? String(ms / 1000) : `${Math.floor(ms / 60000)}:${String(ms / 1000 % 60).padStart(2, '0')}`;
    }

    function draw({ points, lo, hi }, t) {
        const W = 260, H = 164, L = 30, R = 6, T = 8, B = 38;
        const step = STEPS.find(s => (hi - lo) / s <= 4) || STEPS[STEPS.length - 1];
        const y0 = Math.floor(lo / step) * step, y1 = Math.max(y0 + step, Math.ceil(hi / step) * step);
        const slot = (W - L - R) / points.length;
        const x = i => (L + slot * (i + 0.5)).toFixed(1), y = ms => (T + (H - T - B) * (y1 - ms) / (y1 - y0)).toFixed(1);
        let grid = '', marks = '', line = '', hits = '', pen = 'M';
        for (let v = y0; v <= y1; v += step) grid += `<line class="cs-chart-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 5}" y="${+y(v) + 3.5}" text-anchor="end">${tick(v)}</text>`;
        points.forEach((p, i) => {
            if (p.ms !== null) marks += `<circle class="cs-chart-dot" cx="${x(i)}" cy="${y(p.ms)}" r="2.2"/>`;
            // As tall as the share of DNFs in the point: whole when it is one solve.
            if (p.dnf) marks += `<line class="cs-chart-dnf" x1="${x(i)}" x2="${x(i)}" y1="${(H - B + 16 - 6 * p.dnf / (p.to - p.from + 1)).toFixed(1)}" y2="${H - B + 18}"/>`;
            // No Ao12 yet, or a DNF one: the line stops, and starts again after it.
            if (p.ao12 !== null && isFinite(p.ao12)) { line += `${pen}${x(i)} ${y(p.ao12)}`; pen = 'L'; } else pen = 'M';
            const said = [p.ms !== null && fmt(p.ms), p.dnf && (p.dnf > 1 ? `${p.dnf} DNF` : 'DNF'), p.ao12 !== null && `Ao12 ${fmt(p.ao12)}`];
            hits += `<rect x="${(L + slot * i).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H - B + 20}"><title>${p.from}${p.to > p.from ? `–${p.to}` : ''}: ${said.filter(Boolean).join(' · ')}</title></rect>`;
        });
        const dnf = points.some(p => p.dnf) ? `<text x="${L - 5}" y="${H - B + 17.5}" text-anchor="end">DNF</text>` : '';
        return `<svg class="cs-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('chart.title', 'Session chart')}">${grid}${dnf}${marks}<path class="cs-chart-line" d="${line}"/>
            <text x="${L}" y="${H - 4}">1</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${points[points.length - 1].to}</text><g class="cs-chart-hits">${hits}</g></svg>`;
    }

    if (node) { module.exports = { missing, model, draw }; return; }

    const T = (key, fallback) => (root.AppI18N ? root.AppI18N.t(key, fallback) : fallback);
    const $ = id => document.getElementById(id);

    function render() {
        const panel = $('cs-chart'), sess = root.TimerModule && root.TimerModule.getSession();
        if (!panel || !panel.open || !sess) return;
        const info = root.TimerModule.EVENT_INFO[sess.event], left = missing(sess.solves);
        $('cs-chart-week').hidden = sess.event !== '333';
        if (left) {
            $('cs-chart-body').innerHTML = `<p class="cs-chart-note">${T('chart.few', 'The chart starts at 12 solves. Still to go: {n}.').replace('{n}', left)}</p>`;
            return;
        }
        const m = model(sess.solves, !!info && info.format === 'mo3');
        const joined = m.size > 1 ? `<p class="cs-chart-note">${T('chart.joined', 'Long session: each dot is the mean of {n} solves.').replace('{n}', m.size)}</p>` : '';
        $('cs-chart-body').innerHTML = `${draw(m, T)}
            <p class="cs-chart-key"><span class="is-dot">${T('chart.times', 'Times')}</span><span class="is-line">Ao12</span></p>${joined}`;
    }

    // timer.js says so whenever the session or its times change, language too.
    document.addEventListener('cs-stats-updated', render);
    const panel = $('cs-chart');
    if (panel) panel.addEventListener('toggle', () => {
        render();
        // It opens at the foot of a column that scrolls.
        if (panel.open) panel.scrollIntoView({ block: 'nearest' });
    });

    root.TimerChart = { render };
})(typeof window !== 'undefined' ? window : globalThis);
