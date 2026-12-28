// Architecture test harness reads local source files directly.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "@effect/vitest"

const archivosProducto = [
  ...readdirSync("web", { recursive: true })
    .map(String)
    .filter((ruta) => /\.tsx?$/.test(ruta))
    .map((ruta) => join("web", ruta)),
  "lib/export/auditoria-excel.ts",
]

describe("fronteras de arquitectura", () => {
  it("evita imports de UI y exportación hacia el módulo legacy interno de progresividad", () => {
    for (const archivo of archivosProducto) {
      const contenido = readFileSync(archivo, "utf8")

      expect(contenido).not.toContain("lib/domain/progresividad")
      expect(contenido).not.toContain("../domain/progresividad")
    }
  })

  it("la web solo importa módulos que existen en un navegador", () => {
    for (const archivo of archivosProducto.filter(
      (ruta) => ruta.startsWith("web") && !ruta.includes(".test.")
    )) {
      const contenido = readFileSync(archivo, "utf8")

      expect(contenido).not.toMatch(/from "node:/)
      expect(contenido).not.toMatch(/from "bun(:|")/)
    }
  })
})
