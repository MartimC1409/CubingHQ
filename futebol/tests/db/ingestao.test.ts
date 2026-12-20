import type pg from "pg";
import { describe, expect, it } from "vitest";
import { mapMatch as mapFdMatch, mapStandings as mapFdStandings } from "@/providers/football-data-org/map";
import type { FdMatch } from "@/providers/football-data-org/schemas";
import { fdMatchListSchema, fdStandingsResponseSchema } from "@/providers/football-data-org/schemas";
import { mapEvents, mapLineups, mapMatch as mapHlMatch } from "@/providers/highlightly/map";
import { hlEventListSchema, hlLineupsSchema, hlMatchListSchema } from "@/providers/highlightly/schemas";
import type { IngestMatch } from "@/providers/types";
import {
  FD_SEASON_MATCHES,
  FD_STANDINGS,
  HL_EVENTS_7001,
  HL_LINEUPS,
  HL_MATCHES_501,
  HL_TEAMS,
  hlMatch,
} from "../fixtures/fornecedores";
import { actAs, actAsAdmin, expectFailure, inTx } from "./ajuda";

const FD = "football-data.org";
const HL = "highlightly";

const CATALOG = [
  { slug: "liga-teste", name: "Liga de teste", shortName: "Liga teste", scope: "portugal", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, sortOrder: 10, area: "PT" },
  { slug: "juniores-teste", name: "Juniores de teste", shortName: "Juniores", scope: "portugal", type: "league", tier: null, gender: "m", ageGroup: "sub19", minors: true, sortOrder: 20, area: "PT" },
];

function fdMatches(): IngestMatch[] {
  return fdMatchListSchema.parse(FD_SEASON_MATCHES).matches.map((m) => mapFdMatch(m as FdMatch)).filter((m): m is IngestMatch => m !== null);
}

function hlMatches(body: unknown = HL_MATCHES_501): IngestMatch[] {
  return hlMatchListSchema.parse(body).data.map(mapHlMatch).filter((m): m is IngestMatch => m !== null);
}

async function setup(c: pg.PoolClient) {
  await actAs(c, "service_role");
  await c.query("select public.upsert_catalog($1::jsonb, '[]'::jsonb)", [JSON.stringify(CATALOG)]);
  await c.query("select public.link_competition('liga-teste', $1, '9001', 'primary')", [FD]);
  await c.query("select public.link_competition('liga-teste', $1, '501', 'secondary', '2026')", [HL]);
}

async function ingest(c: pg.PoolClient, source: string, matches: unknown[], at: string, slug = "liga-teste") {
  const { rows } = await c.query<{ r: IngestResult }>("select public.ingest_matches($1, $2, $3::jsonb, $4::timestamptz) as r", [
    source,
    slug,
    JSON.stringify(matches),
    at,
  ]);
  return rows[0]!.r;
}

interface IngestResult {
  seen: number;
  created: number;
  changed: { id: string; slug: string; status: string; homeScore: number | null; awayScore: number | null; version: number }[];
  unlinked: { externalId: string }[];
  errors: { externalId: string; error: string }[];
}

async function matchByExternal(c: pg.PoolClient, source: string, id: string) {
  const { rows } = await c.query(
    `select m.* from public.matches m join public.external_ids e on e.entity_id = m.id and e.entity_type = 'match'
     where e.source = $1 and e.external_id = $2`,
    [source, id],
  );
  return rows[0] as Record<string, unknown> | undefined;
}

/** Observação de teste com a forma de IngestMatch (nomes inventados). */
function obs(
  source: string,
  id: string,
  teams: { home: [string, string]; away: [string, string] },
  kickoff: string,
  status: IngestMatch["status"],
  score: [number, number] | null,
  extra: Partial<IngestMatch> = {},
): IngestMatch {
  return {
    ref: { source: source as IngestMatch["ref"]["source"], id },
    competition: { source: source as IngestMatch["ref"]["source"], id: source === FD ? "9001" : "501" },
    competitionName: null,
    seasonLabel: "2026/27",
    kickoff,
    kickoffTimeKnown: true,
    status,
    rawStatus: status,
    minute: null,
    addedTime: null,
    home: { ref: { source: source as IngestMatch["ref"]["source"], id: teams.home[0] }, name: teams.home[1], shortName: teams.home[1], tla: null },
    away: { ref: { source: source as IngestMatch["ref"]["source"], id: teams.away[0] }, name: teams.away[1], shortName: teams.away[1], tla: null },
    score: score ? { home: score[0], away: score[1] } : null,
    halfTime: null,
    penalties: null,
    decidedBy: status === "finished" ? "regular" : null,
    winner: null,
    stage: null,
    group: null,
    round: "Jornada 16",
    matchday: 16,
    venue: null,
    referee: null,
    sourceUpdatedAt: null,
    ...extra,
  };
}

