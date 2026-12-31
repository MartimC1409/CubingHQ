/* The part of the Claude API the admin panel uses, in memory. The real SDK
   talks to it, so paths, parameters and headers are what would be sent,
   and it refuses what the documentation says the API refuses.

   Nothing here costs money or reaches the network. */
'use strict';

const KEY = 'sk-ant-test-key';
const WEBHOOK_KEY = `whsec_${Buffer.from('a webhook key for tests only').toString('base64')}`;

let state, serial = 0;
const id = (prefix) => `${prefix}_${String(++serial).padStart(8, '0')}`;
const now = () => new Date(Date.now()).toISOString();

function reset() {
    state = { agents: {}, environments: {}, sessions: {}, files: {}, calls: [], rules: [] };
}
reset();

const problem = (status, message, type = 'invalid_request_error') => Object.assign(new Error(message), { status, type });

/** What the next matching request runs into. `then` may answer, throw, or let it through with undefined. */
function when(method, pattern, then, times = 1) { state.rules.push({ method, pattern, then, times }); }
/** The request goes through and the answer gets lost on the way. */
const LOST = Symbol('lost');

function push(session, type, more) {
    const event = { id: id('sevt'), type, processed_at: now(), ...more };
    session.events.push(event);
    return event;
}

/* ---- what a test makes happen to a session ----------------------------- */

const session = (sid) => state.sessions[sid];
const spend = (sid, cents) => { session(sid).usage = { list_cost: { amount: String(cents), currency: 'USD' }, active_seconds: cents }; };
function leave(sid, name, bytes) {
    const file = { id: id('file'), type: 'file', filename: name, mime_type: 'application/octet-stream', downloadable: true, scope: { type: 'session', id: sid }, created_at: now(), bytes: Buffer.from(bytes) };
    state.files[file.id] = { ...file, size_bytes: file.bytes.length };
    return file.id;
}
function end(sid, reason = 'end_turn') {
    const s = session(sid);
    if (reason === 'terminated') { s.status = 'terminated'; return push(s, 'session.status_terminated'); }
    s.status = 'idle';
    return push(s, 'session.status_idle', { stop_reason: { type: reason }, stop_details: null });
}

/* ---- the API -------------------------------------------------------------- */

const known = (body, names) => {
    const odd = Object.keys(body).find(name => !names.includes(name));
    if (odd) throw problem(400, `${odd}: Extra inputs are not permitted`);
};
const listed = (rows) => ({ data: rows, has_more: false, next_page: null, first_id: null, last_id: null });
const found = (rows, key) => { if (!Object.hasOwn(rows, key)) throw problem(404, 'Not found.', 'not_found_error'); return rows[key]; };
const visible = ({ events, ...rest }) => rest;
const costOf = (s) => Number((s.usage.list_cost || {}).amount || 0);

function checkBudget(budget) {
    if (!budget || budget.type !== 'limit' || !/^[1-9]\d*$/.test(budget.max_list_cost.amount) || budget.max_list_cost.currency !== 'USD') throw problem(400, 'budget: invalid');
}
function checkMachine({ name, config }) {
    if (!name || config.type !== 'cloud' || config.networking.type !== 'limited') throw problem(400, 'config: invalid');
}

