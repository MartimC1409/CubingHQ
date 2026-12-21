import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * A app em modo real, a ler o que o worker gravou (ver scripts/ensaio-real.sh).
 * O dia simulado é 19/12/2026; abre-se por URL (?dia=…) porque «hoje» é a data verdadeira.
 */

test.describe.configure({ mode: "serial" });

const MATCH = "/jogo/ventania-ac-serra-2026-12-19";

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

test("lista do dia: jogo ao vivo com resultado da fonte mais adiantada e hora honesta", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/?dia=2026-12-19");
  // Modo real: nenhuma faixa de demonstração.
  await expect(page.getByText("Dados de demonstração")).toHaveCount(0);
  const row = page.locator(`a[href="${MATCH}"]`);
  await expect(row).toBeVisible();
  await expect(row).toContainText("Ventania");
  await expect(row).toContainText("AC Serra");
  // A Highlightly já tem o golo; a football-data.org (com atraso) ainda diz 0-0: mostra-se 1-0.
  await expect(row).toContainText("1");
  // Os dados são de 19/12 às 20:45: a página não chama «ao vivo» a um resultado com atraso.
  await expect(page.getByText(/podem estar atrasados/)).toBeVisible();
  // Só as competições com fonte aparecem: nenhuma competição inventada nem vazia.
  await expect(page.getByText(/Demo/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("página do jogo: resumo com o golo, onzes e classificação; abre por URL", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto(MATCH);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Clube Desportivo Ventania");
  await expect(page.getByText("Rui Inventado").first()).toBeVisible();
  await page.getByRole("tab", { name: "Onzes" }).click();
  await expect(page.getByText("Guarda Inventado").first()).toBeVisible();
  await page.getByRole("tab", { name: "Classificação" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Ventania");
  // A tabela oficial foi lida às 18:01 e o jogo começou às 20:30: soma-se o resultado ao vivo.
  await expect(page.getByRole("tabpanel")).toContainText("Classificação provisória: inclui jogos a decorrer.");
  if (process.env.ENSAIO_CAPTURAS) await page.screenshot({ path: `${process.env.ENSAIO_CAPTURAS}/jogo-classificacao-ao-vivo.png`, fullPage: true });
  // Origem e hora do dado (regra 6).
  await expect(page.getByText(/Fonte: /).first()).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  expect(errors).toEqual([]);
});

test("competição e equipa com dados reais", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/competicao/liga-portugal");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "Classificação" })).toContainText("Ventania");
  await expect(page.getByText(/Época 2026\/27/)).toBeVisible();
  await page.goto("/equipa/ventania");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Clube Desportivo Ventania");
  await page.goto("/competicoes");
  await expect(page.getByRole("link", { name: /Liga Portugal/ }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("o worker grava o fim do jogo e a página mostra-o logo (cache invalidada por etiqueta)", async ({ page, baseURL }) => {
  // Primeira visita: a página fica em cache com o jogo a decorrer.
  await page.goto(MATCH);
  await expect(page.getByText("Nuno Amostra")).toHaveCount(0);
  // 22:35 — fim do jogo nas duas fontes. O worker grava e chama /api/revalidar com o segredo.
  const out = execFileSync("npx", ["tsx", "tests/e2e-real/semear.ts", "fim"], {
    env: { ...process.env, APP_URL: baseURL },
    encoding: "utf8",
  });
  expect(out).toContain("detalhe-final:ventania-ac-serra-2026-12-19=ok");
  // O worker chegou à app e invalidou as etiquetas do jogo, do dia, da competição e das equipas.
  expect(out).toMatch(/invalidadas [1-9]/);
  await page.reload();
  // Sem esperar pelo prazo da cache: o golo dos 78' e o resultado final aparecem já.
  await expect(page.getByText("Nuno Amostra").first()).toBeVisible();
  await page.goto("/?dia=2026-12-19");
  const row = page.locator(`a[href="${MATCH}"]`);
  await expect(row).toContainText("Fim");
  await expect(row).toContainText("2");
});

test("profundidade com dados reais: equipa e jogador mostram só o que foi gravado", async ({ page }) => {
  const errors = watchConsole(page);
  // Equipa: o registo da época sai dos jogos terminados gravados pelo worker (o de hoje já conta).
  await page.goto("/equipa/ventania");
  await page.getByRole("tab", { name: "Estatísticas" }).click();
  const stats = page.getByRole("tabpanel");
  await expect(stats).toContainText("Liga Portugal");
  await expect(stats).toContainText(/Jogos/);
  // As fontes ainda não trazem estatísticas de equipa por jogo: não aparece posse de bola nenhuma.
  await expect(stats).not.toContainText("Posse de bola");
  if (process.env.ENSAIO_CAPTURAS) await page.screenshot({ path: `${process.env.ENSAIO_CAPTURAS}/equipa-estatisticas.png`, fullPage: true });
  let axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Comparador de equipas com o que foi gravado: registo lado a lado, sem métricas que as fontes não deram.
  await page.goto("/comparar?tipo=equipas&e=ventania&e=ac-serra");
  const table = page.getByRole("region", { name: /Tabela da comparação de equipas/ });
  await expect(table).toContainText("Ventania");
  await expect(table).toContainText("AC Serra");
  await expect(table).not.toContainText("Posse de bola");
  axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Jogador: a pesquisa leva à página dele; só esteve nos onzes, sem estatísticas gravadas.
  await page.goto("/pesquisa?q=Rui");
  await page.getByRole("link", { name: /Rui Inventado/ }).first().click();
  await page.waitForURL(/\/jogador\/rui-inventado/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rui Inventado");
  // Equipa e número vêm do onze mais recente da fonte; estatísticas, nenhuma gravada.
  await expect(page.locator("header").getByRole("link", { name: "Ventania" })).toBeVisible();
  await expect(page.getByText("n.º 7")).toBeVisible();
  await expect(page.locator("header").getByText("Avançado")).toBeVisible();
  await expect(page.getByText("Sem estatísticas disponíveis para este jogador.")).toBeVisible();
  // Nenhum rating nem número inventado, e nada para comparar.
  await expect(page.getByText(/Rating médio/)).toHaveCount(0);
  await expect(page.locator("#conteudo").getByRole("link", { name: "Comparar" })).toHaveCount(0);
  await expect(page.getByText(/Fonte: /).first()).toBeVisible();
  if (process.env.ENSAIO_CAPTURAS) await page.screenshot({ path: `${process.env.ENSAIO_CAPTURAS}/jogador.png`, fullPage: true });
  axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Um jogador que não existe: página não encontrada, fora dos motores de pesquisa (D19), nunca um erro.
  await page.goto("/jogador/nao-existe");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  expect(errors.filter((e) => !e.includes("404"))).toEqual([]);
});

test("competição com dados reais: vistas da fonte, forma calculada e rankings só com o que foi gravado", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/competicao/liga-portugal");
  // Só os separadores com dados: sem eliminatórias nem estatísticas de jogadores, não há árvore nem onze.
  await expect(page.getByRole("tab")).toHaveText(["Classificação", "Jogos", "Estatísticas"]);
  const classificacao = page.getByRole("tabpanel", { name: "Classificação" });
  // A fonte dá a tabela de casa (não a de fora); a forma calcula-se dos jogos gravados.
  await expect(classificacao.getByRole("button")).toHaveText(["Geral", "Casa", "Forma"]);
  await classificacao.getByRole("button", { name: "Casa" }).click();
  await expect(classificacao.getByRole("table", { name: /, casa$/ }).locator("tbody tr")).toHaveCount(1);
  await classificacao.getByRole("button", { name: "Forma" }).click();
  await expect(classificacao.getByRole("table", { name: /, forma$/ })).toContainText("Ventania");

  // Rankings: só o jogo de hoje tem os eventos todos (o autogolo não conta para ninguém).
  await page.getByRole("tab", { name: "Estatísticas" }).click();
  const stats = page.getByRole("tabpanel", { name: "Estatísticas" });
  const marcadores = stats.getByRole("table", { name: "Marcadores" });
  await expect(marcadores).toContainText("Rui Inventado");
  await expect(marcadores).toContainText("Nuno Amostra");
  await expect(marcadores).not.toContainText("Bruno Exemplo");
  await expect(stats.getByText("Contados 1 de 3 jogos terminados", { exact: false }).first()).toBeVisible();
  await expect(stats.getByRole("table", { name: "Assistências" })).toContainText("Tiago Fictício");
  await expect(stats.getByRole("table", { name: "Cartões" })).toContainText("Hugo Teste");
  await expect(stats.getByRole("table", { name: "Melhores ratings" })).toHaveCount(0);
  await expect(stats).not.toContainText("Posse de bola");
  if (process.env.ENSAIO_CAPTURAS) await page.screenshot({ path: `${process.env.ENSAIO_CAPTURAS}/competicao-estatisticas.png`, fullPage: true });
  for (const tab of ["Classificação", "Jogos", "Estatísticas"]) {
    await page.getByRole("tab", { name: tab }).click();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${tab} ${v.id}`)).toEqual([]);
  }
  // Uma época que a competição não tem: página não encontrada.
  await page.goto("/competicao/liga-portugal?epoca=1999%2F00");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  expect(errors.filter((e) => !e.includes("404"))).toEqual([]);
});

test("pesquisa instantânea com dados reais: grupos, gralhas e a rota só devolve o necessário", async ({ page, request }) => {
  const errors = watchConsole(page);
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "Pesquisar equipas, jogadores e competições" });
  await box.fill("ventnia");
  const list = page.getByRole("listbox", { name: "Sugestões de pesquisa" });
  await expect(list.getByRole("group", { name: "Equipas" }).getByRole("option").first()).toContainText("Ventania");
  await box.fill("rui inventad");
  await expect(list.getByRole("group", { name: "Jogadores" }).getByRole("option").first()).toContainText("Rui Inventado");
  await box.press("ArrowDown");
  await box.press("Enter");
  await page.waitForURL(/\/jogador\/rui-inventado/);
  // A rota devolve só o que a caixa mostra, guardável em cache pública; texto curto não pesquisa.
  const res = await request.get("/api/pesquisa?q=ventania");
  expect(res.headers()["cache-control"]).toContain("s-maxage");
  const body = (await res.json()) as { hits: Record<string, unknown>[] };
  expect(Object.keys(body.hits[0]!).sort()).toEqual(["detail", "href", "name", "slug", "type"]);
  expect(((await (await request.get("/api/pesquisa?q=v")).json()) as { hits: unknown[] }).hits).toEqual([]);
  expect(errors).toEqual([]);
});

test("invalidação da cache recusa pedidos sem o segredo", async ({ request }) => {
  const res = await request.post("/api/revalidar", { data: { tags: ["dados"] } });
  expect(res.status()).toBe(401);
  const bad = await request.post("/api/revalidar", { data: { tags: ["dados"] }, headers: { "x-revalidacao-segredo": "errado" } });
  expect(bad.status()).toBe(401);
});

/** Capturas para rever o aspeto com dados reais (só com ENSAIO_CAPTURAS=<pasta>). */
test("capturas das páginas com dados reais", async ({ browser }) => {
  const dir = process.env.ENSAIO_CAPTURAS;
  test.skip(!dir, "Defina ENSAIO_CAPTURAS para guardar capturas.");
  const pages = [
    ["jogos", "/?dia=2026-12-19"],
    ["jogo", MATCH],
    ["competicao", "/competicao/liga-portugal"],
    ["equipa", "/equipa/ventania"],
    ["jogador", "/jogador/rui-inventado"],
  ] as const;
  for (const [width, height] of [
    [360, 780],
    [1280, 900],
  ] as const) {
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1, locale: "pt-PT", timezoneId: "Europe/Lisbon" });
      const page = await context.newPage();
      for (const [name, url] of pages) {
        await page.goto(url);
        await page.waitForLoadState("networkidle");
        await page.screenshot({ path: `${dir}/${name}-${width}-${scheme === "light" ? "claro" : "escuro"}.png`, fullPage: true });
      }
      await context.close();
    }
  }
});

test("a 360 px nada transborda na horizontal (WCAG 1.4.10)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: "pt-PT", timezoneId: "Europe/Lisbon" });
  const page = await context.newPage();
  for (const url of ["/?dia=2026-12-19", MATCH, "/competicao/liga-portugal", "/equipa/ventania", "/jogador/rui-inventado", "/competicoes"]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      // Para o diagnóstico: o que passa da largura do ecrã (inclui elementos dentro de faixas com
      // deslocação própria, que só alargam a página se escaparem ao contentor, ex.: posição absoluta).
      const wide = [...document.querySelectorAll("body *")]
        .filter((el) => el.getBoundingClientRect().right > width + 1)
        .slice(0, 5)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} → ${Math.round(el.getBoundingClientRect().right)} (${getComputedStyle(el).position})`);
      return { scrollWidth: document.documentElement.scrollWidth, width, wide };
    });
    expect(overflow, `${url}: ${overflow.wide.join(" | ")}`).toMatchObject({ scrollWidth: overflow.width });
  }
  await context.close();
});
