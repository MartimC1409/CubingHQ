/* ============================================================
   CubingHQ — Trainer: follow the piece
   ------------------------------------------------------------
   One sticker of the top layer lights up and a sequence of moves is
   given; the visitor follows the piece in their head and clicks the
   sticker where it ends (top or side of the top layer). Right
   sticker: correct; right piece, other sticker: right place, wrong
   orientation; else wrong. The next round starts from the answer.

   Moves: random (1–20, optionally always turning the piece) or real
   F2L algorithms (an editable list). The sequence always ends with
   the piece back in the top layer. The logic (makeRound, judge) is
   pure and checked by scripts/test_trainers.js.
   ============================================================ */
(function (root) {
    'use strict';
    const TR = root.TR;
    if (!TR) return;
    const Core = TR.Core;
    const { t, esc } = TR;

    TR.text({
        en: {
            'track.title': 'Follow the piece', 'track.desc': 'A sticker lights up, a few moves are given: where does it end up?',
            'track.mode': 'Moves', 'track.random': 'Random', 'track.f2l': 'F2L algorithms',
            'track.type': 'Piece', 'track.corner': 'Corner', 'track.edge': 'Edge', 'track.any': 'Either',
            'track.len': 'Length', 'track.every': 'The piece turns every move', 'track.timer': 'Time it',
            'track.start': 'Start', 'track.algs': 'F2L algorithms (one per line)',
            'track.ask': 'Click where the lit sticker ends up (top or side of the top layer).',
            'track.ok': 'Right!', 'track.twist': 'Right place, wrong orientation.', 'track.wrong': 'Wrong: it was the marked sticker.',
            'track.score': '{ok} / {n}', 'track.pace': '{s} s per move', 'track.next': 'Next', 'track.idle': 'Press Start.',
        },
        pt: {
            'track.title': 'Seguir a peça', 'track.desc': 'Acende um sticker, são dadas umas jogadas: onde é que ele acaba?',
            'track.mode': 'Jogadas', 'track.random': 'Aleatórias', 'track.f2l': 'Algoritmos de F2L',
            'track.type': 'Peça', 'track.corner': 'Canto', 'track.edge': 'Aresta', 'track.any': 'Qualquer',
            'track.len': 'Comprimento', 'track.every': 'A peça mexe em todas as jogadas', 'track.timer': 'Cronometrar',
            'track.start': 'Começar', 'track.algs': 'Algoritmos de F2L (um por linha)',
            'track.ask': 'Clica onde o sticker aceso acaba (topo ou lado do último layer).',
            'track.ok': 'Certo!', 'track.twist': 'Sítio certo, orientação errada.', 'track.wrong': 'Errado: era o sticker marcado.',
            'track.score': '{ok} / {n}', 'track.pace': '{s} s por jogada', 'track.next': 'Seguinte', 'track.idle': 'Carrega em Começar.',
        },
        es: {
            'track.title': 'Sigue la pieza', 'track.desc': 'Se ilumina un sticker y se dan unos movimientos: ¿dónde acaba?',
            'track.mode': 'Movimientos', 'track.random': 'Aleatorios', 'track.f2l': 'Algoritmos de F2L',
            'track.type': 'Pieza', 'track.corner': 'Esquina', 'track.edge': 'Arista', 'track.any': 'Cualquiera',
            'track.len': 'Longitud', 'track.every': 'La pieza se mueve en cada movimiento', 'track.timer': 'Cronometrar',
            'track.start': 'Empezar', 'track.algs': 'Algoritmos de F2L (uno por línea)',
            'track.ask': 'Haz clic donde acaba el sticker iluminado (arriba o al lado de la última capa).',
            'track.ok': '¡Bien!', 'track.twist': 'Sitio correcto, orientación incorrecta.', 'track.wrong': 'Mal: era el sticker marcado.',
            'track.score': '{ok} / {n}', 'track.pace': '{s} s por movimiento', 'track.next': 'Siguiente', 'track.idle': 'Pulsa Empezar.',
        },
    });

    // Standard F2L insertions (front-right slot), the ones every CFOP solver knows.
    const F2L_DEFAULT = [
        "R U R'", "R U' R'", "U R U' R'", "U' R U R'", "F' U' F", "U' F' U F",
        "R U2 R' U' R U R'", "R U' R' U R U' R'", "U R U2 R' U R U' R'", "U' R U' R' U2 R U' R'",
        "R U R' U' R U R'", "F' U F U' F' U' F",
    ];

    const key = s => s.p.join(',') + '|' + s.n.join(',');
    const onTop = s => s.p[1] === 1;
    const isCorner = s => s.p.filter(v => v !== 0).length === 3;
    const isEdge = s => s.p.filter(v => v !== 0).length === 2;

    /** A cube whose stickers carry an id, to follow one through moves. */
    function tagged() { const st = TR.wcaSolved(); st.forEach((s, i) => { s.id = i; }); return st; }
    const find = (st, id) => st.find(s => s.id === id);

    /**
     * A round: from sticker `fromKey` (top layer), a sequence of moves after
     * which that sticker is on the top layer again. opts: { len, every, algs }.
     */
    function makeRound(fromKey, opts) {
        for (let tries = 0; tries < 2000; tries++) {
            const st = tagged();
            const start = st.find(s => key(s) === fromKey);
            let moves;
            if (opts.algs && opts.algs.length) {
                moves = TR.simplify(TR.pick(['', 'U', 'U2', "U'"]) + ' ' + TR.pick(opts.algs));
            } else if (opts.every) {
                // Build it turn by turn from the faces the piece is on.
                const probe = tagged();
                const id = probe.find(s => key(s) === fromKey).id;
                const seq = [];
                let last = null;
                for (let i = 0; i < (opts.len || 5); i++) {
                    const p = find(probe, id).p;
                    const facesOn = [['R', 0, 1], ['L', 0, -1], ['U', 1, 1], ['D', 1, -1], ['F', 2, 1], ['B', 2, -1]]
                        .filter(([f, a, v]) => p[a] === v && f !== last).map(([f]) => f);
                    const mv = TR.pick(facesOn) + TR.pick(['', "'", '2']);
                    Core.apply(probe, mv);
                    seq.push(mv); last = mv[0];
                }
                moves = seq.join(' ');
            } else {
                moves = TR.randomMoves(opts.len || 5, { faces: 'URFDLB' });
            }
            if (!moves) continue;
            const turns = Core.parse(moves);
            let ok = true;
            for (const [f, q] of turns) {
                const before = key(find(st, start.id));
                Core.apply(st, f + (q === -1 ? "'" : q === 2 ? '2' : ''));
                if (opts.every && key(find(st, start.id)) === before && !opts.algs) { ok = false; break; }
            }
            const end = find(st, start.id);
            if (!ok || !onTop(end)) continue;
            return { moves, from: fromKey, to: key(end) };
        }
        return null;
    }

    /** 'ok' | 'twist' (same piece, other sticker) | 'wrong'. */
    function judge(round, answerKey) {
        if (answerKey === round.to) return 'ok';
        const [pa] = answerKey.split('|'), [pt] = round.to.split('|');
        return pa === pt ? 'twist' : 'wrong';
    }

    /** Top-layer stickers of one kind. */
    function topKeys(type) {
        return TR.wcaSolved().filter(s => onTop(s) && (type === 'corner' ? isCorner(s) : type === 'edge' ? isEdge(s) : !isCentre(s))).map(key);
    }
    const isCentre = s => s.p.filter(v => v !== 0).length === 1;

    // ---- drawing: the top layer from above, every sticker clickable ----------
    function topSvg(lit, marks) {
        const cells = [];
        // top face: x -1..1 → columns, z -1..1 → rows
        for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) cells.push({ k: `${x},1,${z}|0,1,0`, x: 14 + (x + 1) * 31, y: 14 + (z + 1) * 31, w: 30, h: 30 });
        for (let i = -1; i <= 1; i++) {
            cells.push({ k: `${i},1,1|0,0,1`, x: 14 + (i + 1) * 31, y: 108, w: 30, h: 10 });   // front
            cells.push({ k: `${i},1,-1|0,0,-1`, x: 14 + (i + 1) * 31, y: 2, w: 30, h: 10 });   // back
            cells.push({ k: `1,1,${i}|1,0,0`, x: 108, y: 14 + (i + 1) * 31, w: 10, h: 30 });   // right
            cells.push({ k: `-1,1,${i}|-1,0,0`, x: 2, y: 14 + (i + 1) * 31, w: 10, h: 30 });   // left
        }
        const fill = k => (k === lit ? 'var(--vg-a, #35cf90)' : marks && marks[k] ? marks[k] : 'var(--clr-surface, #2a3330)');
        const body = cells.map(c => {
            const centre = c.k === '0,1,0|0,1,0';
            return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3" fill="${fill(c.k)}" stroke="var(--clr-border, #333)"${centre ? '' : ` data-k="${c.k}" style="cursor:pointer"`}/>`;
        }).join('');
        return `<svg class="tr-svg tr-track-svg" viewBox="0 0 120 120" role="img" aria-label="${esc(t('track.ask'))}" style="width:min(300px,80vw);height:auto">${body}</svg>`;
    }

    function mount(el) {
        const prefs = Object.assign({ mode: 'random', type: 'corner', len: 5, every: false, timer: false, algs: F2L_DEFAULT.join('\n') }, TR.load('track', {}));
        const S = { round: null, from: null, answered: null, ok: 0, n: 0, moves: 0, started: 0, running: false };
        const savePrefs = () => TR.save('track', prefs);

        function newRound() {
            const opts = { len: prefs.len, every: prefs.every, algs: prefs.mode === 'f2l' ? prefs.algs.split('\n').map(s => s.trim()).filter(Boolean).filter(a => { try { Core.parse(a); return true; } catch (e) { return false; } }) : null };
            let from = S.from;
            const allowed = topKeys(prefs.type === 'any' ? 'any' : prefs.type);
            if (!from || allowed.indexOf(from) < 0) from = TR.pick(allowed);
            S.round = makeRound(from, opts) || makeRound(TR.pick(allowed), opts);
            S.answered = null;
        }

        function render() {
            const seg = (name, val, opts) => `<div class="tr-seg">${opts.map(([v, k]) => `<button type="button" class="tr-chip" data-set="${name}" data-val="${v}" aria-pressed="${String(val) === v}">${esc(t(k))}</button>`).join('')}</div>`;
            const r = S.round;
            const marks = {};
            if (S.answered) {
                marks[S.answered.key] = S.answered.res === 'ok' ? 'var(--trn-ok)' : S.answered.res === 'twist' ? 'var(--trn-warn)' : 'var(--trn-bad)';
                if (S.answered.res !== 'ok') marks[r.to] = 'var(--trn-ok)';
            }
            const pace = prefs.timer && S.moves ? t('track.pace', { s: ((performance.now() - S.started) / 1000 / S.moves).toFixed(2) }) : '';
            el.innerHTML = `
                <div class="tr-opts">
                    <label class="tr-opt">${esc(t('track.mode'))}${seg('mode', prefs.mode, [['random', 'track.random'], ['f2l', 'track.f2l']])}</label>
                    <label class="tr-opt">${esc(t('track.type'))}${seg('type', prefs.type, [['corner', 'track.corner'], ['edge', 'track.edge'], ['any', 'track.any']])}</label>
                    ${prefs.mode === 'random' ? `<label class="tr-opt">${esc(t('track.len'))}<input type="number" class="form-input" data-num="len" min="1" max="20" value="${prefs.len}"></label>
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="every"${prefs.every ? ' checked' : ''}> ${esc(t('track.every'))}</label>` : ''}
                    <label class="tr-opt tr-check"><input type="checkbox" data-bool="timer"${prefs.timer ? ' checked' : ''}> ${esc(t('track.timer'))}</label>
                </div>
                ${prefs.mode === 'f2l' ? `<details class="tr-panel" style="margin-bottom:12px"><summary>${esc(t('track.algs'))}</summary><textarea class="form-input" data-algs rows="6" style="width:100%;font-family:var(--vg-mono,monospace)">${esc(prefs.algs)}</textarea></details>` : ''}
                <div class="tr-panel tr-center">
                    <p class="tr-score">${esc(t('track.score', { ok: S.ok, n: S.n }))} ${pace ? `<span class="tr-muted">· ${esc(pace)}</span>` : ''}</p>
                    ${r ? `<p class="tr-scramble">${esc(r.moves)}</p>${topSvg(S.answered ? null : r.from, marks)}
                        <p class="${S.answered ? (S.answered.res === 'ok' ? 'tr-ok' : S.answered.res === 'twist' ? 'tr-warn' : 'tr-bad') : 'tr-muted'}">${esc(S.answered ? t('track.' + S.answered.res) : t('track.ask'))}</p>
                        ${S.answered ? `<button type="button" class="btn btn-primary" data-next="1"><kbd>␣</kbd>${esc(t('track.next'))}</button>` : ''}`
                    : `<p class="tr-muted">${esc(t('track.idle'))}</p>`}
                    ${!S.running ? `<button type="button" class="btn btn-primary" data-start="1">${esc(t('track.start'))}</button>` : ''}
                </div>`;
        }

        function start() { S.running = true; S.ok = 0; S.n = 0; S.moves = 0; S.started = performance.now(); S.from = null; newRound(); render(); }
        function answer(k) {
            if (!S.round || S.answered) return;
            const res = judge(S.round, k);
            S.answered = { key: k, res };
            S.n++; if (res === 'ok') S.ok++;
            S.moves += Core.parse(S.round.moves).length;
            S.from = S.round.to;
            render();
            const nb = el.querySelector('[data-next]'); if (nb) nb.focus();
        }
        function next() { newRound(); render(); }

        el.addEventListener('click', e => {
            const k = e.target.closest('[data-k]');
            if (k) { answer(k.getAttribute('data-k')); return; }
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.set) { prefs[b.dataset.set] = b.dataset.val; savePrefs(); if (S.running) newRound(); render(); }
            else if (b.dataset.start) start();
            else if (b.dataset.next) next();
        });
        el.addEventListener('change', e => {
            const x = e.target;
            if (x.dataset.num) prefs[x.dataset.num] = Math.max(1, Math.min(20, parseInt(x.value, 10) || 5));
            else if (x.dataset.bool) prefs[x.dataset.bool] = x.checked;
            else if (x.dataset.algs !== undefined) prefs.algs = x.value;
            else return;
            savePrefs();
            if (S.running && !x.dataset.algs) newRound();
            render();
        });
        const onKey = e => {
            if (!TR.visible(el) || e.target.closest('input, textarea, select')) return;
            if (e.key === ' ' && S.answered) { e.preventDefault(); next(); }
        };
        document.addEventListener('keydown', onKey);
        render();
        return { leave() { document.removeEventListener('keydown', onKey); } };
    }

    TR.register({ id: 'track', cat: 'vision', title: 'track.title', desc: 'track.desc', mount });
    TR.track = { makeRound, judge, topKeys, F2L_DEFAULT };
})(typeof window !== 'undefined' ? window : globalThis);
