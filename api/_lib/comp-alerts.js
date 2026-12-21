/* ============================================================
   Competition alerts
   ------------------------------------------------------------
   Someone signed in with an email can ask to be told, by email, when
   a WCA competition is announced in the countries they chose, and the
   day before its registration opens. Once a day (a Vercel cron calls
   /api/auth/alerts-cron) this reads the upcoming competitions from the
   WCA's API, works out who should hear about what, and sends each
   person at most one email: a digest.

   Storage, all under /coach (closed to the world in the rules):
     coach/_alerts/<uid>      { on, email, name, lang, countries,
                                newComps, registration, sent }
     coach/_alerts_seen       { <compId>: day first seen }   what is
                              not "new" any more
     coach/_alerts_meta       { lastRun }

   The first run (nothing seen yet) only learns what exists: telling
   everyone about every competition already announced is not news.
   An alert is sent once (sent["<id>:new"], sent["<id>:reg"]). Every
   email carries a one-click link that switches alerts off.
   ============================================================ */
'use strict';

const crypto = require('crypto');

const WCA_API = 'https://www.worldcubeassociation.org/api/v0';
const DAY = 24 * 60 * 60 * 1000;
const OPENING_WINDOW = 36 * 60 * 60 * 1000;   // "the day before", with room for the cron's hour

/** The upcoming competitions, a page at a time. */
async function fetchUpcoming(fetchImpl, today, maxPages) {
    const out = [];
    for (let page = 1; page <= (maxPages || 10); page++) {
        const res = await fetchImpl(`${WCA_API}/competitions?start=${today}&sort=start_date&per_page=100&page=${page}`);
        if (!res.ok) throw new Error(`WCA ${res.status}`);
        const list = await res.json();
        if (!Array.isArray(list) || !list.length) break;
        for (const c of list) {
            if (!c || !c.id) continue;
            out.push({
                id: String(c.id), name: String(c.name || c.id), city: String(c.city || ''),
                country: String(c.country_iso2 || ''), start: String(c.start_date || ''), end: String(c.end_date || ''),
                regOpen: c.registration_open ? Date.parse(c.registration_open) : null,
                regClose: c.registration_close ? Date.parse(c.registration_close) : null,
                url: c.url || `https://www.worldcubeassociation.org/competitions/${c.id}`,
                cancelled: !!c.cancelled_at,
            });
        }
        if (list.length < 100) break;
    }
    return out;
}

/**
 * Who hears about what. Pure.
 *   comps: from fetchUpcoming; subs: { uid: subscription }; seen: { id: day }
 * → { emails: [{ uid, to, lang, name, fresh: [comp], opening: [comp] }],
 *     seenAdd: { id: day }, sent: { uid: { key: ts } }, bootstrap }
 */
function plan({ comps, subs, seen, now }) {
    const bootstrap = !seen || !Object.keys(seen).length;
    const day = new Date(now).toISOString().slice(0, 10);
    const seenAdd = {};
    const isNew = new Set();
    for (const c of comps) {
        if (c.cancelled) continue;
        if (!seen || !seen[c.id]) { seenAdd[c.id] = day; if (!bootstrap) isNew.add(c.id); }
    }
    const emails = [];
    const sent = {};
    for (const [uid, s] of Object.entries(subs || {})) {
        if (!s || !s.on || !s.email || !Array.isArray(s.countries) || !s.countries.length) continue;
        const mine = new Set(s.countries.map(x => String(x).toUpperCase()));
        const already = s.sent || {};
        const fresh = [], opening = [];
        for (const c of comps) {
            if (c.cancelled || !mine.has(c.country)) continue;
            if (s.newComps !== false && isNew.has(c.id) && !already[`${c.id}:new`]) fresh.push(c);
            if (s.registration !== false && c.regOpen && c.regOpen > now && c.regOpen - now <= OPENING_WINDOW && !already[`${c.id}:reg`]) opening.push(c);
        }
        if (!fresh.length && !opening.length) continue;
        emails.push({ uid, to: s.email, lang: LANGS.includes(s.lang) ? s.lang : 'en', name: s.name || '', fresh, opening });
        sent[uid] = {};
        for (const c of fresh) sent[uid][`${c.id}:new`] = now;
        for (const c of opening) sent[uid][`${c.id}:reg`] = now;
    }
    return { emails, seenAdd, sent, bootstrap };
}

