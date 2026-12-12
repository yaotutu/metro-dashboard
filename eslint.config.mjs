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
    "out/**",
    "packages/*/dist/**",
    "apps/*/dist/**",
    ".metro-plugins/**",
    "build/**",
    "next-env.d.ts",
    "docs/.vitepress/cache/**",
    "docs/.vitepress/dist/**",
  ]),
]);

export default eslintConfig;
