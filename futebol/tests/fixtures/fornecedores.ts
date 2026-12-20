/**
 * Respostas de teste com a FORMA documentada pelos fornecedores e VALORES inventados
 * (clubes, IDs e resultados fictícios). Não são respostas reais: servem para testar os
 * adaptadores e a auditoria sem rede. As respostas reais validam-se com `npm run auditar`.
 */

export const FD_TEAMS = {
  ventania: { id: 1, name: "Clube Desportivo Ventania", shortName: "Ventania", tla: "VEN", crest: null },
  serra: { id: 2, name: "Atlético Clube da Serra", shortName: "AC Serra", tla: "SER", crest: null },
  ribeira: { id: 3, name: "Sporting Clube da Ribeira", shortName: "SC Ribeira", tla: "RIB", crest: null },
};

type FdTeam = (typeof FD_TEAMS)[keyof typeof FD_TEAMS];

export function fdMatch(
  id: number,
  utcDate: string,
  home: FdTeam,
  away: FdTeam,
  status: string,
  score: Record<string, unknown> = { winner: null, duration: "REGULAR", fullTime: { home: null, away: null }, halfTime: { home: null, away: null } },
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    utcDate,
    status,
    matchday: 15,
    stage: "REGULAR_SEASON",
    group: null,
    lastUpdated: "2026-12-19T22:40:00Z",
    competition: { id: 9001, name: "Primeira Liga", code: "PPL", type: "LEAGUE", emblem: null },
    season: { id: 77, startDate: "2026-08-08", endDate: "2027-05-23", currentMatchday: 15 },
    area: { id: 1, name: "Portugal", code: "POR" },
    homeTeam: home,
    awayTeam: away,
    score,
    ...extra,
  };
}

const ft = (home: number, away: number, winner: string, ht = { home: 0, away: 0 }) => ({ winner, duration: "REGULAR", fullTime: { home, away }, halfTime: ht });

export const FD_SEASON_MATCHES = {
  matches: [
    fdMatch(1001, "2026-11-01T15:00:00Z", FD_TEAMS.ventania, FD_TEAMS.ribeira, "FINISHED", ft(1, 1, "DRAW")),
    fdMatch(1002, "2026-11-08T15:00:00Z", FD_TEAMS.serra, FD_TEAMS.ventania, "FINISHED", ft(2, 0, "HOME_TEAM")),
    fdMatch(1003, "2026-12-19T20:30:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "FINISHED", ft(2, 1, "HOME_TEAM", { home: 1, away: 0 })),
    fdMatch(1004, "2027-01-04T18:00:00Z", FD_TEAMS.ribeira, FD_TEAMS.serra, "TIMED"),
    fdMatch(1005, "2027-01-11T12:00:00Z", FD_TEAMS.serra, FD_TEAMS.ribeira, "SCHEDULED"),
  ],
};

export const FD_COMPETITIONS = {
  count: 2,
  competitions: [
    { id: 9001, name: "Primeira Liga", code: "PPL", type: "LEAGUE", emblem: null, area: { id: 1, name: "Portugal", code: "POR" }, currentSeason: { id: 77, startDate: "2026-08-08", endDate: "2027-05-23", currentMatchday: 15 } },
    { id: 9099, name: "Liga Inventada", code: "XXX", type: "LEAGUE", emblem: null, area: { id: 2, name: "Nenhures", code: "NEN" }, currentSeason: { id: 78, startDate: "2026-08-01", endDate: "2027-05-30", currentMatchday: 10 } },
  ],
};

const row = (position: number, team: FdTeam, form: string | null, won: number, draw: number, lost: number, gf: number, ga: number) => ({
  position,
  team,
  playedGames: won + draw + lost,
  form,
  won,
  draw,
  lost,
  points: won * 3 + draw,
  goalsFor: gf,
  goalsAgainst: ga,
  goalDifference: gf - ga,
});

export const FD_STANDINGS = {
  competition: { id: 9001, name: "Primeira Liga", code: "PPL" },
  season: { id: 77, startDate: "2026-08-08", endDate: "2027-05-23", currentMatchday: 15 },
  standings: [
    {
      stage: "REGULAR_SEASON",
      type: "TOTAL",
      group: null,
      // Forma do mais recente para o mais antigo: V (19/12), D (08/11), E (01/11).
      table: [row(1, FD_TEAMS.serra, "W,L", 1, 0, 1, 3, 2), row(2, FD_TEAMS.ventania, "W,L,D", 1, 1, 1, 3, 4), row(3, FD_TEAMS.ribeira, "D", 0, 1, 0, 1, 1)],
    },
    { stage: "REGULAR_SEASON", type: "HOME", group: null, table: [row(1, FD_TEAMS.ventania, "", 1, 1, 0, 3, 2)] },
  ],
};

// ————————————————————————— Highlightly —————————————————————————

export const HL_LEAGUES_PT = {
  data: [
    { id: 501, name: "Liga Portugal", logo: null, country: { code: "PT", name: "Portugal" }, seasons: [{ season: 2025 }, { season: 2026 }] },
    { id: 502, name: "Liga Portugal 2", logo: null, country: { code: "PT", name: "Portugal" }, seasons: [{ season: 2026 }] },
    { id: 503, name: "Taça de Portugal", logo: null, country: { code: "PT", name: "Portugal" }, seasons: [{ season: 2026 }] },
    { id: 599, name: "Campeonato Distrital Fictício", logo: null, country: { code: "PT", name: "Portugal" }, seasons: [{ season: 2026 }] },
  ],
  pagination: { totalCount: 4, offset: 0, limit: 100 },
  plan: { tier: "BASIC", message: "Some results may be hidden on the FREE tier" },
};

const hlTeam = (id: number, name: string) => ({ id, name, logo: null });
export const HL_TEAMS = {
  ventania: hlTeam(11, "CD Ventania"),
  serra: hlTeam(12, "AC Serra"),
  ribeira: hlTeam(13, "SC Ribeira"),
  lagoa: hlTeam(14, "FC Lagoa"),
};

export function hlMatch(id: number, date: string, home: ReturnType<typeof hlTeam>, away: ReturnType<typeof hlTeam>, leagueId: number, state: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    id,
    date,
    round: "Regular Season - 15",
    country: { code: "PT", name: "Portugal" },
    homeTeam: home,
    awayTeam: away,
    league: { id: leagueId, season: 2026, name: "Liga", logo: null },
    state,
    ...extra,
  };
}

