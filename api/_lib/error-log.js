/* ============================================================
   Script errors from visitors' browsers (errlog.js), counted.

     coach/_errors/<sig>   { msg, src, line, col, stack, kind, count,
                             first, last, pages: [..5], ua, lang }
     coach/_errors_meta    { day, fresh }   new kinds of error today

   The same error from a thousand visitors is one entry with a count,
   so the list stays readable and small. A day admits at most
   NEW_PER_DAY new kinds, so nobody can fill the database with
   made-up ones; the ones already known keep counting. No account,
   no address and no cookie is kept: only what errlog.js sends.

   digest() is the daily summary for whoever runs the site (sent by
   the daily run, api/auth/_alerts.js), and drops entries unseen for
   KEEP_DAYS.
   ============================================================ */
'use strict';

const crypto = require('crypto');

const NEW_PER_DAY = 200;
const KEEP_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);
const int = v => Math.max(0, Math.min(1e7, parseInt(v, 10) || 0));

/** One reported error, checked and cut to size; null if it is not one. */
function clean(e) {
    if (!e || typeof e !== 'object') return null;
    const msg = str(e.msg, 300).replace(/\n/g, ' ');
    const src = /^[A-Za-z0-9_./-]{1,90}(@[0-9a-f]{6,12})?$/.test(String(e.src || '')) ? String(e.src) : '';
    if (!msg || !src) return null;
    return {
        kind: e.kind === 'rejection' ? 'rejection' : 'error',
        msg, src, line: int(e.line), col: int(e.col),
        stack: str(e.stack, 1500).split('\n').slice(0, 10).map(l => l.slice(0, 200)).join('\n'),
        page: /^\/[A-Za-z0-9_./-]{0,100}(#[A-Za-z0-9_/-]{1,40})?$/.test(String(e.page || '')) ? String(e.page) : '',
        lang: /^[a-z]{2}(-[A-Z]{2})?$/.test(String(e.lang || '')) ? String(e.lang) : '',
        ua: str(e.ua, 200),
    };
}

/** The same error in any version of the file: message, file and line. */
function signature(e) {
    return crypto.createHash('sha1').update(`${e.msg}|${e.src.split('@')[0]}|${e.line}`).digest('hex').slice(0, 16);
}

/** Counts a batch. → number of errors recorded. */
async function record(rtdb, errors, now) {
    const list = (Array.isArray(errors) ? errors : []).slice(0, 5).map(clean).filter(Boolean);
    if (!list.length) return 0;
    const today = new Date(now).toISOString().slice(0, 10);
    let meta = (await rtdb.get('coach/_errors_meta')) || {};
    if (meta.day !== today) meta = { day: today, fresh: 0 };
    let recorded = 0, metaChanged = false;
    const done = new Set();
    for (const e of list) {
        const sig = signature(e);
        if (done.has(sig)) continue;
        done.add(sig);
        const prev = await rtdb.get(`coach/_errors/${sig}`);
        if (!prev) {
            if (meta.fresh >= NEW_PER_DAY) continue;
            meta.fresh++; metaChanged = true;
        }
        const pages = Array.isArray(prev && prev.pages) ? prev.pages.slice() : [];
        if (e.page && !pages.includes(e.page)) pages.push(e.page);
        await rtdb.set(`coach/_errors/${sig}`, {
            msg: e.msg, src: e.src, line: e.line, col: e.col, stack: e.stack || (prev && prev.stack) || '', kind: e.kind,
            count: ((prev && prev.count) || 0) + 1, first: (prev && prev.first) || now, last: now,
            pages: pages.slice(-5), ua: e.ua, lang: e.lang,
        });
        recorded++;
    }
    if (metaChanged) await rtdb.set('coach/_errors_meta', meta);
    return recorded;
}

/**
 * The last day's errors as an email, most frequent first, and the keys
 * of entries old enough to drop. → { mail: {subject,text,html} | null, drop: [sig] }
 */
function digest(all, now) {
    const entries = Object.entries(all || {}).filter(([, v]) => v && typeof v === 'object');
    const drop = entries.filter(([, v]) => !(v.last > now - KEEP_DAYS * DAY)).map(([k]) => k);
    const recent = entries.filter(([, v]) => v.last > now - DAY).sort((a, b) => (b[1].count || 0) - (a[1].count || 0));
    if (!recent.length) return { mail: null, drop };
    const fresh = recent.filter(([, v]) => v.first > now - DAY).length;
    const top = recent.slice(0, 15);
    const line = ([k, v]) => `${v.count}× ${v.msg} — ${v.src}:${v.line}${v.first > now - DAY ? ' (new)' : ''} · ${(v.pages || []).join(', ') || '?'} · id ${k}`;
    const subject = `CubingHQ: ${recent.length} script error${recent.length === 1 ? '' : 's'} in the last day${fresh ? ` (${fresh} new)` : ''}`;
    const text = [subject, '', ...top.map(line), recent.length > top.length ? `…and ${recent.length - top.length} more.` : '', '', 'Each one is kept at coach/_errors/<id> with its stack.'].join('\n');
    const esc = s => String(s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
    const html = `<p>${esc(subject)}</p><ol>${top.map(e => `<li>${esc(line(e))}<pre style="font-size:11px;color:#555">${esc(e[1].stack || '')}</pre></li>`).join('')}</ol>`;
    return { mail: { subject, text, html }, drop };
}

/** The daily run's part: email the summary to REPORTS_TO and tidy up. */
async function daily(rtdb, mailer, now) {
    const all = (await rtdb.get('coach/_errors')) || {};
    const { mail, drop } = digest(all, now);
    let sent = false;
    const to = (process.env.REPORTS_TO || '').trim();
    if (mail && to && mailer.isConfigured()) {
        try { await mailer.sendMail(Object.assign({ to }, mail)); sent = true; } catch (e) { console.error('[errors] digest mail failed:', e.message); }
    }
    if (drop.length) await rtdb.patch('coach/_errors', Object.fromEntries(drop.map(k => [k, null])));
    return { errors: Object.keys(all).length, dropped: drop.length, mailed: sent };
}

module.exports = { clean, signature, record, digest, daily, NEW_PER_DAY, KEEP_DAYS };
