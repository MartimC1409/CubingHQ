/* ============================================================
   What changed between two versions of a file, line by line
   ------------------------------------------------------------
   Myers' shortest edit, on what is left after taking the equal start and
   end away. A file rewritten from top to bottom is shown as such instead
   of being compared for ever.
   ============================================================ */
'use strict';

const CONTEXT = 3;
const MAX_EDITS = 2000;
const MAX_LINES = 3000;
const MAX_WIDTH = 600;

/** The lines, each with its own ending, so a changed ending is a change. */
const linesOf = (text) => (text ? text.match(/[^\n]*\n|[^\n]+$/g) : []);

/** [[kind, line], …] with ' ', '-' or '+', for what is left in the middle. */
function edits(a, b) {
    const whole = () => [...a.map(line => ['-', line]), ...b.map(line => ['+', line])];
    if (!a.length || !b.length) return whole();
    const most = Math.min(a.length + b.length, MAX_EDITS);
    let row = new Int32Array(2 * most + 3);
    const middle = most + 1, rows = [];
    for (let d = 0; d <= most; d++) {
        rows.push(row.slice(middle - d - 1, middle + d + 2));
        for (let k = -d; k <= d; k += 2) {
            let x = k === -d || (k !== d && row[middle + k - 1] < row[middle + k + 1]) ? row[middle + k + 1] : row[middle + k - 1] + 1;
            while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
            row[middle + k] = x;
            if (x >= a.length && x - k >= b.length) return walk(a, b, rows, d);
        }
    }
    return whole();
}
function walk(a, b, rows, d) {
    const out = [];
    let x = a.length, y = b.length;
    for (; d > 0; d--) {
        const row = rows[d], at = (k) => row[k + d + 1], k = x - y;
        const from = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
        const px = at(from), py = px - from;
        while (x > px && y > py) { out.push([' ', a[--x]]); y--; }
        out.push(x === px ? ['+', b[--y]] : ['-', a[--x]]);
    }
    while (x > 0) out.push([' ', a[--x]]);
    return out.reverse();
}

/**
 * What turns a into b, as pieces of a and what takes their place.
 * An addition is as far down as it can be, so that the same place has one
 * name only.
 * @param a, b  lines
 * @returns [{ from, to, lines }], in order and with something equal between any two
 */
function changes(a, b) {
    let start = 0, end = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
    const out = [];
    let at = start, piece = null;
    for (const [kind, line] of edits(a.slice(start, a.length - end), b.slice(start, b.length - end))) {
        if (kind === ' ') { piece = null; at++; continue; }
        if (!piece) out.push(piece = { from: at, to: at, lines: [] });
        if (kind === '-') piece.to = ++at; else piece.lines.push(line);
    }
    out.forEach((p, i) => {
        const wall = i + 1 < out.length ? out[i + 1].from - 1 : a.length;
        while (p.from === p.to && p.to < wall && p.lines[0] === a[p.to]) { p.lines.push(p.lines.shift()); p.from = ++p.to; }
    });
    return out;
}

const VERSION = /\?v=[0-9a-f]+/g;

/**
 * @returns {added, removed, hunks: [{a, b, lines}], cut, versionsOnly}
 *          `a` and `b` are the first line's number before and after, and
 *          each line starts with ' ', '-' or '+'
 */
function diff(before, after) {
    const a = linesOf(before), b = linesOf(after);
    let start = 0, end = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
    const all = [
        ...a.slice(Math.max(0, start - CONTEXT), start).map(line => [' ', line]),
        ...edits(a.slice(start, a.length - end), b.slice(start, b.length - end)),
        ...a.slice(a.length - end, a.length - end + CONTEXT).map(line => [' ', line]),
    ];
    const near = new Uint8Array(all.length);
    all.forEach(([kind], i) => { if (kind !== ' ') near.fill(1, Math.max(0, i - CONTEXT), i + CONTEXT + 1); });

    const hunks = [];
    let left = Math.max(0, start - CONTEXT) + 1, right = left, added = 0, removed = 0, shown = 0, cut = false, hunk = null;
    all.forEach(([kind, line], i) => {
        if (!near[i]) hunk = null;
        else if (shown >= MAX_LINES) cut = true;
        else {
            if (!hunk) hunks.push(hunk = { a: left, b: right, lines: [] });
            const text = line.replace(/\r?\n$/, '');
            if (text.length > MAX_WIDTH) cut = true;
            hunk.lines.push(kind + text.slice(0, MAX_WIDTH));
            shown++;
        }
        if (kind !== '+') left++;
        if (kind !== '-') right++;
        if (kind === '+') added++;
        if (kind === '-') removed++;
    });
    return { added, removed, hunks, cut, versionsOnly: before.replace(VERSION, '') === after.replace(VERSION, '') };
}

/** The lines the new version has and the old one did not, for looking for what should not be there. */
function newLines(before, after) {
    const had = new Set(linesOf(before));
    return linesOf(after).filter(line => !had.has(line)).join('');
}

module.exports = { diff, newLines, changes, linesOf };
