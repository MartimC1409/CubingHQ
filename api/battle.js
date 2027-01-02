/* ============================================================
   POST /api/battle   — the battle rooms database gateway
   GET  /api/battle   — what is configured, for diagnosis

   The browser used to talk to the Realtime Database directly. It no
   longer can: anonymous writes are refused once /battle is locked in
   the rules, and the credential that would unlock them must never be
   shipped to a browser. app.js therefore sends every battle read and
   every room action here as { method, path, data }.

   This file is the missing half of that change. Without it every call
   landed on a route that does not exist, so creating a room failed with
   a 404 that looked exactly like a database refusal — the reported
   symptom, "rooms cannot be created", with nothing in the database to
   explain it.

   What it is not: an open proxy. Reads (GET) are relayed, with the path
   checked against the two battle subtrees and every segment against
   Firebase's key rules, so a caller cannot walk into /coach or anywhere
   else, and without what a room keeps for the server alone. Everything that changes a room is a POST to one of these, and
   what is stored is built here from the checked fields:

     /battle/rooms                create a room (needs an account)
     /battle/rooms/<id>/join      { password }
     /battle/rooms/<id>/leave
     /battle/rooms/<id>/solve     { event, index, time }   members
     /battle/rooms/<id>/event     { event, scramble }      the host
     /battle/rooms/<id>/scramble  { index, scramble }      the host
     /battle_chats/<id>           { text, userName }       members
   ============================================================ */
'use strict';

const { sendJson, sendError, readBody } = require('./_lib/http.js');
const { authorize, hasCredential, CREDENTIAL_VAR } = require('./_lib/firebase-auth.js');
const { resolveSignedInUser, resolveGuest } = require('./_lib/identity.js');
const rate = require('./_lib/ratelimit.js');
const { hashPassword, verifyPassword } = require('./_lib/accounts.js');

// The public instance the site has always used. A deployment can point
// somewhere else with FIREBASE_DB_URL; it does not have to, because a
// gateway that needs configuration before it works at all would just
// move the outage rather than end it.
const DEFAULT_DB_URL = 'https://simulatecubing-default-rtdb.firebaseio.com';
const DB_URL = (process.env.FIREBASE_DB_URL || DEFAULT_DB_URL).replace(/\/$/, '');

const METHODS = ['GET', 'POST'];

// Only these two subtrees, and only below them. Room ids, user ids,
// event ids and scramble indexes are all path segments underneath.
const ROOTS = [['battle', 'rooms'], ['battle_chats']];

// A room carries its scrambles, members and every solve, so it is the
// largest thing written here; 256KB is far above any real one and far
// below anything worth storing in a lobby.
const MAX_PAYLOAD_BYTES = 256 * 1024;
const MAX_DEPTH = 12;

// The same ids as BATTLE_EVENTS in app.js.
const EVENTS = ['3x3', '2x2', '4x4', '5x5', '6x6', '7x7', 'oh', 'clock', 'mega', 'pyra', 'skewb', 'sq1'];

// The same limits the create dialog and the chat box apply.
const ROOM_NAME_MIN = 3;
const ROOM_NAME_MAX = 40;
const MAX_PASSWORD = 200;
const MAX_CHAT = 300;
const MAX_SCRAMBLE = 2000;
const MAX_SOLVE_MS = 24 * 60 * 60 * 1000;

/* ----- Write limits ---------------------------------------------
   The credential this gateway holds bypasses the database rules, so
   the rules can no longer be what stops someone hammering it. These
   are the client's own guards restated where a client cannot skip
   them: app.js already refuses more than one room every 30s, but
   that check lives in the browser.

   Per instance and in memory (see _lib/ratelimit.js), which is fine
   for what they are for: making a flood cost something, not gating
   correctness. Reads are not limited; the lobby polls every 4s. */
const WRITE_LIMIT = { max: 120, windowMs: 60 * 1000 };
const CREATE_LIMIT = { max: 6, windowMs: 60 * 1000 };