const LIVE_TEAMS_FD = { home: ["1", "Clube Desportivo Ventania"] as [string, string], away: ["2", "Atlético Clube da Serra"] as [string, string] };
const LIVE_TEAMS_HL = { home: ["11", "CD Ventania"] as [string, string], away: ["12", "AC Serra"] as [string, string] };
const KICKOFF = "2026-12-20T15:00:00Z";

describe("ingestão: catálogo e ligação às fontes", () => {
  it("o catálogo cria competições escondidas; ligar uma fonte ativa-as", async () => {
    await inTx(async (c) => {
      await actAs(c, "service_role");
      await c.query("select public.upsert_catalog($1::jsonb)", [JSON.stringify(CATALOG)]);
      const before = await c.query("select active from public.competitions where slug = 'liga-teste'");
      expect(before.rows[0].active).toBe(false);
      await c.query("select public.link_competition('liga-teste', $1, '9001', 'primary')", [FD]);
      const after = await c.query("select active, area from public.competitions where slug = 'liga-teste'");
      expect(after.rows[0]).toEqual({ active: true, area: "PT" });
      // Uma competição só tem uma fonte primária.
      expect(await expectFailure(c, "select public.link_competition('liga-teste', 'highlightly', '501', 'primary')")).toMatch(/duplicate key/);
    });
  });
});

