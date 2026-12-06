/* ============================================================
   CubingHQ — Gerar 3D: reading the original video
   ------------------------------------------------------------
   What the page can tell from the video of a solve, on this device,
   without sending it anywhere and without any library:

     the clock   where its display starts and stops: the small patch of
                 the picture that changes on every frame for exactly the
                 solve and is still before and after it (the digits);
     the motion  how much the rest of the picture changes, frame by frame;
     pauses      where that motion drops for a while during the solve;
     the moves   when each move of the reconstruction happens: laid over
                 the motion in order, each taking its share of it, with
                 the borders between steps drawn to the pauses.

   It does not see which face turns: the moves are the reconstruction's.
   Their times are an estimate; the clock's start and stop are measured
   to the frame.

   The video is read by playing it, muted and out of sight, and drawing
   each new frame small and grey (requestVideoFrameCallback, else every
   animation frame): first the whole video, fast, to find the clock; then
   the solve again, slower, every frame or nearly. A device that hands
   out frames too far apart gets the reading again, slower; frames missed
   around the start and the stop are read one by one, by seeking.

   The functions that work on the frames are plain and run in Node too
   (scripts/test_gen3d.js); the reading itself needs a browser.
   ============================================================ */
(function (root) {
    'use strict';

    const BS = 8;              // px: the side of a block of the small frame
    const Q = 4;               // a block's change is kept ×Q in a byte
    const PIXELS = 120000;     // about this many px in the small frame
    const LEAD = 0.8, TAIL = 0.5;   // the pick-up and the stop, in moves' weight (as the core spreads them)
    const LIKE = 0.12;         // how much like a display a run must look to be taken without the typed time
    const HOLD = 0.5;          // s a clock holds its reading after it stops, at least (without the typed time)

    // ---- small grey frames and their blocks -------------------------------
    /** The small frame for a video of vw × vh: about PIXELS, in whole blocks. */
    function frameSize(vw, vh, pixels) {
        const k = Math.min(1, Math.sqrt((pixels || PIXELS) / Math.max(1, vw * vh)));
        const w = Math.max(BS * 4, Math.round(vw * k / BS) * BS);
        const h = Math.max(BS * 4, Math.round(vh * k / BS) * BS);
        return { w, h, bw: w / BS, bh: h / BS };
    }

    /** RGBA → grey (integer luma). */
    function toGrey(rgba, out) {
        for (let i = 0, j = 0, n = out.length; j < n; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
        return out;
    }

    /** How much each block changed between two grey frames: its mean absolute difference ×Q, in a byte. */
    function blockDiff(a, b, w, h, out) {
        const bw = w / BS, bh = h / BS;
        const acc = new Uint32Array(bw);
        for (let by = 0; by < bh; by++) {
            acc.fill(0);
            for (let y = by * BS, ye = y + BS; y < ye; y++) {
                let o = y * w;
                for (let bx = 0; bx < bw; bx++) {
                    let s = 0;
                    for (let x = 0; x < BS; x++, o++) { const d = a[o] - b[o]; s += d < 0 ? -d : d; }
                    acc[bx] += s;
                }
            }
            for (let bx = 0; bx < bw; bx++) {
                const v = Math.round(acc[bx] * Q / (BS * BS));
                out[by * bw + bx] = v > 255 ? 255 : v;
            }
        }
        return out;
    }

    /**
     * Collects frames as they come: for each, its time and how much each
     * block changed since the one before. scan() hands over
     * { w, h, bw, bh, nb, n, times, diff, dup } — dup marks a frame that is
     * an exact copy of the one before (it says nothing either way).
     */
    function recorder(w, h) {
        const bw = w / BS, bh = h / BS, nb = bw * bh;
        let cap = 512, n = 0;
        let times = new Float64Array(cap), diff = new Uint8Array(cap * nb), dup = new Uint8Array(cap);
        const prev = new Uint8Array(w * h);
        return {
            w, h, bw, bh, nb,
            count: () => n,
            push(t, grey) {
                if (!isFinite(t) || (n && !(t > times[n - 1] + 1e-4))) return false;
                if (n === cap) {
                    cap *= 2;
                    const t2 = new Float64Array(cap); t2.set(times); times = t2;
                    const d2 = new Uint8Array(cap * nb); d2.set(diff); diff = d2;
                    const u2 = new Uint8Array(cap); u2.set(dup); dup = u2;
                }
                if (n) {
                    const row = diff.subarray(n * nb, (n + 1) * nb);
                    blockDiff(prev, grey, w, h, row);
                    let any = 0;
                    for (let k = 0; k < nb && !any; k++) any = row[k];
                    dup[n] = any ? 0 : 1;
                }
                prev.set(grey);
                times[n++] = t;
                return true;
            },
            scan: () => ({ w, h, bw, bh, nb, n, times: times.slice(0, n), diff: diff.slice(0, n * nb), dup: dup.slice(0, n) }),
        };
    }

    // ---- small helpers --------------------------------------------------------
    function median(list) {
        if (!list.length) return NaN;
        const s = Array.from(list).sort((a, b) => a - b);
        return s[(s.length - 1) >> 1];
    }
    function quantile(list, q) {
        if (!list.length) return 0;
        const s = Array.from(list).sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
    }
    /** The usual time between frames (s). */
    function frameStep(times) {
        const d = [];
        for (let i = 1; i < times.length; i++) if (times[i] > times[i - 1]) d.push(times[i] - times[i - 1]);
        return d.length ? median(d) : 1 / 30;
    }
    /** The first frame at or after t (times in order). */
    function frameAt(times, t) {
        let lo = 0, hi = times.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < t) lo = mid + 1; else hi = mid; }
        return lo;
    }

    // ---- the clock ------------------------------------------------------------
    /** Each block's level of change when nothing happens in it (a low percentile), and the level above which it is changing. */
    function floors(scan) {
        const { n, nb, diff, dup } = scan;
        const nf = new Float32Array(nb), th = new Float32Array(nb);
        const hist = new Uint32Array(256);
        let frames = 0;
        for (let i = 1; i < n; i++) if (!dup[i]) frames++;
        for (let k = 0; k < nb; k++) {
            hist.fill(0);
            for (let i = 1; i < n; i++) if (!dup[i]) hist[diff[i * nb + k]]++;
            const want = frames * 0.25;
            let c = 0, v = 0;
            for (; v < 255; v++) { c += hist[v]; if (c > want) break; }
            nf[k] = v;
            th[k] = Math.max(1.5 * Q, 3 * v + 0.8 * Q);
        }
        return { nf, th };
    }

    /**
     * Stretches where block k keeps changing: from frame s to frame e, never
     * more than `gap` s without a change, at least `minLen` s long. A frame
     * missing from the reading is no sign of stillness: a change seen right
     * after a hole carries the stretch over it (a hole of up to `hole` s).
     */
    function runsOf(scan, k, th, gap, minLen, hole) {
        const { n, nb, diff, times, dup } = scan;
        const maxHole = hole || Math.max(0.4, gap * 3);
        const out = [];
        let i = 1;
        while (i < n) {
            if (dup[i] || diff[i * nb + k] <= th) { i++; continue; }
            let last = i;
            for (let j = i + 1; j < n; j++) {
                const on = !dup[j] && diff[j * nb + k] > th;
                if (on ? times[j] - times[j - 1] > maxHole : times[j] - times[last] > gap) break;
                if (on) last = j;
            }
            if (times[last] - times[i] >= minLen) {
                let on = 0, all = 0;
                for (let j = i; j <= last; j++) if (!dup[j]) { all++; if (diff[j * nb + k] > th) on++; }
                out.push({ k, s: i, e: last, fill: all ? on / all : 0 });
            }
            i = last + 1;
        }
        return out;
    }

    /** How still block k is between ta and tb (s, both left out): the share of frames without a change (1 when there are none). */
    function stillness(scan, k, th, ta, tb) {
        const { nb, diff, times, dup } = scan;
        let all = 0, off = 0;
        for (let i = Math.max(1, frameAt(times, ta)); i < times.length && times[i] < tb; i++) {
            if (times[i] <= ta || dup[i]) continue;
            all++;
            if (diff[i * nb + k] <= th) off++;
        }
        return all ? off / all : 1;
    }

    /**
     * How still the ring of blocks around a patch stays from frame s to e
     * (the share of still block-frames; 0.5 when there is no ring).
     */
    function isolation(scan, fl, patch, skip, s, e) {
        const { bw, bh, nb, diff, dup } = scan;
        const ring = new Set();
        for (const k of patch) {
            const x = k % bw, y = (k - x) / bw;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
                const X = x + dx, Y = y + dy, nk = Y * bw + X;
                if (X >= 0 && X < bw && Y >= 0 && Y < bh && !skip.has(nk)) ring.add(nk);
            }
        }
        if (!ring.size) return 0.5;
        let all = 0, still = 0;
        for (let i = s; i <= e; i++) {
            if (dup[i]) continue;
            const o = i * nb;
            for (const k of ring) { all++; if (diff[o + k] <= fl.th[k]) still++; }
        }
        return all ? still / all : 0.5;
    }

    /** Groups of neighbouring blocks (a gap of one block allowed), largest first. */
    function patches(blocks, bw) {
        const left = new Set(blocks);
        const out = [];
        while (left.size) {
            const first = left.values().next().value;
            left.delete(first);
            const group = [first], todo = [first];
            while (todo.length) {
                const k = todo.pop();
                const x = k % bw, y = (k - x) / bw;
                for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
                    const nk = (y + dy) * bw + (x + dx);
                    if (x + dx < 0 || x + dx >= bw || !left.has(nk)) continue;
                    left.delete(nk);
                    group.push(nk);
                    todo.push(nk);
                }
            }
            let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
            for (const k of group) {
                const x = k % bw, y = (k - x) / bw;
                x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
            }
            out.push({ blocks: group, box: { x0, y0, x1, y1 } });
        }
        return out.sort((a, b) => b.blocks.length - a.blocks.length);
    }

    /**
     * Where the clock may be running: blocks that change on (nearly) every
     * frame for a while and are still just before and after, grouped by when
     * they start and stop. Best first; those as long as the typed time T (s)
     * before the others.
     * Each: { t0, t1, s, e, dur, blocks, patch, alone, like, fill, score, match, plus2 }.
     */
    function findClocks(scan, fl, opt) {
        const o = opt || {};
        const { nb, bw, times } = scan;
        if (scan.n < 8) return [];
        const step = frameStep(times);
        const gap = Math.max(0.1, step * 2.5);
        const minLen = 0.25;
        const W = 0.5;
        const runs = [];
        for (let k = 0; k < nb; k++) {
            for (const r of runsOf(scan, k, fl.th[k], gap, minLen)) {
                if (r.fill < 0.7) continue;
                r.t0 = times[r.s]; r.t1 = times[r.e];
                r.before = stillness(scan, k, fl.th[k], r.t0 - W, r.t0);
                r.after = stillness(scan, k, fl.th[k], r.t1, r.t1 + W);
                if (r.before < 0.75 || r.after < 0.75) continue;
                runs.push(r);
            }
        }
        // Blocks of one display start and stop together, side by side; each
        // patch of blocks that do is a candidate of its own.
        const tol = Math.max(0.05, step * 1.5 + 0.01);
        runs.sort((a, b) => (b.t1 - b.t0) * b.fill - (a.t1 - a.t0) * a.fill);
        const groups = [];
        for (const r of runs) {
            const g = groups.find(x => Math.abs(x.t0 - r.t0) <= tol && Math.abs(x.t1 - r.t1) <= tol);
            if (g) g.runs.push(r); else groups.push({ t0: r.t0, t1: r.t1, runs: [r] });
        }
        const out = [];
        for (const g of groups) {
            const all = new Set(g.runs.map(r => r.k));
            for (const part of patches([...all], bw)) {
                const set = new Set(part.blocks);
                const pr = g.runs.filter(r => set.has(r.k));
                const s = median(pr.map(r => r.s)), e = median(pr.map(r => r.e));
                const t0 = times[s], t1 = times[e], dur = t1 - t0;
                let fill = 0, still = 0;
                for (const r of pr) { fill += r.fill; still += r.before * r.after; }
                fill /= pr.length; still /= pr.length;
                const nm = part.blocks.length;
                // A clock then holds its reading (until it is reset, or for good);
                // a blinking light or a caption changes again soon.
                const hold = median(pr.map(r => {
                    for (let j = r.e + 1; j < scan.n; j++) if (!scan.dup[j] && scan.diff[j * nb + r.k] > fl.th[r.k]) return times[j] - times[r.e];
                    return Infinity;
                }));
                // Like a display: alone in a still picture (a moving camera moves
                // everything), changing on every frame, a few blocks of digits.
                const alone = isolation(scan, fl, part.blocks, all, s, e);
                const like = Math.pow(alone, 4) * Math.pow(fill, 8) * still * Math.min(1, 12 / nm);
                out.push({
                    t0, t1, s, e, dur, blocks: part.blocks, patch: part, alone, like, fill, hold,
                    score: like * Math.sqrt(Math.min(nm, 12)) * Math.log2(1 + dur / 0.3), step,
                    // Unseen time before its first change and before its last one: how far off dur can be.
                    gs: s >= 1 ? t0 - times[s - 1] : step, ge: e >= 1 ? t1 - times[e - 1] : step,
                });
            }
        }
        out.sort((a, b) => b.score - a.score);
        return rankClocks(out.slice(0, 12), o.T);
    }

    /**
     * Whether a candidate can be as long as `want` (s): it started between
     * its first change and the frame before, and stopped between its last
     * change and the frame before, so its length lies in
     * [dur − ge, dur + gs], give or take a frame for the display's own delay.
     */
    function fits(c, want) {
        const slack = Math.max(0.04, Math.min(0.1, c.step));
        const gs = c.gs === undefined ? c.step : c.gs, ge = c.ge === undefined ? c.step : c.ge;
        return want >= c.dur - ge - slack && want <= c.dur + gs + slack;
    }

    /** Marks the candidates as long as the typed time T (s), or 2 s shorter (a +2), and puts those first. */
    function rankClocks(clocks, T) {
        const t = T > 0 ? T : null;
        for (const c of clocks) {
            c.match = t ? fits(c, t) : null;
            c.plus2 = t ? fits(c, t - 2) : false;
        }
        return clocks.sort((a, b) => (t ? b.match - a.match : 0) || b.score - a.score);
    }

    /**
     * The clock to go by: with the typed time, one as long as it (or 2 s
     * shorter: a +2); without it, the best if it looks like a display.
     * null when none will do (then the solve is guessed from the motion).
     */
    function pickClock(clocks, T) {
        return clockChoices(clocks, T)[0] || null;
    }

    /**
     * The clocks to try in turn, best first, when a closer look may turn
     * one down: the one pickClock takes, then (up to `max` in all) others
     * that would do and look like a display.
     */
    function clockChoices(clocks, T, max) {
        const ok = T > 0
            ? clocks.filter(c => c.match).concat(clocks.filter(c => !c.match && c.plus2 && c.like >= LIKE))
            // Without the time to go by, only what is plainly a clock: like a display, long enough, holding its reading.
            : clocks.filter(c => c.like >= LIKE && c.dur >= 0.35 && !(c.hold < HOLD));
        return ok.filter((c, i) => i === 0 || c.like >= LIKE).slice(0, max || 3);
    }

    /**
     * The clock measured on frames read one by one (`fine`), for a
     * candidate found on the fast reading (its blocks; th: their levels).
     * The clock started between the last frame still showing its old
     * reading and the first new one, and stopped between the last two
     * readings; with the typed time T both ranges narrow.
     * fps: the video's own frame rate, when known (frames missing from the
     * reading are told from it).
     * Returns { start, end, err0, err1, measured, s, e, gapStart, gapEnd } (s, video time) or null.
     */
    function measureClock(fine, th, cand, T, fps) {
        const { times } = fine;
        const step = frameStep(times);
        const frame = fps > 0 ? 1 / fps : step;
        const gap = Math.max(0.1, step * 2.5);
        const lo = cand.t0 - 0.5, hi = cand.t1 + 0.5;
        const found = [];
        for (const k of cand.patch.blocks) {
            let best = null;
            for (const r of runsOf(fine, k, th[k], gap, Math.min(0.2, cand.dur * 0.5))) {
                const a = times[r.s], b = times[r.e];
                const overlap = Math.min(b, hi) - Math.max(a, lo);
                if (overlap <= 0 || r.fill < 0.6) continue;
                if (!best || overlap > best.overlap) best = { r, overlap };
            }
            if (best && best.overlap >= cand.dur * 0.6) found.push(best.r);
        }
        if (!found.length) return null;
        // The digits that change on every frame tell it best (others change less often, or are hands nearby).
        const top = Math.max(...found.map(r => r.fill));
        const use = found.filter(r => r.fill >= top - 0.05);
        const s = median(use.map(r => r.s)), e = median(use.map(r => r.e));
        if (!(s >= 1) || !(e > s)) return null;
        let a0 = times[s - 1], b0 = times[s];
        let a1 = times[e - 1], b1 = times[e];
        const measured = (a1 + b1) / 2 - (a0 + b0) / 2;
        let agrees = null;
        if (T > 0) {
            // The clock shows thousandths; the result keeps hundredths: the time is in [T, T + 0.01).
            // (A frame taken just as the clock starts or stops can show either reading: the ranges are closed.)
            const EPS = 0.002;
            const lo0 = Math.max(a0, a1 - T - 0.01), hi0 = Math.min(b0, b1 - T);
            agrees = lo0 <= hi0 + EPS;
            if (agrees) {
                const m0 = Math.min(lo0, hi0), m1 = Math.max(lo0, hi0);
                a0 = m0; b0 = m1; a1 = m0 + T; b1 = m1 + T + 0.01;
            }
        }
        return {
            start: (a0 + b0) / 2, end: (a1 + b1) / 2, err0: (b0 - a0) / 2, err1: (b1 - a1) / 2,
            measured, agrees, s, e,
            frames: { before: times[s - 1], first: times[s], last: times[e], prevLast: times[e - 1] },
            gapStart: times[s] - times[s - 1] > frame * 1.5, gapEnd: times[e] - times[e - 1] > frame * 1.5,
            fps: 1 / frame,
        };
    }

    /**
     * A reading with frames put in between its frames i − 1 and i: `frames`
     * [{ t, grey }] runs from frame i − 1 to frame i, both read again (so
     * every change in it is between frames read the same way).
     */
    function splice(scan, i, frames) {
        const { w, h, nb } = scan;
        const add = frames.length - 2;
        if (add < 1 || i < 1 || i >= scan.n) return scan;
        const n = scan.n + add;
        const times = new Float64Array(n), diff = new Uint8Array(n * nb), dup = new Uint8Array(n);
        times.set(scan.times.subarray(0, i));
        diff.set(scan.diff.subarray(0, i * nb));
        dup.set(scan.dup.subarray(0, i));
        for (let j = 1; j < frames.length; j++) {
            const at = i + j - 1;
            times[at] = j < frames.length - 1 ? frames[j].t : scan.times[i];
            const row = diff.subarray(at * nb, (at + 1) * nb);
            blockDiff(frames[j - 1].grey, frames[j].grey, w, h, row);
            let any = 0;
            for (let k = 0; k < nb && !any; k++) any = row[k];
            dup[at] = any ? 0 : 1;
        }
        times.set(scan.times.subarray(i + 1), i + add + 1);
        diff.set(scan.diff.subarray((i + 1) * nb), (i + add + 1) * nb);
        dup.set(scan.dup.subarray(i + 1), i + add + 1);
        return Object.assign({}, scan, { n, times, diff, dup });
    }

    // ---- motion ---------------------------------------------------------------
    /** The blocks to leave out of the motion: the clock's, and their neighbours. */
    function clockMask(scan, blocks) {
        const { bw, bh, nb } = scan;
        const mask = new Uint8Array(nb);
        for (const k of blocks || []) {
            const x = k % bw, y = (k - x) / bw;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const X = x + dx, Y = y + dy;
                if (X >= 0 && X < bw && Y >= 0 && Y < bh) mask[Y * bw + X] = 1;
            }
        }
        return mask;
    }

    /**
     * How much the picture moves at each frame, outside `mask`: the change
     * above each block's own noise, averaged over the blocks (grey levels),
     * and the share of blocks that changed.
     */
    function motion(scan, th, mask) {
        const { n, nb, diff, dup } = scan;
        const act = new Float32Array(n), area = new Float32Array(n);
        let used = 0;
        for (let k = 0; k < nb; k++) if (!mask || !mask[k]) used++;
        if (!used) return { act, area };
        for (let i = 1; i < n; i++) {
            if (dup[i]) continue;
            const o = i * nb;
            let e = 0, c = 0;
            for (let k = 0; k < nb; k++) {
                if (mask && mask[k]) continue;
                const v = diff[o + k] - th[k];
                if (v > 0) { e += v; c++; }
            }
            act[i] = e / Q / used;
            area[i] = c / used;
        }
        return { act, area };
    }

    /** A centred moving average over about `win` s. */
    function smooth(times, v, win) {
        const n = v.length, out = new Float32Array(n);
        let a = 0, b = 0, sum = 0;
        for (let i = 0; i < n; i++) {
            while (b < n && times[b] <= times[i] + win / 2) sum += v[b++];
            while (times[a] < times[i] - win / 2) sum -= v[a++];
            out[i] = sum / Math.max(1, b - a);
        }
        return out;
    }

    /**
     * Pauses during the solve: stretches of at least `minDur` s where the
     * motion stays under a small share of its usual level.
     * t: s from the clock's start; T: the solve's length (s).
     * Returns [{ a, b }] (s from the clock's start).
     */
    function findPauses(t, act, T, opt) {
        const o = opt || {};
        const minDur = o.minDur || 0.25;
        const sm = smooth(t, act, 0.1);
        const inside = [];
        for (let i = 0; i < t.length; i++) if (t[i] > 0.1 && t[i] < T - 0.1) inside.push(sm[i]);
        if (inside.length < 4) return [];
        const level = quantile(inside, 0.8);
        if (!(level > 0)) return [];
        const low = level * (o.share || 0.15);
        const out = [];
        let from = null, prev = null;
        for (let i = 0; i < t.length; i++) {
            const quiet = t[i] > 0.05 && t[i] < T - 0.05 && sm[i] <= low;
            if (quiet && from === null) from = prev !== null && sm[prev] <= low ? t[prev] : t[i];
            if (!quiet && from !== null) {
                const b = t[i - 1];
                if (b - from >= minDur) out.push({ a: from, b });
                from = null;
            }
            prev = i;
        }
        if (from !== null && t[t.length - 1] - from >= minDur) out.push({ a: from, b: Math.min(T, t[t.length - 1]) });
        return out;
    }

    // ---- the moves over the motion -----------------------------------------------
    /**
     * When each move starts (ms from the clock's start), laid over the motion:
     * the pick-up, the moves and the stop share the motion by their weights,
     * and a step's border goes to a pause when one lies near where it falls.
     *   weights    [each move's weight] (core: a turn 1, a half turn 1.45, a rotation 1.3, a tip 0.7)
     *   stepFirst  [the index of each step's first move]
     *   t, act     the motion during the solve (s from the clock's start)
     *   T          the solve's length (s)
     *   pauses     [{ a, b }] (s from the clock's start)
     * Returns { times: [ms], borders: [{ step, pause }] }.
     */
    function align(o) {
        const n = o.weights.length;
        const T = o.T;
        if (!n || !(T > 0)) return { times: [], borders: [] };
        const items = [LEAD].concat(o.weights, [TAIL]);
        const W = [0];
        for (const w of items) W.push(W[W.length - 1] + w);
        const total = W[W.length - 1];

        // The motion summed from the clock's start: (time, sum) points.
        const pt = [0], pc = [0];
        let sum = 0;
        for (let i = 0; i < o.t.length; i++) {
            const x = o.t[i];
            if (x <= 0) continue;
            if (x >= T) {
                const prevX = pt[pt.length - 1];
                const k = x > prevX ? (T - prevX) / (x - prevX) : 1;
                sum += o.act[i] * k;
                pt.push(T); pc.push(sum);
                break;
            }
            sum += o.act[i];
            pt.push(x); pc.push(sum);
        }
        if (pt[pt.length - 1] < T) { pt.push(T); pc.push(sum); }
        const C = x => {
            if (x <= 0) return 0;
            if (x >= T) return pc[pc.length - 1];
            const j = frameAt(pt, x);
            const x0 = pt[j - 1], x1 = pt[j];
            return pc[j - 1] + (pc[j] - pc[j - 1]) * (x1 > x0 ? (x - x0) / (x1 - x0) : 1);
        };
        // The latest moment in [A, B] the sum is still at or under `target`: a move starts as the motion for it does.
        const inv = (target, A, B) => {
            let j = Math.max(1, frameAt(pt, A));
            let ans = A;
            for (; j < pt.length && pt[j - 1] < B; j++) {
                const x0 = Math.max(A, pt[j - 1]), x1 = Math.min(B, pt[j]);
                const c0 = C(x0), c1 = C(x1);
                if (c1 <= target + 1e-12) { ans = x1; continue; }
                if (c0 <= target) ans = c1 > c0 ? x0 + (x1 - x0) * (target - c0) / (c1 - c0) : x0;
                break;
            }
            return Math.min(B, Math.max(A, ans));
        };
        const all = C(T);

        // Step borders to pauses: an ordered matching, each pair scored by how
        // near they fall (in shares of the motion) and how long the pause is.
        const borders = (o.stepFirst || []).slice(1).map(f => ({ item: f + 1, at: W[f + 1] / total }));
        const ps = (o.pauses || []).map(p => ({ a: p.a, b: p.b, at: all > 0 ? C((p.a + p.b) / 2) / all : (p.a + p.b) / 2 / T }));
        const m = borders.length, q = ps.length;
        const SPREAD = 0.1;
        const score = (j, p) => {
            const near = 1 - Math.abs(borders[j].at - ps[p].at) / SPREAD;
            return near > 0 ? near * Math.min(1, (ps[p].b - ps[p].a) / 0.5) : 0;
        };
        const best = [];
        for (let j = 0; j <= m; j++) best.push(new Float64Array(q + 1));
        for (let j = 1; j <= m; j++) for (let p = 1; p <= q; p++) {
            const sc = score(j - 1, p - 1);
            best[j][p] = Math.max(best[j - 1][p], best[j][p - 1], sc > 0 ? best[j - 1][p - 1] + sc : -1);
        }
        const pairs = [];
        for (let j = m, p = q; j > 0 && p > 0;) {
            const sc = score(j - 1, p - 1);
            if (sc > 0 && best[j][p] === best[j - 1][p - 1] + sc) { pairs.push({ j: j - 1, p: p - 1 }); j--; p--; }
            else if (best[j][p] === best[j - 1][p]) j--;
            else p--;
        }
        pairs.reverse();

        // Segments between the anchors; in each, the items share its motion.
        const start = new Float64Array(items.length);
        const anchors = [{ item: 0, from: 0 }];
        for (const pr of pairs) anchors.push({ item: borders[pr.j].item, from: ps[pr.p].b, before: ps[pr.p].a });
        anchors.push({ item: items.length, from: T, before: T });
        for (let s = 0; s + 1 < anchors.length; s++) {
            const A = anchors[s].from, B = anchors[s + 1].before;
            const i0 = anchors[s].item, i1 = anchors[s + 1].item;
            const cA = C(A), cB = C(B);
            const wA = W[i0], wB = W[i1];
            for (let i = i0; i < i1; i++) {
                const share = wB > wA ? (W[i] - wA) / (wB - wA) : 0;
                start[i] = cB - cA > 1e-9 ? inv(cA + (cB - cA) * share, A, B) : A + (B - A) * share;
            }
        }
        const times = [];
        let prev = -Infinity;
        for (let i = 1; i <= n; i++) {
            const ms = Math.max(Math.round(start[i] * 1000), prev + 12);
            times.push(ms);
            prev = ms;
        }
        return { times, borders: pairs.map(pr => ({ step: pr.j + 1, pause: pr.p })) };
    }

    /**
     * The solve step by step: each step from its border to the next (a
     * pause before it counts as its own), its moves and turns per second.
     *   steps  [{ label, first, moves, turns }]; times: ms of each move;
     *   pauses, borders: from findPauses / align; T: s.
     */
    function stepTable(steps, times, pauses, borders, T) {
        const at = steps.map((s, j) => {
            if (!j) return { from: 0, pause: 0 };
            const b = (borders || []).find(x => x.step === j);
            if (b) { const p = pauses[b.pause]; return { from: p.a, pause: p.b - p.a }; }
            return { from: (times[s.first] || 0) / 1000, pause: 0 };
        });
        return steps.map((s, j) => {
            const from = at[j].from, to = j + 1 < steps.length ? at[j + 1].from : T;
            const dur = Math.max(0, to - from);
            return { label: s.label, start: from, dur, moves: s.moves, turns: s.turns, tps: dur > 0 ? s.turns / dur : 0, pause: at[j].pause };
        });
    }

    /**
     * Where the solve probably is when no clock is seen: T seconds of motion
     * with stillness just before and after (the hands on the timer).
     * Returns { start, end } (s, video time) or null.
     */
    function guessSolve(times, act, T) {
        if (!(T > 0) || times.length < 8) return null;
        const step = frameStep(times);
        const sm = smooth(times, act, 0.2);
        const level = quantile(Array.from(sm), 0.9);
        if (!(level > 0)) return null;
        const P = new Float64Array(times.length + 1);
        for (let i = 0; i < times.length; i++) P[i + 1] = P[i] + sm[i];
        const mean = (a, b) => {
            const i = frameAt(times, a), j = frameAt(times, b);
            return j > i ? (P[j] - P[i]) / (j - i) : null;
        };
        const last = times[times.length - 1];
        let best = null;
        for (let i = 0; i < times.length; i++) {
            const a = times[i], b = a + T;
            if (b > last + step) break;
            const inside = mean(a, b);
            // Before: the hands on the timer; after: the same, once the stop has settled.
            const around = [mean(a - 0.5, a - 0.05), mean(b + 0.2, b + 0.7)].filter(v => v !== null);
            const still = around.length ? around.reduce((x, y) => x + y, 0) / around.length : 0;
            const sc = (inside - 1.5 * still) / level;
            if (!best || sc > best.sc) best = { sc, start: a, end: b };
        }
        return best && best.sc > 0.05 ? { start: best.start, end: best.end } : null;
    }

    // ---- the whole reading, on frames already read -------------------------------
    /**
     * Everything from the two readings of a video and the solve.
     *   coarse  the fast reading of the whole video (a scan); cfl: floors(coarse)
     *   fine    the solve read frame by frame (a scan), or null
     *   cand    the clock chosen from findClocks(coarse), or null
     *   solve   { T (s or null), weights, kinds, steps: [{ label, first, moves, turns }] }
     *   guess   { start, end } (video s) when no clock was seen
     *   fps     the video's frame rate, when known
     */
    function report(o) {
        const warnings = [];
        const solve = o.solve;
        const T0 = solve.T > 0 ? solve.T : null;
        let clock = null;
        if (o.cand && o.fine) clock = measureClock(o.fine, o.cfl.th, o.cand, T0, o.fps);
        if (o.cand && !clock) clock = { start: o.cand.t0, end: o.cand.t1, err0: 0.1, err1: 0.1, measured: o.cand.dur, agrees: null, coarse: true };
        let start, end, via;
        if (clock) {
            via = 'clock';
            start = clock.start;
            end = T0 && clock.agrees ? start + T0 : clock.end;
            // Different from the typed time beyond what the frames can tell.
            const d = clock.measured - (T0 || 0);
            if (T0 && clock.agrees === false && Math.abs(d) > clock.err0 + clock.err1 + 0.012) {
                warnings.push({ code: Math.abs(d + 2) < clock.err0 + clock.err1 + 0.05 ? 'plus2' : 'clockDiff', measured: clock.measured, typed: T0 });
            }
        } else if (o.guess) {
            via = 'motion';
            start = o.guess.start; end = o.guess.end;
            warnings.push({ code: 'noClock' });
        } else {
            return { ok: false, code: T0 ? 'nothing' : 'noClockNoTime', warnings };
        }
        const T = end - start;
        // Without the time to go by, another candidate might be the clock.
        if (clock && !T0) {
            const n = clockChoices(o.clocks || [], null, 9).length;
            if (n > 1) warnings.push({ code: 'unsure', n });
        }
        if (clock && clock.fps && clock.fps < 24) warnings.push({ code: 'lowFps', fps: Math.round(clock.fps) });
        if (clock && (clock.gapStart || clock.gapEnd)) warnings.push({ code: 'dropped' });

        // The motion during the solve, from the frame-by-frame reading (else the fast one).
        const scan = o.fine || o.coarse;
        // Left out of the motion: the clock, and any other display running with it (an overlay's own
        // clock): one that starts and stops with it, to the frame, its digits changing on every frame.
        // Hands also move all through the solve, but go on after the stop and do not change so evenly.
        const hide = o.cand ? o.cand.blocks.slice() : [];
        if (o.cand) {
            const tol = Math.max(0.05, (o.cand.step || 1 / 30) * 1.5 + 0.01);
            for (const c of o.clocks || []) {
                if (c !== o.cand && c.like >= LIKE && c.fill >= 0.9 && Math.abs(c.t0 - o.cand.t0) <= tol && Math.abs(c.t1 - o.cand.t1) <= tol) hide.push(...c.blocks);
            }
        }
        const mask = clockMask(scan, hide);
        const mo = motion(scan, o.cfl.th, mask);
        const t = [], act = [], area = [];
        for (let i = 1; i < scan.n; i++) {
            const x = scan.times[i] - start;
            // A repeated frame says nothing: the next one's change covers both.
            if (scan.dup[i] || x < -0.6 || x > T + 0.6) continue;
            t.push(x); act.push(mo.act[i]); area.push(mo.area[i]);
        }
        const inside = act.filter((v, i) => t[i] > 0 && t[i] < T);
        const level = quantile(inside, 0.95);
        if (!(level > 0)) warnings.push({ code: 'noMotion' });
        const pauses = level > 0 ? findPauses(t, act, T) : [];
        const al = align({ weights: solve.weights, stepFirst: solve.steps.map(s => s.first), t, act, T, pauses });
        const steps = stepTable(solve.steps, al.times, pauses, al.borders, T);
        const moves = al.times.map((ms, i) => ({ t: ms, kind: solve.kinds[i] }));
        return {
            ok: true, via, warnings,
            start, end, T,
            clock: clock ? Object.assign({}, clock, { box: o.cand.patch.box }) : null,
            chart: { t, act: act.map(v => (level > 0 ? Math.min(1, v / level) : 0)), area },
            pauses, moves, steps, times: al.times, borders: al.borders,
            paused: pauses.reduce((s, p) => s + (p.b - p.a), 0),
        };
    }

    // ---- reading a video in the browser ---------------------------------------------
    function abortError() {
        const e = new Error('aborted');
        e.name = 'AbortError';
        return e;
    }
    function once(el, ok, signal, ms) {
        return new Promise((resolve, reject) => {
            let timer = 0;
            const done = (fn, v) => { clearTimeout(timer); el.removeEventListener(ok, onOk); el.removeEventListener('error', onErr); if (signal) signal.removeEventListener('abort', onAbort); fn(v); };
            const onOk = () => done(resolve);
            const onErr = () => done(reject, new Error('video'));
            const onAbort = () => done(reject, abortError());
            el.addEventListener(ok, onOk);
            el.addEventListener('error', onErr);
            if (signal) signal.addEventListener('abort', onAbort);
            if (ms) timer = setTimeout(() => done(reject, new Error('timeout')), ms);
        });
    }
    async function seek(video, t, signal) {
        if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return;
        const p = once(video, 'seeked', signal, 15000);
        video.currentTime = t;
        await p;
    }

    // ---- the pace of a reading ------------------------------------------------------
    // A page plays a video as fast as it can draw: a slow device, or a busy
    // page, hands out fewer frames, further apart in the video. A reading
    // that comes out too coarse is started again, slower.
    const SCAN_GAP = 0.07;     // s of video between frames, at most, for the fast reading
    const SOLVE_GAP = 2.4;     // frames of the video between frames, at most, for the solve's reading
    const RATES = [4, 3, 2.5, 2, 1.5, 1.25, 1, 0.75, 0.5, 0.35, 0.25];

    /** How far apart the last frames came (s of video): the third quartile of the last `n` gaps. */
    function paceOf(times, n) {
        const gaps = [];
        for (let i = Math.max(1, times.length - n); i < times.length; i++) gaps.push(times[i] - times[i - 1]);
        return gaps.length ? quantile(gaps, 0.75) : 0;
    }

    /** The rate to read at so frames come `want` s apart, when they come `gap` s apart at `rate` (never under `min`); 0 when it cannot go slower. */
    function slower(rate, gap, want, min) {
        if (!(rate > min + 1e-9)) return 0;
        const goal = gap > 0 ? rate * want / gap * 0.9 : rate / 2;
        return Math.max(min, RATES.find(r => r <= goal && r < rate - 1e-9) || min);
    }

    function slowError(gap) {
        const e = new Error('slow');
        e.name = 'Slow';
        e.gap = gap;
        return e;
    }
    /** Frames the browser has decoded so far, or −1. */
    function decoded(video) {
        try {
            const q = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality();
            return q && q.totalVideoFrames >= 0 ? q.totalVideoFrames : -1;
        } catch (e) { return -1; }
    }

    /**
     * Plays the video from `from` to `to` (s) at `rate`, drawing each new
     * frame into `rec`; onTime(t) after each one.
     *   o  { from, to, rate, rec, size, signal, onTime, want, fps }
     * With `want` (s of video), it gives up as soon as the frames come
     * further apart than that (or than 1.5 frames of the video, when
     * frames cannot come closer) and rejects with a 'Slow' error that
     * carries how far apart they came.
     */
    function readSpan(video, o) {
        const { from, to, rate, rec, size, signal, onTime, want } = o;
        return new Promise((resolve, reject) => {
            const canvas = document.createElement('canvas');
            canvas.width = size.w; canvas.height = size.h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            const grey = new Uint8Array(size.w * size.h);
            const rvfc = typeof video.requestVideoFrameCallback === 'function';
            const seen = [];
            // The first few frames after starting come unevenly: the pace is judged after them.
            const SKIP = 4, AFTER = 20;
            let done = false, raf = 0, lastT = -1, lastSeen = Date.now(), watch = 0, d0 = -1;
            const finish = err => {
                if (done) return;
                done = true;
                clearInterval(watch);
                if (raf) cancelAnimationFrame(raf);
                video.removeEventListener('ended', onEnded);
                if (signal) signal.removeEventListener('abort', onAbort);
                video.pause();
                if (err) { reject(err); return; }
                // The video's own frame rate: frames decoded over the time read.
                const d = decoded(video), span = seen.length > SKIP + 1 ? seen[seen.length - 1] - seen[SKIP] : 0;
                resolve({ fps: d0 >= 0 && d > d0 && span > 0.5 ? (d - d0) / span : 0 });
            };
            const tooSlow = () => {
                if (!(want > 0) || seen.length < SKIP + AFTER || seen.length % 4) return 0;
                let least = want;
                if (o.fps > 0) least = Math.max(least, 1.5 / o.fps);
                else if (d0 >= 0) {
                    const d = decoded(video), span = seen[seen.length - 1] - seen[SKIP];
                    if (d > d0 && span > 0.4) least = Math.max(least, 1.5 * span / (d - d0));
                }
                const p = paceOf(seen.slice(Math.max(SKIP, seen.length - 25)), 24);
                return p > least * 1.05 ? p : 0;
            };
            const grab = t => {
                if (t < from - 1e-3 || t <= lastT) return;
                lastT = t;
                lastSeen = Date.now();
                ctx.drawImage(video, 0, 0, size.w, size.h);
                rec.push(t, toGrey(ctx.getImageData(0, 0, size.w, size.h).data, grey));
                seen.push(t);
                if (seen.length === SKIP + 1) d0 = decoded(video);
                if (onTime) onTime(t);
                const slow = tooSlow();
                if (slow) finish(slowError(slow));
            };
            const onFrame = (now, meta) => {
                if (done) return;
                try { grab(meta && typeof meta.mediaTime === 'number' ? meta.mediaTime : video.currentTime); } catch (e) { finish(e); return; }
                if (done) return;
                if (lastT >= to || video.ended) { finish(); return; }
                video.requestVideoFrameCallback(onFrame);
            };
            const onTick = () => {
                if (done) return;
                try { if (video.readyState >= 2) grab(video.currentTime); } catch (e) { finish(e); return; }
                if (done) return;
                if (video.currentTime >= to || video.ended) { finish(); return; }
                raf = requestAnimationFrame(onTick);
            };
            const onEnded = () => finish();
            const onAbort = () => finish(abortError());
            video.addEventListener('ended', onEnded);
            if (signal) signal.addEventListener('abort', onAbort);
            // A video that stops giving frames while the page is in view.
            watch = setInterval(() => {
                if (typeof document !== 'undefined' && document.hidden) { lastSeen = Date.now(); return; }
                if (Date.now() - lastSeen > 12000) finish(new Error('stalled'));
            }, 1000);
            seek(video, Math.max(0, from), signal).then(() => {
                if (done) return;
                video.playbackRate = rate;
                if (rvfc) video.requestVideoFrameCallback(onFrame); else raf = requestAnimationFrame(onTick);
                const p = video.play();
                if (p && p.catch) p.catch(e => finish(e));
            }, finish);
        });
    }

    /**
     * Reads a span as readSpan does, starting again slower each time the
     * frames come too far apart, down to `min`. Resolves with { scan, rate,
     * fps }: the reading, the rate it was read at, the video's frame rate
     * as seen (0 when the browser does not tell).
     */
    async function readPaced(video, o) {
        let rate = o.rate;
        const tried = [];
        for (;;) {
            tried.push(rate);
            const rec = recorder(o.size.w, o.size.h);
            try {
                const got = await readSpan(video, Object.assign({}, o, { rate, rec, want: rate > o.min + 1e-9 ? o.want : 0 }));
                return { scan: rec.scan(), rate, fps: got.fps, tried };
            } catch (e) {
                if (!e || e.name !== 'Slow') throw e;
                rate = slower(rate, e.gap, Math.max(o.want, o.fps > 0 ? 1.5 / o.fps : 0), o.min);
                if (!rate) throw e;
            }
        }
    }

    /** One frame, by seeking: its small grey picture. */
    async function greyAt(video, t, size, signal, ctx) {
        await seek(video, t, signal);
        ctx.drawImage(video, 0, 0, size.w, size.h);
        return toGrey(ctx.getImageData(0, 0, size.w, size.h).data, new Uint8Array(size.w * size.h));
    }

    /**
     * The frames a reading missed between its frames i − 1 and i, read one
     * by one by seeking: the reading with them put in (as it was when none
     * are missing, or too many).
     */
    async function fillIn(video, scan, i, fps, size, signal) {
        if (!(i >= 1 && i < scan.n) || !(fps > 0)) return scan;
        const a = scan.times[i - 1], b = scan.times[i];
        const m = Math.round((b - a) * fps);
        if (m < 2 || m > 120) return scan;
        const canvas = document.createElement('canvas');
        canvas.width = size.w; canvas.height = size.h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        // A quarter of a frame in: the frame shown from that time on, whatever the rounding.
        const frames = [];
        for (let j = 0; j <= m; j++) {
            const t = a + (b - a) * j / m;
            frames.push({ t, grey: await greyAt(video, t + 0.25 / fps, size, signal, ctx) });
        }
        return splice(scan, i, frames);
    }

    /** A part of the frame at t (box in video px), drawn into a new canvas at most maxW × maxH. */
    async function cropAt(video, t, box, maxW, maxH, signal) {
        await seek(video, t, signal);
        const k = Math.min(maxW / box.w, maxH / box.h, 4);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(box.w * k));
        c.height = Math.max(1, Math.round(box.h * k));
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
        return c;
    }

    /** The clock's patch in video px, with a margin. */
    function videoBox(patchBox, size, vw, vh) {
        const sx = vw / size.w, sy = vh / size.h;
        let x = (patchBox.x0 - 1.5) * BS * sx, y = (patchBox.y0 - 1.5) * BS * sy;
        let w = (patchBox.x1 - patchBox.x0 + 4) * BS * sx, h = (patchBox.y1 - patchBox.y0 + 4) * BS * sy;
        // At least a little wide, so the digits around the fast ones show too.
        const minW = Math.min(vw, h * 2.2);
        if (w < minW) { x -= (minW - w) / 2; w = minW; }
        x = Math.max(0, Math.min(vw - w, x)); y = Math.max(0, Math.min(vh - h, y));
        return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.min(w, vw)), h: Math.round(Math.min(h, vh)) };
    }

    /**
     * Reads a video (an object URL) and the solve into a report.
     *   solve   { T, weights, kinds, steps } (see report)
     *   hooks   { signal, onProgress(share 0–1, stage), reuse, pick }
     *           reuse: a previous report's `state` for the same video (the
     *           fast reading is not done again); pick: the index of the
     *           clock to use among its `clocks`, instead of the best one.
     */
    async function readVideo(url, solve, hooks) {
        const h = hooks || {};
        const signal = h.signal;
        const T = solve.T > 0 ? solve.T : null;
        // Readings may start again: the bar only moves forward.
        let shown = 0;
        const progress = (k, stage) => {
            shown = Math.max(shown, Math.max(0, Math.min(1, k)));
            if (h.onProgress) h.onProgress(shown, stage);
        };
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('playsinline', '');
        video.preload = 'auto';
        // In the page but out of sight: some browsers only hand out frames of a video in the document.
        video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
        video.setAttribute('aria-hidden', 'true');
        document.body.appendChild(video);
        try {
            const meta = once(video, 'loadedmetadata', signal, 20000);
            video.src = url;
            await meta;
            if (video.readyState < 2) await once(video, 'loadeddata', signal, 20000);
            const vw = video.videoWidth, vh = video.videoHeight;
            const duration = isFinite(video.duration) ? video.duration : 0;
            if (!vw || !vh || !duration) throw new Error('video');

            let st = h.reuse && h.reuse.url === url && h.reuse.vw === vw && h.reuse.vh === vh ? h.reuse : null;
            const share = st ? 0 : 0.5;
            if (!st) {
                // 1. The whole video, fast: where the clock runs.
                const size = frameSize(vw, vh);
                progress(0, 'scan');
                const r = await readPaced(video, {
                    from: 0, to: duration, rate: duration <= 60 ? 3 : 4, min: 0.5, size, signal, want: SCAN_GAP,
                    onTime: t => progress(share * t / duration, 'scan'),
                });
                const coarse = r.scan;
                const fps = r.fps > 5 && r.fps < 400 ? r.fps : 30;
                const cfl = floors(coarse);
                st = { url, vw, vh, duration, size, coarse, cfl, fps, scanRates: r.tried, clocks: findClocks(coarse, cfl, { T }) };
            } else rankClocks(st.clocks, T);
            const { size, coarse, cfl, fps, clocks } = st;

            // 2. The solve, every frame or nearly (slower for a short solve or a fast video).
            const solveRates = [];
            const readSolve = async (span, lo, hi) => {
                const from = Math.max(0, span[0] - 1.2), to = Math.min(duration, span[1] + 1);
                const r = await readPaced(video, {
                    from, to, rate: fps > 40 || span[1] - span[0] < 4 ? 0.5 : 1, min: 0.25, size, signal, fps, want: SOLVE_GAP / fps,
                    onTime: t => progress(lo + (hi - lo) * (t - from) / Math.max(0.01, to - from), 'solve'),
                });
                solveRates.push(r.tried);
                return r.scan;
            };
            // The frames around the start and the stop, every one: those the reading missed, read by seeking.
            const sharpen = async (f, c) => {
                let m = measureClock(f, cfl.th, c, T, fps);
                for (const edge of ['s', 'e']) {
                    if (!m || !(edge === 's' ? m.gapStart : m.gapEnd)) continue;
                    const f2 = await fillIn(video, f, m[edge], fps, size, signal);
                    const m2 = f2 !== f ? measureClock(f2, cfl.th, c, T, fps) : null;
                    if (m2) { f = f2; m = m2; }
                }
                return { f, m };
            };
            const tries = h.pick >= 0 && clocks[h.pick] ? [clocks[h.pick]] : clockChoices(clocks, T, 3);
            let cand = null, fine = null, first = null;
            for (let j = 0; j < tries.length && !cand; j++) {
                // A closer look can turn a candidate down (another length than the typed time): then the next one.
                const lo = shown, hi = j ? lo + (0.93 - lo) * 0.6 : 0.92;
                const got = await sharpen(await readSolve([tries[j].t0, tries[j].t1], lo, hi), tries[j]);
                if (!first) first = { c: tries[j], f: got.f };
                if (got.m && got.m.agrees !== false) { cand = tries[j]; fine = got.f; }
            }
            if (!cand && first) { cand = first.c; fine = first.f; }
            const guess = cand ? null : guessSolve(coarse.times, motion(coarse, cfl.th, null).act, T);
            if (guess) fine = await readSolve([guess.start, guess.end], shown, 0.92);

            const rep = report({ coarse, cfl, fine, cand, clocks, solve, guess, fps });
            rep.video = { w: vw, h: vh, duration, fps: Math.round(fps * 100) / 100 };
            rep.clocks = clocks.map(c => ({ t0: c.t0, t1: c.t1, dur: c.dur, match: c.match, plus2: c.plus2, like: c.like }));
            rep.picked = cand ? clocks.indexOf(cand) : -1;
            // The rates each reading was tried at (the last one is what it was read at).
            rep.pace = { scan: st.scanRates, solve: solveRates };
            rep.state = st;
            if (rep.ok && rep.clock && cand && rep.clock.frames) {
                // The clock's display just before the start, at the start and at the stop, to see for oneself.
                progress(0.95, 'crops');
                const box = videoBox(cand.patch.box, size, vw, vh);
                const f = rep.clock.frames;
                const half = 0.25 / fps;
                rep.clock.videoBox = box;
                rep.crops = {
                    before: await cropAt(video, f.before + half, box, 240, 120, signal),
                    start: await cropAt(video, f.first + half, box, 240, 120, signal),
                    stop: await cropAt(video, f.last + half, box, 240, 120, signal),
                };
            }
            progress(1, 'done');
            return rep;
        } finally {
            video.pause();
            video.removeAttribute('src');
            try { video.load(); } catch (e) { /* nothing to stop */ }
            video.remove();
        }
    }

    const api = {
        BS, Q, frameSize, toGrey, blockDiff, recorder, floors, runsOf, findClocks, rankClocks, fits, pickClock, clockChoices,
        measureClock, splice, clockMask, motion, smooth, findPauses, align, stepTable, guessSolve, report, frameStep,
        paceOf, slower, SCAN_GAP, SOLVE_GAP, RATES,
        readVideo,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.Gen3DAnalyze = api;
})(typeof self !== 'undefined' ? self : this);
