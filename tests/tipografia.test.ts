// Typography test harness reads local source files directly.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

const RAIZ_WEB = join(process.cwd(), "web")

const archivosInterfaz = readdirSync(RAIZ_WEB, { recursive: true })
  .map(String)
  .filter((ruta) => /\.(css|tsx)$/.test(ruta) && !ruta.includes(".test."))

describe("tipografia de la interfaz", () => {
  it("no declara texto visible por debajo de 11px", () => {
    const infracciones = archivosInterfaz.flatMap((archivo) => {
      const lineas = readFileSync(join(RAIZ_WEB, archivo), "utf8").split("\n")

      return lineas.flatMap((linea, indice) =>
        [
          ...linea.matchAll(
            /font-size\s*:\s*(\d+(?:\.\d+)?)px|font(?:-s|S)ize["']?\s*[=:]\s*\{?["']?(\d+(?:\.\d+)?)/g
          ),
        ]
          .map((coincidencia) => Number(coincidencia[1] ?? coincidencia[2]))
          .filter((px) => px < 11)
          .map((px) => `web/${archivo}:${indice + 1}: declara ${px}px`)
      )
    })

    expect(archivosInterfaz.length).toBeGreaterThan(0)
    expect(infracciones).toEqual([])
  })
})
