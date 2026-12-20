import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error("TEST_DATABASE_URL não definido: corre «npm run test:db», que cria uma base de dados descartável.");
}

export const pool = new pg.Pool({ connectionString: url, max: 4 });
afterAll(async () => {
  await pool.end();
});

export type Role = "anon" | "authenticated" | "service_role";

/** Corre fn numa transação que é sempre desfeita no fim: cada teste parte da base de dados limpa. */
export async function inTx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    return await fn(client);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/** Passa a agir como um papel do Supabase (como faz o PostgREST com o JWT do pedido). */
export async function actAs(c: pg.PoolClient, role: Role, userId?: string): Promise<void> {
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify(userId ? { sub: userId, role } : { role }),
  ]);
  await c.query(`set local role ${role}`);
}

/** Volta a superutilizador (para preparar dados dentro da mesma transação). */
export async function actAsAdmin(c: pg.PoolClient): Promise<void> {
  await c.query("reset role");
  await c.query(`select set_config('request.jwt.claims', '', true)`);
}

/** Executa uma instrução que tem de falhar; devolve a mensagem de erro. Usa um savepoint para a transação continuar. */
export async function expectFailure(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<string> {
  await c.query("savepoint falha_esperada");
  try {
    await c.query(sql, params);
  } catch (error) {
    await c.query("rollback to savepoint falha_esperada");
    return error instanceof Error ? error.message : String(error);
  }
  await c.query("release savepoint falha_esperada");
  throw new Error(`Era esperado um erro e não houve: ${sql}`);
}

export async function createUser(c: pg.PoolClient, role: "user" | "club" | "moderator" | "admin" = "user"): Promise<string> {
  const id = randomUUID();
  await c.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@teste.invalid`]);
  if (role !== "user") await c.query("update public.profiles set role = $2 where id = $1", [id, role]);
  return id;
}

export interface Seed {
  competitionId: string;
  seasonId: string;
  homeId: string;
  awayId: string;
  matchId: string;
}

let counter = 0;

/** Competição, época, duas equipas e um jogo — nomes de teste, nunca mostrados na app. */
export async function seedMatch(c: pg.PoolClient, options: { minors?: boolean } = {}): Promise<Seed> {
  counter += 1;
  const n = `${counter}-${randomUUID().slice(0, 8)}`;
  const comp = await c.query<{ id: string }>(
    `insert into public.competitions (slug, name, short_name, scope, type, minors)
     values ($1, $2, $3, 'portugal', 'league', $4) returning id`,
    [`comp-${n}`, `Competição de teste ${n}`, `CT ${n}`, options.minors ?? false],
  );
  const competitionId = comp.rows[0]!.id;
  const season = await c.query<{ id: string }>(
    `insert into public.seasons (competition_id, label, is_current) values ($1, '2026/27', true) returning id`,
    [competitionId],
  );
  const seasonId = season.rows[0]!.id;
  const teams = await c.query<{ id: string }>(
    `insert into public.teams (slug, name, short_name) values ($1, $2, $3), ($4, $5, $6) returning id`,
    [`casa-${n}`, `Equipa Casa ${n}`, `Casa ${n}`, `fora-${n}`, `Equipa Fora ${n}`, `Fora ${n}`],
  );
  const homeId = teams.rows[0]!.id;
  const awayId = teams.rows[1]!.id;
  const match = await c.query<{ id: string }>(
    `insert into public.matches (slug, season_id, kickoff, status, home_team_id, away_team_id, source)
     values ($1, $2, '2026-12-20T20:30:00Z', 'scheduled', $3, $4, 'football-data.org') returning id`,
    [`jogo-${n}`, seasonId, homeId, awayId],
  );
  return { competitionId, seasonId, homeId, awayId, matchId: match.rows[0]!.id };
}
