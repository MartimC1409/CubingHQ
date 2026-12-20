import { describe, expect, it } from "vitest";
import { actAsAdmin, expectFailure, inTx, seedMatch } from "./ajuda";

describe("Regras de dados", () => {
  it("dados de demonstração nunca entram na base de dados", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      expect(await expectFailure(c, "update public.matches set source = 'demo' where id = $1", [seed.matchId])).toMatch(
        /data_source/,
      );
    });
  });

  it("um jogo não pode opor uma equipa a si própria e o resultado vem aos pares", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      expect(await expectFailure(c, "update public.matches set away_team_id = home_team_id where id = $1", [seed.matchId])).toMatch(
        /check constraint/,
      );
      expect(await expectFailure(c, "update public.matches set home_score = 1 where id = $1", [seed.matchId])).toMatch(
        /check constraint/,
      );
    });
  });

  it("a versão do jogo sobe só quando muda o que se vê", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      const v = async () => (await c.query<{ version: string }>("select version from public.matches where id = $1", [seed.matchId])).rows[0]!.version;
      expect(await v()).toBe("1");
      await c.query("update public.matches set status = 'first_half', minute = 3, home_score = 0, away_score = 0 where id = $1", [seed.matchId]);
      expect(await v()).toBe("2");
      await c.query("update public.matches set fetched_at = now() where id = $1", [seed.matchId]);
      expect(await v()).toBe("2");
      await c.query("update public.matches set home_score = 1 where id = $1", [seed.matchId]);
      expect(await v()).toBe("3");
    });
  });

  it("ingestão repetida não duplica eventos nem classificações", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      const upsertEvent = `insert into public.match_events (match_id, event_key, type, side, minute, player_name, source)
        values ($1, 'hl:goal:23:casa', 'goal', 'home', 23, 'Marcador', 'highlightly')
        on conflict (match_id, event_key) do update set minute = excluded.minute, player_name = excluded.player_name`;
      await c.query(upsertEvent, [seed.matchId]);
      await c.query(upsertEvent, [seed.matchId]);
      const events = await c.query("select * from public.match_events where match_id = $1", [seed.matchId]);
      expect(events.rowCount).toBe(1);

      const upsertStanding = `insert into public.standings (season_id, kind, team_id, position, played, won, drawn, lost, goals_for, goals_against, points, computed, source)
        values ($1, 'total', $2, 1, 1, 1, 0, 0, 2, 0, 3, true, 'football-data.org')
        on conflict (season_id, stage_id, group_id, kind, team_id) do update set points = excluded.points`;
      await c.query(upsertStanding, [seed.seasonId, seed.homeId]);
      await c.query(upsertStanding, [seed.seasonId, seed.homeId]);
      const standings = await c.query("select * from public.standings where season_id = $1", [seed.seasonId]);
      expect(standings.rowCount).toBe(1);
    });
  });

  it("golo anulado pelo VAR fica registado como cancelado (não desaparece)", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      await c.query(
        `insert into public.match_events (match_id, event_key, type, side, minute, source) values ($1, 'k1', 'goal', 'away', 70, 'highlightly')`,
        [seed.matchId],
      );
      await c.query(`update public.match_events set cancelled = true where match_id = $1 and event_key = 'k1'`, [seed.matchId]);
      const row = await c.query<{ cancelled: boolean }>("select cancelled from public.match_events where match_id = $1", [seed.matchId]);
      expect(row.rows[0]?.cancelled).toBe(true);
    });
  });

  it("estatística desconhecida fica ausente, nunca 0", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      await c.query(
        `insert into public.team_match_stats (match_id, side, stats, source) values ($1, 'home', '{"remates": 12}', 'highlightly')`,
        [seed.matchId],
      );
      const row = await c.query<{ posse: string | null }>(
        "select stats ->> 'posse' as posse from public.team_match_stats where match_id = $1",
        [seed.matchId],
      );
      expect(row.rows[0]?.posse).toBeNull();
    });
  });
});

