import type { Match, MatchStatus } from "./types";

export type StatusGroup = "live" | "upcoming" | "finished" | "other";

interface StatusInfo {
  group: StatusGroup;
  /** Etiqueta longa (página do jogo). */
  label: string;
  /** Etiqueta curta para a linha da lista (cabe em ~5 caracteres). */
  short: string;
}

/**
 * Textos em português de Portugal para cada estado.
 * «Adiado», «suspenso», «interrompido», «cancelado» e afins ficam no grupo "other":
 * não aparecem em «Próximos» nem em «Terminados», mas aparecem em «Todos».
 */
export const STATUS_INFO: Record<MatchStatus, StatusInfo> = {
  scheduled: { group: "upcoming", label: "Por começar", short: "" },
  time_tbd: { group: "upcoming", label: "Hora por definir", short: "A def." },
  first_half: { group: "live", label: "1.ª parte", short: "1.ª P" },
  half_time: { group: "live", label: "Intervalo", short: "Int." },
  second_half: { group: "live", label: "2.ª parte", short: "2.ª P" },
  in_progress: { group: "live", label: "A decorrer", short: "Ao vivo" },
  extra_time: { group: "live", label: "Prolongamento", short: "Prol." },
  break: { group: "live", label: "Pausa", short: "Pausa" },
  penalties: { group: "live", label: "Penáltis", short: "Pen." },
  finished: { group: "finished", label: "Terminado", short: "Fim" },
  awarded: { group: "finished", label: "Decidido na secretaria", short: "Secr." },
  walkover: { group: "finished", label: "Falta de comparência", short: "F.C." },
  postponed: { group: "other", label: "Adiado", short: "Adiado" },
  suspended: { group: "other", label: "Suspenso", short: "Susp." },
  interrupted: { group: "other", label: "Interrompido", short: "Interr." },
  abandoned: { group: "other", label: "Abandonado", short: "Aband." },
  cancelled: { group: "other", label: "Cancelado", short: "Canc." },
  unknown: { group: "other", label: "Estado desconhecido", short: "?" },
};

export function statusGroup(status: MatchStatus): StatusGroup {
  return STATUS_INFO[status].group;
}

export function isLive(status: MatchStatus): boolean {
  return STATUS_INFO[status].group === "live";
}

export function isFinished(status: MatchStatus): boolean {
  return STATUS_INFO[status].group === "finished";
}

/** Há bola a rolar (o minuto avança). Intervalo, pausa e penáltis não contam. */
export function isClockRunning(status: MatchStatus): boolean {
  return status === "first_half" || status === "second_half" || status === "extra_time" || status === "in_progress";
}

/** O resultado deve aparecer (jogo começou ou terminou). */
export function hasScoreToShow(match: Pick<Match, "status" | "score">): boolean {
  if (match.score === null) return false;
  const group = statusGroup(match.status);
  return group === "live" || group === "finished" || match.status === "suspended" || match.status === "interrupted" || match.status === "abandoned";
}

/**
 * Texto do minuto para a linha do jogo: «67'», «45+2'», «Int.».
 * Só mostra minuto quando a fonte o deu; caso contrário mostra o estado.
 */
export function liveClockLabel(match: Pick<Match, "status" | "minute" | "addedTime">): string {
  if (isClockRunning(match.status) && match.minute !== null) {
    return match.addedTime ? `${match.minute}+${match.addedTime}'` : `${match.minute}'`;
  }
  return STATUS_INFO[match.status].short || STATUS_INFO[match.status].label;
}