/* ----- Who may create a room -------------------------------------
   Creating a room is the one battle action that requires an account.
   Joining, solving and chatting stay open to guests, so a room a
   signed-in person opens is still somewhere anyone can play.

   Either sign-in counts. A session token is ours and verifies with an
   HMAC, locally and instantly; anything else is tried as a WCA access
   token, which costs a round trip to the WCA and is cached there.
   Checked in that order so the common case never leaves the process. */
const SIGN_IN = {
    required: 'Sign in to create a battle room.',
    unavailable: "Couldn't check your sign-in just now. Try again shortly.",
};

/**
 * Who is asking: an account, or outside room creation a guest.
 *
 * A linked WCA account is the same player whichever sign-in they used,
 * so `id` prefers the WCA ID. `chatId` is what the chat knows people by,
 * and what somebody muted there is remembered under.
 */
async function playerOf(req, { guests }) {
    let user;
    try {
        user = await resolveSignedInUser(req, SIGN_IN);
    } catch (err) {
        if (!guests || err.code !== 'sign_in_required') throw err;
        user = resolveGuest(req);
        if (!user) throw bad(401, 'sign_in_required', 'Reload the page to keep playing.');
        return { id: user.uid, chatId: user.uid, name: 'Guest', guest: true };
    }
    return {
        id: user.wcaId ? `wca_${String(user.wcaId).toUpperCase()}` : user.uid,
        chatId: user.wcaId || user.uid,
        name: user.name || 'Guest',
        guest: false,
    };
}

function bad(status, code, message) {
    const err = new Error(message);
    err.status = status; err.code = code;
    return err;
}

/**
 * Splits a client path into segments, or throws.
 *
 * Firebase keys cannot contain . $ # [ ] / or control characters, and a
 * segment that could contain a slash or a dot is how a proxy gets walked
 * out of its subtree — so the allowed set is narrower than Firebase's
 * own: exactly what the battle paths actually use.
 */
function segmentsOf(path) {
    if (typeof path !== 'string' || !path) {
        throw bad(400, 'bad_path', 'That request did not name a database path.');
    }
    if (path.includes('?') || path.includes('#') || path.includes('..')) {
        throw bad(400, 'bad_path', 'That database path is not allowed.');
    }
    const segs = path.split('/').filter(Boolean);
    if (!segs.length || segs.length > 10) {
        throw bad(400, 'bad_path', 'That database path is not allowed.');
    }
    for (const s of segs) {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(s)) {
            throw bad(400, 'bad_path', 'That database path is not allowed.');
        }
    }
    return segs;
}

/** True when `segs` sits at or below one of the permitted roots. */
function withinRoots(segs) {
    return ROOTS.some(root => root.every((r, i) => segs[i] === r));
}

/**
 * Rejects payloads that are not plain data.
 *
 * Firebase stores whatever JSON it is given, so the guard here is against
 * shape rather than content: no unbounded nesting, no keys that Firebase
 * would reject anyway, and nothing bigger than a room.
 */
