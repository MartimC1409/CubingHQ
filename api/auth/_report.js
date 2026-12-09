/* ============================================================
   POST /api/auth/report   — tell us about someone or something

     { kind: "chat" | "profile" | "user",
       reason: "spam" | "abuse" | "inappropriate" | "other",
       details?: "…",
       target: { uid?, handle?, room?, messageId?, name?, text? } }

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
const LIMIT = { max: 10, windowMs: 60 * 60 * 1000 };

function bad(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const id = (v) => (/^[A-Za-z0-9_.:-]{1,80}$/.test(String(v || '')) ? String(v) : '');

module.exports = async function handler(req, res) {
    if (!methodGuard(req, res, ['POST'])) return;
    try {
        const ip = rate.clientIp(req);
        if (!rate.take(`report:${ip}`, LIMIT)) throw bad(429, 'rate_limited', 'That is a lot of reports. Try again later, or write to us.');
        if (!rtdb.isConfigured()) throw bad(503, 'not_configured', 'Reports are not set up on this deployment yet. Write to us instead.');
        const body = (await readBody(req)) || {};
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
