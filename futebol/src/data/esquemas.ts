import { z } from "zod";
import type {
  Association,
  Competition,
  CompetitionRef,
  Lineup,
  LineupPlayer,
  Match,
  MatchEvent,
  PlayerRef,
  Provenance,
  StandingRow,
  StandingsTable,
  Team,
  TeamMatchStats,
  TeamRef,
} from "@/domain/types";
import { GENERIC_RULES, applyLiveResults } from "@/domain/standings";

/**
 * Validação do que as funções de leitura (supabase/migrations/20261221000002_leitura.sql) devolvem.
 * O SQL já produz o formato do domínio; aqui confirma-se antes de chegar à interface
 * (a única conversão é a classificação ao vivo, em withPendingMatches).
 * Uma resposta fora do formato falha alto (é um erro nosso), em vez de mostrar dados trocados.
 */

const iso = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "data inválida");
const side = z.enum(["home", "away"]);
const score = z.object({ home: z.number().int(), away: z.number().int() });

const provenance: z.ZodType<Provenance> = z.object({
  source: z.enum(["football-data.org", "highlightly", "api-football", "comunidade", "clube", "manual", "demo"]),
  sourceUpdatedAt: iso.nullable(),
  fetchedAt: iso,
});

const coverage = z.enum(["A", "B", "C", "D"]);

export const competitionRefSchema: z.ZodType<CompetitionRef> = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  shortName: z.string(),
  area: z.string(),
  scope: z.enum(["portugal", "distrital", "internacional"]),
  coverage,
});

export const competitionSchema: z.ZodType<Competition> = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  shortName: z.string(),
  area: z.string(),
  scope: z.enum(["portugal", "distrital", "internacional"]),
  coverage,
  type: z.enum(["league", "cup", "league_cup", "supercup", "friendly"]),
  tier: z.number().int().nullable(),
  gender: z.enum(["m", "f"]),
  ageGroup: z.enum(["senior", "sub23", "sub21", "sub19", "sub17", "formacao"]),
  associationSlug: z.string().nullable(),
  officialUrl: z.string().nullable(),
  sortOrder: z.number().int(),
  currentSeasonId: z.string().nullable(),
  provenance,
});

export const associationSchema: z.ZodType<Association> = z.object({
  slug: z.string(),
  name: z.string(),
  shortName: z.string(),
  region: z.enum(["continente", "acores", "madeira"]),
  officialUrl: z.string().nullable(),
});

const colors = z.object({ primary: z.string(), secondary: z.string() }).nullable();

export const teamRefSchema: z.ZodType<TeamRef> = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  shortName: z.string(),
  tla: z.string().nullable(),
  colors,
});

export const teamSchema: z.ZodType<Team> = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  shortName: z.string(),
  tla: z.string().nullable(),
  colors,
  country: z.string().nullable(),
  city: z.string().nullable(),
  founded: z.number().int().nullable(),
  venue: z.string().nullable(),
  coach: z.string().nullable(),
  isReserve: z.boolean(),
  provenance,
});

const status = z.enum([
  "scheduled",
  "time_tbd",
  "first_half",
  "half_time",
  "second_half",
  "in_progress",
  "extra_time",
  "break",
  "penalties",
  "finished",
  "postponed",
  "suspended",
  "interrupted",
  "abandoned",
  "cancelled",
  "walkover",
  "awarded",
  "unknown",
]);

