/**
 * Comparación de la hoja con otro ejercicio o con otra comunidad.
 *
 * - Otra comunidad: los mismos hechos con otra residencia.
 * - Otro ejercicio: los importes declarados se llevan a euros de aquel año
 *   dividiendo por el IPC acumulado, se liquida con las reglas de aquel año
 *   y cada cifra vuelve a euros del ejercicio de la hoja multiplicando por
 *   el mismo factor. Las precargas se rehacen con los parámetros de aquel
 *   año.
 *
 * La diferencia se lee siempre en el sentido de la columna principal.
 */
import Decimal from "decimal.js"
import { Array as Arr, Effect } from "effect"

import type { Residencia } from "@/lib/catalogo/esquema"
import type {
  GrafoProcedencia,
  IdNodoProcedencia,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import type { HechosCorte1 } from "@/lib/dominio/irpf/liquidar-corte1"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"
import { IPC_ANUAL_DICIEMBRE } from "@/lib/dominio/normativa/datos/ipc-2012-2026"

import { type Caso, conResidencia, ejercicioDe, hechosDe } from "./caso"
import { centimosDeDecimal, decimalDeCentimos } from "./dinero"
import { type Fila, FILA_RESULTADO, filasDeLaHoja } from "./hoja"
import {
  type MotivoNoLiquidada,
  type PrecargaRetencion,
  liquidarSinMarginal,
} from "./motor"

export type Referencia =
  | { readonly _tag: "Ejercicio"; readonly anio: AnioFiscal }
  | { readonly _tag: "Comunidad"; readonly residencia: Residencia }

export const mismaReferencia = (a: Referencia, b: Referencia) =>
  a._tag === "Ejercicio"
    ? b._tag === "Ejercicio" && a.anio === b.anio
    : b._tag === "Comunidad" && a.residencia === b.residencia

// ─── IPC ─────────────────────────────────────────────────────────────────────

export interface Deflactor {
  readonly desde: AnioFiscal
  readonly hasta: AnioFiscal
  /** IPC interanual de diciembre de cada año del tramo. */
  readonly tasas: ReadonlyArray<{
    readonly anio: number
    readonly tasa: Decimal
  }>
  readonly factor: Decimal
}

/** Producto de (1 + IPC de diciembre) de cada año posterior a `desde` hasta `hasta`. */
export const deflactor = (desde: AnioFiscal, hasta: AnioFiscal): Deflactor => {
  const tasas: Array<{ anio: number; tasa: Decimal }> = []
  for (let anio = desde + 1; anio <= hasta; anio++) {
    const tasa = IPC_ANUAL_DICIEMBRE[anio]
    if (tasa !== undefined) tasas.push({ anio, tasa })
  }
  const factor = tasas.reduce(
    (f, { tasa }) => f.mul(tasa.plus(1)),
    new Decimal(1)
  )
  return { desde, hasta, tasas, factor }
}

const redondear = (valor: Decimal) =>
  centimosDeDecimal(valor.toDecimalPlaces(2, Decimal.ROUND_HALF_UP))

/** Céntimos de hoy llevados a euros de `desde`. */
const aPasado = (centimos: number, d: Deflactor) =>
  Number(redondear(decimalDeCentimos(BigInt(centimos)).div(d.factor)))

/** Céntimos de `desde` llevados a euros de hoy. */
export const aPresente = (centimos: bigint, d: Deflactor): bigint =>
  redondear(decimalDeCentimos(centimos).mul(d.factor))

// ─── El caso de referencia ───────────────────────────────────────────────────

type CasoReferencia =
  | {
      readonly _tag: "Caso"
      readonly caso: Caso
      readonly deflactor: Deflactor | null
    }
  | { readonly _tag: "NoComparable"; readonly motivo: string }

/** Sin importes que trasladar: solo listas vacías, nulos o ceros, a cualquier profundidad. */
const sinImportes = (v: unknown): boolean =>
  v == null ||
  v === 0 ||
  (typeof v === "object" && Object.values(v).every(sinImportes))

/** Las rentas de un familiar, netas y brutas, en euros de aquel año. */
const rentasEnPasado = <
  F extends {
    readonly rentasAnualesExcluidasExentasCentimos: number
    readonly rentasBrutasAnualesCentimos?: number
  },
>(
  familiar: F,
  d: Deflactor
): F => ({
  ...familiar,
  rentasAnualesExcluidasExentasCentimos: aPasado(
    familiar.rentasAnualesExcluidasExentasCentimos,
    d
  ),
  ...(familiar.rentasBrutasAnualesCentimos === undefined
    ? {}
    : {
        rentasBrutasAnualesCentimos: aPasado(
          familiar.rentasBrutasAnualesCentimos,
          d
        ),
      }),
})

const hechosEnPasado = (
  h: HechosCorte1,
  anio: AnioFiscal,
  d: Deflactor
): HechosCorte1 | string => {
  if (
    h.transmisiones.length > 0 ||
    h.gananciasNoTransmision.length > 0 ||
    h.saldosPendientesGananciasAhorro.length > 0
  ) {
    return "La hoja no lleva a otro año las ganancias patrimoniales: dependen de fechas de adquisición y transmisión."
  }
  if (
    h.anualidadesAlimentosHijos !== null ||
    h.ceutaMelilla?._tag === "ResidenteTresAnios" ||
    h.devengo._tag !== "Ordinario"
  ) {
    return "El caso tiene hechos con fechas o períodos propios del ejercicio, que no se trasladan a otro año."
  }
  if (
    (h.deduccionesEstatales !== undefined &&
      !sinImportes(h.deduccionesEstatales)) ||
    (h.deduccionesAutonomicas2025 ?? []).length > 0 ||
    h.previsionSocial !== undefined ||
    h.pendientesBases !== undefined
  ) {
    return "El caso declara deducciones, excesos o saldos pendientes de este ejercicio, que no se trasladan a otro año."
  }
  const t = h.trabajo
  return {
    ...h,
    ejercicio: anio,
    trabajo:
      t === null
        ? null
        : {
            ...t,
            rendimientoIntegroCentimos: aPasado(
              t.rendimientoIntegroCentimos,
              d
            ),
            irregularConReduccionCentimos: aPasado(
              t.irregularConReduccionCentimos,
              d
            ),
            gastos: {
              cotizacionesSeguridadSocialCentimos: aPasado(
                t.gastos.cotizacionesSeguridadSocialCentimos,
                d
              ),
              derechosPasivosCentimos: aPasado(
                t.gastos.derechosPasivosCentimos,
                d
              ),
              colegiosHuerfanosCentimos: aPasado(
                t.gastos.colegiosHuerfanosCentimos,
                d
              ),
              cuotasSindicalesCentimos: aPasado(
                t.gastos.cuotasSindicalesCentimos,
                d
              ),
              colegioProfesionalObligatorioCentimos: aPasado(
                t.gastos.colegioProfesionalObligatorioCentimos,
                d
              ),
              defensaJuridicaCentimos: aPasado(
                t.gastos.defensaJuridicaCentimos,
                d
              ),
            },
            atribucionIncrementos:
              t.atribucionIncrementos._tag === "PorTrabajo"
                ? {
                    ...t.atribucionIncrementos,
                    trabajos: Arr.map(
                      t.atribucionIncrementos.trabajos,
                      (trabajo) => ({
                        ...trabajo,
                        rendimientoPrevioCentimos: aPasado(
                          trabajo.rendimientoPrevioCentimos,
                          d
                        ),
                      })
                    ),
                  }
                : t.atribucionIncrementos,
          },
    capitalInmobiliario: h.capitalInmobiliario.map((inmueble) =>
      inmueble._tag === "IngresosYGastos"
        ? {
            ...inmueble,
            ingresosIntegrosCentimos: aPasado(
              inmueble.ingresosIntegrosCentimos,
              d
            ),
            gastosDeduciblesCentimos: aPasado(
              inmueble.gastosDeduciblesCentimos,
              d
            ),
            irregularConReduccionCentimos: aPasado(
              inmueble.irregularConReduccionCentimos,
              d
            ),
          }
        : {
            ...inmueble,
            rendimientoNetoCentimos: aPasado(
              inmueble.rendimientoNetoCentimos,
              d
            ),
            irregularConReduccionCentimos: aPasado(
              inmueble.irregularConReduccionCentimos,
              d
            ),
          }
    ),
    capitalMobiliario: h.capitalMobiliario.map((r) => ({
      ...r,
      rendimientoIntegroCentimos: aPasado(r.rendimientoIntegroCentimos, d),
      gastosDeduciblesCentimos: aPasado(r.gastosDeduciblesCentimos, d),
    })),
    // Mismas edades y fechas a la misma distancia, y las rentas de cada familiar en euros de aquel año.
    descendientes: h.descendientes.map((descendiente) => ({
      ...rentasEnPasado(descendiente, d),
      adopcionOAcogimiento:
        descendiente.adopcionOAcogimiento === null
          ? null
          : {
              ...descendiente.adopcionOAcogimiento,
              ejercicioInscripcion:
                descendiente.adopcionOAcogimiento.ejercicioInscripcion -
                (h.ejercicio - anio),
            },
      fechaNacimiento:
        descendiente.fechaNacimiento === null
          ? null
          : {
              ...descendiente.fechaNacimiento,
              anio: descendiente.fechaNacimiento.anio - (h.ejercicio - anio),
            },
    })),
    ascendientes: h.ascendientes.map((ascendiente) =>
      rentasEnPasado(ascendiente, d)
    ),
    aportacionesPrevisionSocialCentimos: aPasado(
      h.aportacionesPrevisionSocialCentimos,
      d
    ),
  }
}

export const casoDeReferencia = (
  caso: Caso,
  referencia: Referencia
): CasoReferencia => {
  if (referencia._tag === "Comunidad") {
    const h = hechosDe(caso.entrada)
    if (
      (h.deduccionesAutonomicas2025 ?? []).length > 0 ||
      (h.deduccionesEstatales?.ajenas?.autonomicasCentimos ?? 0) > 0
    ) {
      return {
        _tag: "NoComparable",
        motivo:
          "El caso declara deducciones autonómicas de su comunidad, que no rigen en otra.",
      }
    }
    return {
      _tag: "Caso",
      caso: conResidencia(caso, referencia.residencia),
      deflactor: null,
    }
  }
  const { declaracion } = caso.entrada
  if (declaracion._tag === "ConActividad") {
    return {
      _tag: "NoComparable",
      motivo:
        "Una actividad cargada con su modelo 130 no se traslada a otro año: sus trimestres son de este ejercicio.",
    }
  }
  if (caso.entrada.cierre !== undefined) {
    return {
      _tag: "NoComparable",
      motivo:
        "El caso declara deducciones de cierre propias de este ejercicio.",
    }
  }
  const d = deflactor(referencia.anio, ejercicioDe(caso))
  const hechos = hechosEnPasado(hechosDe(caso.entrada), referencia.anio, d)
  if (typeof hechos === "string")
    return { _tag: "NoComparable", motivo: hechos }
  const pagosACuenta = (declaracion.pagosACuenta ?? []).map((pago) => ({
    ...pago,
    importe: decimalDeCentimos(
      BigInt(aPasado(Number(centimosDeDecimal(pago.importe)), d))
    ),
  }))
  return {
    _tag: "Caso",
    deflactor: d,
    caso: {
      ...caso,
      entrada: {
        ...caso.entrada,
        declaracion: { _tag: "General", hechos, pagosACuenta },
      },
      actividad:
        caso.actividad === null
          ? null
          : {
              ingresosCentimos: BigInt(
                aPasado(Number(caso.actividad.ingresosCentimos), d)
              ),
              gastosCentimos: BigInt(
                aPasado(Number(caso.actividad.gastosCentimos), d)
              ),
              cuotasRetaCentimos: BigInt(
                aPasado(Number(caso.actividad.cuotasRetaCentimos), d)
              ),
            },
    },
  }
}

// ─── Liquidación de la referencia ────────────────────────────────────────────

export type Comparacion =
  | {
      readonly _tag: "Comparada"
      readonly referencia: Referencia
      readonly deflactor: Deflactor | null
      readonly grafo: GrafoProcedencia
      readonly casoEfectivo: Caso
      /**
       * Importe de cada fila de la referencia, ya en euros del ejercicio de
       * la hoja. Sin retenciones simuladas faltan las filas que dependen de
       * ellas.
       */
      readonly porFila: ReadonlyMap<
        string,
        { readonly centimos: bigint; readonly original: bigint }
      >
      /**
       * Una de las dos columnas lleva las retenciones del trabajo a cero
       * porque su simulación no se pudo hacer: las retenciones y el resultado
       * no se comparan.
       */
      readonly sinRetenciones: {
        readonly columna: "caso" | "referencia"
        readonly motivo: MotivoNoLiquidada
        /** Las retenciones del trabajo y todo lo que se calcula con ellas. */
        readonly nodos: ReadonlySet<IdNodoProcedencia>
      } | null
    }
  | {
      readonly _tag: "NoComparable"
      readonly referencia: Referencia
      readonly motivo: string
    }
  | {
      readonly _tag: "NoLiquidada"
      readonly referencia: Referencia
      readonly motivo: MotivoNoLiquidada
    }

const RETENCIONES_DEL_TRABAJO: IdNodoProcedencia =
  "cierre.pagos_rendimientos_trabajo"

/** Un nodo y todos los que se calculan con él, por las dependencias del grafo. */
const dependientesDe = (
  grafo: GrafoProcedencia,
  origen: IdNodoProcedencia
): ReadonlySet<IdNodoProcedencia> => {
  const alcanzados = new Set<IdNodoProcedencia>([origen])
  const enOrden = [...grafo.nodos].sort(
    (a, b) => a.ordenTopologico - b.ordenTopologico
  )
  for (const nodo of enOrden)
    if (nodo.dependencias.some((d) => alcanzados.has(d)))
      alcanzados.add(nodo.id)
  return alcanzados
}

/** El nodo del grafo del que sale la cifra de una fila. */
const nodoDeFila = (fila: Fila): IdNodoProcedencia =>
  fila.origen._tag === "Hecho" ? fila.origen.alimenta : fila.origen.nodo

export const comparar = Effect.fn("hoja.comparar")(function* (
  caso: Caso,
  referencia: Referencia,
  /** La precarga de retenciones con la que se liquidó el caso, si quien compara mira su resultado. */
  retencionDelCaso: PrecargaRetencion | null = null
) {
  const preparado = casoDeReferencia(caso, referencia)
  if (preparado._tag === "NoComparable") {
    return {
      _tag: "NoComparable",
      referencia,
      motivo: preparado.motivo,
    } satisfies Comparacion as Comparacion
  }
  const liquidado = yield* liquidarSinMarginal(preparado.caso)
  if (liquidado._tag === "NoLiquidada") {
    return {
      _tag: "NoLiquidada",
      referencia,
      motivo: liquidado.motivo,
    } satisfies Comparacion as Comparacion
  }
  const d = preparado.deflactor
  const retencionDeReferencia = liquidado.precargas.retencion
  const sinSimular =
    retencionDeReferencia?._tag === "NoSimulada"
      ? ({
          columna: "referencia",
          motivo: retencionDeReferencia.motivo,
        } as const)
      : retencionDelCaso?._tag === "NoSimulada"
        ? ({ columna: "caso", motivo: retencionDelCaso.motivo } as const)
        : null
  const sinRetenciones =
    sinSimular === null
      ? null
      : {
          ...sinSimular,
          nodos: dependientesDe(liquidado.grafo, RETENCIONES_DEL_TRABAJO),
        }
  const porFila = new Map<string, { centimos: bigint; original: bigint }>()
  for (const fila of filasDeLaHoja(liquidado.grafo, liquidado.casoEfectivo)) {
    if (sinRetenciones?.nodos.has(nodoDeFila(fila)) === true) continue
    porFila.set(fila.clave, {
      original: fila.centimos,
      centimos:
        d === null || fila.unidad !== "euros"
          ? fila.centimos
          : aPresente(fila.centimos, d),
    })
  }
  return {
    _tag: "Comparada",
    referencia,
    deflactor: d,
    grafo: liquidado.grafo,
    casoEfectivo: liquidado.casoEfectivo,
    porFila,
    sinRetenciones,
  } satisfies Comparacion as Comparacion
})

// ─── Signo ───────────────────────────────────────────────────────────────────

/**
 * Una sola regla para las dos columnas de Comparar y de Auditar:
 *
 * - El resultado (casilla 0670) se rotula con el sentido de la columna
 *   principal y las dos columnas se pintan en ese sentido: si la principal
 *   devuelve, devolver es positivo en las dos, y una columna que sale a
 *   ingresar se lee negativa.
 * - Su diferencia se lee desde el ciudadano: positiva si la cifra contrastada
 *   le deja mejor que la de referencia (devuelve más o ingresa menos),
 *   negativa si le deja peor. Es independiente del rótulo.
 * - El resto de filas son importes del cálculo: su diferencia es la cifra
 *   contrastada menos la de referencia, tal como se ven.
 *
 * En Comparar se contrasta el caso con la referencia elegida. En Auditar, la
 * declaración ajena con lo que dice la ley.
 */
export const sentidoDeFila = (fila: Fila, principal: bigint): 1n | -1n =>
  fila.clave === FILA_RESULTADO && principal < 0n ? -1n : 1n

export interface Celda {
  /** Columna principal, ya en el sentido de la fila. */
  readonly principal: bigint
  /** Segunda columna en el mismo sentido. */
  readonly referencia: bigint | null
  readonly diferencia: bigint | null
}

const contraste = (
  fila: Fila,
  otra: bigint | null,
  contrastada: "principal" | "otra"
): Celda => {
  const s = sentidoDeFila(fila, fila.centimos)
  if (otra === null)
    return { principal: s * fila.centimos, referencia: null, diferencia: null }
  const [de, frente] =
    contrastada === "principal" ? [fila.centimos, otra] : [otra, fila.centimos]
  return {
    principal: s * fila.centimos,
    referencia: s * otra,
    // 0670 es positivo a ingresar: menos saldo es mejor para el ciudadano.
    diferencia: fila.clave === FILA_RESULTADO ? frente - de : de - frente,
  }
}

/**
 * La diferencia del resultado en palabras, desde el ciudadano: es la única
 * de la columna que no se lee «esta cifra menos la otra», y la hoja lo dice.
 * Los dos importes son saldos de la casilla 0670 (positivo a ingresar).
 */
export interface LecturaResultado {
  /** Las dos devuelven, las dos ingresan, o una cosa cada una. */
  readonly clase: "devolucion" | "pago" | "saldo"
  /** La cifra contrastada deja al ciudadano mejor que la de referencia. */
  readonly mejora: boolean
  readonly centimos: bigint
}

export const lecturaDelResultado = (
  contrastada: bigint,
  frente: bigint
): LecturaResultado | null => {
  const diferencia = frente - contrastada
  if (diferencia === 0n) return null
  return {
    clase:
      contrastada < 0n && frente < 0n
        ? "devolucion"
        : contrastada > 0n && frente > 0n
          ? "pago"
          : "saldo",
    mejora: diferencia > 0n,
    centimos: diferencia < 0n ? -diferencia : diferencia,
  }
}

/** «Te devuelven 417,00 € menos», «Pagas 141,66 € más», «Sales 30,00 € mejor». */
export const fraseDelResultado = (
  lectura: LecturaResultado,
  importe: string
): string => {
  switch (lectura.clase) {
    case "devolucion":
      return `Te devuelven ${importe} ${lectura.mejora ? "más" : "menos"}`
    case "pago":
      return `Pagas ${importe} ${lectura.mejora ? "menos" : "más"}`
    case "saldo":
      return `Sales ${importe} ${lectura.mejora ? "mejor" : "peor"}`
  }
}

/** Comparar: el caso (columna principal) frente a la referencia. */
export const celda = (fila: Fila, referencia: bigint | null): Celda =>
  contraste(fila, referencia, "principal")

/** Auditar: la declaración ajena (segunda columna) frente a la ley (principal). */
export const celdaAuditada = (fila: Fila, externo: bigint | null): Celda =>
  contraste(fila, externo, "otra")
