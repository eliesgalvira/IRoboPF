// Architecture test harness reads local source files directly.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "@effect/vitest"

const archivosWeb = readdirSync("web", { recursive: true })
  .map(String)
  .filter((ruta) => /\.tsx?$/.test(ruta) && !ruta.includes(".test."))
  .map((ruta) => join("web", ruta))

describe("fronteras de arquitectura", () => {
  it("la web solo importa módulos que existen en un navegador", () => {
    for (const archivo of archivosWeb) {
      const contenido = readFileSync(archivo, "utf8")

      expect(contenido).not.toMatch(/from "node:/)
      expect(contenido).not.toMatch(/from "bun(:|")/)
    }
  })
})
