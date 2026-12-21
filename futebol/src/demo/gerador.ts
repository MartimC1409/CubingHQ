import { computeStandings, GENERIC_RULES, type StandingsMatch, type StandingsRules } from "@/domain/standings";
import type { StageInfo } from "@/domain/eliminatorias";
import { aggregateForSecondLeg, decidedByFrom, redCardsFromEvents, scoreFromEvents, shootoutFromEvents, winnerOf } from "@/domain/score";
import { bestByRating, ownRating, withRatings } from "@/domain/rating";
import { addDays, dayKey, dayRangeUtc } from "@/domain/time";
import { resolveTrust, type ResultSubmission } from "@/domain/trust";
import type {
  Association,
  Competition,
  CompetitionRef,
  CoverageLevel,
  Foot,
  Lineup,
  LineupPlayer,
  Match,
  MatchDetail,
  MatchEvent,
  MatchStatus,
  PlayerMatchStats,
  PlayerRef,
  PlayerStatKey,
  PositionGroup,
  Provenance,
  Rating,
  Score,
  Shot,
  Side,
  StandingZone,
  Team,
  TeamMatchStats,
  TeamRef,
  TeamStatKey,
} from "@/domain/types";
import { slugify } from "@/lib/text";

/**
 * Gerador do modo demonstração. TUDO o que sai daqui é inventado: clubes, jogadores,
 * competições e resultados. Vive só em memória (nunca entra na base de dados) e a
 * interface mostra sempre a faixa «Dados de demonstração».
 *
 * Os jogos de hoje são posicionados em relação à hora atual, para se ver o ao vivo
 * a andar (minuto, golos, intervalo) sem precisar de um fornecedor.
 */

export interface SquadPlayer {
  player: PlayerRef;
  teamId: string;
  position: PositionGroup;
  number: number;
  /** Identidade inventada (todos adultos). */
  birthDate: string;
  nationality: string;
  heightCm: number;
  foot: Foot;
}

/** Uma tabela classificativa: a da competição, a de uma fase ou a de um grupo/série. */
export interface TableConfig {
  stage: string | null;
  group: string | null;
  teamIds: string[];
  zones: StandingZone[];
  /** Deduções (negativas) ou pontos transportados de uma fase anterior (positivos). */
  adjustments: { teamId: string; points: number; reason: string }[];
}

export interface CompetitionConfig {
  rules: StandingsRules;
  tables: TableConfig[];
  /** Fases com o seu tipo e ordem (vazio quando a competição é uma só tabela). */
  stages: StageInfo[];
}

export interface DemoDataset {
  generatedAt: string;
  associations: Association[];
  competitions: Competition[];
  config: Map<string, CompetitionConfig>;
  teams: Team[];
  squads: Map<string, SquadPlayer[]>;
  matches: Match[];
  details: Map<string, MatchDetail>;
}

// ——— aleatório determinístico ———

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: string): () => number {
  let a = hashString(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, list: readonly T[]): T {
  const item = list[Math.floor(r() * list.length)];
  if (item === undefined) throw new Error("lista vazia");
  return item;
}

function int(r: () => number, min: number, max: number): number {
  return min + Math.floor(r() * (max - min + 1));
}

/** Contagem aleatória com média lambda (Poisson). `cap` limita valores absurdos. */
function poisson(r: () => number, lambda: number, cap = 10): number {
  if (lambda <= 0) return 0;
  const l = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= r();
  } while (p > l && k < cap);
  return k - 1;
}

/** Sucessos em n tentativas com probabilidade p. */
function binomial(r: () => number, n: number, p: number): number {
  let k = 0;
  for (let i = 0; i < n; i += 1) if (r() < p) k += 1;
  return k;
}

// ——— nomes inventados ———

const FIRST_NAMES = [
  "Tiago", "Duarte", "Simão", "Gonçalo", "Afonso", "Vasco", "Henrique", "Lourenço", "Rodrigo", "Tomás",
  "Salvador", "Gaspar", "Bernardo", "Ivo", "Fábio", "Hugo", "Joel", "Caio", "Leandro", "Mauro",
  "Óscar", "Sérgio", "Xavier", "Baltasar", "Custódio", "Elias", "Filipe", "Gil", "Ismael", "Jacinto",
];
const LAST_NAMES = [
  "Almeida", "Barros", "Carvalhal", "Dorneles", "Estrela", "Faria", "Gouveia", "Horta", "Igreja", "Junqueira",
  "Lameira", "Madureira", "Nogueira", "Ourives", "Pestana", "Quintela", "Rebelo", "Seixas", "Valadares", "Xisto",
  "Zarco", "Bettencourt", "Cordeiro", "Damasceno", "Fragateiro", "Laranjeira", "Mourato", "Pombeiro", "Sardinha", "Tavares",
];

const NATIONALITIES_PT = [
  "Portugal", "Portugal", "Portugal", "Portugal", "Portugal", "Portugal", "Portugal",
  "Brasil", "Cabo Verde", "Angola", "Guiné-Bissau", "Moçambique", "Espanha", "Uruguai",
];
const NATIONALITIES_INT = ["Dinamarca", "Noruega", "Espanha", "Argentina", "Sérvia", "França", "Países Baixos", "Gana", "Colômbia"];

interface TeamSeed {
  name: string;
  shortName: string;
  tla: string;
  city: string;
  colors: [string, string];
  strength: number;
  parent?: string;
}

const PRIMEIRA: TeamSeed[] = [
  { name: "Ventania Futebol Clube", shortName: "Ventania", tla: "VEN", city: "Ventania", colors: ["#0F5E9C", "#FFFFFF"], strength: 1.9 },
  { name: "Atlético da Serra", shortName: "At. Serra", tla: "ATS", city: "Serra Alta", colors: ["#B3261E", "#FFFFFF"], strength: 1.7 },
  { name: "Ribeira Sport Clube", shortName: "Ribeira", tla: "RIB", city: "Ribeira", colors: ["#1B7F3B", "#FFFFFF"], strength: 1.6 },
  { name: "União do Vale", shortName: "U. Vale", tla: "UVA", city: "Vale Fundo", colors: ["#F2C230", "#1A1A1A"], strength: 1.3 },
  { name: "Vitória da Serra", shortName: "Vitória Serra", tla: "VTS", city: "Serra Alta", colors: ["#FFFFFF", "#111111"], strength: 1.3 },
  { name: "Vitória do Vale", shortName: "Vitória Vale", tla: "VTV", city: "Vale Fundo", colors: ["#0B7A3E", "#FFFFFF"], strength: 1.2 },
  { name: "Académico de Pinhal", shortName: "Ac. Pinhal", tla: "ACP", city: "Pinhal", colors: ["#222222", "#FFFFFF"], strength: 1.1 },
  { name: "Clube Naval da Foz", shortName: "Naval Foz", tla: "NAV", city: "Foz Nova", colors: ["#1F3A93", "#F5F5F5"], strength: 1.0 },
  { name: "Desportivo das Penhas", shortName: "Desp. Penhas", tla: "DPE", city: "Penhas", colors: ["#7A1F5C", "#FFFFFF"], strength: 0.95 },
  { name: "Estrela do Planalto", shortName: "Est. Planalto", tla: "EPL", city: "Planalto", colors: ["#E36414", "#FFFFFF"], strength: 0.9 },
];

const SEGUNDA: TeamSeed[] = [
  { name: "Ventania Futebol Clube B", shortName: "Ventania B", tla: "VEB", city: "Ventania", colors: ["#0F5E9C", "#FFFFFF"], strength: 1.2, parent: "Ventania Futebol Clube" },
  { name: "Grupo Desportivo de Arribas", shortName: "GD Arribas", tla: "GDA", city: "Arribas", colors: ["#2E7D32", "#FFFFFF"], strength: 1.4 },
  { name: "Lusitano do Cerro", shortName: "Lusitano Cerro", tla: "LUC", city: "Cerro", colors: ["#C62828", "#FFFFFF"], strength: 1.3 },
  { name: "Operário da Lagoa", shortName: "Op. Lagoa", tla: "OPL", city: "Lagoa Seca", colors: ["#283593", "#FFFFFF"], strength: 1.2 },
  { name: "Juventude de Mós", shortName: "Juv. Mós", tla: "JMO", city: "Mós", colors: ["#00838F", "#FFFFFF"], strength: 1.1 },
  { name: "Mareantes da Ponta", shortName: "Mareantes", tla: "MAR", city: "Ponta", colors: ["#004D40", "#FFFFFF"], strength: 1.0 },
  { name: "Os Pioneiros Futebol Clube", shortName: "Pioneiros", tla: "PIO", city: "Vila Pioneira", colors: ["#6D4C41", "#FFFFFF"], strength: 1.0 },
  { name: "Brisa do Seixo", shortName: "Brisa Seixo", tla: "BRS", city: "Seixo", colors: ["#5E35B1", "#FFFFFF"], strength: 0.9 },
];

