/* The running text of the pages scripts/build_learn_pages.js writes.
   Each page is { file, title, description, ogDescription, crumb, body(h) };
   h draws the cubes and works out the numbers (see the build). */
'use strict';

const ALGS_CRUMB = '<a href="/">Home</a> → <a href="/algorithms/">Algorithms</a> → ';

const tutorial = {
    file: 'guides/how-to-solve-a-rubiks-cube.html',
    title: 'How to solve a Rubik\'s Cube: the beginner\'s method, step by step',
    description: 'Solve a 3x3 for the first time in eight steps, with a picture of every position: the daisy, the white cross, two layers and the yellow face. Six short sequences, and what to do when a step goes wrong.',
    ogDescription: 'Eight steps, a picture for every position, and what to do when a step goes wrong.',
    crumb: '<a href="/">Home</a> → <a href="/guides/">Guides</a> → How to solve a Rubik\'s Cube',
    body: h => `
    <h1>How to solve a Rubik's Cube</h1>
    <p class="page-meta">${h.by} · Guide for complete beginners · published ${h.date}</p>

    <p class="page-lede">You do not need to be good at maths, and you do not need a trick. You
    need eight small jobs done in order, and six short sequences of turns, some of which are
    the same four moves again. Have a scrambled cube in your hands while you read.</p>

    <p>A cube has 43,252,003,274,489,856,000 positions, which is why turning it at random never
    works. This method gets round that by never asking you to look at the whole cube. Each step
    fixes a few pieces, and the next step is built so that it puts them back where they were.</p>

    <nav class="page-toc" aria-label="Steps">
        <a href="#before">Before you start</a>
        <a href="#daisy">1. The daisy</a>
        <a href="#cross">2. The white cross</a>
        <a href="#first-layer">3. The first layer</a>
        <a href="#second-layer">4. The second layer</a>
        <a href="#yellow-cross">5. The yellow cross</a>
        <a href="#yellow-edges">6. The yellow edges</a>
        <a href="#yellow-corners">7. Placing the corners</a>
        <a href="#twist">8. Turning the corners</a>
        <a href="#wrong">When it goes wrong</a>
        <a href="#next">What to do next</a>
    </nav>

    <h2 id="before">Before you start: pieces and letters</h2>

    <p>It helps to stop thinking about stickers. They do not move on their own; pieces do, and
    there are only three kinds.</p>

    <ul>
        <li><strong>Six centres</strong>, with one colour each. They never change places with each other, so the centre tells you what colour a face will be. On a standard cube white is opposite yellow, green is opposite blue and red is opposite orange.</li>
        <li><strong>Twelve edges</strong>, with two colours each.</li>
        <li><strong>Eight corners</strong>, with three colours each.</li>
    </ul>

    <p>Every edge and corner has exactly one home. The white and green edge belongs between the
    white centre and the green centre, and putting it anywhere else, even with its white sticker
    on the white face, does not count as solved.</p>

    ${h.demos([['p-centres', 'The six centres'], ['p-edges', 'The twelve edges'], ['p-corners', 'The eight corners']])}

    <h3>The letters</h3>

    <p>A sequence of turns is written with one letter per face. A plain letter means a quarter
    turn clockwise, as if you were looking straight at that face.</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Letter</th><th>Face</th><th>Plain</th><th>With an apostrophe</th><th>With a 2</th></tr>
        <tr><td>{{R}}</td><td>Right</td><td>right side goes up, away from you</td><td>{{R'}}: comes down, towards you</td><td>{{R2}}: half a turn</td></tr>
        <tr><td>{{L}}</td><td>Left</td><td>left side comes down, towards you</td><td>{{L'}}: goes up, away from you</td><td>{{L2}}: half a turn</td></tr>
        <tr><td>{{U}}</td><td>Up (top)</td><td>the front row moves to the left</td><td>{{U'}}: moves to the right</td><td>{{U2}}: half a turn</td></tr>
        <tr><td>{{D}}</td><td>Down (bottom)</td><td>the front row moves to the right</td><td>{{D'}}: moves to the left</td><td>{{D2}}: half a turn</td></tr>
        <tr><td>{{F}}</td><td>Front</td><td>clockwise, facing you</td><td>{{F'}}: anticlockwise</td><td>{{F2}}: half a turn</td></tr>
        <tr><td>{{y}}</td><td>The whole cube</td><td>turn it so the right side comes to the front</td><td>{{y'}}: the left side comes to the front</td><td>{{y2}}: back to front</td></tr>
    </table>
    </div>

    <p>{{L}} and {{D}} look backwards at first, because you are seeing those faces from the
    wrong side. If one confuses you, tip the cube until the face looks at you, find clockwise,
    and tip it back.</p>

    <p>In the pictures you see the top, the front and the right side of the cube. Grey stickers
    belong to pieces that do not matter yet. Where there are two cubes, the first is before the
    moves and the second is after them.</p>

    <h2 id="daisy">Step 1: the daisy</h2>

    <p>Hold the cube with the <strong>yellow centre on top</strong>. The goal is to bring the
    four white edges up around it, with white facing the ceiling. It looks like a flower, and it
    has nothing to do with the final position. It is a way of collecting the four pieces where
    you can see them.</p>

    ${h.demos([['d-goal', 'The daisy: four white petals round the yellow centre. The corners can be anything.']])}

    <p>There is nothing to memorise here. Find a white edge and ask where it is:</p>

    ${h.demos([
        ['d-1', '<strong>In the middle layer.</strong> One turn of a side face lifts it to the top. Here that is {{R}}.'],
        ['d-2', '<strong>In the middle layer, facing the other way.</strong> The other side face does it. Here that is {{F\'}}.'],
        ['d-4', '<strong>At the bottom, with white facing the floor.</strong> A half turn brings it straight up. Here the top is moved first, to make room.'],
        ['d-3', '<strong>On top, but with white facing sideways.</strong> Take it down to the middle layer, make room, and bring it back the right way up.'],
    ])}

    <p>The one mistake to avoid is knocking out a petal you already have. Before a side face
    turns, look at the place on top where the new edge will land. If a white petal is there,
    turn the top until that place is free, and only then bring the edge up.</p>

    <h2 id="cross">Step 2: the white cross</h2>

    <p>Turn the cube over so that the <strong>white centre is on top</strong> and the daisy is
    underneath. Each petal now goes up to the white face, but only when its other colour is
    under the right centre.</p>

    <ol>
        <li>Pick a petal and look at the colour on its side.</li>
        <li>Turn the bottom layer until that colour is directly under the centre of the same colour.</li>
        <li>Turn that face twice. The edge swings up to the white face, in its place.</li>
    </ol>

    ${h.demos([
        ['c-one', 'The blue and white edge is under the wrong centre. {{D\'}} takes it under the blue one, and {{F2}} brings it up.'],
        ['c-all', 'The same cube, finished: two more edges were already lined up and go in with {{L2}} and {{B2}}.'],
    ])}

    <p>Check your cross from the side as well as from the top. Four white stickers in a plus are
    not enough: each arm must also match the centre next to it. If one does not match, send it
    back to the daisy with a half turn and place it again. A wrong cross is a common
    reason for the next steps not working.</p>

    <p>When all four match, turn the cube over once more, so <strong>white is at the
    bottom</strong>. It stays there until the last step.</p>

    <h2 id="first-layer">Step 3: the first layer</h2>

    <p>Now the four white corners. Look in the top layer for a corner with white on it, and read
    its other two colours: it belongs between those two centres. Turn the top layer until the
    corner is right above that place, and hold the cube with it at the
    <strong>front right</strong>. Then do these four moves, and repeat them until the corner
    is in, with white facing down:</p>

    <p class="alg-line">{{R U R' U'}}</p>

    <p>It takes one, three or five rounds, depending on where the white sticker was looking:</p>

    ${h.demos([
        ['f-1', 'White on the right: <strong>once</strong>.'],
        ['f-3', 'White on top: <strong>three times</strong>.'],
        ['f-5', 'White in front: <strong>five times</strong>.'],
    ])}

    <p>You do not have to count. Look at the corner after each round, and stop when it is right.
    What does matter is finishing all four moves every time. Halfway through, the layer you have
    built is broken on purpose, and the rest of the moves repair it.</p>

    <p><strong>No white corners left on top, but the layer is not done?</strong> Then one is
    already at the bottom, in the wrong place or twisted. Hold it at the front right, do the four
    moves once to bring it up, and place it like the others.</p>

    ${h.demos([['f-stuck', 'A twisted corner: one round takes it out, and one more puts it in properly.'], ['f-goal', 'The first layer done, with white at the bottom.']])}

    <h2 id="second-layer">Step 4: the second layer</h2>

    <p>Four edges are left to place in the middle layer. They are the ones
    <strong>without yellow</strong>. Find one in the top layer and turn the top until its side
    sticker is above the centre of the same colour, so that you see an upside-down T on that
    face. Hold that face towards you.</p>

    <p>Now look at the sticker on top of the edge. It matches either the centre on your right or
    the centre on your left, and that is where the edge has to go.</p>

    ${h.demos([
        ['m-right', '<strong>To the right:</strong> {{U R U R\' U\' y L\' U\' L U}}'],
        ['m-left', '<strong>To the left:</strong> {{U\' L\' U\' L U y\' R U R\' U\'}}'],
    ])}

    <p>These look long, but you know them already. The first is: move the edge away, do the four
    moves of step 3, turn the whole cube, and do the same four moves in a mirror with your left
    hand. The second is the same thing starting from the left.</p>

    <p><strong>If every edge on top has yellow</strong> and the middle layer is still wrong, an
    edge is sitting in the wrong slot, or is flipped in the right one. Hold it at the front right
    and do the first sequence once. It throws that edge out to the top, and you can place it
    properly.</p>

    <h2 id="yellow-cross">Step 5: the yellow cross</h2>

    <p>Two layers are done, and from here on every sequence has to put them back. Look only at
    the yellow <strong>edges</strong> on top and ignore the corners completely. You will see a
    dot, an L, a line or a cross, and one sequence takes you from each to the next:</p>

    <p class="alg-line">{{F R U R' U' F'}}</p>

    ${h.demos([
        ['y-dot', '<strong>Dot.</strong> Hold it any way. The moves give you an L, and {{U2}} turns it into the right position.'],
        ['y-l', '<strong>L.</strong> Hold it with the two arms at the back and on the left. The moves give you a line.'],
        ['y-line', '<strong>Line.</strong> Hold it from left to right, not front to back. The moves give you the cross.'],
    ])}

    <p>The angle is the whole difficulty here. If you seem to be going round in circles, you are
    almost certainly holding the line or the L the wrong way.</p>

    <h2 id="yellow-edges">Step 6: the yellow edges</h2>

    <p>The cross is yellow, but its arms may not match the centres on the sides. Turn the top
    layer until at least two of them do. That is always possible. If all four match, go to
    step 7.</p>

    <p class="alg-line">{{R U R' U R U2 R' U}}</p>

    ${h.demos([
        ['e-adj', '<strong>Two neighbours match.</strong> Hold them at the back and on the right, and do the moves once.'],
        ['e-opp', '<strong>Two opposite arms match.</strong> Do the moves once from any side, line up again, and you have two neighbours.'],
    ])}

    <p>Without the last {{U}}, this sequence is called the Sune. It comes back in every faster
    method, so it is worth getting smooth.</p>

    <h2 id="yellow-corners">Step 7: placing the yellow corners</h2>

    <p>Now the corners go to their homes. They do not have to face the right way yet. A corner is
    in place when its three colours are the three colours of the faces around it, even if it is
    twisted. Look for one that is, and hold it on top at the <strong>front right</strong>:</p>

    <p class="alg-line">{{U R U' L' U R' U' L}}</p>

    ${h.demos([
        ['k-one', 'One corner is in place, at the front right. The other three change places. Do it once, or twice if they went the wrong way.'],
        ['k-none', 'No corner in place? Do it once from any side. One will be, and you carry on with it at the front right.'],
    ])}

    <h2 id="twist">Step 8: turning the yellow corners</h2>

    <p>Turn the cube over so that <strong>white is on top and yellow is at the bottom</strong>.
    Hold a corner that is not finished at the <strong>bottom, front right</strong>, and repeat
    the four moves from step 3 until its yellow sticker faces the floor:</p>

    <p class="alg-line">{{R U R' U'}}</p>

    ${h.demos([
        ['t-right', 'Yellow on the right: <strong>twice</strong>.'],
        ['t-front', 'Yellow in front: <strong>four times</strong>.'],
        ['t-ex', 'A full example with two corners. After the last one, turn the bottom to line everything up.'],
    ])}

    <p>Then turn <strong>only the bottom layer</strong> until the next unfinished corner is at
    the front right, and do the same. Keep holding the cube the same way, with the same colour
    facing you.</p>

    <div class="page-note">
        <p><strong>The cube will look ruined halfway through.</strong> It is not. The upper
        layers come apart after the first corner and go back together after the last, so do not
        stop one corner from the end. Two things really do break it:
        turning the whole cube between corners, and stopping before the fourth move.</p>
    </div>

    <h2 id="wrong">When it goes wrong</h2>

    <h3>One corner is twisted and everything else is solved</h3>
    <p>No sequence of turns can cause that, and none can fix it. A corner has been twisted by
    hand or in a fall. Twist it back with your fingers. The same goes for a single flipped edge,
    or for two pieces that need to swap while the rest is solved: the cube has been taken apart
    and put together wrong. Of all the ways to put a cube back together at random, only one in
    twelve can be solved by turning it. The guide to <a href="/guides/speedcube-maintenance.html#impossible">looking
    after a cube</a> has a picture of each.</p>

    <h3>I lost my place in the middle of a sequence</h3>
    <p>Do not guess the rest. Look for the last step that is still complete, usually the cross
    or the first layer, and carry on from there.</p>

    <h3>The second layer keeps breaking</h3>
    <p>Check the corners of the first layer, not only their white stickers. If the colours on the
    side do not match the centres, the layer looks finished from below but is not.</p>

    <h3>The step says "at the back left" and nothing matches</h3>
    <p>You may have a side face slightly turned, or the top layer out of line. Straighten the
    cube, find the centre colours, and look again.</p>

    <h2 id="next">What to do next</h2>

    <p>Solve it again today, with this page open, and again tomorrow. The first goal is to get
    through a whole solve without reading. Steps 3 and 8 are the same four moves, so learn those
    first.</p>

    <p>After that, the improvements come in this order:</p>

    <ol>
        <li><strong>Drop the daisy.</strong> Put the white edges straight into the cross, at the bottom, so you do not have to turn the cube over.</li>
        <li><strong>Put corners and edges in together.</strong> Steps 3 and 4 become one: that is <a href="/algorithms/f2l.html">F2L</a>, and it saves more time than anything else on this list.</li>
        <li><strong>Learn 2-look last layer.</strong> <a href="/algorithms/2-look-oll-pll.html">Sixteen algorithms</a> replace steps 5 to 8.</li>
    </ol>

    <p><a class="page-cta" href="/#tutorial">Watch every move in 3D</a></p>

    <p>The interactive version shows the same steps on cubes you can turn, one move at a time.
    When you can finish a solve on your own, <a href="/timer.html">time one</a>. The number does
    not matter yet, but you will want to know it in a month.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/algorithms/2-look-oll-pll.html">2-look OLL and PLL</a>: the whole last layer with sixteen algorithms</li>
            <li><a href="/guides/cfop-roux-zz.html">CFOP, Roux or ZZ?</a>: which method to grow into</li>
        </ul>
    </div>`,
};

