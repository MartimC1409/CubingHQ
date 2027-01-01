/* Tests the way from "Competition day" to the Simulator: the button fills in
   the WCA ID and the competition and looks both up, nothing starts by
   itself, and a simulation under way is not dropped without asking.

   The code is taken from app.js, and the page of tr-comp.js is mounted on a
   stand-in element.

   Run: node scripts/test_sim_from_compday.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, extra) { if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra !== undefined ? ` — ${JSON.stringify(extra)}` : '')); } }

const app = read('app.js'), html = read('index.html');
/** A function of app.js, whole, from its name. */
function grab(name) {
    const m = new RegExp(`\\n    function ${name}\\([\\s\\S]*?\\n    }\\n`).exec(app);
    return m ? m[0] : '';
}

/* ---- opening the Simulator -------------------------------------------------- */
function boot({ active = false, agree = true, view = 'trainers', saved = null } = {}) {
    const log = [], nodes = {};
    const $ = sel => nodes[sel] || (nodes[sel] = { value: 'before', textContent: '', hidden: true, style: {} });
    const state = { currentView: view, scrambles: active ? ['a', 'b'] : [], currentSolve: active ? 1 : 0, numSolves: active ? 2 : 5, solves: active ? [{ time: 9 }] : [], playerData: { old: true }, wcifData: { old: true }, compId: 'Old2026', compName: 'Old 2026' };
    const box = {
        $, state, i18nT: (k, d) => d,
        window: { confirm: () => { log.push('confirm'); return agree; }, scrollTo: () => {}, TR: { load: (k, d) => (k === 'compday' && saved) || d } },
        switchView: v => { log.push('view:' + v); state.currentView = v; }, clearSimState: () => log.push('clear'), updateEventCompInfo: () => {},
        lookupCompetition: () => log.push('comp:' + $('#comp-id').value), lookupWCAProfile: () => log.push('person:' + $('#wca-id').value),
        startSimulation: () => log.push('START'), handleSetupSubmit: () => log.push('START'),
    };
    vm.runInNewContext(`${grab('isSimulationActive')}${grab('prepareSimulation')}${grab('savedCompDay')}${grab('renderSavedComp')}
        this.go = typeof prepareSimulation === 'function' ? prepareSimulation : () => {};
        this.show = typeof renderSavedComp === 'function' ? renderSavedComp : () => {};`, box);
    return { box, log, $, state };
}
{
    const { box, log, $, state } = boot();
    box.go('PortoOpen2027', '2019SILV01');
    check('both fields are filled in', $('#comp-id').value === 'PortoOpen2027' && $('#wca-id').value === '2019SILV01', [$('#comp-id').value, $('#wca-id').value]);
    check('the Simulator opens and both are looked up', ['view:setup', 'comp:PortoOpen2027', 'person:2019SILV01'].every(x => log.includes(x)), log);
    check('the simulation does not start by itself', !log.includes('START'), log);
    check('nothing to ask when there is no simulation', !log.includes('confirm'));
    check('what was loaded before cannot be used while the new one comes', state.playerData === null && state.wcifData === null && state.compId === '' && state.compName === '');
}
{
    const { box, log, $, state } = boot({ active: true, agree: false });
    box.go('PortoOpen2027', '2019SILV01');
    check('under way, and the answer is no: nothing changes', log.join() === 'confirm' && state.solves.length === 1 && state.scrambles.length === 2 && state.compId === 'Old2026' && $('#comp-id').value === 'before', log);
}
{
    const { box, log, state } = boot({ active: true, agree: true });
    box.go('PortoOpen2027', '2019SILV01');
    check('under way, and the answer is yes: it is dropped, also from the device', log[0] === 'confirm' && log.includes('clear') && state.scrambles.length === 0 && state.solves.length === 0 && log.includes('view:setup') && !log.includes('START'), log);
}
{
    const { box, log, $ } = boot({ view: 'setup' });
    box.go('PortoOpen2027', '');
    check('without a WCA ID the one in the field stays', $('#wca-id').value === 'before' && !log.some(x => /^person/.test(x)) && log.includes('comp:PortoOpen2027'), log);
}

/* ---- the shortcut in the Simulator ------------------------------------------- */
{
    const none = boot(); none.box.show();
    check('no competition kept: no shortcut', none.$('#saved-comp').hidden === true);
    const one = boot({ saved: { id: 'PortoOpen2027', name: 'Porto <Open> 2027', wcaId: '2019SILV01' } }); one.box.show();
    check('a competition kept: a shortcut with its name', one.$('#saved-comp').hidden === false && one.$('#saved-comp-name').textContent === 'Porto <Open> 2027');
    check('the page has the shortcut, hidden, and it does not send the form', /id="saved-comp" hidden>\s*<button type="button"[^>]*id="saved-comp-btn"/.test(html) && html.includes('id="saved-comp-name"'));
}

/* ---- the button in Competition day ----------------------------------------------- */
{
    const TR = require(path.join(ROOT, 'tr-core.js')), calls = [], on = {};
    const day = { id: 'PortoOpen2027', name: 'Porto Open 2027', wcaId: '2019SILV01', registered: true, groups: false, events: ['333'], mine: [], all: [], at: 0 };
    global.TR = TR; global.document = { documentElement: {} };
    global.AppI18N = { t: k => k, locale: () => 'en', base: () => 'en' };
    global.Simulator = { prepare: (...a) => calls.push(a) };
    TR.load = (k, d) => (k === 'compday' ? day : d);
    require(path.join(ROOT, 'tr-comp.js'));
    const el = { innerHTML: '', querySelector: () => null, addEventListener: (k, f) => (on[k] = on[k] || []).push(f) };
    const page = TR.trainers.find(d => d.id === 'compday').mount(el);
    check('Competition day has the button', /<button[^>]*data-a="sim"[^>]*>sim\.thisComp<\/button>/.test(el.innerHTML));
    const b = { dataset: { a: 'sim' } };
    on.click.forEach(f => f({ target: { closest: s => (s === 'button' ? b : null) } }));
    check('it hands over the competition and the WCA ID it was opened with', JSON.stringify(calls) === '[["PortoOpen2027","2019SILV01"]]', calls);
    page.leave();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
