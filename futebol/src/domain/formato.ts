/** Números em português de Portugal: vírgula decimal («7,4»). */
export function formatDecimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",");
}

/** Nível 1–5 da escala de ratings (secção 7): <6,0 · 6,0–6,4 · 6,5–6,9 · 7,0–7,9 · ≥8,0. */
export function ratingLevel(value: number): 1 | 2 | 3 | 4 | 5 {
  if (value < 6) return 1;
  if (value < 6.5) return 2;
  if (value < 7) return 3;
  if (value < 8) return 4;
  return 5;
}

export function minuteLabel(minute: number | null, addedTime: number | null): string {
  if (minute === null) return "";
  return addedTime ? `${minute}+${addedTime}'` : `${minute}'`;
}
