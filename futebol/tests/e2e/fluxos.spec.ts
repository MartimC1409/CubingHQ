import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Falha o teste se a página escrever erros na consola (secção 13: zero erros). */
function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

test("lista de jogos: faixa demo, filtros e ligação ao jogo", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/");
  await expect(page.getByRole("note")).toContainText("Dados de demonstração");
  await expect(page.getByRole("link", { name: /Hoje/ })).toHaveAttribute("aria-current", "date");
  const live = page.getByRole("button", { name: /Ao vivo/ });
  await live.click();
  await expect(live).toHaveAttribute("aria-pressed", "true");
  const firstMatch = page.locator('a[href^="/jogo/"]').first();
  await expect(firstMatch).toBeVisible();
  await firstMatch.click();
  await expect(page).toHaveURL(/\/jogo\//);
  await expect(page.getByRole("tab", { name: "Resumo" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});

test("página do jogo: separadores com teclado e endereço partilhável", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/competicao/primeira-liga-demo");
  await page.locator('a[href^="/jogo/"]').first().click();
  const resumo = page.getByRole("tab", { name: "Resumo" });
  await resumo.focus();
  await page.keyboard.press("ArrowRight");
  const second = page.getByRole("tab").nth(1);
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#/);
  expect(errors).toEqual([]);
});

test("seguir uma equipa e vê-la nos favoritos (sem conta)", async ({ page }) => {
  await page.goto("/equipa/ventania");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ventania Futebol Clube");
  await page.getByRole("button", { name: "Seguir" }).click();
  await expect(page.getByRole("button", { name: "A seguir" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/favoritos");
  await expect(page.getByRole("link", { name: "Ventania" })).toBeVisible();
});

test("pesquisa tolerante a gralhas", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("searchbox", { name: /Pesquisar/ });
  await box.fill("ventnia");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/pesquisa\?q=ventnia/);
  await page.getByRole("link", { name: /Ventania Futebol Clube/ }).first().click();
  await expect(page).toHaveURL(/\/equipa\/ventania/);
});

test("tema escuro escolhido no perfil mantém-se ao recarregar", async ({ page }) => {
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Escuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("sem spoilers esconde os resultados até pedir", async ({ page }) => {
  await page.goto("/perfil");
  await page.getByRole("switch", { name: "Sem spoilers" }).click();
  // Ontem (hora de Lisboa) há sempre jogos terminados; hoje, de madrugada, ainda não.
  const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date(Date.now() - 86_400_000));
  await page.goto(`/?dia=${yesterday}`);
  await expect(page.getByRole("button", { name: "Mostrar resultados" })).toBeVisible();
  const finished = page.locator('a[href^="/jogo/"]', { hasText: "Fim" }).first();
  await expect(finished).toContainText("resultado escondido");
});

test("endereço de jogo inexistente dá página não encontrada (e não é indexado)", async ({ page }) => {
  // Com Cache Components a resposta começa em 200 e o «não encontrado» chega em streaming,
  // com <meta name="robots" content="noindex"> (ver docs/DECISOES.md, D19).
  await page.goto("/jogo/nao-existe-2026-01-01");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});

for (const path of ["/", "/competicao/primeira-liga-demo", "/equipa/ventania", "/perfil"]) {
  test(`acessibilidade (axe, WCAG 2.2 AA): ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  });
}

test("página do jogo ao vivo passa no axe, nos dois temas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Ao vivo/ }).click();
  await page.locator('a[href^="/jogo/"]').first().click();
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  }
});

test("a 360 px nada transborda na horizontal (WCAG 1.4.10)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: "pt-PT", timezoneId: "Europe/Lisbon" });
  const page = await context.newPage();
  for (const url of ["/", "/competicoes", "/competicao/primeira-liga-demo", "/equipa/ventania", "/noticias", "/perfil"]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const size = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    expect(size.scrollWidth, url).toBe(size.width);
  }
  await context.close();
});
