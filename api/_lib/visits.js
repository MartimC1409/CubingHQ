/* ============================================================
   Which pages of the site are opened, and how often
   ------------------------------------------------------------
     coach/_visits/<day>/<page>   how many times it was opened that day

   Numbers and nothing else: not who, not from where, not what came
   before. The home page is several pages behind one address, told apart
   by the word after the #. A page that is not in the list is not
   counted, so nobody can fill the database with made-up ones.
   ============================================================ */
'use strict';

const rtdb = require('./rtdb.js');

const ROOT = 'coach/_visits';
const DAY = 24 * 60 * 60 * 1000;
const DAYS = 30;

/** [what it is kept as, how the panel calls it, its address as presence.js says it] */
const PAGES = [
    ['home', 'Página inicial', '/'],
    ['timer', 'Timer', '/timer.html'],
    ['simulation', 'Simulador de competição', '/#simulation'],
    ['stats', 'Perfil e estatísticas', '/#stats'],
    ['records', 'Recordes', '/#records'],
    ['sor', 'Sum of Ranks', '/#sor'],
    ['competitions', 'Competições', '/#competitions'],
    ['news', 'Notícias', '/#news'],
    ['algorithms', 'Algoritmos', '/#algorithms'],
    ['practice', 'Treino de algoritmos', '/#practice'],
    ['trainers', 'Treinos', '/#trainers'],
    ['tutorial', 'Tutorial', '/#tutorial'],
    ['vcube', 'Cubo virtual', '/#vcube'],
    ['gen3d', 'Gerar 3D', '/#gen3d'],
    ['battle', 'Battle', '/#battle'],
    ['fights', 'Cube Fights', '/#fights'],
    ['friends', 'Amigos', '/#friends'],
    ['profile', 'Perfil público de alguém', '/#u'],
    ['collection', 'Coleção', '/#collection'],
    ['guides', 'Guias: lista', '/guides/'],
    ['guide-solve', 'Guia: resolver o cubo', '/guides/how-to-solve-a-rubiks-cube.html'],
    ['guide-practise', 'Guia: como treinar', '/guides/how-to-practise-speedcubing.html'],
    ['guide-fingers', 'Guia: finger tricks', '/guides/finger-tricks.html'],
    ['guide-maintenance', 'Guia: cuidar do cubo', '/guides/speedcube-maintenance.html'],
    ['guide-first-comp', 'Guia: primeira competição', '/guides/first-wca-competition.html'],
    ['guide-nerves', 'Guia: nervos em competição', '/guides/competition-nerves.html'],
    ['guide-regulations', 'Guia: regulamento da WCA', '/guides/wca-regulations-explained.html'],
    ['guide-oll-pll', 'Guia: aprender OLL e PLL', '/guides/learn-oll-pll.html'],
    ['guide-methods', 'Guia: CFOP, Roux ou ZZ', '/guides/cfop-roux-zz.html'],
    ['guide-scrambles', 'Guia: scrambles da WCA', '/guides/how-wca-scrambles-work.html'],
    ['algs', 'Algoritmos 3x3: lista', '/algorithms/'],
    ['algs-2look', 'Algoritmos 3x3: 2-look', '/algorithms/2-look-oll-pll.html'],
    ['algs-f2l', 'Algoritmos 3x3: F2L', '/algorithms/f2l.html'],
    ['algs-oll', 'Algoritmos 3x3: OLL', '/algorithms/oll.html'],
    ['algs-pll', 'Algoritmos 3x3: PLL', '/algorithms/pll.html'],
    ['about', 'Sobre o site', '/about.html'],
    ['contact', 'Contacto', '/contact.html'],
    ['privacy', 'Política de privacidade', '/privacy.html'],
    ['cookies', 'Política de cookies', '/cookies.html'],
    ['terms', 'Termos de utilização', '/terms.html'],
    ['refunds', 'Reembolsos', '/refunds.html'],
];
const BY_ADDRESS = new Map(PAGES.map(([page, , address]) => [address, page]));
const NAMES = new Map(PAGES.map(([page, name]) => [page, name]));

const dateOf = (at) => new Date(at).toISOString().slice(0, 10);

/** What a page is kept as, or null for an address that is none of ours. */
function pageOf(address) {
    if (typeof address !== 'string') return null;
    const path = address.replace(/\/index\.html$/, '/');
    return BY_ADDRESS.get(path) || BY_ADDRESS.get(`${path}/`) || null;
}
const nameOf = (page) => NAMES.get(page) || null;

/** One more today. The database does the sum, so two at the same time are two. */
const add = (page) => rtdb.set(`${ROOT}/${dateOf(Date.now())}/${page}`, { '.sv': { increment: 1 } });

/** The days there are, of the last DAYS: { '2027-01-01': { timer: 12 } } */
async function days() {
    const all = (await rtdb.get(ROOT)) || {}, from = dateOf(Date.now() - (DAYS - 1) * DAY);
    return Object.fromEntries(Object.entries(all).filter(([date]) => date >= from));
}

/** The daily run's part: what is too old to be shown goes. */
async function prune() {
    const dates = Object.keys((await rtdb.get(ROOT, 'shallow=true')) || {}), from = dateOf(Date.now() - (DAYS - 1) * DAY);
    const old = dates.filter(date => date < from);
    if (old.length) await rtdb.patch(ROOT, Object.fromEntries(old.map(date => [date, null])));
}

module.exports = { PAGES, DAYS, DAY, dateOf, pageOf, nameOf, add, days, prune };
