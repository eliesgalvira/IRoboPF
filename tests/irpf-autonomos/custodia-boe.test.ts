// Verificación contra los bytes de la custodia BOE. Requiere una copia local
// del corpus (p. ej. `irobopf-fuentes-28-11/` y las respuestas de la API del
// IVA) en la ruta de IROBOPF_CUSTODIA_BOE; sin ella, la prueba se omite.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/processEnv:off
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { EDICIONES } from "../../lib/dominio/irpf/autonomos/ediciones"
import { EVIDENCIAS } from "../../lib/dominio/irpf/autonomos/registro"
import { verificarEvidencia } from "../../lib/dominio/irpf/autonomos/verificacion-custodia"

const raiz = process.env.IROBOPF_CUSTODIA_BOE

const huella = (bytes: Buffer): string =>
  createHash("sha256").update(bytes).digest("hex")

const indexar = (
  directorio: string,
  indice: Map<string, string>
): Map<string, string> => {
  for (const nombre of readdirSync(directorio)) {
    const ruta = join(directorio, nombre)
    if (statSync(ruta).isDirectory()) indexar(ruta, indice)
    else if (nombre.endsWith(".xml"))
      indice.set(huella(readFileSync(ruta)), ruta)
  }
  return indice
}

describe.skipIf(raiz === undefined)("custodia BOE", () => {
  it("cada evidencia está, literal, en su localizador del documento custodiado", () => {
    const porHuella = indexar(raiz ?? "", new Map())
    const rechazos: Array<string> = []
    for (const evidencia of EVIDENCIAS) {
      const edicion = EDICIONES.find(
        (candidata) => candidata.documentoSha256 === evidencia.documentoSha256
      )
      const ruta = porHuella.get(evidencia.documentoSha256)
      if (edicion === undefined || ruta === undefined) {
        rechazos.push(
          `${evidencia.id}: sin documento con huella ${evidencia.documentoSha256}`
        )
        continue
      }
      const bytes = readFileSync(ruta)
      const resultado = verificarEvidencia({
        xml: bytes.toString("utf8"),
        huella: huella(bytes),
        edicion,
        evidencia,
      })
      if (resultado._tag === "Rechazada")
        rechazos.push(`${evidencia.id}: ${resultado.motivo}`)
    }
    expect(rechazos).toEqual([])
  })
})
