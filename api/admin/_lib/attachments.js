/* ============================================================
   Admin panel — files the owner gives an agent with the request
   ------------------------------------------------------------
     coach/_admin/attachments/<key>/<file>  the file, in base64
     coach/_admin/attached/<key>/<file>     { name, size }

   They arrive one by one before the run is started, because Vercel takes
   4.5 MB in a request, under the key of the form they were chosen in. The
   run then says which of them are its own, and where they are. Only the
   agent of that run and the owner can read them.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const rtdb = require('../../_lib/rtdb.js');
const { refuse } = require('./guard.js');
const { bad, match } = require('./input.js');

// admin/attach.js says the same numbers before anything is sent.
const MAX = { count: 6, each: 3 * 1024 * 1024, total: 12 * 1024 * 1024 };
/** What the page makes of any name: good for a folder, a header and a line of text. */
const NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/;
const FOLDER = 'attachments/';

const fileId = (name) => crypto.createHash('sha1').update(name).digest('hex');
const nameOf = (value) => match(value, NAME, 'O nome do anexo');

/** The names a request brings, checked. */
function names(value) {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > MAX.count) throw bad(`Podes anexar até ${MAX.count} ficheiros.`);
    return [...new Set(value.map(nameOf))];
}

async function keep(key, { name, data }) {
    const clean = nameOf(name);
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw bad(`${clean}: está vazio ou não se conseguiu ler.`);
    const size = Buffer.byteLength(data, 'base64');
    if (size > MAX.each) throw refuse(413, 'too_large', `${clean}: tem mais de 3 MB.`);
    await rtdb.set(`coach/_admin/attachments/${key}/${fileId(clean)}`, data);
    // Last: what is listed is there.
    await rtdb.set(`coach/_admin/attached/${key}/${fileId(clean)}`, { name: clean, size });
}

/** What a run keeps of its files: [{ name, size, key }]. */
async function pick(key, wanted) {
    if (!wanted.length) return [];
    const there = await rtdb.get(`coach/_admin/attached/${key}`) || {};
    const files = wanted.map((name) => {
        const file = there[fileId(name)];
        if (!file) throw refuse(409, 'no_attachment', `${name}: este anexo não chegou ao painel. Tira-o e anexa-o outra vez.`);
        return { ...file, key };
    });
    if (files.reduce((sum, file) => sum + file.size, 0) > MAX.total) throw refuse(413, 'too_large', 'Os anexos não podem passar de 12 MB no total.');
    return files;
}

/** The bytes of one of a run's files, by attachments/<name>, or null. */
async function read(run, path) {
    const file = (run.attached || []).find(({ name }) => `${FOLDER}${name}` === path);
    const data = file && await rtdb.get(`coach/_admin/attachments/${file.key}/${fileId(file.name)}`);
    return data ? Buffer.from(data, 'base64') : null;
}

module.exports = { names, keep, pick, read, FOLDER, MAX };
