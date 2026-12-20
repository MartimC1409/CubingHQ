import type { Repository } from "./tipos";

/**
 * Modo de dados reais antes de a leitura do Supabase estar ligada (Fase 2).
 * Não inventa nada: devolve listas vazias, e a interface mostra «Sem dados disponíveis».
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
    return [];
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
  async search() {
    return [];
  }
}