export const matchSchema: z.ZodType<Match> = z.object({
  id: z.string(),
  slug: z.string(),
  competition: competitionRefSchema,
  seasonId: z.string().nullable(),
  seasonLabel: z.string().nullable(),
  stage: z.string().nullable(),
  group: z.string().nullable(),
  round: z.string().nullable(),
  matchday: z.number().int().nullable(),
  kickoff: iso.nullable(),
  kickoffTimeKnown: z.boolean(),
  status,
  minute: z.number().int().nullable(),
  addedTime: z.number().int().nullable(),
  home: teamRefSchema,
  away: teamRefSchema,
  score: score.nullable(),
  halfTime: score.nullable(),
  penalties: score.nullable(),
  decidedBy: z.enum(["regular", "extra_time", "penalties", "awarded", "walkover"]).nullable(),
  winner: z.enum(["home", "away", "draw"]).nullable(),
  aggregate: score.nullable(),
  leg: z.number().int().nullable(),
  redCards: score.nullable(),
  venue: z.string().nullable(),
  referee: z.string().nullable(),
  attendance: z.number().int().nullable(),
  tvChannels: z.array(z.string()).nullable(),
  coverage,
  trust: z.enum(["nao_confirmado", "confirmado_comunidade", "confirmado_clube", "em_disputa", "oficial"]).nullable(),
  note: z.string().nullable(),
  provenance,
  version: z.number().int(),
});

const playerRef: z.ZodType<PlayerRef> = z.object({
  id: z.string(),
  slug: z.string().nullable(),
  name: z.string(),
  shortName: z.string().nullable(),
});

const eventSchema: z.ZodType<MatchEvent> = z.object({
  id: z.string(),
  type: z.enum([
    "goal",
    "own_goal",
    "penalty_goal",
    "penalty_missed",
    "yellow_card",
    "second_yellow",
    "red_card",
    "substitution",
    "var",
    "goal_disallowed",
    "shootout_scored",
    "shootout_missed",
  ]),
  side,
  minute: z.number().int().nullable(),
  addedTime: z.number().int().nullable(),
  period: z.enum(["1H", "2H", "ET", "PEN"]).nullable(),
  player: playerRef.nullable(),
  assist: playerRef.nullable(),
  playerOut: playerRef.nullable(),
  detail: z.string().nullable(),
  cancelled: z.boolean(),
  provenance,
});

const position = z.enum(["G", "D", "M", "A"]).nullable();

const lineupPlayer: z.ZodType<LineupPlayer> = z.object({
  player: playerRef,
  number: z.number().int().nullable(),
  position,
  grid: z.string().nullable(),
  captain: z.boolean(),
  // O rating chega na Fase 3 (secção 6); até lá a função devolve sempre null.
  rating: z.null(),
  goals: z.number().int().nullable(),
  yellowCards: z.number().int().nullable(),
  redCards: z.number().int().nullable(),
  subbedInAt: z.number().int().nullable(),
  subbedOutAt: z.number().int().nullable(),
});

const lineupSchema: z.ZodType<Lineup> = z.object({
  side,
  status: z.enum(["provavel", "confirmado"]),
  formation: z.string().nullable(),
  starters: z.array(lineupPlayer),
  substitutes: z.array(lineupPlayer),
  coach: z.string().nullable(),
  absences: z.array(z.never()),
  provenance,
});

const statValues = z.record(z.string(), z.number().nullable());
const teamStatsSchema = z.object({
  period: z.enum(["total", "1H", "2H"]),
  home: statValues,
  away: statValues,
  provenance,
}) as unknown as z.ZodType<TeamMatchStats>;

const formResult = z.enum(["V", "E", "D"]);

const standingRow: z.ZodType<StandingRow> = z.object({
  position: z.number().int(),
  team: teamRefSchema,
  played: z.number().int(),
  won: z.number().int(),
  drawn: z.number().int(),
  lost: z.number().int(),
  goalsFor: z.number().int(),
  goalsAgainst: z.number().int(),
  goalDifference: z.number().int(),
  points: z.number().int(),
  // Forma com valores fora de V/E/D (fonte nova, formato diferente) é tratada como desconhecida.
  form: z
    .array(z.string())
    .nullable()
    .transform((v) => (v && v.every((x) => formResult.safeParse(x).success) ? (v as ("V" | "E" | "D")[]) : null)),
  pointsAdjustment: z.number().int(),
  note: z.string().nullable(),
});

const pendingMatch = z.object({
  homeId: z.string(),
  awayId: z.string(),
  score: z.object({ home: z.number().int().min(0), away: z.number().int().min(0) }),
  live: z.boolean(),
});

