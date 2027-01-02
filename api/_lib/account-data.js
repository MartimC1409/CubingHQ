/* ============================================================
   Everything an account has, to hand over or to erase
   ------------------------------------------------------------
   The privacy policy promises both: a copy of what we hold (GDPR
   art. 15 and 20) and its erasure (art. 17), by the person, without
   writing to us. Every place the server keeps something for an
   account is listed here once, so the copy, the erasure and a change
   of name cannot drift apart:

     accounts/<uid>                   the record (with its friend
                                      requests sent and group list)
     wca_links/<wcaId>                the WCA ID → account map
     coach/<uid>                      the times kept on the account,
                                      the marks on algorithm cases,
                                      the public profile, what coins
                                      bought (coins.js), and what the
                                      retired AI Coach kept
     coach/_handles/<handle>          the profile's address
     coach/_alerts/<uid>              competition alerts
     coach/_daily/<date>/<uid>        daily challenge results (found
                                      through coach/<uid>/daily)
     coach/_league/<week>/<tier>/<uid>  weekly league results (found
                                      through coach/<uid>/league)
     coach/_clubs/<id>                clubs: my place and averages in
                                      each (through coach/<uid>/clubs)
     friends/<uid>, and <uid> in each friend's list
     friend_requests/<uid>, and <uid> in each request sent
     groups/<id>                      owned: deleted; a member: left
     fight_history/<uid>, fight_stats/<uid>   Cube Fights

   Not here: a Cube Fight in progress (deleted within a day by its
   own code) and Battle room messages (pruned with their rooms); the
   policy says so.

   The copy never includes the password hash or a reset token.
   ============================================================ */
'use strict';

const rtdb = require('./rtdb.js');
const clubs = require('./clubs.js');
const coins = require('./coins.js');
const { checkNamesIn } = require('./names.js');

