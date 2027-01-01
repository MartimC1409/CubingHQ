/* Tests the WCA profile page (#stats): the address names the competitor
   (#stats/2023CARV02), changing it shows somebody else, anybody in the WCA
   database can be searched by name or WCA ID, and looking at somebody never
   changes the person the Simulator and the battle chat use.

   The code is taken from app.js and run on a stand-in page and WCA API.

   Run: node scripts/test_stats_profile.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

const app = read('app.js'), html = read('index.html');
/** A function of app.js, whole, from its name. */
function grab(name) {
    const m = new RegExp(`\\n    (?:async )?function ${name}\\([\\s\\S]*?\\n    }\\n`).exec(app);
    return m ? m[0] : '';
}
const from = app.indexOf('    // ========== WCA PROFILE PAGE ==========');
const PAGE = from === -1 ? '' : app.slice(from, app.indexOf('    // ========== WCA API: PERSON LOOKUP ==========', from));
check('app.js has the profile page', PAGE);

const person = (id, name, records) => ({
    person: { wca_id: id, name, gender: 'f', country: { name: 'Portugal', iso2: 'PT' }, avatar: { is_default: true } },
    competition_count: 4, medals: { gold: 1, silver: 2, bronze: 0 },
    personal_records: records || { '333': { single: { best: 812, world_rank: 90, country_rank: 2 } } },
});
const PEOPLE = {
    '2019SILV01': person('2019SILV01', 'Ana Silva'),
    '2020COST02': person('2020COST02', 'Rui Costa'),
    '2024NOVO01': person('2024NOVO01', 'Nova Pessoa', {}),
    '2007VELH01': person('2007VELH01', 'Velha Guarda', {
        '333ft': { single: { best: 3012, world_rank: 50, country_rank: 0 } },
        '333mbo': { single: { best: 1950503600, world_rank: 8, country_rank: 1 } },
    }),
};

function boot({ hash = '#stats', me = null, people = PEOPLE, search = {} } = {}) {
    const nodes = {}, asked = [], waiting = {};
    const el = () => {
        const on = {};
        const n = { value: '', textContent: '', style: {}, hidden: false, children: [], on, addEventListener: (t, f) => { on[t] = f; }, appendChild: c => n.children.push(c), focus: () => { n.focused = true; }, querySelector: () => null };
        let inner = '';
        Object.defineProperty(n, 'innerHTML', { get: () => inner, set: v => { inner = String(v); n.children = []; } });
        return n;
    };
    const $ = sel => nodes[sel] || (nodes[sel] = el());
    const state = { userProfile: me && { wca_id: me }, playerWcaId: '', playerName: '', playerData: null, currentView: 'home' };
    const location = { hash };
    const box = {
        $, state, console: { error() {} }, Map, encodeURIComponent, URLSearchParams,
        WCA_API: 'https://wca', EVENT_NAMES: require('../record-format.js').EVENT_NAMES,
        esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
        i18nT: (k, d) => d, formatTime: s => s.toFixed(2), decodeMBLD: v => 'mbld' + v, countryFlagImg: c => `[${c}]`,
        showToast() {}, updatePRDisplay() {}, HASH_TO_VIEW: {}, isSimulationActive: () => false,
        switchView: v => { state.currentView = v; },
        document: { createElement: el },
        window: { location }, history: { replaceState: (a, b, url) => { location.hash = url; } },
        fetch: async url => {
            asked.push(url);
            const q = /\/search\/users\?(.*)$/.exec(url);
            if (q) {
                const found = search[new URLSearchParams(q[1]).get('q')];
                if (!found) throw new Error('offline');
                return { ok: true, status: 200, json: async () => ({ result: found }) };
            }
            const id = url.split('/').pop();
            if (waiting[id]) await waiting[id];
            if (people === null) throw new Error('offline');
            return people[id] ? { ok: true, status: 200, json: async () => people[id] } : { ok: false, status: 404 };
        },
    };
    vm.runInNewContext(`${PAGE}${grab('lookupWCAProfile')}${grab('handleHashRoute')}
        this.route = handleHashRoute; this.lookup = lookupWCAProfile;
        this.search = typeof searchStatsPeople === 'function' ? searchStatsPeople : () => {};
        this.signedIn = typeof refreshStatsOwner === 'function' ? refreshStatsOwner : () => {};`, box);
    const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
    return { box, $, state, location, asked, waiting, tick, shown: () => ($('#stats-content').style.display === 'block' ? $('#stats-name').textContent : null), go: async h => { location.hash = h; box.route(); await tick(); } };
}