const CONTINENTAL: TeamSeed[] = [
  { name: "Nordhavn Sportsklubb", shortName: "Nordhavn", tla: "NOR", city: "Nordhavn", colors: ["#0D47A1", "#FFEB3B"], strength: 1.6 },
  { name: "Olivar Club de Fútbol", shortName: "Olivar", tla: "OLI", city: "Olivar", colors: ["#33691E", "#FFFFFF"], strength: 1.5 },
  { name: "Real Altamira", shortName: "R. Altamira", tla: "RAL", city: "Altamira", colors: ["#FFFFFF", "#4A148C"], strength: 1.5 },
  { name: "Brakvik Ballklubb", shortName: "Brakvik", tla: "BKV", city: "Brakvik", colors: ["#B71C1C", "#FFFFFF"], strength: 1.45 },
  { name: "Valmora Calcio", shortName: "Valmora", tla: "VLM", city: "Valmora", colors: ["#1A237E", "#FFFFFF"], strength: 1.4 },
  { name: "Sportverein Kerstadt 09", shortName: "Kerstadt", tla: "KER", city: "Kerstadt", colors: ["#000000", "#FFFFFF"], strength: 1.35 },
  { name: "Glenhaven Rovers", shortName: "Glenhaven", tla: "GLE", city: "Glenhaven", colors: ["#1B5E20", "#FFFFFF"], strength: 1.3 },
  { name: "Sarnevo Fudbalski Klub", shortName: "Sarnevo", tla: "SAR", city: "Sarnevo", colors: ["#E65100", "#FFFFFF"], strength: 1.25 },
  { name: "Velhoven Sportclub", shortName: "Velhoven", tla: "VEL", city: "Velhoven", colors: ["#F9A825", "#000000"], strength: 1.2 },
  { name: "Atlético Pradoluz", shortName: "At. Pradoluz", tla: "PRA", city: "Pradoluz", colors: ["#AD1457", "#FFFFFF"], strength: 1.15 },
  { name: "Racing Montbrise", shortName: "Montbrise", tla: "MON", city: "Montbrise", colors: ["#0277BD", "#FFFFFF"], strength: 1.1 },
  { name: "Halvenmark Idrottsförening", shortName: "Halvenmark", tla: "HAL", city: "Halvenmark", colors: ["#4E342E", "#FFEB3B"], strength: 1.0 },
];

const NACIONAL_A: TeamSeed[] = [
  { name: "Clube Desportivo de Alvorada", shortName: "CD Alvorada", tla: "CDA", city: "Alvorada", colors: ["#0D47A1", "#FFFFFF"], strength: 1.3 },
  { name: "Atlético de Vilarinho Novo", shortName: "At. Vilarinho", tla: "AVN", city: "Vilarinho Novo", colors: ["#B71C1C", "#FFFFFF"], strength: 1.2 },
  { name: "Futebol Clube de Castro Alto", shortName: "FC Castro Alto", tla: "FCA", city: "Castro Alto", colors: ["#1B5E20", "#FFFFFF"], strength: 1.15 },
  { name: "Associação Desportiva de Pedra Moura", shortName: "AD Pedra Moura", tla: "APM", city: "Pedra Moura", colors: ["#4A148C", "#FFFFFF"], strength: 1.05 },
  { name: "União Sport de Quintãs Altas", shortName: "US Quintãs", tla: "USQ", city: "Quintãs Altas", colors: ["#F57F17", "#000000"], strength: 1.0 },
  { name: "Clube Recreativo da Barroca Velha", shortName: "CR Barroca", tla: "CRB", city: "Barroca Velha", colors: ["#263238", "#FFFFFF"], strength: 0.9 },
];

const NACIONAL_B: TeamSeed[] = [
  { name: "Desportivo de Monte Claro", shortName: "Desp. Monte Claro", tla: "DMC", city: "Monte Claro", colors: ["#006064", "#FFFFFF"], strength: 1.3 },
  { name: "Académica de Torre Branca", shortName: "Ac. Torre Branca", tla: "ATB", city: "Torre Branca", colors: ["#212121", "#FFFFFF"], strength: 1.2 },
  { name: "Sporting Clube de Vau Largo", shortName: "SC Vau Largo", tla: "SVL", city: "Vau Largo", colors: ["#2E7D32", "#FFFFFF"], strength: 1.1 },
  { name: "Grupo Desportivo das Searas", shortName: "GD Searas", tla: "GDS", city: "Searas", colors: ["#C62828", "#FFFFFF"], strength: 1.05 },
  { name: "Recreio Desportivo do Penedo", shortName: "RD Penedo", tla: "RDP", city: "Penedo", colors: ["#1A237E", "#FFFFFF"], strength: 1.0 },
  { name: "Clube de Futebol de Mato Seco", shortName: "CF Mato Seco", tla: "CMS", city: "Mato Seco", colors: ["#5D4037", "#FFFFFF"], strength: 0.9 },
];

const DISTRITAL: TeamSeed[] = [
  { name: "Associação Recreativa e Cultural de Moinhos", shortName: "ARC Moinhos", tla: "ARC", city: "Moinhos", colors: ["#1565C0", "#FFFFFF"], strength: 1.2 },
  { name: "Grupo Desportivo da Pedreira", shortName: "GD Pedreira", tla: "GDP", city: "Pedreira", colors: ["#B71C1C", "#FFFFFF"], strength: 1.2 },
  { name: "Centro Cultural e Desportivo de Lameiras", shortName: "CCD Lameiras", tla: "CCD", city: "Lameiras", colors: ["#2E7D32", "#FFFFFF"], strength: 1.1 },
  { name: "Associação Desportiva da Ribeirinha", shortName: "AD Ribeirinha", tla: "ADR", city: "Ribeirinha", colors: ["#F9A825", "#000000"], strength: 1.0 },
  { name: "Sport Clube do Outeiro", shortName: "SC Outeiro", tla: "SCO", city: "Outeiro", colors: ["#4E342E", "#FFFFFF"], strength: 1.0 },
  { name: "União Desportiva do Carvalhal", shortName: "UD Carvalhal", tla: "UDC", city: "Carvalhal", colors: ["#37474F", "#FFFFFF"], strength: 0.9 },
];

// ——— construção ———

interface Ctx {
  now: number;
  today: string;
  tz: string;
  provenance: Provenance;
  teams: Map<string, Team>;
  strength: Map<string, number>;
  squads: Map<string, SquadPlayer[]>;
  matches: Match[];
  details: Map<string, MatchDetail>;
}

const MIN = 60_000;

function teamFromSeed(ctx: Ctx, seed: TeamSeed, nationalities: readonly string[] = NATIONALITIES_PT): Team {
  const slug = slugify(seed.shortName);
  const parent = seed.parent ? [...ctx.teams.values()].find((t) => t.name === seed.parent) : undefined;
  const team: Team = {
    id: `demo-equipa-${slug}`,
    slug,
    name: seed.name,
    shortName: seed.shortName,
    tla: seed.tla,
    colors: { primary: seed.colors[0], secondary: seed.colors[1] },
    country: "Demo",
    city: seed.city,
    founded: 1900 + (hashString(seed.name) % 110),
    venue: `Estádio de ${seed.city}`,
    coach: null,
    isReserve: Boolean(parent),
    provenance: ctx.provenance,
  };
  const r = rng(`plantel-${slug}`);
  team.coach = `${pick(r, FIRST_NAMES)} ${pick(r, LAST_NAMES)}`;
  const layout: PositionGroup[] = ["G", "G", "D", "D", "D", "D", "D", "D", "M", "M", "M", "M", "M", "M", "A", "A", "A", "A"];
  const used = new Set<string>();
  const squad: SquadPlayer[] = layout.map((position, i) => {
    let name = "";
    do {
      name = `${pick(r, FIRST_NAMES)} ${pick(r, LAST_NAMES)}`;
    } while (used.has(name));
    used.add(name);
    const playerSlug = `${slugify(name)}-${slug}`;
    const ir = rng(`identidade-${playerSlug}`);
    // Nascidos entre 1991 e 2006: todos adultos na época 2026/27.
    const birthDate = `${int(ir, 1991, 2006)}-${String(int(ir, 1, 12)).padStart(2, "0")}-${String(int(ir, 1, 28)).padStart(2, "0")}`;
    const footRoll = ir();
    return {
      player: { id: `demo-jogador-${playerSlug}`, slug: playerSlug, name, shortName: name.split(" ")[1] ?? name },
      teamId: team.id,
      position,
      number: position === "G" ? (i === 0 ? 1 : 13) : i + 1,
      birthDate,
      nationality: pick(ir, nationalities),
      heightCm: position === "G" ? int(ir, 184, 197) : position === "D" ? int(ir, 176, 193) : int(ir, 167, 188),
      foot: footRoll < 0.7 ? "direito" : footRoll < 0.95 ? "esquerdo" : "ambos",
    };
  });
  ctx.teams.set(team.id, team);
  ctx.strength.set(team.id, seed.strength);
  ctx.squads.set(team.id, squad);
  return team;
}

function ref(team: Team): TeamRef {
  return { id: team.id, slug: team.slug, name: team.name, shortName: team.shortName, tla: team.tla, colors: team.colors };
}