const hub = {
    file: 'algorithms/index.html',
    title: '3x3 algorithms: F2L, OLL and PLL, explained',
    description: 'What F2L, OLL and PLL are, how many algorithms each one has, which to learn first, and how to read the notation and the drawings. With every case on its own page.',
    ogDescription: 'What F2L, OLL and PLL are, which to learn first, and how to read them.',
    crumb: '<a href="/">Home</a> → Algorithms',
    body: h => `
    <h1>3x3 algorithms, and what they are for</h1>
    <p class="page-meta">${h.by} · Reference · published ${h.date}</p>

    <p class="page-lede">An algorithm is a sequence of turns that moves a few pieces and leaves
    the rest alone. CFOP, the method most speedcubers use, needs ${h.count.F2L + h.count.OLL + h.count.PLL} of them if you
    learn it all. You can solve quickly with sixteen.</p>

    <div class="guide-grid">
        <a class="guide-card" href="/algorithms/2-look-oll-pll.html">
            <h3>2-look OLL and PLL</h3>
            <p>16 algorithms that solve any last layer in four short steps. Start here once you
            can solve the cube.</p>
        </a>
        <a class="guide-card" href="/algorithms/f2l.html">
            <h3>F2L: first two layers</h3>
            <p>${h.count.F2L} cases for putting a corner and its edge in together, and the rule that
            makes most of them obvious.</p>
        </a>
        <a class="guide-card" href="/algorithms/pll.html">
            <h3>PLL: permute the last layer</h3>
            <p>All ${h.count.PLL} cases with arrows, and how to recognise each one from two sides.</p>
        </a>
        <a class="guide-card" href="/algorithms/oll.html">
            <h3>OLL: orient the last layer</h3>
            <p>All ${h.count.OLL} cases, grouped by the shape you see on top, with what tells
            each one from its neighbours.</p>
        </a>
    </div>

    <h2>Where each set fits in a solve</h2>

    <p>A CFOP solve has four stages. The cross is done by thinking, not by algorithm. F2L fills
    the four slots around it. That leaves the last layer, which is solved in two steps: OLL turns
    every piece so the top is one colour, and PLL moves the pieces to their places.</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Step</th><th>Cases</th><th>Average length</th><th>Chance of a skip</th></tr>
        <tr><td><a href="/algorithms/f2l.html">F2L</a>, each slot</td><td>${h.count.F2L}</td><td>${h.avg.F2L} moves</td><td>a pair is sometimes solved by luck</td></tr>
        <tr><td><a href="/algorithms/oll.html">OLL</a></td><td>${h.count.OLL}</td><td>${h.avg.OLL} moves</td><td>1 in ${h.skip.OLL}</td></tr>
        <tr><td><a href="/algorithms/pll.html">PLL</a></td><td>${h.count.PLL}</td><td>${h.avg.PLL} moves</td><td>1 in ${h.skip.PLL}</td></tr>
    </table>
    </div>

    <p>The lengths are averages of the main algorithm on each page, counting every turn as one
    move and leaving out rotations of the whole cube. The odds come from counting every possible
    last layer.</p>

    <h2>What to learn, and in what order</h2>

    <ol>
        <li><strong>The <a href="/guides/how-to-solve-a-rubiks-cube.html">beginner's method</a></strong>, until you can finish without looking anything up.</li>
        <li><strong>Intuitive F2L.</strong> Understand how a pair joins before you memorise a single case. It is the longest part of the solve, so it is where the time is.</li>
        <li><strong>2-look OLL and PLL.</strong> Sixteen algorithms for the whole last layer.</li>
        <li><strong>Full PLL.</strong> Only ${h.count.PLL - 6} more on top of 2-look, and every one of them saves a whole step.</li>
        <li><strong>Full OLL</strong>, last. ${h.count.OLL} cases, and each comes up rarely. <a href="/guides/learn-oll-pll.html">How to learn it without burning out</a> is a guide of its own.</li>
    </ol>

    <h2>How to read an algorithm</h2>

    <p>One letter is one turn. {{R}}, {{L}}, {{U}}, {{D}}, {{F}} and {{B}} are the right, left,
    top (up), bottom (down), front and back faces, turned a quarter clockwise as seen from that
    face. An apostrophe means anticlockwise, and a 2 means half a turn. Three more kinds of move
    appear on these pages:</p>

    <ul>
        <li><strong>Wide turns</strong>, in small letters: {{r}} turns the right face together with the layer next to it, and {{f}} does the same for the front. Some sheets write {{Rw}} instead of {{r}}.</li>
        <li><strong>Slices</strong>: {{M}} is the layer between left and right, turned the way {{L}} turns. {{S}} is the one between front and back, turned the way {{F}} turns.</li>
        <li><strong>Rotations</strong>: {{x}}, {{y}} and {{z}} turn the whole cube the way {{R}}, {{U}} and {{F}} turn. They change your grip and nothing else.</li>
    </ul>

    <h2>Pieces that keep coming back</h2>

    <p>Long algorithms are easier when you see what they are made of. Four short sequences turn
    up again and again:</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Moves</th><th>What it is</th><th>Where you meet it</th></tr>
        <tr><td>{{R U R' U'}}</td><td>The basic trigger: open the slot, slide the top, close it, slide back.</td><td>OLL 33 and 45, T perm, step 3 of the beginner's method</td></tr>
        <tr><td>{{R' F R F'}}</td><td>The sledgehammer. It flips an edge without breaking the cross.</td><td>OLL 33, F2L 25, the end of Y perm</td></tr>
        <tr><td>{{R U R' U R U2 R'}}</td><td>The Sune. It turns three corners and keeps the yellow cross.</td><td>OLL 27, and inside 41 and 7</td></tr>
        <tr><td>{{F R U R' U' F'}}</td><td>The trigger between two front turns.</td><td>OLL 45, the yellow cross, and the end of 41 and 42</td></tr>
    </table>
    </div>

    <p>Learn these four until they run on their own, and T perm stops being ${h.moves('PLL', 'T')} separate moves.
    The first four are the trigger, and the next three start a sledgehammer that is only finished
    by the very last turn.</p>

    <h2>How to read the drawings</h2>

    <p>OLL and PLL are drawn from above. The square is the top of the cube, and the thin strips
    around it are the stickers on the sides of the last layer. The bottom of the drawing is the
    side facing you. F2L is drawn as you see it in your hands: top, front and right.</p>

    <p>Some algorithm sheets start with a {{y}} to tell you to turn the cube first. Here the
    drawing is already turned: match it, and start with the first letter.</p>

    <h2>Practise them</h2>

    <p>Reading a page teaches you an algorithm; it does not teach you to recognise the case. The
    <a href="/#algorithms">trainer</a> shows cases at random and times you, and has more sets than
    these pages: ZBLL for the 3x3, and algorithms for the 2x2, Pyraminx, Megaminx and others.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/guides/learn-oll-pll.html">Learning OLL and PLL without burning out</a>: how many at a time, and why you slow down first</li>
            <li><a href="/guides/finger-tricks.html">Finger tricks</a>: which finger makes each turn, and what to drill first</li>
            <li><a href="/guides/cfop-roux-zz.html">CFOP, Roux or ZZ?</a>: whether you need these sets at all</li>
        </ul>
    </div>`,
};

