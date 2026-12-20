import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Cabeçalho com o segredo partilhado entre o worker e a app (REVALIDACAO_SEGREDO). */
export const REVALIDATION_HEADER = "x-revalidacao-segredo";
export const MAX_TAGS = 200;
const MAX_BODY_BYTES = 32 * 1024;

const bodySchema = z.object({
  tags: z
    .array(z.string().regex(/^[a-z0-9:-]{1,120}$/, "etiqueta inválida"))
    .min(1)
    .max(MAX_TAGS),
});

export type RevalidationCheck =
  | { ok: true; tags: string[] }
  | { ok: false; status: 400 | 401 | 413 | 503; error: string };

/** Comparação em tempo constante (resumos SHA-256 do mesmo tamanho). */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Valida um pedido de invalidação da cache: segredo certo, corpo pequeno, só etiquetas com o
 * formato das nossas (etiquetas.ts). Nada do pedido chega ao resto da app sem passar por aqui.
 */
export function checkRevalidation(secretHeader: string | null, expectedSecret: string | undefined, rawBody: string): RevalidationCheck {
  if (!expectedSecret || expectedSecret.length < 32) {
    return { ok: false, status: 503, error: "Invalidação da cache não configurada (REVALIDACAO_SEGREDO)." };
  }
  if (!secretHeader || !sameSecret(secretHeader, expectedSecret)) {
    return { ok: false, status: 401, error: "Não autorizado." };
  }
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "Pedido demasiado grande." };
  }
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, error: "Corpo inválido." };
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return { ok: false, status: 400, error: "Etiquetas inválidas." };
  return { ok: true, tags: [...new Set(parsed.data.tags)] };
}
