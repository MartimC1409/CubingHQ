/* Tests that the guides open the trainer they talk about.

   "The look-ahead metronome" led to the list of every trainer, and the
   reader had to find it there. The links now carry the trainer's id
   (/#trainers/metro). An address with an id nobody has opens the list
   again and says nothing, so this is what notices when one changes.

   Run: node scripts/test_guide_trainer_links.js */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

/** id → the key of its title, for every trainer in a script index.html loads. */
const trainers = new Map();
for (const [, file] of read('index.html').matchAll(/<script[^>]* src="\/?(tr-[a-z]+\.js)/g)) {
    for (const [, id, title] of read(file).matchAll(/TR\.register\(\{ id: '([^']+)',[^}]*?\btitle: '([^']+)'/g)) trainers.set(id, title);
}
check(`the trainers are found (${trainers.size})`, trainers.size >= 15);

const found = /const trainer = \/(.+)\/\.exec\(hash\);/.exec(read('app.js'));
check('app.js opens one trainer by its address', !!found);
const route = new RegExp(found ? found[1] : '$^');

/* ---- every link to a trainer, in every guide and algorithm page -------- */

const main = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const links = (html) => [...main(html).matchAll(/<a\b[^>]*href="\/(#trainers[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map(([, hash, text]) => ({ hash, text: text.replace(/\s+/g, ' ') }));
const idOf = (hash) => (route.exec(hash) || [])[1];

for (const dir of ['guides', 'algorithms']) {
    for (const file of fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.html'))) {
        for (const { hash, text } of links(read(`${dir}/${file}`))) {
            check(`${dir}/${file}: "${text}" opens a trainer that exists`, trainers.has(idOf(hash)), hash);
        }
    }
}

/* ---- and it is the right one -------------------------------------------- */

const practise = read('guides/how-to-practise-speedcubing.html'), fingers = read('guides/finger-tricks.html');
const opens = (html, text) => { const link = links(html).find(l => l.text === text); return link && trainers.get(idOf(link.hash)); };
check('the drill with a metronome opens the metronome', opens(practise, 'look-ahead metronome') === 'met.title');
check('the slow motion is in the algorithm sets', opens(fingers, 'algorithm sets') === 'alg.title');

const block = (/<h2 id="now">Train this now<\/h2>([\s\S]*?)<div class="page-next">/.exec(practise) || [])[1] || '';
check('the practice guide ends with three things to train', (block.match(/<li><a /g) || []).length === 3);
check('...the timer', /<a href="\/timer\.html">/.test(block));
check('...the metronome', opens(`<main>${block}</main>`, 'Look-ahead metronome') === 'met.title');
check('...and today\'s training', opens(`<main>${block}</main>`, 'Today\'s training') === 'evo.plan.title');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
