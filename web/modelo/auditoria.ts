/**
 * Auditar: de una declaración ajena (la de una gestoría, la de Renta WEB)
 * hacia la ley. La declaración se contrasta casilla a casilla con la
 * liquidación que ya pinta la hoja, con el mismo diff topológico del motor
 * que ejecuta `auditar` (`contrastarGrafoConDeclaracionExterna`) sobre la
 * misma liquidación y el mismo grafo: la columna de la ley y el veredicto no
 * pueden salir de cálculos distintos.
 *
 * La declaración no sale del navegador: se lee de un texto pegado o de un
 * fichero local y vive en memoria.
 */
import { Effect, Exit } from "effect"

import {
  decodificarTextoJsonEstricto,
  parsearEntradaAuditoriaObjeto,
} from "@/cli/formato-entrada"
import {
  type ResultadoAuditoria,
  contrastarGrafoConDeclaracionExterna,
} from "@/lib/dominio/irpf/auditoria/auditar"
import {
  type DeclaracionExterna,
  parsearDeclaracionExterna,
} from "@/lib/dominio/irpf/auditoria/declaracion-externa"
import {
  type GrafoProcedencia,
  type IdNodoProcedencia,
  type NodoProcedencia,
  formatearCentimosBigInt,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import type { LiquidacionAnualUnificada } from "@/lib/dominio/irpf/liquidar-anual-unificada"

import { type Caso, casoCargado, conHechos } from "./caso"
import { casoInicial } from "./casos"
import {
  type MotivoNoLiquidada,
  liquidarSinMarginal,
  motivoDeFallo,
} from "./motor"

/** Nombre con el que el motor rotula una declaración que no dice de dónde viene. */
const ORIGEN_ANONIMO = "declaracion_externa"

export const nombreDeDeclaracion = (origen: string) =>
  origen === ORIGEN_ANONIMO ? "Declaración externa" : origen

// ─── Declaración de ejemplo ─────────────────────────────────────────────────

export const ORIGEN_EJEMPLO = "Gestoría de ejemplo"

/**
 * La declaración que habría presentado una gestoría que no aplica la
 * reducción del plan de pensiones: el caso del plan liquidado por el motor
 * sin la aportación, con todas sus casillas tal cual.
 */
export const declaracionDeEjemplo = Effect.fn("auditar.declaracionDeEjemplo")(
  function* () {
    const sinPlan = conHechos(casoInicial("plan"), (h) => ({
      ...h,
      aportacionesPrevisionSocialCentimos: 0,
    }))
    const liquidado = yield* liquidarSinMarginal(sinPlan)
    if (liquidado._tag === "NoLiquidada")
      return yield* Effect.die(liquidado.motivo)
    const casillas: Record<string, { euros: string }> = {}
    for (const nodo of liquidado.grafo.nodos) {
      if (nodo.casillaModelo100 !== null)
        casillas[nodo.casillaModelo100] = {
          euros: formatearCentimosBigInt(nodo.cifra.centimos),
        }
    }
    return {
      origen: ORIGEN_EJEMPLO,
      ejercicio: liquidado.grafo.ejercicio,
      casillas,
    } satisfies DeclaracionExterna
  }
)

// ─── Una declaración propia, pegada o abierta ───────────────────────────────

export type Lectura =
  /** Sólo la declaración: se contrasta con los hechos de la hoja. */
  | { readonly _tag: "Declaracion"; readonly declaracion: unknown }
  /** El JSON de `irobopf auditar`: los hechos y la declaración. */
  | {
      readonly _tag: "ConCaso"
      readonly caso: Caso
      readonly declaracion: unknown
    }
  | { readonly _tag: "NoLeida"; readonly motivo: MotivoNoLiquidada }

const CAMPOS_DE_AUDITORIA = [
  "declaracionExterna",
  "externa",
  "declaracion_externa",
] as const

/**
 * Lee el texto de una declaración. Acepta la declaración sola
 * (`{ origen, ejercicio, casillas, hitos }`) o el JSON completo de
 * `irobopf auditar`, con los hechos y `declaracionExterna`.
 */
export const leerDeclaracion = (texto: string): Lectura => {
  const salida = Effect.runSyncExit(
    Effect.gen(function* () {
      const objeto = yield* decodificarTextoJsonEstricto(texto, "declaración")
      const conCaso =
        typeof objeto === "object" &&
        objeto !== null &&
        CAMPOS_DE_AUDITORIA.some((campo) => campo in objeto)
      if (!conCaso)
        return { _tag: "Declaracion", declaracion: objeto } satisfies Lectura
      const { entrada, declaracionExterna } =
        yield* parsearEntradaAuditoriaObjeto(objeto)
      return {
        _tag: "ConCaso",
        declaracion: declaracionExterna,
        caso: casoCargado("json", entrada, false),
      } satisfies Lectura
    })
  )
  return Exit.isSuccess(salida)
    ? salida.value
    : { _tag: "NoLeida", motivo: motivoDeFallo(salida.cause) }
}

// ─── El contraste ───────────────────────────────────────────────────────────

export type EstadoCasilla = "raiz" | "derivada" | "igual"

export interface CasillaContrastada {
  readonly nodo: NodoProcedencia
  readonly estado: EstadoCasilla
  /** Lo que dice la declaración, sin más procedencia que esa. */
  readonly externo: bigint
}

export type Auditoria =
  | {
      readonly _tag: "Auditada"
      readonly resultado: ResultadoAuditoria
      readonly nombre: string
      /** Las casillas contrastadas en el orden del cálculo. */
      readonly casillas: ReadonlyArray<CasillaContrastada>
      readonly porNodo: ReadonlyMap<IdNodoProcedencia, CasillaContrastada>
    }
  | { readonly _tag: "NoAuditada"; readonly motivo: MotivoNoLiquidada }

/**
 * Parsea la declaración en la frontera contra el grafo de la liquidación y
 * la contrasta con él. Nunca lanza: un error tipado del parseo o un fallo
 * del motor vuelven como `NoAuditada`.
 */
export const auditarLiquidacion = (
  liquidacion: LiquidacionAnualUnificada,
  grafo: GrafoProcedencia,
  declaracion: unknown
): Auditoria => {
  const salida = Effect.runSyncExit(
    Effect.gen(function* () {
      const parseada = yield* parsearDeclaracionExterna(declaracion, grafo)
      return yield* Effect.sync(() =>
        contrastarGrafoConDeclaracionExterna(liquidacion, grafo, parseada)
      )
    })
  )
  if (Exit.isFailure(salida))
    return { _tag: "NoAuditada", motivo: motivoDeFallo(salida.cause) }
  const resultado = salida.value
  const estados = new Map<IdNodoProcedencia, EstadoCasilla>()
  for (const d of resultado.divergenciasRaiz) estados.set(d.nodo.id, "raiz")
  for (const d of resultado.divergenciasDerivadas)
    estados.set(d.nodo.id, "derivada")
  const porNodo = new Map<IdNodoProcedencia, CasillaContrastada>()
  const casillas: Array<CasillaContrastada> = []
  for (const nodo of grafo.nodos) {
    const externa = resultado.declaracionExterna.porNodo[nodo.id]
    if (externa === undefined) continue
    const casilla: CasillaContrastada = {
      nodo,
      estado: estados.get(nodo.id) ?? "igual",
      externo: externa.centimos,
    }
    casillas.push(casilla)
    porNodo.set(nodo.id, casilla)
  }
  return {
    _tag: "Auditada",
    resultado,
    nombre: nombreDeDeclaracion(resultado.declaracionExterna.origen),
    casillas,
    porNodo,
  }
}

/** Origen de las citas de una hipótesis: `hipotesis:<nodo>:<código>`. */
export const origenDeHipotesis = (nodo: IdNodoProcedencia, codigo: string) =>
  `hipotesis:${nodo}:${codigo}`

export const leerOrigenDeHipotesis = (
  origen: string
): { readonly nodo: IdNodoProcedencia; readonly codigo: string } | null => {
  if (!origen.startsWith("hipotesis:")) return null
  const resto = origen.slice("hipotesis:".length)
  const corte = resto.lastIndexOf(":")
  return corte < 0
    ? null
    : {
        nodo: resto.slice(0, corte) as IdNodoProcedencia,
        codigo: resto.slice(corte + 1),
      }
}
