/* ============================================================
   CubingHQ — the news page (#news)
   ------------------------------------------------------------
   Reads the static feed scripts/build_news.js writes:
     data/news/feed.json        the main feed
     data/news/nr/<iso2>.json   one country's national records and
                                newly announced competitions
   and nothing else: no third-party request, no image from another
   site. Nothing is fetched until the view is first opened.

   Records and competitions arrive as data and are written here from
   i18n templates, so they read in either language. Outside headlines
   (WCA posts, videos) stay in the language they were published in.

   Every string that came from a feed is put on the page with
   textContent or as an attribute value through the DOM API — never
   through innerHTML — so a headline cannot carry markup in.
   ============================================================ */
(function () {
    'use strict';

    const FEED_URL = 'data/news/feed.json';
    const COUNTRY_URL = (iso2) => `data/news/nr/${iso2.toLowerCase()}.json`;
    const PAGE = 20;
    const STORE_KEY = 'chq_news_country';
    const FILTERS = ['all', 'records', 'competitions', 'wca', 'community', 'cubinghq'];
    const TYPE_FOR = { records: 'record', competitions: 'competition', wca: 'wca', community: 'community', cubinghq: 'cubinghq' };
    const DAY = 86400000;
    const EXT_ICON = 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3';

    const st = {
        bound: false,
        feed: null,          // { items, latestWorldRecord, ... } once loaded
        feedError: false,
        loading: false,
        filter: 'all',
        shown: PAGE,
        country: null,       // ISO2, or '' for none
        countryItems: new Map(),   // iso2 -> items[] (empty when the country has no file)
        focus: null,
        profileIso2: '',
    };

    const t = (key, fallback) => (window.AppI18N ? window.AppI18N.t(key, fallback) : fallback);
    const lang = () => (window.AppI18N && window.AppI18N.getLang ? window.AppI18N.getLang() : 'en');
    const locale = () => (window.AppI18N && window.AppI18N.locale ? window.AppI18N.locale() : 'en-GB');
    const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
    const $ = (id) => document.getElementById(id);
    const RF = () => window.RecordFormat;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }

    function storeGet() {
        try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
    }
    function storeSet(v) {
        try { localStorage.setItem(STORE_KEY, v); } catch (e) { /* private mode: not remembered */ }
    }

    /* ---------- the country for national records ---------- */

    function countryExists(iso2) {
        const W = window.WcaCountries;
        return !!(iso2 && W && W.byIso2 && W.byIso2(iso2));
    }

    /** Saved choice, else the signed-in WCA profile, else the browser's locale. */
    function pickCountry() {
        const saved = storeGet();
        if (saved === 'none') return '';
        if (countryExists(saved)) return saved.toUpperCase();
        if (countryExists(st.profileIso2)) return st.profileIso2;
        const langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ''];
        for (const l of langs) {
            const m = /^[a-z]{2,3}-([A-Za-z]{2})\b/.exec(l || '');
            if (m && countryExists(m[1].toUpperCase())) return m[1].toUpperCase();
        }
        return ({ pt: 'PT', 'pt-BR': 'BR' })[lang()] || '';
    }

    function countryName(iso2) {
        try {
            const dn = new Intl.DisplayNames([locale()], { type: 'region' });
            const n = dn.of(iso2);
            if (n && n !== iso2) return n;
        } catch (e) { /* older browsers: the WCA's English name */ }
        const W = window.WcaCountries;
        return (W && W.nameForIso2 && W.nameForIso2(iso2)) || iso2;
    }

    function buildCountrySelect() {
        const sel = $('news-country');
        if (!sel || !window.WcaCountries) return;
        const opts = window.WcaCountries.countries
            .filter(c => c.iso2 && /^[A-Z]{2}$/.test(c.iso2))
            .map(c => ({ iso2: c.iso2, name: countryName(c.iso2) }))
            .sort((a, b) => a.name.localeCompare(b.name, locale()));
        sel.textContent = '';
        const none = el('option', null, t('news.countryNone', 'No country'));
        none.value = '';
        sel.appendChild(none);
        opts.forEach(o => {
            const op = el('option', null, o.name);
            op.value = o.iso2;
            sel.appendChild(op);
        });
        sel.value = st.country || '';
    }

    /* ---------- loading ---------- */

    async function getJson(url) {
        const res = await fetch(url);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    }

    async function loadCountry(iso2) {
        if (!iso2 || st.countryItems.has(iso2)) return;
        try {
            const data = await getJson(COUNTRY_URL(iso2));
            st.countryItems.set(iso2, (data && Array.isArray(data.items)) ? data.items : []);
        } catch (e) {
            // A country file is extra: without it the main feed still shows.
            st.countryItems.set(iso2, []);
        }
    }

    async function load() {
        if (st.loading) return;
        st.loading = true;
        st.feedError = false;
        render();
        try {
            const [feed] = await Promise.all([getJson(FEED_URL), loadCountry(st.country)]);
            if (!feed || !Array.isArray(feed.items)) throw new Error('no feed');
            st.feed = feed;
        } catch (e) {
            st.feedError = true;
        }
        st.loading = false;
        render();
    }

    /* ---------- words ---------- */

    function eventName(ev) {
        const R = RF();
        return (R && R.EVENT_NAMES[ev]) || ev;
    }

    function resultText(ev, raw, isAverage) {
        const R = RF();
        const txt = R ? R.text(ev, raw, isAverage) : String(raw);
        return ev === '333fm' && !isAverage ? `${txt} ${t('news.moves', 'moves')}` : txt;
    }

    function scopeText(it) {
        if (it.scope === 'WR') return t('news.scope.WR', 'world record');
        if (it.scope === 'NR') return t('news.scope.NR', 'national record');
        const cont = t(`news.cont.${(it.continent || '').replace(/^_/, '').replace(/\s+/g, '')}`, '');
        return cont ? fill(t('news.scope.CRof', '{continent} record'), { continent: cont })
            : t('news.scope.CR', 'continental record');
    }

    function kindText(kind) {
        return kind === 'average' ? t('news.kind.average', 'average') : t('news.kind.single', 'single');
    }

    function shortDate(iso) {
        const d = /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function dateRange(a, b) {
        if (!a) return '';
        return (!b || a === b) ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`;
    }

    const LEVEL = {
        world: ['news.level.world', 'World Championship'],
        continental: ['news.level.continental', 'Continental championship'],
        national: ['news.level.national', 'National championship'],
        regional: ['news.level.regional', 'Regional championship'],
    };

    const BADGE = {
        record: ['news.badge.record', 'Record'],
        competition: ['news.badge.competition', 'Competition'],
        wca: ['news.badge.wca', 'WCA'],
        community: ['news.badge.community', 'Community'],
        cubinghq: ['news.badge.cubinghq', 'CubingHQ'],
    };

    /** { badge, title, detail, extra?, link, internal?, body? } for one item. */
    function describe(it) {
        if (it.type === 'record') {
            const avg = it.kind === 'average';
            const vars = {
                name: it.person.name, scope: scopeText(it), event: eventName(it.event), kind: kindText(it.kind),
            };
            const title = fill(it.tie ? t('news.rec.tie', '{name} equals the {event} {kind} {scope}')
                : t('news.rec.set', '{name} sets the {event} {kind} {scope}'), vars);
            const value = resultText(it.event, it.value, avg);
            let detail;
            if (it.tie) {
                detail = fill(t('news.rec.tieDetail', '{value}, equal to the record'), { value });
            } else if (it.previous) {
                const R = RF();
                const delta = R ? R.improvement(it.event, it.value, it.previous, avg) : null;
                detail = fill(delta ? t('news.rec.improved', '{value}, {delta} better than {previous}')
                    : t('news.rec.previousOnly', '{value}, previously {previous}'),
                { value, delta, previous: resultText(it.event, it.previous, avg) });
            } else {
                detail = value;
            }
            const comp = it.competition && it.competition.name;
            if (comp) detail += ` · ${comp}${it.date ? `, ${shortDate(it.date)}` : ''}`;
            return { badge: BADGE.record, title, detail, link: it.link, scope: it.scope };
        }
        if (it.type === 'competition') {
            const c = it.competition || {};
            const where = [c.city, c.iso2 ? countryName(c.iso2) : ''].filter(Boolean).join(', ');
            let title;
            if (it.sub === 'soon') title = fill(t('news.comp.soon', '{name} starts on {date}'), { name: c.name, date: shortDate(c.start) });
            else if (it.sub === 'championship') title = fill(t('news.comp.championship', 'Championship announced: {name}'), { name: c.name });
            else title = fill(t('news.comp.announced', 'New competition: {name}'), { name: c.name });
            const parts = [];
            if (it.level && LEVEL[it.level]) parts.push(t(LEVEL[it.level][0], LEVEL[it.level][1]));
            if (where) parts.push(where);
            const range = dateRange(c.start, c.end);
            if (range) parts.push(range);
            return {
                badge: BADGE.competition, title, detail: parts.join(' · '), link: it.link,
                internal: it.sub !== 'announced'
                    ? { href: '#competitions', text: t('news.comp.more', 'More competitions') } : null,
            };
        }
        if (it.type === 'cubinghq') {
            const text = (it.text && (it.text[lang()] || it.text.en || it.text.pt)) || {};
            return {
                badge: BADGE.cubinghq, title: text.title || '', detail: text.summary || '',
                link: it.link && it.link !== '#news' ? it.link : null, body: text.body || [],
            };
        }
        if (it.type === 'wca') {
            return { badge: BADGE.wca, title: it.title, detail: t('news.wca.detail', 'Announcement on the WCA website'), link: it.link };
        }
        return { badge: BADGE.community, title: it.title, detail: t('news.video.detail', 'Video on YouTube'), link: it.link };
    }

    /* ---------- rendering ---------- */

    function externalLink(href, text, cls) {
        const a = el('a', cls, text);
        a.href = href;
        if (/^https:/.test(href)) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('class', 'news-ext');
            svg.setAttribute('width', '13');
            svg.setAttribute('height', '13');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', EXT_ICON);
            svg.appendChild(path);
            a.appendChild(svg);
            a.appendChild(el('span', 'sr-only', ` (${t('news.newTab', 'opens in a new tab')})`));
        }
        return a;
    }

    function itemNode(it) {
        const d = describe(it);
        const art = el('article', `news-item news-item--${it.type}`);
        art.dataset.id = it.id;
        if (d.scope) art.dataset.scope = d.scope;

        const head = el('div', 'news-item-head');
        const badge = el('span', `news-badge news-badge--${it.type}`, d.scope || t(d.badge[0], d.badge[1]));
        if (d.scope) badge.title = scopeText(it);
        head.appendChild(badge);
        const time = el('time', 'news-time', shortDate(it.published));
        time.dateTime = it.published;
        head.appendChild(time);
        art.appendChild(head);

        const h = el('h3', 'news-title');
        if (d.link && (/^https:/.test(d.link) || /^#[a-z0-9/-]+$/i.test(d.link))) h.appendChild(externalLink(d.link, d.title));
        else h.textContent = d.title;
        art.appendChild(h);

        if (d.detail) art.appendChild(el('p', 'news-detail', d.detail));

        if (d.body && d.body.length) {
            const det = el('details', 'news-body');
            det.appendChild(el('summary', null, t('news.readMore', 'Read more')));
            d.body.forEach(p => det.appendChild(el('p', null, p)));
            art.appendChild(det);
        }

        const meta = el('p', 'news-meta');
        meta.appendChild(el('span', 'news-source', fill(t('news.source', 'Source: {source}'), { source: it.source || '' })));
        if (d.internal) {
            meta.appendChild(document.createTextNode(' · '));
            const a = el('a', 'news-internal', d.internal.text);
            a.href = d.internal.href;
            meta.appendChild(a);
        }
        art.appendChild(meta);
        return art;
    }

    /** "Today", "Yesterday", "This week", then the date itself. */
    function dayGroup(iso, now) {
        const d = new Date(iso);
        const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const days = Math.round((start(now) - start(d)) / DAY);
        if (days <= 0) return { key: 'today', label: t('news.group.today', 'Today') };
        if (days === 1) return { key: 'yesterday', label: t('news.group.yesterday', 'Yesterday') };
        if (days < 7) return { key: 'week', label: t('news.group.week', 'This week') };
        const key = d.toISOString().slice(0, 10);
        return { key, label: d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) };
    }

    /** The main feed and the chosen country's items, filtered, newest first. */
    function visibleItems() {
        const seen = new Set();
        const all = [];
        const add = (it) => { if (it && it.id && !seen.has(it.id)) { seen.add(it.id); all.push(it); } };
        ((st.feed && st.feed.items) || []).forEach(add);
        (st.countryItems.get(st.country) || []).forEach(add);
        const type = TYPE_FOR[st.filter];
        return all.filter(it => !type || it.type === type)
            .sort((a, b) => String(b.published).localeCompare(String(a.published)));
    }

    function skeleton(feedEl) {
        for (let i = 0; i < 4; i++) {
            const s = el('div', 'news-item news-skeleton');
            s.setAttribute('aria-hidden', 'true');
            s.appendChild(el('span', 'news-sk news-sk--badge'));
            s.appendChild(el('span', 'news-sk news-sk--title'));
            s.appendChild(el('span', 'news-sk news-sk--line'));
            feedEl.appendChild(s);
        }
        feedEl.appendChild(el('p', 'sr-only', t('news.loading', 'Loading the news…')));
    }

    function renderPlate() {
        const wrap = $('news-plate-wrap');
        if (!wrap) return;
        const feed = st.feed;
        const fromFeed = feed && feed.items.find(it => it.type === 'record' && it.scope === 'WR');
        const lw = feed && feed.latestWorldRecord;
        // The newest world record: from the feed when it is there (it has the
        // previous value), else the standing one the builder picked out.
        const rec = (fromFeed && (!lw || fromFeed.date >= lw.date)) ? fromFeed : lw;
        if (!rec) { wrap.hidden = true; return; }
        const avg = rec.kind === 'average';
        $('news-plate-tag').textContent = `${t('news.plate.tag', 'Latest world record')} · ${eventName(rec.event)} · ${kindText(rec.kind)}`;
        $('news-plate-value').textContent = resultText(rec.event, rec.value, avg);
        const tied = rec.tie || (rec.tied > 1);
        const who = tied ? `${rec.person.name} (${t('news.plate.tied', 'equals the record')})` : rec.person.name;
        $('news-plate-who').textContent = [who, rec.competition && rec.competition.name, shortDate(rec.date)].filter(Boolean).join(' · ');
        const was = $('news-plate-was');
        const R = RF();
        const delta = rec.previous && !rec.tie && R ? R.improvement(rec.event, rec.value, rec.previous, avg) : null;
        was.textContent = rec.previous && !rec.tie
            ? fill(delta ? t('news.plate.was', 'Previous record {previous} · {delta} better') : t('news.plate.wasOnly', 'Previous record {previous}'),
                { previous: resultText(rec.event, rec.previous, avg), delta })
            : '';
        was.hidden = !was.textContent;
        const a = $('news-plate');
        if (rec.link && /^https:/.test(rec.link)) {
            a.href = rec.link;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.setAttribute('aria-label', `${$('news-plate-tag').textContent}: ${$('news-plate-value').textContent}, ${$('news-plate-who').textContent} (${t('news.newTab', 'opens in a new tab')})`);
        } else {
            a.href = '#news/records';
            a.removeAttribute('target');
            a.removeAttribute('aria-label');
        }
        wrap.hidden = false;
    }

    function render() {
        const feedEl = $('news-feed');
        if (!feedEl) return;
        document.querySelectorAll('#news-filters [data-filter]').forEach(b => {
            const on = b.dataset.filter === st.filter;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const sel = $('news-country');
        if (sel && sel.value !== (st.country || '')) sel.value = st.country || '';

        feedEl.textContent = '';
        const more = $('news-more');
        more.hidden = true;
        feedEl.setAttribute('aria-busy', st.loading ? 'true' : 'false');

        if (!st.feed && !st.feedError) { skeleton(feedEl); return; }

        if (st.feedError && !st.feed) {
            const box = el('div', 'news-state news-state--error');
            box.setAttribute('role', 'alert');
            box.appendChild(el('p', null, t('news.error', 'The news could not be loaded. Check your connection and try again.')));
            const retry = el('button', 'btn btn-primary', t('news.retry', 'Try again'));
            retry.type = 'button';
            retry.addEventListener('click', load);
            box.appendChild(retry);
            feedEl.appendChild(box);
            $('news-plate-wrap').hidden = true;
            return;
        }

        renderPlate();
        const items = visibleItems();
        if (!items.length) {
            const box = el('div', 'news-state');
            box.appendChild(el('p', null, t('news.empty', 'Nothing here in the last 90 days.')));
            if (st.filter !== 'all') {
                const all = el('button', 'btn btn-secondary', t('news.showAll', 'Show everything'));
                all.type = 'button';
                all.addEventListener('click', () => setFilter('all'));
                box.appendChild(all);
            }
            feedEl.appendChild(box);
            return;
        }

        const now = new Date();
        let group = null;
        let list = null;
        items.slice(0, st.shown).forEach(it => {
            const g = dayGroup(it.published, now);
            if (!group || g.key !== group.key) {
                group = g;
                const sec = el('section', 'news-day');
                const h = el('h2', 'news-day-title', g.label);
                sec.appendChild(h);
                list = el('div', 'news-day-items');
                sec.appendChild(list);
                feedEl.appendChild(sec);
            }
            list.appendChild(itemNode(it));
        });
        more.hidden = items.length <= st.shown;
        applyFocus();
    }

    /** #news/records/<event>/<kind>/<region>: light up that record's story. */
    function applyFocus() {
        const note = $('news-focus-note');
        if (!st.focus || !st.feed) { if (note) note.hidden = true; return; }
        const f = st.focus;
        const match = visibleItems().find(it => it.type === 'record' && it.event === f.event && it.kind === f.kind
            && (it.region === f.region || f.region === 'any'));
        st.focus = null;
        if (!match) {
            note.textContent = t('news.focusNone', 'No news about this record in the last 90 days.');
            note.hidden = false;
            return;
        }
        note.hidden = true;
        const idx = visibleItems().indexOf(match);
        if (idx >= st.shown) { st.shown = idx + 1; render(); }
        const node = document.querySelector(`#news-feed [data-id="${match.id}"]`);
        if (node) {
            node.classList.add('news-item--focus');
            node.setAttribute('tabindex', '-1');
            node.scrollIntoView({ block: 'center' });
            node.focus({ preventScroll: true });
        }
    }

    function setFilter(f, fromHash) {
        st.filter = FILTERS.includes(f) ? f : 'all';
        st.shown = PAGE;
        if (!fromHash && window.history && history.replaceState) {
            history.replaceState(null, '', st.filter === 'all' ? '#news' : `#news/${st.filter}`);
        }
        render();
    }

    async function setCountry(iso2) {
        st.country = countryExists(iso2) ? iso2.toUpperCase() : '';
        storeSet(st.country || 'none');
        st.shown = PAGE;
        render();
        if (st.country && !st.countryItems.has(st.country)) {
            await loadCountry(st.country);
            render();
        }
    }

    function bind() {
        if (st.bound) return;
        st.bound = true;
        document.querySelectorAll('#news-filters [data-filter]').forEach(b => {
            b.addEventListener('click', () => setFilter(b.dataset.filter));
        });
        $('news-country').addEventListener('change', (e) => setCountry(e.target.value));
        $('news-more').addEventListener('click', () => {
            const before = st.shown;
            st.shown += PAGE;
            render();
            // Keep the reader where they were: focus the first new item.
            const next = document.querySelectorAll('#news-feed .news-item')[before];
            if (next) { next.setAttribute('tabindex', '-1'); next.focus({ preventScroll: false }); }
        });
        document.addEventListener('app-language-changed', () => {
            if (!st.bound) return;
            buildCountrySelect();
            if (st.feed || st.feedError || st.loading) render();
        });
    }

    /**
     * Opens the page. Called by app.js's router.
     * @param o.filter       one of FILTERS, or null for everything
     * @param o.focus        { event, kind, region } to light up, or null
     * @param o.profileIso2  the signed-in WCA profile's country, or ''
     */
    function enter(o) {
        o = o || {};
        st.profileIso2 = String(o.profileIso2 || '').toUpperCase();
        const first = !st.bound;
        bind();
        if (first || st.country === null) {
            st.country = pickCountry();
            buildCountrySelect();
        }
        if (o.focus && /^[a-z]{2}$/.test(o.focus.region) && o.focus.region.toUpperCase() !== st.country) {
            // A national record from the records table: show that country.
            setCountry(o.focus.region.toUpperCase());
        }
        st.focus = o.focus || null;
        st.filter = FILTERS.includes(o.filter) ? o.filter : 'all';
        st.shown = PAGE;
        if (!st.feed) load();
        else render();
    }

    window.CubingNews = { enter, _describe: describe, _dayGroup: dayGroup };
})();
