/* ============================================================
   What visitors wrote, before an agent may read it
   ------------------------------------------------------------
   Takes out what points at a person: addresses, telephone numbers, WCA
   IDs, account ids, profile links and long codes. Free text can always
   hold something no rule recognises, which is why sending visitors'
   reports is off until the owner turns it on.

   Angle brackets go too, so nothing in here can close the block it is
   put in and pass for our own words.
   ============================================================ */
'use strict';

const RULES = [
    // Our own pages keep their path, which is useful; anybody else's address goes.
    [/\bhttps?:\/\/(?:www\.)?thecubinghq\.com(\/[^\s?#"'<>]*)?(\?[^\s#"'<>]*)?(#[^\s"'<>]*)?/gi, (m, path, query, hash) => (path || '/') + (/^#[a-z-]+$/.test(hash || '') ? hash : '')],
    [/\b(?:https?:\/\/|www\.)[^\s"'<>]+/gi, '[endereço]'],
    [/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+/g, '[email]'],
    [/(^|[^\w@])@[\w.-]{2,}/g, '$1[utilizador]'],
    [/#u\/[^\s"'<>]+/gi, '#u/[perfil]'],
    [/\?[\w.%-]+=[^\s"'<>]*/g, '?[parâmetros]'],
    [/\b(?:19|20)\d{2}[A-Z]{4}\d{2}\b/gi, '[ID da WCA]'],
    [/\b(?:acct|wca|guest)_[\w-]+/gi, '[conta]'],
    [/\beyJ[\w-]+(?:\.[\w-]+)*/g, '[código]'],
    [/[\w-]{32,}/g, '[código]'],
    [/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{20,}/g, '[código]'],
    [/(?:\+|\b)\d(?:[ ()-]{0,2}\d){8,14}\b/g, '[número]'],
    [/</g, '‹'],
    [/>/g, '›'],
];

/** One line of visitors' text, at most `max` characters long. */
function redact(text, max = 600) {
    let out = String(text == null ? '' : text).slice(0, 4000);
    for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
    // eslint-disable-next-line no-control-regex
    out = out.replace(/[\s\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
    return out.length > max ? `${out.slice(0, max)}…` : out;
}

module.exports = { redact };
