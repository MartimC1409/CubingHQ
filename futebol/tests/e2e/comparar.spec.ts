import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Ligações dos jogadores de uma posição no separador «Plantel» de uma equipa. */
async function squad(page: Page, team: string, position: string) {
  await page.goto(`/equipa/${team}`);
  await page.getByRole("tab", { name: "Plantel" }).click();
  const rows = page
    .locator("tbody")
    .filter({ has: page.locator("th[scope=rowgroup]", { hasText: new RegExp(`^${position}$`) }) })
    .locator("tr")
    .filter({ has: page.locator('a[href^="/jogador/"]') });
  await expect(rows.first()).toBeVisible();
  return Promise.all(
    (await rows.all()).map(async (row) => {
      const link = row.locator('a[href^="/jogador/"]');
      // Colunas: n.º, idade, jogos, golos, rating.
      const games = Number(await row.locator("td").nth(2).innerText());
      return { href: (await link.getAttribute("href"))!, name: (await link.innerText()).trim(), games };
    }),
  );
}

const slug = (href: string) => href.replace("/jogador/", "");

async function axe(page: Page, label: string) {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${label} ${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  }
}

test("comparar jogadores: da página do jogador à pesquisa, radar sobreposto até 3, um radar por jogador com 4", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Médios com jogos suficientes (um suplente sem jogos não tem estatísticas para comparar).
  const mids = [...(await squad(page, "ventania", "Médio")), ...(await squad(page, "ac-pinhal", "Médio"))].filter((m) => m.games >= 5);
  expect(mids.length).toBeGreaterThanOrEqual(4);
  await page.goto(mids[0]!.href);
  await page.locator("#conteudo").getByRole("link", { name: "Comparar" }).click();
  await expect(page).toHaveURL(new RegExp(`/comparar\\?j=${slug(mids[0]!.href)}~`));
  await expect(page.getByRole("heading", { name: "Jogadores (1 de 4)" })).toBeVisible();

  for (const [i, other] of mids.slice(1, 4).entries()) {
    await page.getByLabel("Adicionar jogador").fill(other.name);
    await page.getByRole("button", { name: "Procurar" }).click();
    await page.getByRole("list", { name: "Resultados da pesquisa" }).locator(`a[href*="j=${slug(other.href)}"]`).click();
    await expect(page.getByRole("heading", { name: `Jogadores (${i + 2} de 4)` })).toBeVisible();
    if (i + 2 <= 3) {
      await expect(page.getByRole("list", { name: "Legenda" }).getByRole("listitem")).toHaveCount(i + 2);
      await expect(page.getByRole("img", { name: /^Características em percentis, cada jogador/ })).toBeVisible();
    }
  }
  // Com 4: um radar por jogador, sem formulário para adicionar mais.
  await expect(page.getByText(/um radar por jogador/)).toBeVisible();
  await expect(page.getByLabel("Adicionar jogador")).toHaveCount(0);
  const table = page.getByRole("table", { name: /Comparação de jogadores/ });
  await expect(table.getByRole("columnheader")).toHaveCount(5);
  await expect(table.getByRole("rowheader", { name: /Rating médio/ })).toBeVisible();
  await expect(table.getByText(/^percentil \d+$/).first()).toBeVisible();

  // A ligação partilhável reproduz a mesma comparação.
  await page.getByRole("button", { name: "Copiar ligação" }).click();
  await expect(page.getByText("Ligação copiada")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(page.url());

  await page.getByRole("link", { name: `Remover ${mids[3]!.name}` }).click();
  await expect(page.getByRole("heading", { name: "Jogadores (3 de 4)" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("comparar guarda-redes com avançado e jogadores de competições diferentes: avisos claros", async ({ page }) => {
  const keepers = await squad(page, "ventania", "Guarda-redes");
  const forwards = await squad(page, "ventania", "Avançado");
  await page.goto(`/comparar?j=${slug(keepers[0]!.href)}&j=${slug(forwards[0]!.href)}`);
  const warnings = page.getByRole("region", { name: "Comparação pouco justa" });
  await expect(warnings).toContainText("Um guarda-redes não se compara com jogadores de campo");
  // Sem sobreposição: cada um com o seu radar ou a explicação de porque não há.
  await expect(page.getByRole("list", { name: "Legenda" })).toHaveCount(0);

  // Avançado da Primeira contra avançado da Segunda: níveis de cobertura diferentes.
  await page.goto("/competicao/segunda-liga-demo");
  const other = (await page.locator('a[href^="/equipa/"]').first().getAttribute("href"))!.replace("/equipa/", "");
  const theirs = await squad(page, other, "Avançado");
  await page.goto(`/comparar?j=${slug(forwards[0]!.href)}~primeira-liga-demo&j=${slug(theirs[0]!.href)}~segunda-liga-demo`);
  await expect(page.getByRole("region", { name: "Comparação pouco justa" })).toContainText("Competições de nível diferente");
});

test("comparar equipas: entrada pela página da equipa, posição em cada métrica e radar", async ({ page }) => {
  await page.goto("/equipa/ventania");
  await page.locator("#conteudo").getByRole("link", { name: "Comparar" }).click();
  await expect(page).toHaveURL(/\/comparar\?tipo=equipas&e=ventania/);
  await page.getByLabel("Adicionar equipa").fill("Pinhal");
  await page.getByRole("button", { name: "Procurar" }).click();
  await page.getByRole("list", { name: "Resultados da pesquisa" }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { name: "Equipas (2 de 2)" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Posição relativa de cada equipa/ })).toBeVisible();
  const table = page.getByRole("table", { name: /Comparação de equipas/ });
  await expect(table.getByText(/^\d+\.º de 10$/).first()).toBeVisible();
  await expect(table.getByRole("rowheader", { name: "Golos sofridos" })).toBeVisible();
});

test("«Como calculamos» mostra a fórmula em vigor e o método das características", async ({ page }) => {
  await page.goto("/como-calculamos");
  await expect(page.getByRole("heading", { name: /Fórmula do Relvado, versão 1/ })).toBeVisible();
  const weights = page.getByRole("table", { name: /Pontos por unidade de cada ação/ });
  await expect(weights.getByRole("columnheader")).toHaveText(["Ação", "Guarda-redes", "Defesa", "Médio", "Avançado"]);
  await expect(weights.getByRole("row", { name: /^Golos [+−]/ })).toBeVisible();
  await page.getByRole("link", { name: "Características" }).first().click();
  await expect(page).toHaveURL(/#caracteristicas$/);
  await expect(page.getByText(/pelo menos 450 minutos/)).toBeVisible();
  await expect(page.getByText(/pelo menos 20 jogadores/)).toBeVisible();
});

test("comparador e «Como calculamos» passam no axe, nos dois temas", async ({ page }) => {
  const mids = await squad(page, "ventania", "Médio");
  const keepers = await squad(page, "ventania", "Guarda-redes");
  const pages = [
    `/comparar?${mids.slice(0, 3).map((m) => `j=${slug(m.href)}`).join("&")}`,
    `/comparar?j=${slug(keepers[0]!.href)}&${mids.slice(0, 3).map((m) => `j=${slug(m.href)}`).join("&")}`,
    "/comparar?tipo=equipas&e=ventania&e=ac-pinhal",
    "/comparar?q=Ventania",
    "/como-calculamos",
  ];
  for (const url of pages) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await axe(page, url);
  }
});

test("comparador a 360 px: nada transborda na horizontal", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: "pt-PT", timezoneId: "Europe/Lisbon" });
  const page = await context.newPage();
  const mids = await squad(page, "ventania", "Médio");
  for (const url of [
    `/comparar?${mids.slice(0, 3).map((m) => `j=${slug(m.href)}`).join("&")}`,
    `/comparar?${mids.slice(0, 4).map((m) => `j=${slug(m.href)}`).join("&")}`,
    "/comparar?tipo=equipas&e=ventania&e=ac-pinhal",
    "/como-calculamos",
  ]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const size = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    expect(size.scrollWidth, url).toBe(size.width);
  }
  await context.close();
});
