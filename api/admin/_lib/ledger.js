/* ============================================================
   Admin panel — what the agents may still spend
   ------------------------------------------------------------
     coach/_admin/spend/<AAAA-MM>/<run>   { kind, key, area, limit, spent, open }

   A run takes its whole limit out of the month before it starts and gives
   back what it did not use when it ends. The month is one node written
   conditionally, so two clicks at once are taken one after the other and
   cannot both fit in the room left for one. It counts in the month it
   started in.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { dollars } = require('./settings.js');

const MAX_OPEN = 2;
const inLisbon = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit' });

const monthOf = (at) => inLisbon.format(at).slice(0, 7);
const before = (month) => { const [y, m] = month.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const at = (month) => `coach/_admin/spend/${month}`;

const openOnes = (rows) => Object.entries(rows || {}).filter(([, r]) => r.open).map(([id, r]) => ({ id, ...r }));
const unspent = (r) => Math.max(0, r.limit - r.spent);
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

/** Runs from last month still going: nothing opens there any more, so reading it apart is safe. */
const carriedOver = async (month) => openOnes(await rtdb.get(at(before(month))));

function totals(rows, carried, cap) {
    const spent = sum(Object.values(rows || {}).map(r => r.spent));
    const reserved = sum([...openOnes(rows), ...carried].map(unspent));
    return { spent, reserved, cap, left: Math.max(0, cap - spent - reserved) };
}

function mustFit(amount, { left }) {
    if (amount > left) throw refuse(409, 'over_month', `Não cabe no teto deste mês: restam ${dollars(left)} e são precisos ${dollars(amount)}. Baixa o limite, espera pelo próximo mês ou sobe o teto nas Definições.`);
}
function mustHaveRoom(open) {
    if (open.length >= MAX_OPEN) throw refuse(409, 'too_many', `Já há ${MAX_OPEN} execuções a decorrer. Espera que uma acabe ou para-a.`);
}

/**
 * Takes `limit` out of the month, or refuses and says why.
 * @returns the id it is under: another one when this same click already came
 */
async function reserve(id, { kind, key, area, limit }, cap) {
    const month = monthOf(Date.now());
    const carried = await carriedOver(month);
    let taken;
    await rtdb.transact(at(month), (rows) => {
        const twin = Object.entries(rows || {}).find(([, r]) => r.key === key);
        taken = twin ? twin[0] : id;
        if (twin) return undefined;
        mustHaveRoom([...openOnes(rows), ...carried]);
        mustFit(limit, totals(rows, carried, cap));
        return { ...rows, [id]: { kind, key, area, limit, spent: 0, open: true } };
    });
    return taken;
}

/** Opens a run again with a higher limit. */
async function raise(run, limit, cap) {
    const month = monthOf(Date.now());
    if (monthOf(run.at) !== month) throw refuse(409, 'old_month', 'Esta execução é de um mês anterior e já não pode continuar. Lança uma nova.');
    const carried = await carriedOver(month);
    await rtdb.transact(at(month), (rows) => {
        const row = (rows || {})[run.id];
        if (!row) throw refuse(409, 'not_found', 'Esta execução já não está nas contas do mês.');
        const others = { ...rows, [run.id]: { ...row, open: false } };
        mustHaveRoom([...openOnes(others), ...carried]);
        mustFit(limit - row.spent, totals(others, carried, cap));
        return { ...rows, [run.id]: { ...row, limit, open: true } };
    });
}

/** How much it has spent so far and whether it can still spend. */
const settle = (run, { spent, open }) => rtdb.transact(`${at(monthOf(run.at))}/${run.id}`, (row) => {
    if (!row || (row.spent === spent && row.open === open)) return undefined;
    return { ...row, spent, open };
});

/** A run that never started leaves no trace. */
const release = (run) => rtdb.del(`${at(monthOf(run.at))}/${run.id}`);

async function summary(cap) {
    const month = monthOf(Date.now());
    const [rows, carried] = await Promise.all([rtdb.get(at(month)), carriedOver(month)]);
    return { month, ...totals(rows, carried, cap), open: [...openOnes(rows), ...carried].map(({ id, area }) => ({ id, area })) };
}

module.exports = { reserve, raise, settle, release, summary, monthOf, MAX_OPEN };
