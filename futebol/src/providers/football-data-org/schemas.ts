import { z } from "zod";

/**
 * Esquemas das respostas da football-data.org, API v4.
 *
 * Origem dos nomes dos campos: documentação oficial v4 (docs.football-data.org, páginas
 * «Match», «Competition», «Lookup Tables», «Dealing with scores» e «API policies»),
 * lida a 20/12/2026 através do índice de pesquisa porque a rede desta sessão bloqueia o site.
 * Tudo o que não ficou confirmado está marcado como opcional e com a nota «POR CONFIRMAR».
 * A auditoria (scripts/auditar-cobertura.ts) valida estes esquemas com respostas reais.
 *
 * Estes tipos NUNCA saem desta pasta (secção 8.3).
 */

/** Valores documentados na tabela de consulta v4. */
export const FD_MATCH_STATUS = [
  "SCHEDULED",
  "TIMED",
  "IN_PLAY",
  "PAUSED",
  "EXTRA_TIME",
  "PENALTY_SHOOTOUT",
  "FINISHED",
  "SUSPENDED",
  "POSTPONED",
  "CANCELLED",
  "AWARDED",
] as const;

const nullableInt = z.number().int().nullable();

const fdScoreLine = z.object({
  home: nullableInt.optional().default(null),
  away: nullableInt.optional().default(null),
});

export const fdTeamRefSchema = z.object({
  id: z.number().int().nullable(),
  name: z.string().nullable(),
  shortName: z.string().nullable().optional(),
  tla: z.string().nullable().optional(),
  crest: z.string().nullable().optional(),
});

export const fdScoreSchema = z.object({
  winner: z.enum(["HOME_TEAM", "AWAY_TEAM", "DRAW"]).nullable().optional(),
  duration: z.enum(["REGULAR", "EXTRA_TIME", "PENALTY_SHOOTOUT"]).nullable().optional(),
  fullTime: fdScoreLine.nullable().optional(),
  halfTime: fdScoreLine.nullable().optional(),
  regularTime: fdScoreLine.nullable().optional(),
  extraTime: fdScoreLine.nullable().optional(),
  penalties: fdScoreLine.nullable().optional(),
});

const fdCompetitionRefSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  code: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  emblem: z.string().nullable().optional(),
});

const fdSeasonSchema = z.object({
  id: z.number().int().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  currentMatchday: nullableInt.optional(),
});

const fdAreaSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
});

export const fdMatchSchema = z.object({
  id: z.number().int(),
  utcDate: z.string(),
  status: z.string(),
  matchday: nullableInt.optional(),
  stage: z.string().nullable().optional(),
  group: z.string().nullable().optional(),
  lastUpdated: z.string().nullable().optional(),
  homeTeam: fdTeamRefSchema,
  awayTeam: fdTeamRefSchema,
  score: fdScoreSchema,
  competition: fdCompetitionRefSchema.optional(),
  season: fdSeasonSchema.optional(),
  area: fdAreaSchema.optional(),
  // POR CONFIRMAR: nomes vistos no exemplo da documentação mas sem descrição lida.
  minute: z.union([z.number(), z.string()]).nullable().optional(),
  injuryTime: z.union([z.number(), z.string()]).nullable().optional(),
  venue: z.string().nullable().optional(),
  referees: z
    .array(z.object({ id: z.number().int().optional(), name: z.string().nullable().optional(), type: z.string().nullable().optional() }))
    .nullable()
    .optional(),
});

export type FdMatch = z.infer<typeof fdMatchSchema>;

export const fdMatchListSchema = z.object({
  matches: z.array(fdMatchSchema),
});

export const fdCompetitionSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  code: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  area: fdAreaSchema.optional(),
  currentSeason: fdSeasonSchema.nullable().optional(),
});

export type FdCompetition = z.infer<typeof fdCompetitionSchema>;

export const fdCompetitionListSchema = z.object({
  competitions: z.array(fdCompetitionSchema),
});

export const fdStandingRowSchema = z.object({
  position: z.number().int(),
  team: fdTeamRefSchema,
  playedGames: z.number().int(),
  form: z.string().nullable().optional(),
  won: z.number().int(),
  draw: z.number().int(),
  lost: z.number().int(),
  points: z.number().int(),
  goalsFor: z.number().int(),
  goalsAgainst: z.number().int(),
  goalDifference: z.number().int(),
});

export const fdStandingsResponseSchema = z.object({
  competition: fdCompetitionRefSchema.optional(),
  season: fdSeasonSchema.optional(),
  standings: z.array(
    z.object({
      stage: z.string().nullable().optional(),
      type: z.enum(["TOTAL", "HOME", "AWAY"]),
      group: z.string().nullable().optional(),
      table: z.array(fdStandingRowSchema),
    }),
  ),
});

export type FdStandingsResponse = z.infer<typeof fdStandingsResponseSchema>;
