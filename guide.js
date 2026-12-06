/* ============================================================
   CubingHQ — the beginner's guide (view)
   ------------------------------------------------------------
   #tutorial: how to solve the 3x3 from nothing, in eight steps, each
   explained with 3D cubes that play its moves (guide-cube.js) on
   states checked by scripts/test_guide.js (guide-data.js).

   The page is built from CONTENT below the first time it opens; every
   text is an i18n key (tut.*), re-rendered on 'app-language-changed'.
   In texts, {{R U R' U'}} becomes a row of move chips.

   Exposes window.Guide (open / leave).
   ============================================================ */
(function () {
    'use strict';

    const Data = window.GuideData;
    const Cube = window.GuideCube;
    if (!Data || !Cube) return;
    const T = (k, f) => (window.AppI18N ? window.AppI18N.t(k, f) : (f !== undefined ? f : k));
    const A = Data.ALGS;

    // ---- what the page says, in order -------------------------------------
    // Blocks: p, h3, goal, list (ol/ul of keys), note (tip | info | warn | danger),
    // alg, demos (pictures with captions), net, table, explorer, patterns, summary.
    const CONTENT = [
        {
            id: 'start', num: 0, blocks: [
                { t: 'p', k: 'tut.s0.p1' },
                { t: 'h3', k: 'tut.s0.pieces' },
                { t: 'p', k: 'tut.s0.piecesP' },
                { t: 'list', keys: ['tut.s0.centres', 'tut.s0.edges', 'tut.s0.corners'] },
                { t: 'demos', items: [['p-centres', 'tut.cap.centres'], ['p-edges', 'tut.cap.edges'], ['p-corners', 'tut.cap.corners']] },
                { t: 'note', kind: 'tip', title: 'tut.tip', k: 'tut.s0.piecesTip' },
                { t: 'h3', k: 'tut.s0.hold' },
                { t: 'p', k: 'tut.s0.holdP' },
                { t: 'hold' },
                { t: 'note', kind: 'info', title: 'tut.s0.namesT', k: 'tut.s0.names' },
                { t: 'h3', k: 'tut.s0.moves' },
                { t: 'p', k: 'tut.s0.movesP' },
                { t: 'explorer', which: 'moves' },
                { t: 'table' },
                { t: 'note', kind: 'tip', title: 'tut.tip', k: 'tut.s0.movesTip' },
                { t: 'h3', k: 'tut.s0.rot' },
                { t: 'p', k: 'tut.s0.rotP' },
                { t: 'explorer', which: 'rot' },
                { t: 'list', keys: ['tut.s0.x', 'tut.s0.y', 'tut.s0.z'] },
                { t: 'note', kind: 'info', title: 'tut.s0.playT', k: 'tut.s0.play' },
            ],
        },
        {
            id: 'daisy', num: 1, blocks: [
                { t: 'goal', k: 'tut.s1.goal' },
                { t: 'demos', items: [['d-goal', 'tut.cap.dGoal']], wide: true },
                { t: 'p', k: 'tut.s1.p1' },
                { t: 'demos', items: [['d-1', 'tut.cap.d1'], ['d-2', 'tut.cap.d2'], ['d-3', 'tut.cap.d3'], ['d-4', 'tut.cap.d4']] },
                { t: 'note', kind: 'warn', title: 'tut.s1.freeT', k: 'tut.s1.free' },
                { t: 'p', k: 'tut.s1.other' },
            ],
        },
        {
            id: 'cross', num: 2, blocks: [
                { t: 'goal', k: 'tut.s2.goal' },
                { t: 'p', k: 'tut.s2.p1' },
                { t: 'list', ordered: true, keys: ['tut.s2.l1', 'tut.s2.l2', 'tut.s2.l3'] },
                { t: 'demos', items: [['c-one', 'tut.cap.cOne'], ['c-all', 'tut.cap.cAll']] },
                { t: 'note', kind: 'tip', title: 'tut.tip', k: 'tut.s2.tip' },
                { t: 'note', kind: 'info', title: 'tut.s2.doneT', k: 'tut.s2.done' },
                { t: 'demos', items: [['c-flip', 'tut.cap.cFlip']], wide: true },
            ],
        },
        {
            id: 'layer1', num: 3, blocks: [
                { t: 'goal', k: 'tut.s3.goal' },
                { t: 'p', k: 'tut.s3.p1' },
                { t: 'alg', alg: A.S },
                { t: 'p', k: 'tut.s3.p2' },
                { t: 'demos', items: [['f-1', 'tut.cap.f1'], ['f-3', 'tut.cap.f3'], ['f-5', 'tut.cap.f5']] },
                { t: 'note', kind: 'tip', title: 'tut.tip', k: 'tut.s3.tip' },
                { t: 'demos', items: [['f-above', 'tut.cap.fAbove'], ['f-stuck', 'tut.cap.fStuck']] },
                { t: 'note', kind: 'info', title: 'tut.s3.stuckT', k: 'tut.s3.stuck' },
                { t: 'demos', items: [['f-goal', 'tut.cap.fGoal']], wide: true },
            ],
        },
        {
            id: 'layer2', num: 4, blocks: [
                { t: 'goal', k: 'tut.s4.goal' },
                { t: 'p', k: 'tut.s4.p1' },
                { t: 'list', ordered: true, keys: ['tut.s4.l1', 'tut.s4.l2', 'tut.s4.l3'] },
                { t: 'demos', items: [['m-right', 'tut.cap.mRight'], ['m-left', 'tut.cap.mLeft']] },
                { t: 'note', kind: 'warn', title: 'tut.s4.yT', k: 'tut.s4.y' },
                { t: 'p', k: 'tut.s4.p2' },
                { t: 'list', ordered: true, keys: ['tut.s4.m1', 'tut.s4.m2', 'tut.s4.m3', 'tut.s4.m4'] },
                { t: 'note', kind: 'info', title: 'tut.s4.wrongT', k: 'tut.s4.wrong' },
                { t: 'demos', items: [['m-flip', 'tut.cap.mFlip'], ['m-goal', 'tut.cap.mGoal']] },
            ],
        },
        {
            id: 'ycross', num: 5, blocks: [
                { t: 'goal', k: 'tut.s5.goal' },
                { t: 'p', k: 'tut.s5.p1' },
                { t: 'patterns' },
                { t: 'p', k: 'tut.s5.p2' },
                { t: 'alg', alg: A.FRURUF },
                { t: 'list', keys: ['tut.s5.line', 'tut.s5.l', 'tut.s5.dot'] },
                { t: 'p', k: 'tut.s5.order' },
                { t: 'demos', items: [['y-dot', 'tut.cap.yDot'], ['y-l', 'tut.cap.yL'], ['y-line', 'tut.cap.yLine']] },
            ],
        },
        {
            id: 'yedges', num: 6, blocks: [
                { t: 'goal', k: 'tut.s6.goal' },
                { t: 'p', k: 'tut.s6.p1' },
                { t: 'alg', alg: A.SUNE_U },
                { t: 'p', k: 'tut.s6.p2' },
                { t: 'list', keys: ['tut.s6.adj', 'tut.s6.opp'] },
                { t: 'demos', items: [['e-adj', 'tut.cap.eAdj'], ['e-opp', 'tut.cap.eOpp']] },
            ],
        },
        {
            id: 'yplace', num: 7, blocks: [
                { t: 'goal', k: 'tut.s7.goal' },
                { t: 'p', k: 'tut.s7.p1' },
                { t: 'alg', alg: A.CORNERS },
                { t: 'p', k: 'tut.s7.p2' },
                { t: 'note', kind: 'tip', title: 'tut.tip', k: 'tut.s7.tip' },
                { t: 'demos', items: [['k-one', 'tut.cap.kOne'], ['k-none', 'tut.cap.kNone']] },
            ],
        },
        {
            id: 'twist', num: 8, blocks: [
                { t: 'goal', k: 'tut.s8.goal' },
                { t: 'p', k: 'tut.s8.p1' },
                { t: 'alg', alg: A.S },
                { t: 'p', k: 'tut.s8.p2' },
                { t: 'demos', items: [['t-flip', 'tut.cap.tFlip'], ['t-right', 'tut.cap.tRight'], ['t-front', 'tut.cap.tFront']] },
                { t: 'p', k: 'tut.s8.p3' },
                { t: 'demos', items: [['t-ex', 'tut.cap.tEx']], wide: true },
                { t: 'note', kind: 'danger', title: 'tut.s8.errT', k: 'tut.s8.err' },
                { t: 'p', k: 'tut.s8.end' },
            ],
        },
        { id: 'summary', num: 9, blocks: [{ t: 'summary' }] },
    ];

    // ---- text ------------------------------------------------------------------
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function chips(alg) {
        return '<span class="tut-alg">' + alg.trim().split(/\s+/).map(m => `<kbd>${esc(m)}</kbd>`).join('') + '</span>';
    }
    /** A translated text: its HTML is ours (i18n.js); {{...}} become move chips. */
    function rich(key) { return T(key).replace(/\{\{([^}]+)\}\}/g, (m, alg) => chips(alg)); }
    /** The same text, plain (for a canvas's accessible name). */
    function plain(html) {
        const d = document.createElement('div');
        d.innerHTML = html.replace(/\{\{([^}]+)\}\}/g, ' $1 ');
        return d.textContent.replace(/\s+/g, ' ').replace(/ ([.,:;])/g, '$1').trim();
    }

    // ---- building ----------------------------------------------------------------
    let built = false, root = null, toc = null;
    const pictures = [];     // { P, cap } for relabelling
    const texts = [];        // [element, key, rich?]

    function el(tag, cls, parent) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (parent) parent.appendChild(e);
        return e;
    }
    function say(e, key) { texts.push([e, key]); e.innerHTML = rich(key); return e; }

    function picture(parent, demoId, capKey) {
        const fig = el('figure', 'tut-fig', parent);
        const P = Cube.create(Data.DEMOS[demoId], { label: '' });
        fig.appendChild(P.root);
        let cap = null;
        if (capKey) { cap = el('figcaption', 'tut-cap', fig); say(cap, capKey); }
        pictures.push({ P, cap: capKey });
        return P;
    }

    function block(parent, b) {
        switch (b.t) {
            case 'p': say(el('p', 'tut-p', parent), b.k); break;
            case 'h3': say(el('h3', 'tut-h3', parent), b.k); break;
            case 'goal': {
                const box = el('div', 'tut-note tut-goal', parent);
                say(el('strong', 'tut-note-title', box), 'tut.goal');
                say(el('p', '', box), b.k);
                break;
            }
            case 'note': {
                const box = el('div', 'tut-note tut-' + b.kind, parent);
                if (b.kind === 'danger' || b.kind === 'warn') box.setAttribute('role', 'note');
                say(el('strong', 'tut-note-title', box), b.title);
                say(el('p', '', box), b.k);
                break;
            }
            case 'list': {
                const list = el(b.ordered ? 'ol' : 'ul', 'tut-list', parent);
                b.keys.forEach(k => say(el('li', '', list), k));
                break;
            }
            case 'alg': {
                const a = el('div', 'tut-bigalg', parent);
                a.innerHTML = chips(b.alg);
                break;
            }
            case 'demos': {
                const grid = el('div', 'tut-demos' + (b.wide ? ' tut-demos-one' : '') + ' tut-demos-' + b.items.length, parent);
                b.items.forEach(([id, cap]) => picture(grid, id, cap));
                break;
            }
            case 'hold': {
                const row = el('div', 'tut-hold', parent);
                picture(row, 'hold', 'tut.cap.hold');
                netFigure(row);
                break;
            }
            case 'table': moveTable(parent); break;
            case 'explorer': explorer(parent, b.which); break;
            case 'patterns': patterns(parent); break;
            case 'summary': summary(parent); break;
        }
    }

    // The faces laid flat: U on top, L F R B in a row, D below.
    function netFigure(parent) {
        const fig = el('figure', 'tut-fig tut-netfig', parent);
        const net = el('div', 'tut-net', fig);
        net.setAttribute('role', 'img');
        net.dataset.labelKey = 'tut.netAria';
        const faces = { U: 'yellow', L: 'red', F: 'green', R: 'orange', B: 'blue', D: 'white' };
        Object.keys(faces).forEach(f => {
            const face = el('div', 'tut-net-face tut-net-' + f, net);
            for (let i = 0; i < 9; i++) {
                const s = el('span', 'tut-st tut-' + faces[f], face);
                if (i === 4) s.textContent = f;
            }
        });
        say(el('figcaption', 'tut-cap', fig), 'tut.cap.net');
        texts.push([net, 'tut.netAria', 'aria']);
        net.setAttribute('aria-label', T('tut.netAria'));
    }

    function moveTable(parent) {
        const wrap = el('div', 'tut-tablewrap', parent);
        const table = el('table', 'tut-table', wrap);
        const head = el('tr', '', el('thead', '', table));
        ['tut.tbl.moves', 'tut.tbl.letter', 'tut.tbl.meaning'].forEach(k => say(el('th', '', head), k));
        const body = el('tbody', '', table);
        'RLUDFB'.split('').forEach(f => {
            const tr = el('tr', '', body);
            el('td', '', tr).innerHTML = chips(`${f} ${f}' ${f}2`);
            say(el('td', '', tr), 'tut.tbl.l' + f);
            say(el('td', '', tr), 'tut.tbl.m' + f);
        });
    }

    // Buttons for every move; each plays from a solved cube held the guide's way.
    function explorer(parent, which) {
        const box = el('div', 'tut-explorer', parent);
        const groups = which === 'moves' ? Data.MOVE_GROUPS : Data.ROTATIONS;
        const fig = el('figure', 'tut-fig', box);
        const P = Cube.create({ setup: 'z2', alg: groups[0][0], focus: 'all' }, { label: '' });
        fig.appendChild(P.root);
        const now = el('figcaption', 'tut-cap tut-explain', fig);
        const pad = el('div', 'tut-pad', box);
        pad.setAttribute('role', 'group');
        texts.push([pad, which === 'moves' ? 'tut.padMoves' : 'tut.padRot', 'aria']);
        pad.setAttribute('aria-label', T(which === 'moves' ? 'tut.padMoves' : 'tut.padRot'));
        const show = m => {
            Cube.setAlg(P, m, 'z2');
            pad.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.move === m ? 'true' : 'false'));
            now.dataset.move = m;
            now.innerHTML = explain(m);
            relabel();
            P.btn.play.click();
        };
        groups.forEach(g => {
            const row = el('div', 'tut-pad-row', pad);
            g.forEach(m => {
                const b = el('button', 'tut-pad-btn', row);
                b.type = 'button';
                b.dataset.move = m;
                b.textContent = m;
                b.setAttribute('aria-pressed', 'false');
                b.addEventListener('click', () => show(m));
            });
        });
        now.dataset.move = groups[0][0];
        now.innerHTML = explain(groups[0][0]);
        explainers.push(now);
        pictures.push({ P, cap: null, explorer: now });
    }
    const explainers = [];
    /** "R' — the right face, a quarter turn anticlockwise." */
    function explainRaw(m) {
        const f = m[0];
        const face = T('tut.face.' + f);
        const how = /2/.test(m) ? T('tut.turn.half') : /'/.test(m) ? T('tut.turn.ccw') : T('tut.turn.cw');
        const tpl = /[xyz]/.test(f) ? T('tut.explainRot') : T('tut.explain');
        return tpl.replace('{move}', `{{${m}}}`).replace('{face}', face).replace('{how}', how);
    }
    function explain(m) { return explainRaw(m).replace(/\{\{([^}]+)\}\}/g, (x, alg) => chips(alg)); }

    // The four top patterns of step 5, seen from above.
    function patterns(parent) {
        const row = el('div', 'tut-patterns', parent);
        const P = { dot: '', l: 'BL', line: 'LR', cross: 'BLRF' };
        Object.keys(P).forEach(id => {
            const fig = el('figure', 'tut-pattern', row);
            const g = el('div', 'tut-top', fig);
            g.setAttribute('aria-hidden', 'true');
            // 3x3 grid, edges B (1), L (3), R (5), F (7); centre (4) always yellow.
            const on = { 1: 'B', 3: 'L', 5: 'R', 7: 'F' };
            for (let i = 0; i < 9; i++) {
                const yellow = i === 4 || (on[i] && P[id].indexOf(on[i]) !== -1);
                el('span', 'tut-st ' + (yellow ? 'tut-yellow' : 'tut-grey'), g);
            }
            say(el('figcaption', 'tut-cap', fig), 'tut.pat.' + id);
        });
    }

    function summary(parent) {
        const list = el('ol', 'tut-summary', parent);
        Data.SUMMARY.forEach((row, i) => {
            const li = el('li', 'tut-sum-row', list);
            const n = el('span', 'tut-sum-num', li);
            n.textContent = row.step;
            const name = el('div', 'tut-sum-name', li);
            say(el('strong', '', name), `tut.sum.${i}`);
            say(el('span', 'tut-sum-sub', name), `tut.sum.${i}.sub`);
            const pic = el('div', 'tut-sum-pic', li);
            const demo = Data.DEMOS[row.demo];      // the case, before its moves
            const P = Cube.create(Object.assign({}, demo, { alg: '' }), { small: true, label: '' });
            pic.appendChild(P.root);
            pictures.push({ P, cap: `tut.sum.${i}` });
            const alg = el('div', 'tut-sum-alg', li);
            alg.innerHTML = row.alg.split(' · ').map(chips).join(' <span class="tut-or">·</span> ');
        });
    }

    function buildToc() {
        toc = document.getElementById('tut-toc');
        if (!toc) return;
        toc.innerHTML = '';
        CONTENT.forEach(s => {
            const a = el('a', 'tut-toc-link', toc);
            a.href = '#tutorial';
            a.dataset.target = 'tut-' + s.id;
            const num = el('span', 'tut-toc-num', a);
            num.textContent = s.num === 0 ? '·' : s.num === 9 ? '✓' : s.num;
            const label = el('span', 'tut-toc-label', a);
            texts.push([label, `tut.toc.${s.id}`]);
            label.innerHTML = rich(`tut.toc.${s.id}`);
            a.addEventListener('click', e => {
                e.preventDefault();
                const target = document.getElementById(a.dataset.target);
                if (target) target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            });
        });
    }

    function build() {
        root = document.getElementById('tut-steps');
        if (!root) return false;
        buildToc();
        CONTENT.forEach(s => {
            const sec = el('section', 'tut-step', root);
            sec.id = 'tut-' + s.id;
            sec.setAttribute('aria-labelledby', 'tut-h-' + s.id);
            const head = el('header', 'tut-step-head', sec);
            if (s.num >= 1 && s.num <= 8) {
                const badge = el('span', 'tut-step-num', head);
                texts.push([badge, 'tut.stepN']);
                badge.dataset.n = s.num;
                badge.textContent = T('tut.stepN').replace('{n}', s.num);
            }
            const h = el('h2', 'tut-h2', head);
            h.id = 'tut-h-' + s.id;
            say(h, `tut.toc.${s.id}`);
            s.blocks.forEach(b => block(sec, b));
        });
        // The way out: practise on the virtual cube.
        const end = el('div', 'tut-end', root);
        say(el('p', 'tut-p', end), 'tut.end');
        const go = el('a', 'btn btn-primary', end);
        go.href = '#vcube';
        texts.push([go, 'tut.endBtn']);
        go.innerHTML = rich('tut.endBtn');
        relabel();
        watchToc();
        built = true;
        return true;
    }

    function relabel() {
        texts.forEach(([e, key, kind]) => {
            if (kind === 'aria') e.setAttribute('aria-label', T(key));
            else if (key === 'tut.stepN') e.textContent = T(key).replace('{n}', e.dataset.n);
            else e.innerHTML = rich(key);
        });
        explainers.forEach(e => { e.innerHTML = explain(e.dataset.move); });
        const byP = new Map(pictures.map(x => [x.P, x]));
        Cube.relabel(P => {
            const x = byP.get(P);
            const cap = x && x.explorer ? plain(explainRaw(x.explorer.dataset.move)) : x && x.cap ? plain(T(x.cap)) : '';
            const alg = P.demo.alg ? ` ${T('tut.ariaMoves')}: ${P.demo.alg}.` : '';
            return `${T('tut.ariaCube')}. ${cap}${alg}`;
        });
    }

    // Mark the step being read in the table of contents.
    function watchToc() {
        if (!toc || !('IntersectionObserver' in window)) return;
        const io = new IntersectionObserver(entries => {
            entries.forEach(e => {
                if (!e.isIntersecting) return;
                toc.querySelectorAll('.tut-toc-link').forEach(a => {
                    const on = a.dataset.target === e.target.id;
                    a.classList.toggle('is-current', on);
                    if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
                });
            });
        }, { rootMargin: '-35% 0px -60% 0px' });
        root.querySelectorAll('.tut-step').forEach(s => io.observe(s));
    }

    function open() { if (!built) build(); }
    function leave() { if (built) Cube.stopAll(); }

    document.addEventListener('app-language-changed', () => { if (built) relabel(); });

    window.Guide = { open, leave, CONTENT, _rich: rich };
})();
