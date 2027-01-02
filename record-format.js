/* ============================================================
   CubingHQ — how a WCA result is written down
   ------------------------------------------------------------
   One implementation of the record table's formatting, shared by
   the page (app.js, news.js) and the generator that writes the
   news feed (scripts/build_news.js). Before this the rules lived
   only inside app.js, and a second copy in the generator would
   have drifted the way the curated world-record list once did.

   The WCA stores results as integers:
     - timed events: centiseconds            (8653 -> "1:26.53")
     - 333fm single: a move count            (16   -> "16")
     - 333fm mean:   100 x the mean          (2133 -> "21.33")
     - 333mbf:       0DDTTTTTMM              (see decodeMBLD)
   Smaller is better for every one of them, the multi-blind
   encoding included, so "beats" is always a plain `<`.
   ============================================================ */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.RecordFormat = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /** The seventeen WCA events, as the records table names them. */
    const EVENT_NAMES = {
        '333': '3x3x3', '222': '2x2x2', '444': '4x4x4', '555': '5x5x5',
        '666': '6x6x6', '777': '7x7x7', '333oh': '3x3 OH', '333bf': '3x3 BLD',
        '333fm': '3x3 FMC', '333mbf': '3x3 Multi-BLD',
        'pyram': 'Pyraminx', 'skewb': 'Skewb', 'sq1': 'Square-1',
        'minx': 'Megaminx', 'clock': 'Clock',
        '444bf': '4x4 BLD', '555bf': '5x5 BLD'
    };

    /** Seconds -> "9.87" / "1:02.45"; Infinity is a DNF, and so is the null it turns into in JSON. */
    function formatTime(seconds) {
        if (seconds === Infinity || seconds === null) return 'DNF';
        let mins = seconds < 60 ? 0 : Math.floor(seconds / 60);
        let secs = (mins ? seconds % 60 : seconds).toFixed(2);
        // 59.996 rounds up to the minute: 1:00.00, not 60.00.
        if (secs === '60.00') { mins++; secs = '0.00'; }
        return mins ? `${mins}:${secs.padStart(5, '0')}` : secs;
    }

    /** The parts of a multi-blind value, or null for no result. */
    function multiParts(value) {
        if (!value || value <= 0) return null;
        const str = String(value).padStart(9, '0');
        const difference = 99 - parseInt(str.slice(0, 2), 10);
        const seconds = parseInt(str.slice(2, 7), 10);
        const missed = parseInt(str.slice(7, 9), 10);
        const solved = difference + missed;
        return { solved, attempted: solved + missed, seconds };
    }

    /** 0DDTTTTTMM -> "62/65 59:46". */
    function decodeMBLD(value) {
        const p = multiParts(value);
        if (!p) return '—';
        const mins = Math.floor(p.seconds / 60);
        const secs = p.seconds % 60;
        return `${p.solved}/${p.attempted} ${mins}:${secs.toString().padStart(2, '0')}`;
    }

    /** A raw value as the records table's { time, isMoves?, isMulti? }. */
    function toDisplay(eventId, raw, isAverage) {
        if (raw === null || raw === undefined) return null;
        if (eventId === '333mbf') return { time: decodeMBLD(raw), isMulti: true };
        if (eventId === '333fm') {
            return isAverage ? { time: raw / 100, isMoves: true } : { time: raw, isMoves: true };
        }
        return { time: raw / 100 };
    }

    /** A display value as text. FMC means always carry two decimals. */
    function displayText(rec, isAverage) {
        if (!rec) return '—';
        if (rec.isMulti) return rec.time;
        if (rec.isMoves) {
            if (typeof rec.time !== 'number') return String(rec.time);
            return isAverage ? rec.time.toFixed(2) : String(rec.time);
        }
        return formatTime(rec.time);
    }

    /** A raw value straight to text: text('333', 251) -> "2.51". */
    function text(eventId, raw, isAverage) {
        return displayText(toDisplay(eventId, raw, isAverage), isAverage);
    }

    /**
     * By how much `value` beats `previous`, as text in the event's own
     * unit, or null when there is no single number to give. Multi-blind
     * ranks by points, then time, so "0:12 better" would be misleading:
     * the caller shows the previous result instead.
     */
    function improvement(eventId, value, previous, isAverage) {
        if (!(previous > 0) || !(value > 0) || value >= previous) return null;
        if (eventId === '333mbf') return null;
        const diff = previous - value;
        if (eventId === '333fm') return isAverage ? (diff / 100).toFixed(2) : String(diff);
        return formatTime(diff / 100);
    }

    /** True when the event counts moves rather than time. */
    function isMoves(eventId) {
        return eventId === '333fm';
    }

    return { EVENT_NAMES, formatTime, decodeMBLD, multiParts, toDisplay, displayText, text, improvement, isMoves };
});
