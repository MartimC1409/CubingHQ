/* ============================================================
   CubingHQ — Motion layer
   ------------------------------------------------------------
   Scroll reveals for the home page's section headings and cards,
   and the cursor spotlight on the bento cards. No library: an
   IntersectionObserver adds a class and CSS does the rest
   (emerald-ui.css, "Scroll reveal").

   This used to load GSAP and its ScrollTrigger plugin from a CDN —
   two more third-party requests on every visit, one after the
   other, for an effect a class and a transition already give.

   Respects prefers-reduced-motion (nothing is hidden or animated),
   and nothing is hidden at all unless this script runs.
   ============================================================ */
(function () {
    'use strict';

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---------- Bento cursor spotlight ----------
    // Each grid lights its cards from wherever the pointer is: the home's
    // tool cards (.hx-bento) and the older bento grid.
    const SPOT = [['.hx-bento', '.hx-card'], ['.bento-grid', '.bento-card']];

    function initSpotlight() {
        for (const [gridSel, cardSel] of SPOT) {
            const grid = document.querySelector(gridSel);
            if (grid) spotlight(grid, cardSel);
        }
    }

    function spotlight(grid, cardSel) {
        grid.addEventListener('pointermove', (e) => {
            for (const card of grid.querySelectorAll(cardSel)) {
                const r = card.getBoundingClientRect();
                card.style.setProperty('--mx', `${e.clientX - r.left}px`);
                card.style.setProperty('--my', `${e.clientY - r.top}px`);
            }
        }, { passive: true });
    }

    // ---------- Scroll reveal ----------
    // The hero animates itself (CSS entrance animations); these are the
    // things further down that rise as they come into view.
    const SCROLL_SEL = '.bento-card, .lu-section-head, .home-editorial, .hx-head, .hx-card, .hx-mini, .hx-step, .hx-cta';

    function initReveal() {
        const els = document.querySelectorAll(SCROLL_SEL);
        if (!els.length || !('IntersectionObserver' in window)) return;

        // Once it has risen, an element goes back to its own styles: the
        // reveal transition must not linger on the cards' hover effects.
        const settle = (el) => {
            el.classList.remove('pre-reveal', 'revealed');
            el.style.removeProperty('--reveal-delay');
        };

        const io = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const el = entry.target;
                io.unobserve(el);
                el.classList.add('revealed');
                // The card's own transform transition, not one bubbling up
                // from something inside it.
                const onEnd = (e) => {
                    if (e.target !== el || e.propertyName !== 'transform') return;
                    el.removeEventListener('transitionend', onEnd);
                    settle(el);
                };
                el.addEventListener('transitionend', onEnd);
                setTimeout(() => settle(el), 1400);   // in case no transition runs
            }
        }, { rootMargin: '0px 0px -10% 0px' });

        els.forEach((el, i) => {
            el.classList.add('pre-reveal');
            // Cards in a row arrive one after another.
            el.style.setProperty('--reveal-delay', `${(i % 3) * 70}ms`);
            io.observe(el);
        });

        // Printing (and "save as PDF") must not leave anything invisible.
        window.addEventListener('beforeprint', () => els.forEach(settle));
    }

    function init() {
        initSpotlight();
        if (!reduced) initReveal();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
