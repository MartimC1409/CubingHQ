/* ============================================================
   Admin panel — settings
   ------------------------------------------------------------
     coach/_admin/settings   what differs from DEFAULTS

   Money is in cents of a US dollar, as in the invoice.
   ============================================================ */
'use strict';

const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { MODELS, EFFORTS } = require('../_agents/models.js');

const PATH = 'coach/_admin/settings';
const DEFAULTS = {
    paused: false,
    model: 'claude-opus-5-6',
    effort: 'high',
    limitBugs: 500, limitFeatures: 300, limitBoth: 700,
    limitMonth: 4000,
    // One per line; the site's own addresses are always allowed.
    researchHosts: ['www.worldcubeassociation.org', 'www.speedsolving.com', 'www.reddit.com', 'cstimer.net', 'www.cubeskills.com', 'jperm.net', 'speedcubedb.com', 'developer.mozilla.org', 'www.w3.org'].join('\n'),
    visitorReports: false,
};
const LIMIT_OF = { bugs: 'limitBugs', features: 'limitFeatures', both: 'limitBoth' };
const RUN_LIMIT = { min: 50, max: 5000 };
const MONTH_LIMIT = { min: 0, max: 50000 };

const HOST = /^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
// The agents have no way to the database, not even by a slip in this list.
const NEVER = /(^|\.)(firebaseio\.com|firebasedatabase\.app|googleapis\.com)$/;

const load = async () => ({ ...DEFAULTS, ...await rtdb.get(PATH) });

const invalid = (message) => refuse(400, 'bad_setting', message);
const dollars = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} US$`;

const CHECKS = {
    paused: (v) => typeof v === 'boolean' || 'O interruptor geral só pode estar ligado ou desligado.',
    visitorReports: (v) => typeof v === 'boolean' || 'A opção dos reports só pode estar ligada ou desligada.',
    model: (v) => MODELS.some(m => m.id === v) || 'Esse modelo não está na lista.',
    effort: (v) => EFFORTS.includes(v) || 'Esse esforço não está na lista.',
    researchHosts(v) {
        if (typeof v !== 'string' || v.length > 4000) return 'A lista de sites não é válida.';
        const bad = v.split('\n').find(host => host && (!HOST.test(host) || NEVER.test(host)));
        return !bad || (NEVER.test(bad) ? `“${bad}” não pode entrar: os agentes não têm acesso à base de dados.` : `“${bad.slice(0, 80)}” não é um endereço válido. Escreve só o nome do site, por exemplo www.exemplo.com.`);
    },
    limitMonth: (v) => (Number.isInteger(v) && v >= MONTH_LIMIT.min && v <= MONTH_LIMIT.max) || `O teto do mês tem de estar entre ${dollars(MONTH_LIMIT.min)} e ${dollars(MONTH_LIMIT.max)}.`,
};
for (const name of Object.values(LIMIT_OF)) {
    CHECKS[name] = (v) => (Number.isInteger(v) && v >= RUN_LIMIT.min && v <= RUN_LIMIT.max) || `O limite de uma execução tem de estar entre ${dollars(RUN_LIMIT.min)} e ${dollars(RUN_LIMIT.max)}.`;
}

/**
 * @param change  only what is to change
 * @returns {changed: the names that did, risky: whether it lets an agent spend or reach more}
 */
function review(change, current) {
    const names = Object.keys(change);
    if (!names.length || names.some(name => !Object.hasOwn(CHECKS, name))) throw invalid('Não reconheço essa definição.');
    for (const name of names) {
        const verdict = CHECKS[name](change[name]);
        if (verdict !== true) throw invalid(verdict);
    }
    const changed = names.filter(name => change[name] !== current[name]);
    const risky = changed.some(name => (name.startsWith('limit') && change[name] > current[name])
        || name === 'researchHosts' || (name === 'visitorReports' && change[name]));
    return { changed, risky };
}

const save = (change) => rtdb.patch(PATH, change);

module.exports = { load, review, save, dollars, DEFAULTS, LIMIT_OF, RUN_LIMIT };