const ROUTES = [
    ['GET', /^\/v1\/models$/, () => listed([{ id: 'claude-opus-5-6', type: 'model' }])],
    ['GET', /^\/v1\/agents$/, () => listed(Object.values(state.agents))],
    ['GET', /^\/v1\/agents\/([^/]+)$/, ([key]) => found(state.agents, key)],
    ['POST', /^\/v1\/agents$/, (_, body) => {
        known(body, ['name', 'description', 'model', 'system', 'tools', 'metadata', 'multiagent']);
        const agent = { ...body, id: id('agent'), version: 1, archived_at: null };
        return (state.agents[agent.id] = agent);
    }],
    ['POST', /^\/v1\/agents\/([^/]+)$/, ([key], { version, ...body }) => {
        const agent = found(state.agents, key);
        if (version !== undefined && version !== agent.version) throw problem(409, 'version conflict');
        return Object.assign(agent, body, { version: agent.version + 1 });
    }],
    ['GET', /^\/v1\/environments$/, () => listed(Object.values(state.environments))],
    ['GET', /^\/v1\/environments\/([^/]+)$/, ([key]) => found(state.environments, key)],
    ['POST', /^\/v1\/environments$/, (_, body) => {
        known(body, ['name', 'description', 'config', 'metadata', 'scope']);
        checkMachine(body);
        const machine = { ...body, id: id('env'), archived_at: null };
        return (state.environments[machine.id] = machine);
    }],
    ['POST', /^\/v1\/environments\/([^/]+)$/, ([key], body) => { checkMachine(body); return Object.assign(found(state.environments, key), body); }],
    ['GET', /^\/v1\/sessions$/, (_, __, q) => listed(Object.values(state.sessions).filter(s => s.created_at >= (q.get('created_at[gte]') || '')).map(visible).reverse())],
    ['GET', /^\/v1\/sessions\/([^/]+)$/, ([key]) => visible(found(state.sessions, key))],
    ['POST', /^\/v1\/sessions$/, (_, body) => {
        known(body, ['agent', 'environment_id', 'title', 'metadata', 'resources', 'budget', 'initial_events']);
        known(body.agent, ['type', 'id', 'version', 'model']);
        const agent = found(state.agents, body.agent.id);
        found(state.environments, body.environment_id);
        if (body.agent.type !== 'agent_with_overrides' || body.agent.version > agent.version) throw problem(400, 'agent: invalid');
        checkBudget(body.budget);
        const [message, goal, ...rest] = body.initial_events;
        if (rest.length || message.type !== 'user.message' || goal.type !== 'user.define_outcome') throw problem(400, 'initial_events: invalid');
        const s = {
            id: id('sesn'), type: 'session', status: 'running', created_at: now(), updated_at: now(), title: body.title, metadata: body.metadata,
            environment_id: body.environment_id, resources: body.resources, budget: body.budget, agent: { ...agent, model: body.agent.model },
            usage: { list_cost: null }, stats: {}, outcome_evaluations: [], events: [], asked: body,
        };
        state.sessions[s.id] = s;
        push(s, 'user.message', { content: message.content });
        push(s, 'user.define_outcome', { description: goal.description, rubric: goal.rubric });
        push(s, 'session.status_running');
        return visible(s);
    }],
    ['POST', /^\/v1\/sessions\/([^/]+)$/, ([key], body) => {
        const s = found(state.sessions, key);
        known(body, ['budget', 'title', 'metadata']);
        checkBudget(body.budget);
        if (Number(body.budget.max_list_cost.amount) <= costOf(s)) throw problem(400, "budget.max_list_cost must be greater than the session's consumed list cost");
        s.budget = body.budget;
        const last = s.events.at(-1);
        if (s.status === 'idle' && last.stop_reason && last.stop_reason.type === 'budget_reached') { s.status = 'running'; push(s, 'session.status_running'); }
        return visible(s);
    }],
    ['GET', /^\/v1\/sessions\/([^/]+)\/events$/, ([key], _, q) => {
        const types = [...q.getAll('types[]'), ...q.getAll('types')];
        let events = found(state.sessions, key).events.filter(e => (!types.length || types.includes(e.type)) && e.processed_at >= (q.get('created_at[gte]') || ''));
        if (q.get('order') === 'desc') events = events.slice().reverse();
        const limit = Number(q.get('limit') || 1000);
        return { ...listed(events.slice(0, limit)), next_page: events.length > limit ? 'more' : null };
    }],
    ['POST', /^\/v1\/sessions\/([^/]+)\/events$/, ([key], body) => {
        const s = found(state.sessions, key);
        const capped = s.status === 'idle' && s.events.at(-1).stop_reason && s.events.at(-1).stop_reason.type === 'budget_reached';
        for (const event of body.events) {
            if (event.type !== 'user.interrupt') { if (capped) throw problem(400, 'the session is at its budget'); push(s, event.type, event); }
            else if (!capped) { push(s, 'user.interrupt'); if (s.status === 'running') end(s.id); }
        }
        return { data: s.events.slice(-body.events.length) };
    }],
    ['GET', /^\/v1\/files$/, (_, __, q, headers) => {
        if (!/managed-agents-2026-04-01/.test(headers.get('anthropic-beta') || '')) throw problem(400, 'scope_id: needs the beta header');
        return listed(Object.values(state.files).filter(f => f.scope.id === q.get('scope_id')).map(({ bytes, ...f }) => f));
    }],
    ['GET', /^\/v1\/files\/([^/]+)\/content$/, ([key]) => new Response(found(state.files, key).bytes)],
];

async function fakeFetch(url, options = {}) {
    const method = options.method.toUpperCase();
    const headers = new Headers(options.headers);
    const body = options.body ? JSON.parse(options.body) : undefined;
    state.calls.push({ method, path: url.pathname, query: url.searchParams, body });
    try {
        if (headers.get('authorization') !== `Bearer ${KEY}`) throw problem(401, 'invalid x-api-key', 'authentication_error');
        const route = ROUTES.find(([m, pattern]) => m === method && pattern.test(url.pathname));
        if (!route) throw problem(404, `no such endpoint: ${method} ${url.pathname}`);
        const run = () => route[2](url.pathname.match(route[1]).slice(1), body, url.searchParams, headers);
        const rule = state.rules.find(r => r.times > 0 && r.method === method && r.pattern.test(url.pathname));
        if (rule) {
            rule.times--;
            const said = await rule.then(body);
            if (said === LOST) { run(); throw new TypeError('fetch failed'); }
            if (said !== undefined) return Response.json(said);
        }
        const answer = run();
        return answer instanceof Response ? answer : Response.json(answer);
    } catch (err) {
        if (!err.status) throw err;
        return Response.json({ type: 'error', error: { type: err.type, message: err.message } }, { status: err.status });
    }
}

module.exports = {
    KEY, WEBHOOK_KEY, LOST, reset, when, problem, fetch: fakeFetch, session, spend, leave, end,
    /** Something the agent does. */
    say: (sid, type, more) => push(session(sid), type, more),
    get sessions() { return Object.values(state.sessions); },
    get agents() { return Object.values(state.agents); },
    get environments() { return Object.values(state.environments); },
    /** How many requests like this were made. */
    count: (method, pattern) => state.calls.filter(c => c.method === method && pattern.test(c.path)).length,
};