describe("Menores (secção 11)", () => {
  it("competição de formação: aceita resultado e classificação, recusa dados de jogadores", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c, { minors: true });
      await c.query("update public.matches set status = 'finished', home_score = 2, away_score = 2 where id = $1", [seed.matchId]);
      await c.query(
        `insert into public.standings (season_id, kind, team_id, position, played, won, drawn, lost, goals_for, goals_against, points, computed, source)
         values ($1, 'total', $2, 1, 1, 0, 1, 0, 2, 2, 1, true, 'comunidade')`,
        [seed.seasonId, seed.homeId],
      );
      expect(
        await expectFailure(
          c,
          `insert into public.match_events (match_id, event_key, type, side, player_name, source) values ($1, 'm1', 'goal', 'home', 'Nome', 'comunidade')`,
          [seed.matchId],
        ),
      ).toMatch(/formação/);
      const lineup = await c.query<{ id: string }>(
        `insert into public.lineups (match_id, side, status, source) values ($1, 'home', 'confirmado', 'comunidade') returning id`,
        [seed.matchId],
      );
      expect(
        await expectFailure(
          c,
          `insert into public.lineup_players (lineup_id, player_name, is_starter) values ($1, 'Nome', true)`,
          [lineup.rows[0]!.id],
        ),
      ).toMatch(/formação/);
      expect(
        await expectFailure(
          c,
          `insert into public.player_match_stats (match_id, player_name, side, source) values ($1, 'Nome', 'home', 'comunidade')`,
          [seed.matchId],
        ),
      ).toMatch(/formação/);
    });
  });

  it("ficha criada pela comunidade: sem data de nascimento, sem rating, sem percentis, fora da formação", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      const youth = await seedMatch(c, { minors: true });
      expect(
        await expectFailure(
          c,
          `insert into public.players (slug, name, community_created, birth_date) values ('com-1', 'Nome', true, '2010-01-01')`,
        ),
      ).toMatch(/check constraint/);
      const p = await c.query<{ id: string }>(
        `insert into public.players (slug, name, community_created) values ('com-2', 'Nome', true) returning id`,
      );
      const playerId = p.rows[0]!.id;
      expect(
        await expectFailure(
          c,
          `insert into public.player_match_stats (match_id, player_id, player_name, side, rating, rating_kind, source) values ($1, $2, 'Nome', 'home', 7.0, 'proprio', 'comunidade')`,
          [seed.matchId, playerId],
        ),
      ).toMatch(/rating/);
      expect(
        await expectFailure(
          c,
          `insert into public.player_percentiles (player_id, season_id, position_group, metric, value, percentile, sample_size, min_minutes) values ($1, $2, 'M', 'passes', 1, 50, 20, 450)`,
          [playerId, seed.seasonId],
        ),
      ).toMatch(/percentis/);
      expect(
        await expectFailure(
          c,
          `insert into public.squad_memberships (player_id, team_id, season_id) values ($1, $2, $3)`,
          [playerId, youth.homeId, youth.seasonId],
        ),
      ).toMatch(/formação/);
      await c.query(`insert into public.squad_memberships (player_id, team_id, season_id) values ($1, $2, $3)`, [
        playerId,
        seed.homeId,
        seed.seasonId,
      ]);
    });
  });

  it("um jogador pode ter dois clubes na mesma época", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      const p = await c.query<{ id: string }>(`insert into public.players (slug, name) values ('transf-1', 'Transferido') returning id`);
      await c.query(`insert into public.squad_memberships (player_id, team_id, season_id) values ($1, $2, $4), ($1, $3, $4)`, [
        p.rows[0]!.id,
        seed.homeId,
        seed.awayId,
        seed.seasonId,
      ]);
      const rows = await c.query("select * from public.squad_memberships where player_id = $1", [p.rows[0]!.id]);
      expect(rows.rowCount).toBe(2);
    });
  });
});

describe("Operação", () => {
  it("o bloqueio impede duas cópias da mesma tarefa e expira", async () => {
    await inTx(async (c) => {
      const lock = async (holder: string, ttl = 60) =>
        (await c.query<{ ok: boolean }>("select public.acquire_job_lock('ao-vivo', $1, $2) as ok", [holder, ttl])).rows[0]!.ok;
      expect(await lock("worker-1")).toBe(true);
      expect(await lock("worker-2")).toBe(false);
      expect(await lock("worker-1")).toBe(true);
      await c.query("update public.job_locks set locked_until = now() - interval '1 second' where key = 'ao-vivo'");
      expect(await lock("worker-2")).toBe(true);
      await c.query("select public.release_job_lock('ao-vivo', 'worker-2')");
      expect(await lock("worker-3")).toBe(true);
    });
  });

  it("a quota diária guarda pedidos para as prioridades mais altas", async () => {
    await inTx(async (c) => {
      const reserve = async (floor: number) =>
        (await c.query<{ ok: boolean }>("select public.reserve_api_quota('highlightly', '2026-12-20', 5, $1) as ok", [floor])).rows[0]!.ok;
      // Prioridade baixa (reserva 2): só 3 dos 5 pedidos.
      expect([await reserve(2), await reserve(2), await reserve(2), await reserve(2)]).toEqual([true, true, true, false]);
      // Ao vivo (reserva 0): usa os 2 restantes e para.
      expect([await reserve(0), await reserve(0), await reserve(0)]).toEqual([true, true, false]);
      const used = await c.query<{ used: number }>("select used from public.api_quota_counters where source = 'highlightly'");
      expect(used.rows[0]?.used).toBe(5);
      // Limite abaixo da reserva logo no primeiro pedido: recusado sem deixar contador.
      const first = await c.query<{ ok: boolean }>("select public.reserve_api_quota('football-data.org', '2026-12-20', 1, 1) as ok");
      expect(first.rows[0]?.ok).toBe(false);
      const none = await c.query("select * from public.api_quota_counters where source = 'football-data.org'");
      expect(none.rowCount).toBe(0);
    });
  });
});

describe("Pesquisa", () => {
  it("tolera acentos, gralhas, alcunhas e nomes antigos", async () => {
    await inTx(async (c) => {
      await c.query(`insert into public.teams (slug, name, short_name, city, aliases, former_names) values
        ('vitoria-sc-t', 'Vitória Sport Clube', 'Vitória SC', 'Guimarães', '{Vitória de Guimarães}', '{}'),
        ('vitoria-fc-t', 'Vitória Futebol Clube', 'Vitória FC', 'Setúbal', '{Vitória de Setúbal}', '{}'),
        ('benfica-t', 'Sport Lisboa e Benfica', 'Benfica', 'Lisboa', '{}', '{}'),
        ('renomeado-t', 'Clube Novo Nome', 'Novo Nome', null, '{}', '{Clube Nome Antigo}')`);
      await actAsAdmin(c);
      const search = async (q: string) =>
        (await c.query<{ slug: string }>("select slug from public.search_entities($1, 5)", [q])).rows.map((r) => r.slug);
      expect((await search("guimaraes"))[0]).toBe("vitoria-sc-t");
      expect((await search("Benfca"))[0]).toBe("benfica-t");
      expect((await search("SETUBAL"))[0]).toBe("vitoria-fc-t");
      expect(await search("vitoria")).toEqual(expect.arrayContaining(["vitoria-sc-t", "vitoria-fc-t"]));
      expect((await search("nome antigo"))[0]).toBe("renomeado-t");
      expect(await search("x")).toEqual([]);
    });
  });
});
