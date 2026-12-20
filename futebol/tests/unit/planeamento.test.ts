import { describe, expect, it } from "vitest";
import { COMPETITION_CATALOG } from "@/config/competicoes";
import { INGESTION_CONFIG } from "@/config/ingestao";
import type { ContextMatch, IngestContext, SourceObservation } from "@/ingestion/armazem";
import { FD, HL, hlLiveIntervalMinutes, plan, statusRank, type PlanInput, type Task } from "@/ingestion/planeamento";

// Sábado, 19/12/2026. Em dezembro, Lisboa está em UTC+0.
const KICKOFF = "2026-12-19T20:30:00.000Z";
const at = (minutesAfterKickoff: number) => new Date(Date.parse(KICKOFF) + minutesAfterKickoff * 60_000);

const LIGA = {
  slug: "liga-portugal",
  type: "league",
  minors: false,
  currentSeason: "2026/27",
  sources: [
    { source: FD, role: "primary" as const, externalId: "2017", seasonParam: null },
    { source: HL, role: "secondary" as const, externalId: "501", seasonParam: "2026" },
  ],
};

/** Tudo o que é periódico acabou de correr: só aparece o que o cenário provoca. */
function freshRuns(now: Date): Record<string, string> {
  const t = new Date(now.getTime() - 60_000).toISOString();
  return {
    catalogo: t,
    manutencao: t,
    [`descobrir:${FD}`]: t,
    [`descobrir:${HL}`]: t,
    "epoca:liga-portugal": t,
    "calendario:liga-portugal": t,
    "classificacao:liga-portugal": t,
    [`hl-dia:liga-portugal:${now.toISOString().slice(0, 10)}`]: t,
  };
}

function obs(source: string, partial: Partial<SourceObservation> = {}): SourceObservation {
  return {
    source,
    externalId: source === FD ? "1003" : "7001",
    status: "scheduled",
    fetchedAt: at(-120).toISOString(),
    statusChangedAt: null,
    homeScore: null,
    awayScore: null,
    detailFetchedAt: null,
    detailGoals: null,
    detailFinal: false,
    lineupsFetchedAt: null,
    lineupsConfirmed: false,
    ...partial,
  };
}

function match(partial: Partial<ContextMatch> = {}): ContextMatch {
  return {
    id: "m1",
    slug: "ventania-ac-serra-2026-12-19",
    competitionSlug: "liga-portugal",
    kickoff: KICKOFF,
    status: "scheduled",
    homeScore: null,
    awayScore: null,
    fetchedAt: null,
    statusChangedAt: null,
    sources: [obs(FD), obs(HL)],
    ...partial,
  };
}

function input(now: Date, partial: Partial<IngestContext> = {}, extra: Partial<PlanInput> = {}): PlanInput {
  return {
    now,
    ctx: { now: now.toISOString(), competitions: [LIGA], matches: [], lastRuns: freshRuns(now), lastErrors: {}, quota: {}, ...partial },
    catalog: COMPETITION_CATALOG,
    available: { [FD]: true, [HL]: true },
    hlRemaining: 80,
    config: INGESTION_CONFIG,
    ...extra,
  };
}

const ids = (tasks: Task[]) => tasks.map((t) => t.id);

describe("planeamento: base de dados vazia", () => {
  it("primeiro o catálogo e a limpeza; depois descobre as competições nos fornecedores", () => {
    const now = at(-300);
    const tasks = plan(input(now, { competitions: [], lastRuns: {} }));
    expect(ids(tasks)).toEqual(["catalogo", "manutencao", `descobrir:${FD}`, `descobrir:${HL}`]);
    const hl = tasks.find((t) => t.id === `descobrir:${HL}`);
    expect(hl).toMatchObject({ kind: "discover", slugs: ["liga-portugal"], countryCodes: ["PT"] });
  });

  it("sem chaves não pede nada aos fornecedores", () => {
    const tasks = plan(input(at(-300), { competitions: [], lastRuns: {} }, { available: {} }));
    expect(tasks.every((t) => t.source === null)).toBe(true);
  });

  it("com tudo em dia e sem jogos, não há trabalho", () => {
    expect(plan(input(at(-300)))).toEqual([]);
  });

  it("uma tarefa que falhou há pouco não se repete a cada minuto", () => {
    const now = at(-300);
    const runs = freshRuns(now);
    delete runs["epoca:liga-portugal"];
    const failedRecently = plan(input(now, { lastRuns: runs, lastErrors: { "epoca:liga-portugal": at(-310).toISOString() } }));
    expect(ids(failedRecently)).toEqual([]);
    const failedLongAgo = plan(input(now, { lastRuns: runs, lastErrors: { "epoca:liga-portugal": at(-400).toISOString() } }));
    expect(ids(failedLongAgo)).toEqual(["epoca:liga-portugal"]);
  });
});