const pointsRules = z.object({ win: z.number().int(), draw: z.number().int(), loss: z.number().int() });

/**
 * Tabela da base de dados → tabela do domínio. Os jogos que começaram depois de a tabela
 * oficial ser lida («pending», ver 20261222000001_classificacao_viva.sql) somam-se a ela:
 * a tabela fica provisória e diz quantos desses jogos estão a decorrer.
 */
export function withPendingMatches(
  table: Omit<StandingsTable, "liveMatches">,
  pending: readonly z.infer<typeof pendingMatch>[],
  rules: z.infer<typeof pointsRules> | null,
): StandingsTable {
  if (pending.length === 0) return { ...table, liveMatches: 0 };
  return {
    ...table,
    rows: applyLiveResults(table.rows, pending, { points: rules ?? GENERIC_RULES.points }),
    provisional: true,
    liveMatches: pending.filter((m) => m.live).length,
  };
}

export const standingsTableSchema: z.ZodType<StandingsTable> = z
  .object({
    competition: competitionRefSchema,
    seasonLabel: z.string().nullable(),
    stage: z.string().nullable(),
    group: z.string().nullable(),
    type: z.enum(["total", "home", "away"]),
    rows: z.array(standingRow),
    zones: z.array(z.never()),
    provisional: z.boolean(),
    computed: z.boolean(),
    provenance,
    pending: z.array(pendingMatch).default([]),
    pointsRules: pointsRules.nullable().default(null),
  })
  .transform(({ pending, pointsRules: rules, ...table }) => withPendingMatches(table, pending, rules));

export const dayMatchesSchema = z.object({
  matches: z.array(matchSchema),
  updatedAt: iso.nullable(),
});

export const matchPageSchema = z
  .object({
    match: matchSchema,
    competition: competitionSchema,
    events: z.array(eventSchema).nullable(),
    lineups: z.array(lineupSchema).nullable(),
    stats: z.array(teamStatsSchema).nullable(),
    standings: standingsTableSchema.nullable(),
    headToHead: z.array(matchSchema),
    form: z.object({ home: z.array(matchSchema), away: z.array(matchSchema) }),
  })
  .nullable();

export const competitionPageSchema = z
  .object({
    competition: competitionSchema,
    association: associationSchema.nullable(),
    seasonLabel: z.string().nullable(),
    seasons: z.array(z.object({ label: z.string(), current: z.boolean() })).default([]),
    stages: z.array(z.object({ name: z.string(), kind: z.enum(["league", "groups", "knockout", "playoff"]), order: z.number().int() })).default([]),
    standings: z.array(standingsTableSchema),
    matches: z.array(matchSchema),
    updatedAt: iso.nullable(),
  })
  .nullable();

export const teamPageSchema = z
  .object({
    team: teamSchema,
    parent: teamSchema.nullable(),
    competitions: z.array(competitionRefSchema),
    matches: z.array(matchSchema),
    squad: z.array(
      z.object({
        player: playerRef,
        position,
        number: z.number().int().nullable(),
        birthDate: z.string().nullable().default(null),
        nationality: z.string().nullable().default(null),
      }),
    ),
    standings: z.array(standingsTableSchema),
    form: z.array(matchSchema),
  })
  .nullable();

export const searchSchema = z.array(
  z.object({
    type: z.enum(["team", "competition", "player"]),
    slug: z.string(),
    name: z.string(),
    detail: z.string(),
    href: z.string().startsWith("/"),
    score: z.number(),
  }),
);

// ——— Fase 3: ingredientes de uma época, página do jogador, estatísticas de jogadores de um jogo ———

const sourceId = z.enum(["football-data.org", "highlightly", "api-football", "comunidade", "clube", "manual", "demo"]);

const tiebreaker = z.enum([
  "goal_difference",
  "goals_for",
  "wins",
  "away_goals_for",
  "fewer_goals_against",
  "h2h_points",
  "h2h_goal_difference",
  "h2h_goals_for",
  "h2h_away_goals_for",
]);

