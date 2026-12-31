/* ============================================================
   CubingHQ — one person's day at a competition, from the WCIF
   ------------------------------------------------------------
   Shared by the page (tr-comp.js) and by the calendar the phone
   subscribes to (api/_lib/comp-calendar.js), so both say the same. The
   WCIF is the WCA's public data: the groups competitiongroups.com shows
   are read from there and written there.

   Rules checked by scripts/test_new_features.js.
   ============================================================ */
(function (root) {
    'use strict';
    // ---- reading a competition ---------------------------------------------------------------
    const NAMES = { 222: '2x2', 333: '3x3', 444: '4x4', 555: '5x5', 666: '6x6', 777: '7x7', '333bf': '3x3 BLD', '333oh': '3x3 OH', '333fm': 'FMC', clock: 'Clock', minx: 'Megaminx', pyram: 'Pyraminx', skewb: 'Skewb', sq1: 'Square-1', '444bf': '4x4 BLD', '555bf': '5x5 BLD', '333mbf': 'Multi-BLD' };
    const evName = id => NAMES[id] || id;
    const WCAID = /^\d{4}[A-Z]{4}\d{2}$/;
    const normId = s => String(s || '').trim().toUpperCase();
    /** The competition's id from its id or its WCA address → '' when it is neither. */
    function compIdOf(s) {
        const x = String(s || '').trim(), m = /competitions\/([A-Za-z0-9]+)/.exec(x);
        return m ? m[1] : /^[A-Za-z0-9]{4,40}$/.test(x) ? x : '';
    }
    /** "333-r1-g2" → { event, round, group } */
    function codeOf(code) {
        const p = String(code || '').split('-'), out = { event: p[0], round: 0, group: 0 };
        p.slice(1).forEach(x => { if (/^r\d+$/.test(x)) out.round = +x.slice(1); if (/^g\d+$/.test(x)) out.group = +x.slice(1); });
        return out;
    }
    /** Every activity of the schedule, with its room and time zone. */
    function flat(wcif) {
        const out = [];
        ((wcif.schedule && wcif.schedule.venues) || []).forEach(v => (v.rooms || []).forEach(r => {
            const add = (a, depth) => { out.push({ id: a.id, name: a.name, code: a.activityCode, start: a.startTime, end: a.endTime, room: r.name, tz: v.timezone, depth }); (a.childActivities || []).forEach(c => add(c, depth + 1)); };
            (r.activities || []).forEach(a => add(a, 0));
        }));
        return out;
    }
    const roleOf = code => (code === 'competitor' ? 'compete' : code === 'staff-judge' ? 'judge' : code === 'staff-scrambler' ? 'scramble' : code === 'staff-runner' ? 'run' : 'staff');
    /**
     * The person's day: { name, registered, groups (are they out?), events, mine: [{ role, event, round, group, station, start, end, room, tz }], all }
     */
    function dayOf(wcif, wcaId) {
        const acts = flat(wcif), byId = new Map(acts.map(a => [a.id, a]));
        const me = (wcif.persons || []).find(p => p.wcaId === wcaId && p.registration && p.registration.status === 'accepted') || (wcif.persons || []).find(p => p.wcaId === wcaId) || null;
        const events = (me && me.registration && me.registration.eventIds) || [];
        const order = (a, b) => a.start.localeCompare(b.start);
        const all = acts.filter(a => a.depth === 0).map(a => Object.assign({ id: a.id, name: a.name, start: a.start, end: a.end, room: a.room, tz: a.tz }, codeOf(a.code))).sort(order);
        let mine = ((me && me.assignments) || []).map(x => {
            const a = byId.get(x.activityId);
            return a ? Object.assign({ id: a.id, role: roleOf(x.assignmentCode), station: x.stationNumber || 0, name: a.name, start: a.start, end: a.end, room: a.room, tz: a.tz }, codeOf(a.code)) : null;
        }).filter(Boolean).sort(order);
        const groups = mine.length > 0;
        if (!groups) mine = all.filter(a => a.round === 1 && events.includes(a.event)).map(a => Object.assign({ role: 'compete', station: 0 }, a));
        return { id: wcif.id, name: wcif.name, person: me ? me.name : '', registered: !!me, groups, events, mine, all };
    }
    /** What is on now and what comes next, at `now` (ms). */
    function nextUp(mine, now) {
        return { now: mine.filter(m => Date.parse(m.start) <= now && now < Date.parse(m.end)), next: mine.find(m => Date.parse(m.start) > now) || null };
    }
    // ---- calendars -----------------------------------------------------------------------------
    const WORDS = {
        en: { compete: 'You compete', judge: 'Judge', scramble: 'Scramble', run: 'Runner', staff: 'Staff', round: 'Round', group: 'Group', station: 'Station' },
        pt: { compete: 'Competes', judge: 'Juiz', scramble: 'Baralhar', run: 'Runner', staff: 'Staff', round: 'Ronda', group: 'Grupo', station: 'Mesa' },
        es: { compete: 'Compites', judge: 'Juez', scramble: 'Mezclar', run: 'Runner', staff: 'Staff', round: 'Ronda', group: 'Grupo', station: 'Mesa' },
    };
    const LEADS = [5, 10, 15, 30];
    /** "Competes: 3x3 · Ronda 1 · Grupo 2 · Mesa 8" */
    function label(m, lang) {
        const w = WORDS[lang] || WORDS.en;
        const what = m.event && m.event !== 'other' ? [evName(m.event), m.round && `${w.round} ${m.round}`, m.group && `${w.group} ${m.group}`].filter(Boolean).join(' · ') : m.name;
        return (m.role ? `${w[m.role]}: ` : '') + what + (m.station ? ` · ${w.station} ${m.station}` : '');
    }
    /** What goes in the calendar: the person's own, or with the rest of the schedule around it. */
    function entries(day, everything) {
        if (!everything) return day.mine;
        const own = new Set(day.mine.map(m => m.id));
        return day.mine.concat(day.all.filter(a => !own.has(a.id))).sort((a, b) => a.start.localeCompare(b.start));
    }
    const stamp = s => new Date(s).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const text = s => String(s).replace(/[\\;,]/g, c => '\\' + c).replace(/\r?\n/g, '\\n');
    /** Lines of a calendar file hold 75 bytes; longer ones go on in the next, after a space. */
    function fold(line) {
        let out = '', n = 0;
        for (const ch of line) {
            const c = ch.codePointAt(0), size = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
            if (n + size > 74) { out += '\r\n '; n = 1; }
            out += ch; n += size;
        }
        return out;
    }
    /** An .ics calendar. o: { lang, all (the whole schedule), lead (minutes of warning, 0 = none; only the person's own have one), now } */
    function ics(day, o) {
        o = o || {};
        const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CubingHQ//Competition day//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${text(day.name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
        for (const m of entries(day, o.all)) {
            const title = text(label(m, o.lang));
            out.push('BEGIN:VEVENT', `UID:${day.id}-${m.id}-${m.role || 'all'}@cubinghq`, `DTSTAMP:${stamp(o.now || Date.now())}`, `DTSTART:${stamp(m.start)}`, `DTEND:${stamp(m.end)}`, `SUMMARY:${title}`, `LOCATION:${text(m.room + ' · ' + day.name)}`);
            if (m.role && o.lead) out.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, `TRIGGER:-PT${o.lead}M`, 'END:VALARM');
            out.push('END:VEVENT');
        }
        return out.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
    }
    /** The address a calendar app subscribes to. */
    function feedUrl(host, day, wcaId, o) {
        return `webcal://${host}/api/social/calendar?${new URLSearchParams({ comp: day.id, id: wcaId, lang: o.lang, lead: String(o.lead), all: o.all ? '1' : '0' })}`;
    }
    const googleFeed = feed => 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(feed);
    /** One entry, already filled in, in Google Calendar. */
    function googleEvent(day, m, lang) {
        return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: label(m, lang), dates: `${stamp(m.start)}/${stamp(m.end)}`, location: `${m.room} · ${day.name}` });
    }
    /** What the "CubingHQ" shortcut turns into reminders: what is still to come, warned `lead` minutes before, in the phone's own time. */
    function reminders(day, o) {
        const p = n => String(n).padStart(2, '0');
        return { items: entries(day, o.all).filter(m => Date.parse(m.start) > o.now).map(m => {
            const d = new Date(Date.parse(m.start) - o.lead * 60000);
            return { title: `${label(m, o.lang)} · ${m.room}`, when: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` };
        }) };
    }
    const shortcutUrl = list => 'shortcuts://run-shortcut?name=CubingHQ&input=text&text=' + encodeURIComponent(JSON.stringify(list));

    const api = { NAMES, evName, WCAID, normId, compIdOf, codeOf, flat, dayOf, nextUp, LEADS, label, entries, ics, feedUrl, googleFeed, googleEvent, reminders, shortcutUrl };
    root.CompDay = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