(async () => {
    {
        const p = boot({ me: '2019SILV01' });
        await p.go('#stats');
        check('#stats on its own is my profile, and the address says whose', p.shown() === 'Ana Silva' && p.location.hash === '#stats/2019SILV01', p.location.hash);
        check('...with the account buttons, and no way to where I already am', p.$('#logout-container').style.display !== 'none' && p.$('#stats-mine').style.display === 'none');
        await p.go('#stats/2020cost02');
        check('another ID in the address shows that competitor', p.shown() === 'Rui Costa' && p.$('#stats-wcaid').textContent === '2020COST02' && p.state.currentView === 'statistics', p.shown());
        check('...written as the WCA writes it', p.location.hash === '#stats/2020COST02', p.location.hash);
        check('...without my account buttons, and with the way back to mine', p.$('#logout-container').style.display === 'none' && p.$('#stats-mine').style.display !== 'none' && p.$('#stats-mine').href === '#stats/2019SILV01');
        check('...and the Simulator still has nobody else', p.state.playerWcaId === '' && p.state.playerData === null);
        await p.box.lookup('2019SILV01', true);
        check('my own records arriving later do not take the page over', p.shown() === 'Rui Costa' && p.state.playerWcaId === '2019SILV01', p.shown());
    }
    {
        const p = boot();
        await p.go('#stats');
        check('nobody signed in: an invitation, not a profile', p.shown() === null && p.$('#stats-placeholder').style.display === 'block' && p.location.hash === '#stats' && p.asked.length === 0);
        p.state.userProfile = { wca_id: '2019SILV01' };
        p.box.signedIn(); await p.tick();
        check('the sign-in arriving later brings my profile', p.shown() === 'Ana Silva');
    }
    {
        const p = boot();
        await p.go('#stats/2019SILV01');
        check('a shared address works without an account', p.shown() === 'Ana Silva' && p.$('#logout-container').style.display === 'none');
        await p.go('#stats/1999NADA01');
        check('an ID that does not exist says so, and shows nobody', p.shown() === null && /No WCA competitor/.test(p.$('#stats-status').textContent), p.$('#stats-status').textContent);
        const before = p.asked.length;
        await p.go('#stats/<img src=x>');
        check('something that is not an ID is not even asked for', p.shown() === null && p.state.currentView === 'statistics' && p.asked.length === before && /No WCA competitor/.test(p.$('#stats-status').textContent));
        await p.go('#stats/2024NOVO01');
        check('no official results yet: the table says so', p.shown() === 'Nova Pessoa' && /No official results yet/.test(p.$('#stats-pr-body').innerHTML));
        await p.go('#stats/2007VELH01');
        const rows = p.$('#stats-pr-body').children.map(r => r.innerHTML).join('');
        check('events the WCA no longer holds have a name', /3x3 With Feet/.test(rows) && !/>333/.test(rows), rows);
        check('...the old multi-blind is solved out of attempted', />4\/5</.test(rows) && !/#0/.test(rows), rows);
    }
    {
        const p = boot({ people: null });
        await p.go('#stats/2019SILV01');
        check('the WCA not answering is not "does not exist"', p.shown() === null && /did not answer/.test(p.$('#stats-status').textContent), p.$('#stats-status').textContent);
    }
    {
        const p = boot();
        let free; p.waiting['2019SILV01'] = new Promise(r => { free = r; });
        await p.go('#stats/2019SILV01'); await p.go('#stats/2020COST02');
        free(); await p.tick();
        check('a slow answer does not replace a newer one', p.shown() === 'Rui Costa', p.shown());
    }
    {
        const two = [{ wca_id: '2019SILV01', name: 'Ana <b>Silva', country_iso2: 'PT' }, { name: 'No ID yet' }, { wca_id: '2020SILV02', name: 'Rui Silva', country_iso2: 'BR' }];
        const p = boot({ search: { 'silva & co': two, costa: [{ wca_id: '2020COST02', name: 'Rui Costa', country_iso2: 'PT' }], ninguem: [] } });
        await p.box.search('  silva & co '); await p.tick();
        const list = p.$('#stats-results').innerHTML;
        check('a name asks the whole WCA database', p.asked.some(u => /\/search\/users\?q=silva%20%26%20co&persons_table=true$/.test(u)), p.asked);
        check('...and lists who it found, each one a link', /href="#stats\/2019SILV01"/.test(list) && /href="#stats\/2020SILV02"/.test(list) && (list.match(/<a /g) || []).length === 2, list);
        check('...with the names as text', list.includes('Ana &lt;b&gt;Silva'));
        await p.box.search('costa'); await p.tick();
        check('only one found: straight to it', p.location.hash === '#stats/2020COST02');
        await p.box.search('ninguem'); await p.tick();
        check('nobody found: it says so', /No competitor found/.test(p.$('#stats-status').textContent) && p.$('#stats-results').innerHTML === '');
        await p.box.search('offline'); await p.tick();
        check('search not answering: it says so', /did not answer/.test(p.$('#stats-status').textContent));
        const before = p.asked.length;
        await p.box.search('2019silv01'); await p.tick();
        check('a WCA ID goes straight to the profile', p.location.hash === '#stats/2019SILV01' && p.asked.length === before);
    }

    check('the page has the search', /<form[^>]*id="stats-search"/.test(html) && html.includes('id="stats-results"') && /id="stats-status"[^>]*role="status"/.test(html));
    check('the right view before the first paint', /\^#stats\\\//.test(html));
    check('opening the page from a button names the competitor too', /statsHash\(\)/.test(grab('switchView')));
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
