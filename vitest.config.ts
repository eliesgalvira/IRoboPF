// Vitest config resolves the repository root alias using Node URL utilities.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { fileURLToPath } from "node:url"

import solid from "@solidjs/vite-plugin"
import { defineConfig } from "vitest/config"

const alias = {
  "@": fileURLToPath(new URL(".", import.meta.url)),
}

// Las pruebas arrancan procesos (bun, git), montan la aplicación con el motor real y recorren
// miles de liquidaciones. Los 5 s por prueba y 10 s por preparación que trae Vitest medían la carga
// de la máquina: el plazo sólo está para cortar una prueba colgada.
const testTimeout = 120_000
const hookTimeout = testTimeout

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "motor",
          testTimeout,
          hookTimeout,
          include: ["tests/**/*.test.ts", "lib/**/*.test.ts"],
        },
      },
      {
        // Con los nombres del código, un diagnóstico de Solid que hace fallar una prueba dice en
        // qué componente y en qué línea ocurrió.
        plugins: [solid({ solid: { sourceNames: true } })],
        // Solid 2 resuelve a su build de servidor bajo la condición "node": las pruebas de la web
        // piden la de navegador en desarrollo, y solo ellas.
        resolve: { alias, conditions: ["browser", "development"] },
        test: {
          name: "web",
          testTimeout,
          hookTimeout,
          environment: "happy-dom",
          include: ["web/**/*.test.ts", "web/**/*.test.tsx"],
          // Un aviso o un error del modo de desarrollo de Solid hace fallar la prueba.
          setupFiles: ["web/entorno-prueba.ts", "web/diagnosticos-solid.ts"],
        },
      },
    ],
  },
})
