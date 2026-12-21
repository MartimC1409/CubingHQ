import { formatDecimal, ratingLevel } from "@/domain/formato";
import type { Rating as RatingValue } from "@/domain/types";

/** Rating com cor (escala de 5 níveis) e sempre com o número; «–» quando não há (menos de 15 min). */
export function Rating({ rating, size = "sm" }: { rating: (Pick<RatingValue, "value" | "kind" | "formulaVersion"> & { source?: RatingValue["source"] }) | null; size?: "sm" | "md" }) {
  const box = size === "md" ? "h-7 min-w-10 text-sm" : "h-5 min-w-8 text-xs";
  if (!rating) {
    return (
      <span role="img" className={`inline-flex items-center justify-center rounded text-texto-2 ${box}`} aria-label="Sem rating">
        –
      </span>
    );
  }
  const kind = rating.kind === "fornecedor" ? "rating da fonte" : `rating Relvado ${rating.formulaVersion ?? ""}`.trim();
  return (
    <span
      role="img"
      className={`rating-${ratingLevel(rating.value)} inline-flex items-center justify-center rounded px-1 font-semibold ${box}`}
      title={kind}
      aria-label={`Rating ${formatDecimal(rating.value)} (${kind})`}
    >
      {formatDecimal(rating.value)}
    </span>
  );
}
