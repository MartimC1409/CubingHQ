/* Tests that the site's text colours meet WCAG 2.1 AA contrast.

   These were measured, not guessed, and several failed. The worst were
   the muted-text tokens, which carry most of the secondary copy on the
   site: 3.06:1 on the dark background, 2.43:1 on a dark card, 2.61:1 in
   light mode. All three are below the 4.5:1 that normal-size body text
   needs, and the last two are close to unreadable for anyone whose
   eyesight is not perfect.

   The accent was a subtler problem. --clr-primary was doing two jobs —
   accent TEXT on the page background, where it wants to be bright, and a
   FILL with white text on top, where bright leaves white at 4.24:1. One
   token cannot satisfy both: every lightness that fixes one breaks the
   other, which is why --clr-primary-solid exists.

   The values are read out of the stylesheets rather than restated here,
   so nudging a colour re-runs the maths instead of quietly failing it.

   Run: node scripts/test_contrast.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const STYLE = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const LAUNCH = fs.readFileSync(path.join(ROOT, 'launch-ui.css'), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

/* ---- colour maths ------------------------------------------------ */

function toLinear(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance([r, g, b]) {
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** WCAG 2.1 contrast ratio, 1:1 to 21:1. */
function contrast(a, b) {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function fromHex(h) {
    const s = h.replace('#', '').trim();
    return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
}

/** OKLCH -> sRGB, because launch-ui.css is written in oklch(). */
function fromOklch(L, C, hDeg) {
    const h = hDeg * Math.PI / 180;
    const a = C * Math.cos(h), b2 = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b2) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b2) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b2) ** 3;
    const enc = (c) => {
        c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055;
        return Math.round(Math.min(1, Math.max(0, c)) * 255);
    };
    return [
        enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
        enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
        enc(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
}

/* ---- reading the stylesheets ------------------------------------- */

/** Nth declaration of a custom property, as written in the file. */
function tokenValues(css, name) {
    const out = [];
    const re = new RegExp('--' + name + ':\\s*([^;]+);', 'g');
    let m;
    while ((m = re.exec(css))) out.push(m[1].trim());
    return out;
}

function parseColour(value) {
    if (value.startsWith('#')) return fromHex(value);
    const m = /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)/.exec(value);
    if (!m) return null;
    const L = m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
    return fromOklch(L, parseFloat(m[2]), parseFloat(m[3]));
}

const AA_BODY = 4.5;
const WHITE = [255, 255, 255];

function assertContrast(label, fg, bg, need = AA_BODY) {
    if (!fg || !bg) { check(label, false, 'could not parse a colour'); return; }
    const r = contrast(fg, bg);
    check(`${label} (${r.toFixed(2)}:1, needs ${need})`, r >= need);
}

/* ---- style.css: the classic palette ------------------------------ */

const styleMuted = tokenValues(STYLE, 'clr-text-muted').map(parseColour);
check(`style.css declares --clr-text-muted for both themes (${styleMuted.length})`,
    styleMuted.length === 2);

const darkBg = parseColour(tokenValues(STYLE, 'clr-bg')[0]);
const darkSurface = parseColour(tokenValues(STYLE, 'clr-surface')[0]);
const darkCard = parseColour(tokenValues(STYLE, 'clr-bg-card')[0]);
const lightBg = parseColour(tokenValues(STYLE, 'clr-bg')[1]);

assertContrast('style.css dark muted text on the page background', styleMuted[0], darkBg);
assertContrast('style.css dark muted text on a surface', styleMuted[0], darkSurface);
assertContrast('style.css dark muted text on a card', styleMuted[0], darkCard);
assertContrast('style.css light muted text on the page background', styleMuted[1], lightBg);
assertContrast('style.css light muted text on white', styleMuted[1], WHITE);

const styleText = tokenValues(STYLE, 'clr-text').map(parseColour);
assertContrast('style.css dark body text on the background', styleText[0], darkBg);
assertContrast('style.css light body text on the background', styleText[1], lightBg);

/* ---- the accent, in its two separate roles ----------------------- */

const solid = tokenValues(STYLE, 'clr-primary-solid').map(parseColour);
check('style.css defines --clr-primary-solid', solid.length >= 1);
assertContrast('style.css white text on the solid accent', WHITE, solid[0]);

const luSolid = tokenValues(LAUNCH, 'clr-primary-solid').map(parseColour);
check(`launch-ui.css defines --clr-primary-solid for every accent (${luSolid.length})`,
    luSolid.length >= 4);
luSolid.forEach((colour, i) => {
    assertContrast(`launch-ui.css white text on solid accent #${i + 1}`, WHITE, colour);
});

/* ---- launch-ui.css: the home, records and Sum of Ranks palette ---- */

const luSubtle = tokenValues(LAUNCH, 'lu-subtle-fg').map(parseColour);
check(`launch-ui.css declares --lu-subtle-fg for both themes (${luSubtle.length})`,
    luSubtle.length === 2);

const luBg = tokenValues(LAUNCH, 'lu-bg').map(parseColour);
const luFg = tokenValues(LAUNCH, 'lu-fg').map(parseColour);
const luSurface = parseColour(tokenValues(LAUNCH, 'clr-surface')[0]);

assertContrast('launch-ui.css dark subtle text on the background', luSubtle[0], luBg[0]);
assertContrast('launch-ui.css dark subtle text on a surface', luSubtle[0], luSurface);
assertContrast('launch-ui.css light subtle text on the background', luSubtle[1], luBg[1]);
assertContrast('launch-ui.css dark body text on the background', luFg[0], luBg[0]);
assertContrast('launch-ui.css light body text on the background', luFg[1], luBg[1]);

/* ---- nothing paints white on the bright accent any more ---------- */

for (const [name, css] of [['style.css', STYLE], ['launch-ui.css', LAUNCH],
                           ['timer.css', fs.readFileSync(path.join(ROOT, 'timer.css'), 'utf8')],
                           ['page.css', fs.readFileSync(path.join(ROOT, 'page.css'), 'utf8')],
                           ['emerald-ui.css', fs.readFileSync(path.join(ROOT, 'emerald-ui.css'), 'utf8')]]) {
    // A fill of the bright --clr-primary with a hardcoded white on top is
    // the exact pairing that measured 4.24:1. It must use the solid token.
    const offenders = [...css.matchAll(/background:\s*var\(--clr-primary\)\s*;[\s\S]{0,80}?color:\s*(#fff|#ffffff|white)\b/gi)];
    check(`${name}: no white text on the bright accent fill`, offenders.length === 0,
        offenders.length ? offenders[0][0].replace(/\s+/g, ' ').slice(0, 90) : '');
}

/* ---- emerald-ui.css: the current palette, per accent ------------ */

// The design layer loaded last on every page. Each accent sets its own
// page colour, surfaces and text tokens, so each is measured on its own
// backgrounds rather than on one shared one.
const EMERALD = fs.readFileSync(path.join(ROOT, 'emerald-ui.css'), 'utf8');

/** The declarations of the first rule whose selector contains `sel`. */
function ruleBody(css, sel) {
    const at = css.indexOf(sel);
    if (at === -1) return '';
    const open = css.indexOf('{', at);
    return css.slice(open + 1, css.indexOf('}', open));
}
function tokenIn(body, name) {
    const m = new RegExp('--' + name + ':\\s*([^;]+);').exec(body);
    return m ? parseColour(m[1].trim()) : null;
}
/** sRGB mix, as color-mix(in srgb, a p%, b). */
function mix(a, b, p) {
    return a.map((v, i) => Math.round(v * p + b[i] * (1 - p)));
}

const ACCENTS = ['green', 'orange', 'blue', 'red'];
const lightBody = ruleBody(EMERALD, ':root[data-theme="light"] {');
for (const accent of ACCENTS) {
    const body = ruleBody(EMERALD, `:root[data-accent="${accent}"]`);
    check(`emerald-ui.css defines the ${accent} accent`, body.length > 0);
    const T = (n) => tokenIn(body, n);
    const bg = T('vg-bg');
    const grounds = [['page', bg], ['card', T('clr-bg-card')], ['surface', T('clr-surface')]];

    for (const [label, ground] of grounds) {
        assertContrast(`emerald ${accent}: body text on the ${label}`, T('vg-ink'), ground);
        assertContrast(`emerald ${accent}: secondary text on the ${label}`, T('clr-text-secondary'), ground);
        assertContrast(`emerald ${accent}: muted text on the ${label}`, T('clr-text-muted'), ground);
        assertContrast(`emerald ${accent}: micro labels on the ${label}`, T('vg-ink3'), ground);
        assertContrast(`emerald ${accent}: accent text on the ${label}`, T('clr-primary'), ground);
    }
    assertContrast(`emerald ${accent}: white on the solid accent`, WHITE, T('clr-primary-solid'));
    assertContrast(`emerald ${accent}: white on a solid button face`, WHITE, T('vg-btn-2'));
    for (const stop of ['vg-hero-1', 'vg-hero-2', 'vg-hero-3']) {
        assertContrast(`emerald ${accent}: hero button ink on ${stop}`, T('vg-hero-ink'), T(stop));
    }

    // Light appearance: the page is the accent mixed 7% into off-white.
    const paper = mix(T('vg-a'), fromHex('#f6f8f7'), 0.07);
    for (const [label, ground] of [['paper', paper], ['white', WHITE]]) {
        assertContrast(`emerald ${accent} light: body text on ${label}`, tokenIn(lightBody, 'clr-text'), ground);
        assertContrast(`emerald ${accent} light: secondary text on ${label}`, tokenIn(lightBody, 'clr-text-secondary'), ground);
        assertContrast(`emerald ${accent} light: muted text on ${label}`, tokenIn(lightBody, 'clr-text-muted'), ground);
        assertContrast(`emerald ${accent} light: micro labels on ${label}`, tokenIn(lightBody, 'vg-ink3'), ground);
        // --clr-primary is var(--vg-btn-2) in light mode
        assertContrast(`emerald ${accent} light: accent text on ${label}`, T('vg-btn-2'), ground);
    }
}

/* ---- the news page's type badges, on every accent ---------------- */

// Each item on #news carries a badge in its type's colour (records gold,
// competitions blue, ...), drawn as text on a 12% tint of that colour over
// the card. The colours are fixed while the cards change with the accent,
// so every pairing is measured. The CubingHQ badge is the accent itself.
{
    const darkNews = ruleBody(EMERALD, '#news-view {');
    const lightNews = ruleBody(EMERALD, ':root[data-theme="light"] #news-view {');
    const TYPES = ['news-rec', 'news-wr', 'news-cr', 'news-nr', 'news-comp', 'news-wca', 'news-community'];
    check('emerald-ui.css defines the news badge colours', TYPES.every(n => tokenIn(darkNews, n) && tokenIn(lightNews, n)));
    for (const accent of ACCENTS) {
        const body = ruleBody(EMERALD, `:root[data-accent="${accent}"]`);
        const T = (n) => tokenIn(body, n);
        const grounds = [['card', T('clr-bg-card')], ['surface', T('clr-surface')], ['page', T('vg-bg')]];
        const fgs = TYPES.map(n => [n, tokenIn(darkNews, n)]).concat([['news-hq (accent)', T('clr-primary')]]);
        for (const [name, fg] of fgs) {
            for (const [label, ground] of grounds) {
                assertContrast(`news ${accent}: ${name} badge on its tint over the ${label}`, fg, mix(fg, ground, 0.12));
            }
        }
        const paper = mix(T('vg-a'), fromHex('#f6f8f7'), 0.07);
        const lightFgs = TYPES.map(n => [n, tokenIn(lightNews, n)]).concat([['news-hq (deep accent)', T('vg-btn-3')]]);
        for (const [name, fg] of lightFgs) {
            for (const [label, ground] of [['white card', WHITE], ['paper', paper], ['surface', fromHex('#e9efec')]]) {
                assertContrast(`news ${accent} light: ${name} badge on its tint over the ${label}`, fg, mix(fg, ground, 0.12));
            }
        }
    }
}

/* ---- progress on algorithm cases (alg-progress.js) ---------------- */

// "Learning" and "known" are written as text on the case cards and the
// trainer, plain and on a 14% tint of themselves, on every accent.
{
    const darkProg = ruleBody(EMERALD, '#alg-case-select-modal {');
    const lightProg = ruleBody(EMERALD, ':root[data-theme="light"] #alg-case-select-modal {');
    const NAMES = ['prog-known', 'prog-learning'];
    check('emerald-ui.css defines the progress colours', NAMES.every(n => tokenIn(darkProg, n) && tokenIn(lightProg, n)));
    for (const accent of ACCENTS) {
        const body = ruleBody(EMERALD, `:root[data-accent="${accent}"]`);
        const T = (n) => tokenIn(body, n);
        for (const name of NAMES) {
            const fg = tokenIn(darkProg, name);
            for (const [label, ground] of [['card', T('clr-bg-card')], ['surface', T('clr-surface')], ['page', T('vg-bg')]]) {
                assertContrast(`progress ${accent}: ${name} on the ${label}`, fg, ground);
                assertContrast(`progress ${accent}: ${name} on its tint over the ${label}`, fg, mix(fg, ground, 0.14));
            }
            const lfg = tokenIn(lightProg, name);
            const paper = mix(T('vg-a'), fromHex('#f6f8f7'), 0.07);
            for (const [label, ground] of [['white card', WHITE], ['paper', paper], ['surface', fromHex('#e9efec')]]) {
                assertContrast(`progress ${accent} light: ${name} on the ${label}`, lfg, ground);
                assertContrast(`progress ${accent} light: ${name} on its tint over the ${label}`, lfg, mix(lfg, ground, 0.14));
            }
        }
    }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
