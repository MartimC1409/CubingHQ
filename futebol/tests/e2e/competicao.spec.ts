import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

const panel = (page: Page, name: string) => page.getByRole("tabpanel", { name, exact: true });

test("Taça Continental: fase de liga com zonas, vistas casa/fora/forma e árvore com play-off e quartos", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/competicao/taca-continental-demo");
  await expect(page.getByRole("tab")).toHaveText(["Classificação", "Jogos", "Eliminatórias", "Estatísticas"]);

  // Fase de liga única: 14 equipas, zonas vindas dos dados, com legenda.
  const classificacao = panel(page, "Classificação");
  const geral = classificacao.getByRole("table", { name: "Classificação Taça Continental Demo, Fase de liga", exact: true });
  await expect(geral.locator("tbody tr")).toHaveCount(14);
  await expect(classificacao).toContainText("Quartos de final (1.º–4.º)");
  await expect(classificacao).toContainText("Play-off dos quartos de final (5.º–12.º)");

  // Vistas: troca sem novo pedido, uma tabela visível de cada vez.
  await classificacao.getByRole("button", { name: "Casa" }).click();
  await expect(classificacao.getByRole("button", { name: "Casa" })).toHaveAttribute("aria-pressed", "true");
  await expect(classificacao.getByRole("table", { name: /, casa$/ })).toBeVisible();
  await expect(geral).toBeHidden();
  await classificacao.getByRole("button", { name: "Forma" }).click();
  await expect(classificacao.getByRole("table", { name: /, forma$/ })).toBeVisible();
  await expect(classificacao.getByText(/Pontos nos últimos \d+ jogos/)).toBeVisible();

  // Árvore: play-off (4 eliminatórias a duas mãos, uma nos penáltis) e quartos com os apurados.
  await page.getByRole("tab", { name: "Eliminatórias" }).click();
  const arvore = page.getByRole("region", { name: "Árvore das eliminatórias" });
  await expect(arvore.getByRole("heading", { level: 3 })).toHaveText(["Play-off", "Quartos de final"]);
  await expect(arvore.getByRole("article")).toHaveCount(8);
  await expect(arvore.getByText(/segue em frente nos penáltis \(\d+–\d+\)/)).toHaveCount(1);
  await expect(arvore.getByText(/a decorrer/)).toHaveCount(1);
  // Cada apurado do play-off aparece nos quartos, na mesma linha da árvore.
  const playoff = arvore.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Play-off" }) });
  const quartos = arvore.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Quartos de final" }) });
  const winners = await playoff.locator("tbody th").filter({ hasText: "(apurado)" }).locator("span.truncate").allInnerTexts();
  expect(winners).toHaveLength(4);
  const quartosText = await quartos.locator("article").allInnerTexts();
  winners.forEach((w, i) => expect(quartosText[i]).toContain(w.trim()));
  expect(errors).toEqual([]);
});

test("Campeonato Nacional: séries, fase seguinte com pontos transportados e explicação", async ({ page }) => {
  await page.goto("/competicao/campeonato-nacional-demo");
  const classificacao = panel(page, "Classificação");
  // A fase mais recente primeiro.
  await expect(classificacao.getByRole("heading", { level: 3 }).filter({ visible: true })).toHaveText(["Fase de subida", "1.ª fase"]);
  await expect(classificacao.getByRole("heading", { level: 4 }).filter({ visible: true })).toHaveText(["Série A", "Série B"]);
  const subida = classificacao.getByRole("table", { name: "Classificação Campeonato Nacional Demo, Fase de subida", exact: true });
  await expect(subida.locator("tbody tr")).toHaveCount(6);
  await expect(classificacao.getByText(/Metade dos \d+ pontos da 1\.ª fase, arredondada por excesso/).first()).toBeVisible();
  await expect(classificacao).toContainText("Subida à Segunda Liga Demo (1.º–2.º)");

  // Jogos de uma jornada da 1.ª fase vêm separados por série.
  await page.getByRole("tab", { name: "Jogos" }).click();
  await panel(page, "Jogos").getByText("Todas as jornadas e eliminatórias").click();
  await expect(panel(page, "Jogos").getByRole("heading", { name: "1.ª fase · Jornada 1", exact: true })).toBeVisible();
});

