/* ============================================================
   Admin panel — two changes to the site, put together
   ------------------------------------------------------------
   Agents that work at the same time each start from the site as it was.
   When the first change goes in, the second no longer fits: almost never
   because of what it does, but because every change here also touches the
   same few lines — the ?v= of the pages, the top of the CHANGELOG, the
   list of tests. Git calls that a conflict and stops.

   This is a three-way merge that knows those lines. The rest it treats as
   git does: what only one side changed is taken, and what both changed in
   the same place is a clash, which is for an agent to do again and never
   for this to guess at.

   Nothing here talks to GitHub: it is given the three trees and a way to
   read a file.
   ============================================================ */
'use strict';

const vm = require('vm');
const { changes, linesOf } = require('./diff.js');
const { REF, stampOf, assetOf, isPage } = require('../../_lib/stamps.js');

const blank = (line) => !line.trim();
const FILE_MODES = ['100644', '100755'];

/* ---- the same place in the same file ------------------------------------ */

/**
 * Lines of `ours` and `theirs` put together over `base`.
 * @param settle  ({ base, ours, theirs }) => lines, for a place both changed; null when it cannot
 * @returns { lines, clash }  `clash`: there was one, settled or not; `lines` is null when it was not
 */
function merge(base, ours, theirs, settle = () => null) {
    const a = changes(base, ours), b = changes(base, theirs), out = [];
    let at = 0, i = 0, j = 0, clash = false;
    while (i < a.length || j < b.length) {
        const from = Math.min(i < a.length ? a[i].from : Infinity, j < b.length ? b[j].from : Infinity);
        const mine = [], other = [];
        let to = from;
        // What overlaps or touches is one place.
        for (let more = true; more;) {
            more = false;
            while (i < a.length && a[i].from <= to) { to = Math.max(to, a[i].to); mine.push(a[i++]); more = true; }
            while (j < b.length && b[j].from <= to) { to = Math.max(to, b[j].to); other.push(b[j++]); more = true; }
        }
        out.push(...base.slice(at, from));
        at = to;
        const side = (pieces) => {
            const lines = [];
            let p = from;
            for (const piece of pieces) { lines.push(...base.slice(p, piece.from), ...piece.lines); p = piece.to; }
            return [...lines, ...base.slice(p, to)];
        };
        const [x, y] = [side(mine), side(other)];
        if (!other.length || x.join('') === y.join('')) out.push(...x);
        else if (!mine.length) out.push(...y);
        else {
            clash = true;
            const settled = settle({ base: base.slice(from, to), ours: x, theirs: y });
            if (!settled) return { lines: null, clash };
            out.push(...settled);
        }
    }
    return { lines: [...out, ...base.slice(at)], clash };
}

/* ---- the places every change touches ------------------------------------- */

const ONLY_ADDED = ({ base, ours, theirs }) => !base.length && ours.length > 0 && theirs.length > 0;
const both = ({ ours, theirs }) => [...ours, ...theirs];

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const isDay = (line) => /^## /.test(line || '');
/** A day's title as a number that grows with time. */
function dayOf(line) {
    const [, day, month, year] = /(\d+) de (\p{L}+) de (\d{4})/u.exec(line) || [];
    return Number(year) * 10000 + (MONTHS.indexOf(month) + 1) * 100 + Number(day);
}
/** News of both, the one that came in last on top, each under its day. Nothing written is ever lost. */
function settleNews({ base, ours, theirs }) {
    const apart = (lines) => (lines.length && !blank(lines[lines.length - 1]) ? [...lines, '\n'] : lines);
    if (base.length) return [...ours, ...apart(theirs.filter(line => !blank(line) && !base.includes(line) && !ours.includes(line)))];
    if (isDay(ours[0]) && isDay(theirs[0])) {
        const [a, b] = [dayOf(ours[0]), dayOf(theirs[0])];
        if (a !== b) return b > a ? [...apart(theirs), ...ours] : [...apart(ours), ...theirs];
        const rest = (lines) => { const n = lines.slice(1).findIndex(line => !blank(line)); return n < 0 ? [] : lines.slice(1 + n); };
        return [ours[0], '\n', ...apart(rest(theirs)), ...rest(ours)];
    }
    return isDay(ours[0]) ? [...ours, ...theirs] : [...apart(theirs), ...ours];
}

const CHAIN = /^(\s*"test": ")(.+)("(,?)\r?\n?)$/;
/** The list of tests in package.json: the ones here, without what the other took out and with what it added, where it added it. */
function settleTests(place) {
    const found = [place.base, place.ours, place.theirs].map(lines => (lines.length === 1 ? CHAIN.exec(lines[0]) : null));
    if (found.some(m => !m)) return null;
    const [base, ours, theirs] = found.map(m => m[2].split(' && '));
    const list = ours.filter(test => theirs.includes(test) || !base.includes(test));
    theirs.forEach((test, i) => {
        if (base.includes(test) || list.includes(test)) return;
        const before = theirs.slice(0, i).reverse().find(t => list.includes(t));
        // After the last one is where everybody adds: there, after what is already there.
        list.splice(before === undefined ? 0 : before === base[base.length - 1] ? list.length : list.indexOf(before) + 1, 0, test);
    });
    const tail = found[2][3] === found[0][3] ? found[1][3] : found[2][3];
    return [`${found[1][1]}${list.join(' && ')}${tail}`];
}

