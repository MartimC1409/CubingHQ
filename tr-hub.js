/* ============================================================
   CubingHQ — the Trainers page (#trainers)
   ------------------------------------------------------------
   A list of cards, by category, one per trainer registered with
   TR.register() by the tr-*.js modules. A card opens its trainer in
   place; "back" returns to the list and stops it. The last trainer
   used is remembered and offered first.

   A trainer is { id, cat, title, desc (text keys), mount(el) → { leave() } }.
   With maintenance: true its card is marked and opens a short notice
   instead of the trainer; whatever it saved is left alone.
   Exposes window.TRHub (open / leave).
   ============================================================ */
(function () {
    'use strict';

    const TR = typeof window !== 'undefined' ? window.TR : globalThis.TR;
    if (!TR) return;
    const { t, esc } = TR;

    TR.text({
        en: {
            'hub.kicker': 'Train · 3x3 and more',
            'hub.headA': 'Train', 'hub.headB': 'smarter',
            'hub.lede': 'Small trainers for one skill each: algorithms, inspection, recognition, execution, blindfolded. Everything stays in this browser; case progress is shared with the Algorithms page.',
            'hub.back': 'All trainers', 'hub.last': 'Continue: {name}',
            'hub.maint': 'In maintenance', 'hub.maintDesc': 'We are rethinking this trainer. Your progress is saved.', 'hub.maintGo': 'Open {name}',
            'cat.algs': 'Algorithms', 'cat.inspection': 'Inspection', 'cat.vision': 'Recognition and look-ahead',
            'cat.execution': 'Execution', 'cat.bld': 'Blindfolded', 'cat.fmc': 'Fewest moves',
            'cat.evo': 'Your progress', 'cat.comp': 'Competitions', 'cat.social': 'Leagues and clubs',
        },
        pt: {
            'hub.kicker': 'Treinar · 3x3 e mais',
            'hub.headA': 'Treinar', 'hub.headB': 'melhor',
            'hub.lede': 'Pequenos treinos, cada um para uma coisa: algoritmos, inspeção, reconhecimento, execução, blind. Tudo fica neste browser; o progresso dos casos é o mesmo da página Algoritmos.',
            'hub.back': 'Todos os treinos', 'hub.last': 'Continuar: {name}',
            'hub.maint': 'Em manutenção', 'hub.maintDesc': 'Estamos a repensar este treino. O teu progresso está guardado.', 'hub.maintGo': 'Abrir {name}',
            'cat.algs': 'Algoritmos', 'cat.inspection': 'Inspeção', 'cat.vision': 'Reconhecimento e look-ahead',
            'cat.execution': 'Execução', 'cat.bld': 'Blind', 'cat.fmc': 'Fewest moves',
            'cat.evo': 'A tua evolução', 'cat.comp': 'Competições', 'cat.social': 'Ligas e clubes',
        },
        es: {
            'hub.kicker': 'Entrenar · 3x3 y más',
            'hub.headA': 'Entrena', 'hub.headB': 'mejor',
            'hub.lede': 'Pequeños entrenamientos, cada uno para una habilidad: algoritmos, inspección, reconocimiento, ejecución, a ciegas. Todo se queda en este navegador; el progreso de los casos es el mismo de la página Algoritmos.',
            'hub.back': 'Todos los entrenamientos', 'hub.last': 'Continuar: {name}',
            'hub.maint': 'En mantenimiento', 'hub.maintDesc': 'Estamos repensando este entrenamiento. Tu progreso está guardado.', 'hub.maintGo': 'Abrir {name}',
            'cat.algs': 'Algoritmos', 'cat.inspection': 'Inspección', 'cat.vision': 'Reconocimiento y look-ahead',
            'cat.execution': 'Ejecución', 'cat.bld': 'A ciegas', 'cat.fmc': 'Menos movimientos',
            'cat.evo': 'Tu evolución', 'cat.comp': 'Competiciones', 'cat.social': 'Ligas y clubes',
        },
    });

    // The texts above are registered even without a page (the tests read them).
    const root = typeof document !== 'undefined' && document.getElementById('trn-root');
    if (!root) return;

    const CATS = ['evo', 'algs', 'inspection', 'vision', 'execution', 'bld', 'fmc', 'comp', 'social'];
    let current = null;   // { def, handle }
    let built = false;

    function list() {
        const last = TR.trainers.find(d => d.id === TR.load('hub_last', '') && !d.maintenance);
        const cats = CATS.map(cat => {
            // a featured trainer goes first in its category, on a wider card; one in maintenance goes last
            const rank = d => (d.maintenance ? 2 : d.featured ? 0 : 1);
            const defs = TR.trainers.filter(d => d.cat === cat).sort((x, y) => rank(x) - rank(y));
            if (!defs.length) return '';
            return `<section class="trn-cat"><h2>${esc(t('cat.' + cat))}</h2><div class="trn-cards">${defs.map(d => `
                <button type="button" class="trn-card${d.maintenance ? ' trn-card--maint' : d.featured ? ' trn-card--featured' : ''}" data-open="${esc(d.id)}">
                    <span class="trn-card-title">${esc(t(d.title))}${d.maintenance ? ` <span class="trn-badge">${esc(t('hub.maint'))}</span>` : ''}</span>
                    <span class="trn-card-desc">${esc(t(d.maintenance ? 'hub.maintDesc' : d.desc))}</span>
                </button>`).join('')}</div></section>`;
        }).join('');
        root.innerHTML = `
            <header class="trn-hero">
                <p class="trn-kicker">${esc(t('hub.kicker'))}</p>
                <h1 class="trn-title" id="trn-title">${esc(t('hub.headA'))} <span class="gradient-text">${esc(t('hub.headB'))}</span></h1>
                <p class="trn-lede">${esc(t('hub.lede'))}</p>
                ${last ? `<button type="button" class="btn btn-primary" data-open="${esc(last.id)}">${esc(t('hub.last', { name: t(last.title) }))}</button>` : ''}
            </header>
            ${cats}`;
    }

    function openTrainer(id) {
        const def = TR.trainers.find(d => d.id === id);
        if (!def) return;
        close();
        if (!def.maintenance) TR.save('hub_last', id);
        root.innerHTML = `
            <div class="trn-bar">
                <button type="button" class="btn btn-secondary trn-back" data-back="1">‹ ${esc(t('hub.back'))}</button>
                <h1 class="trn-name" id="trn-title">${esc(t(def.title))}</h1>
            </div>
            <p class="trn-sub">${esc(t(def.maintenance ? 'hub.maint' : def.desc))}</p>
            <div class="trn-body"></div>`;
        const body = root.querySelector('.trn-body');
        if (def.maintenance) {
            const alt = TR.trainers.find(d => d.cat === def.cat && !d.maintenance);
            body.innerHTML = `<div class="tr-panel tr-center trn-maint"><p>${esc(t('hub.maintDesc'))}</p>${alt ? `<button type="button" class="btn btn-primary" data-open="${esc(alt.id)}">${esc(t('hub.maintGo', { name: t(alt.title) }))}</button>` : ''}</div>`;
        }
        current = { def, handle: (!def.maintenance && def.mount(body)) || {} };
        window.scrollTo({ top: 0 });
    }

    function close() {
        if (current && current.handle.leave) current.handle.leave();
        current = null;
    }

    root.addEventListener('click', e => {
        const b = e.target.closest('[data-open], [data-back]');
        if (!b || !root.contains(b)) return;
        if (b.dataset.open) openTrainer(b.dataset.open);
        else { close(); list(); const f = root.querySelector('.trn-card'); if (f) f.focus(); }
    });

    // Links on other pages to one trainer: <a href="#trainers" data-trn-open="id">.
    document.addEventListener('click', e => {
        const a = e.target.closest('a[data-trn-open]');
        if (a) setTimeout(() => { open(); openTrainer(a.dataset.trnOpen); }, 60);
    });

    document.addEventListener('app-language-changed', () => {
        if (!built) return;
        if (current) openTrainer(current.def.id); else list();
    });

    function open() { if (!built) { built = true; list(); } }
    // Leaving the page pauses a trainer (its timer stops); coming back finds it as it was.
    function leave() { if (current && current.handle.pause) current.handle.pause(); }

    window.TRHub = { open, leave, openTrainer };
})();
