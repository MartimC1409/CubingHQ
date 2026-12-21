# Contributing to CubingHQ

Thanks for helping. This page covers how the project is laid out, how to run it, and what a pull request needs before it can be merged.

## Ways to help

- **Add or improve a translation.** No coding experience needed beyond editing one file. See [docs/translating.md](docs/translating.md).
- **Report a bug.** Open an issue with the steps to reproduce it, what you expected, what happened, and your browser and device. A screenshot helps.
- **Fix a bug or improve a feature.** For anything bigger than a small fix, open an issue first so we can agree on the approach before you spend time on it.
- **Add tests.** Areas without tests are welcome additions.

## How the project is laid out

- **The site** is static HTML, CSS and JavaScript at the repository root, with no build step. `index.html` is the main app and `timer.html` is the standalone timer. Each feature mostly lives in its own file (`timer.js`, `vcube.js`, `trainers.css`, and so on).
- **`api/`** holds the serverless functions that run on Vercel: accounts, Battle, Cube Fights and friends.
- **`data/`** holds WCA records, Sum of Ranks and news. They are rebuilt every day by `.github/workflows/wca-data.yml`, so don't edit them by hand.
- **`scripts/`** holds the tests (`test_*.js`) and maintenance scripts.

## Run it locally

```bash
git clone https://github.com/MartimC1409/CubingHQ.git
```

```bash
cd CubingHQ
```

```bash
python3 -m http.server 8000
```

Open http://localhost:8000. Serve from the repository root, because the site loads some files by absolute path (for example `/i18n-es.js`).

Most of the site works this way: the timer, trainers, algorithms, virtual cube, records and translations. Sign-in, Battle, Cube Fights and friends need `api/`, which runs on Vercel with a Firebase database (see `.env.example`). Most changes don't need them.

## Before you open a pull request

1. **Run the tests.** You need Node.js 22 or newer.

   ```bash
   npm install
   ```

   ```bash
   npm test
   ```

   Every test must pass.

2. **Update the cache busters.** Pages load scripts and styles with a content hash (`app.js?v=1a2b3c4d`). If you changed a `.js` or `.css` file that a page loads, run:

   ```bash
   node scripts/version_assets.js
   ```

3. **Test what you changed.** If you changed behaviour, add or update a test in `scripts/`. Also check the change in a browser, on a phone-sized screen too if it touches layout.

4. **Keep it small.** One change per pull request. Say what you changed and why, and add before and after screenshots for anything visual.

## Using AI tools

You're welcome to use them, but you are responsible for the result. Read every line, run it, and make sure you understand it before you open the pull request. Pull requests that look unreviewed will be closed.

## License

CubingHQ is under the [MIT License](LICENSE). By contributing, you agree that your contribution is licensed under it too.
