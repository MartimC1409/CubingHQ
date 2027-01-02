/* ============================================================
   The areas a run of the Scout covers: one at a time, or the whole site
   ------------------------------------------------------------
   `files` says where the agent starts, and which area a visitor's script
   error belongs to. `*` stands for anything but a slash; a trailing slash
   means the whole folder. An error goes to the first area that has its
   file. scripts/test_admin_report.js checks that every pattern still finds
   something.
   ============================================================ */
'use strict';

const AREAS = [
    { id: 'timer', name: 'Timer e estatísticas', files: ['timer.html', 'timer*.js', 'timer.css', 'ext-timers.js', 'cube-bt.js', 'cstimer-import.js', 'cube-stats.js', 'solve-analysis.js', 'scramble-engine.js', 'square1-drawer.js', 'ambient-noise.js', 'wake-lock.js'] },
    { id: 'vcube', name: 'Cubo virtual e 3D', files: ['vcube*.js', 'smartcube.js', 'gen3d*.js', 'guide*.js'] },
    { id: 'daily', name: 'Desafio diário e liga', files: ['daily.js', 'league.js', 'tr-league.js', 'collection.js', 'api/auth/_daily.js', 'api/auth/_league.js', 'api/auth/_coins.js', 'api/_lib/coins.js'] },
    { id: 'trainers', name: 'Treinos e algoritmos', files: ['tr-*.js', 'trainers.css', 'alg*.js', 'my-algs.js', 'zb-*.js', 'f2l-data.js', 'cross-solver.js', 'xcross-solver.js'] },
    { id: 'app', name: 'Aplicação principal, recordes, competições e notícias', files: ['index.html', 'app.js', 'home-today.js', 'world-records.js', 'record-format.js', 'news.js', 'comp-*.js', 'wca-countries.js'] },
    { id: 'fights', name: 'Batalhas e duelos', files: ['fight*.js', 'fight.css', 'api/fight/', 'api/battle.js', 'api/_lib/fights.js'] },
    { id: 'account', name: 'Conta, sincronização e perfil', files: ['sync.js', 'profile.js', 'account-tools.js', 'avatar-maker.js', 'safety.js', 'content-filter.js', 'nav-session.js', 'move*.js', 'move.html', 'api/auth/', 'api/social/'] },
    { id: 'i18n', name: 'Traduções', files: ['i18n*.js'] },
    { id: 'content', name: 'Guias, algoritmos e páginas legais', files: ['guides/', 'algorithms/', 'about.html', 'contact.html', 'privacy.html', 'cookies.html', 'terms.html'] },
    { id: 'quality', name: 'Acessibilidade, desempenho e modo offline', files: ['sw.js', 'manifest.webmanifest', 'install.js', 'sitemap.xml', 'robots.txt', 'mobile-nav.js', 'nav-menus.js', 'theme.js', 'motion.js', 'emerald-ui.js', 'cube-decor.js', 'consent.js', 'analytics.js', 'presence.js', 'errlog.js', 'bug-report.js', '*.css'] },
    { id: 'admin', name: 'O próprio painel', files: ['admin/', 'api/admin/'] },
    { id: 'api', name: 'Servidor e base de dados', files: ['api/', 'vercel.json'] },
];

// Not one of them: what a run, an idea or a change has when it is about more than one.
const WHOLE = { id: 'site', name: 'Todo o site' };
const nameOf = (id) => ([WHOLE, ...AREAS].find(area => area.id === id) || {}).name || id;

/** Where an agent can be sent, by its work. Bugs and ideas together are looked for one area at a time: over the whole site each is work enough. */
const placesFor = (work) => [...AREAS.map(area => area.id), ...{ bugs: ['auto', WHOLE.id], both: ['auto'], features: ['auto', WHOLE.id], change: [WHOLE.id] }[work]];

const matcher = (pattern) => new RegExp(`^${pattern.split('*').map(s => s.replace(/[.[\]]/g, '\\$&')).join('[^/]*')}${pattern.endsWith('/') ? '' : '$'}`);
const MATCHERS = AREAS.map(area => [area.id, area.files.map(matcher)]);

/** The id of the area a file belongs to, or null. */
function areaOf(file) {
    const found = MATCHERS.find(([, tests]) => tests.some(test => test.test(file)));
    return found ? found[0] : null;
}

module.exports = { AREAS, WHOLE, nameOf, placesFor, areaOf, matcher };
