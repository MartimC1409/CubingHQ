/* ============================================================
   Statistics from Google

     GET  google?days=7|28|90   → { connected, adsense, search }
     POST google-start          → { url }, where to sign in
     POST google-finish         { code, state }, what Google sent back
     POST google-disconnect     → { told }, whether Google knows too

   AdSense and Search Console fail apart: what one could not say comes as
   { problem } and the other is shown all the same.
   ============================================================ */
'use strict';

const { route, query } = require('./_lib/guard.js');
const { oneOf, match } = require('./_lib/input.js');
const audit = require('./_lib/audit.js');
const google = require('./_lib/google.js');
const stats = require('./_lib/stats.js');

// Google itself counts again only a few times a day.
const KEEP_MS = 10 * 60 * 1000;
const kept = new Map();

async function half(name, days, row) {
    const key = `${name}:${days}:${row.at}`, had = kept.get(key);
    if (had && Date.now() - had.at < KEEP_MS && Date.now() >= had.at) return had;
    try {
        const fresh = { at: Date.now(), ...await stats[name](days, row) };
        if (kept.size > 20) kept.clear();
        kept.set(key, fresh);
        return fresh;
    } catch (err) {
        if (err.status) return { problem: { code: err.code, message: err.message, ...err.extra } };
        // Not one of ours: its message was never meant to be read.
        console.error('[admin] google:', name, err);
        return { problem: { code: 'internal', message: 'Não percebi a resposta da Google. Tenta outra vez daqui a pouco.' } };
    }
}

const show = route('GET', async ({ req }) => {
    const days = oneOf(Number(query(req).get('days') || 28), stats.PERIODS, 'O período');
    const row = await google.connection();
    if (!row) return { connected: false };
    const [adsense, search] = await Promise.all(['adsense', 'search'].map(name => half(name, days, row)));
    return { connected: true, days, adsense, search };
});

const start = route('POST', async ({ req, admin }) => ({ url: google.begin(admin.sid, req.headers.host) }), { fresh: true });

const finish = route('POST', async ({ req, body, admin }) => {
    const code = match(body.code, /^[\x21-\x7e]{1,2048}$/, 'O código da Google');
    const state = match(body.state, /^\d{13}\.[\w-]{43}$/, 'O pedido à Google');
    const can = await google.finish(admin, req.headers.host, code, state);
    await audit.record(admin.uid, 'google-connect', { target: Object.keys(can).filter(name => can[name]).join(', ') });
    return can;
});

const disconnect = route('POST', async ({ admin }) => {
    const told = await google.disconnect();
    await audit.record(admin.uid, 'google-disconnect');
    return { told };
});

module.exports = { google: show, 'google-start': start, 'google-finish': finish, 'google-disconnect': disconnect };
