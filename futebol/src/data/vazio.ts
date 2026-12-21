import type { Repository } from "./tipos";

/**
 * Repositório sem dados (ex.: em testes da interface). Não inventa nada: devolve listas vazias,
 * e a interface mostra «Sem dados disponíveis».
 */
export class EmptyRepository implements Repository {
  readonly mode = "real" as const;
  constructor(readonly generatedAt: string) {}
  async competitions() {
    return [];
  }
  async associations() {
    return [];
  }
  async matchesForDay() {
    return { matches: [], updatedAt: null };
  }
  async matchPage() {
    return null;
  }
  async competitionPage() {
    return null;
  }
  async teamPage() {
    return null;
  }
  async playerPage() {
    return null;
  }
  async search() {
    return [];
  }
}