test("Taça Demo: árvore primeiro, jogo único com prolongamento e penáltis, meias a duas mãos", async ({ page }) => {
  await page.goto("/competicao/taca-demo");
  await expect(page.getByRole("tab").first()).toHaveText("Eliminatórias");
  const arvore = page.getByRole("region", { name: "Árvore das eliminatórias" });
  await expect(arvore.getByRole("heading", { level: 3 })).toHaveText(["Quartos de final", "Meias-finais"]);
  await expect(arvore.getByText("Ribeira segue em frente após prolongamento")).toBeVisible();
  await expect(arvore.getByText("GD Arribas segue em frente nos penáltis (5–4)")).toBeVisible();
  await expect(arvore.getByRole("columnheader", { name: "Agr." }).first()).toBeVisible();
  // As ligações levam ao jogo de cada mão.
  await arvore.getByRole("link", { name: /^1\.ª mão/ }).first().click();
  await expect(page).toHaveURL(/\/jogo\//);
});

test("Primeira Liga: marcadores, ratings, onze da jornada e navegação entre jornadas", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/competicao/primeira-liga-demo#estatisticas");
  const stats = panel(page, "Estatísticas");
  await expect(stats.getByRole("table", { name: "Marcadores" }).locator("tbody tr").first()).toBeVisible();
  await expect(stats.getByRole("table", { name: "Melhores ratings" })).toBeVisible();
  await expect(stats.getByText(/Rating da fonte, média dos jogos com 15 minutos ou mais\. Mínimo de \d+ jogos\./)).toBeVisible();
  await expect(stats.getByRole("heading", { name: "Estatísticas das equipas" })).toBeVisible();

  await page.getByRole("tab", { name: "Onze da jornada" }).click();
  const onze = panel(page, "Onze da jornada");
  for (const [line, n] of [["Avançados", 3], ["Médios", 3], ["Defesas", 4], ["Guarda-redes", 1]] as const) {
    await expect(onze.getByRole("list", { name: line }).getByRole("listitem")).toHaveCount(n);
  }
  const before = await onze.getByRole("heading", { level: 3 }).innerText();
  await onze.getByRole("link", { name: /^Onze anterior/ }).click();
  await expect(page).toHaveURL(/onze=jornada-\d+#onze/);
  await expect(panel(page, "Onze da jornada").getByRole("heading", { level: 3 })).not.toHaveText(before);

  // Jogos: a jornada por omissão é a de hoje; as setas mudam de jornada e ficam no endereço.
  await page.getByRole("tab", { name: "Jogos" }).click();
  const jogos = panel(page, "Jogos");
  const current = await jogos.getByRole("heading", { level: 3 }).first().innerText();
  await jogos.getByRole("link", { name: /^Anterior:/ }).click();
  await expect(page).toHaveURL(/jornada=jornada-\d+#jogos/);
  await expect(panel(page, "Jogos").getByRole("heading", { level: 3 }).first()).not.toHaveText(current);
  expect(errors).toEqual([]);
});

test("Divisão de Honra (comunidade): sem rankings de jogadores e com explicação", async ({ page }) => {
  await page.goto("/competicao/divisao-de-honra-demo#estatisticas");
  const stats = panel(page, "Estatísticas");
  await expect(stats.getByText(/sem rankings de jogadores, porque não sabemos a idade de quem joga/)).toBeVisible();
  await expect(stats.getByRole("table", { name: "Jogos sem sofrer golos" })).toBeVisible();
  await expect(stats.getByRole("table", { name: "Marcadores" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Onze da jornada" })).toHaveCount(0);
});

test("época que não existe dá «Página não encontrada»", async ({ page }) => {
  await page.goto("/competicao/primeira-liga-demo?epoca=1999%2F00");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
});

for (const slug of ["taca-continental-demo", "campeonato-nacional-demo", "taca-demo", "primeira-liga-demo"]) {
  test(`competição ${slug} passa no axe em todos os separadores, nos dois temas`, async ({ page }) => {
    await page.goto(`/competicao/${slug}`);
    await page.waitForLoadState("networkidle");
    const tabs = await page.getByRole("tab").allInnerTexts();
    for (const tab of tabs) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((t) => {
          document.documentElement.dataset.theme = t;
        }, theme);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious.map((v) => `${tab} ${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      }
    }
  });
}
