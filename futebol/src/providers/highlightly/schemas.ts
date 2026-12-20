import { z } from "zod";

/**
 * Esquemas das respostas da Highlightly (Football API, anfitrião soccer.highlightly.net).
 *
 * Origem: documentação oficial (highlightly.net/football-api/documentation/…: «Matches»,
 * «Leagues», «Lineups», «Live events», «Standings»), lida a 20/12/2026 através do índice de
 * pesquisa porque a rede desta sessão bloqueia o site. Os exemplos da documentação têm
 * incoerências (a própria pesquisa notou uma data mal formada), por isso quase tudo é
 * opcional e o que não ficou confirmado está marcado «POR CONFIRMAR».
 * A auditoria valida estes esquemas com respostas reais antes de qualquer uso em produção.
 */

const idSchema = z.union([z.number(), z.string()]).transform((v) => String(v));

export const hlTeamSchema = z.object({
  id: idSchema,
  name: z.string(),
  logo: z.string().nullable().optional(),
});

export const hlPagination = z
  .object({
    totalCount: z.number().optional(),
    offset: z.number().optional(),
    limit: z.number().optional(),
  })
  .optional();

/** Bloco «plan» documentado: no plano gratuito «alguns resultados podem estar escondidos». */
export const hlPlan = z
  .object({
    tier: z.string().optional(),
    message: z.string().nullable().optional(),
  })
  .optional();

export const hlMatchSchema = z.object({
  id: idSchema,
  // POR CONFIRMAR: o nome «date» aparece no exemplo da documentação; o formato não é garantido.
  date: z.string().nullable().optional(),
  round: z.string().nullable().optional(),
  homeTeam: hlTeamSchema,
  awayTeam: hlTeamSchema,
  league: z
    .object({
      id: idSchema,
      name: z.string().nullable().optional(),
      season: z.union([z.number(), z.string()]).nullable().optional(),
      logo: z.string().nullable().optional(),
    })
    .optional(),
  country: z
    .object({ code: z.string().nullable().optional(), name: z.string().nullable().optional() })
    .nullable()
    .optional(),
  state: z.object({
    description: z.string(),
    clock: z.union([z.number(), z.string()]).nullable().optional(),
    score: z
      .object({
        current: z.string().nullable().optional(),
        penalties: z.string().nullable().optional(),
      })
      .nullable()
      .optional(),
  }),
  // Só no detalhe (get match by id), e só em algumas ligas.
  venue: z.object({ name: z.string().nullable().optional() }).nullable().optional(),
  referee: z.object({ name: z.string().nullable().optional() }).nullable().optional(),
  events: z.array(z.unknown()).nullable().optional(),
  statistics: z.unknown().optional(),
});

export type HlMatch = z.infer<typeof hlMatchSchema>;

export const hlMatchListSchema = z.object({
  data: z.array(hlMatchSchema),
  pagination: hlPagination,
  plan: hlPlan,
});

/** O exemplo da documentação devolve o detalhe como lista; aceita-se lista ou objeto. */
export const hlMatchDetailSchema = z.union([z.array(hlMatchSchema).min(1), hlMatchSchema]);

export const hlEventSchema = z.object({
  team: hlTeamSchema.nullable().optional(),
  time: z.union([z.string(), z.number()]).nullable().optional(),
  type: z.string(),
  playerId: z.union([z.number(), z.string()]).nullable().optional(),
  player: z.string().nullable().optional(),
  assistingPlayerId: z.union([z.number(), z.string()]).nullable().optional(),
  assist: z.union([z.string(), z.number()]).nullable().optional(),
  substituted: z.string().nullable().optional(),
});

export type HlEvent = z.infer<typeof hlEventSchema>;

export const hlEventListSchema = z.array(hlEventSchema);

const hlLineupPlayer = z.object({
  id: idSchema.optional(),
  name: z.string(),
  number: z.union([z.number(), z.string()]).nullable().optional(),
  position: z.string().nullable().optional(),
});

const hlTeamLineup = z.object({
  formation: z.string().nullable().optional(),
  initialLineup: z.array(z.array(hlLineupPlayer)).nullable().optional(),
  substitutes: z.array(hlLineupPlayer).nullable().optional(),
});

export const hlLineupsSchema = z.object({
  homeTeam: hlTeamLineup,
  awayTeam: hlTeamLineup,
});

const hlRecord = z.object({
  games: z.number(),
  wins: z.number(),
  draws: z.number(),
  loses: z.number(),
  scoredGoals: z.number(),
  receivedGoals: z.number(),
});

export const hlStandingsSchema = z.object({
  groups: z.array(
    z.object({
      name: z.string().nullable().optional(),
      standings: z.array(
        z.object({
          position: z.number(),
          points: z.number(),
          team: hlTeamSchema,
          total: hlRecord,
          home: hlRecord.nullable().optional(),
          away: hlRecord.nullable().optional(),
        }),
      ),
    }),
  ),
  league: z
    .object({ id: idSchema.optional(), name: z.string().nullable().optional(), season: z.union([z.number(), z.string()]).nullable().optional() })
    .optional(),
});

export type HlStandings = z.infer<typeof hlStandingsSchema>;

export const hlLeagueSchema = z.object({
  id: idSchema,
  name: z.string(),
  logo: z.string().nullable().optional(),
  country: z.object({ code: z.string().nullable().optional(), name: z.string().nullable().optional() }).nullable().optional(),
  // POR CONFIRMAR: forma de cada época (número, texto ou objeto).
  seasons: z.array(z.unknown()).nullable().optional(),
});

export type HlLeague = z.infer<typeof hlLeagueSchema>;

export const hlLeagueListSchema = z.object({
  data: z.array(hlLeagueSchema),
  pagination: hlPagination,
  plan: hlPlan,
});
