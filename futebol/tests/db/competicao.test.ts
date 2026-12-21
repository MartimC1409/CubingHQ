import type pg from "pg";
import { describe, expect, it } from "vitest";
import { knockoutRounds } from "@/domain/eliminatorias";
import { mapStandings as mapFdStandings } from "@/providers/football-data-org/map";
import { fdStandingsResponseSchema } from "@/providers/football-data-org/schemas";
import { FD_TEAMS, fdMatch } from "../fixtures/fornecedores";
import { actAs, actAsAdmin, inTx } from "./ajuda";
import { FD, call, fdMatches, repository, seed } from "./semente";

/**
 * Fase 4 em modo real: a página da competição lida com o papel «anon» através do repositório.
 * A semente tem a Liga de teste 2026/27 com três jogos terminados (só o 2-1 de 19/12 tem eventos),
 * a classificação geral e a de casa da football-data.org (ver semente.ts e fixtures).
 */

const NOW = "2026-12-20T12:00:00.000Z";

const ft = (home: number, away: number, winner: string) => ({ winner, duration: "REGULAR", fullTime: { home, away }, halfTime: { home: 0, away: 0 } });
const CUP = { id: 9002, name: "Taça", code: "TAC", type: "CUP", emblem: null };
const CUP_SEASON = { id: 88, startDate: "2026-09-01", endDate: "2027-05-30", currentMatchday: null };

async function ingest(c: pg.PoolClient, slug: string, matches: unknown[]) {
  await actAs(c, "service_role");
  await call(c, "select public.ingest_matches($1, $2, $3::jsonb, $4::timestamptz) as r", [FD, slug, JSON.stringify(fdMatches(matches)), "2026-12-20T10:00:00Z"]);
  await actAsAdmin(c);
}