describe("ingestão: jogos", () => {
  it("a fonte primária cria jogos e equipas; repetir a sincronização não duplica nada", async () => {
    await inTx(async (c) => {
      await setup(c);
      const first = await ingest(c, FD, fdMatches(), "2026-12-20T10:00:00Z");
      expect(first.errors).toEqual([]);
      expect(first.created).toBe(5);
      const counts = async () =>
        (await c.query(`select (select count(*) from public.matches)::int as m, (select count(*) from public.teams)::int as t,
                        (select count(*) from public.external_ids)::int as e`)).rows[0];
      const afterFirst = await counts();
      expect(afterFirst).toMatchObject({ m: 5, t: 3 });

      const second = await ingest(c, FD, fdMatches(), "2026-12-20T10:05:00Z");
      expect(second.created).toBe(0);
      expect(second.changed).toEqual([]);
      expect(await counts()).toEqual(afterFirst);

      const m1003 = await matchByExternal(c, FD, "1003");
      expect(m1003).toMatchObject({ status: "finished", home_score: 2, away_score: 1, ht_home: 1, ht_away: 0, decided_by: "regular", winner: "home" });
      expect(String(m1003!.slug)).toBe("ventania-ac-serra-2026-12-19");
      const m1005 = await matchByExternal(c, FD, "1005");
      expect(m1005).toMatchObject({ status: "time_tbd", kickoff_time_known: false, home_score: null });
      const season = await c.query("select label from public.seasons s join public.competitions c on c.id = s.competition_id where c.slug = 'liga-teste'");
      expect(season.rows.map((r) => r.label)).toEqual(["2026/27"]);
    });
  });

  it("a fonte secundária liga-se aos jogos existentes pela hora e pelos nomes, sem criar equipas", async () => {
    await inTx(async (c) => {
      await setup(c);
      await ingest(c, FD, fdMatches(), "2026-12-20T10:00:00Z");
      const teamsBefore = (await c.query("select count(*)::int as n from public.teams")).rows[0].n;

      const strange = hlMatch(7999, "2026-12-21T12:00:00.000Z", HL_TEAMS.lagoa, { id: 15, name: "Desconhecido FC", logo: null }, 501, {
        description: "Not started",
        clock: null,
        score: { current: null, penalties: null },
      });
      const result = await ingest(c, HL, hlMatches({ ...HL_MATCHES_501, data: [...HL_MATCHES_501.data, strange] }), "2026-12-20T10:01:00Z");
      expect(result.errors).toEqual([]);
      expect(result.unlinked.map((u) => u.externalId)).toEqual(["7999"]);
      expect((await c.query("select count(*)::int as n from public.teams")).rows[0].n).toBe(teamsBefore);

      const viaHl = await matchByExternal(c, HL, "7001");
      const viaFd = await matchByExternal(c, FD, "1003");
      expect(viaHl?.id).toBe(viaFd?.id);
      expect((await matchByExternal(c, HL, "7002"))?.id).toBe((await matchByExternal(c, FD, "1004"))?.id);

      // As equipas ficaram ligadas: o nome da fonte secundária entra nos nomes alternativos (pesquisa).
      const ventania = await c.query(
        `select t.short_name, t.aliases from public.teams t join public.external_ids e on e.entity_id = t.id
         where e.entity_type = 'team' and e.source = 'highlightly' and e.external_id = '11'`,
      );
      expect(ventania.rows[0].short_name).toBe("Ventania");
      expect(ventania.rows[0].aliases).toContain("CD Ventania");

      const unlinked = await c.query("select external_id from public.unlinked_observations");
      expect(unlinked.rows.map((r) => r.external_id)).toEqual(["7999"]);
      // Repetir não duplica ligações nem registos por ligar.
      await ingest(c, HL, hlMatches({ ...HL_MATCHES_501, data: [...HL_MATCHES_501.data, strange] }), "2026-12-20T10:02:00Z");
      expect((await c.query("select count(*)::int as n from public.unlinked_observations")).rows[0].n).toBe(1);
      expect((await c.query("select count(*)::int as n from public.external_ids where source = 'highlightly' and entity_type = 'match'")).rows[0].n).toBe(2);
    });
  });

  it("um jogo ainda sem data entra com endereço próprio e ganha a data quando a fonte a der", async () => {
    await inTx(async (c) => {
      await setup(c);
      await ingest(c, FD, [obs(FD, "x3", LIVE_TEAMS_FD, null as unknown as string, "time_tbd", null, { kickoffTimeKnown: false })], "2026-12-20T10:00:00Z");
      expect(await matchByExternal(c, FD, "x3")).toMatchObject({ slug: "clube-desportivo-ventania-atletico-clube-da-serra-por-marcar", kickoff: null, status: "time_tbd" });
      await ingest(c, FD, [obs(FD, "x3", LIVE_TEAMS_FD, KICKOFF, "scheduled", null)], "2026-12-20T11:00:00Z");
      const m = await matchByExternal(c, FD, "x3");
      expect(m).toMatchObject({ status: "scheduled", kickoff_time_known: true, slug: "clube-desportivo-ventania-atletico-clube-da-serra-por-marcar" });
      expect(new Date(m!.kickoff as string).toISOString()).toBe("2026-12-20T15:00:00.000Z");
    });
  });

  it("um jogo inválido não impede os outros de entrar", async () => {
    await inTx(async (c) => {
      await setup(c);
      const broken = obs(FD, "x1", { home: ["1", "Clube Desportivo Ventania"], away: ["1", "Clube Desportivo Ventania"] }, KICKOFF, "scheduled", null);
      const fine = obs(FD, "x2", LIVE_TEAMS_FD, KICKOFF, "scheduled", null);
      const result = await ingest(c, FD, [broken, fine], "2026-12-20T10:00:00Z");
      expect(result.created).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]!.externalId).toBe("x1");
    });
  });
});

