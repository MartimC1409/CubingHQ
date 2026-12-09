/* ============================================================
   POST /api/auth/report   — tell us about someone or something

     { kind: "chat" | "profile" | "user",
       reason: "spam" | "abuse" | "inappropriate" | "other",
       details?: "…",
       target: { uid?, handle?, room?, messageId?, name?, text? } }

     { kind: "bug",
       reason: "broken" | "wrong" | "idea" | "other",
       details: "…", email?: "…",
       context: { page, lang, theme, browser, ua, screen, viewport,
                  online, standalone, errors: [{ msg, src, line }] } }

   A "bug" is a problem with the site itself, sent from "Report a
   problem" in the footer, with what the person saw and where. It is
   kept at coach/_bugs/<id> and emailed the same way (replying goes to
   the email they gave, if any).

   Battle rooms are open to guests, so a report does not need a
   sign-in; it is limited per address instead. Kept where the world
   cannot read it (coach/_reports/<id>, closed in the database rules),
   and emailed to REPORTS_TO when that and mail are set up, so
   someone actually sees it. The reporter is never shown to the
   person reported.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const { sendJson, sendError, readBody, methodGuard } = require('../_lib/http.js');
const { resolveSignedInUser } = require('../_lib/identity.js');
const rtdb = require('../_lib/rtdb.js');
const mailer = require('../_lib/mailer.js');
const rate = require('../_lib/ratelimit.js');

const KINDS = ['chat', 'profile', 'user'];
const REASONS = ['spam', 'abuse', 'inappropriate', 'other'];
const BUG_REASONS = ['broken', 'wrong', 'idea', 'other'];
const LIMIT = { max: 10, windowMs: 60 * 60 * 1000 };
const BUG_LIMIT = { max: 6, windowMs: 60 * 60 * 1000 };

function bad(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const id = (v) => (/^[A-Za-z0-9_.:-]{1,80}$/.test(String(v || '')) ? String(v) : '');
const pick = (v, re, n) => { const s = str(v, n); return re.test(s) ? s : ''; };

/** Only the details the form shows, each checked and cut to size. */
function cleanContext(c) {
    c = c && typeof c === 'object' ? c : {};
    const errors = Array.isArray(c.errors) ? c.errors.slice(0, 5).map(e => ({
        msg: str(e && e.msg, 200), src: pick(e && e.src, /^[A-Za-z0-9_./-]{0,80}$/, 80), line: Math.max(0, Math.min(1e6, parseInt(e && e.line, 10) || 0)),
    })).filter(e => e.msg) : [];
    return {
        page: pick(c.page, /^\/[A-Za-z0-9_./-]{0,100}(#[A-Za-z0-9_/-]{1,40})?$/, 140),
        lang: pick(c.lang, /^[a-z]{2}(-[A-Z]{2})?$/, 8),
        theme: pick(c.theme, /^(light|dark)$/, 8),
        browser: str(c.browser, 80),
        ua: str(c.ua, 300),
        screen: pick(c.screen, /^\d{2,5}x\d{2,5}(@[\d.]{1,4})?$/, 20),
        viewport: pick(c.viewport, /^\d{2,5}x\d{2,5}$/, 12),
        online: c.online === true, standalone: c.standalone === true,
        errors,
    };
}

async function bugReport(req, res, ip, body) {
    if (!rate.take(`bug:${ip}`, BUG_LIMIT)) throw bad(429, 'rate_limited', 'That is a lot of reports. Try again later, or write to us.');
    if (!BUG_REASONS.includes(body.reason)) throw bad(400, 'bad_reason', 'Choose what kind of problem it is.');
    const details = str(body.details, 2000);
    if (details.length < 5) throw bad(400, 'need_details', 'Tell us what happened.');
    const email = str(body.email, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad(400, 'bad_email', 'That email does not look right.');
    let reporter = null;
    const header = req.headers.authorization || req.headers.Authorization || '';
    if (header) { try { reporter = (await resolveSignedInUser(req)).uid; } catch (e) { reporter = null; } }
    const context = cleanContext(body.context);
    const bug = { at: Date.now(), reason: body.reason, details, email: email || null, reporter, context, status: 'open' };
    const bugId = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    await rtdb.set(`coach/_bugs/${bugId}`, bug);
    const to = (process.env.REPORTS_TO || '').trim();
    if (to && mailer.isConfigured()) {
        const lines = [
            `Problem (${bug.reason}) on ${context.page || '?'}:`, '', details, '',
            `Browser: ${context.browser || '?'} · screen ${context.screen || '?'} · window ${context.viewport || '?'} · ${context.lang || '?'} · ${context.theme || '?'}${context.standalone ? ' · installed app' : ''}${context.online ? '' : ' · offline'}`,
            `User agent: ${context.ua || '?'}`,
            `Recent errors: ${context.errors.length ? context.errors.map(e => `${e.msg} (${e.src}:${e.line})`).join(' | ') : 'none'}`,
            `From: ${email || 'no email given'}${reporter ? ` · account ${reporter}` : ''}`, `Report id: ${bugId}`,
        ];
        const html = lines.map(l => `<p>${String(l).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</p>`).join('');
        try { await mailer.sendMail({ to, subject: `CubingHQ problem: ${bug.reason} — ${details.slice(0, 60)}`, text: lines.join('\n'), html, replyTo: email || undefined }); }
        catch (e) { console.error('[report] mail failed:', e.message); }
    }
    sendJson(res, 200, { received: true });
}

async function handler(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        const ip = rate.clientIp(req);
        if (!rate.take(`report:${ip}`, LIMIT)) throw bad(429, 'rate_limited', 'That is a lot of reports. Try again later, or write to us.');
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Reports are not set up on this deployment yet. Write to us instead.');
        const body = (await readBody(req)) || {};
        if (body.kind === 'bug') return await bugReport(req, res, ip, body);
        if (!KINDS.includes(body.kind)) throw bad(400, 'bad_kind', 'What is being reported?');
        if (!REASONS.includes(body.reason)) throw bad(400, 'bad_reason', 'Choose a reason.');
        const t = body.target && typeof body.target === 'object' ? body.target : {};
        const target = { uid: id(t.uid), handle: id(t.handle), room: id(t.room), messageId: id(t.messageId), name: str(t.name, 60), text: str(t.text, 500) };
        if (!target.uid && !target.handle && !target.messageId && !target.name) throw bad(400, 'bad_target', 'Who or what is being reported?');
        let reporter = null;
        const header = req.headers.authorization || req.headers.Authorization || '';
        if (header) { try { reporter = (await resolveSignedInUser(req)).uid; } catch (e) { reporter = null; } }
        const report = {
            at: Date.now(), kind: body.kind, reason: body.reason, details: str(body.details, 1000), target,
            reporter, from: crypto.createHash('sha256').update(`cubinghq:report:${ip}`).digest('hex').slice(0, 16),
            status: 'open',
        };
        const reportId = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
        await rtdb.set(`coach/_reports/${reportId}`, report);
        const to = (process.env.REPORTS_TO || '').trim();
        if (to && mailer.isConfigured()) {
            const lines = [`A ${report.kind} was reported (${report.reason}).`, '', `Target: ${JSON.stringify(target)}`, `Details: ${report.details || '—'}`, `Reporter: ${reporter || 'a guest'}`, `Report id: ${reportId}`];
            try { await mailer.sendMail({ to, subject: `CubingHQ report: ${report.kind} (${report.reason})`, text: lines.join('\n'), html: lines.map(l => `<p>${l.replace(/[<>&]/g, '')}</p>`).join('') }); }
            catch (e) { console.error('[report] mail failed:', e.message); }
        }
        sendJson(res, 200, { received: true });
    } catch (err) {
        if (err && err.name === 'StorageError') return sendError(res, bad(503, 'storage', 'The report could not be saved just now. Try again, or write to us.'));
        sendError(res, err);
    }
};

module.exports = handler;
module.exports._internal = { cleanContext, BUG_REASONS };