function checkPayload(data, depth = 0) {
    if (depth > MAX_DEPTH) {
        throw bad(400, 'bad_body', 'That request was nested too deeply.');
    }
    if (data === null || typeof data === 'string'
        || typeof data === 'boolean' || typeof data === 'number') return;
    if (Array.isArray(data)) {
        data.forEach(v => checkPayload(v, depth + 1));
        return;
    }
    if (typeof data === 'object') {
        for (const key of Object.keys(data)) {
            if (!/^[^.$#[\]/\x00-\x1f\x7f]{1,192}$/.test(key)) {
                throw bad(400, 'bad_body', 'That request contained a key the database cannot store.');
            }
            checkPayload(data[key], depth + 1);
        }
        return;
    }
    throw bad(400, 'bad_body', 'That request contained a value the database cannot store.');
}

/**
 * Relays one call to the database.
 *
 * The status is passed through rather than flattened, because the client
 * distinguishes a refusal (401/403 — a server setting, where "try again"
 * is actively wrong advice) from anything transient.
 */
async function relay(method, segs, data) {
    const auth = await authorize();
    if (auth.kind === 'service_account_failed') {
        throw bad(503, 'not_configured',
            'The rooms database is not reachable from the server right now.');
    }
    if (auth.kind === 'none') {
        // Not fatal: the rules may still allow this. It is, however, the
        // most likely cause of a 401 below, so leave the breadcrumb.
        console.warn(`[battle] no ${CREDENTIAL_VAR} configured — calling the database `
            + 'unauthenticated, which its rules may refuse');
    }

    const url = `${DB_URL}/${segs.join('/')}.json${auth.query ? `?${auth.query}` : ''}`;
    const headers = Object.assign({}, auth.headers);
    if (data !== undefined) headers['Content-Type'] = 'application/json';

    let res;
    try {
        res = await fetch(url, {
            method,
            headers: Object.keys(headers).length ? headers : undefined,
            body: data === undefined ? undefined : JSON.stringify(data),
            signal: AbortSignal.timeout(15000),
        });
    } catch (e) {
        console.error(`[battle] ${method} /${segs.join('/')} → unreachable:`, e.message);
        throw bad(504, 'unreachable', 'The rooms database is temporarily unreachable.');
    }

    const text = await res.text().catch(() => '');

    if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
            console.error(`[battle] ${method} /${segs.join('/')} → denied by the database rules `
                + `(auth: ${auth.kind}). Check ${CREDENTIAL_VAR} and that the /battle rules `
                + 'match the deployment.');
            throw bad(403, 'denied', 'The rooms database refused this request.');
        }
        console.error(`[battle] ${method} /${segs.join('/')} → HTTP ${res.status} ${text.slice(0, 200)}`);
        throw bad(502, 'db_error', 'The rooms database could not complete that request.');
    }

    // DELETE answers `null`, and a missing node answers `null` too. Both
    // are valid JSON and the client reads null as "nothing there".
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) {
        console.error(`[battle] ${method} /${segs.join('/')} → unreadable response`);
        throw bad(502, 'db_error', 'The rooms database returned an unreadable response.');
    }
}

/* ----- What a room shows ----------------------------------------- */

// Kept for the server alone. Rooms opened before passwordHash existed
// still have `password`.
const SERVER_ONLY = ['password', 'passwordHash'];

function shownRoom(room) {
    if (!room || typeof room !== 'object') return room;
    return Object.fromEntries(Object.entries(room).filter(([key]) => !SERVER_ONLY.includes(key)));
}

/** Reads from the database what a browser may see of it. */
async function read(segs) {
    const [root, , id, field] = segs;
    if (root !== 'battle') return relay('GET', segs);
    if (SERVER_ONLY.includes(field)) throw bad(403, 'forbidden_path', 'That database path is not allowed.');
    const found = await relay('GET', segs);
    if (field) return found;
    if (id) return shownRoom(found);
    return found && Object.fromEntries(Object.entries(found).map(([key, room]) => [key, shownRoom(room)]));
}

/* ----- The room actions ------------------------------------------ */

const line = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

function eventOf(data) {
    if (!EVENTS.includes(data.event)) throw bad(400, 'bad_event', 'That event is not available in battles.');
    return data.event;
}

function scrambleOf(data) {
    const scramble = typeof data.scramble === 'string' ? data.scramble.trim() : '';
    if (!scramble || scramble.length > MAX_SCRAMBLE) {
        throw bad(400, 'bad_scramble', 'That request did not carry a scramble.');
    }
    return scramble;
}

const isMember = (room, me) => !!room.members && Object.hasOwn(room.members, me.id);

async function opensWith(room, password) {
    if (typeof password !== 'string' || !password || password.length > MAX_PASSWORD) return false;
    return room.passwordHash ? verifyPassword(room.passwordHash, password) : password === room.password;
}

function requireMember(room, me) {
    if (!isMember(room, me)) throw bad(403, 'not_in_room', 'You are not in this room.');
}

function requireHost(room, me) {
    requireMember(room, me);
    if (room.host !== me.id) throw bad(403, 'not_host', 'Only the host can do that.');
}

