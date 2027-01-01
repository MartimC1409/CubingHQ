/* The running text of three guides scripts/build_learn_pages.js writes:
   practising, finger tricks and looking after a cube. Same shape as the
   pages in learn_pages.js; every number given by h is worked out there,
   and scripts/test_learn_pages.js checks the ones written here. */
'use strict';

const CRUMB = '<a href="/">Home</a> → <a href="/guides/">Guides</a> → ';
const DATE = '31 December 2026';

const practise = {
    file: 'guides/how-to-practise-speedcubing.html',
    date: DATE,
    title: 'How to practise speedcubing: find the seconds first',
    description: 'A ten-minute test that shows where your solves lose time, what to work on at each speed, four drills that are not solves, a 45-minute session, and how many solves an average needs before it means anything.',
    ogDescription: 'Find out where your solves lose time, then practise that part and leave the rest alone.',
    crumb: CRUMB + 'How to practise',
    body: h => `
    <h1>How to practise speedcubing</h1>
    <p class="page-meta">${h.by} · Guide · published ${h.date}</p>

    <p class="page-lede">At first, doing more solves is enough to make you faster. Then it stops
    being enough. From there on it helps to know which part of the solve is costing you the time,
    and you can find that out in ten minutes with a cube and a timer.</p>

    <nav class="page-toc" aria-label="Sections">
        <a href="#test">The ten-minute test</a>
        <a href="#split">Split the solve</a>
        <a href="#level">What to work on</a>
        <a href="#drills">Four drills</a>
        <a href="#session">A session</a>
        <a href="#luck">Progress or luck?</a>
        <a href="#stuck">When you are stuck</a>
    </nav>

    <h2 id="test">The ten-minute test: turning or looking?</h2>

    <p>Every second of a solve is one of two things. Either your hands are turning, or they are
    waiting for you to see something. A solve with the usual method, CFOP, takes about 60 turns, so
    if you know how fast you turn, the rest is subtraction.</p>

    <ol>
        <li>Do ten T perms in a row on a solved cube: <span class="case-alg">{{${h.alg('PLL', 'T')}}}</span>. That is ${h.run('T', 10)} turns, and because two T perms cancel out, you should finish on a solved cube.</li>
        <li>Time it, and find your row in the table.</li>
        <li>Take your current average of 12, and subtract the last column from it.</li>
    </ol>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Your time</th><th>You turn at</th><th>60 turns take you</th></tr>
        ${h.speeds('T', 10, [4, 5, 6, 7, 8, 10])}
    </table>
    </div>

    <p>If you do not know the T perm yet, do the four moves {{R U R' U'}} thirty-six times. That is
    144 turns, and it also ends on a solved cube.</p>

    <p>Say you need 28 seconds and you average 25. Your hands account for about 12 of those 25
    seconds. The other 13 went on looking for pieces. Doubling your turning speed, which would take
    a very long time, saves you 6 seconds. The pauses are worth more than
    twice that.</p>

    <p>The test flatters your hands, since nobody turns a whole solve as fast as an algorithm they
    know by heart. It does not need to be exact. It needs to tell you which of the two numbers is
    the big one.</p>

    <h2 id="split">Then split the solve in four</h2>

    <p>The <a href="/timer.html">timer</a> has a <strong>Phases</strong> button beside the scramble.
    With it on, press Space at the end of the cross, of F2L and of OLL, and the fourth press stops
    the clock. Do twelve solves that way and write down what each part usually takes. The extra
    presses cost a little time, so do not count those solves in your average.</p>

    <p>F2L will be the longest, and that does not make it the problem, because it also has the most
    turns. Compare each part with what its turns should cost you. These are the average lengths of
    the algorithms on this site, at five turns per second:</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Part</th><th>Turns, about</th><th>Turning time</th><th>If yours takes much longer</th></tr>
        ${h.phases(5)}
    </table>
    </div>

    <p>The cross figure is the worst case: every white cross can be solved in eight turns or
    fewer. If you need many more, it is often because you plan two edges, solve them, and then look
    for the other two.</p>

    <h2 id="level">What to work on, by average</h2>

    <p>This is a sensible order, not a law. If your test and your split say something else, believe
    them.</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>You average</th><th>Work on</th><th>Leave for later</th></tr>
        <tr><td>Over 1 minute</td><td>Whole solves, until you never stop to remember what comes next. Turning the top with one finger.</td><td>Every algorithm set</td></tr>
        <tr><td>1 minute to 30 seconds</td><td>F2L by understanding it, and <a href="/algorithms/2-look-oll-pll.html">2-look OLL and PLL</a></td><td>Full PLL</td></tr>
        <tr><td>30 to 20 seconds</td><td>Planning the whole cross in inspection. F2L without a stop between pairs.</td><td>Full OLL</td></tr>
        <tr><td>20 to 15 seconds</td><td><a href="/algorithms/pll.html">Full PLL</a>, and seeing the next pair while you solve this one</td><td>Anything beyond OLL and PLL</td></tr>
        <tr><td>Under 15 seconds</td><td><a href="/algorithms/oll.html">Full OLL</a>, better F2L solutions for the cases you do awkwardly, planning the first pair with the cross</td><td>Nothing in particular: use your split</td></tr>
    </table>
    </div>

    <h2 id="drills">Four drills that are not solves</h2>

    <p>A normal solve gives you one cross, one OLL and one PLL to practise, and most of the time
    goes on parts you already do well. A drill repeats only the weak part.</p>

    <h3>1. The cross with your eyes shut</h3>

    <p>Take a scramble and look for as long as you like. When you know every turn of the cross,
    close your eyes and do it. Then open them. If it is wrong, work out which edge you lost track of
    before you scramble again.</p>

    <p>When four out of five come out right with no time limit, allow yourself 30 seconds, and then
    15. The <strong>Cross</strong> button on the timer shows the shortest solution for the scramble,
    so you can compare it with yours afterwards.</p>

    <h3>2. F2L too slowly to stop</h3>

    <p>Set a metronome and make one turn per beat, for the whole of F2L. The rule is that you may
    not miss a beat. If you do, the beat is too fast. While your hands solve one pair, your eyes
    should already be looking for the next, and going slowly is what gives them the time.</p>

    <p>At two turns per second, an F2L of ${h.f2lTurns} turns takes ${h.f2lTurns / 2} seconds. Compare that with the F2L
    time from your split. If the metronome wins, you are already turning fast enough, and stopping
    too often. The trainers include a <a href="/#trainers/metro">look-ahead metronome</a>. You tell it
    whether you kept the beat, and it goes a little faster or slower the next time.</p>

    <h3>3. Name the case and move on</h3>

    <p>Look at a last layer, say which case it is, and go to the next one without solving it. This
    trains only the recognition, which is often the slow half of the last layer. Do it
    from all four sides, because in a solve you do not choose the side you see first.</p>

    <h3>4. One algorithm, ten times, listening for the stumble</h3>

    <p>Repeat one algorithm ten times at a comfortable speed. There is nearly always one place where
    the rhythm breaks, and it is usually a change of grip. Work on the three turns around that
    place, not on the whole sequence. The guide to <a href="/guides/finger-tricks.html">finger
    tricks</a> shows how to find a way round it.</p>

    <h2 id="session">A session of 45 minutes</h2>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>For</th><th>Do</th><th>Why</th></tr>
        <tr><td>5 minutes</td><td>Solves without a timer</td><td>Warm hands, nothing to prove</td></tr>
        <tr><td>15 minutes</td><td>One drill, for the weakest part of your split</td><td>This is the practice. The rest supports it.</td></tr>
        <tr><td>15 minutes</td><td>Slow solves that use what you just drilled</td><td>A skill that only works in a drill does not lower your average</td></tr>
        <tr><td>10 minutes</td><td>Two averages of five, timed, with no restarts</td><td>The part that resembles <a href="/guides/competition-nerves.html">a competition</a></td></tr>
    </table>
    </div>

    <p>With only 15 minutes, keep a short drill and one average of five. Four short sessions spread over
    a week do more than one long one on Sunday, because having to bring something
    back after a day or two is what makes it stick.</p>

    <p>Keep the same drill for a week or two. Changing it every day feels productive and makes it
    impossible to know what worked.</p>

    <h2 id="luck">Is it progress, or luck?</h2>

    <p>Imagine someone who averages 20 seconds, and whose solves vary by an ordinary amount: two out
    of three land within ${h.luck.sd} seconds of 20. We had a computer do many thousands of averages for
    that person without ever letting them improve. The middle column is how much the averages moved
    anyway: 19 out of 20 fell between those two times. Then we made the same person one second
    faster. The last column is how often a new average was still worse than an old one.</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Average of</th><th>No change: between</th><th>1 second faster: still looks worse</th></tr>
        ${h.luck.rows}
    </table>
    </div>

    <p>So one average of five cannot tell you whether this week's drill worked. Chance alone can
    move it by two seconds either way. Compare averages of 100, or everything you did this week with
    everything you did last week.</p>

    <p>Best times are even less informative. The same person, still never improving, would expect a
    best single of about ${h.luck.best[10]} after 10 solves, ${h.luck.best[100]} after 100 and ${h.luck.best[1000]} after 1,000. A new
    personal best is a good reason to be pleased, but it mostly counts how many solves you have
    done.</p>

    <h2 id="stuck">When you are stuck</h2>

    <ul>
        <li><strong>Do the test again.</strong> The weak part moves. If you spent two months on F2L, it may now be the cross.</li>
        <li><strong>Expect new algorithms to slow you down.</strong> For a few weeks a new case costs more than the old way of solving it. <a href="/guides/learn-oll-pll.html">That dip is normal</a>.</li>
        <li><strong>Do not change method.</strong> The pauses come with you. <a href="/guides/cfop-roux-zz.html">The comparison of methods</a> explains when changing does make sense.</li>
        <li><strong>Do not blame the cube</strong> unless it locks up or turns on its own. If it does, <a href="/guides/speedcube-maintenance.html">ten minutes of maintenance</a> usually costs less than a new one.</li>
        <li><strong>Take a day off.</strong> Sore fingers and annoyed solves teach bad habits.</li>
    </ul>

    <h2 id="now">Train this now</h2>

    <ul>
        <li><a href="/timer.html">Split the solve on the timer</a>: turn on <strong>Phases</strong> and find your slowest part</li>
        <li><a href="/#trainers/metro">Look-ahead metronome</a>: one turn per beat, without missing any</li>
        <li><a href="/#trainers/plan">Today's training</a>: 15, 30 or 60 minutes, made from your times and your goal</li>
    </ul>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/guides/finger-tricks.html">Finger tricks</a>: if the test says it is your hands</li>
            <li><a href="/algorithms/f2l.html">F2L, all ${h.count.F2L} cases</a>: if it says it is the middle of the solve</li>
            <li><a href="/guides/competition-nerves.html">Why your solves fall apart under pressure</a>: if it only happens when it counts</li>
        </ul>
    </div>`,
};

