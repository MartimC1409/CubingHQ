/* The words of the pages scripts/build_learn_pages.js writes: the
   beginner's tutorial and the OLL, PLL, F2L and 2-look pages.

   Everything here was written for this site. The drawings, the odds, the
   move counts and the mirrors are worked out on the cube model by the
   build, and scripts/test_learn_pages.js checks what the notes say about
   each case ("headlights on the left", "corner up at the back right")
   against the model, so a note cannot describe another case.

   {{R U R'}} is an algorithm. Sides are those of the drawing: the front
   is its bottom edge. */
'use strict';

/* ---- OLL ---------------------------------------------------------- */

const OLL_GROUPS = [
    { id: 'cross', title: 'Cross: all four edges up', intro: 'The edges are done and only the corners need turning. These seven are the second half of <a href="/algorithms/2-look-oll-pll.html">2-look OLL</a>, so learn them before any other group. Count the corners that are up: none (21, 22), one (26, 27) or two (23, 24, 25).', cases: {
        27: 'Corner up at the front left, and the front right corner points at you. This is the Sune, the most useful algorithm on the page.',
        26: 'Corner up at the back right, and the front left corner points at you. The Anti-Sune, the Sune played backwards.',
        21: 'No corners up, and headlights on the left and on the right. Known as H.',
        22: 'No corners up, headlights on the left only. The other two corners point to the front and to the back. Known as Pi.',
        23: 'The two back corners are up, with headlights in front. Known as U.',
        24: 'The two right corners are up. The loose ones point to the front and to the back. Known as T.',
        25: 'Two corners up on a diagonal. The loose ones point to the front and to the right. Known as L, or bowtie.',
    } },
    { id: 't', title: 'T shapes', intro: 'The yellow stickers draw a T lying on its side. Both cases have the same top, so look at the two loose corners on the left. Two short algorithms, and the first ones to learn after the cross group.', cases: {
        33: 'The loose corners point away from each other, one to the front and one to the back.',
        45: 'Headlights on the left. The same moves turn a line into a cross in the beginner\'s method, so you may know this one already.',
    } },
    { id: 'square', title: 'Squares', intro: 'A 2x2 yellow square in one corner of the top. Both algorithms are built like the Sune and the Anti-Sune with the first and last turns made wide, so this pair is almost free once you know the cross group.', cases: {
        5: 'The square is at the front right.',
        6: 'The square is at the back right. {{r U2 R\' U\' R U\' r\'}} is an Anti-Sune with the first and last turns made wide.',
    } },
    { id: 'lightning', title: 'Lightning bolts', intro: 'A zigzag through the centre. In four of them the edges make an L and one corner continues it; in the other two (39, 40) the edges make a line with a corner at each end, on opposite sides.', cases: {
        7: 'Edges up at the back and on the left, corner up at the front left. The Sune with wide first and last turns.',
        8: 'Edges up in front and on the left, corner up at the back left. The mirror of 7.',
        11: 'Edges up in front and on the right, corner up at the front left.',
        12: 'Edges up at the back and on the right, corner up at the back left.',
        39: 'A line from left to right, with one corner up at the front left and one corner up at the back right.',
        40: 'The mirror of 39: one corner up at the back left and one corner up at the front right.',
    } },
    { id: 'p', title: 'P shapes', intro: 'A square with one more corner beside it, like the letter P. First ask whether any side is a full bar of yellow: 43 and 44 have one, 31 and 32 do not.', cases: {
        43: 'The square is at the back left, and there is a bar in front.',
        44: 'The square is at the front right, and there is a bar on the left. The same moves as 45, with a wide {{f}} in place of {{F}}.',
        31: 'The square is at the back right. No bar: the loose corners point to the front and to the back.',
        32: 'The square is at the front right. No bar either: the loose corners point to the front and to the back.',
    } },
    { id: 'line', title: 'Lines', intro: 'Three yellow stickers in a row and no corners up. The sides tell the four apart, and between them they show every mix of bars and headlights.', cases: {
        51: 'The line runs left to right, with headlights on the right.',
        52: 'The line runs front to back, with a bar on the left.',
        55: 'The line runs left to right, with bars in front and at the back.',
        56: 'The line runs left to right, with headlights on the left and on the right.',
    } },
    { id: 'c', title: 'C shapes', intro: 'Two opposite edges and two corners on the same side, which leaves a C. Check which side the loose corners point to.', cases: {
        34: 'The C opens to the right. The loose corners point to the front and to the back.',
        46: 'The C opens to the left, with a bar on the right.',
    } },
    { id: 'w', title: 'W shapes', intro: 'A staircase from the front left to the back right. The tops are identical, so read the corner at the front right.', cases: {
        36: 'The front right corner points to the front.',
        38: 'The front right corner points to the right.',
    } },
    { id: 'corners', title: 'All corners up', intro: 'Only two edges need flipping. Are the missing edges next to each other, or opposite?', cases: {
        28: 'The missing edges are next to each other, in front and on the right.',
        57: 'The missing edges are opposite each other, front and back.',
    } },
    { id: 'l', title: 'Small L shapes', intro: 'No corners up, and two edges up side by side. Sort them by their sides: 47 and 48 have only headlights, 49 and 50 have only a bar, 53 and 54 have both.', cases: {
        47: 'Edges up at the back and on the left. Headlights at the back.',
        48: 'Edges up at the back and on the left. Headlights on the left. It is 45 with its middle four moves done twice.',
        49: 'Edges up at the back and on the right. A bar on the left.',
        50: 'Edges up in front and on the right. A bar on the left.',
        53: 'Edges up in front and on the right. A bar on the left, headlights on the right.',
        54: 'Edges up at the back and on the right. A bar on the left, headlights on the right.',
    } },
    { id: 'fish', title: 'Fish', intro: 'An L of edges, or a full square, with the corner diagonally opposite also up. In 9 and 10 that is the only corner up; 35 and 37 have the square too.', cases: {
        9: 'Edges up at the back and on the left, corner up at the front right.',
        10: 'Edges up in front and on the left, corner up at the back right.',
        35: 'The square is at the front right. The loose corners point to the front and to the right, the sides the square is on.',
        37: 'The square is at the back left. The loose corners point to the front and to the right, away from the square.',
    } },
    { id: 'knight', title: 'Knight moves', intro: 'A line with one corner beside one end, like a knight\'s move in chess. Look at the side the raised corner is on: does it have two yellow stickers, or only the middle one?', cases: {
        13: 'One corner up at the front left, and two yellow stickers in front.',
        14: 'One corner up at the front right, and two yellow stickers in front.',
        15: 'One corner up at the front right, and only the middle sticker in front.',
        16: 'One corner up at the back right, and only the middle sticker at the back.',
    } },
    { id: 'awkward', title: 'Awkward shapes', intro: 'Two corners up on one side and an L of edges. From above, 29 looks exactly like 42, and 30 looks like 41 turned round, so the top is not enough: 41 and 42 have headlights, 29 and 30 do not.', cases: {
        29: 'The two back corners are up. The loose corners point to the left and to the right.',
        30: 'The two left corners are up. The loose corners point to the front and to the back.',
        41: 'The two front corners are up, with headlights at the back. A Sune followed by the moves of 45.',
        42: 'The two back corners are up, with headlights in front.',
    } },
    { id: 'dot', title: 'Dots: no edges up', intro: 'Every side shows yellow in its middle. They are rare and their algorithms are long, so most people learn them last. Count the corners that are up: none (1, 2), one (3, 4), two (17, 18, 19) or four (20).', cases: {
        1: 'No corners up. Bars on the left and on the right.',
        2: 'No corners up, and a single bar in front.',
        3: 'One corner up at the front right. The front shows only its middle sticker.',
        4: 'One corner up at the back right. The back shows only its middle sticker.',
        17: 'Two corners up on a diagonal, back left and front right.',
        18: 'The two right corners are up, and there is a bar on the left.',
        19: 'The two right corners are up as in 18, but with no bar: the loose corners point to the front and to the back.',
        20: 'All four corners up and no edges: an X. The rarest case of all.',
    } },
];

