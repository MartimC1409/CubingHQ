/* ============================================================
   CubingHQ — learning to solve on the virtual cube (the tutor)
   ------------------------------------------------------------
   The "Learn to solve" mode of the virtual cube: one step of the
   beginner's method at a time (vcube-learn.js knows the steps),
   on a cube set up for that step.

     Hint      the moves that finish the step from where the cube is;
               the next one's layer is outlined and wiggles the way it
               turns. Doing something else gets a new hint from there.
     Show me   plays the hint slowly, for watching.
     Undo      takes back the last move.
     New cube  another cube for the same step.

   The step reached and the steps done are kept in this browser
   (localStorage cubinghq_learn_v1).
   ============================================================ */
(function () {
    'use strict';

    const L = window.VCubeLearn;
    const Model = window.VCubeModel;
    if (!L || !Model) return;
    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);

    const STORE = 'cubinghq_learn_v1';
    const IDS = L.STEPS.map(s => s.id);
    const stepOf = id => L.STEPS.find(s => s.id === id);

    function load() {
        try {
            const v = JSON.parse(localStorage.getItem(STORE) || '{}');
            return v && typeof v === 'object' ? v : {};
        } catch (e) { return {}; }
    }
    const saved = load();
    if (!saved.done || typeof saved.done !== 'object') saved.done = {};
    function save() {
        try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch (e) { /* private mode: kept for this visit */ }
    }

    const tut = {
        on: false,
        step: IDS.indexOf(saved.step) !== -1 ? saved.step : 'intro',
        plan: null,          // moves to follow, named for the cube as held
        at: 0,               // the next one
        states: [],          // the cube before each, and after the last
        halves: [],          // after half of a U2-type move, either way
        half: null,          // the quarter turn done of a half turn
        intro: false,
        hinted: false,       // asked for a hint this step: keep hinting
        history: [],         // moves since the step began, for Undo
        showing: false,
        showTimer: 0,
        doneShown: false,
        msg: '', msgKind: '', msgAction: null,
    };

    const $ = id => document.getElementById(id);
    const V = () => window.VCube;

    // ---- the plan being followed ---------------------------------------
    function startPlan(moves, isIntro) {
        const c = L.copy(V().cube());
        tut.states = [L.key(c)];
        tut.halves = [];
        moves.forEach((m, i) => {
            if (/2/.test(m)) {
                const base = m[0];
                tut.halves[i] = [L.key(Model.applyMove(L.copy(c), base)), L.key(Model.applyMove(L.copy(c), base + "'"))];
            }
            Model.applyMove(c, m);
            tut.states.push(L.key(c));
        });
        tut.plan = moves;
        tut.at = 0;
        tut.half = null;
        tut.intro = !!isIntro;
        previewNext();
    }

    function dropPlan() {
        tut.plan = null;
        tut.at = 0;
        tut.half = null;
        V().preview(null);
    }

    // A whole-cube turn in a hint (the y of the middle layer) cannot be
    // dragged on a phone, so the tutor does it, after a moment to see it coming.
    function autoRotate() {
        clearTimeout(tut.rotTimer);
        const next = () => tut.plan && !tut.showing && !tut.half && tut.at < tut.plan.length && /^[xyz]/.test(tut.plan[tut.at]) ? tut.plan[tut.at] : null;
        if (!next()) return;
        tut.rotTimer = setTimeout(() => { const m = next(); if (m) V().turn(m, 'auto'); }, 600);
    }

    function previewNext() {
        if (!tut.plan || tut.at >= tut.plan.length) { V().preview(null); return; }
        V().preview(tut.half || tut.plan[tut.at]);
    }

    // ---- steps -----------------------------------------------------------
    function enterStep(id, opts) {
        stopShow();
        tut.step = id;
        saved.step = id;
        save();
        dropPlan();
        tut.intro = false;
        tut.hinted = false;
        tut.history = [];
        tut.doneShown = false;
        setMsg('');
        let cube = V().cube();
        const need = stepOf(id).needs;
        if (id === 'intro') {
            cube = L.practiceCube('intro');
            V().setCube(cube);
            startPlan(L.introMoves(cube), true);
        } else {
            const fits = cube && !(opts && opts.fresh) && (!need || L.done(need, cube)) && !L.done(id, cube);
            if (!fits) {
                cube = L.practiceCube(id);
                V().setCube(cube);
            }
        }
        V().focus(L.focusIds(id, V().cube()));
        render();
        holdForStep(id);
    }

    // The guide does the cross and the last step with white on top and the
    // rest with white at the bottom. Turning the whole cube over cannot be
    // dragged on a phone, so the tutor does it.
    const WHITE_UP = { cross: true, twist: true };
    function holdForStep(id) {
        if (id === 'intro') return;
        const cube = V().cube();
        const want = WHITE_UP[id] ? 'U' : 'D';
        const at = f => Model.colourAt(cube, f, { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] }[f]) === 'white';
        if (at(want)) return;
        const turn = ['z2', 'x', "x'", 'z', "z'"].find(r => Model.colourAt(Model.applyAlg(L.copy(cube), r), want,
            want === 'U' ? [0, 1, 0] : [0, -1, 0]) === 'white');
        if (!turn) return;
        setMsg(want === 'U' ? () => T('learn.msg.flipUp', 'Cube turned over: white on top, as this step needs.')
            : () => T('learn.msg.flipDown', 'Cube turned over: white at the bottom, as this step needs.'));
        render();
        V().turn(turn, 'flip');
    }

    function complete() {
        if (tut.doneShown) return;
        tut.doneShown = true;
        saved.done[tut.step] = true;
        save();
        dropPlan();
        stopShow();
        const last = tut.step === IDS[IDS.length - 1];
        setMsg(last ? () => T('learn.msg.allDone', 'Solved!') : () => T('learn.msg.done', 'Step done!'), 'ok',
            last ? { label: 'learn.msg.again', run: () => enterStep(IDS[1], { fresh: true }) }
                : { label: 'learn.msg.goNext', run: () => enterStep(IDS[IDS.indexOf(tut.step) + 1]) });
    }

    function onMove(e) {
        if (!tut.on) return;
        const { name, source } = e.detail || {};
        if (source !== 'undo' && source !== 'flip') tut.history.push(name);
        else clearTimeout(tut.rotTimer);
        const cube = V().cube();

        if (tut.plan) {
            const k = L.key(cube);
            const i = tut.at;
            const halves = tut.halves[i];
            let onPlan = true;
            if (k === tut.states[i + 1]) {
                tut.at++;
                tut.half = null;
            } else if (halves && halves.indexOf(k) !== -1) {
                tut.half = tut.plan[i][0] + (halves.indexOf(k) ? "'" : '');
            } else {
                const j = tut.states.indexOf(k);
                if (j !== -1) { tut.at = j; tut.half = null; }
                else { onPlan = false; offPlan(); }
            }
            // Back on the path (after Undo, say): the warning has done its job.
            if (onPlan && tut.msgKind === 'warn') setMsg('');
        }

        if (source === 'flip') { previewNext(); render(); return; }
        if (tut.doneShown && !tut.intro && !L.done(tut.step, cube)) {
            tut.doneShown = false;
            setMsg('');
        }
        if (tut.intro) {
            if (tut.plan && tut.at >= tut.plan.length) complete();
        } else if (L.done(tut.step, cube)) {
            complete();
        } else if (!tut.plan && !tut.showing) {
            const need = stepOf(tut.step).needs;
            if (need && tut.step !== 'twist' && !L.done(need, cube)) setMsg(() => T('learn.msg.broken', 'An earlier step came undone.'), 'warn');
            else if (tut.msgKind === 'warn') setMsg('');
        }
        previewNext();
        render();
        if (source !== 'undo') autoRotate();
        if (source === 'show' && tut.showing) tut.showTimer = setTimeout(showNext, 420);
    }

    function offPlan() {
        if (tut.intro) {
            const m = tut.plan[tut.at];
            setMsg(() => T('learn.msg.introWrong', 'Not that one: press Undo and try {m}.').replace('{m}', m), 'warn');
            return;
        }
        dropPlan();
        if (!tut.hinted) return;
        const p = L.plan(tut.step, V().cube());
        if (p && p.moves.length) {
            startPlan(p.moves);
            setMsg(() => T('learn.msg.newHint', 'Here is a new hint from where you are.'));
            autoRotate();
        }
    }

    // ---- buttons -----------------------------------------------------------
    function hint() {
        if (tut.showing) return;
        if (tut.intro) { previewNext(); return; }
        const p = L.plan(tut.step, V().cube());
        if (!p) { setMsg(() => T('learn.msg.broken', 'An earlier step came undone.'), 'warn'); render(); return; }
        if (!p.moves.length) { complete(); render(); return; }
        tut.hinted = true;
        startPlan(p.moves);
        setMsg(() => T('learn.msg.follow', 'The layer that wiggles is the next move.'));
        render();
        autoRotate();
    }

    function show() {
        if (tut.showing) { stopShow(); render(); return; }
        if (!tut.plan || tut.at >= tut.plan.length) hint();
        if (!tut.plan || tut.at >= tut.plan.length) return;
        tut.showing = true;
        V().lock(true);
        V()._setTurnMs(380);
        render();
        showNext();
    }
    function showNext() {
        if (!tut.showing) return;
        if (!tut.plan || tut.at >= tut.plan.length) { stopShow(); render(); return; }
        V().turn(tut.half || tut.plan[tut.at], 'show');
    }
    function stopShow() {
        if (!tut.showing) return;
        tut.showing = false;
        clearTimeout(tut.showTimer);
        V().lock(false);
        V()._setTurnMs(0);
    }

    function undo() {
        if (tut.showing) return;
        const last = tut.history.pop();
        if (!last) { setMsg(() => T('learn.msg.nothing', 'Nothing to undo.')); render(); return; }
        V().turn(Model.invert(last), 'undo');
    }

    // ---- drawing ------------------------------------------------------------
    /** `text` is a function giving the words in the language of the moment
        (render runs again when the language changes), or '' for none. */
    function setMsg(text, kind, action) {
        tut.msg = text || '';
        tut.msgKind = kind || '';
        tut.msgAction = action || null;
    }

    function chips(box, moves, at, half, cut) {
        const row = document.createElement('div');
        row.className = 'vt-chips';
        const extra = (text) => {
            const c = document.createElement('span');
            c.className = 'vt-chip vt-chip-more';
            c.textContent = text;
            row.appendChild(c);
        };
        if (cut && cut.before) extra('\u2026');
        moves.forEach((m, i) => {
            const c = document.createElement('span');
            c.className = 'vt-chip' + (at === undefined ? '' : i < at ? ' is-done' : i === at ? ' is-next' : '');
            if (i === at && half) c.classList.add('is-half');
            c.textContent = m;
            row.appendChild(c);
        });
        if (cut && cut.after) extra('+' + cut.after);
        box.appendChild(row);
    }

    function label(box, text) {
        const l = document.createElement('span');
        l.className = 'vt-label';
        l.textContent = text;
        box.appendChild(l);
    }

    function render() {
        const panel = $('vt-panel');
        if (!panel) return;
        const id = tut.step;
        const idx = IDS.indexOf(id);
        $('vt-count').textContent = idx === 0 ? T('learn.countIntro', 'Before you start') : T('learn.count', 'Step {n} of 8').replace('{n}', idx);
        $('vt-title').textContent = T(`learn.${id}.title`, id);
        $('vt-do').textContent = T(`learn.${id}.do`, '');
        $('vt-prev').disabled = idx === 0;
        $('vt-next').disabled = idx === IDS.length - 1;

        const dots = $('vt-dots');
        dots.textContent = '';
        let doneCount = 0;
        IDS.forEach((s, i) => {
            if (i === 0) return;
            const li = document.createElement('li');
            if (saved.done[s]) { li.classList.add('is-done'); doneCount++; }
            if (s === id) li.classList.add('is-current');
            dots.appendChild(li);
        });
        dots.setAttribute('title', T('learn.dots', 'Steps done: {n} of 8').replace('{n}', doneCount));

        const alg = $('vt-alg');
        alg.textContent = '';
        if (tut.plan && tut.plan.length) {
            label(alg, tut.intro ? T('learn.yourMoves', 'Do these moves') : T('learn.hintMoves', 'Hint'));
            // A long hint shows the next few moves, not a wall of them.
            const W = window.innerWidth < 400 ? 6 : 8;
            const n = tut.plan.length;
            let from = 0, to = n;
            if (n > W + 1) {
                from = Math.max(0, Math.min(tut.at - 1, n - W));
                to = from + W;
            }
            chips(alg, tut.plan.slice(from, to), tut.at - from, tut.half, { before: from, after: n - to });
        } else {
            const step = stepOf(id);
            if (step.alg2) {
                label(alg, T('learn.right', 'To the right'));
                chips(alg, step.alg.split(' '));
                label(alg, T('learn.left', 'To the left'));
                chips(alg, step.alg2.split(' '));
            } else if (step.alg) {
                label(alg, T('learn.alg', 'Algorithm'));
                chips(alg, step.alg.split(' '));
            }
        }

        const msg = $('vt-msg');
        msg.textContent = typeof tut.msg === 'function' ? tut.msg() : tut.msg;
        msg.dataset.kind = tut.msgKind;
        if (tut.msgAction) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'vt-msg-btn';
            b.textContent = T(tut.msgAction.label, '') + ' →';
            b.addEventListener('click', tut.msgAction.run);
            msg.append(' ', b);
        }

        const showBtn = $('vt-show');
        showBtn.textContent = tut.showing ? T('learn.stop', 'Stop') : T('learn.show', 'Show me');
        showBtn.setAttribute('aria-pressed', tut.showing ? 'true' : 'false');
        $('vt-hint').hidden = tut.intro;
        $('vt-hint').disabled = tut.showing || tut.doneShown;
        $('vt-undo').disabled = tut.showing;
        $('vt-new').disabled = tut.showing;
        if (!$('vt-more-panel').hidden) renderMore();
    }

    function renderMore() {
        const id = tut.step;
        $('vt-more-title').textContent = T(`learn.${id}.title`, id);
        const body = $('vt-more-body');
        body.textContent = '';
        // What to do first (on small screens the panel shortens it), then more.
        [T(`learn.${id}.do`, '')].concat(T(`learn.${id}.more`, '').split('\n\n')).forEach(par => {
            const p = document.createElement('p');
            par.split('\n').forEach((line, i) => {
                if (i) p.appendChild(document.createElement('br'));
                p.appendChild(document.createTextNode(line));
            });
            body.appendChild(p);
        });
    }

    function showMore(on) {
        const panel = $('vt-more-panel');
        const btn = $('vt-more');
        panel.hidden = !on;
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) { renderMore(); $('vt-more-close').focus(); }
        else if (panel.contains(document.activeElement)) btn.focus();
    }

    // ---- modes ---------------------------------------------------------------
    function setMode(modeIn) {
        const view = $('vcube-view');
        if (!view || !V()) return;
        const mode = ['learn', 'duel', 'cases'].includes(modeIn) ? modeIn : 'free';
        const prev = view.dataset.mode || 'free';
        const D = window.VCubeDuel;
        if (prev === 'duel' && mode !== 'duel' && D && D.busy()) {
            // In a duel that is not over: leaving it is leaving the duel.
            const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : f);
            if (!window.confirm(T('duel.confirmLeave', 'Leave the duel? It counts as a loss.'))) return;
            D.leave();
        }
        const learn = mode === 'learn';
        view.dataset.mode = mode;
        document.querySelectorAll('.vcube-mode').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode ? 'true' : 'false'));
        $('vt-panel').hidden = !learn;
        $('vt-actions').hidden = !learn;
        if (mode !== 'duel') { saved.mode = mode; save(); }
        if (prev !== mode) document.dispatchEvent(new CustomEvent('vcube-mode', { detail: { mode, prev } }));
        if (learn === tut.on) {
            if (learn) render();
            else if (mode === 'free' && prev !== 'free') { V().lock(false); V().reset(); }
            return;
        }
        tut.on = learn;
        if (learn) {
            V().open();
            enterStep(tut.step);
        } else {
            stopShow();
            showMore(false);
            dropPlan();
            V().focus(null);
            V().lock(false);
            if (mode === 'free') V().reset();
        }
    }

    document.addEventListener('vcube-move', onMove);
    document.addEventListener('app-language-changed', () => { if (tut.on) render(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && $('vt-more-panel') && !$('vt-more-panel').hidden) showMore(false);
    });
    document.addEventListener('DOMContentLoaded', () => {
        const view = $('vcube-view');
        if (!view || !$('vt-panel')) return;
        document.querySelectorAll('.vcube-mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
        $('vt-prev').addEventListener('click', () => { const i = IDS.indexOf(tut.step); if (i > 0) enterStep(IDS[i - 1]); });
        $('vt-next').addEventListener('click', () => { const i = IDS.indexOf(tut.step); if (i < IDS.length - 1) enterStep(IDS[i + 1]); });
        $('vt-hint').addEventListener('click', hint);
        $('vt-show').addEventListener('click', show);
        $('vt-undo').addEventListener('click', undo);
        $('vt-new').addEventListener('click', () => enterStep(tut.step, { fresh: true }));
        $('vt-more').addEventListener('click', () => showMore($('vt-more-panel').hidden));
        $('vt-more-close').addEventListener('click', () => showMore(false));
        // Back in the mode it was left in, the first time the view opens.
        const apply = () => {
            if (!view.classList.contains('active')) return false;
            // Not over a duel or a solve link that opened the view.
            const routed = (view.dataset.mode || 'free') !== 'free' || /^#v(duel|solve)\//.test(location.hash);
            if ((saved.mode === 'learn' || saved.mode === 'cases') && !tut.on && !routed && view.dataset.mode !== saved.mode) setMode(saved.mode);
            return true;
        };
        if (!apply() && window.MutationObserver) {
            const mo = new MutationObserver(() => { if (apply()) mo.disconnect(); });
            mo.observe(view, { attributes: true, attributeFilter: ['class'] });
        }
    });

    window.VCubeTutor = { setMode, enterStep, state: () => tut };
})();
