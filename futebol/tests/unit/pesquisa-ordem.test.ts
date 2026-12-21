import { describe, expect, it } from "vitest";
import { MemoryRepository } from "@/data/memoria";
import { generateDemo } from "@/demo/gerador";
import { effectiveOrder, moveCompetition } from "@/lib/ordem";
import { addRecentSearch, groupHits, MAX_RECENT_SEARCHES, rankHits } from "@/lib/pesquisa";

const NOW = Date.parse("2026-12-19T18:40:00Z");

type Hit = { type: "team" | "player" | "competition"; name: string; score: number };
const hit = (type: Hit["type"], name: string, score: number): Hit => ({ type, name, score });

describe("resultados da pesquisa agrupados", () => {
  it("agrupa por equipas, jogadores e competições, por esta ordem, sem grupos vazios", () => {
    const hits = [hit("competition", "Liga", 0.9), hit("team", "Ventania", 0.95), hit("team", "Ventania B", 0.9), hit("competition", "Taça", 0.7)];
    const groups = groupHits(hits, 1);
    expect(groups.map((g) => [g.label, g.total, g.hits.map((h) => h.name)])).toEqual([
      ["Equipas", 2, ["Ventania"]],
      ["Competições", 2, ["Liga"]],
    ]);
  });

  it("limita cada tipo, para equipas a mais não esconderem jogadores e competições", () => {
    const teams = Array.from({ length: 15 }, (_, i) => hit("team", `Equipa ${String(i).padStart(2, "0")}`, 0.9));
    const ranked = rankHits([...teams, hit("player", "Rui", 0.6), hit("competition", "Liga", 0.61)], 10);
    expect(ranked.filter((h) => h.type === "team")).toHaveLength(10);
    expect(ranked.map((h) => h.name).slice(-2)).toEqual(["Liga", "Rui"]);
    // Empates de relevância ficam por ordem alfabética.
    expect(ranked[0]?.name).toBe("Equipa 00");
  });

  it("na demo, gralhas e acentos encontram a equipa e os grupos vêm separados", async () => {
    const repo = new MemoryRepository(generateDemo(NOW));
    const groups = groupHits(await repo.search("ventnia"));
    expect(groups[0]?.label).toBe("Equipas");
    expect(groups[0]?.hits[0]?.name).toBe("Ventania");
    expect((await repo.search("academica torre"))[0]?.name).toBe("Ac. Torre Branca");
    expect((await repo.search("quintas"))[0]?.name).toBe("US Quintãs");
  });
});

describe("pesquisas recentes", () => {
  it("põe a mais nova à frente, sem repetir a mesma pesquisa com outros acentos ou maiúsculas", () => {
    let list = addRecentSearch([], "Ventania");
    list = addRecentSearch(list, "pinhal");
    list = addRecentSearch(list, "ventânia");
    expect(list).toEqual(["ventânia", "pinhal"]);
  });

  it("ignora pesquisas curtas e guarda no máximo oito", () => {
    expect(addRecentSearch(["a b"], " x ")).toEqual(["a b"]);
    let list: string[] = [];
    for (let i = 0; i < 12; i++) list = addRecentSearch(list, `pesquisa ${i}`);
    expect(list).toHaveLength(MAX_RECENT_SEARCHES);
    expect(list[0]).toBe("pesquisa 11");
  });
});

describe("ordem das competições", () => {
  const comps = [
    { id: "b", sortOrder: 2 },
    { id: "a", sortOrder: 1 },
    { id: "c", sortOrder: 3 },
  ];

  it("sem escolha, segue a ordem por omissão do catálogo", () => {
    expect(effectiveOrder(comps, null)).toEqual(["a", "b", "c"]);
    expect(effectiveOrder(comps, [])).toEqual(["a", "b", "c"]);
  });

  it("com escolha, respeita-a, esquece competições que já não existem e junta as novas no fim", () => {
    expect(effectiveOrder(comps, ["c", "velha", "a", "c"])).toEqual(["c", "a", "b"]);
  });

  it("sobe e desce uma posição; nos extremos não muda", () => {
    expect(moveCompetition(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moveCompetition(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(moveCompetition(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveCompetition(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(moveCompetition(["a", "b", "c"], "x", 1)).toEqual(["a", "b", "c"]);
  });
});
