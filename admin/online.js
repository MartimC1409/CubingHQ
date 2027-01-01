/* ============================================================
   Admin panel — who is on the site now, a globe with where they are, and
   the pages they are on
   ------------------------------------------------------------
   The globe is drawn here, on a canvas, from the shapes in world.json:
   the panel loads nothing from other sites. Its colours are the sheet's
   (.ink-…), read each time it is drawn, so it follows the theme.

   What the globe shows is also in the list next to it, where touching a
   country turns the globe to it.
   ============================================================ */
(function () {
    'use strict';

    const { el, api, card, here, onLeave, sessionOver, attended, wide, when, day, plural, number, bars } = window.Panel;

    const RAD = Math.PI / 180;
    const SPIN = 5;              // degrees a second
    const FRAME_MS = 32;
    const TILT = 60;             // as far up or down as it turns
    const still = matchMedia('(prefers-reduced-motion: reduce)');

    /* ---- asking --------------------------------------------------------- */

    /**
     * Asks for `what` now and every so often, until this screen is left, and
     * calls fn(answer); fn(null) when it could not be counted. Nobody at the panel: it waits.
     */
    function follow(what, every, fn) {
        const mine = here();
        let asking = false;
        async function ask() {
            if (asking || !attended()) return;
            asking = true;
            let now = null;
            try { now = await api(what); } catch (err) { if (mine()) sessionOver(err); }
            asking = false;
            if (mine()) fn(now);
        }
        const timer = setInterval(ask, every);
        onLeave(() => clearInterval(timer));
        ask();
    }
    const followOnline = (every, fn) => follow('online', every, fn);

    /* ---- the shapes ------------------------------------------------------ */

    /** A place as a point of a ball of radius 1: to the right, up, and out at longitude and latitude 0. */
    const point = (lon, lat) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
    /** A ring of world.json as points, one after the other. */
    function unpack(ring) {
        const out = new Float32Array(ring.length / 2 * 3);
        for (let i = 0, lon = 0, lat = 0; i < ring.length; i += 2) out.set(point((lon += ring[i]) / 10, (lat += ring[i + 1]) / 10), i / 2 * 3);
        return out;
    }
    let world = null;
    /** Asked for once, by the first globe. */
    function loadWorld() {
        world = world || fetch('/admin/world.json').then((res) => { if (!res.ok) throw new Error(res.status); return res.json(); })
            .then(({ at, shapes, rest }) => ({ at, lands: [...Object.entries(shapes), ['', rest]].map(([code, rings]) => ({ code, rings: rings.map(unpack) })) }))
            .catch((err) => { world = null; throw err; });
        return world;
    }

    /* ---- the globe -------------------------------------------------------- */

    /** @returns { node, show(countries), turnTo(code or null) } */
    function makeGlobe() {
        const canvas = el('canvas', { role: 'img', 'aria-label': 'Globo com os países de quem está no site' });
        const inks = Object.fromEntries(['sea', 'land', 'edge', 'lit', 'text', 'paper'].map(name => [name, el('i', { class: `ink-${name}`, hidden: true })]));
        const node = el('div', { class: 'globe' }, canvas, ...Object.values(inks));
        const pen = canvas.getContext('2d');
        let map = null, countries = [], size = 0;
        // What is in the middle: it starts on the Atlantic, with Portugal in sight.
        let lon = -15, lat = 25, target = null, chosen = null, held = null, last = 0, frame = 0;

        function draw(time) {
            if (!map || !size) return;
            const sharp = Math.min(3, devicePixelRatio || 1), across = Math.round(size * sharp);
            if (canvas.width !== across) canvas.width = canvas.height = across;
            pen.setTransform(sharp, 0, 0, sharp, 0, 0);
            pen.clearRect(0, 0, size, size);
            const ink = Object.fromEntries(Object.entries(inks).map(([name, i]) => [name, getComputedStyle(i).color]));
            const middle = size / 2, r = middle - 6;
            const [sinLon, cosLon, sinLat, cosLat] = [Math.sin(lon * RAD), Math.cos(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD)];
            /** [x, y] from the middle and how near it is: below 0 it is on the other side. */
            const turn = (x, y, z) => { const out = z * cosLon + x * sinLon; return [x * cosLon - z * sinLon, y * cosLat - out * sinLat, y * sinLat + out * cosLat]; };

            pen.save();
            pen.beginPath();
            pen.arc(middle, middle, r, 0, 2 * Math.PI);
            pen.fillStyle = ink.sea;
            pen.fill();
            pen.clip();
            const there = new Set(countries.map(c => c.code));
            pen.lineWidth = 0.7;
            pen.strokeStyle = ink.edge;
            for (const { code, rings } of map.lands) {
                pen.beginPath();
                let any = false;
                for (const ring of rings) {
                    const at = [];
                    let seen = false;
                    for (let i = 0; i < ring.length; i += 3) {
                        let [x, y, near] = turn(ring[i], ring[i + 1], ring[i + 2]);
                        if (near >= 0) seen = true;
                        // Round the edge: pushed out past it, where the circle cuts it off.
                        else { const far = 1.3 / (Math.hypot(x, y) || 1); x *= far; y *= far; }
                        at.push(middle + x * r, middle - y * r);
                    }
                    if (!seen) continue;
                    any = true;
                    pen.moveTo(at[0], at[1]);
                    for (let i = 2; i < at.length; i += 2) pen.lineTo(at[i], at[i + 1]);
                    pen.closePath();
                }
                if (!any) continue;
                pen.fillStyle = there.has(code) ? ink.lit : ink.land;
                pen.globalAlpha = there.has(code) ? 0.55 : 1;
                pen.fill('evenodd');
                pen.globalAlpha = 1;
                pen.stroke();
            }
            pen.restore();
            pen.beginPath();
            pen.arc(middle, middle, r, 0, 2 * Math.PI);
            pen.strokeStyle = ink.land;
            pen.lineWidth = 1;
            pen.stroke();

            // Where there is somebody: a dot, a ring that grows, and the name if there is room for it.
            const names = [], beat = still.matches ? 0.5 : (time % 2000) / 2000;
            pen.font = '600 13px Inter, system-ui, sans-serif';
            pen.textBaseline = 'middle';
            for (const { code, name, people } of countries) {
                if (!map.at[code]) continue;
                const [x, y, near] = turn(...point(...map.at[code]));
                if (near < 0.05) continue;
                const px = middle + x * r, py = middle - y * r, dot = Math.min(10, 4 + Math.sqrt(people - 1) * 1.5);
                pen.beginPath();
                pen.arc(px, py, dot + 12 * beat, 0, 2 * Math.PI);
                pen.globalAlpha = 0.5 * (1 - beat);
                pen.fillStyle = ink.lit;
                pen.fill();
                pen.globalAlpha = 1;
                pen.beginPath();
                pen.arc(px, py, dot, 0, 2 * Math.PI);
                pen.fill();
                pen.lineWidth = 2;
                pen.strokeStyle = ink.paper;
                pen.stroke();
                const text = `${name} ${number.format(people)}`, wide = pen.measureText(text).width + 12;
                const left = px + dot + 4 + wide <= size ? px + dot + 4 : px - dot - 4 - wide, box = [left, py - 11, left + wide, py + 11];
                if (near < 0.3 || left < 0 || names.some(([a, b, c, d]) => box[0] < c && box[2] > a && box[1] < d && box[3] > b)) continue;
                names.push(box);
                pen.beginPath();
                pen.roundRect(left, py - 11, wide, 22, 11);
                pen.globalAlpha = 0.9;
                pen.fillStyle = ink.paper;
                pen.fill();
                pen.globalAlpha = 1;
                pen.fillStyle = ink.text;
                pen.fillText(text, left + 6, py + 1);
            }
        }

        function step(time) {
            frame = requestAnimationFrame(step);
            if (time - last < FRAME_MS) return;
            const passed = Math.min(0.1, (time - last) / 1000);
            last = time;
            if (target) {
                // The short way round, slower as it gets there.
                const far = ((target[0] - lon) % 360 + 540) % 360 - 180, high = target[1] - lat, part = Math.min(1, passed * 5);
                lon += far * part;
                lat += high * part;
                if (Math.hypot(far, high) < 0.1) target = null;
            } else if (!held && !chosen) lon += SPIN * passed;
            draw(time);
        }
        /** Moving, or only when something changed for those who asked their computer for less of it. */
        function run() {
            cancelAnimationFrame(frame);
            if (!still.matches) { frame = requestAnimationFrame(step); return; }
            if (target) [lon, lat] = target;
            target = null;
            draw(0);
        }

        const sizes = new ResizeObserver(([{ contentRect }]) => { size = Math.round(contentRect.width); draw(last); });
        sizes.observe(canvas);
        const looks = new MutationObserver(() => draw(last));
        looks.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        const dark = matchMedia('(prefers-color-scheme: dark)'), repaint = () => draw(last);
        dark.addEventListener('change', repaint);
        still.addEventListener('change', run);
        onLeave(() => { cancelAnimationFrame(frame); sizes.disconnect(); looks.disconnect(); dark.removeEventListener('change', repaint); still.removeEventListener('change', run); });

        canvas.addEventListener('pointerdown', (event) => { held = [event.clientX, event.clientY]; target = null; canvas.setPointerCapture(event.pointerId); });
        canvas.addEventListener('pointermove', (event) => {
            if (!held) return;
            const turned = 115 / size;   // degrees for each pixel, for the land to go with the finger
            lon -= (event.clientX - held[0]) * turned;
            lat = Math.max(-TILT, Math.min(TILT, lat + (event.clientY - held[1]) * turned));
            held = [event.clientX, event.clientY];
            if (still.matches) draw(0);
        });
        for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { held = null; });

        const mine = here();
        loadWorld().then((loaded) => { if (mine()) { map = loaded; run(); } }, () => { if (mine()) node.replaceChildren(el('p', { class: 'soft' }, 'Não consegui desenhar o globo. Recarrega a página para tentar outra vez.')); });
        return {
            node,
            show(list) {
                countries = list.filter(c => c.code);
                canvas.setAttribute('aria-label', countries.length ? `Globo com ${countries.map(c => `${c.name}: ${c.people}`).join(', ')}` : 'Globo sem ninguém marcado');
                if (still.matches) draw(0);
            },
            /** Stays on a country; null lets it go round again. */
            turnTo(code) {
                chosen = code;
                const at = code && map && map.at[code];
                if (at) target = [at[0], Math.max(-TILT, Math.min(TILT, at[1]))];
                if (still.matches) run();
            },
        };
    }

    /* ---- the pages ---------------------------------------------------------- */

    const FAILED = 'Não consegui contar agora. Volto a tentar daqui a pouco.';

    /** Names with bars, in a place of its own so that it scrolls and stays where it was. show([{ name, value }], what to say of none) */
    function pageList(label) {
        const node = el('div', { class: 'pages-list scrolls', tabindex: '0', role: 'group', 'aria-label': label });
        let drawn = null;
        return {
            node,
            show(rows, none) {
                const same = JSON.stringify([rows, none]);
                if (same === drawn) return;
                drawn = same;
                node.replaceChildren(rows.length ? bars(rows.map(row => ({ ...row, tone: '1' }))) : el('p', { class: 'soft' }, none));
            },
        };
    }

    const PERIODS = [[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']];
    /** The pages opened the most, for the days chosen. */
    function visitsCard() {
        const list = pageList('Páginas mais visitadas'), said = el('p', { class: 'soft' });
        let days = 7, latest = null;
        const picker = el('div', { class: 'parts always', role: 'group', 'aria-label': 'Período' }, ...PERIODS.map(([n, name]) => el('button', { type: 'button', value: n, onclick: () => { days = n; draw(); } }, name)));
        function draw() {
            for (const b of picker.children) b.setAttribute('aria-pressed', String(Number(b.value) === days));
            if (!latest) return;
            const { pages } = latest.periods.find(p => p.days === days);
            list.show(pages.map(({ name, visits }) => ({ name, value: visits })), 'Ainda não há visitas contadas neste período.');
            const total = pages.reduce((sum, p) => sum + p.visits, 0);
            const from = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            said.replaceChildren(...(total ? [`${number.format(total)} ${total === 1 ? 'visita' : 'visitas'} ao todo.`, ...(latest.since > from ? [' Só há números desde ', when(Date.parse(latest.since), day), '.'] : [])] : []));
        }
        follow('visits', 60 * 1000, (now) => {
            if (now) latest = now;
            else if (!latest) { list.show([], FAILED); return; }
            draw();
        });
        draw();
        return card('Páginas mais visitadas', picker, list.node, said);
    }

    /* ---- all together ------------------------------------------------------- */

    /** How many there are, the countries they are in and the globe, and under it the pages; it follows until the screen is left. */
    function onlineCards() {
        const pages = pageList('Páginas onde estão agora');
        const globe = makeGlobe();
        const total = el('strong', { class: 'online-total' }, '…'), words = el('span', { class: 'soft' }, 'A contar…'), list = el('ul', { class: 'online-list scrolls' });
        const said = el('p', { class: 'soft' }, 'Páginas do site abertas e à vista neste momento. Quem fecha ou muda de separador deixa de contar.');
        let chosen = null;
        function choose(code) {
            chosen = code;
            globe.turnTo(code);
            for (const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === code));
        }
        const row = ({ code, name, people }) => {
            const inside = [el('span', {}, name), el('strong', {}, number.format(people))];
            return el('li', {}, code ? el('button', { type: 'button', value: code, 'aria-pressed': String(code === chosen), onclick: (event) => choose(event.currentTarget.value === chosen ? null : code) }, ...inside) : el('div', {}, ...inside));
        };
        let drawn = '';
        followOnline(5000, (now) => {
            if (!now) { words.textContent = FAILED; if (!drawn) pages.show([], FAILED); return; }
            const places = now.countries.filter(c => c.code).length;
            total.textContent = number.format(now.total);
            words.textContent = now.total ? `${now.total === 1 ? 'pessoa' : 'pessoas'} no site${places ? `, em ${plural(places, 'país', 'países')}` : ''}` : 'Ninguém no site neste momento';
            pages.show(now.pages.map(({ name, people }) => ({ name: name || 'Página desconhecida', value: people })), 'Ninguém no site neste momento.');
            const same = JSON.stringify(now.countries);
            if (same === drawn) return;
            drawn = same;
            if (chosen && !now.countries.some(c => c.code === chosen)) choose(null);
            // Drawn again under somebody's finger or focus, it has to stay where they were.
            const focused = list.contains(document.activeElement) && document.activeElement.value;
            list.replaceChildren(...now.countries.map(row));
            if (focused) { const again = [...list.querySelectorAll('button')].find(b => b.value === focused); if (again) again.focus({ preventScroll: true }); }
            globe.show(now.countries);
        });
        const node = card(null, el('div', { class: 'online-top' }, el('h2', {}, el('span', { class: 'dot' }), 'No site agora'), el('p', { class: 'online-now' }, total, words)), globe.node, el('div', { class: 'online-where' }, list, said));
        node.classList.add('online');
        return [node, wide(card('Onde estão agora', el('p', { class: 'soft' }, 'Quantas pessoas estão em cada página neste momento.'), pages.node), visitsCard())];
    }

    Object.assign(window.Panel, { followOnline, onlineCards });
})();
