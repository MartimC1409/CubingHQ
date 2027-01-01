/* ============================================================
   Clubs: a school, a city, a group of friends
   ------------------------------------------------------------
   A club's score of the week is the mean of its best three weekly
   league averages (league.js), so a big school and three friends play
   on even terms. People come in with a code its members share; the
   ranking shows names of clubs, never their members or the code.

     coach/_clubs/<id>            { name, type, code, ownerUid, createdAt,
                                    members: { uid: { name, nameOk, at } },
                                    scores: { week: { uid: avg } },
                                    duels: { week: { opp, by, on } } }
     coach/_club_codes/<CODE>     the club's id
     coach/_club_week/<week>/<id> { name, type, avg, n }   the ranking
     coach/<uid>/clubs/<id>       true, to find them by person

   All under /coach, closed in the database rules.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('./rtdb.js');
const accounts = require('./accounts.js');
const { checkNamesIn } = require('./names.js');
const L = require('../../league.js');
const filter = require('../../content-filter.js');

const TYPES = ['school', 'city', 'friends'];
const MAX_MINE = 5, MAX_MEMBERS = 200;
const ID = /^[A-Za-z0-9]{12}$/, CODE = /^[A-HJ-NP-Z2-9]{6}$/;

class ClubError extends Error { constructor(status, code, message) { super(message); this.name = 'ClubError'; this.status = status; this.code = code; } }
const random = (n, abc) => Array.from({ length: n }, () => abc[crypto.randomInt(abc.length)]).join('');
const newId = () => random(12, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789');
const newCode = () => random(6, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');

function ready() { if (!rtdb.isConfigured()) throw new ClubError(503, 'not_configured', 'Clubs are not set up on this deployment yet.'); }
async function load(id) {
    const c = ID.test(id) ? await rtdb.get(`coach/_clubs/${id}`) : null;
    if (!c) throw new ClubError(404, 'no_club', 'That club does not exist any more.');
    return c;
}
async function loadMine(me, id) {
    const c = await load(id);
    if (!c.members || !c.members[me.uid]) throw new ClubError(403, 'not_member', 'You are not in that club.');
    return c;
}
async function memberCard(uid) { const a = await accounts.findByUid(uid); return { name: String((a && a.name) || 'Cuber').slice(0, 40), nameOk: !!a, at: Date.now() }; }

/** Work out the club's line of the ranking again, from its members' averages. */
async function publish(id, week) {
    const c = await rtdb.get(`coach/_clubs/${id}`);
    if (!c) return;
    const s = L.clubScore((c.scores || {})[week]);
    if (!s.n) return rtdb.del(`coach/_club_week/${week}/${id}`);
    const line = { name: c.name, type: c.type, n: s.n };
    if (s.avg !== null) line.avg = s.avg;
    await rtdb.set(`coach/_club_week/${week}/${id}`, line);
}
/** Someone's average of the week, in every club they are in. */
async function addScore(uid, week, avg) {
    for (const id of Object.keys((await rtdb.get(`coach/${uid}/clubs`)) || {})) {
        const m = await rtdb.get(`coach/_clubs/${id}/members/${uid}`);
        if (!m) continue;
        await rtdb.set(`coach/_clubs/${id}/scores/${week}/${uid}`, avg);
        await publish(id, week);
    }
}
/** A new member brings the week they already played. */
async function bringScore(uid, id) {
    const week = L.weekOf(), tier = await rtdb.get(`coach/${uid}/league/weeks/${week}`);
    if (tier === null) return;
    const e = await rtdb.get(`coach/_league/${week}/${tier}/${uid}`);
    if (e && typeof e.avg === 'number') { await rtdb.set(`coach/_clubs/${id}/scores/${week}/${uid}`, e.avg); await publish(id, week); }
}

const mineOf = async me => Object.keys((await rtdb.get(`coach/${me.uid}/clubs`)) || {});
async function room(me) { if ((await mineOf(me)).length >= MAX_MINE) throw new ClubError(400, 'too_many', `You can be in ${MAX_MINE} clubs at most.`); }

