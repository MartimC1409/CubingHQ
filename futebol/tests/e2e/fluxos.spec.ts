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

/** Primeiro jogador de uma posição no separador «Plantel» da página da equipa. */
async function squadLink(page: Page, position: string) {
  await page.getByRole("tab", { name: "Plantel" }).click();
  return page
    .locator("tbody")
    .filter({ has: page.locator("th[scope=rowgroup]", { hasText: new RegExp(`^${position}$`) }) })
    .locator('a[href^="/jogador/"]')
    .first();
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
  await page.goto("/competicao/primeira-liga-demo#jogos");
  await page.getByRole("tabpanel", { name: "Jogos" }).locator('a[href^="/jogo/"]').first().click();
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
  const box = page.getByRole("combobox", { name: /Pesquisar/ });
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
  const toggle = page.getByRole("switch", { name: "Sem spoilers" });
  // A bolinha fica dentro do interruptor: à esquerda desligado, à direita ligado.
  const thumb = async () => {
    const [outer, inner] = await Promise.all([toggle.boundingBox(), toggle.locator("span").boundingBox()]);
    expect(inner!.x).toBeGreaterThanOrEqual(outer!.x);
    expect(inner!.x + inner!.width).toBeLessThanOrEqual(outer!.x + outer!.width);
    return inner!.x - outer!.x;
  };
  expect(await thumb()).toBeLessThan(10);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect.poll(thumb).toBeGreaterThan(20);
  // Na demo, um jogo da Primeira Liga Demo de hoje começou 130 minutos antes da hora atual (já terminou):
  // abre o dia desse jogo em Lisboa (de madrugada, ainda é ontem).
  const kickoff = Math.floor((Date.now() - 130 * 60_000) / 300_000) * 300_000;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date(kickoff));
  await page.goto(`/?dia=${day}`);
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

