/* CubingHQ — the Trainers page in Polish (polski).
   The texts of the trainers (tr-*.js), one block per file, in the tone of
   i18n-pl.js (ty, informal). tr-core.js loads this file only for people who
   choose Polish. A key missing here falls back to English; the files still
   to translate are listed in scripts/test_trainers_i18n.js. */
(function (root) {
    'use strict';
    const TR = root.TR || (typeof require === 'function' ? require('./tr-core.js') : null);
    if (!TR) return;

    // tr-core.js
    TR.text({ pl: {
        'tr.mean': 'Średnia', 'tr.best': 'Najlepszy', 'tr.ao5': 'ao5', 'tr.ao12': 'ao12', 'tr.ao100': 'ao100',
    } });

    // tr-hub.js
    TR.text({ pl: {
        'hub.kicker': 'Trening · 3x3 i nie tylko',
        'hub.headA': 'Trenuj', 'hub.headB': 'mądrzej',
        'hub.lede': 'Małe trenery, każdy do jednej umiejętności: algorytmy, inspekcja, rozpoznawanie, wykonanie, układanie bez patrzenia. Wszystko zostaje w tej przeglądarce, a postęp przypadków jest wspólny ze stroną Algorytmy.',
        'hub.back': 'Wszystkie trenery', 'hub.last': 'Kontynuuj: {name}',
        'cat.algs': 'Algorytmy', 'cat.inspection': 'Inspekcja', 'cat.vision': 'Rozpoznawanie i look-ahead',
        'cat.execution': 'Wykonanie', 'cat.bld': 'Bez patrzenia', 'cat.fmc': 'Najmniej ruchów',
        'cat.evo': 'Twoje postępy', 'cat.comp': 'Zawody', 'cat.social': 'Ligi i kluby',
    } });

    // The cards of the list: the name and description of every trainer.
    TR.text({ pl: {
        'track.title': 'Śledź element', 'track.desc': 'Podświetla się naklejka i dostajesz kilka ruchów: gdzie ona wyląduje?',
        'color.title': 'Jaki kolor jest ukryty?', 'color.desc': 'Widzisz dwa kolory narożnika albo dwa środki: podaj trzeci.',
        'eo.title': 'Orientacja krawędzi', 'eo.desc': 'Policz złe krawędzie w scramble\'u albo zapisz jak najwięcej EO na czas.',
        'bld.recTitle': 'Litery do układania bez patrzenia', 'bld.recDesc': 'Widzisz element: wpisz literę jego górnej naklejki w swoim schemacie.',
        'bld.exeTitle': 'Wykonanie bez patrzenia', 'bld.exeDesc': 'Wykonuj pary liter od ułożonej kostki, jedną parę albo całe memo, na czas.',
        'fol.title': 'Podążaj za ruchami', 'fol.desc': 'Wykonuj serię triggerów w trakcie czytania, a ruchy podświetlają się w twoim tempie.',
        'alg.title': 'Zestawy algorytmów', 'alg.desc': 'Ucz się, ćwicz, rozpoznawaj i przewiduj OLL, PLL, COLL, ZBLL oraz zestawy 2x2. Postęp jest wspólny ze stroną Algorytmy.',
        'mm.title': 'Pamięć mięśniowa', 'mm.desc': 'Zobacz przypadek i zrób go na swojej kostce. Liczy się jako opanowany dopiero wtedy, gdy twoje ręce zrobią go szybko i czysto kilka razy z rzędu. Bez wybierania notacji.',
        'path.title': 'Kurs algorytmów', 'path.desc': 'Ucz się PLL, OLL, COLL i ZBLL w krótkich lekcjach, z seriami, sercami i celem dnia. Działa ze smart kostką Bluetooth.',
        'ta.title': 'Wyścig z czasem', 'ta.desc': 'Kilka przypadków pod rząd na jednym timerze. Cel czasowy na każdy z nich podświetla ten, na który przyszła już pora.',
        'cx.title': 'Krzyż w inspekcji', 'cx.desc': 'Scramble, w których najkrótszy krzyż ma dokładnie tyle ruchów, ile wybierzesz: zaplanuj go, zrób i sprawdź.',
        'xc.title': 'Xcross w inspekcji', 'xc.desc': 'Krzyż i pierwsza para w jednym planie. Scramble od 3 do 8 ruchów, sprawdzane przez solver.',
        'met.title': 'Metronom look-ahead', 'met.desc': 'Jeden ruch na uderzenie, bez zatrzymywania się. Utrzymaj rytm przez całe F2L, a tempo będzie powoli rosło.',
        'day.title': 'Dzień zawodów', 'day.desc': 'Twoje grupy, plan dnia, zadania w obsłudze i lista rzeczy do spakowania, zapisane w telefonie.',
        'pod.title': 'Prognoza podium', 'pod.desc': 'Twoja średnia na tle wszystkich zapisanych: jakiego miejsca się spodziewać.',
        'lg.title': 'Ligi tygodniowe', 'lg.desc': 'Pięć scrambli, takich samych dla wszystkich, i pięć lig. Najlepsi awansują, ostatni spadają.',
        'cl.title': 'Kluby', 'cl.desc': 'Twoja szkoła, miasto albo znajomi przeciwko innym. Liczą się średnie ligowe wszystkich członków.',
    } });

    // tr-evo.js
    TR.text({ pl: {
        'evo.week.title': 'Diagnoza tygodnia', 'evo.week.desc': 'Twoje ostatnie siedem dni, najsłabsza faza i co z nią ćwiczyć.',
        'evo.plan.title': 'Dzisiejszy trening', 'evo.plan.desc': '15, 30 lub 60 minut, ułożone na podstawie twoich czasów i celu.',
        'evo.goal.title': 'Kiedy to osiągnę?', 'evo.goal.desc': 'Wybierz średnią i zobacz, kiedy ją osiągniesz w swoim tempie.',
        'evo.cross': 'Krzyż', 'evo.f2l': 'F2L', 'evo.oll': 'OLL', 'evo.pll': 'PLL',
        'evo.none': 'Brak ułożeń 3x3 z ostatnich siedmiu dni. Zrób kilka na timerze i wróć tutaj.', 'evo.timer': 'Otwórz timer',
        'evo.solves': 'Ułożenia', 'evo.avg': 'Średnia', 'evo.best': 'Najlepszy', 'evo.vs': '{d} s względem zeszłego tygodnia', 'evo.vsN': '{d} względem zeszłego tygodnia', 'evo.dnf': 'DNF',
        'evo.phases': 'Na co idzie twój czas', 'evo.phasesN': 'Średnia z ułożeń z fazami ({n}). Kreska to typowy udział fazy przy twojej średniej.', 'evo.weak': 'Najsłabsza faza: {p}', 'evo.weakTxt': 'Zajmuje {a} s z twoich {b} s: około {x} s więcej niż zwykle na twoim poziomie.', 'evo.even': 'Żadna faza się nie wyróżnia: twój czas jest dobrze rozłożony.',
        'evo.nophases': 'Aby poznać swoją najsłabszą fazę, włącz „Fazy” na timerze (Spacja na końcu każdej fazy) albo użyj smart kostki. Masz {n} z 5 potrzebnych ułożeń.',
        'evo.do': 'Ćwicz to', 'evo.slow': 'Twoje najwolniejsze przypadki', 'evo.spread': 'Twoje czasy bardzo się wahają ({x}%). Teraz więcej dadzą ci wolne, równe ułożenia niż szybkie.',
        'evo.min': '{n} min', 'evo.blocks.warm': 'Rozgrzewka bez patrzenia na czas, ułożenia: {n}', 'evo.blocks.algs': 'Algorytmy w palcach', 'evo.blocks.look': 'F2L w rytmie metronomu', 'evo.blocks.solve': 'Ułożenia na czas, jak do średniej: {n}',
        'evo.blocks.cross': 'Zaplanuj cały krzyż w inspekcji', 'evo.blocks.xcross': 'Krzyż i pierwsza para w inspekcji', 'evo.blocks.f2l': 'Przypadki F2L: te, które znasz najsłabiej', 'evo.blocks.oll': 'OLL w palcach', 'evo.blocks.pll': 'PLL w palcach',
        'evo.open': 'Otwórz', 'evo.done': 'Zrobione: {a} z {b} min', 'evo.all': 'Na dziś wszystko. Do jutra!', 'evo.why': 'Priorytet: {p}, twoja najsłabsza faza w tym tygodniu.', 'evo.why0': 'Nie ma jeszcze czasów faz, więc plan obejmuje wszystkiego po trochu.', 'evo.focusgoal': 'Cel: sub-{g}.',
        'evo.target': 'Średnia, którą chcę mieć (sekundy)', 'evo.g.need': 'Potrzebuję co najmniej 50 ułożeń w 10 różnych dniach, żeby zobaczyć, jak się poprawiasz. Do tej pory: ułożenia – {n}, dni – {d}.',
        'evo.g.there': 'Twoja średnia to już {a} s: wybierz trudniejszy cel.', 'evo.g.flat': 'Twoja średnia ostatnio nie spada, więc uczciwie nie da się podać daty. Zajrzyj do diagnozy tygodnia i spróbuj ponownie za kilka tygodni.', 'evo.g.idle': 'Brak ułożeń z ostatnich czterech tygodni: bez treningu nie ma daty.',
        'evo.g.far': 'W tym tempie zajmie to ponad trzy lata. Cel pośredni: sub-{m}.', 'evo.g.date': 'W tym tempie osiągniesz sub-{g}: {d}.', 'evo.g.range': 'Najbardziej prawdopodobny okres: {a} – {b}. Brakujące ułożenia: {n}, po {r} dziennie.', 'evo.g.range2': 'Brakujące ułożenia: {n}, po {r} dziennie.', 'evo.g.now': 'Teraz: {a} s', 'evo.g.goal': 'Cel: {g} s', 'evo.g.chart': 'Średnia z każdego dnia i dokąd zmierza linia', 'evo.g.table': 'Zobacz liczby', 'evo.g.day': 'Dzień',
    } });
})(typeof window !== 'undefined' ? window : globalThis);