describe("ingestão: que valor se mostra quando há duas fontes", () => {
  async function live(c: pg.PoolClient) {
    await setup(c);
    await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "scheduled", null)], "2026-12-20T14:00:00Z");
    // Liga a secundária antes do jogo (como faz o worker com o calendário do dia).
    await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "scheduled", null)], "2026-12-20T14:00:30Z");
  }

  it("um golo visto pela fonte ao vivo aparece logo e uma fonte atrasada não faz o jogo recuar", async () => {
    await inTx(async (c) => {
      await live(c);
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "first_half", [0, 0])], "2026-12-20T15:10:00Z");
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "second_half", [0, 1], { minute: 51 })], "2026-12-20T15:58:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ status: "second_half", minute: 51, home_score: 0, away_score: 1, source: HL });

      // A primária (com atraso) ainda diz 1.ª parte 0–0: o jogo não recua.
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "first_half", [0, 0])], "2026-12-20T15:59:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ status: "second_half", home_score: 0, away_score: 1 });

      // Mais golos noutra fonte fresca: mostra-se logo.
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "second_half", [1, 1], { halfTime: { home: 0, away: 0 } })], "2026-12-20T16:05:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ status: "second_half", home_score: 1, away_score: 1, source: FD });
    });
  });

  it("sem notícias da fonte ao vivo há mais de 20 min, vale a outra fonte, e a hora mostrada é a da confirmação", async () => {
    await inTx(async (c) => {
      await live(c);
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "second_half", [2, 1], { minute: 70 })], "2026-12-20T16:20:00Z");
      // 30 min depois só a primária respondeu (a secundária ficou sem quota): estado igual, minuto desconhecido.
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "second_half", [2, 1])], "2026-12-20T16:50:00Z");
      const m = await matchByExternal(c, FD, "5001");
      expect(m).toMatchObject({ status: "second_half", home_score: 2, away_score: 1, source: FD });
      expect(new Date(m!.fetched_at as string).toISOString()).toBe("2026-12-20T16:50:00.000Z");
    });
  });

  it("uma resposta mais antiga do que a guardada é ignorada", async () => {
    await inTx(async (c) => {
      await live(c);
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "second_half", [1, 0], { minute: 60 })], "2026-12-20T16:10:00Z");
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "first_half", [0, 0], { minute: 20 })], "2026-12-20T16:00:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ status: "second_half", minute: 60, home_score: 1 });
    });
  });

  it("resultados finais diferentes: fica o da fonte prioritária e o conflito regista-se uma só vez", async () => {
    await inTx(async (c) => {
      await live(c);
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "finished", [2, 1])], "2026-12-20T17:00:00Z");
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "finished", [2, 2])], "2026-12-20T17:01:00Z");
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "finished", [2, 1])], "2026-12-20T18:00:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ status: "finished", home_score: 2, away_score: 2, source: HL });
      const conflicts = await c.query("select field, kept_source, kept_value, other_source, other_value from public.source_conflicts");
      expect(conflicts.rows).toEqual([
        { field: "resultado", kept_source: HL, kept_value: [2, 2, null, null], other_source: FD, other_value: [2, 1, null, null] },
      ]);
    });
  });

  it("uma fonte que já deu o jogo por terminado ganha a uma que ainda o tem a decorrer", async () => {
    await inTx(async (c) => {
      await live(c);
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "second_half", [1, 0], { minute: 88 })], "2026-12-20T16:50:00Z");
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "finished", [1, 0])], "2026-12-20T16:55:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ status: "finished", home_score: 1, away_score: 0, minute: null });
    });
  });

  it("a correção manual ganha e a sincronização seguinte não a apaga", async () => {
    await inTx(async (c) => {
      await live(c);
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "finished", [2, 1])], "2026-12-20T17:00:00Z");
      const m = await matchByExternal(c, FD, "5001");
      await c.query(
        `insert into public.manual_overrides (entity_type, entity_id, field, value, reason)
         values ('match', $1, 'home_score', '3', 'Golo validado depois do apito'), ('match', $1, 'note', '"Resultado corrigido"', 'teste')`,
        [m!.id],
      );
      await ingest(c, FD, [obs(FD, "5001", LIVE_TEAMS_FD, KICKOFF, "finished", [2, 1])], "2026-12-20T18:00:00Z");
      expect(await matchByExternal(c, FD, "5001")).toMatchObject({ home_score: 3, away_score: 1, note: "Resultado corrigido", source: "manual" });
    });
  });

  it("a versão só sobe quando muda o que se vê", async () => {
    await inTx(async (c) => {
      await live(c);
      const v0 = Number((await matchByExternal(c, FD, "5001"))!.version);
      await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "first_half", [0, 0], { minute: 10 })], "2026-12-20T15:10:00Z");
      const v1 = Number((await matchByExternal(c, FD, "5001"))!.version);
      expect(v1).toBe(v0 + 1);
      // Mesma informação, mais tarde: só a frescura muda.
      const again = await ingest(c, HL, [obs(HL, "8001", LIVE_TEAMS_HL, KICKOFF, "first_half", [0, 0], { minute: 10 })], "2026-12-20T15:10:40Z");
      expect(again.changed).toEqual([]);
      expect(Number((await matchByExternal(c, FD, "5001"))!.version)).toBe(v1);
    });
  });
});

