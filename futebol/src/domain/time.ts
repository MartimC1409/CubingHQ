/**
 * Datas e fusos horários.
 *
 * Os dados guardam-se em UTC. A apresentação usa o fuso do utilizador
 * (por omissão Europe/Lisbon; nos Açores, Atlantic/Azores). Um «dia» é sempre
 * o dia civil no fuso do utilizador, por isso tem 23, 24 ou 25 horas
 * consoante a mudança de hora.
 */

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFormatterCache.set(timeZone, f);
  }
  return f;
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallClock(instantMs: number, timeZone: string): WallClock {
  const parts = partsFormatter(timeZone).formatToParts(new Date(instantMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** Diferença, em minutos, entre a hora local no fuso e UTC, nesse instante. */
export function offsetMinutes(instantMs: number, timeZone: string): number {
  const w = wallClock(instantMs, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  const truncated = instantMs - (((instantMs % 1000) + 1000) % 1000);
  return Math.round((asUtc - truncated) / 60_000);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function isDayKey(value: string): boolean {
  const m = DAY_KEY_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function parseDayKey(dayKey: string): { y: number; m: number; d: number } {
  const match = DAY_KEY_RE.exec(dayKey);
  if (!match || !isDayKey(dayKey)) throw new RangeError(`Dia inválido: ${dayKey}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** Dia civil («AAAA-MM-DD») de um instante, no fuso indicado. */
export function dayKey(instant: string | number | Date, timeZone: string): string {
  const ms = instant instanceof Date ? instant.getTime() : typeof instant === "number" ? instant : Date.parse(instant);
  const w = wallClock(ms, timeZone);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** Soma (ou subtrai) dias a um dia civil. Independente de fusos. */
export function addDays(key: string, days: number): string {
  const { y, m, d } = parseDayKey(key);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Instante UTC em que começa a hora local indicada (resolve a mudança de hora). */
function localToUtc(y: number, m: number, d: number, hour: number, timeZone: string): number {
  const guess = Date.UTC(y, m - 1, d, hour);
  // Duas iterações chegam para convergir mesmo nos dias de mudança de hora.
  let utc = guess - offsetMinutes(guess, timeZone) * 60_000;
  utc = guess - offsetMinutes(utc, timeZone) * 60_000;
  return utc;
}

/**
 * Intervalo [início, fim) em UTC que corresponde ao dia civil no fuso indicado.
 * Usado para pedir à base de dados os jogos «de hoje» em Portugal.
 */
export function dayRangeUtc(key: string, timeZone: string): { start: string; end: string } {
  const { y, m, d } = parseDayKey(key);
  const next = parseDayKey(addDays(key, 1));
  const start = localToUtc(y, m, d, 0, timeZone);
  const end = localToUtc(next.y, next.m, next.d, 0, timeZone);
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

/** Hora «HH:MM» no fuso indicado. */
export function formatTime(instant: string, timeZone: string): string {
  const w = wallClock(Date.parse(instant), timeZone);
  return `${pad(w.hour)}:${pad(w.minute)}`;
}

const WEEKDAYS_SHORT = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];
const WEEKDAYS_LONG = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MONTHS_SHORT = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const MONTHS_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function weekdayOf(key: string): number {
  const { y, m, d } = parseDayKey(key);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Etiqueta curta da faixa de datas: «Hoje», «Ontem», «Amanhã» ou «sáb. 20». */
export function dayStripLabel(key: string, todayKey: string): { top: string; bottom: string } {
  const { d, m } = parseDayKey(key);
  const weekday = WEEKDAYS_SHORT[weekdayOf(key)] ?? "";
  const dateText = `${d} ${MONTHS_SHORT[m - 1] ?? ""}`;
  if (key === todayKey) return { top: "Hoje", bottom: dateText };
  if (key === addDays(todayKey, -1)) return { top: "Ontem", bottom: dateText };
  if (key === addDays(todayKey, 1)) return { top: "Amanhã", bottom: dateText };
  return { top: weekday, bottom: dateText };
}

/** Data por extenso: «sábado, 20 de dezembro de 2026». */
export function formatLongDate(key: string): string {
  const { y, m, d } = parseDayKey(key);
  return `${WEEKDAYS_LONG[weekdayOf(key)]}, ${d} de ${MONTHS_LONG[m - 1]} de ${y}`;
}

/** Data curta: «20/12/2026». */
export function formatShortDate(key: string): string {
  const { y, m, d } = parseDayKey(key);
  return `${pad(d)}/${pad(m)}/${y}`;
}

/** «há 4 min», «há 2 h», «agora mesmo». Para horas de atualização e notícias. */
export function relativeTime(instant: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.round((nowMs - Date.parse(instant)) / 1000));
  if (diffSec < 45) return "agora mesmo";
  const min = Math.round(diffSec / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.floor(h / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

/** Minutos entre dois instantes (b − a). */
export function minutesBetween(a: string | number, b: string | number): number {
  const ta = typeof a === "number" ? a : Date.parse(a);
  const tb = typeof b === "number" ? b : Date.parse(b);
  return (tb - ta) / 60_000;
}

/** Idade em anos completos num dia («AAAA-MM-DD»), a partir da data de nascimento. */
export function ageOn(birthDate: string, today: string): number | null {
  if (!isDayKey(birthDate) || !isDayKey(today)) return null;
  const b = parseDayKey(birthDate);
  const t = parseDayKey(today);
  const age = t.y - b.y - (t.m < b.m || (t.m === b.m && t.d < b.d) ? 1 : 0);
  return age >= 0 ? age : null;
}
