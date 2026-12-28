/**
 * Parseo estricto en frontera («parse, don't validate») de declaraciones
 * externas (gestoría o Renta WEB) con Effect Schema y tipos marcados.
 *
 * Rechaza importes flotantes, casillas o hitos desconocidos, declaraciones
 * vacías o valores contradictorios entre casilla e hito.
 */
import { Effect, Result, Schema } from "effect"

import { aniosFiscalesLegacy, type AnioFiscal } from "../../normativa/anio-fiscal"
import type { ConceptoModelo100 } from "../cuotas/casilla-modelo-100"
import {
  formatearCentimosBigInt,
  type GrafoProcedencia,
  type IdNodoProcedencia,
} from "./grafo-procedencia"

// ─── Tipos marcados ──────────────────────────────────────────────────────────

export const NumeroCasillaModelo100 = Schema.String.check(
  Schema.isPattern(/^\d{3,4}$/)
).pipe(Schema.brand("NumeroCasillaModelo100"))
export type NumeroCasillaModelo100 = typeof NumeroCasillaModelo100.Type

export const CentimosExactos = Schema.BigInt.pipe(
  Schema.brand("CentimosExactos")
)
export type CentimosExactos = typeof CentimosExactos.Type

export const ImporteExternoCentimosObjeto = Schema.Struct({
  centimos: Schema.Union([
    Schema.BigInt,
    Schema.Int,
    Schema.String.check(Schema.isPattern(/^-?\d+$/)),
  ]),
})

export const ImporteExternoEurosObjeto = Schema.Struct({
  euros: Schema.String.check(Schema.isPattern(/^-?\d+(?:\.\d{1,2})?$/)),
})

export const ImporteExterno = Schema.Union([
  Schema.BigInt,
  Schema.Int,
  ImporteExternoCentimosObjeto,
  ImporteExternoEurosObjeto,
])
export type ImporteExterno = typeof ImporteExterno.Type

const AnioFiscalSchema = Schema.Literals(aniosFiscalesLegacy)

export const DeclaracionExternaEntradaSchema = Schema.Struct({
  origen: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
  ejercicio: Schema.optional(AnioFiscalSchema),
  casillas: Schema.optional(Schema.Record(Schema.String, ImporteExterno)),
  hitos: Schema.optional(Schema.Record(Schema.String, ImporteExterno)),
})

export type DeclaracionExterna = typeof DeclaracionExternaEntradaSchema.Type

export class ErrorParseoDeclaracionExterna extends Schema.TaggedErrorClass<ErrorParseoDeclaracionExterna>()(
  "ErrorParseoDeclaracionExterna",
  {
    motivo: Schema.Literals([
      "EsquemaInvalido",
      "DeclaracionVacia",
      "EjercicioDistinto",
      "CasillaDesconocida",
      "HitoDesconocido",
      "ValorContradictorio",
    ]),
    detalle: Schema.String,
  }
) {}

export interface EntradaExternaResuelta {
  readonly nodoId: IdNodoProcedencia
  readonly centimos: CentimosExactos
  readonly fuenteClave: string
  readonly casillaDeclarada: NumeroCasillaModelo100 | null
}

export interface DeclaracionExternaParseada {
  readonly origen: string
  readonly ejercicio: AnioFiscal
  readonly entradas: ReadonlyArray<EntradaExternaResuelta>
  readonly porNodo: Readonly<
    Partial<Record<IdNodoProcedencia, EntradaExternaResuelta>>
  >
}

// ─── Conversión exacta sin flotantes ─────────────────────────────────────────

const eurosTextoACentimosBigInt = (euros: string): bigint => {
  const negativo = euros.startsWith("-")
  const abs = negativo ? euros.slice(1) : euros
  const [enteros = "0", decimales = ""] = abs.split(".")
  const dec = decimales.padEnd(2, "0").slice(0, 2)
  const magnitud = BigInt(enteros) * 100n + BigInt(dec)
  return negativo ? -magnitud : magnitud
}

const importeExternoACentimos = (importe: ImporteExterno): CentimosExactos => {
  if (typeof importe === "bigint") {
    return importe as CentimosExactos
  }
  if (typeof importe === "number") {
    return BigInt(importe) as CentimosExactos
  }
  if ("euros" in importe) {
    return eurosTextoACentimosBigInt(importe.euros) as CentimosExactos
  }
  const c = importe.centimos
  return (typeof c === "bigint" ? c : BigInt(c)) as CentimosExactos
}

const normalizarNumeroCasilla = (
  clave: string,
  grafo: GrafoProcedencia
): {
  readonly normalizada: NumeroCasillaModelo100
  readonly nodoId: IdNodoProcedencia
} | null => {
  const limpia = clave.trim().replace(/^\[|\]$/g, "")
  if (!/^\d{3,4}$/.test(limpia)) return null
  const sinCeros = limpia.replace(/^0+/, "") || "0"
  const cuatro = sinCeros.padStart(4, "0")
  for (const candidato of [limpia, cuatro, sinCeros]) {
    const nodoId = grafo.porCasilla[candidato]
    if (nodoId !== undefined) {
      return {
        normalizada: candidato as NumeroCasillaModelo100,
        nodoId,
      }
    }
  }
  return null
}

