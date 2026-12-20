import { formatTime, dayKey, formatShortDate } from "@/domain/time";
import type { CoverageLevel, Provenance } from "@/domain/types";

const SOURCE_LABEL: Record<Provenance["source"], string> = {
  "football-data.org": "football-data.org",
  highlightly: "Highlightly",
  "api-football": "API-Football",
  comunidade: "Comunidade Relvado",
  clube: "Clube (conta verificada)",
  manual: "Equipa Relvado",
  demo: "Dados de demonstração (inventados)",
};

export const COVERAGE_LABEL: Record<CoverageLevel, string> = {
  A: "Cobertura completa",
  B: "Cobertura padrão",
  C: "Cobertura essencial",
  D: "Cobertura da comunidade",
};

/** Origem e hora de cada dado (regra 6): fonte, última atualização e nível de cobertura. */
export function Origem({ provenance, coverage, timeZone, note }: { provenance: Provenance; coverage?: CoverageLevel; timeZone: string; note?: string }) {
  const at = provenance.sourceUpdatedAt ?? provenance.fetchedAt;
  return (
    <p className="text-xs text-texto-2">
      Fonte: {SOURCE_LABEL[provenance.source]} · Atualizado em {formatShortDate(dayKey(at, timeZone))} às {formatTime(at, timeZone)}
      {coverage ? ` · ${COVERAGE_LABEL[coverage]} (nível ${coverage})` : ""}
      {note ? ` · ${note}` : ""}
    </p>
  );
}
