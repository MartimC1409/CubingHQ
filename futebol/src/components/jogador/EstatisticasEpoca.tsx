import Link from "next/link";
import { PLAYER_STAT_GROUPS, PLAYER_STAT_LABEL, type PlayerStatRow } from "@/config/estatisticas";
import { STAT_MODES, STAT_MODE_LABEL, percentage, savePercentage, statValue, type SeasonSummary, type StatMode } from "@/domain/epoca";
import { formatDecimal } from "@/domain/formato";
import type { PositionGroup } from "@/domain/types";

function rowValue(row: PlayerStatRow, s: SeasonSummary, mode: StatMode): { label: string; text: string } | null {
  switch (row.kind) {
    case "stat": {
      const v = statValue(s, row.key, mode);
      if (v === null) return null;
      return { label: PLAYER_STAT_LABEL[row.key], text: mode === "total" ? String(v) : formatDecimal(v, 2) };
    }
    case "pct": {
      const v = percentage(s, row.part, row.whole);
      return v === null ? null : { label: row.label, text: `${formatDecimal(v, 0)}%` };
    }
    case "savePct": {
      const v = savePercentage(s);
      return v === null ? null : { label: "Percentagem de defesas", text: `${formatDecimal(v, 0)}%` };
    }
    case "cleanSheets": {
      if (s.cleanSheets === null) return null;
      if (mode === "total") return { label: "Jogos sem sofrer golos", text: String(s.cleanSheets) };
      return s.appearances > 0 ? { label: "Jogos sem sofrer golos", text: `${formatDecimal((s.cleanSheets / s.appearances) * 100, 0)}%` } : null;
    }
  }
}

/** Estatísticas da época com alternância total / por jogo / por 90 minutos (links: funciona sem JavaScript). */
export function EstatisticasEpoca({ summary, position, mode, hrefFor }: { summary: SeasonSummary; position: PositionGroup | null; mode: StatMode; hrefFor: (mode: StatMode) => string }) {
  const keeper = position === "G";
  const groups = PLAYER_STAT_GROUPS.filter((g) => (keeper ? !g.outfield : !g.keeper))
    .map((g) => ({ title: g.title, rows: g.rows.map((r) => rowValue(r, summary, mode)).filter((r): r is { label: string; text: string } => r !== null) }))
    .filter((g) => g.rows.length > 0);
  const per90Blocked = mode === "90" && (summary.minutes ?? 0) < 90;
  return (
    <div className="space-y-3">
      <nav aria-label="Modo das estatísticas" className="flex gap-2">
        {STAT_MODES.map((m) => (
          <Link
            key={m}
            href={hrefFor(m)}
            scroll={false}
            aria-current={m === mode ? "true" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${m === mode ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}
          >
            {STAT_MODE_LABEL[m]}
          </Link>
        ))}
      </nav>
      {per90Blocked ? <p className="text-sm text-texto-2">Valores por 90 minutos só a partir de 90 minutos jogados.</p> : null}
      {groups.length === 0 ? (
        <p className="text-sm text-texto-2">Sem dados disponíveis.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.map((g) => (
            <section key={g.title} className="rounded-lg border border-linha bg-superficie p-3">
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">{g.title}</h4>
              <dl className="divide-y divide-linha text-sm">
                {g.rows.map((r) => (
                  <div key={r.label} className="flex min-h-9 items-center justify-between gap-3">
                    <dt>{r.label}</dt>
                    <dd className="font-semibold tabular-nums">{r.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
      <p className="text-xs text-texto-2">Uma estatística só aparece quando a fonte a deu em todos os jogos; taxas em percentagem não mudam com o modo.</p>
    </div>
  );
}
