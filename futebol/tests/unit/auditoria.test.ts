import { describe, expect, it } from "vitest";
import { COMPETITION_CATALOG } from "@/config/competicoes";
import { assignLeagues, nameMatchScore, runCoverageAudit, type LeagueCandidate } from "@/ingestion/auditoria";
import { coverageLevel, emptyFeatures } from "@/ingestion/cobertura";
import { coverageJson, renderCoverageMarkdown } from "@/ingestion/relatorio-cobertura";
import {
  FD_COMPETITIONS,
  FD_SEASON_MATCHES,
  FD_STANDINGS,
  HL_DETAIL_7001,
  HL_DETAIL_7101,
  HL_DETAIL_7201,
  HL_EVENTS_7301,
  HL_LEAGUES_PT,
  HL_LINEUPS,
  HL_MATCHES_501,
  HL_MATCHES_502,
  HL_MATCHES_503,
  HL_STANDINGS_501,
  HL_TODAY_PT,
  fakeFetch,
} from "../fixtures/fornecedores";

const FD = "api.football-data.org/v4";
const HL = "soccer.highlightly.net";

const routes = {
  [`${FD}/competitions`]: { body: FD_COMPETITIONS, headers: { "x-requests-available-minute": "9", "x-requestcounter-reset": "60" } },
  [`${FD}/competitions/PPL/matches?season=2026`]: { body: FD_SEASON_MATCHES },
  [`${FD}/competitions/PPL/standings?season=2026`]: { body: FD_STANDINGS },
  [`${FD}/matches/1003`]: { body: FD_SEASON_MATCHES.matches[2] },
  [`${FD}/competitions/PPL/standings?season=2025`]: { status: 403, body: { message: "The resource you are looking for is restricted." } },
  [`${HL}/leagues?countryCode=PT&limit=100&offset=0`]: { body: HL_LEAGUES_PT },
  [`${HL}/matches?leagueId=501&limit=100&offset=0&season=2026`]: { body: HL_MATCHES_501 },
  [`${HL}/matches/7001`]: { body: HL_DETAIL_7001 },
  [`${HL}/lineups/7001`]: { body: HL_LINEUPS },
  [`${HL}/standings?leagueId=501&season=2026`]: { body: HL_STANDINGS_501 },
  [`${HL}/matches?leagueId=502&limit=100&offset=0&season=2026`]: { body: HL_MATCHES_502 },
  [`${HL}/matches/7101`]: { body: HL_DETAIL_7101 },
  [`${HL}/lineups/7101`]: { body: HL_LINEUPS },
  [`${HL}/standings?leagueId=502&season=2026`]: { body: { groups: [], league: { id: 502 } } },
  [`${HL}/matches?leagueId=503&limit=100&offset=0&season=2026`]: { body: HL_MATCHES_503 },
  [`${HL}/matches/7201`]: { body: HL_DETAIL_7201 },
  [`${HL}/matches?countryCode=PT&date=2026-12-20&limit=100&offset=0&timezone=Europe/Lisbon`]: { body: HL_TODAY_PT },
  [`${HL}/events/7301`]: { body: HL_EVENTS_7301 },
};

const now = new Date("2026-12-20T16:00:00Z");

describe("correspondência de nomes de ligas", () => {
  it("«Liga Portugal 2» não serve para a Liga Portugal", () => {
    expect(nameMatchScore("Liga Portugal 2", "liga portugal")).toBe(0);
    expect(nameMatchScore("Liga Portugal", "liga portugal")).toBe(100);
    expect(nameMatchScore("Liga Portugal Betclic", "liga portugal")).toBeGreaterThan(50);
    expect(nameMatchScore("Taça de Portugal", "taca de portugal")).toBe(100);
  });

  it("cada liga vai para uma só competição e as empatadas ficam como alternativas", () => {
    const leagues: LeagueCandidate[] = [
      { id: "1", name: "Liga Portugal", countryCode: "PT", seasons: [] },
      { id: "2", name: "Liga Portugal 2", countryCode: "PT", seasons: [] },
      { id: "3", name: "Campeonato de Portugal Série A", countryCode: "PT", seasons: [] },
      { id: "4", name: "Campeonato de Portugal Série B", countryCode: "PT", seasons: [] },
    ];
    const a = assignLeagues(COMPETITION_CATALOG.filter((c) => c.area === "PT"), leagues);
    const by = Object.fromEntries(a.map((x) => [x.slug, x]));
    expect(by["liga-portugal"]?.league.id).toBe("1");
    expect(by["liga-portugal-2"]?.league.id).toBe("2");
    expect(by["campeonato-de-portugal"]?.alternatives.map((l) => l.id)).toEqual(["4"]);
  });
});