async function createRoom(me, data) {
    const name = line(data.name);
    if (name.length < ROOM_NAME_MIN || name.length > ROOM_NAME_MAX) {
        throw bad(400, 'bad_name', `Room names have ${ROOM_NAME_MIN} to ${ROOM_NAME_MAX} characters.`);
    }
    const isPrivate = data.isPrivate === true;
    const password = isPrivate ? data.password : null;
    if (isPrivate && (typeof password !== 'string' || !password || password.length > MAX_PASSWORD)) {
        throw bad(400, 'bad_password', 'A private room needs a password.');
    }
    const event = eventOf(data);
    const scramble = scrambleOf(data);
    const now = Date.now();
    const room = {
        name, isPrivate,
        passwordHash: isPrivate ? await hashPassword(password) : null,
        host: me.id, hostName: me.name,
        event,
        currentScrambleIndex: 0,
        scrambles: { 0: { scramble, event, createdAt: now } },
        createdAt: now, updatedAt: now,
        members: { [me.id]: { name: me.name, joinedAt: now } },
    };
    const made = await relay('POST', ['battle', 'rooms'], room);
    return { name: made && made.name, uid: me.id, room: shownRoom(room) };
}

// Each gets the room as it is now and the person asking. A PATCH key with
// a slash in it writes that one place, so each action is a single write.
const ROOM_ACTIONS = {
    async join(at, room, me, data) {
        if (room.isPrivate && !await opensWith(room, data.password)) {
            throw bad(403, 'wrong_password', 'That is not the password of this room.');
        }
        const now = Date.now();
        const member = { name: me.name, joinedAt: now };
        await relay('PATCH', at, { [`members/${me.id}`]: member, updatedAt: now });
        const members = Object.assign({}, room.members, { [me.id]: member });
        return { uid: me.id, room: Object.assign(shownRoom(room), { members, updatedAt: now }) };
    },

    async leave(at, room, me) {
        requireMember(room, me);
        await relay('DELETE', at.concat('members', me.id));
        // Read again rather than worked out: two people can leave at once,
        // and the last one out closes the room.
        const remaining = await relay('GET', at.concat('members')) || {};
        const next = Object.keys(remaining)[0];
        if (!next) {
            await relay('DELETE', at);
        } else if (room.host === me.id) {
            await relay('PATCH', at, { host: next, hostName: remaining[next].name || 'Unknown', updatedAt: Date.now() });
        }
        return { ok: true };
    },

    async solve(at, room, me, data) {
        requireMember(room, me);
        const event = eventOf(data);
        const { index, time } = data;
        if (!Number.isInteger(index) || !(room.scrambles || {})[index]) {
            throw bad(400, 'bad_scramble', 'That scramble is not in this room.');
        }
        if (!Number.isFinite(time) || time <= 0 || time > MAX_SOLVE_MS) {
            throw bad(400, 'bad_time', 'That time is not valid.');
        }
        const now = Date.now();
        // One time per person and scramble: sending again replaces it.
        await relay('PATCH', at, { [`solves/${event}/${index}/${me.id}`]: { time, submittedAt: now }, updatedAt: now });
        return { ok: true };
    },

    async event(at, room, me, data) {
        requireHost(room, me);
        const event = eventOf(data);
        const scramble = scrambleOf(data);
        // The event the room is already on: nobody loses their scramble.
        if (event === (room.event || '3x3')) return { ok: true };
        // The scramble so far is of the old event, so the room moves on to
        // the next one. It keeps its place: its times count for that event.
        const index = (room.currentScrambleIndex || 0) + 1;
        const now = Date.now();
        await relay('PATCH', at, {
            event,
            [`scrambles/${index}`]: { scramble, event, createdAt: now },
            currentScrambleIndex: index,
            updatedAt: now,
        });
        return { ok: true };
    },

    async scramble(at, room, me, data) {
        requireHost(room, me);
        const index = (room.currentScrambleIndex || 0) + 1;
        if (data.index !== index) throw bad(409, 'out_of_turn', 'The room already moved on.');
        const now = Date.now();
        await relay('PATCH', at, {
            [`scrambles/${index}`]: { scramble: scrambleOf(data), event: room.event || '3x3', createdAt: now },
            currentScrambleIndex: index,
            updatedAt: now,
        });
        return { ok: true };
    },
};

async function roomAction(action, id, me, data) {
    const at = ['battle', 'rooms', id];
    const room = await relay('GET', at);
    // Not a 404: to app.js that means this endpoint is missing.
    if (!room) throw bad(410, 'room_gone', 'That room is no longer open.');
    return ROOM_ACTIONS[action](at, room, me, data);
}