function competitionRef(c: Competition): CompetitionRef {
  return { id: c.id, slug: c.slug, name: c.name, shortName: c.shortName, area: c.area, scope: c.scope, coverage: c.coverage };
}

/** Pares de cada jornada (método do círculo), ida e volta. */
function roundRobin(ids: string[]): [string, string][][] {
  const list = [...ids];
  if (list.length % 2 === 1) list.push("");
  const n = list.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r += 1) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = list[i]!;
      const b = list[n - 1 - i]!;
      if (a && b) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop()!);
  }
  return [...rounds, ...rounds.map((pairs) => pairs.map(([a, b]) => [b, a] as [string, string]))];
}

function standingsMatch(m: Match): StandingsMatch | null {
  if (!m.score || !m.kickoff || !(m.status === "finished" || m.status === "awarded")) return null;
  return { id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff, score: m.score, awarded: m.status === "awarded" };
}

/**
 * Guião de uma 2.ª mão que decide a eliminatória: no tempo regulamentar ou, com `shootout`,
 * com o agregado empatado, prolongamento sem golos e penáltis (ganha a equipa da casa da 2.ª mão).
 */
function secondLegScript(seed: string, firstLeg: Match, shootout: boolean): Script {
  const r = rng(`2mao-${seed}`);
  const first = firstLeg.score ?? { home: 0, away: 0 };
  // Do ponto de vista da 2.ª mão: a casa é o visitante da 1.ª.
  let home = poisson(r, 1.3);
  let away = poisson(r, 1.0);
  const diff = first.home - first.away;
  if (shootout) {
    if (diff >= 0) home = away + diff;
    else away = home - diff;
  } else if (first.away + home === first.home + away) {
    if (r() < 0.5) home += 1;
    else away += 1;
  }
  const minutes = new Set<number>();
  const goal = (side: Side) => {
    let minute = int(r, 3, 89);
    while (minutes.has(minute)) minute = (minute % 89) + 1;
    minutes.add(minute);
    return { side, minute };
  };
  const goals = [...Array.from({ length: home }, () => goal("home")), ...Array.from({ length: away }, () => goal("away"))];
  const cards: Script["cards"] = [{ side: r() < 0.5 ? "home" : "away", minute: int(r, 20, 85), type: "yellow_card" }];
  return shootout
    ? { goals, cards, extraTime: true, shootout: { home: [true, true, true, false, true], away: [true, false, true, true, false] } }
    : { goals, cards };
}

/** Hora (UTC) de um dia em Lisboa: «HH:MM» no fuso dado. */
function at(day: string, hhmm: string, tz: string): number {
  const start = Date.parse(dayRangeUtc(day, tz).start);
  const [h, m] = hhmm.split(":").map(Number);
  return start + ((h ?? 0) * 60 + (m ?? 0)) * MIN;
}

/** Estado e minuto de um jogo simulado, em função dos minutos desde o início. */
function clock(elapsed: number): { status: MatchStatus; minute: number | null; addedTime: number | null } {
  if (elapsed < 0) return { status: "scheduled", minute: null, addedTime: null };
  if (elapsed < 47) {
    const m = Math.floor(elapsed) + 1;
    return m > 45 ? { status: "first_half", minute: 45, addedTime: m - 45 } : { status: "first_half", minute: m, addedTime: null };
  }
  if (elapsed < 62) return { status: "half_time", minute: null, addedTime: null };
  if (elapsed < 111) {
    const m = Math.floor(elapsed - 62) + 46;
    return m > 90 ? { status: "second_half", minute: 90, addedTime: m - 90 } : { status: "second_half", minute: m, addedTime: null };
  }
  return { status: "finished", minute: null, addedTime: null };
}

/** Minuto de jogo «absoluto» já decorrido (para revelar eventos), ou Infinity se terminou. */
function playedMinute(elapsed: number): number {
  if (elapsed < 0) return -1;
  if (elapsed < 47) return Math.floor(elapsed) + 1;
  if (elapsed < 62) return 45.9;
  if (elapsed < 111) return Math.floor(elapsed - 62) + 46;
  return Number.POSITIVE_INFINITY;
}

interface Script {
  /** Golos planeados: lado e minuto. */
  goals: { side: Side; minute: number; kind?: "own_goal" | "penalty_goal" }[];
  cards: { side: Side; minute: number; type: "yellow_card" | "red_card" | "second_yellow" }[];
  missedPenalty?: { side: Side; minute: number };
  disallowed?: { side: Side; minute: number };
  /** Desempate por penáltis: remates de cada equipa por ordem (a da casa começa). */
  shootout?: { home: boolean[]; away: boolean[] };
  extraTime?: boolean;
}

function plannedScript(seed: string, lambdaHome: number, lambdaAway: number): Script {
  const r = rng(seed);
  const goals: Script["goals"] = [];
  for (const [side, lambda] of [["home", lambdaHome], ["away", lambdaAway]] as const) {
    const n = poisson(r, lambda);
    for (let i = 0; i < n; i += 1) goals.push({ side, minute: int(r, 2, 90) });
  }
  const cards: Script["cards"] = [];
  const nCards = int(r, 1, 6);
  for (let i = 0; i < nCards; i += 1) cards.push({ side: r() < 0.5 ? "home" : "away", minute: int(r, 10, 90), type: "yellow_card" });
  if (r() < 0.12) cards.push({ side: r() < 0.5 ? "home" : "away", minute: int(r, 30, 88), type: "red_card" });
  const script: Script = { goals, cards };
  if (goals.length > 0 && r() < 0.15) goals[0]!.kind = "own_goal";
  if (goals.length > 1 && r() < 0.2) goals[1]!.kind = "penalty_goal";
  if (r() < 0.1) script.missedPenalty = { side: r() < 0.5 ? "home" : "away", minute: int(r, 20, 85) };
  return script;
}

function eventsFrom(
  ctx: Ctx,
  matchId: string,
  home: Team,
  away: Team,
  script: Script,
  upTo: number,
  detailed: boolean,
): MatchEvent[] {
  const r = rng(`eventos-${matchId}`);
  const squadOf = (side: Side) => ctx.squads.get(side === "home" ? home.id : away.id) ?? [];
  // Substituições decididas primeiro, para golos, assistências e cartões irem só para quem está em campo.
  const subsPlan = new Map<Side, { minute: number; out: SquadPlayer; inn: SquadPlayer }[]>();
  for (const side of ["home", "away"] as const) {
    const { starters, subs } = startingEleven(squadOf(side));
    const plan: { minute: number; out: SquadPlayer; inn: SquadPlayer }[] = [];
    if (detailed) {
      for (let i = 0; i < 3; i += 1) {
        const out = starters[10 - i];
        const inn = subs[subs.length - 1 - i];
        if (out && inn) plan.push({ minute: 58 + i * 9 + int(r, 0, 5), out, inn });
      }
    }
    subsPlan.set(side, plan);
  }
  const onPitch = (side: Side, minute: number) => {
    const plan = subsPlan.get(side) ?? [];
    const { starters } = startingEleven(squadOf(side));
    const out = new Set(plan.filter((s) => s.minute <= minute).map((s) => s.out.player.id));
    return [...starters.filter((p) => !out.has(p.player.id)), ...plan.filter((s) => s.minute < minute).map((s) => s.inn)];
  };
  const scorerOf = (side: Side, minute: number) => {
    const field = onPitch(side, minute);
    const attackers = field.filter((p) => p.position === "A" || p.position === "M");
    return pick(r, attackers.length > 0 ? attackers : field).player;
  };
  const events: MatchEvent[] = [];
  const push = (e: Omit<MatchEvent, "id" | "provenance" | "addedTime" | "period" | "assist" | "playerOut" | "detail" | "cancelled"> & Partial<MatchEvent>) => {
    const minute = e.minute ?? 0;
    events.push({
      id: `${matchId}-ev-${events.length + 1}`,
      addedTime: null,
      period: minute <= 45 ? "1H" : minute <= 90 ? "2H" : minute <= 120 ? "ET" : "PEN",
      assist: null,
      playerOut: null,
      detail: null,
      cancelled: false,
      provenance: ctx.provenance,
      ...e,
    });
  };
  for (const g of script.goals) {
    if (g.minute > upTo) continue;
    if (g.kind === "own_goal") {
      // Autogolo: conta para «side», marcado por um jogador da outra equipa.
      const other: Side = g.side === "home" ? "away" : "home";
      const defender = onPitch(other, g.minute).find((p) => p.position === "D")?.player ?? null;
      push({ type: "own_goal", side: g.side, minute: g.minute, player: defender });
    } else {
      const scorer = scorerOf(g.side, g.minute);
      const assist = g.kind === "penalty_goal" || r() < 0.3 ? null : scorerOf(g.side, g.minute);
      push({
        type: g.kind ?? "goal",
        side: g.side,
        minute: g.minute,
        player: scorer,
        assist: assist && assist.id !== scorer.id ? assist : null,
      });
    }
  }
  if (!detailed) return events.sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
  for (const c of script.cards) {
    if (c.minute > upTo) continue;
    const player = pick(r, onPitch(c.side, c.minute).filter((p) => p.position !== "G")).player;
    push({ type: c.type, side: c.side, minute: c.minute, player });
  }
  if (script.missedPenalty && script.missedPenalty.minute <= upTo) {
    push({ type: "penalty_missed", side: script.missedPenalty.side, minute: script.missedPenalty.minute, player: scorerOf(script.missedPenalty.side, script.missedPenalty.minute), detail: "Defendido" });
  }
  if (script.disallowed && script.disallowed.minute <= upTo) {
    const { side, minute } = script.disallowed;
    // Golo publicado e depois anulado pelo VAR: fica registado, mas não conta.
    push({ type: "goal", side, minute, player: scorerOf(side, minute), cancelled: minute + 2 <= upTo, detail: minute + 2 <= upTo ? "Anulado pelo VAR (fora de jogo)" : null });
    if (minute + 2 <= upTo) push({ type: "var", side, minute: minute + 2, player: null, detail: "Golo anulado: fora de jogo" });
  }
  for (const side of ["home", "away"] as const) {
    for (const sub of subsPlan.get(side) ?? []) {
      if (sub.minute > upTo) continue;
      push({ type: "substitution", side, minute: sub.minute, player: sub.inn.player, playerOut: sub.out.player });
    }
  }
  return events.sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0) || (a.addedTime ?? 0) - (b.addedTime ?? 0));
}