const twoLook = {
    file: 'algorithms/2-look-oll-pll.html',
    title: '2-look OLL and PLL: the last layer with 16 algorithms',
    description: 'All 16 algorithms of 2-look OLL and 2-look PLL with drawings: the yellow cross, the seven corner cases, two corner swaps and four edge cases, how often each one appears, and the order to learn them in.',
    ogDescription: 'Sixteen algorithms with drawings, how often each appears, and the order to learn them in.',
    crumb: ALGS_CRUMB + '2-look OLL and PLL',
    body: h => `
    <h1>2-look OLL and PLL</h1>
    <p class="page-meta">${h.by} · Reference · 16 algorithms · published ${h.date}</p>

    <p class="page-lede">Full OLL and PLL take ${h.count.OLL + h.count.PLL} algorithms. Splitting each of them into two
    easier steps brings that down to 16, and costs you one extra look per step. For most people
    this is the right last layer for a long time.</p>

    <p>You look at the last layer four times. First make the yellow cross, then turn the corners
    so the whole top is yellow. Then put the corners in their places, and finally the edges.
    Each look asks one small question, and ignores everything else.</p>

    <h2 id="edges">Look 1: the yellow cross</h2>

    <p>Look only at the four edges on top. The grey corners can be anything. You have the cross
    already in 1 solve out of 8. An L comes up half of the time, a line in a quarter of solves
    and a dot in 1 out of 8.</p>

    <div class="case-grid">
        ${h.edgeCase('Line', 'line', 'Hold it from left to right.', 'F R U R\' U\' F\'', '1 in 4')}
        ${h.edgeCase('L', 'l', 'Hold it with the arms in front and on the right. The same moves as the line, with a wide {{f}}.', 'f R U R\' U\' f\'', '1 in 2')}
        ${h.edgeCase('Dot', 'dot', 'One after the other: the line, then the L. You do not need to turn the top in between.', 'F R U R\' U\' F\' f R U R\' U\' f\'', '1 in 8')}
    </div>

    <h2 id="corners">Look 2: turn the corners</h2>

    <p>The cross is done, and there are seven ways the corners can be turned. Learn the Sune and
    the Anti-Sune first, because they do more than their own two cases: <strong>the Sune alone
    solves all seven</strong>, if you repeat it up to three times with the right turn of the top
    in between. So you can use this step from the first day and replace the slow cases one by
    one. Once the cross is there, each case appears in 4 solves out of 27, except 21, which is
    half as common.</p>

    <div class="case-grid">
        ${['27', '26', '24', '23', '25', '22', '21'].map(n => h.case('OLL', 'OLL ' + n, { odds: false })).join('\n        ')}
    </div>

    <p>To tell them apart, count the yellow corners on top. One means Sune or Anti-Sune, and two
    means 23, 24 or 25. None means 21 or 22. That leaves at most three cases to choose from, and
    the sides decide.</p>

    <h2 id="corner-places">Look 3: put the corners in place</h2>

    <p>The top is yellow. Look at the two corners on each side of the cube. If they show the same
    colour, those are <strong>headlights</strong>, and the two corners are right relative to each
    other.</p>

    <div class="case-grid">
        ${h.case('PLL', 'T', { title: 'Headlights on one side', note: 'Hold the headlights on the left and do a T perm. This is the case in 4 solves out of 6.' })}
        ${h.case('PLL', 'Y', { title: 'No headlights', note: 'The corners swap on a diagonal. Do a Y perm from any side. This is 1 solve out of 6.' })}
    </div>

    <p>In the remaining 1 out of 6, all four sides have headlights already and you go straight to
    the edges. Both algorithms also move two edges, which does not matter here, because the edges
    come next. If you only know the T perm, do it twice for the diagonal case: after the first
    one you will have headlights somewhere.</p>

    <h2 id="edge-places">Look 4: put the edges in place</h2>

    <p>All the corners are right, so every side has headlights. Look for a side where the edge
    matches them too. If there is one, hold that finished side at the back, and it is a U perm:
    check which way the other three have to travel. If there is none, all four edges have to
    move. The U perms are 2 out of 3 of these solves, half of them each way. Z is 1 out of 6, H is 1
    out of 12, and in the other 1 out of 12 there is nothing left to do.</p>

    <div class="case-grid">
        ${['Ua', 'Ub', 'H', 'Z'].map(n => h.case('PLL', n, { odds: false })).join('\n        ')}
    </div>

    <p>Here too one algorithm is enough to begin with. Doing Ua twice gives you Ub, and H and Z
    also fall to two U perms.</p>

    <h2 id="order">The order to learn them in</h2>

    <ol>
        <li><strong>The line, then Sune, T perm and Ua.</strong> With these four you can solve any last layer, slowly.</li>
        <li><strong>Ub and the L case.</strong> Both are small changes to something you now know, and both come up often.</li>
        <li><strong>Anti-Sune, then 24 and 23.</strong></li>
        <li><strong>Y perm, H and Z.</strong></li>
        <li><strong>25, 22 and 21</strong>, which finishes the set.</li>
    </ol>

    <p>Learn each one in the solve where it appears. When you meet a case you do not have yet,
    solve it the slow way, then look up its algorithm and do it five times before the next
    scramble.</p>

    <h2 id="when">When to move on</h2>

    <p>Move on when you no longer stop between the four looks, not when you reach some time on
    the clock. The next step is <a href="/algorithms/pll.html">full PLL</a>: you already have six
    of its ${h.count.PLL} algorithms, and it removes look 4 entirely.
    <a href="/algorithms/oll.html">Full OLL</a> can wait until your
    <a href="/algorithms/f2l.html">F2L</a> no longer has long pauses in it.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/algorithms/pll.html">PLL: all ${h.count.PLL} cases</a>, with how to recognise each</li>
            <li><a href="/guides/learn-oll-pll.html">Learning OLL and PLL without burning out</a></li>
        </ul>
    </div>`,
};

