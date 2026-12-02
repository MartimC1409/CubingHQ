/* Tests that the site presents itself as what it is: a hub for speedcubers.

   CubingHQ is a cubing HQ — timer, records and rankings, competitions,
   algorithms, live races — not a competition simulator or a training
   coach. The page title, the share card text and the installed-app name
   all said "WCA Competition Simulator", and the home hero sold the
   simulator alone. The simulator is one tool among the others now.

   Run: node scripts/test_home_hub.js */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

const index = read('index.html');
const manifest = JSON.parse(read('manifest.webmanifest'));
const title = (index.match(/<title>([^<]*)<\/title>/) || ['', ''])[1];

check('the page title calls CubingHQ the speedcubing HQ', /speedcubing HQ/.test(title), title);
check('nothing on the home calls it a competition simulator site',
    !/WCA Competition Simulator/.test(index));
check('the installed app has the same name', /speedcubing HQ/.test(manifest.name), manifest.name);
check('...and a hub description', !/Simulate real WCA competition rounds/.test(manifest.description));
check('the share card script says the same',
    /"The speedcubing HQ"/.test(read('scripts/make_og_image.py')));

const about = read('about.html');
check('the About page opens by calling it a headquarters for speedcubers',
    /class="page-lede">CubingHQ is a headquarters for speedcubers/.test(about));
check('...and lists the simulator as one tool among the others',
    /<h3>Competition simulator<\/h3>/.test(about) && !/That is what CubingHQ is for/.test(about));

// The gold plate is the newest world record, kept current from the daily data.
for (const id of ['vg-wr-plate', 'vg-wr-what', 'vg-wr-value', 'vg-wr-who', 'vg-wr-list', 'vg-stat-ranked']) {
    check(`the home hero has #${id}`, index.includes(`id="${id}"`));
}
const app = read('app.js');
check('app.js fills the plate after load', /refreshLatestRecords\(\)\.catch/.test(app));
check('...from the newest holder of a shared record',
    /list\.reduce\(\(a, b\) => \(String\(b\.date/.test(app));
check('...and the ranked count from the daily summary', /fetch\('data\/meta\.json'\)/.test(app));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
