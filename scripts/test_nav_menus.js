/* Tests the grouped navigation: Train, Compete and Data.

   The nav buttons moved inside three menus. They are the same elements
   with the same ids, so the click handlers app.js and timer.html attach
   by id keep working — which only holds while both pages group the
   same buttons the same way, each menu is wired to its trigger, and
   the scripts that move the buttons on phones load in the right order.

   Run: node scripts/test_nav_menus.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}
function eq(label, got, want) {
    check(label, JSON.stringify(got) === JSON.stringify(want),
        `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const GROUPS = {
    train: ['nav-timer-btn', 'nav-simulation-btn', 'nav-algorithms-btn', 'nav-trainers-btn', 'nav-tutorial-btn', 'nav-vcube-btn', 'nav-generate-btn'],
    compete: ['nav-battle-btn', 'nav-fights-btn', 'nav-friends-btn'],
    data: ['nav-records-btn', 'nav-sor-btn', 'nav-competitions-btn'],
};

/** The markup of one .nav-group, from its opening tag to its menu's end. */
function groupBlock(html, key) {
    const start = html.indexOf(`<div class="nav-group" data-group="${key}">`);
    if (start === -1) return null;
    const next = html.indexOf('<div class="nav-group"', start + 1);
    const login = html.indexOf('id="nav-login-btn"', start);
    const end = Math.min(...[next, login].filter(i => i !== -1));
    return html.slice(start, end);
}

const i18n = read('i18n.js');

for (const page of ['index.html', 'timer.html']) {
    const html = read(page);
    const nav = html.slice(html.indexOf('id="nav-links"'), html.indexOf('id="theme-toggle"'));

    eq(`${page}: the three groups, in order`,
        [...nav.matchAll(/class="nav-group" data-group="([a-z]+)"/g)].map(m => m[1]),
        ['train', 'compete', 'data']);

    for (const [key, ids] of Object.entries(GROUPS)) {
        const block = groupBlock(html, key);
        check(`${page}: has the ${key} group`, !!block);
        if (!block) continue;

        const trigger = (block.match(/<button[^>]*class="nav-btn nav-group-btn"[^>]*>/) || [''])[0];
        check(`${page}: ${key} has a trigger button`, !!trigger);
        check(`${page}: ...that starts closed`, /aria-expanded="false"/.test(trigger), trigger);
        check(`${page}: ...and controls its own menu`,
            trigger.includes(`aria-controls="nav-menu-${key}"`) && block.includes(`id="nav-menu-${key}"`), trigger);
        check(`${page}: ...whose id is not mistaken for a nav button`,
            !/id="nav-[a-z-]+-btn"/.test(trigger), trigger);
        check(`${page}: ...and is labelled in both languages`,
            block.includes(`data-i18n="nav.group.${key}"`) &&
            (i18n.match(new RegExp(`'nav\\.group\\.${key}':`, 'g')) || []).length === 2);

        const menu = block.slice(block.indexOf(`id="nav-menu-${key}"`));
        eq(`${page}: the ${key} menu holds its buttons, in order`,
            [...menu.matchAll(/id="(nav-[a-z]+-btn)"/g)].map(m => m[1]), ids);
    }

    // Home and Login stay outside the menus, on the bar itself.
    const firstGroup = nav.indexOf('class="nav-group"');
    check(`${page}: Home stays on the bar, before the menus`,
        nav.indexOf('id="nav-home-btn"') !== -1 && nav.indexOf('id="nav-home-btn"') < firstGroup);
    check(`${page}: Login stays on the bar, after them`,
        nav.indexOf('id="nav-login-btn"') > nav.lastIndexOf('class="nav-menu"'));

    // The guides are the written part of the site. They were linked only from
    // the footer and the end of the home page; they are on the bar now, as a
    // real link, so a crawler follows it too.
    const guides = nav.indexOf('<a class="nav-btn" id="nav-guides-btn" href="/guides/"');
    check(`${page}: Guides is on the bar, before the menus, as a link`, guides !== -1 && guides < firstGroup);

    const menus = html.indexOf('<script src="nav-menus.js?v=');
    const mobile = html.indexOf('<script src="mobile-nav.js?v=');
    check(`${page}: loads nav-menus.js`, menus !== -1);
    check(`${page}: ...before mobile-nav.js`, menus !== -1 && mobile !== -1 && menus < mobile);
}

/* ---- phones: the tab bar still finds its buttons ------------------ */

const mobileNav = read('mobile-nav.js');
const primary = (mobileNav.match(/const PRIMARY_IDS = \[([\s\S]*?)\];/) || ['', ''])[1]
    .match(/'([a-z-]+)'/g).map(s => s.slice(1, -1));
eq('the tab bar keeps its four tabs', primary,
    ['nav-home-btn', 'nav-timer-btn', 'nav-simulation-btn', 'nav-algorithms-btn']);
check('mobile-nav.js opens the groups up rather than moving them whole',
    /function flatItems\(\)/.test(mobileNav) && /classList\.contains\('nav-group'\)/.test(mobileNav));
check('...and puts each button back where it came from',
    /parent\.insertBefore\(el, next\)/.test(mobileNav));

const css = read('emerald-ui.css');
check('the groups dissolve on phones even without the script',
    /@media \(max-width: 850px\) \{[\s\S]{0,200}\.nav-group,\s*\.nav-menu \{ display: contents; \}/.test(css));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