function startingEleven(squad: SquadPlayer[]): { starters: SquadPlayer[]; subs: SquadPlayer[] } {
  const g = squad.filter((p) => p.position === "G");
  const d = squad.filter((p) => p.position === "D");
  const m = squad.filter((p) => p.position === "M");
  const a = squad.filter((p) => p.position === "A");
  const starters = [g[0]!, ...d.slice(0, 4), ...m.slice(0, 3), ...a.slice(0, 3)];
  const ids = new Set(starters.map((p) => p.player.id));
  return { starters, subs: squad.filter((p) => !ids.has(p.player.id)).slice(0, 7) };
}

/**
 * Estilo de cada jogador inventado (0,6–1,5 por área), para as características terem
 * forma: há quem remate muito, quem crie, quem defenda. Determinístico por jogador.
 */
interface Profile {
  fin: number;
  cre: number;
  pas: number;
  dri: number;
  def: number;
  due: number;
}

function profileOf(playerId: string): Profile {
  const r = rng(`perfil-${playerId}`);
  const f = () => 0.6 + r() * 0.9;
  return { fin: f(), cre: f(), pas: f(), dri: f(), def: f(), due: f() };
}

/** Médias por 90 minutos de um jogador «normal» de cada posição. */
const PER90: Record<PositionGroup, { shots: number; keyPasses: number; passes: number; accuracy: number; dribbles: number; tackles: number; interceptions: number; blocks: number; duels: number; fouls: number; fouled: number }> = {
  G: { shots: 0, keyPasses: 0.05, passes: 28, accuracy: 0.72, dribbles: 0.05, tackles: 0.1, interceptions: 0.3, blocks: 0, duels: 1.5, fouls: 0.1, fouled: 0.3 },
  D: { shots: 0.5, keyPasses: 0.5, passes: 52, accuracy: 0.85, dribbles: 0.7, tackles: 2.3, interceptions: 1.6, blocks: 0.9, duels: 8.5, fouls: 1.2, fouled: 0.8 },
  M: { shots: 1.2, keyPasses: 1.3, passes: 56, accuracy: 0.85, dribbles: 1.8, tackles: 2.0, interceptions: 1.1, blocks: 0.3, duels: 9, fouls: 1.3, fouled: 1.3 },
  A: { shots: 2.6, keyPasses: 1.0, passes: 25, accuracy: 0.74, dribbles: 3.0, tackles: 0.7, interceptions: 0.3, blocks: 0.1, duels: 10, fouls: 1.1, fouled: 1.6 },
};

/**
 * Competições demo em que a «fonte» dá estatísticas de jogadores mas não dá rating:
 * aí calculamos o nosso (secção 6.1). Na Primeira Liga Demo a fonte dá os dois.
 */
const UNRATED_PLAYER_STATS = new Set(["segunda-liga-demo"]);

interface PlayerStatsInput {
  r: () => number;
  position: PositionGroup;
  profile: Profile;
  minutes: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  conceded: number;
  /** Remates à baliza do adversário enquanto esteve em campo (guarda-redes). */
  opponentOnTarget: number;
  penaltiesSaved: number;
}

/** Estatísticas coerentes de um jogador: certos ≤ tentados, à baliza ≤ remates, golos ≤ à baliza. */
function playerStats(input: PlayerStatsInput): Partial<Record<PlayerStatKey, number | null>> {
  const { r, position, profile: pf, minutes } = input;
  const base = PER90[position];
  const f = minutes / 90;
  const keeper = position === "G";
  const extraShots = keeper ? 0 : poisson(r, base.shots * pf.fin * f, 12);
  const shotsTotal = input.goals + extraShots;
  const onTarget = input.goals + binomial(r, extraShots, 0.25 + (pf.fin - 1) * 0.12);
  const passesTotal = poisson(r, base.passes * (0.75 + pf.pas * 0.3) * f, 150);
  const accuracy = Math.min(0.95, Math.max(0.5, base.accuracy + (pf.pas - 1) * 0.08 + (r() - 0.5) * 0.06));
  const dribblesAttempted = poisson(r, base.dribbles * pf.dri * f, 20);
  const duelsTotal = poisson(r, base.duels * f, 40);
  return {
    minutes,
    goals: input.goals,
    assists: input.assists,
    shots_total: shotsTotal,
    shots_on_target: onTarget,
    key_passes: input.assists + poisson(r, base.keyPasses * pf.cre * f, 12),
    passes_total: passesTotal,
    passes_accurate: binomial(r, passesTotal, accuracy),
    dribbles_attempted: dribblesAttempted,
    dribbles_success: binomial(r, dribblesAttempted, Math.min(0.85, Math.max(0.2, 0.45 + (pf.dri - 1) * 0.2))),
    tackles: poisson(r, base.tackles * pf.def * f, 15),
    interceptions: poisson(r, base.interceptions * pf.def * f, 15),
    blocks: poisson(r, base.blocks * pf.def * f, 10),
    duels_total: duelsTotal,
    duels_won: binomial(r, duelsTotal, Math.min(0.8, Math.max(0.25, 0.5 + (pf.due - 1) * 0.2))),
    fouls_committed: poisson(r, base.fouls * f, 8),
    fouls_drawn: poisson(r, base.fouled * pf.dri * f, 8),
    yellow_cards: input.yellowCards,
    red_cards: input.redCards,
    goals_conceded: input.conceded,
    saves: keeper ? Math.max(0, input.opponentOnTarget - input.conceded) : null,
    penalties_saved: keeper ? input.penaltiesSaved : null,
  };
}

