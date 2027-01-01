# Translating CubingHQ

CubingHQ is available in English, Portuguese (Portugal), Portuguese (Brazil) and Spanish. This guide shows how to add a new language or improve an existing one. The examples add French (`fr`); use your own language's code instead.

## How translations work

- `i18n.js` holds English and European Portuguese in its `DICT` object. The English block (`DICT.en`) is the source text for every other language.
- Every other language has its own file, such as `i18n-es.js`, which the site downloads only for people who choose that language.
- Each string has a key, like `'nav.timer'`. You translate the value and never change the key.
- A string missing from a language falls back to English. A regional variant falls back to its parent language first: Brazilian Portuguese only holds the strings that differ from European Portuguese.

## Improve an existing translation

1. Edit the string in `i18n-es.js` or `i18n-pt-br.js`. English and European Portuguese are in `i18n.js`.
2. Update the file's cache buster:

   ```bash
   node scripts/version_assets.js
   ```

3. Run the tests (see the last step below) and open a pull request.

## Add a new language

### 1. Create the language file

Copy the Spanish file, because it already contains every key:

```bash
cp i18n-es.js i18n-fr.js
```

In `i18n-fr.js`:

- Change the comment at the top to name your language.
- Translate every value, using the English text in `DICT.en` in `i18n.js` as the source.
- Change the last line from `addDict('es', strings)` to `addDict('fr', strings)`.

Rules the tests check:

- Keep every placeholder exactly as it is: `{name}`, `{s}`, `{{count}}` and so on. You can move them within the sentence.
- Keep HTML tags (`<b>`, `<br>`, `<a href="...">`) and links unchanged. Translate only the text between the tags.
- Don't leave a string empty, and don't add keys that the English doesn't have.

Also pick one way of addressing the reader and stick to it. The Spanish file, for example, uses informal *tú* throughout.

**For a regional variant** (for example `es-MX` next to `es`), put only the strings that differ from the parent language in the file, and set `parent` to that language in step 2.

### 2. Register the language in `i18n.js`

Add a line to the `LANGS` list:

```js
{ code: 'fr', short: 'FR', name: 'Français', locale: 'fr-FR', file: 'i18n-fr.js', parent: 'en' },
```

- `name` is the language's name in that language. It appears in the language menu.
- `short` is the two-letter label on the language button.
- `locale` controls how dates and numbers are formatted.

Then add a line to `detectLang`, just above the `en` line, so visitors whose browser is set to your language get it automatically:

```js
if (l.startsWith('fr')) return 'fr';
```

### 3. Link the file from the pages

In both `index.html` and `timer.html`, add a line after the Spanish one (`hreflang="es"`):

```html
<link rel="x-chq-dict" hreflang="fr" href="i18n-fr.js?v=0">
```

Then replace the `0` with the file's real content hash:

```bash
node scripts/version_assets.js
```

Run this again every time you change your file.

### Translate the trainers

The Trainers page (`tr-*.js`) keeps its texts apart from `i18n.js`. English, Portuguese and Spanish are inside each `tr-*.js` file, in its `TR.text({ en: ..., pt: ..., es: ... })` block. Every other language has one file of its own, which only the people who choose that language download. Polish is the example: `tr-pl.js`.

- **To continue the Polish translation**, pick a file from the `WAITING` list in `scripts/test_trainers_i18n.js`, add a block with its texts to `tr-pl.js`, and take the file out of the list. From then on the test fails if a key is missing.
- **To add a language**, copy `tr-pl.js` to `tr-fr.js`, translate it, change every `pl:` to `fr:`, and name it in `index.html` after the Polish one:

  ```html
  <link rel="x-chq-trainers" hreflang="fr" href="tr-fr.js?v=0">
  ```

  Then run `node scripts/version_assets.js`. Files you haven't translated yet go in `WAITING`, under your language's code, and show in English meanwhile.

### 4. Update the tests

In `scripts/test_i18n_langs.js`, find the check named `four languages on offer` and add your code to the end of the list, in the same order as `LANGS`:

```js
check('four languages on offer', I.languages().map(l => l.code).join() === 'en,pt,pt-BR,es,fr');
```

Then add checks for your file under the Spanish ones (after `no Spanish string is empty`):

```js
const FR = grab('i18n-fr.js');
const frMissing = en.filter(k => !(k in FR));
check('French has every string', frMissing.length === 0, frMissing.slice(0, 10).join(', '));
check('French has no strings the site does not use', Object.keys(FR).every(k => k in DICT.en));
const frBad = en.filter(k => k in FR && sig(FR[k]) !== sig(DICT.en[k]) && sig(FR[k]) !== sig(DICT.pt[k]));
check('French keeps every {placeholder}, tag and link', frBad.length === 0, frBad.slice(0, 10).join(', '));
check('no French string is empty', Object.keys(FR).every(k => FR[k].trim() || !DICT.en[k].trim()));
```

Find the check named `any other browser gets English`. The line above it starts a browser in languages the site doesn't offer (German and French when this guide was written). If your language is one of them, swap it for one the site still doesn't offer, for example:

```js
I = boot(['ja-JP', 'ko']);
```

Finally, add a check under that one so the browser detection from step 2 is tested:

```js
check('a French browser gets French', boot(['fr-CA']).getLang() === 'fr');
```

### 5. Translate the alert emails (optional)

People who switch on competition alerts get an email in their language. Without this step, people who chose your language get them in English. To translate them, copy the `es` block in `WORDS` in `api/_lib/comp-alerts.js`, rename it to your code, and translate the text. The `n =>` and `name =>` parts are small functions: translate only the text inside the quotes and backticks, and keep the `${...}` parts as they are.

### 6. Check your work

Run the tests (Node.js 22 or newer):

```bash
npm install
```

```bash
npm test
```

Then start the site from the repository root:

```bash
python3 -m http.server 8000
```

Open http://localhost:8000, choose your language from the language menu, and click through the pages. Look for English text that slipped through, and for words too long for their buttons, especially on a phone-sized screen.

When everything passes, open a pull request. Mention whether you're a native speaker, and whether anyone else checked the translation.