const oll = {
    file: 'algorithms/oll.html',
    title: 'OLL algorithms: all 57 cases, grouped by shape',
    description: 'Every OLL case with a drawing, an algorithm, its odds and a note on what tells it apart, grouped by the shape on top: cross, squares, lightning bolts, fish, dots and more. With mirrors, and an order to learn them.',
    ogDescription: 'Every OLL case with a drawing, its odds, and what tells it apart from its neighbours.',
    crumb: ALGS_CRUMB + 'OLL',
    body: h => `
    <h1>OLL: all ${h.count.OLL} cases</h1>
    <p class="page-meta">${h.by} · Reference · ${h.count.OLL} algorithms · published ${h.date}</p>

    <p class="page-lede">OLL makes the whole top of the cube yellow in one algorithm. The hard
    part is not remembering ${h.count.OLL} sequences. It is seeing, in a moment, which one you need.</p>

    <p>That is why this page is sorted by shape and not by number. The numbers are only labels,
    given long ago and shared by most sheets; OLL 13 and OLL 14 happen to look alike, but 20 and
    21 have nothing in common. The cases of one group share a shape, and the note under each says
    what separates it from the others.</p>

    <h2 id="read">How to look at an OLL</h2>

    <ol>
        <li><strong>The edges first.</strong> None up is a dot, two up is a line or an L, and four up is a cross. This alone puts you in the right part of the page.</li>
        <li><strong>Then the shape</strong> the yellow stickers make with the corners.</li>
        <li><strong>Then one side.</strong> Two cases often have the same top. A single glance at the sides settles it: look for a <strong>bar</strong> (three yellow stickers in a row on one side) or <strong>headlights</strong> (two yellow corners with another colour between them).</li>
    </ol>

    <p>In the drawings, the bottom edge is the side facing you, and the thin strips are the side
    stickers. Turn the top layer until yours matches, then start with the first letter. Grey can
    be any colour except yellow.</p>

    <h2 id="odds">How often each case appears</h2>

    <p>The last layer can be turned in 216 ways, all equally likely after a normal scramble. Most
    cases cover four of them, one for each angle, so they appear in 4 solves out of 216, or 1 in
    54. Cases that look the same from two sides, such as 21, 55, 56, 57 and 1, are half as
    common, and OLL 20 looks the same from all four, so it comes up once in 216 solves. That is
    also how often the top is already yellow and you skip OLL.</p>

    <p>So no single case is worth much on its own: a group is. The table counts how many solves
    out of 100 land in each.</p>

    ${h.groupTable('OLL')}

    ${h.toc('OLL')}

    ${h.groups('OLL')}

    <h2 id="mirrors">Learn the mirrors in pairs</h2>

    <p>Many cases are the mirror image of another. If you can do one with the right hand, the
    other is the same sequence with left and right exchanged and every turn going the other way.
    You will not always use the mirrored algorithm, because the one listed may suit the right
    hand better, but knowing that two cases are twins helps you to remember both. The pairs are
    ${h.mirrorPairs('OLL')}.</p>

    <h2 id="order">A sensible order</h2>

    <p>Start with the cross group, which is 2-look OLL, and add the T shapes. Next come the
    squares, 7 and 8, the P shapes 43 and 44, and the C and W shapes: short algorithms, most of
    them made of pieces you already know. Leave the dots for the end. They are 1 solve in 8 all
    together, and until then 2-look solves them with algorithms you already know.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/algorithms/pll.html">PLL: all ${h.count.PLL} cases</a>, which come next in the solve and should come first in your learning</li>
            <li><a href="/guides/learn-oll-pll.html">Learning OLL and PLL without burning out</a></li>
            <li><a href="/#algorithms">Drill OLL in the trainer</a></li>
        </ul>
    </div>`,
};

