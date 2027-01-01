/* ============================================================
   POST /api/admin/agent   — what the agent tells the panel

     Authorization: Bearer <the code of its run>
     { step }                      what it is doing now
     { file: { name, data } }      a proof, in base64
     { screen: { data, title } }   what its browser is showing, in base64
     { term: { command, text, code } }   the end of what a command wrote
     { half }                      its work as it stands, as text, for its next session
     { want }                      one of the things an earlier session left
     { pause: { until } }          the plan's usage is spent; until when, if known
     { report, final }             report.json as text; final ends the run
     { change, final }             the same, for a change to the site
     any of them with { session }, the id of its session on Claude

   Answers { mode, area } and, to a report, what was refused and shortened.
   With { hello: true }, also what it needs to begin, and with { want }
   that thing in `kept`. 410 means that the owner ended the run or that it
   went on in another session: the agent stops there.

   The only action besides login that takes no session. The code is made
   for one session of one run and opens nothing else (see codeOf() in _lib/runs.js).
   ============================================================ */
'use strict';

const { sendJson, methodGuard } = require('../_lib/http.js');
const { fail, refuse, jsonBody } = require('./_lib/guard.js');
const { text, match } = require('./_lib/input.js');
const config = require('./_lib/config.js');
const runs = require('./_lib/runs.js');

const isObject = (value) => !!value && typeof value === 'object';

module.exports = async function agent(req, res) {
    try {
        if (!methodGuard(req, res, ['POST'])) return;
        if (config.problems().length) throw refuse(503, 'not_configured', 'O painel não está configurado.');
        // Before the body and before the database: a stranger costs nothing.
        const who = runs.runOf(String(req.headers.authorization || '').replace(/^Bearer /, ''));
        if (!who) throw refuse(401, 'bad_code', 'O código desta execução não é válido ou já passou do prazo.');
        const body = await jsonBody(req);
        sendJson(res, 200, await runs.hear(who, {
            step: text(body.step, 300, 'A nota'),
            session: body.session ? match(body.session, /^session_[A-Za-z0-9]{1,80}$/, 'A sessão') : null,
            hello: body.hello === true,
            screen: isObject(body.screen) ? { data: body.screen.data, title: text(body.screen.title, 200, 'O título do ecrã') } : null,
            term: isObject(body.term) ? {
                command: text(body.term.command, 300, 'O comando', { required: true }), text: text(body.term.text, 8000, 'O terminal'),
                code: Number.isInteger(body.term.code) ? body.term.code : null, running: body.term.running === true,
            } : null,
            pause: isObject(body.pause) ? { until: body.pause.until } : null, want: text(body.want, 200, 'O que queres'),
            half: body.half == null ? null : body.half, file: body.file || null, report: body.report == null ? null : body.report, change: body.change == null ? null : body.change, final: body.final === true,
        }));
    } catch (err) {
        fail(res, err);
    }
};
