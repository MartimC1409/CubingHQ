import { COMPETITION_CATALOG } from "@/config/competicoes";
import type { CoverageLevel, SourceId } from "@/domain/types";
import type { AuditReport, CompetitionAudit } from "./auditoria";
import { COVERAGE_FEATURES, FEATURE_LABEL, LEVEL_LABEL, STATUS_LABEL, type FeatureCheck } from "./cobertura";

/**
 * Converte o relatório da auditoria em docs/COBERTURA.md (para pessoas) e
 * docs/cobertura.json (para a ingestão: IDs dos fornecedores e nível por competição e época).
 */

const SOURCE_LABEL: Record<SourceId, string> = {
  "football-data.org": "football-data.org",
  highlightly: "Highlightly",
  "api-football": "API-Football",
  comunidade: "Comunidade",
  clube: "Clube",
  manual: "Backoffice",
  demo: "Demo",
};

function lisbon(iso: string): string {
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Europe/Lisbon",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

function check(c: FeatureCheck | undefined): string {
  if (!c) return "—";
  return cell(`**${STATUS_LABEL[c.status]}** — ${c.evidence}`);
}

const levelText = (l: CoverageLevel | null) => (l ? LEVEL_LABEL[l] : "Escondida (sem fonte)");

function competitionSection(c: CompetitionAudit): string {
  const lines: string[] = [];
  lines.push(`### ${c.name}`);
  lines.push("");
  lines.push(`Nível esperado (hipótese da secção 3.3): **${LEVEL_LABEL[c.expected]}**. Nível medido: **${levelText(c.level)}** — ${c.levelReason}`);
  lines.push("");
  if (!c.sources.length) {
    lines.push("Sem auditoria: nenhuma fonte configurada cobre esta competição, ou faltam as chaves.");
    lines.push("");
    return lines.join("\n");
  }
  for (const s of c.sources) {
    const id = s.providerCompetitionId ? `ID ${s.providerCompetitionId}` : "sem ID";
    lines.push(`- ${SOURCE_LABEL[s.source]}: ${s.providerName ?? "não encontrada"} (${id}); época ${s.season ?? "?"} (${s.seasonNote ?? "—"})${s.sampleMatchIds.length ? `; jogos de amostra ${s.sampleMatchIds.join(", ")}` : ""}.`);
    for (const n of s.notes) lines.push(`  - ${n}`);
  }
  lines.push("");
  const header = ["Dado", ...c.sources.map((s) => SOURCE_LABEL[s.source])];
  lines.push(`| ${header.join(" | ")} |`);
  lines.push(`|${header.map(() => "---").join("|")}|`);
  for (const f of COVERAGE_FEATURES) {
    lines.push(`| ${FEATURE_LABEL[f]} | ${c.sources.map((s) => check(s.features[f])).join(" | ")} |`);
  }
  lines.push("");
  return lines.join("\n");
}

export function renderCoverageMarkdown(report: AuditReport): string {
  const out: string[] = [];
  out.push("# Cobertura de dados");
  out.push("");
  out.push(`> Gerado por \`npm run auditar\` em ${lisbon(report.generatedAt)} (hora de Lisboa). Não editar à mão: volta a correr o script.`);
  out.push("");
  if (report.mode === "sem_chaves") {
    out.push("## Estado: auditoria por executar");
    out.push("");
    out.push("Ainda não há chaves de API, por isso **nada abaixo foi medido**. Os níveis são as hipóteses do enunciado (secção 3.3) e servem só para planear. Para medir:");
    out.push("");
    out.push("1. Cria as contas gratuitas (ver `README.md`, secção «Chaves») e põe as chaves em `.env.local`.");
    out.push("2. Corre `npm run auditar` num computador com acesso à internet (ou o workflow «Auditoria de cobertura» no GitHub).");
    out.push("3. O script gasta no máximo 60 pedidos na football-data.org (a 1 por 6,5 s) e 40 dos 100 pedidos diários da Highlightly.");
    out.push("");
  }

  out.push("## Fornecedores");
  out.push("");
  out.push("| Fornecedor | Estado | Pedidos feitos | Da cache | Notas |");
  out.push("|---|---|---|---|---|");
  for (const p of report.providers) {
    const status = p.status === "auditado" ? "auditado" : p.status === "sem_chave" ? "sem chave" : "falhou";
    const notes = [p.note, p.planMessage ? `Plano: «${p.planMessage}»` : null].filter(Boolean).join(" ");
    out.push(`| ${SOURCE_LABEL[p.source]} | ${status} | ${p.requests} | ${p.cached} | ${cell(notes)} |`);
  }
  out.push("");

  out.push("## Resumo por competição");
  out.push("");
  out.push("| Competição | Âmbito | Esperado | Medido | Fontes |");
  out.push("|---|---|---|---|---|");
  for (const c of report.competitions) {
    const entry = COMPETITION_CATALOG.find((e) => e.slug === c.slug);
    const sources = c.sources.filter((s) => s.providerCompetitionId).map((s) => SOURCE_LABEL[s.source]).join(" + ") || "—";
    out.push(`| ${c.name} | ${entry?.scope ?? "?"} | ${c.expected} | ${c.level ?? "—"} | ${sources} |`);
  }
  out.push("");
  out.push("Competições sem nível medido ficam **escondidas** na app, prontas a ativar quando houver fonte (regra do plano gratuito).");
  out.push("");

  if (report.findings.length) {
    out.push("## Verificação dos pressupostos dos adaptadores");
    out.push("");
    out.push("| Pergunta | Resultado | Evidência |");
    out.push("|---|---|---|");
    for (const f of report.findings) out.push(`| ${cell(f.question)} | ${f.result} | ${cell(f.evidence)} |`);
    out.push("");
  }

  const audited = report.competitions.filter((c) => c.sources.length);
  if (audited.length) {
    out.push("## Detalhe por competição");
    out.push("");
    for (const c of audited) out.push(competitionSection(c));
  }

  const shapes = report.shapes.filter((s) => s.missingExpected.length || s.extraTopLevel.length);
  if (shapes.length) {
    out.push("## Diferenças entre as respostas reais e os adaptadores");
    out.push("");
    out.push("Campos que os adaptadores esperam e não vieram (rever o esquema) e campos de topo que vieram e não se usam (oportunidades).");
    out.push("");
    out.push("| Fornecedor | Endpoint | Em falta | Extra (topo) |");
    out.push("|---|---|---|---|");
    const seen = new Set<string>();
    for (const s of shapes) {
      const key = `${s.source}|${s.endpoint}|${s.missingExpected.join(",")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(`| ${SOURCE_LABEL[s.source]} | \`${s.endpoint}\` | ${s.missingExpected.join(", ") || "—"} | ${s.extraTopLevel.join(", ") || "—"} |`);
    }
    out.push("");
  }

  if (report.unmatched.length) {
    out.push("## Competições do fornecedor sem correspondência no catálogo");
    out.push("");
    out.push("Úteis para mapear à mão (por exemplo séries do Campeonato de Portugal) em `src/config/competicoes.ts`.");
    out.push("");
    out.push("| Fornecedor | ID | Nome | Área |");
    out.push("|---|---|---|---|");
    for (const u of report.unmatched) out.push(`| ${SOURCE_LABEL[u.source]} | ${u.id} | ${cell(u.name)} | ${u.area ?? "—"} |`);
    out.push("");
  }

  out.push("## Como ler");
  out.push("");
  out.push("- **sim**: visto em jogos reais. **com atraso**: existe mas não é tempo real. **parcial**: só nalguns jogos ou incompleto.");
  out.push("- **bloqueado no plano**: o fornecedor respondeu 403 (o plano não inclui). **não**: pedido feito e o dado não veio. **não testado**: sem chave, sem jogo adequado ou limite atingido.");
  out.push("- O nível combina as fontes: a football-data.org é a base (calendário, resultados, classificação) e a Highlightly o detalhe, limitado a 100 pedidos por dia.");
  out.push("");
  return out.join("\n");
}

export interface CoverageJson {
  generatedAt: string;
  mode: AuditReport["mode"];
  competitions: {
    slug: string;
    level: CoverageLevel | null;
    sources: { source: SourceId; id: string; name: string | null; season: string | null }[];
  }[];
}

export function coverageJson(report: AuditReport): CoverageJson {
  return {
    generatedAt: report.generatedAt,
    mode: report.mode,
    competitions: report.competitions.map((c) => ({
      slug: c.slug,
      level: report.mode === "real" ? c.level : null,
      sources: c.sources
        .filter((s) => s.providerCompetitionId)
        .map((s) => ({ source: s.source, id: s.providerCompetitionId as string, name: s.providerName, season: s.season })),
    })),
  };
}
