import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import { LOCK_KEY, runTick, type TickOptions, type TickReport } from "@/ingestion/worker";
import { FD_COMPETITIONS, FD_SEASON_MATCHES, FD_STANDINGS, FD_TEAMS, HL_EVENTS_7001, HL_LEAGUES_PT, HL_LINEUPS, HL_TEAMS, fdMatch, hlMatch } from "../fixtures/fornecedores";
import { actAs, inTx } from "./ajuda";

/**
 * O worker inteiro contra o Postgres: adaptadores reais sobre respostas gravadas dos fornecedores,
 * planeamento, orçamento, funções SQL de ingestão e invalidação da cache, ao longo de um dia de jogo.
 */

const KICKOFF = "2026-12-19T20:30:00Z";
const at = (iso: string) => new Date(iso);

interface World {
  fd1003: ReturnType<typeof fdMatch>;
  hl7001: ReturnType<typeof hlMatch>;
  hlEvents: unknown[];
  failing: Set<string>;
  calls: string[];
  revalidations: { secret: string | null; tags: string[] }[];
}

function world(): World {
  return {
    fd1003: fdMatch(1003, KICKOFF, FD_TEAMS.ventania, FD_TEAMS.serra, "TIMED"),
    hl7001: hlMatch(7001, "2026-12-19T20:30:00.000Z", HL_TEAMS.ventania, HL_TEAMS.serra, 501, { description: "Not started", clock: null, score: { current: null, penalties: null } }),
    hlEvents: [],
    failing: new Set(),
    calls: [],
    revalidations: [],
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Fornecedores e app falsos, com o estado do «mundo» naquele momento. */
function router(w: World) {
  return async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const key = `${url.host}${url.pathname}`;
    w.calls.push(`${key}${url.search}`);
    if (w.failing.has(key)) return json({ message: "erro do fornecedor" }, 500);
    const q = url.searchParams;
    const fdAll = [...FD_SEASON_MATCHES.matches.filter((m) => m.id !== 1003), w.fd1003];
    switch (key) {
      case "api.football-data.org/v4/competitions":
        return json(FD_COMPETITIONS);
      case "api.football-data.org/v4/competitions/9001/matches":
        return json({ matches: fdAll });
      case "api.football-data.org/v4/matches": {
        const from = q.get("dateFrom")!;
        const to = q.get("dateTo")!;
        return json({ matches: fdAll.filter((m) => m.utcDate.slice(0, 10) >= from && m.utcDate.slice(0, 10) < to) });
      }
      case "api.football-data.org/v4/competitions/9001/standings":
        return json(FD_STANDINGS);
      case "soccer.highlightly.net/leagues":
        return json(HL_LEAGUES_PT);
      case "soccer.highlightly.net/matches":
        return json({ data: q.get("date") === "2026-12-19" && q.get("leagueId") === "501" ? [w.hl7001] : [], pagination: { totalCount: 1, offset: 0, limit: 100 } });
      case "soccer.highlightly.net/matches/7001":
        return json([{ ...w.hl7001, events: w.hlEvents }]);
      case "soccer.highlightly.net/lineups/7001":
        return json(HL_LINEUPS);
      case "app.exemplo/api/revalidar": {
        const headers = new Headers(init?.headers);
        w.revalidations.push({ secret: headers.get("x-revalidacao-segredo"), tags: (JSON.parse(String(init?.body)) as { tags: string[] }).tags });
        return json({ ok: true });
      }
      default:
        return json({ message: "não encontrado" }, 404);
    }
  };
}

function tick(c: pg.PoolClient, w: World, now: string, extra: Partial<TickOptions> = {}): Promise<TickReport> {
  return runTick({
    rpc: new PgRpcClient(c),
    keys: { footballData: "fd-teste", highlightly: "hl-teste" },
    revalidate: { url: "https://app.exemplo", secret: "segredo-de-teste" },
    fetch: router(w),
    sleep: async () => undefined,
    now: () => at(now),
    clock: () => 0,
    holder: "teste",
    ...extra,
  });
}

const ids = (r: TickReport) => r.tasks.map((t) => `${t.id}=${t.status}`);

async function matchRow(c: pg.PoolClient) {
  const { rows } = await c.query(
    `select m.status, m.home_score, m.away_score, m.source::text as source, m.version
     from public.matches m join public.external_ids e on e.entity_id = m.id and e.entity_type = 'match'
     where e.source = 'football-data.org' and e.external_id = '1003'`,
  );
  return rows[0];
}

describe("worker de ingestão: um dia de jogo", () => {
  it("descobre, cria a época, liga a Highlightly, segue o jogo ao vivo e fecha-o sem pedidos a mais", async () => {
    await inTx(async (c) => {
      await actAs(c, "service_role");
      const w = world();

      // 18:00 — base de dados vazia: catálogo e descoberta das competições nos fornecedores.
      const t1 = await tick(c, w, "2026-12-19T18:00:00Z");
      expect(ids(t1)).toEqual(["catalogo=ok", "manutencao=ok", "descobrir:football-data.org=ok", "descobrir:highlightly=ok"]);
      const sources = await c.query(
        `select cs.source::text, cs.role, cs.external_id, cs.season_param from public.competition_sources cs
         join public.competitions co on co.id = cs.competition_id where co.slug = 'liga-portugal' order by cs.role`,
      );
      expect(sources.rows).toEqual([
        { source: "football-data.org", role: "primary", external_id: "9001", season_param: null },
        { source: "highlightly", role: "secondary", external_id: "501", season_param: "2026" },
      ]);
      // Só a Liga Portugal ficou ativa (a «Liga Inventada» não está no catálogo).
      expect((await c.query("select slug from public.competitions where active")).rows).toEqual([{ slug: "liga-portugal" }]);
      expect((await c.query("select label, is_current from public.seasons")).rows).toEqual([{ label: "2026/27", is_current: true }]);

      // 18:01 — classificação e época inteira (dois pedidos à football-data.org).
      const t2 = await tick(c, w, "2026-12-19T18:01:00Z");
      expect(ids(t2)).toEqual(["classificacao:liga-portugal=ok", "epoca:liga-portugal=ok"]);
      expect((await c.query("select count(*)::int as n from public.matches")).rows[0].n).toBe(5);

      // 18:02 — liga o jogo de hoje à Highlightly.
      const t3 = await tick(c, w, "2026-12-19T18:02:00Z");
      expect(ids(t3)).toEqual(["hl-dia:liga-portugal:2026-12-19=ok"]);
      expect((await c.query("select count(*)::int as n from public.match_source_state where source = 'highlightly'")).rows[0].n).toBe(1);

      // 20:05 — 25 min antes do início: onzes.
      const t4 = await tick(c, w, "2026-12-19T20:05:00Z");
      expect(ids(t4)).toEqual(["onzes:ventania-ac-serra-2026-12-19=ok"]);
      expect((await c.query("select count(*)::int as n from public.lineups where status = 'confirmado'")).rows[0].n).toBe(2);

      // 20:45 — a decorrer. A football-data.org (com atraso) ainda diz 0-0; a Highlightly já tem o golo dos 12'.
      w.fd1003 = fdMatch(1003, KICKOFF, FD_TEAMS.ventania, FD_TEAMS.serra, "IN_PLAY", { winner: null, duration: "REGULAR", fullTime: { home: 0, away: 0 }, halfTime: { home: null, away: null } });
      w.hl7001 = { ...w.hl7001, state: { description: "First half", clock: 15, score: { current: "1 - 0", penalties: null } } };
      w.hlEvents = HL_EVENTS_7001.slice(0, 1);
      const t5 = await tick(c, w, "2026-12-19T20:45:00Z");
      expect(ids(t5)).toEqual(["ao-vivo:football-data.org:2026-12-19=ok", "ao-vivo:highlightly:liga-portugal:2026-12-19=ok", "golo:ventania-ac-serra-2026-12-19=ok"]);
      expect(await matchRow(c)).toMatchObject({ status: "first_half", home_score: 1, away_score: 0, source: "highlightly" });
      expect((await c.query("select count(*)::int as n from public.match_events")).rows[0].n).toBe(1);
      // A app é avisada do que mudou (etiquetas de cache), com o segredo.
      const tags = w.revalidations.at(-1)!;
      expect(tags.secret).toBe("segredo-de-teste");
      expect(tags.tags).toEqual(expect.arrayContaining(["jogo:ventania-ac-serra-2026-12-19", "jogos:2026-12-19", "competicao:liga-portugal", "classificacao:liga-portugal", "equipa:ventania", "equipa:ac-serra"]));

      // 22:35 — fim do jogo nas duas fontes: detalhe final (uma vez) e classificação.
      w.fd1003 = FD_SEASON_MATCHES.matches.find((m) => m.id === 1003)!;
      w.hl7001 = { ...w.hl7001, state: { description: "Finished", clock: 90, score: { current: "2 - 1", penalties: null } } };
      w.hlEvents = HL_EVENTS_7001;
      const t6 = await tick(c, w, "2026-12-19T22:35:00Z");
      expect(ids(t6)).toEqual([
        "ao-vivo:football-data.org:2026-12-19=ok",
        "ao-vivo:highlightly:liga-portugal:2026-12-19=ok",
        "detalhe-final:ventania-ac-serra-2026-12-19=ok",
        "classificacao:liga-portugal=ok",
      ]);
      expect(await matchRow(c)).toMatchObject({ status: "finished", home_score: 2, away_score: 1 });
      expect((await c.query("select count(*)::int as n from public.match_events where not cancelled")).rows[0].n).toBe(4);

      // 22:36 — nada a fazer: o jogo está fechado nas duas fontes e a classificação em dia.
      const t7 = await tick(c, w, "2026-12-19T22:36:00Z");
      expect(ids(t7)).toEqual([]);

      // 23:36 — 1 h depois do fim: verificação do resultado e nova leitura da classificação.
      const t8 = await tick(c, w, "2026-12-19T23:36:00Z");
      expect(ids(t8)).toEqual(["verificar:football-data.org:2026-12-19=ok", "classificacao:liga-portugal=ok"]);

      // Pedidos: 8 à football-data.org e 7 à Highlightly (100 por dia). Nenhum repetido sem motivo.
      const usage = await c.query("select source::text, count(*)::int as n from public.api_usage group by 1 order by 1");
      expect(usage.rows).toEqual([
        { source: "football-data.org", n: 8 },
        { source: "highlightly", n: 7 },
      ]);
      const quota = await c.query("select source::text, used from public.api_quota_counters where day = '2026-12-19' order by 1");
      expect(quota.rows).toEqual([
        { source: "football-data.org", used: 8 },
        { source: "highlightly", used: 7 },
      ]);
      // Cada execução fica registada, e o cadeado é sempre libertado.
      expect((await c.query("select count(*)::int as n from public.sync_jobs where kind = 'execucao' and status = 'ok'")).rows[0].n).toBe(8);
      expect((await c.query("select count(*)::int as n from public.job_locks")).rows[0].n).toBe(0);
    });
  });

  it("não corre se outra execução tiver o cadeado", async () => {
    await inTx(async (c) => {
      await actAs(c, "service_role");
      await c.query("select public.acquire_job_lock($1, 'outra', 150)", [LOCK_KEY]);
      const w = world();
      const report = await tick(c, w, "2026-12-19T18:00:00Z");
      expect(report).toMatchObject({ status: "skipped", tasks: [] });
      expect(w.calls).toEqual([]);
    });
  });

  it("uma falha do fornecedor fica registada, não insiste na mesma execução e só se repete 30 min depois", async () => {
    await inTx(async (c) => {
      await actAs(c, "service_role");
      const w = world();
      await tick(c, w, "2026-12-19T18:00:00Z");
      w.failing.add("api.football-data.org/v4/competitions/9001/standings");
      const t2 = await tick(c, w, "2026-12-19T18:01:00Z");
      expect(t2.status).toBe("error");
      expect(t2.tasks.map((t) => [t.id, t.status])).toEqual([
        ["classificacao:liga-portugal", "error"],
        ["epoca:liga-portugal", "skipped"],
      ]);
      // Com 500, o cliente tenta 4 vezes (com espera crescente) e depois desiste nesta execução.
      expect(w.calls.filter((u) => u.includes("standings"))).toHaveLength(4);
      const t3 = await tick(c, w, "2026-12-19T18:02:00Z");
      expect(t3.tasks.map((t) => t.id)).toEqual(["epoca:liga-portugal"]);
      w.failing.clear();
      const t4 = await tick(c, w, "2026-12-19T18:32:00Z");
      expect(t4.tasks.map((t) => t.id)).toContain("classificacao:liga-portugal");
    });
  });

  it("o pacote da Edge Function corre o mesmo worker pela API REST, com a chave secreta só no cabeçalho apikey", async () => {
    const root = resolve(import.meta.dirname, "../..");
    execFileSync(process.execPath, [resolve(root, "node_modules/tsx/dist/cli.mjs"), resolve(root, "scripts/build-worker.ts")], { cwd: root, stdio: "pipe" });
    const bundle = (await import(pathToFileURL(resolve(root, "supabase/functions/ingestao/worker.bundle.js")).href)) as typeof import("@/ingestion/edge");

    await inTx(async (c) => {
      await actAs(c, "service_role");
      const w = world();
      const rpc = new PgRpcClient(c);
      const rest = { calls: 0, badHeaders: 0 };
      const providers = router(w);
      // PostgREST falso: valida os cabeçalhos e passa a chamada à mesma função SQL.
      const fetchImpl = async (input: string, init?: RequestInit) => {
        const url = new URL(input);
        if (url.host === "projeto.supabase.co" && url.pathname.startsWith("/rest/v1/rpc/")) {
          rest.calls++;
          const headers = new Headers(init?.headers);
          if (headers.get("apikey") !== "sb_secret_teste" || headers.has("authorization")) rest.badHeaders++;
          const result = await rpc.call(url.pathname.slice("/rest/v1/rpc/".length), JSON.parse(String(init?.body)) as Record<string, unknown>);
          return result === null ? new Response(null, { status: 204 }) : json(result);
        }
        return providers(input, init);
      };
      const env: Record<string, string> = {
        INGESTAO_SEGREDO: "s".repeat(48),
        SUPABASE_URL: "https://projeto.supabase.co",
        SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_teste" }),
        FOOTBALL_DATA_API_KEY: "fd-teste",
        HIGHLIGHTLY_API_KEY: "hl-teste",
      };
      const req = new Request("https://projeto.supabase.co/functions/v1/ingestao", {
        method: "POST",
        headers: { "x-ingestao-segredo": env.INGESTAO_SEGREDO!, "Content-Type": "application/json" },
        body: JSON.stringify({ esperar: true }),
      });
      const res = await bundle.handleIngestRequest(req, { env: (n) => env[n], waitUntil: () => undefined }, { fetch: fetchImpl });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { status: string; tasks: { id: string; status: string }[] };
      expect(body.status).toBe("ok");
      expect(body.tasks.map((t) => t.id)).toEqual(expect.arrayContaining(["catalogo", "descobrir:football-data.org", "descobrir:highlightly"]));
      expect(rest.calls).toBeGreaterThan(5);
      expect(rest.badHeaders).toBe(0);
      expect((await c.query("select count(*)::int as n from public.competition_sources")).rows[0].n).toBe(2);
    });
  });
});