describe("níveis de cobertura (secção 3.3)", () => {
  it("calcula A, B, C e D a partir do que existe", () => {
    const f = emptyFeatures();
    expect(coverageLevel(f, "league").level).toBeNull();
    f.calendario = { status: "sim", evidence: "" };
    f.resultados = { status: "com_atraso", evidence: "" };
    f.classificacao = { status: "sim", evidence: "" };
    expect(coverageLevel(f, "league").level).toBe("D");
    f.eventos = { status: "parcial", evidence: "" };
    expect(coverageLevel(f, "league").level).toBe("C");
    f.eventos = { status: "sim", evidence: "" };
    f.onzes = { status: "sim", evidence: "" };
    f.estatisticasEquipa = { status: "sim", evidence: "" };
    expect(coverageLevel(f, "league").level).toBe("B");
    f.estatisticasJogador = { status: "sim", evidence: "" };
    expect(coverageLevel(f, "league").level).toBe("A");
    f.classificacao = { status: "nao", evidence: "" };
    expect(coverageLevel(f, "league").level).toBe("D");
    expect(coverageLevel(f, "cup").level).toBe("A");
  });
});

describe("auditoria de cobertura com respostas simuladas", () => {
  it("sem chaves: não faz pedidos e marca tudo como por medir", async () => {
    const { fetch, calls } = fakeFetch({});
    const report = await runCoverageAudit({ now, fetch, sleep: async () => {} });
    expect(report.mode).toBe("sem_chaves");
    expect(calls).toHaveLength(0);
    expect(report.competitions.every((c) => c.level === null)).toBe(true);
    expect(renderCoverageMarkdown(report)).toContain("auditoria por executar");
  });

  it("com chaves: mede, verifica pressupostos e calcula níveis", async () => {
    const { fetch, misses } = fakeFetch(routes);
    const report = await runCoverageAudit({ now, footballDataKey: "fd", highlightlyKey: "hl", fdCodes: ["PPL"], fetch, sleep: async () => {} });
    expect(misses).toEqual([]);
    expect(report.mode).toBe("real");

    const fd = report.providers.find((p) => p.source === "football-data.org");
    expect(fd).toMatchObject({ status: "auditado", requests: 5 });
    const hl = report.providers.find((p) => p.source === "highlightly");
    expect(hl?.status).toBe("auditado");
    expect(hl?.planMessage).toContain("FREE tier");

    const liga = report.competitions.find((c) => c.slug === "liga-portugal");
    expect(liga?.sources.map((s) => s.source)).toEqual(["football-data.org", "highlightly"]);
    const fdLiga = liga?.sources[0];
    expect(fdLiga?.features.calendario.status).toBe("sim");
    expect(fdLiga?.features.aoVivo.status).toBe("com_atraso");
    expect(fdLiga?.features.eventos.status).toBe("nao");
    expect(liga?.combined.eventos.status).toBe("sim");
    expect(liga?.combined.onzes.status).toBe("sim");
    expect(liga?.combined.aoVivo.status).toBe("sim");
    expect(liga?.level).toBe("B");

    const taca = report.competitions.find((c) => c.slug === "taca-de-portugal");
    expect(taca?.sources[0]?.features.classificacao.status).toBe("nao");
    const findings = Object.fromEntries(report.findings.map((f) => [f.id, f.result]));
    expect(findings).toMatchObject({
      "fd-forma-ordem": "confirmado",
      "fd-epocas-anteriores": "refutado",
      "fd-cabecalhos-quota": "confirmado",
      "hl-autogolo-equipa": "confirmado",
      "hl-penaltis-current": "refutado",
      "hl-onzes-depois": "confirmado",
      "hl-plano-escondidos": "confirmado",
      "hl-ao-vivo-hoje": "confirmado",
    });
    expect(report.unmatched.map((u) => u.name)).toEqual(expect.arrayContaining(["Liga Inventada", "Campeonato Distrital Fictício"]));

    const md = renderCoverageMarkdown(report);
    expect(md).toContain("B – Padrão");
    expect(md).toContain("Verificação dos pressupostos");
    const json = coverageJson(report);
    expect(json.competitions.find((c) => c.slug === "liga-portugal")?.sources).toEqual([
      { source: "football-data.org", id: "9001", name: "Primeira Liga", season: "2026/27" },
      { source: "highlightly", id: "501", name: "Liga Portugal", season: "2026" },
    ]);
  });

  it("respeita o teto de pedidos da Highlightly", async () => {
    const { fetch, calls } = fakeFetch(routes);
    const report = await runCoverageAudit({ now, highlightlyKey: "hl", maxRequests: { highlightly: 3 }, fetch, sleep: async () => {} });
    expect(calls.filter((c) => c.startsWith(HL)).length).toBeLessThanOrEqual(3);
    expect(report.providers.find((p) => p.source === "highlightly")?.requests).toBeLessThanOrEqual(3);
  });

  it("reaproveita respostas da cache sem gastar pedidos", async () => {
    const store = new Map<string, unknown>();
    const cache = {
      get: async (s: string, k: string) => store.get(`${s}|${k}`),
      put: async (s: string, k: string, v: unknown) => void store.set(`${s}|${k}`, v),
    };
    const first = fakeFetch(routes);
    await runCoverageAudit({ now, footballDataKey: "fd", fdCodes: ["PPL"], fetch: first.fetch, cache, sleep: async () => {} });
    const second = fakeFetch(routes);
    const report = await runCoverageAudit({ now, footballDataKey: "fd", fdCodes: ["PPL"], fetch: second.fetch, cache, sleep: async () => {} });
    // Só o pedido que falhou (403) não fica em cache.
    expect(second.calls).toEqual([`${FD}/competitions/PPL/standings?season=2025`]);
    expect(report.providers[0]?.cached).toBe(4);
  });
});