async function create(me, name, type) {
    ready();
    const clean = String(name || '').replace(/\s+/g, ' ').trim();
    if (clean.length < 3 || clean.length > 40) throw new ClubError(400, 'bad_name', 'The name needs 3 to 40 characters.');
    if (filter.isBlocked(clean) || filter.cleanName(clean, '') !== clean) throw new ClubError(400, 'bad_name', 'Choose another name.');
    if (!TYPES.includes(type)) throw new ClubError(400, 'bad_type', 'Choose what kind of club it is.');
    await room(me);
    const id = newId();
    let code = newCode();
    if (await rtdb.get(`coach/_club_codes/${code}`)) code = newCode();
    await rtdb.set(`coach/_clubs/${id}`, { name: clean, type, code, ownerUid: me.uid, createdAt: Date.now(), members: { [me.uid]: await memberCard(me.uid) } });
    await rtdb.set(`coach/_club_codes/${code}`, id);
    await rtdb.set(`coach/${me.uid}/clubs/${id}`, true);
    await bringScore(me.uid, id);
    return { id, code };
}
async function join(me, code) {
    ready();
    const c = String(code || '').trim().toUpperCase();
    const id = CODE.test(c) ? await rtdb.get(`coach/_club_codes/${c}`) : null;
    if (!id) throw new ClubError(404, 'bad_code', 'No club has that code.');
    const club = await load(id);
    if (!club.members || !club.members[me.uid]) {
        await room(me);
        if (Object.keys(club.members || {}).length >= MAX_MEMBERS) throw new ClubError(400, 'full', 'That club is full.');
        await rtdb.set(`coach/_clubs/${id}/members/${me.uid}`, await memberCard(me.uid));
        await rtdb.set(`coach/${me.uid}/clubs/${id}`, true);
        await bringScore(me.uid, id);
    }
    return { id };
}
async function drop(uid, id, club) {
    const left = Object.entries(club.members || {}).filter(([u]) => u !== uid).sort((a, b) => a[1].at - b[1].at);
    await rtdb.del(`coach/${uid}/clubs/${id}`);
    if (!left.length) {
        await rtdb.del(`coach/_club_codes/${club.code}`);
        for (const w of Object.keys(club.scores || {})) await rtdb.del(`coach/_club_week/${w}/${id}`);
        await rtdb.del(`coach/_clubs/${id}`);
        return;
    }
    await rtdb.del(`coach/_clubs/${id}/members/${uid}`);
    for (const w of Object.keys(club.scores || {})) if (club.scores[w][uid] !== undefined) { await rtdb.del(`coach/_clubs/${id}/scores/${w}/${uid}`); await publish(id, w); }
    if (club.ownerUid === uid) await rtdb.set(`coach/_clubs/${id}/ownerUid`, left[0][0]);
}
async function leave(me, id) { ready(); await drop(me.uid, id, await loadMine(me, id)); return { left: true }; }
async function remove(me, id, uid) {
    ready();
    const c = await loadMine(me, id);
    if (c.ownerUid !== me.uid) throw new ClubError(403, 'not_owner', 'Only the club\'s owner can do that.');
    if (uid === me.uid || !(c.members || {})[uid]) throw new ClubError(400, 'bad_member', 'That person is not in the club.');
    await drop(uid, id, c);
    // The code they know no longer opens the door.
    const code = newCode();
    await rtdb.del(`coach/_club_codes/${c.code}`);
    await rtdb.set(`coach/_club_codes/${code}`, id);
    await rtdb.set(`coach/_clubs/${id}/code`, code);
    return { removed: true };
}