const safeKey = s => String(s).replace(/[.$#[\]/\x00-\x1f\x7f]/g, '_').slice(0, 128);

/** The account's daily challenge results, by date. */
async function dailyEntries(uid, coach) {
    const out = {};
    for (const date of Object.keys((coach && coach.daily) || {})) {
        try { const e = await rtdb.get(`coach/_daily/${date}/${uid}`); if (e) out[date] = e; } catch (err) { /* skip one */ }
    }
    return out;
}

/** The account's weekly league results, by week. */
async function leagueEntries(uid, coach) {
    const out = {};
    for (const [week, tier] of Object.entries((coach && coach.league && coach.league.weeks) || {})) {
        try { const e = await rtdb.get(`coach/_league/${week}/${tier}/${uid}`); if (e) out[week] = Object.assign({ division: tier }, e); } catch (err) { /* skip one */ }
    }
    return out;
}

/** Requests, { uid: { [side]: who, sentAt } }, with names that can be shown (names.js). */
async function requests(map, side) {
    const who = await checkNamesIn(Object.fromEntries(Object.entries(map || {}).map(([uid, r]) => [uid, r && r[side]])));
    return Object.fromEntries(Object.entries(map || {}).map(([uid, r]) => [uid, Object.assign({}, r, { [side]: who[uid] })]));
}

/**
 * A copy of everything held for `uid`, as one object. Their own record is
 * as it is stored; other people's names are as the site shows them.
 */
async function collect(uid) {
    const account = (await rtdb.get(`accounts/${uid}`)) || null;
    const coach = (await rtdb.get(`coach/${uid}`)) || null;
    const [friends, requestsIn, fightHistory, fightStats, alerts] = await Promise.all([
        rtdb.get(`friends/${uid}`),
        rtdb.get(`friend_requests/${uid}`),
        rtdb.get(`fight_history/${safeKey(uid)}`),
        rtdb.get(`fight_stats/${safeKey(uid)}`),
        rtdb.get(`coach/_alerts/${uid}`),
    ]);
    const groups = {};
    for (const gid of Object.keys((account && account.group_ids) || {})) {
        try { const g = await rtdb.get(`groups/${gid}`); if (g) groups[gid] = Object.assign({}, g, { members: await checkNamesIn(g.members) }); } catch (e) { /* skip one */ }
    }
    const record = account ? Object.assign({}, account) : null;
    if (record) {
        delete record.password;
        delete record.reset;
        delete record.resetToken;
        delete record.resetTokenHash;
        delete record.resetExpires;
        if (record.outgoing_requests) record.outgoing_requests = await requests(record.outgoing_requests, 'to');
        if (record.blocked) record.blocked = await checkNamesIn(record.blocked);
    }
    // The synced times come back as sessions of solves, not as storage parts.
    let times = null;
    if (coach && coach.sync) {
        const idx = coach.sync.index || {};
        const parts = coach.sync.parts || {};
        const list = (prefix, n) => { const out = []; for (let i = 0; i < (n || 0); i++) out.push(...(parts[`${prefix}${i}`] || [])); return out; };
        times = {
            timer: Object.entries(idx.timer || {}).filter(([, e]) => e && !e.deleted).map(([sid, e]) => ({
                id: sid, name: e.name, event: e.event, createdAt: e.createdAt, solves: list(`t_${sid}_`, e.chunks),
            })),
            virtualCube: idx.vcube ? list('v_', idx.vcube.chunks) : [],
        };
    }
    // The marks on algorithm cases, the same way.
    const sync = (coach && coach.sync) || {}, algs = (sync.index && sync.index.algs) || {};
    const algorithmProgress = [];
    for (let i = 0; i < (algs.chunks || 0); i++) {
        for (const { k, s, c } of (sync.parts && sync.parts[`a_${i}`]) || []) if (s !== 'new') algorithmProgress.push({ case: k, status: s, changedAt: c ? new Date(c).toISOString() : null });
    }
    const otherCoach = coach ? Object.assign({}, coach) : null;
    if (otherCoach) { delete otherCoach.sync; delete otherCoach.profile; delete otherCoach.daily; delete otherCoach.league; delete otherCoach.clubs; delete otherCoach.coins; }
    return {
        about: 'Everything CubingHQ holds for this account, as of the date below. Times kept only on your devices are not included: export them from the timer.',
        exportedAt: new Date().toISOString(),
        uid,
        account: record,
        times,
        algorithmProgress,
        publicProfile: (coach && coach.profile) || null,
        friends: await checkNamesIn(friends),
        friendRequestsReceived: await requests(requestsIn, 'from'),
        groups,
        cubeFights: { history: fightHistory || {}, record: fightStats || null },
        competitionAlerts: alerts || null,
        dailyChallenge: await dailyEntries(uid, coach),
        weeklyLeagues: await leagueEntries(uid, coach),
        clubs: await clubs.collect(uid).catch(() => ({})),
        coins: await coins.collect(uid),
        retiredAiCoach: otherCoach && Object.keys(otherCoach).length ? otherCoach : null,
    };
}

/**
 * Erases everything held for `uid`. Each step stands alone: one that
 * fails does not stop the others, and is reported, so a retry can
 * finish the job. Returns { failed: [what], done: n }.
 */
async function erase(uid) {
    const failed = [];
    let done = 0;
    const step = async (what, fn) => { try { await fn(); done++; } catch (e) { failed.push(what); } };
    const account = await rtdb.get(`accounts/${uid}`);
    const coach = await rtdb.get(`coach/${uid}/profile`);

    // Friends: my edge in each friend's list, then my list.
    const friends = (await rtdb.get(`friends/${uid}`)) || {};
    for (const f of Object.keys(friends)) await step(`friends/${f}`, () => rtdb.del(`friends/${f}/${uid}`));
    await step('friends', () => rtdb.del(`friends/${uid}`));
    // Requests I sent (in each recipient's inbox), and my inbox.
    for (const to of Object.keys((account && account.outgoing_requests) || {})) {
        await step(`friend_requests/${to}`, () => rtdb.del(`friend_requests/${to}/${uid}`));
    }
    const incoming = (await rtdb.get(`friend_requests/${uid}`)) || {};
    for (const from of Object.keys(incoming)) {
        await step(`outgoing/${from}`, () => rtdb.del(`accounts/${from}/outgoing_requests/${uid}`));
    }
    await step('friend_requests', () => rtdb.del(`friend_requests/${uid}`));
    // Groups: owned ones go (with their place in each member's list);
    // in the others, I leave.
    for (const gid of Object.keys((account && account.group_ids) || {})) {
        const g = await rtdb.get(`groups/${gid}`).catch(() => null);
        if (!g) continue;
        if (g.ownerUid === uid) {
            for (const m of Object.keys(g.members || {})) await step(`group ${gid} member`, () => rtdb.del(`accounts/${m}/group_ids/${gid}`));
            await step(`group ${gid}`, () => rtdb.del(`groups/${gid}`));
        } else {
            await step(`group ${gid}`, () => rtdb.del(`groups/${gid}/members/${uid}`));
        }
    }
    // The public profile's address, then everything under coach/<uid>.
    if (coach && coach.handle) {
        const map = await rtdb.get(`coach/_handles/${coach.handle}`).catch(() => null);
        if (map && map.uid === uid) await step('handle', () => rtdb.del(`coach/_handles/${coach.handle}`));
    }
    const days = (await rtdb.get(`coach/${uid}/daily`).catch(() => null)) || {};
    for (const date of Object.keys(days)) await step(`daily ${date}`, () => rtdb.del(`coach/_daily/${date}/${uid}`));
    const before = failed.length;
    const weeks = (await rtdb.get(`coach/${uid}/league/weeks`).catch(() => null)) || {};
    for (const [week, tier] of Object.entries(weeks)) await step(`league ${week}`, () => rtdb.del(`coach/_league/${week}/${tier}/${uid}`));
    await step('clubs', () => clubs.eraseFor(uid));
    // The lists above are how a retry finds what is left: they go only once it is all gone.
    if (failed.length === before) await step('coach', () => rtdb.del(`coach/${uid}`));
    await step('alerts', () => rtdb.del(`coach/_alerts/${uid}`));
    await step('fight_history', () => rtdb.del(`fight_history/${safeKey(uid)}`));
    await step('fight_stats', () => rtdb.del(`fight_stats/${safeKey(uid)}`));
    if (account && account.wcaId) {
        const link = await rtdb.get(`wca_links/${account.wcaId}`).catch(() => null);
        if (link === uid) await step('wca_links', () => rtdb.del(`wca_links/${account.wcaId}`));
    }
    // The record last: while it exists, a retry can find what is left.
    if (!failed.length) await step('account', () => rtdb.del(`accounts/${uid}`));
    return { failed, done };
}

/**
 * A new name, on the account and on every copy of it, in one write: all
 * of them change or none does. Only copies that are there are written, or
 * a friend from long ago would come back as a name and nothing else.
 *
 * Two are out of reach. Nothing says who blocked this account, so they
 * keep seeing the name they blocked; and Cube Fights history has the
 * opponent's name without saying whose it is.
 */
async function rename(uid, name) {
    const under = async path => (await rtdb.get(path)) || {};
    const [friends, asked, askedMe, groups, inClubs, days, weeks] = await Promise.all([
        `friends/${uid}`, `accounts/${uid}/outgoing_requests`, `friend_requests/${uid}`, `accounts/${uid}/group_ids`,
        `coach/${uid}/clubs`, `coach/${uid}/daily`, `coach/${uid}/league/weeks`,
    ].map(under));
    const copies = [
        ...Object.keys(friends).map(f => `friends/${f}/${uid}`),
        ...Object.keys(asked).map(to => `friend_requests/${to}/${uid}/from`),
        ...Object.keys(askedMe).map(from => `accounts/${from}/outgoing_requests/${uid}/to`),
        ...Object.keys(groups).map(id => `groups/${id}/members/${uid}`),
        ...Object.keys(inClubs).map(id => `coach/_clubs/${id}/members/${uid}`),
        ...Object.keys(days).map(date => `coach/_daily/${date}/${uid}`),
        ...Object.entries(weeks).map(([week, tier]) => `coach/_league/${week}/${tier}/${uid}`),
        `coach/_alerts/${uid}`,
    ];
    const write = { [`accounts/${uid}/name`]: name, [`accounts/${uid}/nameOk`]: true };
    // Somebody who plays every day has hundreds: a few at a time.
    for (let i = 0; i < copies.length; i += 40) {
        await Promise.all(copies.slice(i, i + 40).map(async (path) => {
            if ((await rtdb.get(`${path}/name`)) !== null) Object.assign(write, { [`${path}/name`]: name, [`${path}/nameOk`]: true });
        }));
    }
    await rtdb.patch('', write);
}

/**
 * A new picture (or none) on the copies friends, requests and groups
 * keep, which are the ones with a picture. As in rename, only copies that
 * are there are written. A few per write: each one carries the picture.
 */
async function changePicture(uid, avatar) {
    const under = async path => Object.keys((await rtdb.get(path)) || {});
    const [friends, asked, askedMe, groups] = await Promise.all([
        `friends/${uid}`, `accounts/${uid}/outgoing_requests`, `friend_requests/${uid}`, `accounts/${uid}/group_ids`,
    ].map(under));
    const copies = [
        ...friends.map(f => `friends/${f}/${uid}`),
        ...asked.map(to => `friend_requests/${to}/${uid}/from`),
        ...askedMe.map(from => `accounts/${from}/outgoing_requests/${uid}/to`),
        ...groups.map(id => `groups/${id}/members/${uid}`),
    ];
    for (let i = 0; i < copies.length; i += 40) {
        const write = {};
        await Promise.all(copies.slice(i, i + 40).map(async (path) => {
            if ((await rtdb.get(`${path}/name`)) !== null) write[`${path}/avatar`] = avatar;
        }));
        if (Object.keys(write).length) await rtdb.patch('', write);
    }
}

/**
 * Before writing for a signed-in person: an email account whose record
 * is gone was deleted (its token is signed, not stored, so it still
 * verifies), and nothing may be written for it again. A WCA sign-in
 * gets its record made, as friends and groups already do.
 */
async function requireAccount(identity, accounts) {
    if (String(identity.uid).startsWith('acct_')) {
        const createdAt = await rtdb.get(`accounts/${identity.uid}/createdAt`);
        if (!createdAt) {
            const e = new Error('This account no longer exists. Sign in again.');
            e.status = 401; e.code = 'account_gone';
            throw e;
        }
        return;
    }
    await accounts.ensureAccount(identity);
}

module.exports = { collect, erase, rename, changePicture, requireAccount };