async function sendChat(id, me, data) {
    const text = typeof data.text === 'string' ? data.text.trim().slice(0, MAX_CHAT) : '';
    if (!text) throw bad(400, 'bad_text', 'That message was empty.');
    if (!await relay('GET', ['battle', 'rooms', id, 'members', me.id])) {
        throw bad(403, 'not_in_room', 'You are not in this room.');
    }
    return relay('POST', ['battle_chats', id], {
        userId: me.chatId,
        // A guest has no account to take a name from.
        userName: (me.guest && line(data.userName).slice(0, ROOM_NAME_MAX)) || me.name,
        text,
        timestamp: Date.now(),
    });
}

/** The action a POST to `segs` stands for, as (me, data) => answer, or null. */
function actionAt(segs) {
    if (segs[0] === 'battle_chats') {
        return segs.length === 2 ? (me, data) => sendChat(segs[1], me, data) : null;
    }
    if (segs.length === 2) return createRoom;
    const [, , id, action] = segs;
    return segs.length === 4 && Object.hasOwn(ROOM_ACTIONS, action)
        ? (me, data) => roomAction(action, id, me, data) : null;
}

/**
 * GET is a health check, not a read.
 *
 * The client only ever POSTs. This exists because the failure it
 * diagnoses — a credential added without a redeploy, or a database URL
 * pointing somewhere else — is invisible from the browser, and every
 * round of guessing at it costs a deploy. Presence only: never a
 * credential, never a fragment of one, and never the database host.
 */
function health(res) {
    const configured = hasCredential();
    sendJson(res, 200, {
        ok: true,
        hasCredential: configured,
        credentialVar: CREDENTIAL_VAR,
        usingDefaultDbUrl: !process.env.FIREBASE_DB_URL,
        diagnosis: configured
            ? 'A database credential is configured. If rooms still fail, the logs '
              + 'will carry a "[battle]" line naming what the database said.'
            : `${CREDENTIAL_VAR} is not set, so the database is called unauthenticated. `
              + 'That works only while the /battle rules allow anonymous writes. Set it in '
              + 'the project settings, then REDEPLOY — environment variables are read at boot.',
    });
}

async function handler(req, res) {
    if (req.method === 'GET') return health(res);
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return sendJson(res, 405, { error: { code: 'method', message: 'Method not allowed.' } });
    }

    try {
        const body = await readBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw bad(400, 'bad_body', 'That request was not shaped like a database call.');
        }
        const method = String(body.method || 'GET').toUpperCase();
        if (!METHODS.includes(method)) {
            throw bad(400, 'bad_method', 'That database method is not allowed.');
        }

        const segs = segmentsOf(body.path);
        if (!withinRoots(segs)) {
            throw bad(403, 'forbidden_path', 'That database path is not allowed.');
        }

        if (method === 'GET') return sendJson(res, 200, await read(segs));

        const act = actionAt(segs);
        if (!act) throw bad(403, 'forbidden_path', 'That is not something a battle room can do.');
        const isCreate = act === createRoom;

        const ip = rate.clientIp(req);
        const ok = rate.take(`battle-w:${ip}`, WRITE_LIMIT)
            && (!isCreate || rate.take(`battle-c:${ip}`, CREATE_LIMIT));
        if (!ok) {
            throw bad(429, 'rate_limited',
                'That is a lot of requests at once — give it a minute.');
        }

        const data = body.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw bad(400, 'bad_body', 'That request carried nothing to write.');
        }
        if (Buffer.byteLength(JSON.stringify(data), 'utf8') > MAX_PAYLOAD_BYTES) {
            throw bad(413, 'too_large', 'That room is too large to save.');
        }
        checkPayload(data);

        // After the cheap checks, before the database is touched.
        const me = await playerOf(req, { guests: !isCreate });
        sendJson(res, 200, await act(me, data));
    } catch (err) {
        sendError(res, err);
    }
}

module.exports = handler;
/** Test seam: forgets every rate-limit bucket. */
module.exports._resetLimits = () => rate._reset();
