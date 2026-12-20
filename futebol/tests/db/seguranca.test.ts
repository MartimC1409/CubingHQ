import { describe, expect, it } from "vitest";
import { actAs, actAsAdmin, createUser, expectFailure, inTx, pool, seedMatch } from "./ajuda";

describe("RLS e permissões", () => {
  it("todas as tabelas do esquema public têm RLS ativo", async () => {
    const { rows } = await pool.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`,
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("anon lê jogos mas não escreve", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      await actAs(c, "anon");
      const read = await c.query("select id from public.matches where id = $1", [seed.matchId]);
      expect(read.rowCount).toBe(1);
      expect(await expectFailure(c, "update public.matches set home_score = 9, away_score = 0 where id = $1", [seed.matchId]))
        .toMatch(/permission denied/);
      expect(await expectFailure(c, "delete from public.matches where id = $1", [seed.matchId])).toMatch(/permission denied/);
      expect(
        await expectFailure(c, "insert into public.teams (slug, name, short_name) values ('x', 'X', 'X')"),
      ).toMatch(/permission denied/);
    });
  });

  it("tabelas de operação ficam invisíveis para anon e authenticated", async () => {
    await inTx(async (c) => {
      const user = await createUser(c);
      for (const role of ["anon", "authenticated"] as const) {
        await actAs(c, role, role === "authenticated" ? user : undefined);
        for (const table of ["external_ids", "sync_jobs", "job_locks", "api_usage", "api_quota_counters", "manual_overrides", "source_conflicts", "audit_log", "moderation_actions"]) {
          expect(await expectFailure(c, `select * from public.${table} limit 1`)).toMatch(/permission denied/);
        }
        await actAsAdmin(c);
      }
    });
  });

  it("as funções de operação não podem ser chamadas pelo browser", async () => {
    await inTx(async (c) => {
      await actAs(c, "anon");
      expect(await expectFailure(c, "select public.acquire_job_lock('x', 'y', 60)")).toMatch(/permission denied/);
      expect(await expectFailure(c, "select public.reserve_api_quota('highlightly', current_date, 100, 0)")).toMatch(/permission denied/);
      const search = await c.query("select * from public.search_entities('teste', 5)");
      expect(Array.isArray(search.rows)).toBe(true);
    });
  });

  it("cada utilizador só vê e altera os seus favoritos", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      const a = await createUser(c);
      const b = await createUser(c);

      await actAs(c, "authenticated", a);
      await c.query("insert into public.favorites (user_id, entity_type, entity_id) values ($1, 'team', $2)", [a, seed.homeId]);
      expect(
        await expectFailure(c, "insert into public.favorites (user_id, entity_type, entity_id) values ($1, 'team', $2)", [b, seed.homeId]),
      ).toMatch(/row-level security/);

      await actAsAdmin(c);
      await actAs(c, "authenticated", b);
      const seen = await c.query("select * from public.favorites");
      expect(seen.rowCount).toBe(0);
      const deleted = await c.query("delete from public.favorites where user_id = $1", [a]);
      expect(deleted.rowCount).toBe(0);

      await actAsAdmin(c);
      await actAs(c, "anon");
      expect(await expectFailure(c, "select * from public.favorites")).toMatch(/permission denied/);
    });
  });

  it("o utilizador não muda o próprio papel, mas muda o nome", async () => {
    await inTx(async (c) => {
      const a = await createUser(c);
      await actAs(c, "authenticated", a);
      const own = await c.query<{ role: string }>("select role from public.profiles where id = $1", [a]);
      expect(own.rows[0]?.role).toBe("user");
      expect(await expectFailure(c, "update public.profiles set role = 'admin' where id = $1", [a])).toMatch(/permission denied/);
      expect(await expectFailure(c, "update public.profiles set club_team_id = null where id = $1", [a])).toMatch(/permission denied/);
      const updated = await c.query("update public.profiles set display_name = 'Adepto' where id = $1", [a]);
      expect(updated.rowCount).toBe(1);
    });
  });

  it("o perfil é criado com a conta e não é visível a outros", async () => {
    await inTx(async (c) => {
      const a = await createUser(c);
      const b = await createUser(c);
      await actAs(c, "authenticated", b);
      const other = await c.query("select * from public.profiles where id = $1", [a]);
      expect(other.rowCount).toBe(0);
      const own = await c.query("select * from public.profiles where id = $1", [b]);
      expect(own.rowCount).toBe(1);
    });
  });

  it("submissões de resultado: cria as próprias, não se faz passar por clube, moderador vê todas", async () => {
    await inTx(async (c) => {
      const seed = await seedMatch(c);
      const a = await createUser(c);
      const b = await createUser(c);
      const mod = await createUser(c, "moderator");

      await actAs(c, "authenticated", a);
      await c.query(
        "insert into public.result_submissions (match_id, user_id, home_score, away_score) values ($1, $2, 2, 1)",
        [seed.matchId, a],
      );
      expect(
        await expectFailure(
          c,
          "insert into public.result_submissions (match_id, user_id, home_score, away_score) values ($1, $2, 2, 1)",
          [seed.matchId, b],
        ),
      ).toMatch(/row-level security/);
      expect(
        await expectFailure(
          c,
          "insert into public.result_submissions (match_id, user_id, club_side, home_score, away_score) values ($1, $2, 'home', 2, 1)",
          [seed.matchId, a],
        ),
      ).toMatch(/row-level security/);

      await actAsAdmin(c);
      await actAs(c, "authenticated", b);
      expect((await c.query("select * from public.result_submissions")).rowCount).toBe(0);

      await actAsAdmin(c);
      await actAs(c, "authenticated", mod);
      expect((await c.query("select * from public.result_submissions")).rowCount).toBe(1);
    });
  });

  it("fichas escondidas e colunas internas não são públicas", async () => {
    await inTx(async (c) => {
      await c.query(
        `insert into public.players (slug, name, hidden) values ('visivel-x', 'Jogador Visível', false), ('escondido-x', 'Jogador Escondido', true)`,
      );
      await c.query(
        `insert into public.news_sources (slug, name, scope, language, homepage, enabled, etag) values ('fonte-x', 'Fonte X', 'portugal', 'pt', 'https://exemplo.invalid', true, 'abc')`,
      );
      await actAs(c, "anon");
      const players = await c.query<{ slug: string }>("select slug from public.players where slug in ('visivel-x', 'escondido-x')");
      expect(players.rows.map((r) => r.slug)).toEqual(["visivel-x"]);
      const found = await c.query<{ slug: string }>("select slug from public.search_entities('jogador escondido', 10)");
      expect(found.rows.map((r) => r.slug)).not.toContain("escondido-x");
      expect(await expectFailure(c, "select etag from public.news_sources")).toMatch(/permission denied/);
      const names = await c.query("select name from public.news_sources where slug = 'fonte-x'");
      expect(names.rowCount).toBe(1);
    });
  });
});