describe("ingestão: detalhe do jogo", () => {
  async function linked(c: pg.PoolClient) {
    await setup(c);
    await ingest(c, FD, fdMatches(), "2026-12-20T10:00:00Z");
    await ingest(c, HL, hlMatches(), "2026-12-20T10:01:00Z");
  }

  function detail(events = HL_EVENTS_7001, lineups: unknown = HL_LINEUPS) {
    return {
      events: mapEvents(hlEventListSchema.parse(events), String(HL_TEAMS.ventania.id), String(HL_TEAMS.serra.id)),
      lineups: lineups ? mapLineups(hlLineupsSchema.parse(lineups)) : null,
      teamStats: null,
      playerStats: null,
    };
  }

  async function ingestDetail(c: pg.PoolClient, body: unknown, at: string, id = "7001") {
    const { rows } = await c.query("select public.ingest_match_detail($1, $2, $3::jsonb, $4::timestamptz) as r", [HL, id, JSON.stringify(body), at]);
    return rows[0].r as Record<string, unknown>;
  }

  it("eventos e onzes entram uma vez; um evento retirado pela fonte fica anulado", async () => {
    await inTx(async (c) => {
      await linked(c);
      const r1 = await ingestDetail(c, detail(), "2026-12-20T10:05:00Z");
      expect(r1).toMatchObject({ events: 4, cancelled: 0, lineups: 2 });
      await ingestDetail(c, detail(), "2026-12-20T10:06:00Z");
      const m = await matchByExternal(c, HL, "7001");
      const events = await c.query("select type, side, minute, added_time, period, player_name, cancelled from public.match_events where match_id = $1 order by minute", [m!.id]);
      expect(events.rows).toEqual([
        { type: "goal", side: "home", minute: 12, added_time: null, period: "first_half", player_name: "Rui Inventado", cancelled: false },
        // Autogolo de um jogador visitante: conta para a equipa da casa.
        { type: "own_goal", side: "home", minute: 40, added_time: null, period: "first_half", player_name: "Bruno Exemplo", cancelled: false },
        { type: "yellow_card", side: "away", minute: 45, added_time: 1, period: "first_half", player_name: "Hugo Teste", cancelled: false },
        { type: "goal", side: "away", minute: 78, added_time: null, period: "second_half", player_name: "Nuno Amostra", cancelled: false },
      ]);

      // A fonte retira o golo dos 78' (VAR): fica, anulado.
      await ingestDetail(c, detail(HL_EVENTS_7001.slice(0, 3), null), "2026-12-20T10:07:00Z");
      const cancelled = await c.query("select minute from public.match_events where match_id = $1 and cancelled", [m!.id]);
      expect(cancelled.rows).toEqual([{ minute: 78 }]);
      const state = await c.query("select detail_goals, lineups_confirmed from public.match_source_state where match_id = $1 and source = 'highlightly'", [m!.id]);
      expect(state.rows[0]).toEqual({ detail_goals: 2, lineups_confirmed: true });

      const players = await c.query(
        `select l.side, l.status, l.formation, count(*)::int as n, count(*) filter (where lp.is_starter)::int as starters
         from public.lineups l join public.lineup_players lp on lp.lineup_id = l.id where l.match_id = $1 group by 1, 2, 3 order by 1`,
        [m!.id],
      );
      expect(players.rows).toEqual([
        { side: "away", status: "confirmado", formation: "4-4-2", n: 1, starters: 1 },
        { side: "home", status: "confirmado", formation: "4-3-3", n: 12, starters: 11 },
      ]);
      // Os jogadores ficam ligados à fonte (sem duplicar o marcador que também está no onze).
      const rui = await c.query("select count(*)::int as n from public.players where name = 'Rui Inventado'");
      expect(rui.rows[0].n).toBe(1);
    });
  });

  it("um evento que só mudou de minuto é corrigido, não aparece como anulado", async () => {
    await inTx(async (c) => {
      await linked(c);
      await ingestDetail(c, detail(), "2026-12-20T10:05:00Z");
      // A fonte corrige o golo dos 12' para os 13' (a chave do evento inclui o minuto).
      const moved = HL_EVENTS_7001.map((e, i) => (i === 0 ? { ...e, time: "13" } : e));
      const r = await ingestDetail(c, detail(moved, null), "2026-12-20T10:06:00Z");
      expect(r).toMatchObject({ events: 4, cancelled: 0, corrected: 1 });
      const m = await matchByExternal(c, HL, "7001");
      const goals = await c.query("select minute, cancelled from public.match_events where match_id = $1 and player_name = 'Rui Inventado'", [m!.id]);
      expect(goals.rows).toEqual([{ minute: 13, cancelled: false }]);
    });
  });

  it("o detalhe de um jogo terminado fica marcado como final e o jogo regista quando mudou de estado", async () => {
    await inTx(async (c) => {
      await linked(c);
      const finalMatch = hlMatches().find((m) => m.ref.id === "7001")!;
      await ingestDetail(c, { ...detail(), match: finalMatch }, "2026-12-20T10:05:00Z");
      const m = await matchByExternal(c, HL, "7001");
      const state = await c.query("select detail_final from public.match_source_state where match_id = $1 and source = 'highlightly'", [m!.id]);
      expect(state.rows[0].detail_final).toBe(true);
      const changed = await c.query("select status, status_changed_at from public.matches where id = $1", [m!.id]);
      // Criado pela fonte primária às 10:00 já terminado.
      expect(changed.rows[0].status).toBe("finished");
      expect(new Date(changed.rows[0].status_changed_at).toISOString()).toBe("2026-12-20T10:00:00.000Z");
    });
  });

  it("a cobertura da época mede-se nos jogos terminados desde o primeiro com detalhe; com fornecedor nunca desce a D", async () => {
    await inTx(async (c) => {
      await linked(c);
      const season = await c.query("select s.id from public.seasons s join public.competitions c on c.id = s.competition_id where c.slug = 'liga-teste'");
      // Só resultados (sem eventos nem onzes): C. O nível D é o dos distritais (comunidade).
      expect((await c.query("select public.refresh_coverage($1) as l", [season.rows[0].id])).rows[0].l).toBe("C");
      await ingestDetail(c, detail(), "2026-12-20T10:05:00Z");
      const level = await c.query("select coverage_level from public.seasons where id = $1", [season.rows[0].id]);
      // 3 jogos terminados; só o último (7001) tem eventos e onzes. Os dois anteriores são de antes
      // de haver detalhe e não contam: eventos e onzes sem estatísticas → B.
      expect(level.rows[0].coverage_level).toBe("B");
    });
  });

  it("competições de formação: o detalhe de jogadores não se guarda", async () => {
    await inTx(async (c) => {
      await actAs(c, "service_role");
      await c.query("select public.upsert_catalog($1::jsonb)", [JSON.stringify(CATALOG)]);
      await c.query("select public.link_competition('juniores-teste', $1, '9101', 'primary')", [FD]);
      await ingest(c, FD, [obs(FD, "6001", LIVE_TEAMS_FD, KICKOFF, "finished", [1, 0])], "2026-12-20T18:00:00Z", "juniores-teste");
      const { rows } = await c.query("select public.ingest_match_detail($1, '6001', $2::jsonb) as r", [FD, JSON.stringify(detail())]);
      expect(rows[0].r).toEqual({ skipped: "competição de formação" });
      expect((await c.query("select count(*)::int as n from public.match_events")).rows[0].n).toBe(0);
    });
  });
});

