/* ============================================================
   CubingHQ — where an algorithm went wrong (smart cube)
   ------------------------------------------------------------
   Pure. Takes the algorithm that was expected and the turns a smart
   cube sent, with their times, and says for every move of the
   algorithm when it was done, how long it took to come, and whether
   other turns were made before it.

   A cube sends turns of its own faces: a wide move is one turn, a
   slice two, a half turn one or two, a rotation none. So the turns
   are not matched by name. The states the algorithm passes through
   are worked out on the model, and each turn is checked against them,
   whatever way the cube is held.

   Exposes window.AlgRun.
   ============================================================ */
(function (root) {
    'use strict';
    const need = (g, f) => root[g] || (typeof require === 'function' ? require(f) : null);
    const Core = need('ZBCore', './zb-core.js');
    const BT = need('CubeBT', './cube-bt.js');
    if (!Core || !BT) return;

    const PAUSE_MIN = 300;     // ms: shorter gaps are normal turning
    const PAUSE_RATIO = 2.2;   // ...and a pause also stands out from this run's own pace
    const fmt = ([f, q]) => f + (q === -1 ? "'" : q === 2 ? '2' : '');
    const clone = st => st.map(s => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
    const key = st => BT.keyOf(BT.normalise(st));
    // Turns a cube sends for one move, at most.
    function turnsOf(tok) { return (/^[MES]/.test(tok) ? 2 : 1) * (/2/.test(tok) ? 2 : 1); }

    /**
     * alg: the moves expected. events: [{ m: "R'", t: ms }], t from the first turn.
     * → { tokens: [{ m, t, gap, pause, wrong }], reached, finished, clean, worst }
     *   worst: the index to work on (a wrong turn first, else the longest pause), or -1.
     */
    function analyse(alg, events) {
        const toks = Core.parse(alg).map(fmt);
        // Start from the case itself; the physical cube is followed in its own frame.
        const st = Core.apply(Core.solved(), Core.invert(alg));
        const phys = BT.normalise(clone(st));
        const states = [key(st)];
        toks.forEach(m => { Core.apply(st, m); states.push(key(st)); });
        const tokens = toks.map(m => ({ m, t: null, gap: null, pause: false, wrong: false, rotation: /^[xyz]/.test(m) }));
        let at = 0, extra = 0, lastT = 0;
        const skipRot = () => { while (at < toks.length && tokens[at].rotation) { tokens[at].t = lastT; at++; } };
        skipRot();
        for (const e of events) {
            if (at >= toks.length) break;
            Core.apply(phys, e.m);
            extra++;
            const k = key(phys);
            let j = -1;
            for (let i = at + 1; i <= toks.length; i++) if (states[i] === k) { j = i; break; }
            if (j < 0) continue;
            // Two moves can come in the other order (U D' for D' U): all of them are done now.
            const allowed = toks.slice(at, j).reduce((n, m, i) => n + (tokens[at + i].rotation ? 0 : turnsOf(m)), 0);
            if (extra > allowed) tokens[at].wrong = true;
            tokens[at].gap = e.t - lastT;
            for (let i = at; i < j; i++) { tokens[i].t = e.t; if (tokens[i].gap === null) tokens[i].gap = 0; }
            at = j; lastT = e.t; extra = 0;
            skipRot();
        }
        const finished = at >= toks.length;
        if (!finished) tokens[at].wrong = true;
        const gaps = tokens.filter((x, i) => i > 0 && x.gap > 0).map(x => x.gap).sort((a, b) => a - b);
        const median = gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : 0;
        tokens.forEach((x, i) => { if (i > 0 && x.gap !== null) x.pause = x.gap >= PAUSE_MIN && x.gap >= median * PAUSE_RATIO; });
        const wrong = tokens.findIndex(x => x.wrong);
        let worst = wrong;
        if (worst < 0) tokens.forEach((x, i) => { if (x.pause && (worst < 0 || x.gap > tokens[worst].gap)) worst = i; });
        return { tokens, reached: at, finished, clean: finished && wrong < 0, worst };
    }

    const api = { analyse, PAUSE_MIN };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.AlgRun = api;
})(typeof window !== 'undefined' ? window : globalThis);
