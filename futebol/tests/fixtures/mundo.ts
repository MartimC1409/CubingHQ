import { FD_COMPETITIONS, FD_SEASON_MATCHES, FD_STANDINGS, FD_TEAMS, HL_LEAGUES_PT, HL_LINEUPS, HL_TEAMS, fdMatch, hlMatch } from "./fornecedores";

/**
 * Um «mundo» de teste: os fornecedores (e a app) respondem conforme o estado do jogo naquele momento.
 * Usado pelo teste do worker (tests/db/worker.test.ts) e pelo ensaio com dados reais (tests/e2e-real).
 * Valores inventados; a forma das respostas é a documentada pelos fornecedores.
 */

export const KICKOFF = "2026-12-19T20:30:00Z";
export const at = (iso: string) => new Date(iso);

export interface World {
  fd1003: ReturnType<typeof fdMatch>;
  hl7001: ReturnType<typeof hlMatch>;
  hlEvents: unknown[];
  failing: Set<string>;
  calls: string[];
  revalidations: { secret: string | null; tags: string[] }[];
}

export function world(): World {
  return {
    fd1003: fdMatch(1003, KICKOFF, FD_TEAMS.ventania, FD_TEAMS.serra, "TIMED"),
    hl7001: hlMatch(7001, "2026-12-19T20:30:00.000Z", HL_TEAMS.ventania, HL_TEAMS.serra, 501, { description: "Not started", clock: null, score: { current: null, penalties: null } }),
    hlEvents: [],
    failing: new Set(),
    calls: [],
    revalidations: [],
  };
}

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * Fornecedores e app falsos, com o estado do «mundo» naquele momento.
 * `passthrough`: pedidos a estes anfitriões seguem para a rede (ex.: a app local no ensaio de ponta a ponta).
 */
export function router(w: World, passthrough: string[] = []) {
  return async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    if (passthrough.includes(url.host)) return fetch(input, init);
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