const TEXT = /^\s*'([\w.-]+)':\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`),\s*(?:\/\/.*)?$/;
/** New texts of both, in the same dictionary. */
function settleTexts(place) {
    if (!ONLY_ADDED(place)) return null;
    const keys = (lines) => lines.filter(line => !blank(line) && !/^\s*\/\//.test(line)).map(line => (TEXT.exec(line) || [])[1]);
    const [a, b] = [keys(place.ours), keys(place.theirs)];
    return [...a, ...b].includes(undefined) || a.some(key => b.includes(key)) ? null : both(place);
}

/** New rules of both at the same place of a stylesheet: whole ones, for different things. */
function settleRules(place) {
    if (!ONLY_ADDED(place)) return null;
    const heads = [place.ours, place.theirs].map((lines) => {
        const text = lines.join('').replace(/\/\*[\s\S]*?\*\//g, '');
        let depth = 0;
        for (const c of text) { if (c === '{') depth++; else if (c === '}' && --depth < 0) return null; }
        return depth || !text.includes('{') || /\/\*|\*\//.test(text) ? null : text.split('\n').filter(line => line.includes('{') && !/^\s*@/.test(line)).map(line => line.split('{')[0].trim());
    });
    return heads.includes(null) || heads[0].some(head => heads[1].includes(head)) ? null : both(place);
}

const settleAdded = (place) => (ONLY_ADDED(place) ? both(place) : null);

/** What is known of each file. A test that does not go well with another says so when it runs. */
const KNOWN = [
    [/^CHANGELOG\.md$/, settleNews], [/^package\.json$/, settleTests], [/^i18n[\w-]*\.js$/, settleTexts],
    [/\.css$/, settleRules], [/^scripts\/test_\w+\.js$/, settleAdded], [/\.md$/, settleAdded],
];
const settlerOf = (path) => (KNOWN.find(([pattern]) => pattern.test(path)) || [])[1];

/** Whether it can be read as what it is. Nothing in it is run. */
function reads(path, text) {
    try {
        if (path.endsWith('.json')) JSON.parse(text); else if (path.endsWith('.js')) new vm.Script(text);
        return true;
    } catch (e) { return false; }
}

/* ---- the whole site ---------------------------------------------------------- */

const same = (a, b) => (a ? !!b && a.sha === b.sha && a.mode === b.mode : !b);

/**
 * @param base, ours, theirs  Map of path → { sha, mode }: the site both
 *                            started from, main now and the change
 * @param read  (sha) => the bytes of a file
 * @returns {
 *   entries: [{ path, mode, sha }] or [{ path, mode, content }], what to
 *            change in `ours`; sha null deletes
 *   clash: paths both changed in the same place, for somebody to do again
 *   needed: git would have stopped here, or left a page asking for the wrong version
 * }
 */
async function join(base, ours, theirs, read) {
    const paths = new Set([...ours.keys(), ...theirs.keys(), ...base.keys()]);
    const touched = [...paths].filter(path => !same(ours.get(path), base.get(path)) || !same(theirs.get(path), base.get(path)));
    const kept = new Map();
    const textOf = async (entry) => { const bytes = await read(entry.sha); return bytes.includes(0) ? null : bytes.toString(); };
    const bytesOf = (now) => (now.content === undefined ? read(now.sha) : Buffer.from(now.content));

    // A script or a stylesheet that is not the same in the three: its version is written again, whatever each side wrote.
    const assets = new Set(touched.filter(path => /\.(js|css)$/.test(path)));
    const stamps = new Map();
    const each = (html, does) => html.replace(REF, (whole, attr, ref) => (assets.has(assetOf(ref)) ? `${attr}="${ref}?v=${does(assetOf(ref))}"` : whole));
    const bare = (html) => each(html, () => 'x');

    const clash = [];
    let needed = false;
    await Promise.all(touched.map(async (path) => {
        const [b, o, t] = [base, ours, theirs].map(tree => tree.get(path));
        if (same(o, t) || same(t, b)) return void (o && kept.set(path, o));
        if (same(o, b)) return void (t && kept.set(path, t));
        const texts = b && o && t && [b, o, t].every(e => FILE_MODES.includes(e.mode)) ? await Promise.all([b, o, t].map(textOf)) : [null];
        if (texts.includes(null)) return void clash.push(path);
        let done = merge(...texts.map(linesOf), settlerOf(path));
        needed = needed || done.clash;
        if (!done.lines && isPage(path)) done = merge(...texts.map(text => linesOf(bare(text))));
        const content = done.lines && done.lines.join('');
        // Two halves that were right and a whole that is not.
        if (content === null || (texts.slice(1).every(text => reads(path, text)) && !reads(path, content))) return void clash.push(path);
        kept.set(path, { mode: o.mode === b.mode ? t.mode : o.mode, content });
    }));
    if (clash.length) return { entries: [], clash: clash.sort(), needed: true };

    const pages = await Promise.all([...kept].filter(([path]) => isPage(path)).map(async ([path, now]) => [path, now, (await bytesOf(now)).toString()]));
    const wanted = new Set(pages.flatMap(([, , html]) => [...html.matchAll(REF)].map(m => assetOf(m[2]))).filter(path => assets.has(path) && kept.has(path)));
    await Promise.all([...wanted].map(async path => stamps.set(path, stampOf(await bytesOf(kept.get(path))))));
    for (const [path, now, html] of pages) {
        // One that is no longer there keeps the mark: nothing answers at that address anyway.
        const stamped = each(html, asset => stamps.get(asset) || 'x');
        if (stamped === html) continue;
        needed = true;
        kept.set(path, { mode: now.mode, content: stamped });
    }

    const entries = touched.flatMap((path) => {
        const now = kept.get(path), was = ours.get(path);
        if (!now) return was ? [{ path, mode: was.mode, sha: null }] : [];
        return now.content === undefined && same(now, was) ? [] : [{ path, ...now }];
    });
    return { entries, clash, needed };
}

module.exports = { join, merge };
