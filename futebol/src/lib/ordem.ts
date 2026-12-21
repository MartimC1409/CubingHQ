/**
 * Ordem das competições na página inicial (secção 4): por omissão a do catálogo (Portugal por
 * escalão, UEFA, top-5, resto); o utilizador pode mudá-la, e a escolha fica neste dispositivo.
 */

/** Ordem efetiva: a escolhida (só as que ainda existem) e, a seguir, as novas pela ordem por omissão. */
export function effectiveOrder(competitions: readonly { id: string; sortOrder: number }[], custom: readonly string[] | null): string[] {
  const byDefault = [...competitions].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => c.id);
  if (!custom || custom.length === 0) return byDefault;
  const known = new Set(byDefault);
  const chosen = custom.filter((id, i) => known.has(id) && custom.indexOf(id) === i);
  const picked = new Set(chosen);
  return [...chosen, ...byDefault.filter((id) => !picked.has(id))];
}

/** Move uma competição uma posição para cima (-1) ou para baixo (+1); nos extremos, não muda nada. */
export function moveCompetition(order: readonly string[], id: string, delta: -1 | 1): string[] {
  const i = order.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}
