import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "tests/tupad-persistence/next-fixture/.next/**",
    "tests/tupad-persistence/next-fixture/next-env.d.ts",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Isolated test outputs only; source/security rules remain unchanged.
    ".r03-artifacts/**",
    "test-results/**",
    "playwright-report/**",
    ".playwright-cli/**",
  ]),
]);

export default eslintConfig;
