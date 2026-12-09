/* ============================================================
   CubingHQ — the times of free play on the virtual cube
   ------------------------------------------------------------
   Every solve finished in free play (vcube-replay.js times it) is
   kept, newest last, with its scramble and its timed moves, so its
   analysis can be opened again later. Shown as on the timer: the
   current ao5 and ao12, the best single and the mean, the best ao5
   and ao12, and the list with the ao5 and ao12 at each solve. A time
   can be deleted, or all of them.

   The averages are the timer's own (cube-stats.js: the WCA rule,
   best and worst left out). Everything stays in this browser's
   localStorage, like the timer's sessions. Nothing is sent anywhere.

   On a wide screen the list sits beside the cube; on a phone a line
   under the clock gives the ao5 and ao12 and opens the list over the
   cube.

   Exposes window.VCubeTimes (and module.exports for the tests).
   ============================================================ */
(function (root) {
    'use strict';

    const Stats = (typeof module !== 'undefined' && module.exports)
        ? require('./cube-stats.js')
        : root.CubeStats;

    const STORAGE_KEY = 'cubinghq_vcube_times_v1';
    const MAX_SOLVES = 1000;     // the oldest go first beyond this
    const MAX_LOGS = 200;        // ...and only the newest keep their moves
    const MAX_MS = 60 * 60 * 1000;

    function memoryStorage() {
        const m = new Map();
        return {
            getItem: k => (m.has(k) ? m.get(k) : null),
            setItem: (k, v) => { m.set(k, String(v)); },
            removeItem: k => { m.delete(k); },
        };
    }

    // A solve as it is kept. Anything that is not one is left out.
    function clean(s) {
        if (!s || typeof s !== 'object') return null;
        const time = Math.round(Number(s.time));
        if (!isFinite(time) || time <= 0 || time > MAX_MS) return null;
        const out = {
            id: String(s.id || ''),
            time,
            at: Number(s.at) || 0,
            scramble: typeof s.scramble === 'string' ? s.scramble.slice(0, 300) : '',
            moves: Math.max(0, Math.round(Number(s.moves) || 0)),
        };
        if (!out.id) return null;
        if (Array.isArray(s.log) && s.log.length && s.log.length <= 2000) {
            const log = s.log
                .filter(x => x && typeof x.move === 'string' && isFinite(Number(x.ms)))
                .map(x => ({ move: x.move.slice(0, 8), ms: Math.max(0, Math.round(Number(x.ms))) }));
            if (log.length === s.log.length) out.log = log;
        }
        if (isFinite(Number(s.inspectionMs)) && Number(s.inspectionMs) >= 0) out.inspectionMs = Math.round(Number(s.inspectionMs));
        if (s.penalty === '+2' || s.penalty === 'DNF') out.penalty = s.penalty;
        if (Number(s.editedAt) > 0) out.editedAt = Number(s.editedAt);
        return out;
    }
    const PENALTIES = ['', '+2', 'DNF'];
    const MAX_TOMBSTONES = 2000;

    /** The store: the list in the given storage (localStorage by default). */
    function createStore(storage) {
        let store = storage;
        if (!store) {
            try { store = root.localStorage; store.getItem(STORAGE_KEY); } catch (e) { store = null; }
        }
        if (!store) store = memoryStorage();
        let list = null;
        // What was deleted, for the account sync (sync.js): the ids of
        // deleted solves, and when everything was last deleted.
        let deleted = [];
        let clearedAt = 0;
        let seq = 0;

        function load() {
            if (list) return list;
            let raw = null;
            try { raw = JSON.parse(store.getItem(STORAGE_KEY) || 'null'); } catch (e) { raw = null; }
            const arr = raw && Array.isArray(raw.solves) ? raw.solves : [];
            list = arr.map(clean).filter(Boolean);
            deleted = raw && Array.isArray(raw.deleted) ? raw.deleted.filter(x => typeof x === 'string').slice(-MAX_TOMBSTONES) : [];
            clearedAt = raw && Number(raw.clearedAt) > 0 ? Number(raw.clearedAt) : 0;
            return list;
        }
        function write() {
            store.setItem(STORAGE_KEY, JSON.stringify({ v: 1, solves: list, deleted, clearedAt }));
        }
        function save() {
            // Older solves give up their moves first, then their place.
            if (list.length > MAX_SOLVES) list.splice(0, list.length - MAX_SOLVES);
            for (let i = 0; i < list.length - MAX_LOGS; i++) delete list[i].log;
            if (deleted.length > MAX_TOMBSTONES) deleted = deleted.slice(-MAX_TOMBSTONES);
            try { write(); }
            catch (e) {
                // Full: keep the times, drop the moves, try once more.
                list.forEach(s => { delete s.log; });
                try { write(); } catch (e2) { /* nothing more to drop */ }
            }
            if (typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                root.dispatchEvent(new CustomEvent('vcube-times-changed'));
            }
        }

        return {
            /** Oldest first. */
            list() { return load().slice(); },
            /** A finished solve ({ totalMs, scramble, log, inspectionMs }) → the record kept, or null. */
            add(solve, now) {
                load();
                const at = now || Date.now();
                const log = solve && Array.isArray(solve.log) ? solve.log : [];
                const rec = clean({
                    id: `${at.toString(36)}-${(seq++).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
                    time: solve && solve.totalMs,
                    at,
                    scramble: solve && solve.scramble,
                    moves: log.filter(x => x && !/^[xyz]/.test(x.move)).length,
                    log,
                    inspectionMs: solve && solve.inspectionMs,
                });
                if (!rec) return null;
                list.push(rec);
                save();
                return rec;
            },
            remove(id) {
                load();
                const i = list.findIndex(s => s.id === id);
                if (i < 0) return false;
                list.splice(i, 1);
                deleted.push(id);
                save();
                return true;
            },
            /** OK, +2 or DNF. */
            setPenalty(id, penalty) {
                load();
                const s = list.find(x => x.id === id);
                if (!s || !PENALTIES.includes(penalty)) return false;
                if (penalty) s.penalty = penalty; else delete s.penalty;
                s.editedAt = Date.now();
                save();
                return true;
            },
            clear(now) {
                load();
                list = [];
                deleted = [];
                clearedAt = now || Date.now();
                save();
            },
            get(id) { return load().find(s => s.id === id) || null; },
            /** Everything, for the sync. */
            snapshot() { load(); return { solves: list.map(x => Object.assign({}, x)), deleted: deleted.slice(), clearedAt }; },
            /** Put back what the sync merged. */
            replace(data) {
                list = (data.solves || []).map(clean).filter(Boolean).sort((a, b) => a.at - b.at);
                deleted = (data.deleted || []).filter(x => typeof x === 'string');
                clearedAt = Number(data.clearedAt) || 0;
                save();
            },
        };
    }

    // ---- the numbers, as the timer computes them -------------------------
    // Penalties as the timer has them: +2 adds two seconds, a DNF is out
    // of the best single and the mean, and an average with more DNFs
    // than it leaves out is a DNF.
    const asSolves = list => list.map(s => ({ time: s.time, penalty: s.penalty || '' }));
    /** What a solve counts for: ms, Infinity for a DNF. */
    const effective = s => (s.penalty === 'DNF' ? Infinity : s.time + (s.penalty === '+2' ? 2000 : 0));

    /**
     * ao5, ao12, best, mean, best ao5 and ao12, count: ms, null when there
     * are not enough solves, Infinity for a DNF average.
     */
    function summary(list) {
        const solves = asSolves(list);
        const n = solves.length;
        const num = v => (v === null || v === undefined || Number.isNaN(v) ? null : v);
        const best = Stats.getBestSingle(solves);
        return {
            count: n,
            ao5: num(Stats.getAverage(solves, 5)),
            ao12: num(Stats.getAverage(solves, 12)),
            best: best === null || !isFinite(best) ? null : best,
            mean: num(Stats.getMean(solves)),
            bestAo5: num(Stats.getBestAverage(solves, 5)),
            bestAo12: num(Stats.getBestAverage(solves, 12)),
        };
    }

    /** For each solve (oldest first), the ao5 and ao12 ending on it. */
    function rolling(list) {
        const solves = asSolves(list);
        const out = [];
        for (let i = 0; i < solves.length; i++) {
            const upTo = solves.slice(Math.max(0, i - 11), i + 1);
            out.push({ ao5: Stats.getAverage(upTo, 5), ao12: Stats.getAverage(upTo, 12) });
        }
        return out;
    }

    /** A single, as the clock shows it: cut to the hundredth. */
    function fmtSingle(ms) {
        if (ms === null || ms === undefined) return '—';
        if (ms === Infinity) return 'DNF';
        const cs = Math.floor(Math.max(0, ms) / 10);
        return clockCs(cs);
    }
    /** A solve with its penalty: "9.12", "11.12+" (a +2), "DNF". */
    function fmtSolve(s) {
        if (s.penalty === 'DNF') return 'DNF';
        return fmtSingle(effective(s)) + (s.penalty === '+2' ? '+' : '');
    }
    /** An average: rounded to the hundredth, as the WCA does. */
    function fmtAvg(ms) {
        if (ms === null || ms === undefined) return '—';
        if (ms === Infinity) return 'DNF';
        return clockCs(Math.round(Math.max(0, ms) / 10));
    }
    function clockCs(cs) {
        const s = Math.floor(cs / 100);
        const c = String(cs % 100).padStart(2, '0');
        return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${c}` : `${s}.${c}`;
    }

    const api = { STORAGE_KEY, MAX_SOLVES, MAX_LOGS, PENALTIES, createStore, summary, rolling, effective, fmtSingle, fmtSolve, fmtAvg };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    // ======================================================================
    // The page
    // ======================================================================
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined ? o[k] : m));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);

    const store = createStore();
    let open = false;           // the list over the cube, on a phone
    let fresh = '';             // the id of the solve just added, for a moment

    const countText = n => (n === 1 ? T('vs.countOne', '1 solve') : fill(T('vs.count', '{n} solves'), { n }));

    function render() {
        const panel = $('vs-panel');
        const strip = $('vs-strip');
        if (!panel || !strip) return;
        const list = store.list();
        const s = summary(list);
        const roll = rolling(list);

        // The line under the clock (phones).
        strip.hidden = !s.count;
        strip.innerHTML = s.count
            ? `<span class="vs-strip-stat"><i>ao5</i> <b>${fmtAvg(s.ao5)}</b></span>`
              + `<span class="vs-strip-stat"><i>ao12</i> <b>${fmtAvg(s.ao12)}</b></span>`
              + `<button type="button" class="vs-strip-btn" id="vs-toggle" aria-controls="vs-panel" aria-expanded="${open}">${esc(fill(T('vs.show', 'Times ({n})'), { n: s.count }))}</button>`
            : '';

        // The panel: the numbers, then the list, newest first.
        const cell = (label, v, best) => `<div${best ? ' class="vs-best"' : ''}><dt>${esc(label)}</dt><dd>${v}</dd></div>`;
        let h = `<div class="vs-head">
                <h2 class="vs-title" id="vs-title">${esc(T('vs.title', 'Times'))}</h2>
                <span class="vs-count">${esc(countText(s.count))}</span>
                <button type="button" class="vcube-keys-close vs-close" data-vs="close" aria-label="${esc(T('aria.close', 'Close'))}">&times;</button>
            </div>
            <dl class="vc-times vs-stats">
                ${cell('ao5', fmtAvg(s.ao5))}${cell('ao12', fmtAvg(s.ao12))}${cell(T('vs.best', 'Best'), fmtSingle(s.best), true)}
                ${cell(T('vs.bestAo5', 'Best ao5'), fmtAvg(s.bestAo5), true)}${cell(T('vs.bestAo12', 'Best ao12'), fmtAvg(s.bestAo12), true)}${cell(T('vs.mean', 'Mean'), fmtAvg(s.mean))}
            </dl>`;
        if (!s.count) {
            h += `<p class="vs-empty">${esc(T('vs.empty', 'Scramble and solve: each time is kept here, with your ao5 and ao12.'))}</p>`;
        } else {
            h += `<div class="vs-table-wrap"><table class="vs-table">
                <caption class="cs-sr">${esc(T('vs.listAria', 'Your times, newest first'))}</caption>
                <thead><tr><th scope="col">#</th><th scope="col">${esc(T('vs.time', 'Time'))}</th><th scope="col">ao5</th><th scope="col">ao12</th><th scope="col"><span class="cs-sr">${esc(T('vs.actions', 'Actions'))}</span></th></tr></thead><tbody>`;
            for (let i = list.length - 1; i >= 0; i--) {
                const x = list[i];
                const t = fmtSolve(x);
                const isBest = s.best !== null && effective(x) === s.best;
                const pen = x.penalty || 'OK';
                const timeCell = x.log
                    ? `<button type="button" class="vs-time" data-vs-open="${esc(x.id)}" title="${esc(fill(T('vs.open', 'See the analysis of {t}'), { t }))}">${t}</button>`
                    : `<span class="vs-time vs-time-plain">${t}</span>`;
                h += `<tr${x.id === fresh ? ' class="vs-fresh"' : ''}${isBest ? ' data-best="1"' : ''}>
                    <td class="vs-n">${i + 1}</td>
                    <td>${timeCell}</td>
                    <td class="vs-ao">${fmtAvg(roll[i].ao5)}</td>
                    <td class="vs-ao">${fmtAvg(roll[i].ao12)}</td>
                    <td class="vs-act"><button type="button" class="vs-pen" data-vs-pen="${esc(x.id)}" data-pen="${esc(pen)}" aria-label="${esc(fill(T('vs.penalty', 'Penalty of {t}: {p}. Change it'), { t, p: pen }))}" title="${esc(T('vs.penaltyTip', 'OK → +2 → DNF'))}">${esc(pen)}</button><button type="button" class="vs-del" data-vs-del="${esc(x.id)}" aria-label="${esc(fill(T('vs.delete', 'Delete {t}'), { t }))}" title="${esc(fill(T('vs.delete', 'Delete {t}'), { t }))}">&times;</button></td>
                </tr>`;
            }
            h += '</tbody></table></div>';
        }
        h += `<div class="vs-foot">
                <span class="vs-local">${esc(root.ChqSync && root.ChqSync.signedIn() ? T('vs.account', 'Kept on this device and on your account.') : T('vs.local', 'Kept on this device.'))}</span>
                ${s.count ? `<button type="button" class="btn btn-secondary vs-clear" data-vs="clear">${esc(T('vs.clear', 'Delete all'))}</button>` : ''}
            </div>`;
        panel.innerHTML = h;
        panel.classList.toggle('is-open', open);
        // Over the whole view on a phone, it is a dialog while it is open.
        if (open) { panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); }
        else { panel.removeAttribute('role'); panel.removeAttribute('aria-modal'); }
        const view = $('vcube-view');
        if (view) view.classList.toggle('vs-open', open);
    }

    function setOpen(on) {
        open = !!on;
        render();
        if (open) {
            const c = document.querySelector('#vs-panel .vs-close');
            if (c) c.focus({ preventScroll: true });
        } else {
            const t = $('vs-toggle');
            if (t) t.focus({ preventScroll: true });
        }
    }

    function onDone(e) {
        const solve = e.detail;
        if (!solve) return;
        const rec = store.add(solve);
        if (!rec) return;
        fresh = rec.id;
        render();
        setTimeout(() => { if (fresh === rec.id) { fresh = ''; const row = document.querySelector('#vs-panel tr.vs-fresh'); if (row) row.classList.remove('vs-fresh'); } }, 1600);
    }

    function onClick(e) {
        const del = e.target.closest('[data-vs-del]');
        if (del) {
            // Focus goes to the next row's delete button (or the panel's
            // close), so deleting several in a row stays on the keyboard.
            const row = del.closest('tr');
            const next = row && (row.nextElementSibling || row.previousElementSibling);
            const nextId = next && next.querySelector('[data-vs-del]') ? next.querySelector('[data-vs-del]').dataset.vsDel : '';
            store.remove(del.dataset.vsDel);
            render();
            const f = (nextId && document.querySelector(`#vs-panel [data-vs-del="${CSS.escape(nextId)}"]`)) || document.querySelector('#vs-panel .vs-close');
            if (f && f.offsetParent) f.focus({ preventScroll: true });
            return;
        }
        const pb = e.target.closest('[data-vs-pen]');
        if (pb) {
            const cur = store.get(pb.dataset.vsPen);
            if (!cur) return;
            const next = { '': '+2', '+2': 'DNF', 'DNF': '' }[cur.penalty || ''];
            store.setPenalty(cur.id, next);
            render();
            const again = document.querySelector(`#vs-panel [data-vs-pen="${CSS.escape(cur.id)}"]`);
            if (again) again.focus({ preventScroll: true });
            return;
        }
        const op = e.target.closest('[data-vs-open]');
        if (op) {
            const s = store.get(op.dataset.vsOpen);
            if (s && s.log && root.VCubeReplay) {
                open = false;
                render();
                root.VCubeReplay.open({ scramble: s.scramble, log: s.log, totalMs: s.time, inspectionMs: s.inspectionMs }, {});
            }
            return;
        }
        if (e.target.closest('#vs-toggle')) { setOpen(!open); return; }
        const b = e.target.closest('[data-vs]');
        if (!b) return;
        if (b.dataset.vs === 'close') setOpen(false);
        else if (b.dataset.vs === 'clear') {
            const n = store.list().length;
            if (n && root.confirm(fill(T('vs.confirmClear', 'Delete all {n} times? This cannot be undone.'), { n }))) {
                store.clear();
                open = false;
                render();
            }
        }
    }

    document.addEventListener('vcube-solve-done', onDone);
    // The account sync (sync.js) merged times from another device.
    root.addEventListener('vcube-times-synced', render);
    root.addEventListener('chq-sync-status', render);
    document.addEventListener('vcube-mode', () => { if (open) { open = false; render(); } });
    document.addEventListener('app-language-changed', render);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && open && !e.defaultPrevented) { e.preventDefault(); setOpen(false); }
    });
    document.addEventListener('DOMContentLoaded', () => {
        const view = $('vcube-view');
        if (!view) return;
        view.addEventListener('click', onClick);
        render();
    });

    root.VCubeTimes = Object.assign({}, api, { store, render, isOpen: () => open });
})(typeof self !== 'undefined' ? self : this);
