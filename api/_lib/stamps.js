/* ============================================================
   The ?v= a page asks for its scripts and stylesheets with
   ------------------------------------------------------------
   Eight characters of the file's own content. Used by
   scripts/version_assets.js, which writes them, and by the admin panel,
   which writes them again when it puts two changes together.
   ============================================================ */
'use strict';

const crypto = require('crypto');

// src="app.js?v=20"  href="/style.css?v=12"  — same-origin only. A version
// on a CDN URL is that CDN's business.
const REF = /(src|href)="(\/?[A-Za-z0-9_./-]+\.(?:js|css))\?v=([A-Za-z0-9]+)"/g;

/** The folders with pages the site serves, besides the root. The admin's load assets too. */
const PAGE_DIRS = ['guides', 'algorithms', 'admin'];

const stampOf = (bytes) => crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 8);
// A leading slash is site-root, which is the repo root here.
const assetOf = (ref) => ref.replace(/^\//, '');
const isPage = (path) => path.endsWith('.html') && (!path.includes('/') || PAGE_DIRS.includes(path.slice(0, path.lastIndexOf('/'))));

module.exports = { REF, PAGE_DIRS, stampOf, assetOf, isPage };
