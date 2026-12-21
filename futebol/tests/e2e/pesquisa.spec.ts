import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Espera que a página guarde a pesquisa neste dispositivo (acontece depois de a página hidratar). */
async function saved(page: Page, q: string) {
  await expect.poll(() => page.evaluate(() => localStorage.getItem("relvado:pesquisas-recentes") ?? "")).toContain(`"${q}"`);
}

const box = (page: Page) => page.getByRole("combobox", { name: "Pesquisar equipas, jogadores e competições" });
const suggestions = (page: Page) => page.getByRole("listbox", { name: "Sugestões de pesquisa" });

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

test("pesquisa instantânea: resultados agrupados enquanto se escreve, setas, Enter e pesquisas recentes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/");
  const input = box(page);
  await input.fill("estrla");
  const list = suggestions(page);
  await expect(list).toBeVisible();
  await expect(input).toHaveAttribute("aria-expanded", "true");
  // Gralha tolerada; equipas antes de jogadores.
  await expect(list.getByRole("group")).toHaveText([/^Equipas/, /^Jogadores/]);
  await expect(list.getByRole("group", { name: "Equipas" }).getByRole("option").first()).toContainText("Est. Planalto");
  const players = list.getByRole("group", { name: "Jogadores" }).getByRole("option");
  expect(await players.count()).toBeLessThanOrEqual(5);
  await expect(list.getByRole("option", { name: "Ver todos os resultados para «estrla»" })).toBeVisible();

  // Setas: a primeira opção fica ativa; Escape fecha sem sair do campo.
  await input.press("ArrowDown");
  const first = list.getByRole("option").first();
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute("aria-activedescendant", (await first.getAttribute("id"))!);
  await input.press("Escape");
  await expect(list).toBeHidden();
  await expect(input).toBeFocused();

  // A seta reabre na primeira opção (a equipa); Enter escolhe-a.
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/equipa\/est-planalto/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Estrela do Planalto");

  // Com o campo vazio, as pesquisas recentes deste dispositivo.
  await box(page).focus();
  const recent = suggestions(page).getByRole("group", { name: "Pesquisas recentes" });
  await expect(recent.getByRole("option")).toHaveText(["estrla"]);
  await page.getByRole("button", { name: "Limpar pesquisas recentes" }).click();
  await expect(suggestions(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test("pesquisa instantânea: sem resultados diz-o, e Enter sem opção abre a página da pesquisa", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("zzzqqq");
  await expect(page.getByText("Nada encontrado para «zzzqqq». Experimenta outra grafia ou só parte do nome.")).toBeVisible();
  await box(page).fill("ventania");
  await expect(suggestions(page).getByRole("option").first()).toContainText("Ventania");
  await box(page).press("Enter");
  await expect(page).toHaveURL(/\/pesquisa\?q=ventania$/);
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText(["Equipas · 2"]);
});

test("página da pesquisa: grupos com totais, acentos e gralhas, e lista de pesquisas recentes", async ({ page }) => {
  await page.goto("/pesquisa?q=estrla");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([/^Equipas · \d+$/, /^Jogadores · \d+$/]);
  await saved(page, "estrla");
  await page.goto("/pesquisa?q=taca");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText(["Competições · 2"]);
  await expect(page.getByRole("main").getByRole("link", { name: /Taça Continental Demo/ })).toBeVisible();
  await saved(page, "taca");
  await page.goto("/pesquisa?q=quintas");
  await expect(page.getByRole("main").getByRole("link", { name: /US Quintãs/ })).toBeVisible();
  await saved(page, "quintas");

  // Sem texto: as pesquisas feitas aqui, a mais recente primeiro.
  await page.goto("/pesquisa");
  const recent = page.getByRole("region", { name: "Pesquisas recentes" });
  await expect(recent.getByRole("link")).toHaveText(["quintas", "taca", "estrla"]);
  await recent.getByRole("link", { name: "taca" }).click();
  await expect(page).toHaveURL(/\/pesquisa\?q=taca$/);
  await page.goto("/pesquisa");
  await page.getByRole("region", { name: "Pesquisas recentes" }).getByRole("button", { name: "Limpar" }).click();
  await expect(page.getByRole("region", { name: "Pesquisas recentes" })).toHaveCount(0);
});

test.describe("sem JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  // Só a navegação: como o resto da app, os resultados chegam em streaming e precisam de JavaScript
  // para aparecer; aqui confirma-se que o servidor os enviou.
  test("a caixa do topo continua a ser um formulário que abre a página da pesquisa", async ({ page }) => {
    await page.goto("/");
    await box(page).fill("pinhal");
    await box(page).press("Enter");
    await expect(page).toHaveURL(/\/pesquisa\?q=pinhal$/);
    await page.waitForLoadState("load");
    expect(await page.content()).toContain("Ac. Pinhal");
  });
});

test("pesquisa passa no axe com sugestões abertas e na página de resultados, nos dois temas", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("estrela");
  await expect(suggestions(page).getByRole("option").first()).toBeVisible();
  await axe(page, "sugestões");
  await page.goto("/pesquisa?q=estrela");
  await axe(page, "/pesquisa");
});

test("ecrã de 360 px: as sugestões ocupam a largura sem alargar a página", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await box(page).fill("estrela");
  const list = suggestions(page);
  await expect(list.getByRole("option").first()).toBeVisible();
  const rect = await list.boundingBox();
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("ordem das competições escolhida no perfil muda a página inicial; repor volta à ordem por omissão", async ({ page }) => {
  await page.goto("/");
  const headings = page.locator("main section h2 a");
  await expect(headings.first()).toBeVisible();
  const before = await headings.allTextContents();
  test.skip(before.length < 2, "A demo de hoje tem jogos de menos de duas competições.");
  const [first, second] = before as [string, string];

  await page.goto("/perfil");
  const order = page.getByRole("list", { name: "Competições, pela ordem da página inicial" });
  const names = order.locator("li .font-medium");
  await expect(names.first()).toBeVisible();
  // Sobe a segunda competição da página inicial até ficar acima da primeira.
  for (let i = 0; i < 10; i++) {
    const list = await names.allTextContents();
    if (list.indexOf(second) < list.indexOf(first)) break;
    await page.getByRole("button", { name: `Subir ${second}` }).click();
  }
  await expect(page.getByText(new RegExp(`${second} passou para \\d+\\.º lugar\\.`))).toBeAttached();
  await expect(page.getByRole("button", { name: "Repor ordem por omissão" })).toBeVisible();

  await page.goto("/");
  await expect(headings.first()).toHaveText(second);
  await expect(headings.nth(1)).toHaveText(first);

  await page.goto("/perfil");
  await page.getByRole("button", { name: "Repor ordem por omissão" }).click();
  await page.goto("/");
  await expect(headings).toHaveText(before);
});