const fingers = {
    file: 'guides/finger-tricks.html',
    date: DATE,
    title: 'Finger tricks: turning a cube without letting go',
    description: 'Which finger makes each turn, the four sequences worth drilling and how many times to repeat them until the cube is solved again, and what the 78 OLL and PLL algorithms ask of your hands, counted.',
    ogDescription: 'Which finger makes each turn, what to drill, and what 78 algorithms ask of your hands.',
    crumb: CRUMB + 'Finger tricks',
    body: h => `
    <h1>Finger tricks</h1>
    <p class="page-meta">${h.by} · Guide · published ${h.date}</p>

    <p class="page-lede">When you learn to solve a cube you turn it by grabbing a face with your
    whole hand. It works, but the hand has to come back afterwards, and the cube waits. A finger
    trick turns a layer with one finger while the rest of the hand stays where it is.</p>

    <nav class="page-toc" aria-label="Sections">
        <a href="#grip">The home grip</a>
        <a href="#fingers">A finger for each turn</a>
        <a href="#counted">What algorithms ask for</a>
        <a href="#loops">Loops to drill</a>
        <a href="#positions">Three hand positions</a>
        <a href="#learn">Learning a new one</a>
        <a href="#mistakes">Common mistakes</a>
    </nav>

    <h2 id="grip">The home grip</h2>

    <p>Hold the cube with both hands, white or yellow on top.</p>

    <ul>
        <li><strong>Thumbs</strong> on the front face, one on each side.</li>
        <li><strong>Index fingers</strong> behind the top layer, near the two back corners.</li>
        <li><strong>Middle and ring fingers</strong> on the back, holding the two layers below. The ring fingers sit low enough to reach the bottom layer.</li>
    </ul>

    <p>To check it, pull the top layer with your right index finger, then pull it back with your left
    one. If nothing else in either hand had to move, this is your home grip. Everything below starts
    here and tries to come back here. Hold the cube loosely: a tight grip presses the layers together
    and makes every turn harder.</p>

    <h2 id="fingers">A finger for each turn</h2>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Turn</th><th>What does it</th><th>How</th></tr>
        <tr><td>{{R}} {{R'}}</td><td>Right wrist</td><td>The hand stays on the right side and turns with it. Nothing lets go.</td></tr>
        <tr><td>{{L}} {{L'}}</td><td>Left wrist</td><td>The same, on the other side.</td></tr>
        <tr><td>{{U}}</td><td>Right index finger</td><td>Pulls the back right corner towards you.</td></tr>
        <tr><td>{{U'}}</td><td>Left index finger</td><td>Pulls the back left corner towards you.</td></tr>
        <tr><td>{{U2}}</td><td>Right index, then right middle finger</td><td>Two flicks in one movement, like drumming your fingers.</td></tr>
        <tr><td>{{F}}</td><td>Right index finger</td><td>Reaches over the top and pushes the front layer down on the right.</td></tr>
        <tr><td>{{F'}}</td><td>Right thumb</td><td>Pushes the front layer up on the right.</td></tr>
        <tr><td>{{D}}</td><td>Left ring finger</td><td>Pulls the bottom back left corner towards you.</td></tr>
        <tr><td>{{D'}}</td><td>Right ring finger</td><td>Pulls the bottom back right corner towards you.</td></tr>
        <tr><td>{{M'}}</td><td>Left ring finger</td><td>Pulls the middle slice down at the back.</td></tr>
        <tr><td>{{M2}}</td><td>Left ring, then left middle finger</td><td>The same pull, twice in a row.</td></tr>
    </table>
    </div>

    <p>These are the usual choices, and hands differ. {{F}} in particular has several good versions.
    What matters is that you pick one, use it every time, and do not have to let go to do it.</p>

    <h2 id="counted">What the algorithms actually ask for</h2>

    <p>It is easy to spend weeks on a clever {{F}} that you rarely need. So we counted every turn in
    the ${h.count.OLL + h.count.PLL} OLL and PLL algorithms on this site, ${h.asked.total} turns in all:</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Layer</th><th>Turns</th><th>Share</th></tr>
        ${h.asked.rows}
    </table>
    </div>

    <p>Four turns out of five are the right side or the top. If your {{R}} and your {{U}} are
    good, most of the work is done.</p>

    <p>The other thing the count shows is less obvious. {{U'}} comes up ${h.asked.U["U'"]} times and {{U}} comes up
    ${h.asked.U.U}, with ${h.asked.U.U2} half turns besides. Your left index finger has as much to do as your right one. If
    you are right-handed it is probably the slower one, so it is worth training by itself: ten {{U'}} in a
    row, evenly, with nothing else moving.</p>

    <h2 id="loops">Loops: drills that check themselves</h2>

    <p>Repeat any sequence often enough and the cube comes back to solved. That makes a good drill,
    because the cube tells you at the end whether you did it right. Start solved, do the whole loop
    without stopping, and look.</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Sequence</th><th>Repeat</th><th>Turns in all</th><th>What it trains</th></tr>
        ${h.loops([
        ["R U R' U'", 'Right wrist and both index fingers, one after the other. Start with this one.'],
        ["L' U' L U", 'The same with the left hand leading. It feels wrong for a week.'],
        ["R' F R F'", 'The right index finger and thumb on the front layer.'],
        ["R U R' U R U2 R'", 'The Sune: the flick in <code>U2</code> without losing the rhythm.'],
        [h.alg('PLL', 'Ua'), 'The middle slice, with the ring finger. This is the Ua perm.'],
        [h.alg('PLL', 'T'), 'Several of these put together. This is the T perm.'],
    ])}
    </table>
    </div>

    <p>If the cube is not solved at the end, one of the turns was wrong or incomplete. Do it again
    more slowly. For a long one, {{R U}} on its own needs ${h.order('R U')} repetitions, which is ${h.order('R U') * 2} turns.</p>

    <p>The first and third sequences are worth more than the others. {{R U R' U'}} appears complete
    inside ${h.within(["R U R' U'"])} of the ${h.count.OLL + h.count.PLL} algorithms, {{R' F R F'}} inside ${h.within(["R' F R F'"])}, and ${h.within(["R U R' U'", "R' F R F'"])} contain at least one of
    the two. When they are automatic, you already know a good part of those algorithms.</p>

    <h2 id="positions">Your right hand has three positions</h2>

    <p>From the home grip, with your thumb in front, an {{R}} carries your hand up until the thumb is
    on top. An {{R'}} takes it down until the thumb is underneath. Those are the three positions a
    wrist reaches comfortably: thumb in front, on top, underneath. An algorithm that stays inside
    them can be done without ever letting go of the right side.</p>

    <p>You can follow any algorithm this way before you learn it. Count one step up for each {{R}},
    one step down for each {{R'}}, two either way for {{R2}}, and ignore the rest. We did that for all
    ${h.count.OLL} OLL algorithms here:</p>

    <ul>
        <li><strong>${h.reach.OLL[1].length} need only two positions.</strong> They are the easiest to make fast. Of the <a href="/algorithms/2-look-oll-pll.html">seven cases with the yellow cross</a> these are ${h.reach.cross}.</li>
        <li><strong>The other ${h.reach.OLL[2].length} need all three.</strong> It matters where the hand starts: if the first turn is an {{R'}} that is followed by another one, begin with your thumb on top.</li>
        <li><strong>None needs a fourth.</strong></li>
    </ul>

    <p>In PLL, the four G perms and the V perm do need a fourth, so at some point the right hand has
    to let go and take hold again. That is probably part of why people find them awkward. Choose the
    place yourself: the best one is while the left hand is making a turn, so that the regrip costs
    no time.</p>

    <h2 id="learn">Learning the fingers of a new algorithm</h2>

    <ol>
        <li><strong>Go through it one turn at a time</strong> and decide which finger makes each one. If you have to let go, note where.</li>
        <li><strong>Try to move that place.</strong> Start with the thumb on top or underneath, or use another finger for the turn before.</li>
        <li><strong>Repeat it slowly, always with the same fingers.</strong> Your hands learn whatever you repeat, including the mistakes.</li>
        <li><strong>Film your hands.</strong> In slow motion you see at once which finger arrives late, and you cannot feel that while you are doing it.</li>
        <li><strong>Speed up last.</strong> If it breaks when you go faster, go back to the speed at which it did not.</li>
    </ol>

    <p>The <a href="/#trainers/algs">algorithm sets</a> in the trainers can play a case in slow motion and
    name the finger for each turn, and let you put a video of your own hands beside it. The video
    stays in your browser.</p>

    <h2 id="mistakes">Common mistakes</h2>

    <ul>
        <li><strong>Pushing too hard.</strong> A layer that flies past its place has to be brought back before the next turn. Use just enough force to arrive.</li>
        <li><strong>Lifting the fingers.</strong> A finger that travels three centimetres away from the cube has to travel them back.</li>
        <li><strong>Letting go after every {{R}}.</strong> In the algorithms counted above, the next turn of that side is {{R'}} four times out of five, and that brings your hand home by itself.</li>
        <li><strong>Turning fast between pauses.</strong> Quick hands do not help if they are waiting for your eyes. <a href="/guides/how-to-practise-speedcubing.html#test">The ten-minute test</a> tells you which of the two is slower.</li>
        <li><strong>Fighting the cube.</strong> If one finger cannot move the top layer, the cube is probably too tight. <a href="/guides/speedcube-maintenance.html#tension">Loosen it</a> before you blame your hands.</li>
    </ul>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/guides/how-to-practise-speedcubing.html">How to practise</a>: whether your hands are what is slowing you down</li>
            <li><a href="/algorithms/2-look-oll-pll.html">2-look OLL and PLL</a>: 16 algorithms to try this on</li>
            <li><a href="/guides/speedcube-maintenance.html">Looking after a speedcube</a>: tension, cleaning and lubricant</li>
        </ul>
    </div>`,
};

