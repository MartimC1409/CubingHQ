import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3201);

/**
 * Ensaio com dados reais: a app compilada lê uma base de dados descartável onde o worker gravou
 * (scripts/ensaio-real.sh prepara tudo). Os testes correm em série: um deles faz o jogo terminar.
 */
export default defineConfig({
  testDir: "tests/e2e-real",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "off", locale: "pt-PT", timezoneId: "Europe/Lisbon" },
  webServer: {
    command: `npx next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      REVALIDACAO_SEGREDO: process.env.REVALIDACAO_SEGREDO ?? "",
      DEMO_MODE: "false",
    },
  },
  projects: [{ name: "computador", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
});