/** This week's ranking of clubs of a type (or all). Those still short of three people come after. */
async function ranking(week, type) {
    ready();
    const w = L.isWeek(week) ? week : L.weekOf();
    const list = Object.entries((await rtdb.get(`coach/_club_week/${w}`)) || {}).map(([id, c]) => ({ id, name: c.name, type: c.type, n: c.n, avg: typeof c.avg === 'number' ? c.avg : null }))
        .filter(c => !TYPES.includes(type) || c.type === type)
        .sort((a, b) => (a.avg === null) - (b.avg === null) || (a.avg || 0) - (b.avg || 0) || b.n - a.n);
    list.forEach((c, i) => { c.rank = c.avg === null ? null : i + 1; });
    return { week: w, clubs: list.slice(0, 100) };
}
async function duelOf(c, week) {
    const d = (c.duels || {})[week];
    if (!d) return null;
    const o = await rtdb.get(`coach/_clubs/${d.opp}`);
    if (!o) return null;
    const s = L.clubScore((o.scores || {})[week]);
    return { id: d.opp, name: o.name, on: !!d.on, mine: !!d.mine, avg: s.avg, n: s.n };
}
async function view(me, id) {
    ready();
    const c = await loadMine(me, id), week = L.weekOf(), scores = (c.scores || {})[week] || {}, owner = c.ownerUid === me.uid;
    const s = L.clubScore(scores);
    const members = Object.entries(await checkNamesIn(c.members)).map(([uid, m]) => Object.assign({ name: m.name, avg: typeof scores[uid] === 'number' ? scores[uid] : null, me: uid === me.uid, owner: uid === c.ownerUid }, owner ? { uid } : {}))
        .sort((a, b) => (a.avg === null) - (b.avg === null) || (a.avg || 0) - (b.avg || 0) || a.name.localeCompare(b.name));
    return { id, name: c.name, type: c.type, code: c.code, owner, week, avg: s.avg, n: s.n, members, duel: await duelOf(c, week) };
}
async function list(me) {
    ready();
    const out = [];
    for (const id of await mineOf(me)) { try { out.push(await view(me, id)); } catch (e) { if (!(e instanceof ClubError)) throw e; } }
    return { week: L.weekOf(), clubs: out };
}
/** A duel for this week: the owner of one club asks, the owner of the other says yes. */
async function challenge(me, id, opp) {
    ready();
    const c = await loadMine(me, id), week = L.weekOf();
    if (c.ownerUid !== me.uid) throw new ClubError(403, 'not_owner', 'Only the club\'s owner can do that.');
    if (id === opp) throw new ClubError(400, 'bad_duel', 'A club cannot challenge itself.');
    const o = await load(opp), mine = (c.duels || {})[week], theirs = (o.duels || {})[week];
    if ((mine && mine.opp === opp) && (theirs && theirs.opp === id)) {
        if (mine.mine || mine.on) return { on: !!mine.on };
        await rtdb.set(`coach/_clubs/${id}/duels/${week}/on`, true);
        await rtdb.set(`coach/_clubs/${opp}/duels/${week}/on`, true);
        return { on: true };
    }
    if ((mine && mine.on) || (theirs && theirs.on)) throw new ClubError(409, 'busy', 'One of the clubs already has a duel this week.');
    if (theirs) throw new ClubError(409, 'busy', 'That club already has a challenge this week.');
    // Asking somebody else takes back what was asked before.
    if (mine) await rtdb.del(`coach/_clubs/${mine.opp}/duels/${week}`);
    await rtdb.set(`coach/_clubs/${id}/duels/${week}`, { opp, mine: true });
    await rtdb.set(`coach/_clubs/${opp}/duels/${week}`, { opp: id });
    return { on: false };
}

/** For an account's copy and erasure (account-data.js). */
async function collect(uid) {
    const out = {};
    for (const id of await mineOf({ uid })) {
        const c = await rtdb.get(`coach/_clubs/${id}`);
        if (c) out[id] = { name: c.name, type: c.type, owner: c.ownerUid === uid, member: (c.members || {})[uid] || null, averages: Object.fromEntries(Object.entries(c.scores || {}).filter(([, s]) => s[uid] !== undefined).map(([w, s]) => [w, s[uid]])) };
    }
    return out;
}
async function eraseFor(uid) { for (const id of await mineOf({ uid })) { const c = await rtdb.get(`coach/_clubs/${id}`); if (c) await drop(uid, id, c); } }

module.exports = { create, join, leave, remove, ranking, view, list, challenge, addScore, collect, eraseFor, TYPES, ClubError };
