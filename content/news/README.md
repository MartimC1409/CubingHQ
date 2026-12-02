# CubingHQ news posts

Each file here becomes one item under **CubingHQ** on the news page
(`#news`). The daily workflow (`.github/workflows/wca-data.yml`) compiles
them with `scripts/build_news.js`; nothing else needs to change.

One file per language. Files with the same name before `.en.md` / `.pt.md`
(or the same `id:`) are the same post, and the page shows the visitor's
language when it exists.

```markdown
---
title: The news page is live
date: 2026-12-02
tags: [site, news]
lang: en
summary: One line under the title on the news page.
link: "#news"            # optional: a #view of the site, or an https link
---

The body. Plain paragraphs, separated by a blank line. Links keep their
text; images and HTML are dropped.
```

`title` and `date` are required. `link` must be a site view (`#records`) or
an `https:` address on a domain listed in `scripts/news_sources.json`.
