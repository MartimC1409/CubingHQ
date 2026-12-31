/* Admin panel — what an action accepts, checked against closed lists and sizes. */
'use strict';

const { refuse } = require('./guard.js');

const bad = (message) => refuse(400, 'bad_input', message);

function oneOf(value, list, what) {
    if (!list.includes(value)) throw bad(`${what}: valor desconhecido. Recarrega a página e tenta outra vez.`);
    return value;
}

/** Text the owner typed, cut of what cannot be seen. Null when there is none. */
function text(value, max, what, { required = false } = {}) {
    if (value != null && typeof value !== 'string') throw bad(`${what}: não é texto.`);
    // eslint-disable-next-line no-control-regex
    const clean = String(value == null ? '' : value).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
    if (clean.length > max) throw bad(`${what}: tem ${clean.length} caracteres e o máximo é ${max}.`);
    if (required && !clean) throw bad(`${what}: falta preencher.`);
    return clean || null;
}

function match(value, pattern, what) {
    if (typeof value !== 'string' || !pattern.test(value)) throw bad(`${what} não é válido. Recarrega a página e tenta outra vez.`);
    return value;
}

function whole(value, min, max, message) {
    if (!Number.isInteger(value) || value < min || value > max) throw bad(message);
    return value;
}

module.exports = { oneOf, text, match, whole, bad };