describe("planeamento: calendário e época", () => {
  it("a época inteira uma vez por semana (e conta como calendário); o calendário a cada 6 h", () => {
    const now = at(-300);
    const runs = freshRuns(now);
    delete runs["epoca:liga-portugal"];
    const season = plan(input(now, { lastRuns: runs }));
    expect(season).toHaveLength(1);
    expect(season[0]).toMatchObject({ kind: "season", source: FD, alsoCompletes: ["calendario:liga-portugal"] });

    const runs2 = freshRuns(now);
    runs2["calendario:liga-portugal"] = new Date(now.getTime() - 7 * 3_600_000).toISOString();
    const fixtures = plan(input(now, { lastRuns: runs2 }));
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0]).toMatchObject({ kind: "fixtures", dateFrom: "2026-12-18", dateTo: "2026-12-27" });
  });

  it("os jogos de hoje ligam-se à Highlightly uma vez por dia", () => {
    const now = at(-300);
    const runs = freshRuns(now);
    delete runs["hl-dia:liga-portugal:2026-12-19"];
    const unlinked = match({ sources: [obs(FD)] });
    expect(ids(plan(input(now, { lastRuns: runs, matches: [unlinked] })))).toEqual(["hl-dia:liga-portugal:2026-12-19"]);
    // Já correu hoje: não repete, mesmo que um jogo continue por ligar.
    expect(ids(plan(input(now, { matches: [unlinked] })))).toEqual([]);
  });
});

describe("planeamento: ao vivo", () => {
  it("sem jogos a decorrer não há leituras ao vivo", () => {
    const tasks = plan(input(at(-60), { matches: [match()] }), "poll");
    expect(tasks).toEqual([]);
  });

  it("com um jogo a decorrer: um pedido à football-data.org para o dia e uma leitura da liga na Highlightly", () => {
    const now = at(15);
    const live = match({ status: "first_half", sources: [obs(FD, { status: "first_half", fetchedAt: at(14).toISOString() }), obs(HL, { status: "first_half", fetchedAt: at(10).toISOString() })] });
    const tasks = plan(input(now, { matches: [live] }), "poll");
    expect(tasks.map((t) => [t.id, t.priority])).toEqual([
      [`ao-vivo:${FD}:2026-12-19`, "live"],
      [`ao-vivo:${HL}:liga-portugal:2026-12-19`, "live"],
    ]);
    expect(tasks[0]).toMatchObject({ kind: "day", competitions: [{ slug: "liga-portugal", externalId: "2017" }] });
  });

  it("o ritmo da Highlightly ao vivo segue a quota que sobra", () => {
    const now = at(10);
    const live = match({ status: "first_half" });
    // 80 pedidos: reserva onzes (1), detalhe final (1) e golos (3); 75 para 105 min de jogo → a cada 2 min.
    expect(hlLiveIntervalMinutes(input(now, { matches: [live] }, { hlRemaining: 80 }))).toBe(2);
    // 10 pedidos: 5 livres para 105 min → a cada 21 min.
    expect(hlLiveIntervalMinutes(input(now, { matches: [live] }, { hlRemaining: 10 }))).toBe(21);
    // Sem quota livre: o máximo (30 min).
    expect(hlLiveIntervalMinutes(input(now, { matches: [live] }, { hlRemaining: 3 }))).toBe(30);

    const readRecently = match({ status: "first_half", sources: [obs(FD, { status: "first_half" }), obs(HL, { status: "first_half", fetchedAt: at(1).toISOString() })] });
    const tasks = plan(input(now, { matches: [readRecently] }, { hlRemaining: 10 }), "poll");
    expect(ids(tasks)).toEqual([`ao-vivo:${FD}:2026-12-19`]);
  });

  it("um jogo que terminou para uma fonte continua a ler-se na outra até ela também o dar por terminado", () => {
    const now = at(112);
    const m = match({ status: "finished", sources: [obs(FD, { status: "second_half" }), obs(HL, { status: "finished", fetchedAt: at(111).toISOString() })] });
    expect(ids(plan(input(now, { matches: [m] }), "poll"))).toEqual([`ao-vivo:${FD}:2026-12-19`]);
  });
});

