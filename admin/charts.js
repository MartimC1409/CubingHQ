/* ============================================================
   Admin panel — numbers, drawn
   ------------------------------------------------------------
   Everything is SVG made here, at the size it is shown at, so that the
   text in it is as big as the rest. Colours are the sheet's --series-1
   and --series-2, chosen to stay apart for people who do not tell red
   from green, on light and on dark. What a chart shows by pointing is
   also in a table under it.
   ============================================================ */
(function () {
    'use strict';

    const { el, svg, icon, link } = window.Panel;

    const number = new Intl.NumberFormat('pt-PT');
    const short = new Intl.NumberFormat('pt-PT', { notation: 'compact', maximumFractionDigits: 1 });
    // The dates are days already; read as UTC so that no time zone moves them.
    const dayOf = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const dayName = (date) => dayOf.format(new Date(`${date}T12:00:00Z`)).replace('.', '');

    /** From 0 up to at least max, in three or four steps; of one or more, unless what is counted comes in parts. */
    function ticks(max, whole) {
        const rough = (whole ? Math.max(1, max) : max || 1) / 3, power = 10 ** Math.floor(Math.log10(rough));
        const round = [1, 2, 5, 10].map(n => n * power).find(n => n >= rough), step = whole ? Math.max(1, round) : round;
        const out = [0];
        // Multiplied and rounded, not added up: three times 0.1 has to be 0.3.
        while (out[out.length - 1] < max || out.length < 2) out.push(Number((out.length * step).toPrecision(12)));
        return out;
    }

    const LOWEST = 130;
    /** Draws now and every time its place, whose height is the sheet's to say, changes size. */
    function sized(draw) {
        const node = el('div', { class: 'plot' });
        let width = 0, height = 0;
        new ResizeObserver(([{ contentRect }]) => {
            const wide = Math.round(contentRect.width), tall = Math.max(LOWEST, Math.floor(contentRect.height));
            if (wide && (wide !== width || tall !== height)) { width = wide; height = tall; draw(node, width, height); }
        }).observe(node);
        return node;
    }

    const TOP = 10, BOTTOM = 26, RIGHT = 10;

    /**
     * One value a day for one or two things.
     * @param kind  'lines' or 'columns' (columns take one series)
     * @param series  [{ name, values }]
     * @param format  how a value is written; given one, values can have cents
     * @param axis    the same for the side of the chart, where there is less room
     * @param last    when the last of the dates is, in words
     */
    function daily({ title, note, dates, series, kind = 'lines', format = number, axis = short, last = 'hoje' }) {
        const top = ticks(Math.max(...series.flatMap(s => s.values)), format === number);
        const max = top[top.length - 1];
        const tip = el('div', { class: 'tip', hidden: true });

        const plot = sized((node, width, height) => {
            const left = 12 + Math.max(...top.map(v => axis.format(v).length)) * 8;
            const x = (i) => (kind === 'columns' ? left + (i + 0.5) * (width - left - RIGHT) / dates.length : left + 4 + i * (width - left - RIGHT - 8) / (dates.length - 1));
            const y = (v) => TOP + (height - TOP - BOTTOM) * (1 - v / max);
            const every = Math.ceil(dates.length / Math.max(2, Math.floor((width - left) / 72)));
            const labelled = dates.map((date, i) => i).filter(i => (dates.length - 1 - i) % every === 0);
            const cursor = svg('line', { class: 'cursor', y1: TOP, y2: height - BOTTOM, visibility: 'hidden' });
            const dots = series.map((s, n) => svg('circle', { class: `dot-${n + 1}`, r: 4.5, visibility: 'hidden' }));
            const bar = Math.min(24, (width - left - RIGHT) / dates.length - 4);

            const marks = kind === 'columns'
                ? series[0].values.map((v, i) => v > 0 && column(x(i) - bar / 2, y(v), bar, y(0) - y(v)))
                : series.flatMap((s, n) => {
                    const points = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
                    return [
                        series.length === 1 && svg('polygon', { class: `wash-${n + 1}`, points: `${x(0)},${y(0)} ${points} ${x(dates.length - 1)},${y(0)}` }),
                        svg('polyline', { class: `line-${n + 1}`, points }),
                        svg('circle', { class: `dot-${n + 1}`, r: 4, cx: x(dates.length - 1), cy: y(s.values[dates.length - 1]) }),
                    ];
                });

            const drawing = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${title}. ${summary()}` },
                ...top.flatMap(v => [
                    svg('line', { class: v ? 'grid' : 'axis', x1: left, x2: width - RIGHT, y1: y(v), y2: y(v) }),
                    svg('text', { x: left - 8, y: y(v) + 4, 'text-anchor': 'end' }, axis.format(v)),
                ]),
                ...labelled.map(i => svg('text', { x: x(i), y: height - 6, 'text-anchor': i === dates.length - 1 && kind === 'lines' ? 'end' : 'middle' }, dayName(dates[i]))),
                cursor, ...marks, ...dots);

            function point(event) {
                const at = event.clientX - drawing.getBoundingClientRect().left;
                let i = 0;
                dates.forEach((date, n) => { if (Math.abs(x(n) - at) < Math.abs(x(i) - at)) i = n; });
                if (kind === 'lines') {
                    cursor.setAttribute('visibility', 'visible');
                    cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i));
                    dots.forEach((dot, n) => { dot.setAttribute('visibility', 'visible'); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(series[n].values[i])); });
                }
                tip.replaceChildren(el('strong', {}, dayName(dates[i])), ...series.map((s, n) => el('span', {}, el('i', { class: `key-${n + 1}` }), `${s.name}: ${format.format(s.values[i])}`)));
                tip.hidden = false;
                tip.style.left = `${Math.max(0, Math.min(width - tip.offsetWidth, x(i) - tip.offsetWidth / 2))}px`;
            }
            const away = () => { tip.hidden = true; for (const mark of [cursor, ...dots]) mark.setAttribute('visibility', 'hidden'); };
            drawing.addEventListener('pointermove', point);
            drawing.addEventListener('pointerdown', point);
            drawing.addEventListener('pointerleave', away);
            node.replaceChildren(drawing, tip);
        });
        const summary = () => series.map(s => `${s.name}: ${format.format(s.values.reduce((a, b) => a + b, 0))} em ${dates.length} dias, ${format.format(s.values[s.values.length - 1])} ${last}`).join('. ');

        return el('figure', { class: 'card chart' },
            el('figcaption', {}, el('h2', {}, title), note && el('p', { class: 'soft' }, note),
                series.length > 1 && el('p', { class: 'legend' }, ...series.map((s, n) => el('span', {}, el('i', { class: `key-${n + 1}` }), s.name)))),
            plot,
            table(['Dia', ...series.map(s => s.name)], dates.map((date, i) => [dayName(date), ...series.map(s => format.format(s.values[i]))]).reverse()));
    }
    /** A column with its top corners round and its foot square. */
    function column(x, y, width, height) {
        const r = Math.min(4, height, width / 2);
        return svg('path', { class: 'fill-1', d: `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z` });
    }

    const table = (head, rows) => el('details', { class: 'as-table' }, el('summary', {}, 'Ver os números'),
        el('div', { class: 'scroll', tabindex: '0', role: 'group', 'aria-label': 'Tabela com os números' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map(h => el('th', { scope: 'col' }, h)))),
            el('tbody', {}, ...rows.map(([first, ...rest]) => el('tr', {}, el('th', { scope: 'row' }, first), ...rest.map(v => el('td', {}, v))))))));

    /** Bars side by side with their names: how much of each. parts: [{ name, value, tone, to }] */
    const ranked = (title, parts, note) => el('section', { class: 'card chart' }, el('h2', {}, title), note && el('p', { class: 'soft' }, note), bars(parts));
    function bars(parts) {
        const max = Math.max(1, ...parts.map(p => p.value));
        return el('ul', { class: 'ranked' }, ...parts.map(({ name, value, tone }) => el('li', {}, el('span', {}, name),
            svg('svg', { class: 'track', viewBox: '0 0 100 8', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('rect', { class: 'rail', width: 100, height: 8 }), value > 0 && svg('rect', { class: `fill-${tone}`, width: 100 * value / max, height: 8 })),
            el('strong', {}, number.format(value)))));
    }

    /** The last days in a line without numbers, for next to one. */
    function spark(values) {
        const max = Math.max(1, ...values), min = Math.min(...values, max), span = max - min || 1;
        const y = (v) => 26 - 22 * (v - min) / span;
        return svg('svg', { class: 'spark', viewBox: '0 0 100 30', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
            svg('polyline', { class: 'line-1', 'vector-effect': 'non-scaling-stroke', points: values.map((v, i) => `${i * 100 / Math.max(1, values.length - 1)},${y(v)}`).join(' ') }));
    }

    /** One number to look at first. `value` null when it could not be counted; `to` when there is more to see. */
    const figure = ({ label, value, note, to, picture, trend, bad }) => (to ? (...more) => link(to, ...more) : (...more) => el('div', ...more))({ class: `card figure ${bad ? 'is-bad' : ''}`.trim() },
        el('span', { class: 'figure-top' }, el('span', { class: 'figure-icon' }, icon(picture)), el('span', {}, label)),
        el('strong', { class: 'figure-value' }, value == null ? '—' : typeof value === 'number' ? number.format(value) : value),
        el('span', { class: 'figure-note' }, value == null ? 'Não consegui contar agora.' : note),
        trend && trend.length > 1 && spark(trend));

    Object.assign(window.Panel, { daily, ranked, bars, figure, number });
})();
