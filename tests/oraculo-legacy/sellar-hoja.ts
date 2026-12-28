// @effect-diagnostics effect/nodeBuiltinImport:off
import { createHash } from "node:crypto"

import type { CeldaLegacy } from "./calculo-salario-irpf"

/** Huella de una hoja, cabecera incluida: una línea JSON por fila, con los números sin redondear. */
export const selladorDeHoja = () => {
  const sha256 = createHash("sha256")
  let filas = 0
  return {
    fila: (celdas: ReadonlyArray<CeldaLegacy>) => {
      sha256.update(`${JSON.stringify(celdas)}\n`)
      filas++
    },
    cerrar: () => ({ filas, sha256: sha256.digest("hex") }),
  }
}
