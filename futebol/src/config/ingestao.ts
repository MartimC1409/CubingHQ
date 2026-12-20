/**
 * Ritmos da ingestão (secção 8.5), ajustados aos planos gratuitos (docs/CUSTOS.md).
 * Tudo o que aqui está é reversível: mudar um valor não exige migração.
 */
export const INGESTION_CONFIG = {
  /**
   * Competições acompanhadas com a Highlightly, por ordem de prioridade. O plano Basic dá 100
   * pedidos por dia: a Liga Portugal primeiro (regra do plano gratuito). Juntar outra só depois de
   * ver em docs/CUSTOS.md que a quota chega para as duas num sábado cheio.
   */
  highlightly: ["liga-portugal"] as string[],

  /** Trabalho máximo de cada execução. O agendamento chama o worker a cada minuto. */
  tickBudgetMs: 50_000,
  /** Duração do cadeado contra execuções duplicadas (o limite de uma Edge Function é 150 s). */
  lockSeconds: 150,
  /** football-data.org gratuita: 10 pedidos por minuto; 6 por execução deixam margem. */
  fdMaxRequestsPerTick: 6,

  /** Duração de um jogo com intervalo e descontos (estimativa para planear). */
  matchMinutes: 115,
  /** Janela em que um jogo não terminado se acompanha: de 5 min antes a 3 h depois do início. */
  liveFromMinutesBefore: 5,
  liveUntilMinutesAfter: 180,

  /** Atualização do calendário dos próximos dias (8.5: a cada 6 h). */
  fixturesEveryHours: 6,
  /** A época inteira volta a pedir-se uma vez por semana (horários mudados, jogos adiados). */
  seasonEveryDays: 7,
  /** Classificação: depois de cada jogo terminado, outra vez 1 h depois, e pelo menos uma vez por dia. */
  standingsEveryHours: 24,
  standingsRecheckMinutes: 60,
  /** Verificação do resultado final: 1 h e 24 h depois do fim (8.5). */
  verifyAfterMinutes: [60, 1440] as number[],
  catalogEveryHours: 24,
  discoverEveryHours: 24,
  maintenanceEveryHours: 24,

  /** Highlightly ao vivo: intervalo entre leituras calculado pela quota que sobra, entre estes limites. */
  hlLiveMinIntervalMinutes: 2,
  hlLiveMaxIntervalMinutes: 30,
  /** Golos esperados por jogo, para reservar quota para os eventos. */
  goalsPerMatch: 2.7,
  /** Um mesmo jogo não pede eventos mais do que uma vez a cada 5 min. */
  hlDetailCooldownMinutes: 5,
  /** Onzes: a primeira tentativa 30 min antes do início, nova tentativa a cada 15 min, até 15 min depois. */
  lineupsFromMinutesBefore: 30,
  lineupsUntilMinutesAfter: 15,
  lineupsRetryMinutes: 15,
  /** A Highlightly só serve onzes até 120 min depois do início (documentação, 20/12/2026). */
  lineupsAvailableUntilMinutesAfter: 120,
};

export type IngestionConfig = typeof INGESTION_CONFIG;
