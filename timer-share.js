/* ============================================================
   CubingHQ — the picture of a personal best
   ------------------------------------------------------------
   What "Share" on the timer's "New PB!" notice makes: the event, the
   time, the record it beat and the scramble, or the times of the
   average, in the colours of the theme and with the site's address.

   It is drawn here, on a canvas, and nothing is sent: a phone gets its
   own share menu, a computer the file. There is no name in it.

   Exposed as window.TimerShare, and as a CommonJS module for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    const SIZE = 1080, PAD = 80, WIDTH = SIZE - 2 * PAD;
    const SITE = 'www.thecubinghq.com';
    const SANS = 'Inter, system-ui, sans-serif';
    const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
    // The tiles of the logo in the navbar.
    const TILES = ['#FF6B35', '#F7C948', '#2ECC71', '#E74C3C', null, '#3498DB', '#9B59B6', '#1ABC9C', '#FF6B35'];
    // More times than an Ao12 has would be too small to read.
    const TIMES_MAX = 12;

    const font = (weight, px, family) => `${weight} ${px}px ${family}`;

    /** The biggest size, from max down, at which the widest of the texts fits. */
    function fit(ctx, texts, weight, family, max, width) {
        let px = max;
        for (; px > 12; px -= 2) {
            ctx.font = font(weight, px, family);
            if (texts.every(t => ctx.measureText(t).width <= width)) break;
        }
        ctx.font = font(weight, px, family);
        return px;
    }

    /** The lines of a scramble, never cut inside a move. Its own line breaks (Megaminx) stay. */
    function wrap(ctx, text, width) {
        const lines = [];
        for (const row of String(text).split('\n')) {
            let line = '';
            // Square-1 may have no space after its slashes.
            for (const move of row.match(/[^\s/]*\/\s*|[^\s/]+\s*/g) || []) {
                if (line && ctx.measureText((line + move).trimEnd()).width > width) { lines.push(line.trimEnd()); line = ''; }
                line += move;
            }
            if (line.trim()) lines.push(line.trimEnd());
        }
        return lines;
    }

    function box(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
        ctx.fill();
    }

    /**
     * @param card { heading, event, name, time, before, others, scrambleLabel, scramble, times: [{ text, excluded }] }
     *             every one of them as it is to be read
     * @param c    { bg, card, text, soft, accent }
     */
    function draw(ctx, card, c) {
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillStyle = c.bg;
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.fillStyle = c.accent;
        ctx.fillRect(0, 0, SIZE, 12);

        TILES.forEach((tile, i) => {
            ctx.globalAlpha = tile ? 1 : 0.15;
            ctx.fillStyle = tile || c.text;
            box(ctx, PAD + (i % 3) * 20, 76 + Math.floor(i / 3) * 20, 16, 16, 3);
        });
        ctx.globalAlpha = 1;
        ctx.fillStyle = c.text;
        ctx.font = font(800, 40, SANS);
        ctx.fillText('CubingHQ', PAD + 76, 118);
        ctx.fillStyle = c.accent;
        ctx.textAlign = 'right';
        ctx.fillText(card.heading, SIZE - PAD, 118);
        ctx.textAlign = 'left';

        const times = card.times && card.times.length <= TIMES_MAX ? card.times : [];
        const boxed = times.length || card.scramble;
        // With nothing under it, the time goes to the middle.
        let y = boxed ? 250 : 430;
        ctx.fillStyle = c.soft;
        ctx.font = font(700, 48, SANS);
        ctx.fillText(`${card.event} · ${card.name}`, PAD, y);
        ctx.fillStyle = c.text;
        y += 30 + Math.round(0.75 * fit(ctx, [card.time], 700, MONO, 230, WIDTH));
        ctx.fillText(card.time, PAD - 6, y);
        y += 76;
        ctx.fillStyle = c.accent;
        ctx.font = font(700, 44, SANS);
        ctx.fillText(card.before, PAD, y);
        for (const line of card.others) {
            y += 52;
            ctx.fillStyle = c.soft;
            fit(ctx, [line], 600, SANS, 34, WIDTH);
            ctx.fillText(line, PAD, y);
        }

        if (boxed) {
            const top = y + 48, height = 952 - top, inner = WIDTH - 72;
            ctx.fillStyle = c.card;
            box(ctx, PAD, top, WIDTH, height, 28);
            if (times.length) drawTimes(ctx, times, c, PAD + 36, top + 28, inner, height - 56);
            else drawScramble(ctx, card, c, PAD + 36, top + 28, inner, height - 56);
        }
        ctx.fillStyle = c.accent;
        ctx.font = font(700, 34, SANS);
        ctx.textAlign = 'center';
        ctx.fillText(SITE, SIZE / 2, 1018);
    }

    function drawTimes(ctx, times, c, x, y, width, height) {
        const columns = times.length > 5 ? 4 : 3;
        const w = width / columns, h = height / Math.ceil(times.length / columns);
        const px = fit(ctx, times.map(t => t.text), 700, MONO, 54, w - 24);
        ctx.textAlign = 'center';
        times.forEach(({ text, excluded }, i) => {
            // The last row may be short: in the middle.
            const row = Math.floor(i / columns), inRow = Math.min(columns, times.length - row * columns);
            const mid = x + width / 2 + w * (i % columns + 0.5 - inRow / 2), base = y + h * (row + 0.5) + px * 0.6;
            ctx.fillStyle = c.soft;
            ctx.font = font(600, 24, SANS);
            ctx.fillText(String(i + 1), mid, base - px - 8);
            ctx.fillStyle = excluded ? c.soft : c.text;
            ctx.font = font(700, px, MONO);
            ctx.fillText(text, mid, base);
        });
        ctx.textAlign = 'left';
    }

    function drawScramble(ctx, card, c, x, y, width, height) {
        ctx.fillStyle = c.soft;
        ctx.font = font(600, 28, SANS);
        ctx.fillText(card.scrambleLabel, x, y + 24);
        const room = height - 52;
        let px = 60, lines;
        for (; ; px -= 2) {
            ctx.font = font(500, px, MONO);
            lines = wrap(ctx, card.scramble, width);
            if (px <= 14 || (lines.length * px * 1.4 <= room && lines.every(l => ctx.measureText(l).width <= width))) break;
        }
        ctx.fillStyle = c.text;
        lines.forEach((line, i) => ctx.fillText(line, x, y + 52 + px * (1.4 * i + 1)));
    }

    /** The colours of the page as they are now, whatever the variables are made of. */
    function colours() {
        const probe = document.createElement('i');
        probe.hidden = true;
        document.body.appendChild(probe);
        const of = (name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
        const out = { bg: of('--clr-bg'), card: of('--clr-bg-card'), text: of('--clr-text'), soft: of('--clr-text-secondary'), accent: of('--clr-primary') };
        probe.remove();
        return out;
    }

    /** Asks for the fonts ahead: the share menu has to open right on the press. Without them, the system's. */
    function prepare() {
        if (!document.fonts || !document.fonts.load) return;
        for (const f of [font(600, 20, SANS), font(700, 20, SANS), font(800, 20, SANS), font(500, 20, MONO), font(700, 20, MONO)]) document.fonts.load(f).catch(() => {});
    }

    const fileName = (card) => `cubinghq-${card.event}-${card.name}-${card.time}.png`.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/-+(?=\.png$)/, '');

    function save(file) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }

    /** @returns 'shared', 'saved', or 'cancelled' when the person closed the menu */
    async function share(card) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = SIZE;
        draw(canvas.getContext('2d'), card, colours());
        const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
        if (!blob) throw new Error('no picture');
        const file = new File([blob], fileName(card), { type: 'image/png' });
        // Computers have share menus too, but there a file is what is of use.
        if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
            try {
                await navigator.share({ files: [file] });
                return 'shared';
            } catch (e) {
                if (e && e.name === 'AbortError') return 'cancelled';
            }
        }
        save(file);
        return 'saved';
    }

    const api = { draw, wrap, fileName, prepare, share };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TimerShare = api;
})(typeof self !== 'undefined' ? self : this);
