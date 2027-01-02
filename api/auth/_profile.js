/* ============================================================
   /api/auth/profile   — a public profile, if the person wants one

     GET  /api/auth/profile?u=<handle>   anyone: the profile behind a
                                         handle, or 404
     GET  /api/auth/profile              signed in: my own settings
     POST /api/auth/profile              signed in: { enabled, handle,
                                         bio, show: {wca, timer, vcube,
                                         achievements}, stats, achievements,
                                         lost } — or { statsOnly, stats, lost }

   Off until switched on: no account has a public page it did not ask
   for. The handle (3–20 letters, digits, _ or -) is the address,
   /#u/<handle>, and is unique: coach/_handles/<handle> → { uid }.
   The profile itself sits at coach/<uid>/profile. Both under /coach,
   which the database rules close to the world, so the only way to
   read them is this endpoint, which shows only what the person chose
   to show: the name and picture of the account, a short bio, the WCA
   ID if linked and shown, and the records the browser worked out from
   their times (the timer's and the virtual cube's). Those are what
   the person's own browser reports, and the page says so: they are
   not official, the WCA results are.

   Achievements are off until asked for, even on a profile that is on:
   up to three ids the person picked, by the same browser. `lost` are
   the picked ones their times no longer give: kept, but not shown.

   No function of its own: one more action of /api/auth.
   ============================================================ */
'use strict';

const { sendJson, sendError, methodGuard, readBody } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const accounts = require('../_lib/accounts.js');
const rtdb = require('../_lib/rtdb.js');
const ratelimit = require('../_lib/ratelimit.js');
const accountData = require('../_lib/account-data.js');
const coins = require('../_lib/coins.js');

const HANDLE = /^[a-z0-9_-]{3,20}$/;
const RESERVED = new Set(['admin', 'api', 'cubinghq', 'wca', 'me', 'settings', 'help', 'support', 'root', 'null', 'undefined',
    'login', 'logout', 'signup', 'account', 'profile', 'official', 'staff', 'moderator', 'mod', 'system']);
const EVENTS = ['333', '222', '444', '555', '666', '777', '333oh', 'pyram', 'skewb', 'sq1', 'minx', 'clock'];
// The ids of timer-achievements.js.
const ACHIEVEMENTS = ['solves100', 'solves1000', 'solves5000', 'sub60', 'sub45', 'sub30', 'sub20', 'sub15', 'sub10', 'oll', 'pll', 'events5'];
const MAX_ACHIEVEMENTS = 3;
const BIO_MAX = 160;
const MAX_MS = 24 * 3600 * 1000;
const READ_LIMIT = { max: 120, windowMs: 60 * 1000 };
const WRITE_LIMIT = { max: 30, windowMs: 60 * 60 * 1000 };

function bad(status, code, message) {
    const e = new Error(message);
    e.status = status; e.code = code;
    return e;
}

const ms = v => (v === null || v === undefined ? null : (isFinite(Number(v)) && Number(v) > 0 && Number(v) < MAX_MS ? Math.round(Number(v)) : null));
const count = v => (isFinite(Number(v)) && Number(v) >= 0 ? Math.min(10000000, Math.round(Number(v))) : 0);

/** Only numbers in known places. */
function cleanStats(s) {
    const out = { timer: {}, vcube: null };
    if (!s || typeof s !== 'object') return out;
    const t = s.timer && typeof s.timer === 'object' ? s.timer : {};
    for (const ev of EVENTS) {
        const e = t[ev];
        if (!e || typeof e !== 'object') continue;
        const row = { single: ms(e.single), ao5: ms(e.ao5), ao12: ms(e.ao12), ao100: ms(e.ao100), solves: count(e.solves) };
        if (row.solves) out.timer[ev] = row;
    }
    if (s.vcube && typeof s.vcube === 'object' && count(s.vcube.solves)) {
        out.vcube = { best: ms(s.vcube.best), ao5: ms(s.vcube.ao5), ao12: ms(s.vcube.ao12), solves: count(s.vcube.solves) };
    }
    return out;
}

const cleanAchievements = list => (Array.isArray(list) ? ACHIEVEMENTS.filter(id => list.includes(id)).slice(0, MAX_ACHIEVEMENTS) : []);

function cleanHandle(h) {
    const handle = String(h == null ? '' : h).trim().toLowerCase();
    if (!HANDLE.test(handle)) throw bad(400, 'bad_handle', 'A handle is 3 to 20 letters, digits, _ or -.');
    if (RESERVED.has(handle)) throw bad(409, 'handle_taken', 'That handle is not available.');
    return handle;
}

function cleanBio(b) {
    return String(b == null ? '' : b).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, BIO_MAX);
}