const ev = (team: ReturnType<typeof hlTeam>, time: string, type: string, player: string, playerId: number, assist: string | null = null) => ({
  team,
  time,
  type,
  playerId,
  player,
  assistingPlayerId: assist ? 999 : 0,
  assist: assist ?? "0",
  substituted: null,
});

export const HL_EVENTS_7001 = [
  ev(HL_TEAMS.ventania, "12", "Goal", "Rui Inventado", 101, "Tiago Fictício"),
  // Autogolo de um jogador da equipa visitante (equipa do jogador = AC Serra), conta para o Ventania.
  ev(HL_TEAMS.serra, "40", "Own Goal", "Bruno Exemplo", 201),
  ev(HL_TEAMS.serra, "45+1", "Yellow Card", "Hugo Teste", 202),
  ev(HL_TEAMS.serra, "78", "Goal", "Nuno Amostra", 203),
];

export const HL_MATCHES_501 = {
  data: [
    hlMatch(7001, "2026-12-19T20:30:00.000Z", HL_TEAMS.ventania, HL_TEAMS.serra, 501, { description: "Finished", clock: 90, score: { current: "2 - 1", penalties: null } }),
    hlMatch(7002, "2027-01-04T18:00:00.000Z", HL_TEAMS.ribeira, HL_TEAMS.serra, 501, { description: "Not started", clock: null, score: { current: null, penalties: null } }),
  ],
  pagination: { totalCount: 2, offset: 0, limit: 100 },
  plan: { tier: "BASIC", message: "Some results may be hidden on the FREE tier" },
};

export const HL_DETAIL_7001 = [
  {
    ...HL_MATCHES_501.data[0],
    events: HL_EVENTS_7001,
    statistics: [{ team: HL_TEAMS.ventania, statistics: [{ displayName: "Shots on target", value: 5 }] }],
    venue: { name: "Estádio Inventado" },
    referee: { name: "Árbitro Fictício" },
  },
];