describe("planeamento: eventos, onzes e detalhe final (Highlightly)", () => {
  it("um golo novo pede os eventos, no máximo uma vez a cada 5 min por jogo", () => {
    const now = at(30);
    const scored = (detailFetchedAt: string | null) =>
      match({ status: "first_half", sources: [obs(FD, { status: "first_half" }), obs(HL, { status: "first_half", homeScore: 1, awayScore: 0, detailGoals: 0, detailFetchedAt, lineupsConfirmed: true })] });
    const tasks = plan(input(now, { matches: [scored(null)] }), "rest");
    expect(tasks.map((t) => [t.id, t.priority])).toEqual([["golo:ventania-ac-serra-2026-12-19", "live"]]);
    expect(plan(input(now, { matches: [scored(at(28).toISOString())] }), "rest")).toEqual([]);
  });

  it("o detalhe final pede-se uma vez, com os onzes se ainda faltarem", () => {
    const now = at(110);
    const ended = (partial: Partial<SourceObservation>) =>
      match({ status: "finished", sources: [obs(FD, { status: "finished" }), obs(HL, { status: "finished", homeScore: 2, awayScore: 1, detailGoals: 2, ...partial })] });
    const first = plan(input(now, { matches: [ended({})] }), "rest");
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ id: "detalhe-final:ventania-ac-serra-2026-12-19", priority: "post_match", lineups: true, cost: 2 });
    expect(plan(input(now, { matches: [ended({ detailFinal: true, detailGoals: 3, detailFetchedAt: at(109).toISOString() })] }), "rest")).toEqual([]);
  });

  it("eventos finais incompletos: uma só nova tentativa 1 h depois do fim", () => {
    // A fonte principal acabou de ser relida (sem verificação pendente): só interessa a Highlightly.
    const incomplete = (detailFetchedAt: string) =>
      match({ status: "finished", sources: [obs(FD, { status: "finished", fetchedAt: at(1440).toISOString() }), obs(HL, { status: "finished", homeScore: 2, awayScore: 1, detailGoals: 2, detailFinal: true, detailFetchedAt, lineupsConfirmed: true })] });
    expect(plan(input(at(150), { matches: [incomplete(at(110).toISOString())] }), "rest")).toEqual([]);
    expect(ids(plan(input(at(176), { matches: [incomplete(at(110).toISOString())] }), "rest"))).toEqual(["detalhe-revisto:ventania-ac-serra-2026-12-19"]);
    expect(plan(input(at(200), { matches: [incomplete(at(177).toISOString())] }), "rest")).toEqual([]);
  });

  it("onzes: primeira tentativa 30 min antes do início, nova tentativa a cada 15 min até ficarem confirmados", () => {
    expect(plan(input(at(-45), { matches: [match()] }), "rest")).toEqual([]);
    const tasks = plan(input(at(-25), { matches: [match()] }), "rest");
    expect(tasks.map((t) => [t.id, t.priority])).toEqual([["onzes:ventania-ac-serra-2026-12-19", "lineups"]]);
    const tried = match({ sources: [obs(FD), obs(HL, { lineupsFetchedAt: at(-25).toISOString() })] });
    expect(plan(input(at(-15), { matches: [tried] }), "rest")).toEqual([]);
    expect(ids(plan(input(at(-10), { matches: [tried] }), "rest"))).toEqual(["onzes:ventania-ac-serra-2026-12-19"]);
    const confirmed = match({ sources: [obs(FD), obs(HL, { lineupsFetchedAt: at(-25).toISOString(), lineupsConfirmed: true })] });
    expect(plan(input(at(-5), { matches: [confirmed] }), "rest")).toEqual([]);
  });

  it("competições de formação: sem eventos nem onzes (secção 11)", () => {
    const juniores = { ...LIGA, slug: "juniores-sub19", minors: true };
    const m = match({ competitionSlug: "juniores-sub19" });
    const tasks = plan(input(at(-25), { competitions: [LIGA, juniores], matches: [m], lastRuns: { ...freshRuns(at(-25)), "epoca:juniores-sub19": at(-26).toISOString(), "calendario:juniores-sub19": at(-26).toISOString(), "classificacao:juniores-sub19": at(-26).toISOString() } }, { config: { ...INGESTION_CONFIG, highlightly: ["liga-portugal", "juniores-sub19"] } }), "rest");
    expect(tasks).toEqual([]);
  });
});