function buildDetail(ctx: Ctx, match: Match, events: MatchEvent[], played: number, level: CoverageLevel): MatchDetail {
  const started = played >= 0;
  const detail: MatchDetail = { match, events: null, lineups: null, stats: null, players: null, shots: null, bestPlayer: null };
  if (level === "D") {
    detail.events = events.length > 0 ? events : null;
    return detail;
  }
  detail.events = started ? events : [];
  if (level === "C") return detail;

  const r = rng(`detalhe-${match.id}`);
  const soon = match.kickoff !== null && Date.parse(match.kickoff) - ctx.now < 24 * 60 * MIN;
  if (started || soon) {
    detail.lineups = (["home", "away"] as const).map((side): Lineup => {
      const team = side === "home" ? match.home : match.away;
      const squad = ctx.squads.get(team.id) ?? [];
      const { starters, subs } = startingEleven(squad);
      const subEvents = events.filter((e) => e.type === "substitution" && e.side === side);
      const toLineupPlayer = (p: SquadPlayer, starter: boolean): LineupPlayer => {
        const outEv = subEvents.find((e) => e.playerOut?.id === p.player.id);
        const inEv = subEvents.find((e) => e.player?.id === p.player.id);
        const goals = events.filter((e) => !e.cancelled && (e.type === "goal" || e.type === "penalty_goal") && e.player?.id === p.player.id).length;
        return {
          player: p.player,
          number: p.number,
          position: p.position,
          grid: null,
          captain: starter && p.number === 4,
          rating: null,
          goals: started ? goals : null,
          yellowCards: started ? events.filter((e) => e.type === "yellow_card" && e.player?.id === p.player.id).length : null,
          redCards: started ? events.filter((e) => (e.type === "red_card" || e.type === "second_yellow") && e.player?.id === p.player.id).length : null,
          subbedInAt: inEv?.minute ?? null,
          subbedOutAt: outEv?.minute ?? null,
        };
      };
      return {
        side,
        status: started ? "confirmado" : "provavel",
        formation: "4-3-3",
        starters: starters.map((p) => toLineupPlayer(p, true)),
        substitutes: subs.map((p) => toLineupPlayer(p, false)),
        coach: ctx.teams.get(team.id)?.coach ?? null,
        absences: !started && r() < 0.6 ? [{ player: squad[5]!.player, reason: "lesao", detail: "Lesão muscular" }] : [],
        provenance: ctx.provenance,
      };
    });
  }
  if (!started) return detail;

  const fraction = played === Infinity ? 1 : Math.min(1, played / 90);
  const score = match.score ?? { home: 0, away: 0 };
  const half = (total: number, part: "1H" | "2H") => (part === "1H" ? Math.round(total * 0.45) : total - Math.round(total * 0.45));
  const statsFor = (side: Side): Partial<Record<TeamStatKey, number | null>> => {
    const goals = score[side];
    const shots = Math.round((int(r, 7, 17) + goals * 2) * fraction);
    const onTarget = Math.max(goals, Math.round(shots * (0.3 + r() * 0.2)));
    const blocked = Math.round((shots - onTarget) * 0.3);
    const passes = Math.round(int(r, 320, 560) * fraction);
    const accurate = Math.round(passes * (0.72 + r() * 0.16));
    const base: Partial<Record<TeamStatKey, number | null>> = {
      shots_total: shots,
      shots_on_target: onTarget,
      shots_off_target: Math.max(0, shots - onTarget - blocked),
      shots_blocked: blocked,
      corners: Math.round(int(r, 2, 9) * fraction),
      offsides: Math.round(int(r, 0, 4) * fraction),
      fouls: Math.round(int(r, 8, 16) * fraction),
      yellow_cards: events.filter((e) => e.side === side && e.type === "yellow_card").length,
      red_cards: events.filter((e) => e.side === side && (e.type === "red_card" || e.type === "second_yellow")).length,
      passes_total: passes,
      passes_accurate: accurate,
      pass_accuracy: passes > 0 ? Math.round((accurate / passes) * 100) : null,
      saves: Math.max(0, Math.round(int(r, 1, 6) * fraction)),
    };
    if (level === "A") {
      base.xg = Math.round((0.15 * shots * (0.4 + r() * 0.5) + goals * 0.2) * 100) / 100;
      base.big_chances = Math.min(shots, goals + int(r, 0, 3));
      base.tackles = Math.round(int(r, 10, 22) * fraction);
      base.interceptions = Math.round(int(r, 5, 14) * fraction);
      base.clearances = Math.round(int(r, 8, 30) * fraction);
      base.duels_won = Math.round(int(r, 35, 60) * fraction);
      base.aerials_won = Math.round(int(r, 6, 20) * fraction);
      base.dribbles_success = Math.round(int(r, 3, 12) * fraction);
      base.crosses = Math.round(int(r, 8, 24) * fraction);
    }
    return base;
  };
  const homeStats = statsFor("home");
  const awayStats = statsFor("away");
  const homePossession = int(r, 38, 62);
  homeStats.possession = homePossession;
  awayStats.possession = 100 - homePossession;
  const stats: TeamMatchStats[] = [{ period: "total", home: homeStats, away: awayStats, provenance: ctx.provenance }];
  if (level === "A") {
    for (const part of ["1H", "2H"] as const) {
      if (part === "2H" && played < 46) continue;
      const split = (s: Partial<Record<TeamStatKey, number | null>>) => {
        const out: Partial<Record<TeamStatKey, number | null>> = {};
        for (const [k, v] of Object.entries(s) as [TeamStatKey, number | null][]) {
          if (v === null) out[k] = null;
          else if (k === "possession" || k === "pass_accuracy") out[k] = v;
          else if (k === "xg") out[k] = Math.round(v * (part === "1H" ? 0.45 : 0.55) * 100) / 100;
          else out[k] = played < 46 ? (part === "1H" ? v : 0) : half(v, part);
        }
        return out;
      };
      stats.push({ period: part, home: split(homeStats), away: split(awayStats), provenance: ctx.provenance });
    }
  }
  detail.stats = stats;

  const unrated = UNRATED_PLAYER_STATS.has(match.competition.slug);
  if ((level === "A" || unrated) && detail.lineups) {
    const now = played === Infinity ? 90 : played;
    const goalEvents = events.filter((e) => !e.cancelled && (e.type === "goal" || e.type === "penalty_goal" || e.type === "own_goal"));
    let players: PlayerMatchStats[] = [];
    for (const lineup of detail.lineups) {
      const opponent: Side = lineup.side === "home" ? "away" : "home";
      const opponentStats = lineup.side === "home" ? awayStats : homeStats;
      const opponentGoals = goalEvents.filter((e) => e.side === opponent);
      for (const p of [...lineup.starters, ...lineup.substitutes]) {
        const starter = lineup.starters.includes(p);
        const from = p.subbedInAt ?? (starter ? 0 : null);
        if (from === null) continue;
        const to = p.subbedOutAt ?? now;
        const minutes = Math.max(0, to - from);
        if (minutes === 0) continue;
        const onPitch = (m: number | null) => m !== null && m >= from && m <= to;
        const conceded = opponentGoals.filter((e) => onPitch(e.minute)).length;
        const share = now > 0 ? minutes / now : 0;
        const stats = playerStats({
          r: rng(`jog-${match.id}-${p.player.id}`),
          position: p.position ?? "M",
          profile: profileOf(p.player.id),
          minutes,
          goals: p.goals ?? 0,
          assists: events.filter((e) => !e.cancelled && e.assist?.id === p.player.id).length,
          yellowCards: p.yellowCards ?? 0,
          redCards: p.redCards ?? 0,
          conceded,
          opponentOnTarget: Math.round(Math.max(opponentGoals.length, opponentStats.shots_on_target ?? 0) * share),
          penaltiesSaved: events.filter((e) => e.type === "penalty_missed" && e.side === opponent && e.detail === "Defendido" && onPitch(e.minute)).length,
        });
        let rating: Rating | null = null;
        if (!unrated) {
          // A «fonte» da demo dá o seu próprio rating: acompanha o jogo, com ruído.
          const reference = ownRating({ position: p.position, stats, source: "demo" }).rating;
          if (reference) {
            const value = Math.min(10, Math.max(3, reference.value + (r() - 0.5) * 0.8));
            rating = { value: Math.round(value * 10) / 10, kind: "fornecedor", source: "demo", formulaVersion: null };
          }
        }
        players.push({ player: p.player, side: lineup.side, position: p.position, rating, stats });
      }
    }
    // Sem rating da fonte, entra o nosso (nunca os dois na mesma tabela).
    players = withRatings(players, "demo");
    const ratingById = new Map(players.map((p) => [p.player.id, p.rating]));
    for (const lineup of detail.lineups) {
      for (const p of [...lineup.starters, ...lineup.substitutes]) p.rating = ratingById.get(p.player.id) ?? null;
    }
    detail.players = players;
    detail.bestPlayer = bestByRating(players);
  }

  // Mapa de remates e xG só no nível A (secção 3.3).
  if (level === "A" && detail.lineups) {
    const shots: Shot[] = [];
    for (const side of ["home", "away"] as const) {
      const total = (side === "home" ? homeStats : awayStats).shots_total ?? 0;
      const goalsEv = events.filter((e) => e.side === side && !e.cancelled && (e.type === "goal" || e.type === "penalty_goal"));
      for (let i = 0; i < total; i += 1) {
        const isGoal = i < goalsEv.length;
        const x = isGoal ? 88 + r() * 8 : 70 + r() * 27;
        const y = isGoal ? 38 + r() * 24 : 15 + r() * 70;
        const distance = Math.hypot(100 - x, 50 - y);
        shots.push({
          side,
          player: isGoal ? goalsEv[i]!.player : null,
          minute: isGoal ? goalsEv[i]!.minute : int(r, 1, Math.min(90, played === Infinity ? 90 : Math.max(1, played))),
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          xg: Math.round(Math.max(0.02, Math.min(0.85, 0.9 * Math.exp(-distance / 9))) * 100) / 100,
          outcome: isGoal ? "goal" : pick(r, ["on_target", "off_target", "off_target", "blocked", "post"] as const),
        });
      }
    }
    detail.shots = shots;
  }
  return detail;
}

interface MatchSpec {
  competition: Competition;
  seasonLabel: string;
  round: string | null;
  matchday: number | null;
  home: Team;
  away: Team;
  kickoff: number | null;
  stage?: string;
  group?: string;
  /** Sobrepõe o guião aleatório. */
  script?: Script;
  status?: MatchStatus;
  leg?: number;
  firstLeg?: Match;
  trust?: Match["trust"];
  fixedScore?: Score | null;
  note?: string;
  kickoffTimeKnown?: boolean;
}