/* ---- PLL ---------------------------------------------------------- */

const PLL_GROUPS = [
    { id: 'edges', title: 'Only edges move', intro: 'The corners are already right, so every side has headlights or a bar. These four are the last step of <a href="/algorithms/2-look-oll-pll.html">2-look PLL</a>. The algorithms here turn the middle slice, {{M}}. Most people flick it with a ring finger, and {{M2}} is two quick flicks.', cases: {
        Ua: 'A bar at the back and headlights on the other sides. The front edge has the colour of the right side, so the three edges travel anticlockwise.',
        Ub: 'A bar at the back again, but the front edge has the colour of the left side: the edges travel clockwise. It is Ua with the {{U}} turns reversed.',
        H: 'Headlights on all four sides, each with the opposite colour in the middle. Rare, and one of the fastest to turn.',
        Z: 'Headlights on all four sides, each with a neighbour\'s colour in the middle. Hold it so that the front edge has the colour of the right side.',
    } },
    { id: 'corners', title: 'Only corners move', intro: 'All four edges are right. In the A perms one corner is right too, and it sits inside a solid block of matching stickers. Both algorithms are drawn with that block at the front left.', cases: {
        Aa: 'Headlights at the back, and blocks in front and on the left that meet at the solved corner.',
        Ab: 'Headlights on the right, and the same blocks in front and on the left. The three corners go the other way round.',
        E: 'No headlights, no blocks and no bar on any side: the only PLL with nothing at all to hold on to. Two pairs of corners swap.',
    } },
    { id: 'adjacent', title: 'Two corners on one side swap', intro: 'Two neighbouring corners trade places, and so do two edges. The corners that stay show headlights or a bar, and that is the side to look for first.', cases: {
        T: 'Headlights on the left, with blocks in front and at the back that both touch them. If you learn one PLL first, make it this one.',
        F: 'A bar on the left and nothing else anywhere.',
        Ja: 'A bar on the left and a block on each of the other sides. The block in front touches the bar.',
        Jb: 'A bar on the left and a block on each of the other sides. The block in front is at the far end from the bar.',
        Ra: 'Headlights on the left and a single block in front, touching them.',
        Rb: 'Headlights in front and a single block on the left, touching them.',
    } },
    { id: 'diagonal', title: 'Two corners on a diagonal swap', intro: 'No side has headlights or a bar, because no two neighbouring corners are right. Count the blocks: two for V and Y, four for the N perms.', cases: {
        Y: 'Blocks in front and on the right that do not touch each other.',
        V: 'Blocks in front and on the left that meet at the front left corner.',
        Na: 'Four blocks, each at the right-hand end of its side as you look straight at it.',
        Nb: 'Four blocks, each at the left-hand end of its side as you look straight at it.',
    } },
    { id: 'g', title: 'G perms', intro: 'Three corners and three edges move at once. All four are drawn with the headlights on the left, and each has exactly one block. Where that block is tells you which G it is, so learn the four together, as one question with four answers.', cases: {
        Ga: 'Headlights on the left, and the only block in front, at the far end from them.',
        Gb: 'Headlights on the left, and the only block on the right, at its back end.',
        Gc: 'Headlights on the left, and the only block at the back, at the far end from them.',
        Gd: 'Headlights on the left, and the only block on the right, at its front end.',
    } },
];