/**
 * Regras da época (seasons.standings_rules). Só servem para recalcular posições se estiverem
 * completas (pontos e critérios de desempate); senão ficam null e a app diz que usa critérios gerais.
 */
const seasonRules = z
  .unknown()
  .nullable()
  .transform((v) => {
    const parsed = z
      .object({
        points: pointsRules,
        tiebreakers: z.array(tiebreaker).min(1),
        reapplyHeadToHead: z.boolean().default(false),
        formLength: z.number().int().positive().default(5),
      })
      .safeParse(v);
    return parsed.success ? parsed.data : null;
  });

export const seasonDataSchema = z
  .object({
    competition: competitionRefSchema,
    type: z.enum(["league", "cup", "league_cup", "supercup", "friendly"]),
    seasonId: z.string(),
    seasonLabel: z.string(),
    rules: seasonRules,
    teams: z.array(teamRefSchema),
    matches: z.array(
      z.object({
        id: z.string(),
        slug: z.string(),
        kickoff: iso.nullable().default(null),
        status: z.string(),
        home: z.string(),
        away: z.string(),
        score,
        round: z.string().nullable().default(null),
        matchday: z.number().int().nullable().default(null),
        trust: z.string().nullable().default(null),
        events: z.boolean(),
      }),
    ),
    teamStats: z.array(z.object({ m: z.number().int(), side, stats: statValues })),
    goals: z.array(
      z.object({
        m: z.number().int(),
        type: z.enum(["goal", "own_goal", "penalty_goal"]),
        side,
        minute: z.number().int().nullable(),
        period: z.enum(["1H", "2H", "ET", "PEN"]).nullable(),
      }),
    ),
    players: z.array(
      z.object({
        id: z.string(),
        slug: z.string().nullable().default(null),
        name: z.string(),
        shortName: z.string().nullable().default(null),
        position: position.default(null),
      }),
    ),
    keys: z.array(z.string()),
    rows: z.array(
      z.object({
        m: z.number().int(),
        side,
        p: z.number().int(),
        pos: position.default(null),
        st: z.boolean().nullable().default(null),
        min: z.number().int().nullable().default(null),
        r: z.number().nullable().default(null),
        src: sourceId,
        x: z.array(z.number().nullable()).nullable().default(null),
      }),
    ),
    adjustments: z.array(z.object({ teamId: z.string(), points: z.number().int(), reason: z.string() })),
    /** Golos e cartões com jogador, para os rankings da competição. */
    rankingEvents: z
      .array(
        z.object({
          m: z.number().int(),
          type: z.enum(["goal", "own_goal", "penalty_goal", "yellow_card", "second_yellow", "red_card"]),
          side,
          cancelled: z.boolean(),
          player: playerRef.nullable(),
          assist: playerRef.nullable(),
        }),
      )
      .default([]),
    updatedAt: iso.nullable(),
  })
  .nullable();
export type SeasonData = NonNullable<z.infer<typeof seasonDataSchema>>;

export const playerPageSchema = z
  .object({
    player: z.object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      shortName: z.string().nullable(),
      birthDate: z.string().nullable(),
      nationality: z.string().nullable(),
      position,
      heightCm: z.number().int().nullable(),
      foot: z.enum(["esquerdo", "direito", "ambos"]).nullable(),
      photoUrl: z.null(),
      provenance,
    }),
    team: teamRefSchema.nullable(),
    number: z.number().int().nullable(),
    seasons: z.array(z.object({ competition: z.string(), seasonLabel: z.string() })),
  })
  .nullable();

export const matchPlayersSchema = z
  .object({
    players: z.array(
      z.object({
        player: playerRef,
        side,
        position,
        rating: z.number().nullable(),
        source: sourceId,
        stats: statValues,
      }),
    ),
    updatedAt: iso.nullable(),
  })
  .nullable();
