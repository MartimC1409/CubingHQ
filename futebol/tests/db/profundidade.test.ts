import type pg from "pg";
import { describe, expect, it } from "vitest";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import type { IngestPlayerStats, IngestTeamStats } from "@/providers/types";
import { actAs, actAsAdmin, expectFailure, inTx } from "./ajuda";
import { HL, call, repository, seed } from "./semente";

/**
 * Fase 3 em modo real: estatísticas de jogo gravadas pela função do worker (ingest_match_stats)
 * e lidas pelas funções api_* com o papel «anon», através do repositório da app.
 * O jogo 7001 da Highlightly é o Ventania 2-1 AC Serra de 19/12 (ver semente.ts).
 */

const NOW = "2026-12-20T12:00:00.000Z";
const MATCH = "ventania-ac-serra-2026-12-19";

const ref = (id: number) => ({ source: "highlightly" as const, id: String(id) });

function players(withRatings: boolean): IngestPlayerStats[] {
  const rating = (v: number) => (withRatings ? v : null);
  return [
    {
      player: { ref: ref(100), name: "Guarda Inventado" },
      side: "home",
      rating: rating(6.9),
      stats: { minutes: 90, saves: 3, goals_conceded: 1, passes_total: 30, passes_accurate: 24 },
    },
    {
      player: { ref: ref(101), name: "Rui Inventado" },
      side: "home",
      rating: rating(7.34),
      stats: {
        minutes: 90,
        goals: 1,
        assists: 0,
        shots_total: 3,
        shots_on_target: 2,
        passes_total: 20,
        passes_accurate: 15,
        tackles: 1,
        duels_won: 4,
        duels_total: 7,
        // Desconhecido: não se grava (nunca vira 0).
        key_passes: null,
      },
    },
    {
      player: { ref: ref(102), name: "Defesa A" },
      side: "home",
      rating: rating(6.5),
      stats: { minutes: 90, goals: 0, assists: 0, passes_total: 40, passes_accurate: 36, tackles: 3, duels_won: 5, interceptions: 2 },
    },
    {
      player: { ref: ref(200), name: "Guarda Visitante" },
      side: "away",
      rating: rating(6.1),
      // Minutos fora do intervalo possível: desconhecidos.
      stats: { minutes: 200, saves: 2, goals_conceded: 2 },
    },
  ];
}

const TEAM_STATS: IngestTeamStats[] = [
  { side: "home", period: "total", stats: { possession: 55, shots_total: 12, corners: null }, unmapped: {} },
  { side: "away", period: "total", stats: { possession: 45, shots_total: 7 }, unmapped: {} },
];

async function ingestStats(c: pg.PoolClient, detail: { teamStats: IngestTeamStats[] | null; playerStats: IngestPlayerStats[] | null }, external = "7001") {
  await actAs(c, "service_role");
  const result = await call(c, "select public.ingest_match_stats($1, $2, $3::jsonb, $4::timestamptz) as r", [HL, external, JSON.stringify(detail), "2026-12-20T10:20:00Z"]);
  await actAsAdmin(c);
  return result as Record<string, unknown>;
}