describe("ingestão: classificações", () => {
  it("vêm da fonte primária, são idempotentes e quem sai da tabela sai da base de dados", async () => {
    await inTx(async (c) => {
      await setup(c);
      const tables = mapFdStandings(fdStandingsResponseSchema.parse(FD_STANDINGS), "9001");
      const run = async (body: unknown) =>
        (await c.query("select public.ingest_standings($1, 'liga-teste', $2::jsonb) as r", [FD, JSON.stringify(body)])).rows[0].r;
      expect(await run(tables)).toEqual({ tables: 2, rows: 4 });
      expect(await run(tables)).toEqual({ tables: 2, rows: 4 });
      const rows = await c.query(
        `select st.kind, st.position, t.short_name, st.points, st.form from public.standings st join public.teams t on t.id = st.team_id
         where st.kind = 'total' order by st.position`,
      );
      expect(rows.rows).toEqual([
        { kind: "total", position: 1, short_name: "AC Serra", points: 3, form: ["D", "V"] },
        { kind: "total", position: 2, short_name: "Ventania", points: 4, form: ["E", "D", "V"] },
        { kind: "total", position: 3, short_name: "SC Ribeira", points: 1, form: ["E"] },
      ]);
      const stage = await c.query("select name from public.stages");
      expect(stage.rows).toHaveLength(1);

      const smaller = tables.map((t) => (t.type === "total" ? { ...t, rows: t.rows.slice(0, 2) } : t));
      await run(smaller);
      expect((await c.query("select count(*)::int as n from public.standings where kind = 'total'")).rows[0].n).toBe(2);

      const secondary = (await c.query("select public.ingest_standings($1, 'liga-teste', $2::jsonb) as r", [HL, JSON.stringify(tables)])).rows[0].r;
      expect(secondary).toEqual({ skipped: "fonte secundária" });
    });
  });
});

