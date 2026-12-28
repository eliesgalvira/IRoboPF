import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"

const eslintConfig = defineConfig([
  ...tseslint.configs.recommended,
  {
    // Misma severidad que tenía el preset anterior: avisan, no bloquean.
    rules: {
      "@typescript-eslint/no-unused-vars": "warn",
      "@typescript-eslint/no-unused-expressions": "warn",
    },
  },
  globalIgnores(["dist/**", "build/**", "coverage/**"]),
])

export default eslintConfig
