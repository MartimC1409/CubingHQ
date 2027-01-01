/* ============================================================
   Admin panel — being woken at a given time
   ------------------------------------------------------------
   Nothing runs here between two requests. To do something at an hour of
   its own, a message is left in a Vercel queue that is only delivered
   then, to api/admin/wake.js (vercel.json ties the two together).

   It says { at } and nothing else: what there is to do is read from the
   database when it arrives, so one that comes twice, or for nothing,
   does no harm. One that could not be left is not an error either: the
   panel also looks whenever it is open, and once a day.
   ============================================================ */
'use strict';

const TOPIC = 'admin-wake';
const DAY_S = 24 * 60 * 60;
// A message waits seven days at most and is thrown away then. For later
// than this it arrives early, and is left again.
const FURTHEST_S = 6 * DAY_S;

/** Proof that this is the site's own code: Vercel hands one to every request it serves. */
function token() {
    const context = globalThis[Symbol.for('@vercel/request-context')];
    const { headers } = (context && context.get && context.get()) || {};
    return (headers && headers['x-vercel-oidc-token']) || process.env.VERCEL_OIDC_TOKEN || null;
}

/** @returns whether the queue took it */
async function ask(method, path, region, headers, body) {
    const proof = token(), deployment = process.env.VERCEL_DEPLOYMENT_ID;
    // Not on Vercel: there is no queue.
    if (!proof || !deployment) return false;
    const where = [region, process.env.VERCEL_REGION].find(r => /^[a-z]{2,5}\d{1,2}$/.test(r || '')) || 'iad1';
    try {
        const res = await fetch(`https://${where}.vercel-queue.com/api/v3/topic/${TOPIC}${path}`, {
            method, body, redirect: 'error', signal: AbortSignal.timeout(10 * 1000),
            headers: { Authorization: `Bearer ${proof}`, 'Vqs-Deployment-Id': deployment, ...headers },
        });
        if (!res.ok) console.error('[admin] alarm:', method, res.status, (await res.text()).slice(0, 300));
        return res.ok;
    } catch (err) {
        console.error('[admin] alarm:', method, err.name);
        return false;
    }
}

/** Asks to be woken at a time. @returns whether that is certain */
const set = (at) => ask('POST', '', null, {
    'Content-Type': 'application/json',
    'Vqs-Delay-Seconds': String(Math.min(FURTHEST_S, Math.max(0, Math.ceil((at - Date.now()) / 1000)))),
    'Vqs-Retention-Seconds': String(7 * DAY_S),
    // To whatever version of the site is published then, not to this one.
    'Vqs-Routing': 'follow', 'Vqs-Routing-Source': 'explicit',
}, JSON.stringify({ at }));

/** Says that the message of this request was dealt with; otherwise it comes again. */
async function done(headers) {
    const [group, receipt, region] = ['ce-vqsconsumergroup', 'ce-vqsreceipthandle', 'ce-vqsregion'].map(name => headers[name]);
    return !!(group && receipt) && ask('DELETE', `/consumer/${encodeURIComponent(group)}/lease/${encodeURIComponent(receipt)}`, region, {});
}

module.exports = { set, done };