function addMatch(ctx: Ctx, spec: MatchSpec): Match {
  const { competition, home, away } = spec;
  const day = spec.kickoff === null ? "sem-data" : dayKey(spec.kickoff, ctx.tz);
  const slug = `${home.slug}-${away.slug}-${day}`;
  const id = `demo-jogo-${slug}`;
  const level = competition.coverage;
  const elapsed = spec.kickoff === null ? -1 : (ctx.now - spec.kickoff) / MIN;
  const baseClock: { status: MatchStatus; minute: number | null; addedTime: number | null } =
    spec.status && spec.status !== "scheduled" ? { status: spec.status, minute: null, addedTime: null } : clock(elapsed);
  if (baseClock.status === "scheduled" && spec.kickoffTimeKnown === false) baseClock.status = "time_tbd";
  const played = spec.status === "postponed" || spec.kickoff === null ? -1 : spec.status === "awarded" ? -1 : playedMinute(elapsed);
  const lh = 1.35 * (ctx.strength.get(home.id) ?? 1) / (ctx.strength.get(away.id) ?? 1) ** 0.5;
  const la = 1.05 * (ctx.strength.get(away.id) ?? 1) / (ctx.strength.get(home.id) ?? 1) ** 0.5;
  const script = spec.script ?? plannedScript(id, Math.min(lh, 3), Math.min(la, 3));
  const events = played < 0 ? [] : eventsFrom(ctx, id, home, away, script, played, level !== "D");

  let score: Score | null = played < 0 ? null : scoreFromEvents(events);
  if (spec.fixedScore !== undefined) score = spec.fixedScore;
  if (spec.status === "awarded") score = spec.fixedScore ?? { home: 3, away: 0 };
  const htEvents = events.filter((e) => (e.minute ?? 0) <= 45);
  const halfTime = played >= 46 ? scoreFromEvents(htEvents) : null;
  if (script.shootout && baseClock.status === "finished") {
    const r = rng(`pen-${id}`);
    const { home: homeKicks, away: awayKicks } = script.shootout;
    for (let i = 0; i < Math.max(homeKicks.length, awayKicks.length); i += 1) {
      for (const side of ["home", "away"] as const) {
        const scored = (side === "home" ? homeKicks : awayKicks)[i];
        if (scored === undefined) continue;
        events.push({
          id: `${id}-pen-${events.length + 1}`,
          type: scored ? "shootout_scored" : "shootout_missed",
          side,
          minute: null,
          addedTime: null,
          period: "PEN",
          player: pick(r, (ctx.squads.get(side === "home" ? home.id : away.id) ?? []).filter((p) => p.position !== "G")).player,
          assist: null,
          playerOut: null,
          detail: null,
          cancelled: false,
          provenance: ctx.provenance,
        });
      }
    }
  }
  const shootout = shootoutFromEvents(events);
  const penalties = shootout;
  const aggregate = spec.firstLeg && score ? aggregateForSecondLeg(spec.firstLeg, { home: ref(home), away: ref(away), score }) : null;
  const finished = baseClock.status === "finished" || baseClock.status === "awarded";
  const winnerSource = aggregate ?? score;
  const match: Match = {
    id,
    slug,
    competition: competitionRef(competition),
    seasonId: `${competition.id}-epoca`,
    seasonLabel: spec.seasonLabel,
    stage: spec.stage ?? null,
    group: spec.group ?? null,
    round: spec.round,
    matchday: spec.matchday,
    kickoff: spec.kickoff === null ? null : new Date(spec.kickoff).toISOString(),
    kickoffTimeKnown: spec.kickoffTimeKnown ?? true,
    status: baseClock.status,
    minute: baseClock.minute,
    addedTime: baseClock.addedTime,
    home: ref(home),
    away: ref(away),
    score,
    halfTime,
    penalties,
    decidedBy: baseClock.status === "awarded" ? "awarded" : finished ? decidedByFrom({ extraTimePlayed: Boolean(script.extraTime), penalties }) : null,
    winner: finished ? winnerOf(winnerSource, penalties) : null,
    aggregate,
    leg: spec.leg ?? null,
    redCards: played < 0 ? null : redCardsFromEvents(events),
    venue: home.venue,
    referee: level === "D" ? null : `${pick(rng(`arb-${id}`), FIRST_NAMES)} ${pick(rng(`arb2-${id}`), LAST_NAMES)}`,
    attendance: finished && level !== "D" ? int(rng(`pub-${id}`), 1200, 38000) : null,
    tvChannels: null,
    coverage: level,
    trust: spec.trust ?? null,
    note: spec.note ?? null,
    provenance: ctx.provenance,
    version: 1 + events.length + (finished ? 1 : 0),
  };
  ctx.matches.push(match);
  ctx.details.set(id, buildDetail(ctx, match, events, played, level));
  return match;
}

function competition(ctx: Ctx, input: Omit<Competition, "id" | "provenance" | "currentSeasonId" | "officialUrl">): Competition {
  const id = `demo-comp-${input.slug}`;
  return { ...input, id, officialUrl: null, currentSeasonId: `${id}-epoca`, provenance: ctx.provenance };
}

