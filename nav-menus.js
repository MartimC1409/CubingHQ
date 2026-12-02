/* ============================================================
   CubingHQ — grouped navigation menus (desktop)
   ------------------------------------------------------------
   Twelve buttons in one row only fitted as a strip of unlabelled
   icons on most laptops. They are grouped into three menus in the
   markup — Train, Compete, Data — each a .nav-group holding a
   trigger (.nav-group-btn) and the original buttons (.nav-menu).

   The buttons inside are the same elements with the same ids as
   before, so every click handler app.js and timer.html attach to
   them keeps working; this file only opens and closes the menus.
   On phones mobile-nav.js takes the buttons out of the groups and
   lays them out as the tab bar and the "More" sheet, so nothing
   here runs below its breakpoint.

   A disclosure pattern rather than an ARIA menu: each trigger is a
   button with aria-expanded that shows a group of ordinary buttons.
   Click or Enter opens; Escape, a click elsewhere or choosing an
   item closes; ArrowDown/ArrowUp move through the items.
   ============================================================ */
(function () {
    'use strict';

    const DESKTOP = '(min-width: 851px)';

    function init() {
        const nav = document.getElementById('nav-links');
        if (!nav) return;
        const groups = Array.prototype.slice.call(nav.querySelectorAll('.nav-group'));
        if (!groups.length) return;

        const desktop = () => !window.matchMedia || window.matchMedia(DESKTOP).matches;
        const trigger = (g) => g.querySelector('.nav-group-btn');
        const menu = (g) => g.querySelector('.nav-menu');
        const items = (g) => Array.prototype.slice.call(menu(g).querySelectorAll('button, a'))
            .filter((el) => !el.disabled && el.offsetParent !== null);

        let open = null;

        function close(g, refocus) {
            if (!g) return;
            g.classList.remove('open');
            trigger(g).setAttribute('aria-expanded', 'false');
            if (open === g) open = null;
            if (refocus) trigger(g).focus();
        }

        function show(g) {
            if (open && open !== g) close(open);
            g.classList.add('open');
            trigger(g).setAttribute('aria-expanded', 'true');
            open = g;
        }

        function move(g, step) {
            const list = items(g);
            if (!list.length) return;
            const at = list.indexOf(document.activeElement);
            const next = at === -1 ? (step > 0 ? 0 : list.length - 1)
                : (at + step + list.length) % list.length;
            list[next].focus();
        }

        groups.forEach((g) => {
            const btn = trigger(g);
            if (!btn || !menu(g)) return;

            btn.addEventListener('click', (e) => {
                if (!desktop()) return;
                e.stopPropagation();
                if (g.classList.contains('open')) close(g);
                else show(g);
            });

            btn.addEventListener('keydown', (e) => {
                if (!desktop()) return;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    show(g);
                    move(g, e.key === 'ArrowDown' ? 1 : -1);
                }
            });

            menu(g).addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    move(g, e.key === 'ArrowDown' ? 1 : -1);
                } else if (e.key === 'Home' || e.key === 'End') {
                    e.preventDefault();
                    const list = items(g);
                    if (list.length) list[e.key === 'Home' ? 0 : list.length - 1].focus();
                }
            });

            // Choosing an item closes the menu. The item's own handler
            // (switchView, or a page change) has already run by then.
            menu(g).addEventListener('click', (e) => {
                if (e.target.closest('button, a')) close(g);
            });

            // Tabbing out of a group closes it.
            g.addEventListener('focusout', (e) => {
                if (open === g && !g.contains(e.relatedTarget)) close(g);
            });
        });

        document.addEventListener('click', (e) => {
            if (open && !open.contains(e.target)) close(open);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && open) {
                const g = open;
                close(g, g.contains(document.activeElement));
            }
        });
        // Crossing into the phone layout hands the buttons to mobile-nav.js.
        window.addEventListener('resize', () => { if (open && !desktop()) close(open); });

        /* ---- the trigger shows where you are, and what is waiting ---- */

        // The group holding the current view lights up its trigger, so a
        // closed menu still says which section you are in.
        function syncCurrent() {
            groups.forEach((g) => {
                const current = !!menu(g).querySelector('.nav-btn.active');
                g.classList.toggle('is-current', current);
                if (current) trigger(g).setAttribute('aria-current', 'true');
                else trigger(g).removeAttribute('aria-current');
            });
        }

        // A pending friend request shows as a badge on the Friends button;
        // inside a closed menu nobody would see it, so the group carries a
        // dot while the badge is showing.
        function syncBadges() {
            groups.forEach((g) => {
                const badge = menu(g).querySelector('.friends-nav-badge');
                const showing = !!badge && badge.style.display !== 'none' && badge.textContent.trim() !== '0';
                g.classList.toggle('has-badge', showing);
            });
        }

        const watcher = new MutationObserver(() => { syncCurrent(); syncBadges(); });
        groups.forEach((g) => watcher.observe(menu(g), {
            subtree: true, attributes: true, attributeFilter: ['class', 'style'],
            childList: true, characterData: true,
        }));
        syncCurrent();
        syncBadges();

        window.NavMenus = { close: () => close(open) };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