const lp = (id: number, name: string, number: number, position: string) => ({ id, name, number, position });
export const HL_LINEUPS = {
  homeTeam: {
    formation: "4-3-3",
    initialLineup: [
      [lp(100, "Guarda Inventado", 1, "Goalkeeper")],
      [lp(102, "Defesa A", 2, "Defender"), lp(103, "Defesa B", 4, "Defender"), lp(104, "Defesa C", 5, "Defender"), lp(105, "Defesa D", 3, "Defender")],
      [lp(106, "Médio A", 6, "Midfielder"), lp(107, "Médio B", 8, "Midfielder"), lp(108, "Médio C", 10, "Midfielder")],
      [lp(101, "Rui Inventado", 7, "Forward"), lp(109, "Avançado B", 9, "Forward"), lp(110, "Avançado C", 11, "Forward")],
    ],
    substitutes: [lp(111, "Suplente A", 12, "Goalkeeper")],
  },
  awayTeam: {
    formation: "4-4-2",
    initialLineup: [[lp(200, "Guarda Visitante", 1, "Goalkeeper")]],
    substitutes: [],
  },
};

export const HL_STANDINGS_501 = {
  groups: [
    {
      name: "Liga Portugal",
      standings: [
        { position: 1, points: 4, team: HL_TEAMS.ventania, total: { games: 3, wins: 1, draws: 1, loses: 1, scoredGoals: 3, receivedGoals: 4 } },
        { position: 2, points: 3, team: HL_TEAMS.serra, total: { games: 2, wins: 1, draws: 0, loses: 1, scoredGoals: 3, receivedGoals: 2 } },
      ],
    },
  ],
  league: { id: 501, name: "Liga Portugal", season: 2026 },
};

export const HL_MATCHES_502 = {
  data: [hlMatch(7101, "2026-12-20T11:00:00.000Z", HL_TEAMS.ribeira, HL_TEAMS.lagoa, 502, { description: "Finished", clock: 90, score: { current: "1 - 0", penalties: null } })],
  pagination: { totalCount: 1, offset: 0, limit: 100 },
};

export const HL_DETAIL_7101 = [{ ...HL_MATCHES_502.data[0], events: [ev(HL_TEAMS.ribeira, "55", "Goal", "Carlos Inventado", 301)], statistics: null }];

export const HL_MATCHES_503 = {
  data: [
    hlMatch(7201, "2026-12-17T19:45:00.000Z", HL_TEAMS.lagoa, HL_TEAMS.ventania, 503, { description: "Finished after penalties", clock: 120, score: { current: "1 - 1", penalties: "4 - 3" } }),
  ],
  pagination: { totalCount: 1, offset: 0, limit: 100 },
};

export const HL_DETAIL_7201 = [
  { ...HL_MATCHES_503.data[0], events: [ev(HL_TEAMS.lagoa, "30", "Goal", "Jogador L", 401), ev(HL_TEAMS.ventania, "88", "Penalty", "Rui Inventado", 101)], statistics: null },
];

export const HL_TODAY_PT = {
  data: [hlMatch(7301, "2026-12-20T15:00:00.000Z", HL_TEAMS.serra, HL_TEAMS.ribeira, 501, { description: "Second half", clock: 67, score: { current: "0 - 1", penalties: null } })],
  pagination: { totalCount: 1, offset: 0, limit: 100 },
};

export const HL_EVENTS_7301 = [ev(HL_TEAMS.ribeira, "51", "Goal", "Jogador R", 501)];

// ————————————————————————— fetch falso —————————————————————————

export type Route = { status?: number; body: unknown; headers?: Record<string, string> };

/** fetch falso: responde por anfitrião + caminho + parâmetros ordenados; regista os pedidos. */
export function fakeFetch(routes: Record<string, Route>) {
  const calls: string[] = [];
  const misses: string[] = [];
  const fetchImpl = async (input: string): Promise<Response> => {
    const url = new URL(input);
    const query = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
    const key = `${url.host}${url.pathname}${query ? `?${query}` : ""}`;
    calls.push(key);
    const route = routes[key];
    if (!route) {
      misses.push(key);
      return new Response(JSON.stringify({ message: "not found" }), { status: 404, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200, headers: { "content-type": "application/json", ...route.headers } });
  };
  return { fetch: fetchImpl, calls, misses };
}