describe("Fase 3 em modo real: estatísticas de jogo", () => {
  it("grava só números, guarda o rating da fonte identificado e substitui o que a fonte deixou de dar", async () => {
    await inTx(async (c) => {
      await seed(c);
      expect(await ingestStats(c, { teamStats: TEAM_STATS, playerStats: players(true) })).toMatchObject({ teams: 2, players: 4 });

      const rows = (
        await c.query(
          "select player_name, minutes, rating::float as rating, rating_kind, stats from public.player_match_stats order by player_name",
        )
      ).rows;
      const rui = rows.find((r) => r.player_name === "Rui Inventado");
      expect(rui).toMatchObject({ minutes: 90, rating: 7.3, rating_kind: "fornecedor" });
      expect(rui.stats).not.toHaveProperty("key_passes");
      expect(rui.stats).not.toHaveProperty("minutes");
      expect(rows.find((r) => r.player_name === "Guarda Visitante")?.minutes).toBeNull();
      const home = (await c.query("select stats from public.team_match_stats where side = 'home' and period = 'total'")).rows[0];
      expect(home.stats).toEqual({ possession: 55, shots_total: 12 });

      // A fonte volta a mandar o jogo com menos jogadores: fica só o que ela dá agora.
      await ingestStats(c, { teamStats: null, playerStats: players(true).slice(0, 2) });
      expect(Number((await c.query("select count(*) from public.player_match_stats")).rows[0].count)).toBe(2);
      // As estatísticas de equipa não vieram nesta resposta: ficam como estavam.
      expect(Number((await c.query("select count(*) from public.team_match_stats")).rows[0].count)).toBe(2);

      expect(await ingestStats(c, { teamStats: TEAM_STATS, playerStats: null }, "9999")).toEqual({ skipped: "jogo desconhecido" });

      await actAs(c, "anon");
      expect(await expectFailure(c, "select public.ingest_match_stats('highlightly', '7001', '{}'::jsonb)")).toMatch(/permission denied/);
    });
  });

  it("página do jogo: jogadores com o rating da fonte, o mesmo rating no onze e o jogador do jogo", async () => {
    await inTx(async (c) => {
      await seed(c);
      await ingestStats(c, { teamStats: TEAM_STATS, playerStats: players(true) });
      await actAs(c, "anon");
      const page = await repository(c, NOW).matchPage(MATCH);
      const { detail } = page!;
      expect(detail.players?.map((p) => [p.player.name, p.side, p.position, p.rating?.value, p.rating?.kind])).toEqual([
        ["Guarda Inventado", "home", "G", 6.9, "fornecedor"],
        ["Defesa A", "home", "D", 6.5, "fornecedor"],
        ["Rui Inventado", "home", "A", 7.3, "fornecedor"],
        ["Guarda Visitante", "away", "G", 6.1, "fornecedor"],
      ]);
      expect(detail.players?.[0]?.rating?.source).toBe("highlightly");
      const rui = detail.lineups![0]!.starters.find((p) => p.player.name === "Rui Inventado")!;
      expect(rui.rating?.value).toBe(7.3);
      // Quem não tem estatísticas no jogo não tem rating no onze.
      expect(detail.lineups![0]!.starters.find((p) => p.player.name === "Médio A")!.rating).toBeNull();
      expect(detail.bestPlayer?.player.name).toBe("Rui Inventado");
      expect(detail.stats?.[0]?.home).toEqual({ possession: 55, shots_total: 12 });
    });
  });

  it("sem rating da fonte, a app calcula o nosso (identificado com a versão) e nunca mistura", async () => {
    await inTx(async (c) => {
      await seed(c);
      await ingestStats(c, { teamStats: null, playerStats: players(false) });
      await actAs(c, "anon");
      const { detail } = (await repository(c, NOW).matchPage(MATCH))!;
      const kinds = new Set(detail.players!.map((p) => p.rating?.kind ?? null));
      expect(kinds.has("fornecedor")).toBe(false);
      const rui = detail.players!.find((p) => p.player.name === "Rui Inventado")!;
      expect(rui.rating).toMatchObject({ kind: "proprio", formulaVersion: "1" });
      // Guarda-redes visitante sem minutos conhecidos: «–», nunca um número inventado.
      expect(detail.players!.find((p) => p.player.name === "Guarda Visitante")!.rating).toBeNull();
    });
  });

  it("página do jogador: identidade, jogos e época; ficha escondida ou da comunidade não tem página", async () => {
    await inTx(async (c) => {
      await seed(c);
      await ingestStats(c, { teamStats: TEAM_STATS, playerStats: players(true) });
      await actAs(c, "anon");
      const repo = repository(c, NOW);
      const page = await repo.playerPage("rui-inventado");
      expect(page).not.toBeNull();
      expect(page!.player).toMatchObject({ name: "Rui Inventado", photoUrl: null, birthDate: null });
      expect(page!.team?.shortName).toBe("Ventania");
      expect(page!.number).toBe(7);
      expect(page!.appearances.map((a) => [a.match.slug, a.side, a.started, a.position, a.opponent.shortName, a.rating?.value])).toEqual([
        [MATCH, "home", true, "A", "AC Serra", 7.3],
      ]);
      const [season] = page!.seasons;
      expect(season?.line.competition.slug).toBe("liga-teste");
      expect(season?.line.summary).toMatchObject({ appearances: 1, minutes: 90, starts: 1 });
      expect(season?.line.summary.totals.goals).toBe(1);
      // 90 minutos não chegam para os percentis: a página explica porquê em vez de desenhar.
      expect(season?.characteristics).toMatchObject({ status: "indisponivel", reason: "minutos" });

      const hits = await repo.search("Rui Inventado");
      expect(hits.find((h) => h.type === "player")).toMatchObject({ href: "/jogador/rui-inventado", detail: "Ventania" });

      await actAsAdmin(c);
      await c.query("update public.players set hidden = true where slug = 'rui-inventado'");
      await c.query("update public.players set community_created = true where slug = 'defesa-a'");
      await actAs(c, "anon");
      expect(await repo.playerPage("rui-inventado")).toBeNull();
      expect(await repo.playerPage("defesa-a")).toBeNull();
      // Ficha escondida: sai também da tabela de jogadores do jogo e dos dados da época.
      const { detail } = (await repo.matchPage(MATCH))!;
      expect(detail.players?.map((p) => p.player.name)).not.toContain("Rui Inventado");
      const season2 = (await new PgRpcClient(c).call("api_season_data", { p_competition_slug: "liga-teste", p_season_label: null })) as { players: { name: string }[] };
      expect(season2.players.map((p) => p.name)).not.toContain("Rui Inventado");
    });
  });

  it("jogador que só aparece num onze: encontra-se na pesquisa, com equipa, número e fonte do onze, sem números inventados", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const repo = repository(c, NOW);
      const hits = await repo.search("Médio A");
      const hit = hits.find((h) => h.type === "player" && h.name === "Médio A");
      expect(hit).toMatchObject({ detail: "Ventania" });
      const page = await repo.playerPage(hit!.href.replace("/jogador/", ""));
      expect(page!.team?.shortName).toBe("Ventania");
      expect(page!.number).toBe(6);
      // A ficha não tem posição: vem do onze da fonte.
      expect(page!.player.position).toBe("M");
      expect(page!.player.provenance.source).toBe("highlightly");
      expect(page!.appearances).toEqual([]);
      expect(page!.seasons).toEqual([]);
    });
  });

  it("página da equipa: estatísticas da época com posição na competição, golos por intervalo e plantel de quem jogou", async () => {
    await inTx(async (c) => {
      await seed(c);
      await ingestStats(c, { teamStats: TEAM_STATS, playerStats: players(true) });
      await actAs(c, "anon");
      const team = await repository(c, NOW).teamPage("ventania");
      const [stats] = team!.seasonStats;
      // Três jogos terminados da Ventania (1-1, 0-2 e 2-1).
      expect(stats?.record.total).toMatchObject({ played: 3, won: 1, drawn: 1, lost: 1, goalsFor: 3, goalsAgainst: 4 });
      const possession = stats?.metrics.find((m) => m.id === "possession");
      expect(possession).toMatchObject({ value: 55, matches: 1, rank: 1, rankOf: 2 });
      // Só o jogo de 19/12 tem eventos que explicam o resultado: 12' e 40' (casa), 78' (fora).
      expect(stats?.matchesWithEvents).toBe(1);
      expect(stats?.goalsByInterval?.find((i) => i.label === "1–15")).toMatchObject({ scored: 1, conceded: 0 });
      expect(stats?.goalsByInterval?.find((i) => i.label === "76–90+")).toMatchObject({ scored: 0, conceded: 1 });
      // Sem plantel registado: os jogadores que jogaram pela equipa, com a época de cada um.
      expect(team!.squad.map((p) => [p.player.name, p.position, p.season?.appearances, p.season?.rating?.value])).toEqual([
        ["Guarda Inventado", "G", 1, 6.9],
        ["Defesa A", "D", 1, 6.5],
        ["Rui Inventado", "A", 1, 7.3],
      ]);
      // Todos os jogos da semente são da jornada 15: não há evolução para mostrar.
      expect(team!.positionHistory).toEqual([]);
    });
  });

  it("dados da época: formato compacto, só jogos terminados, nada de competições de formação", async () => {
    await inTx(async (c) => {
      await seed(c);
      await ingestStats(c, { teamStats: TEAM_STATS, playerStats: players(true) });
      await actAs(c, "anon");
      const rpc = new PgRpcClient(c);
      const data = (await rpc.call("api_season_data", { p_competition_slug: "liga-teste", p_season_label: null })) as {
        matches: { status: string }[];
        keys: string[];
        rows: { x: (number | null)[]; min?: number }[];
      };
      expect(data.matches.length).toBe(3);
      expect(new Set(data.matches.map((m) => m.status))).toEqual(new Set(["finished"]));
      expect(data.keys).toContain("saves");
      expect(data.keys).not.toContain("minutes");
      expect(data.rows.every((r) => r.x.length === data.keys.length)).toBe(true);
      expect(await rpc.call("api_season_data", { p_competition_slug: "juniores-teste", p_season_label: null })).toBeNull();
      expect(await rpc.call("api_player_page", { p_slug: "nao-existe" })).toBeNull();
    });
  });
});
