/* Makes the pictures a phone puts on its home screen for the admin panel
   from the one drawing, admin/icons/logo.svg. Square and with no
   transparency: each system cuts the corners its own way, and iOS paints
   whatever is transparent black.

   Needs Playwright (not a dependency of the site).
   Run: node scripts/admin_icons.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
let playwright;
try { playwright = require('playwright'); } catch (e) {
    playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}

const DIR = path.join(__dirname, '..', 'admin', 'icons');
// Android can cut a maskable one down to a circle 80% as wide, so its shield is smaller.
const SIZES = [['apple-touch-icon-180', 180, 1], ['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.86]];

(async () => {
    const drawing = fs.readFileSync(path.join(DIR, 'logo.svg'), 'utf8');
    const browser = await playwright.chromium.launch();
    for (const [name, size, scale] of SIZES) {
        const page = await browser.newPage({ viewport: { width: size, height: size } });
        await page.setContent(`<body style="margin:0">${drawing}</body>`);
        await page.evaluate((s) => {
            document.querySelector('svg').style.display = 'block';
            for (const part of document.querySelectorAll('svg > path, svg > g')) part.setAttribute('transform', `translate(${256 * (1 - s)} ${256 * (1 - s)}) scale(${s})`);
        }, scale);
        await page.screenshot({ path: path.join(DIR, `${name}.png`) });
        await page.close();
    }
    await browser.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
