import { describe, expect, it } from "vitest";
import { derivedTags } from "@/data/supabase";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import { mapStandings as mapFdStandings } from "@/providers/football-data-org/map";
import { fdStandingsResponseSchema } from "@/providers/football-data-org/schemas";
import type { StandingRow } from "@/domain/types";
import { FD_STANDINGS, FD_TEAMS, fdMatch } from "../fixtures/fornecedores";
import { actAs, expectFailure, inTx } from "./ajuda";

/**
 * Leitura: os dados entram pelas MESMAS funções que o worker usa e saem pelas funções api_*,
 * lidas com o papel «anon» (como o browser) e validadas pelos esquemas do repositório da app.
 */

import { FD, HL, TZ, call, fdMatches, repository, seed } from "./semente";

describe("leitura: funções api_* com o papel anon", () => {
  it("lista do dia: só competições ativas, resultado resolvido, origem e hora", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const calls: string[][] = [];
      const repo = repository(c, "2026-12-20T12:00:00.000Z", calls);
      const { matches, updatedAt } = await repo.matchesForDay("2026-12-19", TZ);
      expect(matches).toHaveLength(1);
      const m = matches[0]!;
      expect(m).toMatchObject({
        slug: "ventania-ac-serra-2026-12-19",
        status: "finished",
        score: { home: 2, away: 1 },
        home: { shortName: "Ventania" },
        away: { shortName: "AC Serra" },
        competition: { slug: "liga-teste", scope: "portugal" },
        round: "Jornada 15",
        venue: null,
        // Com eventos guardados, as expulsões conhecem-se (0); sem eventos seriam null.
        redCards: { home: 0, away: 0 },
      });
      expect(m.kickoff).toBe("2026-12-19T20:30:00.000Z");
      expect(m.provenance.fetchedAt).toMatch(/^2026-12-20T10:0\d:00\.000Z$/);
      expect(updatedAt).toBe(m.provenance.fetchedAt);
      // A cache fica marcada com o dia (o worker invalida «jogos:<dia>» quando um jogo muda).
      expect(calls[0]).toEqual(["api_matches_for_day", "dados", "jogos:2026-12-19"]);

      // Competições: só as ativas (com fonte); a de formação e a taça sem fonte ficam escondidas.
      const competitions = await repo.competitions();
      expect(competitions.map((c) => c.slug)).toEqual(["liga-teste"]);
      expect(competitions[0]).toMatchObject({ coverage: "B", provenance: { source: FD } });
    });
  });

  it("«hoje» inclui um jogo de ontem que ainda decorre; a hora é a da confirmação mais antiga ao vivo", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "service_role");
      const late = fdMatch(1010, "2026-12-19T23:30:00Z", FD_TEAMS.ribeira, FD_TEAMS.ventania, "IN_PLAY", {
        winner: null,
        duration: "REGULAR",
        fullTime: { home: 0, away: 1 },
        halfTime: { home: 0, away: 1 },
      });
      await call(c, "select public.ingest_matches($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [FD, JSON.stringify(fdMatches([late])), "2026-12-20T00:15:00Z"]);
      await actAs(c, "anon");
      const calls: string[][] = [];
      const repo = repository(c, "2026-12-20T00:20:00.000Z", calls);
      const today = await repo.matchesForDay("2026-12-20", TZ);
      expect(today.matches.map((m) => m.slug)).toEqual(["sc-ribeira-ventania-2026-12-19"]);
      expect(today.updatedAt).toBe("2026-12-20T00:15:00.000Z");
      expect(calls[0]).toEqual(["api_matches_for_day", "dados", "jogos:2026-12-20", "jogos:2026-12-19"]);
      // Noutro dia que não hoje, o jogo de ontem não aparece.
      expect((await repo.matchesForDay("2026-12-21", TZ)).matches).toEqual([]);
    });
  });

  it("página do jogo: eventos, onzes com golos dos eventos, classificação, confronto direto e forma", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const page = await repository(c, "2026-12-20T12:00:00.000Z").matchPage("ventania-ac-serra-2026-12-19");
      expect(page).not.toBeNull();
      const { detail } = page!;
      expect(detail.events?.map((e) => [e.type, e.side, e.minute, e.period, e.player?.name])).toEqual([
        ["goal", "home", 12, "1H", "Rui Inventado"],
        ["own_goal", "home", 40, "1H", "Bruno Exemplo"],
        ["yellow_card", "away", 45, "1H", "Hugo Teste"],
        ["goal", "away", 78, "2H", "Nuno Amostra"],
      ]);
      expect(detail.events?.[0]?.assist?.name).toBe("Tiago Fictício");
      expect(detail.lineups?.map((l) => [l.side, l.formation, l.starters.length, l.substitutes.length])).toEqual([
        ["home", "4-3-3", 11, 1],
        ["away", "4-4-2", 1, 0],
      ]);
      const home = detail.lineups![0]!;
      expect(home.starters[0]!.position).toBe("G");
      const rui = home.starters.find((p) => p.player.name === "Rui Inventado")!;
      expect(rui.goals).toBe(1);
      // Quem não aparece nos eventos fica desconhecido (null), nunca 0 inventado.
      expect(home.starters.find((p) => p.player.name === "Defesa A")!.goals).toBeNull();
      expect(detail.stats).toBeNull();
      expect(detail.players).toBeNull();

      expect(page!.standings?.rows.map((r) => [r.position, r.team.shortName, r.points])).toEqual([
        [1, "AC Serra", 3],
        [2, "Ventania", 4],
        [3, "SC Ribeira", 1],
      ]);
      expect(page!.standings?.zones).toEqual([]);
      expect(page!.headToHead.map((m) => m.slug)).toEqual(["ac-serra-ventania-2026-11-08"]);
      // Forma antes do jogo: perdeu 2-0 a 8/11, empatou 1-1 a 1/11.
      expect(page!.form.home.results).toEqual(["D", "E"]);
      expect(page!.form.away.results).toEqual(["V"]);
      expect(page!.competition.slug).toBe("liga-teste");

      expect(await repository(c, "2026-12-20T12:00:00.000Z").matchPage("nao-existe")).toBeNull();
    });
  });

  it("página da competição, página da equipa e pesquisa", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const repo = repository(c, "2026-12-20T12:00:00.000Z");
      const comp = await repo.competitionPage("liga-teste");
      expect(comp).not.toBeNull();
      expect(comp!.seasonLabel).toBe("2026/27");
      expect(comp!.standings.filter((t) => t.type === "total")).toHaveLength(1);
      expect(comp!.matches.map((m) => m.kickoff)).toEqual([...comp!.matches.map((m) => m.kickoff)].sort());
      expect(comp!.matches.length).toBeGreaterThanOrEqual(5);
      // A hora da página é a do dado mais recente (a classificação, às 10:10).
      expect(comp!.competition.provenance.fetchedAt).toBe("2026-12-20T10:10:00.000Z");
      expect(await repo.competitionPage("juniores-teste")).toBeNull();
      expect(await repo.competitionPage("taca-sem-fonte")).toBeNull();

      const team = await repo.teamPage("ventania");
      expect(team).not.toBeNull();
      expect(team!.team).toMatchObject({ shortName: "Ventania", name: "Clube Desportivo Ventania", provenance: { source: expect.any(String) } });
      expect(team!.competitions.map((x) => x.slug)).toEqual(["liga-teste"]);
      expect(team!.standings).toHaveLength(1);
      expect(team!.form.results).toEqual(["V", "D", "E"]);
      expect(team!.squad).toEqual([]);

      const hits = await repo.search("ventania");
      expect(hits[0]).toMatchObject({ type: "team", slug: "ventania", href: "/equipa/ventania" });
      expect(await repo.search("juniores")).toEqual([]);
      expect(await repo.search("x")).toEqual([]);
    });
  });

  it("classificação ao vivo: soma só os jogos que começaram depois de a tabela oficial ser lida", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const rowsOf = (t: { rows: { team: { shortName: string } }[] }) => new Map(t.rows.map((r) => [r.team.shortName, r]));
      const official = rowsOf((await repository(c, "2026-12-20T11:00:00.000Z").competitionPage("liga-teste"))!.standings[0]!) as Map<string, StandingRow>;
      const o = { ribeira: official.get("SC Ribeira")!, serra: official.get("AC Serra")! };

      await actAs(c, "service_role");
      const live = (id: number, kickoff: string, status: string, home: number, away: number) =>
        fdMatch(id, kickoff, FD_TEAMS.ribeira, FD_TEAMS.serra, status, {
          winner: null,
          duration: "REGULAR",
          fullTime: { home, away },
          halfTime: { home, away },
        });
      // Começou às 09:00, antes da leitura da tabela (10:10): o fornecedor pode já o ter contado. Não entra.
      // Começou às 15:00, depois da leitura: não pode estar na tabela. Entra.
      await call(c, "select public.ingest_matches($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [
        FD,
        JSON.stringify(fdMatches([live(1011, "2026-12-20T09:00:00Z", "IN_PLAY", 0, 3), live(1012, "2026-12-20T15:00:00Z", "IN_PLAY", 2, 0)])),
        "2026-12-20T15:30:00Z",
      ]);
      await actAs(c, "anon");
      const table = (await repository(c, "2026-12-20T15:31:00.000Z").competitionPage("liga-teste"))!.standings[0]!;
      expect(table).toMatchObject({ provisional: true, liveMatches: 1 });
      const now = rowsOf(table) as Map<string, StandingRow>;
      const ribeira = now.get("SC Ribeira")!;
      const serra = now.get("AC Serra")!;
      expect([ribeira.points, ribeira.played, ribeira.won, ribeira.goalsFor]).toEqual([o.ribeira.points + 3, o.ribeira.played + 1, o.ribeira.won + 1, o.ribeira.goalsFor + 2]);
      expect([serra.points, serra.played, serra.lost, serra.goalsAgainst]).toEqual([o.serra.points, o.serra.played + 1, o.serra.lost + 1, o.serra.goalsAgainst + 2]);
      expect(now.get("Ventania")).toEqual({ ...official.get("Ventania")!, position: now.get("Ventania")!.position });
      // Ordem por pontos; posições refeitas de 1 a n.
      expect(table.rows.map((r) => r.position)).toEqual([1, 2, 3]);
      expect(table.rows.map((r) => r.points)).toEqual([...table.rows.map((r) => r.points)].sort((a, b) => b - a));
      // O mesmo na página do jogo (a classificação que contém a equipa da casa).
      const page = await repository(c, "2026-12-20T15:31:00.000Z").matchPage("ventania-ac-serra-2026-12-19");
      expect(page!.standings).toMatchObject({ provisional: true, liveMatches: 1 });

      // Terminou, mas a fonte ainda não atualizou a tabela: continua provisória, sem jogos a decorrer.
      await actAs(c, "service_role");
      await call(c, "select public.ingest_matches($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [
        FD,
        JSON.stringify(fdMatches([live(1012, "2026-12-20T15:00:00Z", "FINISHED", 2, 0)])),
        "2026-12-20T16:55:00Z",
      ]);
      // Pontos da época guardados na base de dados (não fixos no código): 2 por vitória.
      await c.query("update public.seasons set standings_rules = '{\"points\": {\"win\": 2, \"draw\": 1, \"loss\": 0}}'::jsonb where label = '2026/27'");
      await actAs(c, "anon");
      const after = (await repository(c, "2026-12-20T17:00:00.000Z").competitionPage("liga-teste"))!.standings[0]!;
      expect(after).toMatchObject({ provisional: true, liveMatches: 0 });
      expect(after.rows.find((r) => r.team.shortName === "SC Ribeira")!.points).toBe(o.ribeira.points + 2);

      // Nova leitura da tabela às 17:05: o jogo das 15:00 passa a ser da fonte e deixa de se somar.
      await actAs(c, "service_role");
      const tables = mapFdStandings(fdStandingsResponseSchema.parse(FD_STANDINGS), "9001");
      await call(c, "select public.ingest_standings($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [FD, JSON.stringify(tables), "2026-12-20T17:05:00Z"]);
      await actAs(c, "anon");
      const refreshed = (await repository(c, "2026-12-20T17:06:00.000Z").competitionPage("liga-teste"))!.standings[0]!;
      expect(refreshed).toMatchObject({ provisional: false, liveMatches: 0 });
      expect(refreshed.rows).toEqual([...official.values()].sort((a, b) => a.position - b.position));
    });
  });

  it("formação (menores): só resultados e classificação, sem eventos nem onzes", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "service_role");
      // A competição de teste passa a ser de formação.
      await c.query("update public.competitions set minors = true where slug = 'liga-teste'");
      await actAs(c, "anon");
      const page = await repository(c, "2026-12-20T12:00:00.000Z").matchPage("ventania-ac-serra-2026-12-19");
      expect(page!.detail.match.score).toEqual({ home: 2, away: 1 });
      expect(page!.detail.events).toBeNull();
      expect(page!.detail.lineups).toBeNull();
      expect(page!.detail.match.redCards).toBeNull();
      expect(page!.standings).not.toBeNull();
    });
  });

  it("ficha de jogador escondida a pedido: o nome sai dos eventos e dos onzes", async () => {
    await inTx(async (c) => {
      await seed(c);
      await c.query("update public.players set hidden = true where name = 'Rui Inventado'");
      await actAs(c, "anon");
      const page = await repository(c, "2026-12-20T12:00:00.000Z").matchPage("ventania-ac-serra-2026-12-19");
      const names = JSON.stringify(page);
      expect(names).not.toContain("Rui Inventado");
      expect(page!.detail.events![0]!.player).toBeNull();
      expect(page!.detail.lineups![0]!.starters.some((p) => p.player.name === "Nome removido a pedido")).toBe(true);
    });
  });

  it("as funções recusam intervalos grandes e não abrem o que está fechado", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      expect(await expectFailure(c, "select public.api_matches_for_day('2026-01-01', '2026-12-31')")).toMatch(/Intervalo de datas inválido/);
      expect(await expectFailure(c, "select public.api_matches_for_day('2026-12-20', '2026-12-19')")).toMatch(/Intervalo de datas inválido/);
      // A origem é pública; os identificadores externos e os parâmetros dos fornecedores não.
      const sources = await c.query("select source, role from public.competition_sources order by source");
      expect(sources.rows).toEqual([
        { source: FD, role: "primary" },
        { source: HL, role: "secondary" },
      ]);
      expect(await expectFailure(c, "select external_id from public.competition_sources")).toMatch(/permission denied/);
      expect(await expectFailure(c, "select * from public.match_source_state")).toMatch(/permission denied/);
    });
  });

  it("etiquetas derivadas: a página do jogo depende da competição, da classificação e das duas equipas", async () => {
    await inTx(async (c) => {
      await seed(c);
      await actAs(c, "anon");
      const raw = await new PgRpcClient(c).call("api_match_page", { p_slug: "ventania-ac-serra-2026-12-19" });
      expect(derivedTags("api_match_page", raw)).toEqual(["competicao:liga-teste", "classificacao:liga-teste", "equipa:ventania", "equipa:ac-serra"]);
      const team = await new PgRpcClient(c).call("api_team_page", { p_slug: "ventania" });
      expect(derivedTags("api_team_page", team)).toEqual(["competicao:liga-teste", "classificacao:liga-teste"]);
      expect(derivedTags("api_competitions", [])).toEqual([]);
    });
  });
});
