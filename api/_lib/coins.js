/* ============================================================
   Coins, and the collection they buy
   ------------------------------------------------------------
   Earned by taking part, never by being fast, and only for what the
   server itself counts once: a daily challenge (one a day) and a week
   of the league (one a week). Spent on things that only change how
   something looks. No money, no trading, no chance.

   What was earned is not kept as a number. It is worked out every time
   from the challenges and the weeks on the account:

     coach/<uid>/daily           { date: true }    (api/auth/_daily.js)
     coach/<uid>/league/weeks    { week: tier }    (api/auth/_league.js)

   so the same attempt cannot earn twice, and none that counted is
   missed. Only what was bought is kept:

     coach/<uid>/coins           { items: { id: { paid, at } },
                                   on: { cube: id, frame: id } }

   A new value in EARN changes what past days are worth too. A new price
   does not touch who has the item: `paid` is what they gave for it.
   ============================================================ */
'use strict';

const rtdb = require('./rtdb.js');

const EARN = { daily: 10, league: 50 };

/** An id is drawn in emerald-ui.css (10g) and named in i18n.js ('col.i.<id>'). */
const ITEMS = [
    { id: 'pastel', slot: 'cube', price: 80 },
    { id: 'earth', slot: 'cube', price: 120 },
    { id: 'dots', slot: 'cube', price: 150 },
    { id: 'neon', slot: 'cube', price: 200 },
    { id: 'target', slot: 'cube', price: 250 },
    { id: 'gems', slot: 'cube', price: 350 },
    { id: 'steel', slot: 'frame', price: 80 },
    { id: 'ocean', slot: 'frame', price: 150 },
    { id: 'sunset', slot: 'frame', price: 150 },
    { id: 'six', slot: 'frame', price: 250 },
    { id: 'aurora', slot: 'frame', price: 400 },
];
const SLOTS = ['cube', 'frame'];

const bad = (status, code, message) => Object.assign(new Error(message), { status, code });
const itemOf = id => ITEMS.find(item => item.id === id) || null;

/** Everything that earned coins: [{ from, when, coins }]. */
async function earned(uid) {
    const [days, weeks] = await Promise.all([rtdb.get(`coach/${uid}/daily`), rtdb.get(`coach/${uid}/league/weeks`)]);
    return [
        ...Object.keys(days || {}).map(when => ({ from: 'daily', when, coins: EARN.daily })),
        ...Object.keys(weeks || {}).map(when => ({ from: 'league', when, coins: EARN.league })),
    ];
}

const total = list => list.reduce((sum, e) => sum + e.coins, 0);
const spent = kept => Object.values((kept && kept.items) || {}).reduce((sum, item) => sum + item.paid, 0);

/** What is worn in a place, if it is still theirs. */
function worn(kept, slot) {
    const id = kept && kept.on && kept.on[slot], item = itemOf(id);
    return item && item.slot === slot && kept.items && kept.items[id] ? id : null;
}

/** What the page is told. */
const view = (got, kept) => ({
    balance: Math.max(0, got - spent(kept)),
    items: Object.keys((kept && kept.items) || {}),
    on: Object.fromEntries(SLOTS.map(slot => [slot, worn(kept, slot)])),
});

async function wallet(uid) {
    const [list, kept] = await Promise.all([earned(uid), rtdb.get(`coach/${uid}/coins`)]);
    return view(total(list), kept);
}

/** Buys it and puts it on. Asked for twice, it is paid for once. */
async function buy(uid, id) {
    const item = itemOf(id);
    if (!item) throw bad(404, 'no_such_item', 'There is no such item.');
    const got = total(await earned(uid));
    // Two purchases at once: the second is decided again, on what the first left.
    const kept = await rtdb.transact(`coach/${uid}/coins`, (now) => {
        if (now && now.items && now.items[id]) return undefined;
        if (got - spent(now) < item.price) throw bad(409, 'too_few_coins', 'You do not have enough coins for that yet.');
        return {
            items: { ...(now && now.items), [id]: { paid: item.price, at: Date.now() } },
            on: { ...(now && now.on), [item.slot]: id },
        };
    });
    return view(got, kept);
}

/** Puts on something they have, or takes off what is on (id null). */
async function wear(uid, slot, id) {
    if (!SLOTS.includes(slot)) throw bad(400, 'bad_slot', 'There is no such place.');
    const item = itemOf(id);
    const kept = await rtdb.transact(`coach/${uid}/coins`, (now) => {
        if (id !== null && !(item && item.slot === slot && now && now.items && now.items[id])) throw bad(403, 'not_yours', 'That is not in your collection.');
        if (!now || worn(now, slot) === id) return undefined;
        return { ...now, on: { ...now.on, [slot]: id } };
    });
    return view(total(await earned(uid)), kept);
}

/** The frame on somebody's public profile, or null. */
const frameOf = async uid => worn(await rtdb.get(`coach/${uid}/coins`), 'frame');

/** For the copy of the account's data. */
async function collect(uid) {
    const [list, kept] = await Promise.all([earned(uid), rtdb.get(`coach/${uid}/coins`)]);
    return { balance: view(total(list), kept).balance, earned: list, items: (kept && kept.items) || {}, on: (kept && kept.on) || {} };
}

module.exports = { EARN, ITEMS, wallet, buy, wear, frameOf, collect };