const resolverHito = (
  clave: string,
  grafo: GrafoProcedencia
): IdNodoProcedencia | null => {
  const limpia = clave.trim()
  if (grafo.porId[limpia as IdNodoProcedencia] !== undefined) {
    return limpia as IdNodoProcedencia
  }
  const porConcepto = grafo.porConcepto[limpia as ConceptoModelo100]
  if (porConcepto !== undefined) {
    return porConcepto
  }
  return null
}

/**
 * Parsea y valida una declaración externa exactamente una vez en la frontera
 * contra el grafo de procedencia del ejercicio liquidado.
 */
export const parsearDeclaracionExterna = (
  entradaDesconocida: unknown,
  grafo: GrafoProcedencia
): Effect.Effect<DeclaracionExternaParseada, ErrorParseoDeclaracionExterna> =>
  Effect.suspend(() => {
    const decodificado = Schema.decodeUnknownResult(
      DeclaracionExternaEntradaSchema
    )(entradaDesconocida, { onExcessProperty: "error", errors: "all" })

    if (Result.isFailure(decodificado)) {
      return Effect.fail(
        new ErrorParseoDeclaracionExterna({
          motivo: "EsquemaInvalido",
          detalle: `Declaración externa inválida: ${String(decodificado.failure)}`,
        })
      )
    }

    const declaracion = decodificado.success
    if (
      declaracion.ejercicio !== undefined &&
      declaracion.ejercicio !== grafo.ejercicio
    ) {
      return Effect.fail(
        new ErrorParseoDeclaracionExterna({
          motivo: "EjercicioDistinto",
          detalle: `La declaración externa corresponde al ejercicio ${declaracion.ejercicio}, pero los hechos se liquidan en ${grafo.ejercicio}.`,
        })
      )
    }

    const casillas = declaracion.casillas ?? {}
    const hitos = declaracion.hitos ?? {}
    const entriesCasillas = Object.entries(casillas)
    const entriesHitos = Object.entries(hitos)

    if (entriesCasillas.length === 0 && entriesHitos.length === 0) {
      return Effect.fail(
        new ErrorParseoDeclaracionExterna({
          motivo: "DeclaracionVacia",
          detalle:
            "La declaración externa no aporta ninguna casilla ni hito para contrastar.",
        })
      )
    }

    const porNodo: Partial<Record<IdNodoProcedencia, EntradaExternaResuelta>> =
      {}

    const registrarEntrada = (
      resuelta: EntradaExternaResuelta
    ): ErrorParseoDeclaracionExterna | null => {
      const previa = porNodo[resuelta.nodoId]
      if (previa !== undefined) {
        if (previa.centimos !== resuelta.centimos) {
          return new ErrorParseoDeclaracionExterna({
            motivo: "ValorContradictorio",
            detalle: `El nodo «${resuelta.nodoId}» recibe valores externos distintos: ${previa.fuenteClave} = ${formatearCentimosBigInt(previa.centimos)} EUR frente a ${resuelta.fuenteClave} = ${formatearCentimosBigInt(resuelta.centimos)} EUR.`,
          })
        }
        return null
      }
      porNodo[resuelta.nodoId] = resuelta
      return null
    }

    for (const [claveCasilla, importe] of entriesCasillas) {
      const resuelta = normalizarNumeroCasilla(claveCasilla, grafo)
      if (resuelta === null) {
        return Effect.fail(
          new ErrorParseoDeclaracionExterna({
            motivo: "CasillaDesconocida",
            detalle: `La casilla «${claveCasilla}» no corresponde a ningún nodo proyectado del Modelo 100 en el ejercicio ${grafo.ejercicio} (estado: ${grafo.estadoModelo100}).`,
          })
        )
      }
      const err = registrarEntrada({
        nodoId: resuelta.nodoId,
        centimos: importeExternoACentimos(importe),
        fuenteClave: `casilla:${claveCasilla}`,
        casillaDeclarada: resuelta.normalizada,
      })
      if (err !== null) return Effect.fail(err)
    }

    for (const [claveHito, importe] of entriesHitos) {
      const nodoId = resolverHito(claveHito, grafo)
      if (nodoId === null) {
        return Effect.fail(
          new ErrorParseoDeclaracionExterna({
            motivo: "HitoDesconocido",
            detalle: `El hito «${claveHito}» no corresponde a ningún nodo ni concepto fiscal de esta liquidación.`,
          })
        )
      }
      const err = registrarEntrada({
        nodoId,
        centimos: importeExternoACentimos(importe),
        fuenteClave: `hito:${claveHito}`,
        casillaDeclarada: null,
      })
      if (err !== null) return Effect.fail(err)
    }

    const entradas = Object.values(porNodo).filter(
      (e): e is EntradaExternaResuelta => e !== undefined
    )

    return Effect.succeed({
      origen: declaracion.origen ?? "declaracion_externa",
      ejercicio: grafo.ejercicio,
      entradas,
      porNodo,
    })
  })