export function generateDemo(nowMs: number, timeZone = "Europe/Lisbon"): DemoDataset {
  const generatedAt = new Date(nowMs).toISOString();
  const ctx: Ctx = {
    now: nowMs,
    today: dayKey(nowMs, timeZone),
    tz: timeZone,
    provenance: { source: "demo", sourceUpdatedAt: generatedAt, fetchedAt: generatedAt },
    teams: new Map(),
    strength: new Map(),
    squads: new Map(),
    matches: [],
    details: new Map(),
  };
  const season = "2026/27";
  const primeira = PRIMEIRA.map((s) => teamFromSeed(ctx, s));
  const segunda = SEGUNDA.map((s) => teamFromSeed(ctx, s));
  const continental = CONTINENTAL.map((s) => teamFromSeed(ctx, s, NATIONALITIES_INT));
  const distrital = DISTRITAL.map((s) => teamFromSeed(ctx, s));
  const nacionalA = NACIONAL_A.map((s) => teamFromSeed(ctx, s));
  const nacionalB = NACIONAL_B.map((s) => teamFromSeed(ctx, s));

  const association: Association = { slug: "af-demo", name: "Associação de Futebol Demo", shortName: "AF Demo", region: "continente", officialUrl: null };
  const comps = {
    primeira: competition(ctx, { slug: "primeira-liga-demo", name: "Primeira Liga Demo", shortName: "Primeira Demo", area: "Portugal", scope: "portugal", coverage: "A", type: "league", tier: 1, gender: "m", ageGroup: "senior", associationSlug: null, sortOrder: 10 }),
    segunda: competition(ctx, { slug: "segunda-liga-demo", name: "Segunda Liga Demo", shortName: "Segunda Demo", area: "Portugal", scope: "portugal", coverage: "B", type: "league", tier: 2, gender: "m", ageGroup: "senior", associationSlug: null, sortOrder: 20 }),
    nacional: competition(ctx, { slug: "campeonato-nacional-demo", name: "Campeonato Nacional Demo", shortName: "Nacional Demo", area: "Portugal", scope: "portugal", coverage: "C", type: "league", tier: 3, gender: "m", ageGroup: "senior", associationSlug: null, sortOrder: 30 }),
    taca: competition(ctx, { slug: "taca-demo", name: "Taça Demo", shortName: "Taça Demo", area: "Portugal", scope: "portugal", coverage: "C", type: "cup", tier: null, gender: "m", ageGroup: "senior", associationSlug: null, sortOrder: 40 }),
    continental: competition(ctx, { slug: "taca-continental-demo", name: "Taça Continental Demo", shortName: "Continental Demo", area: "Europa", scope: "internacional", coverage: "B", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", associationSlug: null, sortOrder: 100 }),
    distrital: competition(ctx, { slug: "divisao-de-honra-demo", name: "Divisão de Honra Demo", shortName: "Honra Demo", area: "AF Demo", scope: "distrital", coverage: "D", type: "league", tier: 5, gender: "m", ageGroup: "senior", associationSlug: "af-demo", sortOrder: 500 }),
  };
  const config = new Map<string, CompetitionConfig>();

  // Primeira Liga Demo: jornada 12 hoje, com jogos em todos os estados.
  {
    const rounds = roundRobin(primeira.map((t) => t.id));
    const current = 12;
    // Equipas com jogos da taça a meio da semana: nunca no jogo tardio.
    const cupTeams = new Set([primeira[0]!.id, primeira[2]!.id, primeira[3]!.id]);
    rounds.forEach((pairs, i) => {
      const round = i + 1;
      const day = addDays(ctx.today, (round - current) * 7);
      // Na jornada anterior há um jogo às 23:30, que acaba já no dia seguinte.
      const late = round === current - 1 ? pairs.findIndex(([h, a]) => !cupTeams.has(h) && !cupTeams.has(a)) : -1;
      pairs.forEach(([h, a], j) => {
        const home = ctx.teams.get(h)!;
        const away = ctx.teams.get(a)!;
        let kickoff = at(day, j === late ? "23:30" : (["15:30", "18:00", "20:30", "20:45", "17:00"][j] ?? "20:30"), timeZone);
        let script: Script | undefined;
        if (round === current) {
          // Hoje: terminado, intervalo, 2.ª parte (com golo anulado pelo VAR), 1.ª parte e por começar.
          const offsets = [-130, -55, -85, -20, 150];
          kickoff = Math.floor((nowMs + (offsets[j] ?? 150) * MIN) / (5 * MIN)) * 5 * MIN;
          if (j === 2) script = { goals: [{ side: "home", minute: 23 }, { side: "away", minute: 61, kind: "own_goal" }], cards: [{ side: "away", minute: 34, type: "yellow_card" }], disallowed: { side: "away", minute: 66 } };
        }
        addMatch(ctx, { competition: comps.primeira, seasonLabel: season, round: `Jornada ${round}`, matchday: round, home, away, kickoff, ...(script ? { script } : {}) });
      });
    });
    config.set(comps.primeira.id, {
      rules: GENERIC_RULES,
      stages: [],
      tables: [{ stage: null, group: null, teamIds: primeira.map((t) => t.id), adjustments: [], zones: [
        { id: "campeao", label: "Fase de grupos da Taça Continental Demo", kind: "qualification", fromPosition: 1, toPosition: 2 },
        { id: "pre", label: "Pré-eliminatória da Taça Continental Demo", kind: "qualification_secondary", fromPosition: 3, toPosition: 3 },
        { id: "playoff", label: "Play-off de manutenção", kind: "relegation_playoff", fromPosition: 9, toPosition: 9 },
        { id: "descida", label: "Descida de divisão", kind: "relegation", fromPosition: 10, toPosition: 10 },
      ] }],
    });
  }

  // Segunda Liga Demo: equipa B, jogo atribuído na secretaria, jogo adiado sem data e dedução de pontos.
  {
    const rounds = roundRobin(segunda.map((t) => t.id));
    const current = 10;
    rounds.forEach((pairs, i) => {
      const round = i + 1;
      const day = addDays(ctx.today, (round - current) * 7 + (round === current ? 0 : -1));
      pairs.forEach(([h, a], j) => {
        const home = ctx.teams.get(h)!;
        const away = ctx.teams.get(a)!;
        let kickoff: number | null = at(day, ["11:00", "15:00", "17:30", "19:00"][j] ?? "15:00", timeZone);
        const spec: Partial<MatchSpec> = {};
        if (round === current) {
          kickoff = Math.floor((nowMs + ([-100, -35, 60, 240][j] ?? 60) * MIN) / (5 * MIN)) * 5 * MIN;
        }
        if (round === 4 && j === 0) {
          spec.status = "awarded";
          spec.fixedScore = { home: 3, away: 0 };
          spec.note = "Resultado atribuído pelo conselho de disciplina (demo).";
        }
        if (round === 7 && j === 1) {
          kickoff = null;
          spec.status = "postponed";
          spec.note = "Adiado por mau estado do relvado. Nova data por marcar (demo).";
        }
        addMatch(ctx, { competition: comps.segunda, seasonLabel: season, round: `Jornada ${round}`, matchday: round, home, away, kickoff, ...spec });
      });
    });
    const brisa = segunda.find((t) => t.shortName === "Brisa Seixo")!;
    config.set(comps.segunda.id, {
      rules: GENERIC_RULES,
      stages: [],
      tables: [{ stage: null, group: null, teamIds: segunda.map((t) => t.id), adjustments: [{ teamId: brisa.id, points: -3, reason: "Dedução de 3 pontos por salários em atraso (demo)" }], zones: [
        { id: "sobe", label: "Subida de divisão", kind: "promotion", fromPosition: 1, toPosition: 2 },
        { id: "playoff", label: "Play-off de subida", kind: "playoff", fromPosition: 3, toPosition: 3 },
        { id: "desce", label: "Descida de divisão", kind: "relegation", fromPosition: 7, toPosition: 8 },
      ] }],
    });
  }

  // Taça Demo (nível C): quartos de final num só jogo (um no prolongamento, outro nos penáltis)
  // e meias-finais a duas mãos, uma decidida no prolongamento e penáltis.
  {
    const ventania = primeira[0]!;
    const ribeira = primeira[2]!;
    const arribas = segunda[1]!;
    const uniao = primeira[3]!;
    const quartos = at(addDays(ctx.today, -11), "20:45", timeZone);
    const qf = (home: Team, away: Team, script: Script, offset: number) =>
      addMatch(ctx, { competition: comps.taca, seasonLabel: season, round: "Quartos de final", matchday: null, home, away, kickoff: quartos + offset * 60 * MIN, script });
    qf(ventania, segunda[2]!, { goals: [{ side: "home", minute: 18 }, { side: "home", minute: 71 }], cards: [{ side: "away", minute: 40, type: "yellow_card" }] }, -2);
    qf(primeira[7]!, ribeira, { goals: [{ side: "home", minute: 33 }, { side: "away", minute: 80 }, { side: "away", minute: 104 }], cards: [], extraTime: true }, 0);
    qf(arribas, primeira[9]!, { goals: [], cards: [{ side: "home", minute: 55, type: "yellow_card" }], extraTime: true, shootout: { home: [true, true, true, true, true], away: [true, true, true, true, false] } }, -1);
    qf(segunda[4]!, uniao, { goals: [{ side: "away", minute: 9 }, { side: "away", minute: 52 }, { side: "away", minute: 88, kind: "penalty_goal" }], cards: [] }, 1);
    const firstLeg = addMatch(ctx, {
      competition: comps.taca, seasonLabel: season, round: "Meias-finais", matchday: null, home: ventania, away: ribeira, leg: 1,
      kickoff: at(addDays(ctx.today, -5), "21:00", timeZone),
      script: { goals: [{ side: "home", minute: 12 }, { side: "away", minute: 50 }, { side: "home", minute: 77 }], cards: [] },
    });
    addMatch(ctx, {
      competition: comps.taca, seasonLabel: season, round: "Meias-finais", matchday: null, home: ribeira, away: ventania, leg: 2, firstLeg,
      kickoff: at(addDays(ctx.today, -3), "21:00", timeZone),
      script: {
        goals: [{ side: "home", minute: 64 }],
        cards: [{ side: "away", minute: 88, type: "yellow_card" }],
        extraTime: true,
        shootout: { home: [true, true, false, true, true], away: [true, true, true, false, false] },
      },
    });
    const otherFirst = addMatch(ctx, {
      competition: comps.taca, seasonLabel: season, round: "Meias-finais", matchday: null, home: arribas, away: uniao, leg: 1,
      kickoff: at(addDays(ctx.today, -4), "19:15", timeZone),
      script: { goals: [{ side: "away", minute: 33 }], cards: [] },
    });
    addMatch(ctx, {
      competition: comps.taca, seasonLabel: season, round: "Meias-finais", matchday: null, home: uniao, away: arribas, leg: 2, firstLeg: otherFirst,
      kickoff: at(addDays(ctx.today, 3), "20:45", timeZone),
    });
  }

  // Taça Continental Demo: fase de liga (14 equipas, 4 jornadas cada, critérios próprios, sem confronto
  // direto), play-off a duas mãos (5.º–12.º) e quartos de final a duas mãos com os quatro primeiros.
  {
    const LIGA = "Fase de liga";
    const PLAYOFF = "Play-off";
    const QUARTOS = "Quartos de final";
    const rules: StandingsRules = { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["goal_difference", "goals_for", "away_goals_for", "wins"], reapplyHeadToHead: false, formLength: 5 };
    const field = [primeira[1]!, primeira[5]!, ...continental];
    const portuguese = new Set([primeira[1]!.id, primeira[5]!.id]);
    const leagueDays = [-60, -46, -32, -18];
    roundRobin(field.map((t) => t.id))
      .slice(0, leagueDays.length)
      .forEach((pairs, i) => {
        pairs.forEach(([h, a], j) => {
          addMatch(ctx, {
            competition: comps.continental, seasonLabel: season, stage: LIGA, round: `Jornada ${i + 1}`, matchday: i + 1,
            home: ctx.teams.get(h)!, away: ctx.teams.get(a)!, kickoff: at(addDays(ctx.today, leagueDays[i]!), j % 2 === 0 ? "17:45" : "20:00", timeZone),
          });
        });
      });
    const league = ctx.matches.filter((m) => m.competition.id === comps.continental.id).map(standingsMatch).filter((m): m is StandingsMatch => m !== null);
    const order = computeStandings({ teams: field.map(ref), matches: league, rules }).map((r) => ctx.teams.get(r.team.id)!);

    // Play-off: 5.º–12.º, 8.º–9.º… A equipa pior classificada joga a 1.ª mão em casa; uma eliminatória vai a penáltis.
    const winners: Team[] = [];
    [[4, 11], [5, 10], [6, 9], [7, 8]].forEach(([better, worse], k) => {
      const hi = order[better!]!;
      const lo = order[worse!]!;
      const first = addMatch(ctx, { competition: comps.continental, seasonLabel: season, stage: PLAYOFF, round: PLAYOFF, matchday: null, home: lo, away: hi, leg: 1, kickoff: at(addDays(ctx.today, -11), k % 2 === 0 ? "17:45" : "20:00", timeZone) });
      const second = addMatch(ctx, {
        competition: comps.continental, seasonLabel: season, stage: PLAYOFF, round: PLAYOFF, matchday: null, home: hi, away: lo, leg: 2, firstLeg: first,
        kickoff: at(addDays(ctx.today, -4), k % 2 === 0 ? "17:45" : "20:00", timeZone), script: secondLegScript(`${hi.id}-${lo.id}`, first, k === 2),
      });
      winners.push(second.winner === "home" ? hi : lo);
    });

    // Quartos: 1.º contra o vencedor de 8.º–9.º, 2.º contra 7.º–10.º… 1.ª mão em casa de quem veio do play-off.
    // Hoje joga-se a 1.ª mão das eliminatórias sem equipas portuguesas (que jogam hoje na liga); a primeira está a decorrer.
    let today = 0;
    [[0, 3], [1, 2], [2, 1], [3, 0]].forEach(([seed, from]) => {
      const top = order[seed!]!;
      const challenger = winners[from!]!;
      const local = portuguese.has(top.id) || portuguese.has(challenger.id);
      const kickoff = local
        ? at(addDays(ctx.today, 2), "20:00", timeZone)
        : today++ === 0
          ? Math.floor((nowMs - 40 * MIN) / (5 * MIN)) * 5 * MIN
          : at(ctx.today, "21:00", timeZone);
      const first = addMatch(ctx, { competition: comps.continental, seasonLabel: season, stage: QUARTOS, round: QUARTOS, matchday: null, home: challenger, away: top, leg: 1, kickoff });
      addMatch(ctx, { competition: comps.continental, seasonLabel: season, stage: QUARTOS, round: QUARTOS, matchday: null, home: top, away: challenger, leg: 2, firstLeg: first, kickoff: at(addDays(ctx.today, local ? 10 : 7), "20:00", timeZone) });
    });

    config.set(comps.continental.id, {
      rules,
      stages: [
        { name: LIGA, kind: "league", order: 1 },
        { name: PLAYOFF, kind: "playoff", order: 2 },
        { name: QUARTOS, kind: "knockout", order: 3 },
      ],
      tables: [{
        stage: LIGA, group: null, teamIds: field.map((t) => t.id), adjustments: [],
        zones: [
          { id: "quartos", label: "Quartos de final", kind: "qualification", fromPosition: 1, toPosition: 4 },
          { id: "playoff", label: "Play-off dos quartos de final", kind: "qualification_secondary", fromPosition: 5, toPosition: 12 },
        ],
      }],
    });
  }

  // Campeonato Nacional Demo (nível C): 1.ª fase em duas séries; os três primeiros de cada uma passam à
  // fase de subida, que começa com metade dos pontos da 1.ª fase (regra da competição, guardada nos dados).
  {
    const FASE1 = "1.ª fase";
    const SUBIDA = "Fase de subida";
    const series = [["Série A", nacionalA], ["Série B", nacionalB]] as const;
    for (const [group, teams] of series) {
      roundRobin(teams.map((t) => t.id)).forEach((pairs, i) => {
        const day = addDays(ctx.today, -(16 - (i + 1)) * 7);
        pairs.forEach(([h, a], j) => {
          addMatch(ctx, { competition: comps.nacional, seasonLabel: season, stage: FASE1, group, round: `Jornada ${i + 1}`, matchday: i + 1, home: ctx.teams.get(h)!, away: ctx.teams.get(a)!, kickoff: at(day, j === 0 ? "11:00" : "15:00", timeZone) });
        });
      });
    }
    const carried: TableConfig["adjustments"] = [];
    const finalists: Team[] = [];
    for (const [group, teams] of series) {
      const matches = ctx.matches.filter((m) => m.competition.id === comps.nacional.id && m.group === group).map(standingsMatch).filter((m): m is StandingsMatch => m !== null);
      const table = computeStandings({ teams: teams.map(ref), matches, rules: GENERIC_RULES });
      for (const row of table.slice(0, 3)) {
        finalists.push(ctx.teams.get(row.team.id)!);
        carried.push({ teamId: row.team.id, points: Math.ceil(row.points / 2), reason: `Metade dos ${row.points} pontos da 1.ª fase, arredondada por excesso (demo)` });
      }
    }
    const current = 3;
    roundRobin(finalists.map((t) => t.id))
      .slice(0, finalists.length - 1)
      .forEach((pairs, i) => {
        const round = i + 1;
        const day = addDays(ctx.today, (round - current) * 7);
        pairs.forEach(([h, a], j) => {
          let kickoff = at(day, ["11:00", "15:00", "17:00"][j] ?? "15:00", timeZone);
          if (round === current) kickoff = Math.floor((nowMs + ([-150, -65, 180][j] ?? 180) * MIN) / (5 * MIN)) * 5 * MIN;
          addMatch(ctx, { competition: comps.nacional, seasonLabel: season, stage: SUBIDA, round: `Jornada ${round}`, matchday: round, home: ctx.teams.get(h)!, away: ctx.teams.get(a)!, kickoff });
        });
      });
    const seriesZone = [{ id: "subida", label: "Fase de subida", kind: "qualification" as const, fromPosition: 1, toPosition: 3 }];
    config.set(comps.nacional.id, {
      rules: GENERIC_RULES,
      stages: [
        { name: FASE1, kind: "groups", order: 1 },
        { name: SUBIDA, kind: "league", order: 2 },
      ],
      tables: [
        { stage: FASE1, group: "Série A", teamIds: nacionalA.map((t) => t.id), adjustments: [], zones: seriesZone },
        { stage: FASE1, group: "Série B", teamIds: nacionalB.map((t) => t.id), adjustments: [], zones: seriesZone },
        { stage: SUBIDA, group: null, teamIds: finalists.map((t) => t.id), adjustments: carried, zones: [{ id: "sobe", label: "Subida à Segunda Liga Demo", kind: "promotion", fromPosition: 1, toPosition: 2 }] },
      ],
    });
  }

  // Distrital (nível D): resultados da comunidade com estados de confiança.
  {
    const rounds = roundRobin(distrital.map((t) => t.id));
    const current = 6;
    rounds.forEach((pairs, i) => {
      const round = i + 1;
      const day = addDays(ctx.today, (round - current) * 7);
      pairs.forEach(([h, a], j) => {
        const home = ctx.teams.get(h)!;
        const away = ctx.teams.get(a)!;
        const timeKnown = !(round === current + 1 && j === 0);
        const kickoff = at(day, timeKnown ? "15:00" : "00:00", timeZone);
        const spec: MatchSpec = { competition: comps.distrital, seasonLabel: season, round: `Jornada ${round}`, matchday: round, home, away, kickoff, kickoffTimeKnown: timeKnown };
        if (kickoff <= nowMs && kickoff > nowMs - 110 * MIN) {
          // Distrital sem acompanhamento ao vivo: sem minuto nem resultado até alguém o submeter.
          spec.status = "in_progress";
          spec.fixedScore = null;
          spec.script = { goals: [], cards: [] };
          spec.note = "Sem acompanhamento ao vivo. O resultado aparece quando for submetido.";
        } else if (kickoff <= nowMs - 110 * MIN) {
          // Resultado e marcadores vêm de submissões; o estado de confiança decide se conta.
          const r = rng(`dist-${home.id}-${away.id}-${round}`);
          const real = { home: poisson(r, 1.5), away: poisson(r, 1.1) };
          const kind = (round * 3 + j) % 6;
          const submissions: ResultSubmission[] = [];
          const sub = (n: number, score: Score, clubSide: "home" | "away" | null = null) =>
            submissions.push({ id: `s${submissions.length}`, userId: `u${n}`, clubSide, score, submittedAt: new Date(kickoff + (110 + n) * MIN).toISOString() });
          if (kind === 0) sub(1, real);
          else if (kind === 1) [1, 2, 3].forEach((n) => sub(n, real));
          else if (kind === 2) sub(1, real, "home");
          else if (kind === 3) {
            sub(1, real, "home");
            sub(2, { home: real.home, away: real.away + 1 }, "away");
          } else [1, 2, 3, 4].forEach((n) => sub(n, real));
          const official = kind >= 4 ? { score: real, confirmedBy: "AF Demo", confirmedAt: new Date(kickoff + 3 * 24 * 60 * MIN).toISOString() } : null;
          const decision = resolveTrust(submissions, official);
          spec.trust = decision.status;
          spec.fixedScore = decision.score;
          spec.status = "finished";
          spec.script = { goals: [], cards: [] };
          if (decision.status === "em_disputa") spec.note = "Duas versões do resultado: em análise pela moderação.";
          if (kind === 0) spec.note = "Resultado ainda sem confirmação.";
        }
        addMatch(ctx, spec);
      });
    });
    config.set(comps.distrital.id, {
      rules: GENERIC_RULES,
      stages: [],
      tables: [{ stage: null, group: null, teamIds: distrital.map((t) => t.id), adjustments: [], zones: [{ id: "sobe", label: "Subida de divisão", kind: "promotion", fromPosition: 1, toPosition: 1 }] }],
    });
  }

  return {
    generatedAt,
    associations: [association],
    competitions: Object.values(comps),
    config,
    teams: [...ctx.teams.values()],
    squads: ctx.squads,
    matches: ctx.matches.sort((a, b) => (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9")),
    details: ctx.details,
  };
}