/* ---- F2L ---------------------------------------------------------- */

const F2L_GROUPS = [
    { id: 'basic', title: 'The four inserts', from: 1, to: 4, intro: 'Every other case ends in one of these, so learn them until you do not have to think. In 1 and 2 the corner and the edge are already side by side with their colours matching: turn the pair out of the way and bring it down. In 3 and 4 the pieces are apart, and three moves join them on the way in.' },
    { id: 'side', title: 'Both on top, white on the side', from: 5, to: 16, intro: 'Compare the sticker on top of the corner with the sticker on top of the edge. <strong>If they are the same colour</strong>, the pair has to end up side by side, as in cases 1 and 2. <strong>If they are different</strong>, you want them apart, as in 3 and 4. So in cases 5 to 15 the first moves put the pieces where one of the four inserts can finish. Case 16 is the odd one out: it turns the corner over on the way and finishes with the insert of case 3.' },
    { id: 'up', title: 'Both on top, white facing up', from: 17, to: 24, intro: 'With white on top the corner cannot go in directly. The first moves lift the slot, tip the corner onto its side and leave one of the four inserts. If the edge touches the corner (17, 18, 23, 24) that takes some care; if it does not, bring the edge above its matching centre first and the rest follows.' },
    { id: 'corner', title: 'Corner in the slot, edge on top', from: 25, to: 30, intro: 'The corner is already at the bottom. If its white sticker faces down (25, 26), only the edge is missing. If it is twisted (27 to 30), take the corner out so that it meets the edge, and put both back. Turn the edge above the centre that matches its side sticker before you start.' },
    { id: 'edge', title: 'Edge in the slot, corner on top', from: 31, to: 36, intro: 'The edge is already in the middle layer, either the right way round (32, 33, 34) or flipped (31, 35, 36). Hold the corner above the slot, then use the first insert to pick the edge up and the second to bring both down.' },
    { id: 'both', title: 'Both in the slot, but wrong', from: 37, to: 41, intro: 'Both pieces are in their slot, and at least one is the wrong way round. These are among the longest cases, and there is no shortcut: take the pair out, and solve the case you get. When you can choose, solve another slot first, because its moves sometimes free this one.' },
];

module.exports = { OLL_GROUPS, PLL_GROUPS, F2L_GROUPS };