describe("ingestão: operação", () => {
  it("o contexto do worker traz competições, fontes, jogos da janela, últimas tarefas e quota", async () => {
    await inTx(async (c) => {
      await setup(c);
      await ingest(c, FD, fdMatches(), "2026-12-20T10:00:00Z");
      const job = (await c.query("select public.job_start('fixtures') as id")).rows[0].id;
      await c.query("select public.job_finish($1, 'ok', '{\"n\": 5}'::jsonb)", [job]);
      await c.query("select public.reserve_api_quota('highlightly', '2026-12-20', 100, 0)");
      const ctx = (await c.query("select public.ingest_context('2026-12-20T12:00:00Z') as r")).rows[0].r;
      expect(ctx.competitions).toEqual([
        {
          slug: "liga-teste",
          type: "league",
          minors: false,
          currentSeason: null,
          sources: [
            { source: FD, role: "primary", externalId: "9001", seasonParam: null },
            { source: HL, role: "secondary", externalId: "501", seasonParam: "2026" },
          ],
        },
      ]);
      // Só entram os jogos entre 30 h antes e 8 dias depois: o de 19/12 às 20:30 entra; os de novembro e de janeiro não.
      expect(ctx.matches.map((m: { slug: string }) => m.slug)).toEqual(["ventania-ac-serra-2026-12-19"]);
      expect(ctx.quota).toEqual({ highlightly: 1 });
      expect(Object.keys(ctx.lastRuns)).toEqual(["fixtures"]);
    });
  });

  it("o browser não chega a nenhuma função de ingestão (lista fechada de funções públicas)", async () => {
    await inTx(async (c) => {
      const allowed = async (role: string) =>
        (
          await c.query<{ name: string }>(
            `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and has_function_privilege($1, p.oid, 'execute') order by 1`,
            [role],
          )
        ).rows.map((r) => r.name);
      // Leitura (api_*, migração 20261221000002_leitura.sql) e pesquisa; nada de ingestão nem de operação.
      const reading = (await allowed("anon")).filter((name) => !name.startsWith("api_"));
      expect(reading).toEqual(["normalize_search", "search_entities"]);
      expect((await allowed("anon")).filter((name) => name.startsWith("api_")).length).toBeGreaterThan(10);
      expect((await allowed("authenticated")).filter((name) => !name.startsWith("api_"))).toEqual([
        "current_app_role",
        "is_staff",
        "normalize_search",
        "search_entities",
      ]);
      // Todas as funções api_* executam com as permissões de quem lê (o RLS aplica-se).
      const definer = await c.query("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'api\\_%' and p.prosecdef");
      expect(definer.rows).toEqual([]);
      await actAs(c, "anon");
      expect(await expectFailure(c, "select public.ingest_matches('football-data.org', 'x', '[]'::jsonb)")).toMatch(/permission denied/);
      await actAsAdmin(c);
    });
  });
});
