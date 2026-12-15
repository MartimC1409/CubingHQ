/* Tests the pages whose scripts load when opened (lazy-views.js).

     - index.html: the Trainers and Gerar 3D scripts are inside their
       <template id="lazy-…">, none of them outside; what they need at
       load (algorithms, progress, zb-core, cube-bt, the cube model) is
       still loaded up front; lazy-views.js comes before app.js;
     - app.js opens both views through openLazyView, and no other
       script loaded up front reaches into them;
     - the loader: adds a group's scripts once, in order, not async,
       settles after the last one, and can try again after an error.

   Run: node scripts/test_lazy_views.js */

'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function check(label, cond, extra) {
    if (cond) pass++; else { fail++; console.error(`FAIL ${label}` + (extra ? ` — ${extra}` : '')); }
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const tpl = name => { const m = html.match(new RegExp(`<template id="lazy-${name}">([\\s\\S]*?)</template>`)); return m ? m[1] : ''; };
const srcsIn = text => Array.from(text.matchAll(/<script src="([^"?]+)\?v=/g)).map(m => m[1]);
const outside = html.replace(/<template id="lazy-[\s\S]*?<\/template>/g, '');
const eager = srcsIn(outside);

const groups = {
    trainers: fs.readdirSync(ROOT).filter(f => /^tr-.*\.js$/.test(f)),
    gen3d: fs.readdirSync(ROOT).filter(f => /^gen3d.*\.js$/.test(f)),
};
for (const [name, files] of Object.entries(groups)) {
    const inside = srcsIn(tpl(name));
    check(`${name}: every script is in its template`, files.every(f => inside.includes(f)), files.filter(f => !inside.includes(f)).join());
    check(`${name}: none loads up front`, files.every(f => !eager.includes(f)), files.filter(f => eager.includes(f)).join());
}
check('trainers: tr-core first in its group', srcsIn(tpl('trainers'))[0] === 'tr-core.js');
['algorithms.js', 'algorithms-extra.js', 'alg-progress.js', 'zb-core.js', 'cube-bt.js', 'vcube-model.js', 'cross-solver.js']
    .forEach(f => check(`what the trainers need is loaded up front: ${f}`, eager.includes(f)));
check('lazy-views.js loads before app.js', eager.indexOf('lazy-views.js') >= 0 && eager.indexOf('lazy-views.js') < eager.indexOf('app.js'));

const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
check("app.js opens the trainers through openLazyView", /openLazyView\('trainers'/.test(app));
check("app.js opens Gerar 3D through openLazyView", /openLazyView\('gen3d'/.test(app));
const reach = eager.filter(f => f !== 'app.js' && fs.existsSync(path.join(ROOT, f)))
    .filter(f => /\b(TRHub|Gen3D|Gen3DCore|Gen3DRender|Gen3DPuzzles)\b|window\.TR\b/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
check('no script loaded up front uses the lazy ones', reach.length === 0, reach.join());

/* ---- the loader, on a small fake page --------------------------------------------- */
const added = [];
const fakeTemplate = { content: { querySelectorAll: () => ['a.js?v=1', 'b.js?v=2', 'c.js?v=3'].map(u => ({ getAttribute: () => u })) } };
global.document = {
    getElementById: id => (id === 'lazy-demo' ? fakeTemplate : null),
    createElement: () => ({}),
    body: { appendChild: s => added.push(s) },
    querySelectorAll: () => [],
};
global.location = { protocol: 'file:' };
global.window = {};
require(path.join(ROOT, 'lazy-views.js'));
const LV = global.window.LazyViews;
(async () => {
    check('loader: unknown group resolves at once', await LV.load('nothing').then(() => true));
    const p1 = LV.load('demo');
    const p2 = LV.load('demo');
    check('loader: one load per group', p1 === p2 && added.length === 3);
    check('loader: in page order, not async', added.map(s => s.src).join() === 'a.js?v=1,b.js?v=2,c.js?v=3' && added.every(s => s.async === false));
    let done = false;
    p1.then(() => { done = true; });
    await null;
    check('loader: waits for the last script', !done);
    added[2].onload();
    await p1;
    check('loader: settles after the last one', done && LV.loaded('demo'));

    added.length = 0;
    fakeTemplate.content.querySelectorAll = () => [{ getAttribute: () => 'x.js?v=1' }];
    global.document.getElementById = id => (id === 'lazy-bad' ? fakeTemplate : null);
    const bad = LV.load('bad');
    added[0].onerror();
    check('loader: a failed script rejects', await bad.then(() => false, () => true));
    check('loader: and can be tried again', LV.load('bad') !== bad);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