/** What anyone may see. */
function publicView(profile, account) {
    const show = profile.show || {};
    return {
        handle: profile.handle,
        name: (account && account.name) || 'Cuber',
        avatar: (account && account.avatar) || null,
        wcaId: show.wca !== false && account && account.wcaId ? account.wcaId : null,
        bio: profile.bio || '',
        since: (account && account.createdAt) || null,
        updatedAt: profile.updatedAt || null,
        achievements: show.achievements === true ? cleanAchievements(profile.achievements).filter(id => !cleanAchievements(profile.lost).includes(id)) : [],
        stats: {
            timer: show.timer !== false ? ((profile.stats && profile.stats.timer) || {}) : {},
            vcube: show.vcube !== false ? ((profile.stats && profile.stats.vcube) || null) : null,
        },
    };
}

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['GET', 'POST'])) return;
    try {
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Profiles are not set up on this deployment yet.');
        const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);

        // Anyone: a profile by its handle.
        if (req.method === 'GET' && q.u !== undefined) {
            const ip = ratelimit.clientIp(req);
            if (!ratelimit.take(`profile-read:${ip}`, READ_LIMIT)) throw bad(429, 'rate_limited', 'Too many profiles at once. Try again in a minute.');
            const handle = String(q.u).trim().toLowerCase();
            if (!HANDLE.test(handle)) throw bad(404, 'no_profile', 'There is no profile with that name.');
            const map = await rtdb.get(`coach/_handles/${handle}`);
            const uid = map && map.uid;
            const profile = uid ? await rtdb.get(`coach/${uid}/profile`) : null;
            if (!profile || !profile.enabled || profile.handle !== handle) throw bad(404, 'no_profile', 'There is no profile with that name.');
            const account = await accounts.findByUid(uid);
            if (!account) throw bad(404, 'no_profile', 'There is no profile with that name.');
            res.setHeader('Cache-Control', 'public, max-age=60');
            // Only an ornament: a profile does without it.
            const frame = await coins.frameOf(uid).catch(() => null);
            return sendJson(res, 200, { profile: { ...publicView(profile, account), frame } });
        }

        const me = await resolveSignedInUser(req, { required: 'Sign in to have a public profile.' });
        await accountData.requireAccount(me, accounts);
        const mine = (await rtdb.get(`coach/${me.uid}/profile`)) || null;
        if (req.method === 'GET') return sendJson(res, 200, { profile: mine });

        if (!ratelimit.take(`profile-write:${me.uid}`, WRITE_LIMIT)) throw bad(429, 'rate_limited', 'That is a lot of changes at once. Try again later.');
        const body = (await readBody(req)) || {};

        // The records only, as the browser updates them after a sync.
        if (body.statsOnly) {
            if (!mine || !mine.enabled) return sendJson(res, 200, { profile: mine });
            const next = Object.assign({}, mine, { stats: cleanStats(body.stats), updatedAt: Date.now() }, body.lost ? { lost: cleanAchievements(body.lost) } : {});
            await rtdb.set(`coach/${me.uid}/profile`, next);
            return sendJson(res, 200, { profile: next });
        }

        // Off: the page goes, and the handle is free again.
        if (!body.enabled) {
            if (mine && mine.handle) {
                const map = await rtdb.get(`coach/_handles/${mine.handle}`);
                if (map && map.uid === me.uid) await rtdb.del(`coach/_handles/${mine.handle}`);
            }
            await rtdb.del(`coach/${me.uid}/profile`);
            return sendJson(res, 200, { profile: null });
        }

        await accounts.requireVerifiedEmail(me.uid);
        const handle = cleanHandle(body.handle);
        const taken = await rtdb.get(`coach/_handles/${handle}`);
        if (taken && taken.uid !== me.uid) throw bad(409, 'handle_taken', 'That handle is taken. Try another.');
        if (mine && mine.handle && mine.handle !== handle) {
            const old = await rtdb.get(`coach/_handles/${mine.handle}`);
            if (old && old.uid === me.uid) await rtdb.del(`coach/_handles/${mine.handle}`);
        }
        const show = body.show && typeof body.show === 'object' ? body.show : {};
        const next = {
            enabled: true,
            handle,
            bio: cleanBio(body.bio),
            show: { wca: show.wca !== false, timer: show.timer !== false, vcube: show.vcube !== false, achievements: show.achievements === true },
            achievements: show.achievements === true ? cleanAchievements(body.achievements || (mine && mine.achievements)) : [],
            lost: cleanAchievements(body.lost || (mine && mine.lost)),
            stats: body.stats ? cleanStats(body.stats) : ((mine && mine.stats) || cleanStats(null)),
            createdAt: (mine && mine.createdAt) || Date.now(),
            updatedAt: Date.now(),
        };
        await rtdb.set(`coach/_handles/${handle}`, { uid: me.uid });
        await rtdb.set(`coach/${me.uid}/profile`, next);
        sendJson(res, 200, { profile: next });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'Profiles cannot be reached just now. Try again shortly.'));
        sendError(res, err);
    }
};

module.exports._internal = { ACHIEVEMENTS, cleanStats, cleanHandle, cleanBio, publicView, RESERVED };