describe("planeamento: classificação e verificação", () => {
  it("a classificação pede-se quando a fonte principal dá um jogo por terminado e outra vez 1 h depois", () => {
    const ended = match({ status: "finished", sources: [obs(FD, { status: "finished", statusChangedAt: at(112).toISOString(), fetchedAt: at(112).toISOString() }), obs(HL, { status: "finished", detailFinal: true, detailGoals: 0 })] });
    const runs = (standingsAt: Date) => ({ ...freshRuns(at(113)), "classificacao:liga-portugal": standingsAt.toISOString() });
    const standings = (tasks: Task[]) => ids(tasks).filter((id) => id.startsWith("classificacao"));
    expect(standings(plan(input(at(113), { matches: [ended], lastRuns: runs(at(100)) }), "rest"))).toEqual(["classificacao:liga-portugal"]);
    expect(standings(plan(input(at(120), { matches: [ended], lastRuns: runs(at(113)) }), "rest"))).toEqual([]);
    expect(standings(plan(input(at(173), { matches: [ended], lastRuns: runs(at(113)) }), "rest"))).toEqual(["classificacao:liga-portugal"]);
    expect(standings(plan(input(at(180), { matches: [ended], lastRuns: runs(at(173)) }), "rest"))).toEqual([]);
  });

  it("o resultado final verifica-se 1 h e 24 h depois do fim, se ainda não foi relido", () => {
    const ended = (fetchedAt: Date) =>
      match({ status: "finished", sources: [obs(FD, { status: "finished", fetchedAt: fetchedAt.toISOString(), statusChangedAt: at(112).toISOString() }), obs(HL, { status: "finished", detailFinal: true, detailGoals: 0 })] });
    const lastRuns = (now: Date) => ({ ...freshRuns(now), "classificacao:liga-portugal": now.toISOString() });
    expect(ids(plan(input(at(170), { matches: [ended(at(112))], lastRuns: lastRuns(at(170)) }), "rest"))).toEqual([]);
    const oneHour = plan(input(at(176), { matches: [ended(at(112))], lastRuns: lastRuns(at(176)) }), "rest");
    expect(oneHour.map((t) => [t.id, t.priority])).toEqual([[`verificar:${FD}:2026-12-19`, "post_match"]]);
    expect(ids(plan(input(at(300), { matches: [ended(at(176))], lastRuns: lastRuns(at(300)) }), "rest"))).toEqual([]);
    expect(ids(plan(input(at(1556), { matches: [ended(at(176))], lastRuns: lastRuns(at(1556)) }), "rest"))).toEqual([`verificar:${FD}:2026-12-19`]);
  });
});

describe("planeamento: ordem", () => {
  it("o que não custa pedidos primeiro, depois ao vivo, onzes, pós-jogo, classificação, calendário e fundo", () => {
    const now = at(15);
    const runs = freshRuns(now);
    delete runs.catalogo;
    delete runs["epoca:liga-portugal"];
    runs["classificacao:liga-portugal"] = at(-2000).toISOString();
    const live = match({ status: "first_half", sources: [obs(FD, { status: "first_half" }), obs(HL, { status: "first_half", homeScore: 1, awayScore: 0, detailGoals: 0 })] });
    const tasks = plan(input(now, { matches: [live], lastRuns: runs }));
    expect(tasks.map((t) => t.priority)).toEqual(["background", "live", "live", "live", "standings", "background"]);
    expect(tasks[0]!.id).toBe("catalogo");
  });

  it("o estado tem a mesma ordem que a função SQL status_rank", () => {
    expect(["scheduled", "postponed", "first_half", "half_time", "second_half", "break", "extra_time", "penalties", "abandoned", "finished"].map(statusRank)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