const care = {
    file: 'guides/speedcube-maintenance.html',
    date: DATE,
    title: 'How to look after a speedcube: tension, cleaning and lubricant',
    description: 'What to do when a cube is slow, loose, gritty or locks up. How to set the tension, clean it without ruining it, how much lubricant to use, and how to spot a cube that was put together wrong and cannot be solved.',
    ogDescription: 'Slow, loose, gritty or impossible to solve: what each one means and what to do.',
    crumb: CRUMB + 'Looking after a speedcube',
    body: h => `
    <h1>How to look after a speedcube</h1>
    <p class="page-meta">${h.by} · Guide · published ${h.date}</p>

    <p class="page-lede">A good cube needs very little: the right tension, a clean inside and a drop
    of lubricant now and then. It is easy to do too much, so this guide starts with how to tell what is
    wrong, and only then takes anything apart.</p>

    <nav class="page-toc" aria-label="Sections">
        <a href="#symptoms">What is wrong with it?</a>
        <a href="#tension">Tension</a>
        <a href="#apart">Taking it apart</a>
        <a href="#clean">Cleaning</a>
        <a href="#lube">Lubricant</a>
        <a href="#impossible">A cube that cannot be solved</a>
        <a href="#competition">Before a competition</a>
    </nav>

    <h2 id="symptoms">What is wrong with it?</h2>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>What you notice</th><th>Usual cause</th><th>Try first</th></tr>
        <tr><td>One finger cannot turn a layer</td><td>Too tight, or dry</td><td>Loosen all six sides a little</td></tr>
        <tr><td>Layers turn too far, or the cube bends in your hands</td><td>Too loose</td><td>Tighten all six sides a little</td></tr>
        <tr><td>Pieces come out, or corners twist on their own</td><td>Too loose, or uneven</td><td>Make the six sides equal, then tighten</td></tr>
        <tr><td>One side feels different from the others</td><td>Uneven tension</td><td>Adjust that side to match, not the other five</td></tr>
        <tr><td>It feels gritty and sounds scratchy</td><td>Dust, hair and worn plastic inside</td><td>Clean it</td></tr>
        <tr><td>It is slow and sticky just after you lubricated it</td><td>Too much lubricant</td><td>Do a few dozen solves, then wipe out what is left</td></tr>
        <tr><td>It was fine and has slowly become dry and noisy</td><td>The lubricant has worn off</td><td>One or two drops</td></tr>
        <tr><td>It reaches the last layer and one piece is wrong</td><td>It was put together wrong, or a corner twisted</td><td><a href="#impossible">See below</a></td></tr>
    </table>
    </div>

    <p>Change one thing, do about twenty solves, and then decide. If you adjust the tension, clean it
    and add lubricant on the same afternoon, you will not know which of them helped.</p>

    <h2 id="tension">Tension</h2>

    <p>Under each centre cap there is a screw with a spring. Tightening it presses that side against
    the core. Many recent cubes have a dial or a small key instead of a plain screw, and some have two
    settings, one for the spring and one for the distance. Look at the leaflet that came with yours
    before you turn anything.</p>

    <ol>
        <li>Lift the centre cap with a fingernail, at the notch if there is one. On a cube without caps, the whole centre usually comes off.</li>
        <li>Turn the screw a quarter turn: clockwise to tighten, anticlockwise to loosen.</li>
        <li>Do <strong>exactly the same</strong> to the other five sides.</li>
        <li>Put the caps back and do twenty solves.</li>
    </ol>

    <p>To check that the six sides are equal, hold the cube by two opposite sides and pull gently.
    Compare how far the layers open, in the three directions. They should open by the same amount.</p>

    <p>Looser is not faster. A loose cube forgives a layer that is not lined up, but it also
    overshoots, twists corners and comes apart. If you are unsure, start on the tight side and loosen
    it little by little until one finger moves the top without effort.</p>

    <h2 id="apart">Taking it apart, and putting it back</h2>

    <ol>
        <li>Solve it first. Then every piece tells you where it goes.</li>
        <li>Turn the top layer by 45 degrees, half of a normal turn.</li>
        <li>Put a thumb under one of the edges that now stick out and lift. It should come out with gentle pressure. If it does not, loosen that side rather than forcing it.</li>
        <li>The corners beside the gap now slide out, and the rest follows.</li>
        <li>To put it back, build it <strong>solved</strong>, from the bottom up. The last piece is an edge of the top layer, pressed in with the layer at 45 degrees again.</li>
    </ol>

    <p>Leave the core in one piece. There is little to clean in it, and the springs are the easiest
    part to lose.</p>

    <h2 id="clean">Cleaning</h2>

    <p>How often depends on where your cube lives. One that travels in a school bag collects more than
    one that stays on a desk. When it sounds gritty, it is time.</p>

    <ol>
        <li>Wipe every piece with a dry cloth that does not leave fluff. Most of the time this is enough.</li>
        <li>Use a dry, soft toothbrush for the corners and grooves, and for the arms of the core.</li>
        <li>If the pieces are sticky with old lubricant, use lukewarm water with a drop of washing-up liquid, on a cloth or on the toothbrush.</li>
        <li>Let everything dry completely before you put it together. Overnight is safe.</li>
    </ol>

    <p><strong>Keep the core out of the water</strong>, because the screws and springs can rust. If
    your cube has magnets, wipe the pieces instead of soaking them, for the same reason and because
    of the glue. Do not use acetone, bleach or strong alcohol: they can attack the plastic, the
    stickers and the glue.</p>

    <h2 id="lube">Lubricant</h2>

    <p>There are two families, and they do different jobs.</p>

    <div class="page-table-scroll">
    <table class="page-table">
        <tr><th>Type</th><th>What it is like</th><th>Where it goes</th></tr>
        <tr><td>Silicone</td><td>Lasts long, and slows the cube down at first if it is thick</td><td>The core and springs, and the pieces in small amounts</td></tr>
        <tr><td>Water-based</td><td>Fast straight away, and wears off sooner</td><td>The pieces only. Keep it off the metal.</td></tr>
    </table>
    </div>

    <ol>
        <li>Clean the cube first. Lubricant on top of dust makes a paste.</li>
        <li>Take out one edge and put <strong>one or two drops</strong> on the pieces inside.</li>
        <li>Put the edge back and turn every side for a minute or two, to spread it.</li>
        <li>Do twenty solves before deciding whether it needs more. You can always add a drop. Taking one out means cleaning the cube again.</li>
    </ol>

    <p>Use a lubricant made for cubes. Cooking oil goes sticky, and petroleum jelly and the sprays
    sold for hinges and locks are made for metal and can damage the plastic.</p>

    <h2 id="impossible">A cube that cannot be solved</h2>

    <p>If a cube has been dropped or taken apart, you may reach the last layer and find something no
    sequence can fix. There are three kinds:</p>

    <div class="case-grid">
        ${h.broken()}
    </div>

    <p>You can often spot it before the end. When the first two layers are finished, count the yellow
    <strong>edges</strong> facing up. There are always none, two or four. One or three means that an
    edge is flipped. Once you have the yellow cross, count the yellow <strong>corners</strong> facing
    up: none, one, two or four are possible, and three is not.</p>

    <p>Somebody who puts a cube together without looking has one chance in twelve of ending up with
    one that can be solved. The corners can be twisted in three ways overall and only one works. The
    edges can be flipped in two and only one works. The same goes for the swaps, and 3 × 2 × 2 is 12.
    That is why it pays to build it solved.</p>

    <h2 id="competition">Before a competition</h2>

    <ul>
        <li><strong>Do the maintenance a week before.</strong> A cube that you cleaned and adjusted last night feels like somebody else's cube.</li>
        <li><strong>Check that nothing is about to come off:</strong> centre caps, and stickers if it has them.</li>
        <li><strong>Take a second cube</strong> that you have practised with, even if it is worse.</li>
        <li><strong>Know what you may repair.</strong> If a piece comes out or a corner twists in the middle of an attempt, there are rules about what you can do. They are in Article 5 of the <a href="https://www.worldcubeassociation.org/regulations/" target="_blank" rel="noopener noreferrer">official WCA regulations</a>. Read it before the day, and call the Delegate if you are in doubt.</li>
    </ul>

    <h2>Will it make you faster?</h2>

    <p>A little, once: going from a bad cube to a decent one in good condition is a real improvement.
    After that, the difference between two good cubes is small beside what a few weeks of practice
    can do. If your cube turns with one finger, does not lock up and does not come apart, it is
    not what is holding you back. <a href="/guides/how-to-practise-speedcubing.html">This test</a>
    shows what is.</p>

    <div class="page-next">
        <h2>Read next</h2>
        <ul>
            <li><a href="/guides/finger-tricks.html">Finger tricks</a>: what a well-adjusted cube lets you do</li>
            <li><a href="/guides/first-wca-competition.html">Your first WCA competition</a>: what happens on the day</li>
            <li><a href="/guides/how-to-solve-a-rubiks-cube.html">How to solve a Rubik's Cube</a>: so you can take it apart solved</li>
        </ul>
    </div>`,
};

module.exports = [practise, fingers, care];