// ---- the email ---------------------------------------------------------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WORDS = {
    en: {
        subjectNew: n => `${n} new competition${n === 1 ? '' : 's'} near you`,
        subjectReg: n => `Registration opens soon for ${n} competition${n === 1 ? '' : 's'}`,
        hi: name => `Hi${name ? ' ' + name : ''},`,
        fresh: 'Newly announced:', opening: 'Registration opens within a day:',
        opensAt: t => `registration opens ${t} (UTC)`,
        off: 'You get these because you switched on competition alerts on CubingHQ. Stop them:',
        offLink: 'switch alerts off',
    },
    pt: {
        subjectNew: n => (n === 1 ? '1 competição nova perto de ti' : `${n} competições novas perto de ti`),
        subjectReg: n => (n === 1 ? 'As inscrições abrem em breve para 1 competição' : `As inscrições abrem em breve para ${n} competições`),
        hi: name => `Olá${name ? ' ' + name : ''},`,
        fresh: 'Acabadas de anunciar:', opening: 'As inscrições abrem dentro de um dia:',
        opensAt: t => `inscrições abrem ${t} (UTC)`,
        off: 'Recebes isto porque ligaste os alertas de competições no CubingHQ. Para parar:',
        offLink: 'desligar os alertas',
    },
    'pt-BR': {
        subjectNew: n => (n === 1 ? '1 competição nova perto de você' : `${n} competições novas perto de você`),
        subjectReg: n => (n === 1 ? 'As inscrições abrem em breve para 1 competição' : `As inscrições abrem em breve para ${n} competições`),
        hi: name => `Olá${name ? ' ' + name : ''},`,
        fresh: 'Recém-anunciadas:', opening: 'As inscrições abrem em menos de um dia:',
        opensAt: t => `inscrições abrem ${t} (UTC)`,
        off: 'Você recebe isto porque ativou os alertas de competições no CubingHQ. Para parar:',
        offLink: 'desativar os alertas',
    },
    es: {
        subjectNew: n => (n === 1 ? '1 competición nueva cerca de ti' : `${n} competiciones nuevas cerca de ti`),
        subjectReg: n => (n === 1 ? 'Las inscripciones abren pronto para 1 competición' : `Las inscripciones abren pronto para ${n} competiciones`),
        hi: name => `Hola${name ? ' ' + name : ''},`,
        fresh: 'Recién anunciadas:', opening: 'Las inscripciones abren en menos de un día:',
        opensAt: t => `las inscripciones abren el ${t} (UTC)`,
        off: 'Recibes esto porque activaste las alertas de competiciones en CubingHQ. Para pararlas:',
        offLink: 'desactivar las alertas',
    },
    pl: {
        subjectNew: n => (n === 1 ? 'Nowe zawody blisko Ciebie' : `Nowe zawody blisko Ciebie (${n})`),
        subjectReg: n => (n === 1 ? 'Wkrótce otwarcie rejestracji na zawody' : `Wkrótce otwarcie rejestracji na zawody (${n})`),
        hi: name => `Cześć${name ? ' ' + name : ''},`,
        fresh: 'Nowo ogłoszone:', opening: 'Rejestracja otwiera się w ciągu doby:',
        opensAt: t => `rejestracja otwiera się ${t} (UTC)`,
        off: 'Otrzymujesz tę wiadomość, ponieważ masz włączone alerty o zawodach na CubingHQ. Aby je wyłączyć:',
        offLink: 'wyłącz alerty',
    },
};
const LANGS = Object.keys(WORDS);
function digest(e, offLink) {
    const W = WORDS[e.lang] || WORDS.en;
    const subject = e.fresh.length ? W.subjectNew(e.fresh.length) : W.subjectReg(e.opening.length);
    const line = c => `${c.name} — ${c.city}${c.city ? ', ' : ''}${c.country} · ${c.start}${c.end && c.end !== c.start ? ` → ${c.end}` : ''}`;
    const when = c => new Date(c.regOpen).toISOString().slice(0, 16).replace('T', ' ');
    const textParts = [W.hi(e.name), ''];
    const htmlParts = [`<p>${esc(W.hi(e.name))}</p>`];
    if (e.fresh.length) {
        textParts.push(W.fresh, ...e.fresh.map(c => `• ${line(c)}\n  ${c.url}`), '');
        htmlParts.push(`<p><strong>${esc(W.fresh)}</strong></p><ul>${e.fresh.map(c => `<li><a href="${esc(c.url)}">${esc(c.name)}</a> — ${esc(c.city)}${c.city ? ', ' : ''}${esc(c.country)} · ${esc(c.start)}</li>`).join('')}</ul>`);
    }
    if (e.opening.length) {
        textParts.push(W.opening, ...e.opening.map(c => `• ${line(c)} — ${W.opensAt(when(c))}\n  ${c.url}`), '');
        htmlParts.push(`<p><strong>${esc(W.opening)}</strong></p><ul>${e.opening.map(c => `<li><a href="${esc(c.url)}">${esc(c.name)}</a> — ${esc(W.opensAt(when(c)))}</li>`).join('')}</ul>`);
    }
    textParts.push(`${W.off} ${offLink}`);
    htmlParts.push(`<p style="color:#666;font-size:0.9em">${esc(W.off)} <a href="${esc(offLink)}">${esc(W.offLink)}</a></p>`);
    return { subject, text: textParts.join('\n'), html: htmlParts.join('') };
}

// ---- switching off with one click ----------------------------------------
function secret() {
    const s = process.env.AUTH_SIGNING_SECRET || process.env.FIREBASE_DB_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '';
    if (!s) throw Object.assign(new Error('Alerts are not set up on this deployment yet.'), { status: 503, code: 'not_configured' });
    return crypto.createHmac('sha256', s).update('cubinghq:alerts-off:v1').digest();
}
function offToken(uid) {
    return `${uid}.${crypto.createHmac('sha256', secret()).update(uid).digest('base64url').slice(0, 32)}`;
}
function checkOffToken(token) {
    const [uid, sig] = String(token || '').split('.');
    if (!uid || !sig || !/^[A-Za-z0-9_-]+$/.test(uid)) return null;
    const want = offToken(uid).split('.')[1];
    const a = Buffer.from(sig), b = Buffer.from(want);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? uid : null;
}

module.exports = { fetchUpcoming, plan, digest, offToken, checkOffToken, OPENING_WINDOW, DAY, LANGS };
