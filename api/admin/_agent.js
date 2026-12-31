/* ============================================================
   POST /api/admin/agent   — what the agent tells the panel

     Authorization: Bearer <the code of its run>
     { step }                      what it is doing now
     { file: { name, data } }      a proof, in base64
     { report, final }             report.json as text; final ends the run
     any of them with { session }, the id of its session on Claude

   Answers { mode, area } and, to a report, what was refused and shortened.
   410 means the owner ended the run: the agent stops there.

   The only action besides login that takes no session. The code is made
   for one run and opens nothing else (see codeOf() in _lib/runs.js).
   ============================================================ */
'use strict';

const { sendJson, methodGuard } = require('../_lib/http.js');
const { fail, refuse, jsonBody } = require('./_lib/guard.js');
const { text, match } = require('./_lib/input.js');
const config = require('./_lib/config.js');
const runs = require('./_lib/runs.js');

module.exports = async function agent(req, res) {
    try {
        if (!methodGuard(req, res, ['POST'])) return;
        if (config.problems().length) throw refuse(503, 'not_configured', 'O painel não está configurado.');
        // Before the body and before the database: a stranger costs nothing.
        const id = runs.runOf(String(req.headers.authorization || '').replace(/^Bearer /, ''));
        if (!id) throw refuse(401, 'bad_code', 'O código desta execução não é válido ou já passou do prazo.');
        const body = await jsonBody(req);
        sendJson(res, 200, await runs.hear(id, {
            step: text(body.step, 300, 'A nota'),
            session: body.session ? match(body.session, /^session_[A-Za-z0-9]{1,80}$/, 'A sessão') : null,
            file: body.file || null, report: body.report == null ? null : body.report, final: body.final === true,
        }));
    } catch (err) {
        fail(res, err);
    }
};