describe("Fase 4 em modo real: página da competição", () => {
  it("classificação geral, casa (da fonte) e forma (calculada), fases, épocas e rankings só de jogos com eventos completos", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const page = (await repository(c, NOW).competitionPage("liga-teste"))!;
      expect(page.seasons).toEqual([{ label: "2026/27", current: true }]);
      expect(page.stages).toEqual([{ name: "Fase regular", kind: "league", order: 1 }]);
      expect(page.standings.map((t) => t.type)).toEqual(["total", "home", "form"]);
      expect(page.standings.find((t) => t.type === "home")!.rows.map((r) => r.team.shortName)).toEqual(["Ventania"]);
      // Forma: os três jogos terminados (E, D, V para o Ventania), com o mesmo resultado que a geral.
      const form = page.standings.find((t) => t.type === "form")!;
      expect(form).toMatchObject({ computed: true, stage: "Fase regular", zones: [] });
      expect(form.rows.find((r) => r.team.shortName === "Ventania")).toMatchObject({ played: 3, points: 4, form: ["E", "D", "V"] });

      const stats = page.stats!;
      expect(stats).toMatchObject({ finished: 3, withEvents: 1 });
      // O autogolo não conta para ninguém; a assistência e o amarelo vêm do mesmo jogo.
      expect(stats.scorers.map((r) => [r.item.name, r.team.shortName, r.value])).toEqual([
        ["Nuno Amostra", "AC Serra", 1],
        ["Rui Inventado", "Ventania", 1],
      ]);
      expect(stats.assists.map((r) => [r.item.name, r.value])).toEqual([["Tiago Fictício", 1]]);
      expect(stats.cards.map((r) => [r.item.name, r.value, r.secondary])).toEqual([["Hugo Teste", 1, 0]]);
      expect(stats.cleanSheets.map((r) => [r.item.shortName, r.value, r.secondary])).toEqual([["AC Serra", 1, 2]]);
      // Sem estatísticas de jogadores gravadas: sem ratings nem onze (nada inventado).
      expect(stats.ratings).toBeNull();
      expect(stats.rounds).toEqual([]);
    });
  });

  it("ficha da comunidade aparece sem ligação; ficha escondida tira o jogo dos rankings", async () => {
    await inTx(async (c) => {
      await seed(c);
      await c.query("update public.players set community_created = true, birth_date = null where name = 'Rui Inventado'");
      await actAs(c, "anon");
      let stats = (await repository(c, NOW).competitionPage("liga-teste"))!.stats!;
      const rui = stats.scorers.find((r) => r.item.name === "Rui Inventado")!;
      expect(rui.item.slug).toBeNull();
      expect(stats.scorers.find((r) => r.item.name === "Nuno Amostra")!.item.slug).not.toBeNull();

      await actAsAdmin(c);
      await c.query("update public.players set hidden = true where name = 'Nuno Amostra'");
      await actAs(c, "anon");
      stats = (await repository(c, NOW).competitionPage("liga-teste"))!.stats!;
      expect(stats.withEvents).toBe(0);
      expect(stats.scorers).toEqual([]);
      expect(JSON.stringify(stats)).not.toContain("Nuno Amostra");
    });
  });

  it("arquivo de épocas: a mostrada por omissão primeiro, uma antiga pelo rótulo e uma inexistente dá nada", async () => {
    await inTx(async (c) => {
      await seed(c);
      const old = { id: 66, startDate: "2025-08-09", endDate: "2026-05-24", currentMatchday: 34 };
      await ingest(c, "liga-teste", [fdMatch(901, "2026-04-12T15:00:00Z", FD_TEAMS.ribeira, FD_TEAMS.ventania, "FINISHED", ft(0, 3, "AWAY_TEAM"), { season: old, matchday: 30 })]);
      await actAs(c, "anon");
      const repo = repository(c, NOW);
      expect((await repo.competitionPage("liga-teste"))!.seasons).toEqual([
        { label: "2026/27", current: true },
        { label: "2025/26", current: false },
      ]);
      const archive = (await repo.competitionPage("liga-teste", "2025/26"))!;
      expect(archive.seasonLabel).toBe("2025/26");
      expect(archive.seasons).toEqual([
        { label: "2026/27", current: false },
        { label: "2025/26", current: true },
      ]);
      expect(archive.matches.map((m) => [m.home.shortName, m.score])).toEqual([["SC Ribeira", { home: 0, away: 3 }]]);
      expect(archive.standings).toEqual([]);
      expect(await repo.competitionPage("liga-teste", "1999/00")).toBeNull();
    });
  });

  it("eliminatória a duas mãos e fases com tipo confirmado pelos dados e ordem pelos jogos", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "service_role");
      await c.query("select public.link_competition('taca-sem-fonte', $1, '9002', 'primary')", [FD]);
      await actAsAdmin(c);
      const cup = { competition: CUP, season: CUP_SEASON, matchday: null };
      await ingest(c, "taca-sem-fonte", [
        fdMatch(3001, "2026-11-20T20:00:00Z", FD_TEAMS.ventania, FD_TEAMS.ribeira, "FINISHED", ft(1, 0, "HOME_TEAM"), { ...cup, stage: "QUARTER_FINALS" }),
        fdMatch(3002, "2026-11-27T20:00:00Z", FD_TEAMS.ribeira, FD_TEAMS.ventania, "FINISHED", ft(3, 1, "HOME_TEAM"), { ...cup, stage: "QUARTER_FINALS" }),
        fdMatch(3003, "2026-10-01T20:00:00Z", FD_TEAMS.serra, FD_TEAMS.ventania, "FINISHED", ft(0, 0, "DRAW"), { ...cup, stage: "CHAMPIONSHIP", matchday: 1 }),
      ]);
      // Uma fase com nome desconhecido para a base de dados («Fase de campeão») mas com classificação: é de liga.
      const standings = mapFdStandings(
        fdStandingsResponseSchema.parse({
          competition: { id: 9002, name: "Taça", code: "TAC" },
          season: CUP_SEASON,
          standings: [
            {
              stage: "CHAMPIONSHIP",
              type: "TOTAL",
              group: null,
              table: [
                { position: 1, team: FD_TEAMS.serra, playedGames: 1, form: "D", won: 0, draw: 1, lost: 0, points: 1, goalsFor: 0, goalsAgainst: 0, goalDifference: 0 },
                { position: 1, team: FD_TEAMS.ventania, playedGames: 1, form: "D", won: 0, draw: 1, lost: 0, points: 1, goalsFor: 0, goalsAgainst: 0, goalDifference: 0 },
              ],
            },
          ],
        }),
        "9002",
      );
      await actAs(c, "service_role");
      await call(c, "select public.ingest_standings($1, 'taca-sem-fonte', $2::jsonb, $3::timestamptz) as r", [FD, JSON.stringify(standings), "2026-12-20T10:10:00Z"]);
      await actAs(c, "anon");
      const page = (await repository(c, NOW).competitionPage("taca-sem-fonte"))!;
      expect(page.stages).toEqual([
        { name: "Fase de campeão", kind: "league", order: 1 },
        { name: "Quartos de final", kind: "knockout", order: 2 },
      ]);
      const rounds = knockoutRounds(page.matches, page.stages);
      expect(rounds).toHaveLength(1);
      expect(rounds[0]!.ties).toHaveLength(1);
      expect(rounds[0]!.ties[0]).toMatchObject({ state: "terminada", decidedBy: "resultado", aggregate: { home: 2, away: 3 } });
      expect(rounds[0]!.ties[0]!.winner!.shortName).toBe("SC Ribeira");
    });
  });
});
