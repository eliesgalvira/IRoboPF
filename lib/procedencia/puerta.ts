import { Effect, Option, Result } from "effect"

import {
  construirFicha,
  type FichaDocumental,
  rutaDeFicha,
  serializarFicha,
} from "./ficha"
import { type Hallazgo, hallazgo } from "./manifiesto"
import {
  FuentesDeVerificacion,
  type Informe,
  informeSellado,
  verificar,
} from "./verificador"

// Fichas de todos los pasos de un informe sin hallazgos.
export const generarFichas = (
  informe: Informe
): Result.Result<ReadonlyMap<string, FichaDocumental>, string> => {
  const fichas = new Map<string, FichaDocumental>()
  for (const id of Object.keys(informe.manifiesto?.pasos ?? {})) {
    const ficha = construirFicha(informe, id)
    if (Result.isFailure(ficha)) return Result.fail(ficha.failure)
    fichas.set(id, ficha.success)
  }
  return Result.succeed(fichas)
}

// Bytes, no texto decodificado: TextDecoder se come un BOM inicial.
const mismosBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i])

// Puerta de procedencia: verificación completa (o sellada) más la
// comprobación, byte a byte, de que cada ficha sellada en
// lib/procedencia/fichas es la que el informe produce. Sin originales, la
// esperada es la del informe sellado (lo que daría la verificación completa
// con los originales sellados), estado y herramientas incluidos: una ficha que
// dice «verificado» donde el cálculo da «pendiente» no pasa en ningún modo.
export const ejecutarPuerta = Effect.fn("procedencia.puerta")(function* () {
  const informe = yield* verificar()
  const fuentes = yield* FuentesDeVerificacion
  const hallazgos: Array<Hallazgo> = [...informe.hallazgos]
  // Una ficha que ningún paso produce sobra, verifique o no lo demás (si el
  // manifiesto no se pudo leer, no se sabe qué pasos hay).
  const declaradas = new Set(
    Object.keys(informe.manifiesto?.pasos ?? {}).map((id) =>
      rutaDeFicha(id).slice("fichas/".length)
    )
  )
  for (const nombre of informe.manifiesto === null
    ? []
    : yield* fuentes.listarDirectorio("fichas")) {
    if (!declaradas.has(nombre)) {
      hallazgos.push(
        hallazgo(
          "fichero-huerfano",
          `fichero:fichas/${nombre}`,
          "ningún paso del manifiesto produce esta ficha"
        )
      )
    }
  }
  if (hallazgos.length > 0) return { ...informe, hallazgos }
  const fichas = generarFichas(informeSellado(informe))
  if (Result.isFailure(fichas)) {
    return {
      ...informe,
      hallazgos: [hallazgo("ficha", "manifiesto", fichas.failure)],
    }
  }
  for (const [id, ficha] of fichas.success) {
    const ruta = rutaDeFicha(id)
    const sellada = yield* fuentes.leerArtefacto(ruta)
    if (Option.isNone(sellada)) {
      hallazgos.push(
        hallazgo(
          "ficha-ausente",
          `paso:${id}`,
          `falta ${ruta}; genérala con «sellar»`
        )
      )
      continue
    }
    if (
      !mismosBytes(
        sellada.value,
        new TextEncoder().encode(serializarFicha(ficha))
      )
    ) {
      hallazgos.push(
        hallazgo(
          "ficha-desactualizada",
          `paso:${id}`,
          `${ruta} no es la ficha que produce el manifiesto; vuelve a sellar`
        )
      )
    }
  }
  return { ...informe, hallazgos }
})
