import { describe, expect, it } from "vitest";
import { createRepository } from "@/data/criar";
import { MemoryRepository } from "@/data/memoria";
import { generateDemo } from "@/demo/gerador";
import { isLive, statusGroup } from "@/domain/status";
import { scoreFromEvents } from "@/domain/score";
import { dayKey } from "@/domain/time";
import { editDistance, matchScore } from "@/lib/pesquisa";

// Sábado, 19 de dezembro de 2026, 18:40 em Lisboa (UTC+0 no inverno).
const NOW = Date.parse("2026-12-19T18:40:00Z");
const TZ = "Europe/Lisbon";

describe("Dados de demonstração", () => {
  const ds = generateDemo(NOW);
  const repo = new MemoryRepository(ds);

  it("é determinístico para a mesma hora", () => {
    const again = generateDemo(NOW);
    expect(again.matches.map((m) => [m.slug, m.score?.home, m.score?.away, m.status])).toEqual(
      ds.matches.map((m) => [m.slug, m.score?.home, m.score?.away, m.status]),
    );
  });

  it("tudo é marcado como demonstração", () => {
    expect(ds.matches.every((m) => m.provenance.source === "demo")).toBe(true);
    expect(ds.teams.every((t) => t.provenance.source === "demo")).toBe(true);
    expect(ds.competitions.every((c) => c.name.includes("Demo"))).toBe(true);
  });

  it("hoje há jogos terminados, ao vivo e por começar", async () => {
    const { matches: today, updatedAt } = await repo.matchesForDay(dayKey(NOW, TZ), TZ);
    expect(updatedAt).toBe(repo.generatedAt);
    const groups = new Set(today.map((m) => statusGroup(m.status)));
    expect(groups).toEqual(new Set(["finished", "live", "upcoming"]));
    expect(today.some((m) => m.status === "half_time")).toBe(true);
  });

  it("o resultado de cada jogo coincide com os golos válidos dos eventos", () => {
    for (const m of ds.matches) {
      const events = ds.details.get(m.id)?.events;
      if (!events || m.coverage === "D" || m.status === "awarded" || !m.score) continue;
      expect(scoreFromEvents(events), m.slug).toEqual(m.score);
    }
  });

  it("golo anulado pelo VAR fica no relato mas não conta", () => {
    const withVar = [...ds.details.values()].find((d) => d.events?.some((e) => e.type === "var"));
    expect(withVar).toBeDefined();
    const cancelled = withVar!.events!.filter((e) => e.cancelled);
    expect(cancelled).toHaveLength(1);
    expect(scoreFromEvents(withVar!.events!)).toEqual(withVar!.match.score);
  });

  it("2.ª mão da taça: agregado, prolongamento e penáltis (que não somam ao resultado)", () => {
    const leg2 = ds.matches.find((m) => m.competition.slug === "taca-demo" && m.leg === 2 && m.status === "finished");
    expect(leg2).toBeDefined();
    expect(leg2!.score).toEqual({ home: 1, away: 0 });
    expect(leg2!.aggregate).toEqual({ home: 2, away: 2 });
    expect(leg2!.penalties).toEqual({ home: 4, away: 3 });
    expect(leg2!.decidedBy).toBe("penalties");
    expect(leg2!.winner).toBe("home");
  });

  it("casos difíceis: atribuído, adiado sem data, equipa B, nomes parecidos, 23:30", () => {
    const awarded = ds.matches.find((m) => m.status === "awarded");
    expect(awarded?.score).toEqual({ home: 3, away: 0 });
    expect(awarded?.decidedBy).toBe("awarded");
    const postponed = ds.matches.find((m) => m.status === "postponed");
    expect(postponed?.kickoff).toBeNull();
    expect(ds.teams.some((t) => t.isReserve)).toBe(true);
    const shortNames = ds.teams.map((t) => t.shortName);
    expect(new Set(shortNames).size).toBe(shortNames.length);
    expect(shortNames).toEqual(expect.arrayContaining(["Vitória Serra", "Vitória Vale"]));
    const late = ds.matches.find((m) => m.kickoff && new Date(m.kickoff).getUTCHours() === 23 && new Date(m.kickoff).getUTCMinutes() === 30);
    expect(late).toBeDefined();
  });

  it("distritais: estados de confiança e só os confirmados contam", async () => {
    const page = await repo.competitionPage("divisao-de-honra-demo");
    expect(page).not.toBeNull();
    const trusts = new Set(page!.matches.map((m) => m.trust).filter(Boolean));
    expect(trusts).toEqual(new Set(["nao_confirmado", "confirmado_comunidade", "confirmado_clube", "em_disputa", "oficial"]));
    const counted = page!.matches.filter((m) => m.trust && ["oficial", "confirmado_clube", "confirmado_comunidade"].includes(m.trust));
    const played = page!.standings[0]!.rows.reduce((sum, r) => sum + r.played, 0);
    expect(played).toBe(counted.length * 2);
    expect(page!.standings[0]!.computed).toBe(true);
    expect(page!.matches.some((m) => !m.kickoffTimeKnown)).toBe(true);
  });

  it("nível A tem estatísticas, onzes e remates; nível C só eventos; nível D sem estatísticas", async () => {
    const levelA = ds.matches.find((m) => m.coverage === "A" && m.status === "finished")!;
    const a = ds.details.get(levelA.id)!;
    expect(a.stats?.map((s) => s.period)).toEqual(["total", "1H", "2H"]);
    expect(a.lineups).toHaveLength(2);
    expect(a.shots?.length).toBeGreaterThan(0);
    expect(a.stats?.[0]?.home.xg).not.toBeUndefined();
    const levelC = ds.matches.find((m) => m.coverage === "C" && m.status === "finished")!;
    expect(ds.details.get(levelC.id)!.stats).toBeNull();
    expect(ds.details.get(levelC.id)!.lineups).toBeNull();
    const levelD = ds.matches.find((m) => m.coverage === "D")!;
    expect(ds.details.get(levelD.id)!.stats).toBeNull();
  });

  it("jogador com menos de 15 minutos não tem rating", () => {
    for (const d of ds.details.values()) {
      for (const p of d.players ?? []) {
        if ((p.stats.minutes ?? 0) < 15) expect(p.rating).toBeNull();
      }
    }
  });

  it("estatísticas de jogador coerentes: certos ≤ tentados, à baliza ≤ remates, golos ≤ à baliza", () => {
    let checked = 0;
    for (const d of ds.details.values()) {
      for (const p of d.players ?? []) {
        const s = p.stats;
        const le = (a: keyof typeof s, b: keyof typeof s) => {
          if (s[a] !== null && s[a] !== undefined && s[b] !== null && s[b] !== undefined) expect(s[a]!).toBeLessThanOrEqual(s[b]!);
        };
        le("passes_accurate", "passes_total");
        le("dribbles_success", "dribbles_attempted");
        le("duels_won", "duels_total");
        le("shots_on_target", "shots_total");
        le("goals", "shots_on_target");
        le("assists", "key_passes");
        if (p.position === "G") expect(s.saves).not.toBeNull();
        else expect(s.saves).toBeNull();
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("Primeira Demo: rating da fonte; Segunda Demo: rating nosso; nunca os dois no mesmo jogo", () => {
    const kinds = (slug: string) =>
      new Set(ds.matches.filter((m) => m.competition.slug === slug).flatMap((m) => (ds.details.get(m.id)?.players ?? []).map((p) => p.rating?.kind ?? null)));
    expect(kinds("primeira-liga-demo")).toEqual(new Set(["fornecedor", null]));
    expect(kinds("segunda-liga-demo")).toEqual(new Set(["proprio", null]));
    for (const d of ds.details.values()) {
      const inMatch = new Set((d.players ?? []).map((p) => p.rating?.kind).filter(Boolean));
      expect(inMatch.size).toBeLessThanOrEqual(1);
      for (const lineup of d.lineups ?? []) {
        for (const lp of [...lineup.starters, ...lineup.substitutes]) {
          const stats = d.players?.find((p) => p.player.id === lp.player.id);
          expect(lp.rating).toEqual(stats?.rating ?? null);
        }
      }
    }
    const segunda = ds.matches.find((m) => m.competition.slug === "segunda-liga-demo" && m.status === "finished" && ds.details.get(m.id)?.players)!;
    expect(ds.details.get(segunda.id)!.shots).toBeNull();
  });

  it("golos, assistências e cartões só de jogadores em campo nesse minuto", () => {
    let checked = 0;
    for (const d of ds.details.values()) {
      if (!d.lineups || !d.events) continue;
      for (const e of d.events) {
        if (e.minute === null || e.type === "substitution" || e.type === "own_goal") continue;
        const lineup = d.lineups.find((l) => l.side === e.side)!;
        for (const who of [e.player, e.assist]) {
          if (!who) continue;
          const lp = [...lineup.starters, ...lineup.substitutes].find((p) => p.player.id === who.id);
          expect(lp, `${d.match.slug} ${e.type} ${e.minute}'`).toBeDefined();
          const from = lp!.subbedInAt ?? (lineup.starters.includes(lp!) ? 0 : Infinity);
          const to = lp!.subbedOutAt ?? Infinity;
          expect(e.minute >= from && e.minute <= to, `${d.match.slug} ${e.type} ${e.minute}' ${who.name}`).toBe(true);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("jogadores demo são adultos e têm identidade inventada completa", () => {
    for (const squad of ds.squads.values()) {
      for (const p of squad) {
        expect(Number(p.birthDate.slice(0, 4))).toBeLessThanOrEqual(2006);
        expect(p.heightCm).toBeGreaterThan(160);
        expect(["direito", "esquerdo", "ambos"]).toContain(p.foot);
        expect(p.nationality.length).toBeGreaterThan(0);
      }
    }
  });

  it("classificação com jogos a decorrer é provisória; dedução de pontos aplicada", async () => {
    const primeira = await repo.competitionPage("primeira-liga-demo");
    const live = primeira!.matches.some((m) => isLive(m.status));
    expect(primeira!.standings[0]!.provisional).toBe(live);
    const segunda = await repo.competitionPage("segunda-liga-demo");
    const brisa = segunda!.standings[0]!.rows.find((r) => r.team.shortName === "Brisa Seixo");
    expect(brisa?.pointsAdjustment).toBe(-3);
  });

  it("página do jogo: confronto direto e forma", async () => {
    const match = ds.matches.find((m) => m.competition.slug === "primeira-liga-demo" && m.matchday === 12)!;
    const page = await repo.matchPage(match.slug);
    expect(page?.form.home.results.length).toBe(5);
    expect(page?.headToHead.every((m) => m.status === "finished")).toBe(true);
  });

  it("sem configuração de base de dados, o repositório é o de demonstração", () => {
    expect(createRepository(NOW, {} as never).mode).toBe("demo");
    expect(createRepository(NOW, { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k" } as never).mode).toBe("real");
  });
});

describe("Pesquisa em memória", () => {
  it("distância de edição com transposições", () => {
    expect(editDistance("benfca", "benfica")).toBe(1);
    expect(editDistance("porot", "porto")).toBe(1);
  });

  it("tolera acentos e gralhas", () => {
    expect(matchScore("guimaraes", "Vitória de Guimarães")).toBeGreaterThan(0.8);
    expect(matchScore("Benfca", "Benfica")).toBeGreaterThan(0.6);
    expect(matchScore("vitoria", "Vitória Serra")).toBeGreaterThan(0.9);
    expect(matchScore("xyz", "Vitória Serra")).toBe(0);
    expect(matchScore("v", "Vitória Serra")).toBe(0);
  });

  it("encontra equipas demo com gralhas", async () => {
    const repo = new MemoryRepository(generateDemo(NOW));
    expect((await repo.search("ventnia"))[0]?.slug).toBe("ventania");
    expect((await repo.search("academico pinhal"))[0]?.name).toBe("Ac. Pinhal");
  });
});

describe("Coerência do calendário demo", () => {
  it("nenhuma equipa joga dois jogos com menos de 48 horas de intervalo", () => {
    for (const now of [NOW, Date.parse("2026-12-20T15:00:00Z"), Date.parse("2026-07-01T09:00:00Z")]) {
      const ds = generateDemo(now);
      const byTeam = new Map<string, number[]>();
      for (const m of ds.matches) {
        if (!m.kickoff) continue;
        for (const id of [m.home.id, m.away.id]) byTeam.set(id, [...(byTeam.get(id) ?? []), Date.parse(m.kickoff)]);
      }
      for (const [team, times] of byTeam) {
        const sorted = times.sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i += 1) {
          expect(sorted[i]! - sorted[i - 1]!, `${team} em ${new Date(sorted[i]!).toISOString()}`).toBeGreaterThanOrEqual(48 * 3600_000);
        }
      }
    }
  });
});
