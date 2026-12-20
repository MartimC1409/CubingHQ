/**
 * Nome da área de uma competição a partir do código guardado (catálogo em config/competicoes.ts):
 * ISO 3166-1 alfa-2 («PT»), subdivisões do Reino Unido («GB-ENG») ou continentes («EU», «SAM», «AF», «WORLD»).
 * Texto que já é um nome (modo demo) passa sem mudar.
 */
const SPECIAL: Record<string, string> = {
  EU: "Europa",
  WORLD: "Mundo",
  SAM: "América do Sul",
  AF: "África",
  "GB-ENG": "Inglaterra",
  "GB-SCT": "Escócia",
  "GB-WLS": "País de Gales",
  "GB-NIR": "Irlanda do Norte",
};

let regions: Intl.DisplayNames | null = null;

export function areaName(area: string): string {
  if (SPECIAL[area]) return SPECIAL[area];
  if (/^[A-Z]{2}$/.test(area)) {
    regions ??= new Intl.DisplayNames(["pt-PT"], { type: "region" });
    return regions.of(area) ?? area;
  }
  return area;
}