const pll = {
    file: 'algorithms/pll.html',
    title: 'PLL algorithms: all 21 cases and how to recognise them',
    description: 'All 21 PLL algorithms with arrows showing which pieces move, how likely each case is, and how to recognise it from the sides: headlights, bars and blocks. Including how to tell the four G perms apart.',
    ogDescription: 'All 21 cases with arrows, odds, and how to tell the G perms apart.',
    crumb: ALGS_CRUMB + 'PLL',
    body: h => `
    <h1>PLL: all ${h.count.PLL} cases</h1>
    <p class="page-meta">${h.by} · Reference · ${h.count.PLL} algorithms · published ${h.date}</p>

    <p class="page-lede">PLL is the last algorithm of the solve. The top is already yellow, and
    the pieces only have to trade places. There are ${h.count.PLL} ways they can be wrong, and each has a
    name that every cuber uses.</p>

    <p>If you learn one full set, learn this one. It is little more than a third of
    the size of OLL, and almost every solve ends with it.</p>

    <h2 id="read">What to look for</h2>

    <p>You recognise a PLL from its side stickers. There are only three things to find:</p>

    <ul>
        <li><strong>Headlights:</strong> the two corners of a side have the same colour, and the edge between them does not.</li>
        <li><strong>A bar:</strong> all three stickers of a side match. That side is finished.</li>
        <li><strong>A block:</strong> a corner and the edge next to it match, and the third sticker does not.</li>
    </ul>

    <p>Go round the cube once with this table and you are down to a handful of cases:</p>

    ${h.pllTable()}

    <p>In a real solve you do not have time to go round. You do not need to, either: the six
    stickers you see on any two neighbouring sides belong to only one PLL. Every one of the ${h.count.PLL}
    cases can be told from the others from two sides, from any angle. That takes practice, and
    the way there is to guess from two sides, then check the other two.</p>

    <h2 id="drawings">The drawings</h2>

    <p>You are looking down at the top layer, with the front of the cube at the bottom edge. Dark
    arrows are corners and blue arrows are edges, and each points to where its piece has to go. An
    arrow with two heads is a swap. Your colours may be different from the drawing; what counts is
    which stickers match each other. After the algorithm, a last turn of the top may be needed to
    line everything up.</p>

    <h2 id="odds">How often each case appears</h2>

    <p>Most cases come up in 1 solve out of 18. The ones that look the same when you turn the cube
    are rarer: E and Z appear in 1 out of 36, and H, Na and Nb in 1 out of 72. A solved last layer,
    the PLL skip, is also 1 in 72. The four G perms together are ${h.share('PLL', ['Ga', 'Gb', 'Gc', 'Gd'])} of all solves, which
    is a good reason not to put them off for ever.</p>

    ${h.toc('PLL')}

    ${h.groups('PLL')}

    <h2 id="order">An order that works</h2>

    <ol>
        <li><strong>Ua, Ub, H, Z, T and Y.</strong> These six are <a href="/algorithms/2-look-oll-pll.html">2-look PLL</a>. With them you can solve every case in two steps.</li>
        <li><strong>Ja and Jb</strong>, which are short and easy to spot, because so much is already together.</li>
        <li><strong>Aa and Ab</strong>, as a pair. Both tip the cube with {{x}} to make the {{R}} and {{D}} turns comfortable, so go slowly at first.</li>
        <li><strong>F, Ra and Rb.</strong> The bar with nothing else makes F the easiest long case to recognise.</li>
        <li><strong>The four G perms</strong>, in one go.</li>
        <li><strong>V, E, Na and Nb.</strong> E and the N perms are the rarest cases left, so nothing is lost by leaving them for last.</li>
    </ol>

    <h2 id="mistakes">Three things that go wrong</h2>

    <p><strong>Starting from the wrong angle.</strong> An algorithm from the wrong side gives you
    another PLL, not a solved cube. If that keeps happening with one case, the problem is
    recognition and not the moves: practise only looking for where its headlights or block should
    be.</p>

    <p><strong>Forgetting the last turn.</strong> Many solves end with a turn of the top layer.
    Look at where one finished side has to go while your hands are still doing the last moves.</p>

    <p><strong>Mixing up a pair.</strong> Ua and Ub, or Ja and Jb, get confused because they were
    learned on the same day. Use one for a few days before you add its twin.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/algorithms/oll.html">OLL: all ${h.count.OLL} cases</a></li>
            <li><a href="/guides/competition-nerves.html">Why your solves fall apart under pressure</a>: recognition is the first thing to go</li>
            <li><a href="/#algorithms">Drill PLL in the trainer</a></li>
        </ul>
    </div>`,
};

