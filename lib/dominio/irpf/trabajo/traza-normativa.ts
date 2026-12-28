import type Decimal from "decimal.js"

import { eurosACentimos } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"

/**
 * Cómo se sabe que una referencia dice lo que el motor aplica.
 *
 * - `verificado_boe`: el literal se cotejó con los bytes que sirve boe.es en
 *   `url` (texto consolidado de la API de datos abiertos o XML del diario,
 *   incluidas las normas autonómicas que el BOE consolida). `sha256` es la
 *   huella de esos bytes, comprobada contra la API el 19-12-2026 y contra el
 *   corpus del corte normativo del 29-11-2026.
 * - `pendiente_verificacion`: la regla se aplica, pero su literal todavía no
 *   se ha cotejado con la fuente primaria. `motivo` dice qué falta. Nunca se
 *   usa para rellenar una cifra inventada: la cifra sale de la norma citada y
 *   lo pendiente es la prueba documental o la lectura.
 */
export type Verificacion =
  | {
      readonly estado: "verificado_boe"
      readonly url: string
      readonly sha256: string
      readonly literal: string
    }
  | {
      readonly estado: "pendiente_verificacion"
      readonly motivo: string
    }

/**
 * Pasaje normativo que sostiene un paso de cálculo. Tipos compartidos con
 * `../minimos/` hasta que el catálogo normativo fije su `Evidencia`.
 */
export interface ReferenciaNormativa {
  /** Identificador en la base de datos del BOE: BOE-A-2006-20764, BOCM-m-2010-90068… */
  readonly norma: string
  /** Cita legible del precepto y su redacción. */
  readonly cita: string
  /** Bloque del texto consolidado (a20, a2-3…) o precepto del diario. */
  readonly bloque: string
  /** Norma que dio la redacción aplicada. */
  readonly redaccion: string
  /** Inicio de vigencia de esa redacción en el texto consolidado (AAAA-MM-DD). */
  readonly vigenteDesde: string
  /** Ejercicios en los que el motor aplica esta redacción. */
  readonly ejercicios: {
    readonly desde: AnioFiscal
    readonly hasta: AnioFiscal
  }
  readonly verificacion: Verificacion
}

export type Referencias = readonly [
  ReferenciaNormativa,
  ...ReadonlyArray<ReferenciaNormativa>,
]

/**
 * Paso de cálculo con su importe en céntimos, la operación con los valores
 * del caso y al menos una referencia normativa.
 */
export interface Paso {
  readonly centimos: number
  readonly operacion: string
  readonly referencias: Referencias
}

/**
 * Fecha de devengo del impuesto (art. 12 y 13 LIRPF): el 31 de diciembre o,
 * si el contribuyente fallece antes, el día del fallecimiento.
 */
export type Devengo =
  | { readonly _tag: "Ordinario" }
  | { readonly _tag: "Fallecimiento"; readonly fecha: FechaCivil }

export interface FechaCivil {
  readonly anio: number
  readonly mes: number
  readonly dia: number
}

export const DEVENGO_ORDINARIO: Devengo = { _tag: "Ordinario" }

export const fechaDevengo = (ejercicio: AnioFiscal, devengo: Devengo) =>
  devengo._tag === "Ordinario"
    ? { anio: ejercicio, mes: 12, dia: 31 }
    : devengo.fecha

const ordinal = ({ anio, mes, dia }: FechaCivil) =>
  anio * 10_000 + mes * 100 + dia

/** La primera fecha es anterior a la segunda. */
export const esAnterior = (fecha: FechaCivil, limite: FechaCivil) =>
  ordinal(fecha) < ordinal(limite)

const esBisiesto = (anio: number) =>
  (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0

const DIAS_ACUMULADOS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]

/** Días transcurridos desde el 1 de enero hasta `fecha`, ambos incluidos. */
export const diasDesdeInicioDelAnio = ({ anio, mes, dia }: FechaCivil) =>
  DIAS_ACUMULADOS[mes - 1]! + dia + (mes > 2 && esBisiesto(anio) ? 1 : 0)

/** Resultado exacto llevado a céntimos con redondeo de liquidación. */
export interface CentimosCuantizados {
  readonly centimos: number
  readonly exacto: Decimal
  /**
   * El exacto cae justo en medio céntimo: el céntimo lo decide el desempate
   * al alza de la política monetaria, no la aritmética.
   */
  readonly empateMedioCentimo: boolean
}

/**
 * Céntimo que se consigna cuando el exacto cae justo en medio céntimo. La
 * política monetaria redondea la mitad hacia arriba; el Modelo 100 no fija
 * el desempate, así que una liquidación puede repetirse con el otro céntimo
 * (`mitadAbajo`) para ver qué importes dependen de él.
 */
export type Desempate = "mitadArriba" | "mitadAbajo"

export const cuantizar = (
  exactoEuros: Decimal,
  desempate: Desempate = "mitadArriba"
): CentimosCuantizados => {
  const empateMedioCentimo =
    exactoEuros.mul(200).isInteger() && !exactoEuros.mul(100).isInteger()
  const mitadArriba = eurosACentimos(exactoEuros)
  return {
    // Los dos céntimos candidatos suman el doble del exacto en céntimos.
    centimos:
      empateMedioCentimo && desempate === "mitadAbajo"
        ? exactoEuros.mul(200).toNumber() - mitadArriba
        : mitadArriba,
    exacto: exactoEuros,
    empateMedioCentimo,
  }
}

const FORMATO_EUROS = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
})

/** Importe en céntimos escrito como en el BOE: 7.302,00. */
export const euros = (centimos: number) => FORMATO_EUROS.format(centimos / 100)

/** Paso cuyo importe sale de una operación con céntimos fraccionarios. */
export interface PasoCuantizado extends Paso, CentimosCuantizados {}
