import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Nenhuma chave secreta pode chegar ao browser: só variáveis NEXT_PUBLIC_ são expostas,
      // e essas nunca podem conter segredos (regra 5). O teste unit/seguranca.test.ts verifica isto.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "supabase/functions/**",
    ".auditoria/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