test("página do jogador: plantel → jogador, radar, modos das estatísticas e guarda-redes sem grupo suficiente", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/equipa/ventania");
  await (await squadLink(page, "Avançado")).click();
  await expect(page).toHaveURL(/\/jogador\//);
  await expect(page.getByText("Avançado", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Características em percentis face a avançados/ })).toBeVisible();
  await expect(page.getByText(/Comparação com \d+ avançados com 450 minutos ou mais/)).toBeVisible();
  await expect(page.getByRole("list", { name: /Rating nos últimos 10 jogos \(rating da fonte\)/ })).toBeVisible();

  await page.getByRole("tab", { name: "Estatísticas" }).click();
  const modes = page.getByRole("navigation", { name: "Modo das estatísticas" }).getByRole("link");
  await expect(modes).toHaveText(["Total", "Por jogo", "Por 90 min"]);
  await modes.nth(2).click();
  await expect(page).toHaveURL(/modo=90#estatisticas/);
  await expect(page.getByRole("tab", { name: "Estatísticas" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("link", { name: "Por 90 min" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("table", { name: /Percentis por métrica/ })).toBeVisible();

  await page.goto("/equipa/ventania");
  await (await squadLink(page, "Guarda-redes")).click();
  await expect(page.getByText("Guarda-redes", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/Nesta competição só há \d+ guarda-redes com 450 minutos ou mais/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("jogador da Segunda Liga Demo: rating calculado por nós, identificado como tal", async ({ page }) => {
  await page.goto("/equipa/gd-arribas");
  await (await squadLink(page, "Médio")).click();
  await expect(page.getByText(/Relvado v1 · \d+ jogos/)).toBeVisible();
  await expect(page.getByRole("list", { name: /rating Relvado v1/ })).toBeVisible();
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

test("página do jogador passa no axe, nos dois temas e em todos os separadores", async ({ page }) => {
  await page.goto("/equipa/ventania");
  await (await squadLink(page, "Avançado")).click();
  await expect(page).toHaveURL(/\/jogador\//);
  await page.waitForLoadState("networkidle");
  for (const tab of ["Resumo", "Estatísticas", "Jogos", "Épocas"]) {
    await page.getByRole("tab", { name: tab }).click();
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

test("página da equipa: separadores, filtro casa/fora, estatísticas com posição na liga e posição por jornada", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/equipa/ventania");
  const tabs = page.getByRole("tablist", { name: "Secções da equipa" }).getByRole("tab");
  await expect(tabs).toHaveText(["Visão geral", "Jogos", "Plantel", "Estatísticas", "Classificação"]);
  await expect(page.getByRole("heading", { name: "Próximo jogo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Destaques do plantel" })).toBeVisible();

  await page.getByRole("tab", { name: "Jogos" }).click();
  const panel = page.getByRole("tabpanel", { name: "Jogos" });
  const all = await panel.locator('a[href^="/jogo/"]').count();
  await panel.getByRole("button", { name: "Em casa" }).click();
  const home = await panel.locator('a[href^="/jogo/"]').count();
  await panel.getByRole("button", { name: "Fora" }).click();
  const away = await panel.locator('a[href^="/jogo/"]').count();
  expect(home).toBeGreaterThan(0);
  expect(away).toBeGreaterThan(0);
  expect(home + away).toBe(all);

  await page.getByRole("tab", { name: "Estatísticas" }).click();
  const stats = page.getByRole("tabpanel", { name: "Estatísticas" });
  await expect(stats.getByRole("table", { name: "Registo em casa e fora" }).first()).toBeVisible();
  await expect(stats.locator("td", { hasText: /^\d+\.º de 10$/ }).first()).toBeVisible();
  await expect(stats.getByRole("table", { name: /Golos marcados e sofridos por intervalo/ }).first()).toBeVisible();

  await page.getByRole("tab", { name: "Classificação" }).click();
  await expect(page.getByRole("img", { name: /^Posição por jornada em Primeira Liga Demo/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("página da equipa passa no axe em todos os separadores, nos dois temas", async ({ page }) => {
  await page.goto("/equipa/ventania");
  await page.waitForLoadState("networkidle");
  for (const tab of ["Visão geral", "Jogos", "Plantel", "Estatísticas", "Classificação"]) {
    await page.getByRole("tab", { name: tab }).click();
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

test("página do jogo ao vivo passa no axe, nos dois temas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Ao vivo/ }).click();
  await page.locator('a[href^="/jogo/"]').first().click();
  // Sem esperar, o axe pode correr a meio da navegação, antes de o título da página chegar.
  await page.waitForURL(/\/jogo\//);
  await expect(page).toHaveTitle(/–.* · /);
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
  await page.goto("/equipa/ventania");
  const player = await (await squadLink(page, "Avançado")).getAttribute("href");
  const tabsOf = (url: string) =>
    url.startsWith("/jogador/")
      ? ["Resumo", "Estatísticas", "Jogos", "Épocas"]
      : url.startsWith("/equipa/")
        ? ["Visão geral", "Jogos", "Plantel", "Estatísticas", "Classificação"]
        : url === "/competicao/taca-demo"
          ? ["Eliminatórias", "Jogos", "Estatísticas"]
          : url.startsWith("/competicao/")
            ? ["Classificação", "Jogos", "Eliminatórias", "Estatísticas", "Onze da jornada"]
            : [null];
  const competitions = ["/competicao/primeira-liga-demo", "/competicao/taca-continental-demo", "/competicao/campeonato-nacional-demo", "/competicao/taca-demo"];
  for (const url of ["/", "/competicoes", ...competitions, "/equipa/ventania", "/noticias", "/perfil", player!, `${player}?modo=90#estatisticas`]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    for (const tab of tabsOf(url)) {
      if (tab) {
        // Nem todas as competições têm todos os separadores (só aparecem os que têm dados).
        const button = page.getByRole("tab", { name: tab, exact: true });
        if ((await button.count()) === 0) continue;
        await button.click();
      }
      const size = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
      expect(size.scrollWidth, `${url} ${tab ?? ""}`).toBe(size.width);
    }
  }
  await context.close();
});
