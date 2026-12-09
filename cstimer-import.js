/* ============================================================
   CubingHQ — reading a csTimer export
   ------------------------------------------------------------
   csTimer's "Export to file" writes one JSON object:

     {
       "session1": [ solve, solve, ... ],
       "session2": [ ... ],
       "properties": {
         "sessionData": "{\"1\":{\"name\":\"Main\",\"opt\":{\"scrType\":\"333\"}}, ...}",
         ...
       }
     }

   and a solve is

     [ [penalty, time, ...phases], scramble, comment, timestamp, ... ]

   with the time in milliseconds (before the penalty), the penalty
   0 (none), 2000 (+2) or -1 (DNF), and the timestamp in seconds.
   Older exports keep the names in properties.sessionName (a JSON
   string of number → name) and the event in properties.sessionScr
   (number → scramble type) instead.

   parse() turns that into sessions the timer understands, with each
   csTimer scramble type mapped to one of the timer's events; the
   sessions of events the timer does not have are counted and left
   out, never filed under a wrong event.

   No DOM. Exposed as window.CsTimerImport, and as a CommonJS
   module for the tests.
   ============================================================ */
(function (root) {
    'use strict';

    // csTimer scramble type → the timer's event. Only the types whose
    // puzzle and kind the timer has: the WCA ones and their common
    // variants (random-state, random-move, optimal...).
    const TYPE_EVENT = {
        '333': '333', '333o': '333', '333ni': null, '333fm': null, '333oh': '333oh', '333ft': null,
        '222so': '222', '222o': '222', '2223': '222', '2226': '222', '222eg': '222', '222nb': '222', '222': '222',
        '444wca': '444', '444m': '444', '444o': '444', '444': '444', '444yj': '444',
        '555wca': '555', '555': '555', '555o': '555',
        '666wca': '666', '666si': '666', '666p': '666', '666s': '666',
        '777wca': '777', '777si': '777', '777p': '777', '777s': '777',
        'pyrso': 'pyram', 'pyro': 'pyram', 'pyrm': 'pyram', 'pyrl4e': 'pyram', 'pyr4c': 'pyram', 'pyrnb': 'pyram',
        'skbso': 'skewb', 'skbo': 'skewb', 'skb': 'skewb', 'skbnb': 'skewb',
        'sqrs': 'sq1', 'sqrcsp': 'sq1', 'sq1h': 'sq1', 'sq1t': 'sq1', 'sq2': null,
        'mgmp': 'minx', 'mgmc': 'minx', 'mgmo': 'minx', 'minx2g': 'minx', 'mgmso': 'minx',
        'clkwca': 'clock', 'clk': 'clock', 'clkwcab': 'clock', 'clknf': 'clock', 'clkc': 'clock', 'clke': 'clock',
    };
    // The names csTimer gives the types the timer leaves out, for the
    // summary ("3BLD: not in the timer"). Training sets (PLL, OLL, ZBLL,
    // cross...) are left out too: their times are not whole solves, and
    // filed under 3x3 they would beat every real 3x3 record.
    const LEFT_OUT = {
        '333ni': '3BLD', '444bld': '4BLD', '555bld': '5BLD', 'r3ni': 'MBLD', '333fm': 'FMC', '333ft': '3x3 feet',
    };

    const MAX_MS = 24 * 60 * 60 * 1000;

    function eventFor(type) {
        const t = String(type || '333');
        if (Object.prototype.hasOwnProperty.call(TYPE_EVENT, t)) return TYPE_EVENT[t];
        return null;
    }

    function parseJsonString(v) {
        if (v && typeof v === 'object') return v;
        if (typeof v !== 'string' || !v) return {};
        try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
    }

    /** One csTimer solve → { time, penalty, scramble, timestamp, comment }, or null. */
    function solveFrom(raw) {
        if (!Array.isArray(raw) || !Array.isArray(raw[0])) return null;
        const pen = Number(raw[0][0]);
        const time = Math.round(Number(raw[0][1]));
        if (!isFinite(time) || time < 0 || time > MAX_MS) return null;
        let penalty = '';
        let time2 = time;
        if (pen === -1) penalty = 'DNF';
        else if (pen > 0 && pen % 2000 === 0) {
            // +2, or more than one (+4...): the timer has one +2, so the
            // rest goes into the time.
            penalty = '+2';
            time2 = time + (pen - 2000);
        } else if (pen !== 0) return null;
        // A DNF with no time still counts as an attempt; a 0 that is not
        // a DNF is not a solve.
        if (time === 0 && penalty !== 'DNF') return null;
        const ts = Number(raw[3]);
        return {
            time: time2,
            penalty,
            scramble: typeof raw[1] === 'string' ? raw[1].slice(0, 2000) : '',
            comment: typeof raw[2] === 'string' ? raw[2].slice(0, 200) : '',
            // csTimer's timestamps are in seconds.
            timestamp: isFinite(ts) && ts > 0 ? Math.round(ts < 1e11 ? ts * 1000 : ts) : 0,
        };
    }

    /** True when the object looks like a csTimer export. */
    function isCsTimer(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
        return Object.keys(data).some(k => /^session\d+$/.test(k) && Array.isArray(data[k]));
    }

    /**
     * A csTimer export (the object, or its text) → {
     *   sessions: [{ key, number, name, type, event, solves }],   oldest solve first
     *   skipped:  [{ number, name, type, label, count }],          events the timer has not
     *   total:    solves kept
     * }
     */
    function parse(input) {
        let data = input;
        if (typeof input === 'string') {
            try { data = JSON.parse(input); } catch (e) { throw new Error('not-json'); }
        }
        if (!isCsTimer(data)) throw new Error('not-cstimer');

        const props = data.properties && typeof data.properties === 'object' ? data.properties : {};
        const sessionData = parseJsonString(props.sessionData);
        const oldNames = parseJsonString(props.sessionName);
        const oldScr = parseJsonString(props.sessionScr);

        const numbers = Object.keys(data)
            .map(k => /^session(\d+)$/.exec(k))
            .filter(Boolean)
            .map(m => Number(m[1]))
            .sort((a, b) => {
                // csTimer's own order (rank) when it has one, else the number.
                const ra = sessionData[a] && Number(sessionData[a].rank), rb = sessionData[b] && Number(sessionData[b].rank);
                if (isFinite(ra) && isFinite(rb) && ra !== rb) return ra - rb;
                return a - b;
            });

        const sessions = [];
        const skipped = [];
        let total = 0;
        for (const n of numbers) {
            const raw = Array.isArray(data['session' + n]) ? data['session' + n] : [];
            const meta = sessionData[n] && typeof sessionData[n] === 'object' ? sessionData[n] : {};
            const name = String(meta.name != null ? meta.name : (oldNames[n] != null ? oldNames[n] : n)).trim().slice(0, 40) || String(n);
            const type = String((meta.opt && meta.opt.scrType) || oldScr[n] || '333');
            const solves = raw.map(solveFrom).filter(Boolean);
            if (!solves.length) continue;                  // an empty session is not worth a tab
            const event = eventFor(type);
            if (!event) {
                skipped.push({ number: n, name, type, label: LEFT_OUT[type] || type, count: solves.length });
                continue;
            }
            // Oldest first, as the timer keeps them.
            solves.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
            const first = solves[0].timestamp || 0;
            sessions.push({ key: `cstimer:${n}:${first}`, number: n, name, type, event, solves });
            total += solves.length;
        }
        return { sessions, skipped, total };
    }

    const api = { parse, isCsTimer, eventFor, solveFrom };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.CsTimerImport = api;
})(typeof self !== 'undefined' ? self : this);