const f2l = {
    file: 'algorithms/f2l.html',
    title: 'F2L algorithms: all 41 cases and the idea behind them',
    description: 'All 41 F2L cases for the front right slot, with drawings, algorithms and alternatives, sorted by where the corner and the edge are. And the rule that lets you solve most of them without memorising anything.',
    ogDescription: 'All 41 cases, and the rule that lets you solve most of them without memorising.',
    crumb: ALGS_CRUMB + 'F2L',
    body: h => `
    <h1>F2L: all ${h.count.F2L} cases</h1>
    <p class="page-meta">${h.by} · Reference · ${h.count.F2L} cases · published ${h.date}</p>

    <p class="page-lede">F2L puts a white corner and the edge that goes above it into their slot
    in one go, four times. It replaces two steps of the beginner's method, and it is the longest
    part of a CFOP solve, so it is where practice pays most.</p>

    <h2 id="idea">Understand it before you memorise it</h2>

    <p>You can look at this page as ${h.count.F2L} algorithms. It is easier to look at it as four, plus some
    preparation. Almost every solution does the same three things:</p>

    <ol>
        <li><strong>Get both pieces to the top layer</strong>, if one of them is stuck in a slot.</li>
        <li><strong>Set them up</strong> so that they are either joined and matching, or apart in the way that lets them meet.</li>
        <li><strong>Insert</strong> with one of the four short endings below.</li>
    </ol>

    <p>The trick that makes step 2 possible is that you may open the slot you are working on. Turn
    {{R}} or {{F'}}, and one of the two pieces can leave the top layer while the other stays. Now
    turn the top: only the piece that stayed moves. Close the slot, and the two have a new
    position relative to each other. Nearly every solution on this page prepares the pair like
    that.</p>

    <p>Try it on your own cube first. Take a solved pair out with {{R U R' U'}}, turn the top a
    little, and find your way back without looking anything up. Do that for a week and
    much of this page will look familiar.</p>

    <h2 id="read">The drawings</h2>

    <p>White is at the bottom and yellow on top, with green in front and orange on the right. Grey
    stickers belong to the last layer. Every case is drawn for the slot at the
    <strong>front right</strong>, with the top already turned so the algorithm starts right away.
    For the other slots, turn the cube, or do the same moves with the faces that touch that
    slot.</p>

    <p>Under each case is where the two pieces are, then the main algorithm and one or two others.
    The alternatives may start with a different turn of the top layer. Choose the one that suits
    your grip.</p>

    <h2 id="mirrors">Half of the work is a mirror</h2>

    <p>The slot has two sides, right and front, and most cases have a twin on the other one. To get
    the twin's algorithm, exchange {{R}} with {{F'}}, and {{R'}} with {{F}}, and reverse the turns
    of {{U}}. So {{U R U' R'}} becomes {{U' F' U F}}. The pairs are ${h.f2lPairs()}. Only 31, 32 and 41 are
    their own mirror. Learn one of each pair well, and work out the other.</p>

    ${h.toc('F2L')}

    ${h.groups('F2L')}

    <h2 id="faster">Getting faster at it</h2>

    <p><strong>Slow down.</strong> The time in F2L is lost between pairs, not inside them. If you
    turn at a speed where you can already look for the next corner and edge, there is no pause,
    and the total is shorter.</p>

    <p><strong>Know where the pieces are not.</strong> A piece you cannot see is at the back or in
    a slot behind. Before turning the whole cube to look for it, check the slots you have not
    solved yet.</p>

    <p><strong>Solve the easy pair first.</strong> You usually have several to choose from. Taking
    a three-move insert first often frees a piece that was stuck.</p>

    <p><strong>Use the empty slots.</strong> While a slot is still unsolved you can open it freely.
    That is why the first pairs are more flexible than the last, and why it helps to leave the
    front right slot open for as long as you can.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/algorithms/2-look-oll-pll.html">2-look OLL and PLL</a>: what to do once the two layers are finished</li>
            <li><a href="/guides/cfop-roux-zz.html">CFOP, Roux or ZZ?</a>: the methods that build the first layers another way</li>
            <li><a href="/#algorithms">Drill F2L in the trainer</a></li>
        </ul>
    </div>`,
};

module.exports = [tutorial, hub, twoLook, f2l, oll, pll];
