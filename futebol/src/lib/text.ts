/**
 * Normalização de texto para slugs e pesquisa tolerante a acentos («guimaraes» = «Guimarães»).
 */
export function stripAccents(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function normalizeForSearch(text: string): string {
  return stripAccents(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function slugify(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Iniciais para o escudo genérico: «Clube Desportivo Ventania» → «CDV»; máx. 3 letras. */
export function initials(name: string): string {
  const words = stripAccents(name)
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(de|da|do|das|dos|e|the|of)$/i.test(w));
  if (words.length === 0) return "?";
  if (words.length === 1) return (words[0] as string).slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** Identificador curto e estável a partir de uma cadeia (para sufixos de URL). */
export function shortHash(input: string, length = 6): string {
  // FNV-1a 32 bits: determinístico, suficiente para distinguir URLs, não é segurança.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(length, "0").slice(-length);
}
