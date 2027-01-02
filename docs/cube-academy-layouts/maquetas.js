/* The bar, the theme and the 3D pictures of the mockups. Nothing is saved
   and nothing is sent: what is marked here is gone on reload. */
'use strict';
(function () {
    const root = document.documentElement;
    const asked = new URLSearchParams(location.search).get('tema');
    root.dataset.theme = asked === 'light' || asked === 'dark' ? asked : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    root.dataset.accent = 'green';

    // guide-cube.js asks for its button names here.
    const WORDS = { 'tut.ctl.start': 'Voltar ao início', 'tut.ctl.prev': 'Movimento anterior', 'tut.ctl.next': 'Movimento seguinte', 'tut.ctl.play': 'Ver os movimentos', 'tut.ctl.pause': 'Pausa' };
    window.AppI18N = { t: (key, fallback) => WORDS[key] || fallback };

    const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const PLACES = [
        ['home', 'Início', 'home-primeira-visita.html', '<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/>'],
        ['learn', 'Aprender', 'learn-a-percurso.html', '<path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zm0 0v14"/>'],
        ['timer', 'Cronómetro', '../../timer.html', '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>'],
        ['compete', 'Competir', '../../index.html#simulation', '<path d="M5 22V3m0 1h13l-2.5 4L18 12H5"/>'],
        ['data', 'Dados', '../../index.html#records', '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'],
    ];
    const COLOURS = ['#FF6B35', '#F7C948', '#2ECC71', '#E74C3C', 'currentColor', '#3498DB', '#9B59B6', '#1ABC9C', '#FF6B35'];
    const logo = `<svg viewBox="0 0 32 32" aria-hidden="true">${COLOURS.map((c, i) => `<rect x="${2 + 10 * (i % 3)}" y="${2 + 10 * Math.floor(i / 3)}" width="8" height="8" rx="1.5" fill="${c}"${i === 4 ? ' opacity=".15"' : ''}/>`).join('')}</svg>`;
    const here = document.body.dataset.place;
    const links = pictures => PLACES.map(([id, name, href, d]) => `<a href="${href}"${id === here ? ' aria-current="page"' : ''}>${pictures ? icon(d) : ''}${name}</a>`).join('');
    document.body.insertAdjacentHTML('afterbegin', `<header class="m-bar"><div class="m-bar-in"><a class="m-brand" href="home-primeira-visita.html">${logo}<span>Cubing<b>HQ</b></span></a><nav aria-label="Principal">${links(false)}</nav><button type="button" class="m-theme"></button></div></header>`);
    document.body.insertAdjacentHTML('beforeend', `<nav class="m-dock" aria-label="Principal, telemóvel">${links(true)}</nav>`);
    const button = document.querySelector('.m-theme');
    const name = () => { button.textContent = root.dataset.theme === 'dark' ? 'Tema claro' : 'Tema escuro'; };
    button.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; name(); });
    name();

    /** Every [data-demo] becomes a cube of the site's own guide. */
    window.addEventListener('DOMContentLoaded', () => {
        for (const box of document.querySelectorAll('[data-demo]')) {
            const demo = box.dataset.demo ? window.GuideData.DEMOS[box.dataset.demo] : { setup: box.dataset.setup, alg: '', focus: 'all' };
            box.appendChild(window.GuideCube.create(demo, { small: !box.hasAttribute('data-controls'), label: box.dataset.label }).root);
        }
    });
})();
