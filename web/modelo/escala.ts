/**
 * Los tramos de la escala que aplicó el motor a una base.
 *
 * Cada segmento del catálogo fija su cuota como la escribe la norma:
 * anclaje + (base − referencia) × tipo, y el motor la evalúa con
 * `cuotaEscala`. La cuota de un tramo es lo que la base recorre en él por su
 * tipo. Donde la cuota que la norma publica al empezar un segmento no es la
 * que se llevaba acumulada, la diferencia va aparte, como salto de la escala
 * (Murcia 2022: 8.716,67 € para bases superiores a 60.000 €, artículo único
 * del Decreto-ley 4/2022) o como redondeo de la cuota publicada. Cuotas y
 * saltos suman exactamente el valor previo al redondeo de la casilla.
 */
import type Decimal from "decimal.js"

import { cuotaEscala, exacto } from "@/lib/catalogo/escala"
import type { ReglaEscala, Segmento } from "@/lib/catalogo/esquema"
import type { IdNodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import type { LiquidacionAnualUnificada } from "@/lib/dominio/irpf/liquidar-anual-unificada"

import { MENOS, formatearExacto, formatearTipo } from "./dinero"
import { textoDelMotor } from "./textos"

export interface Tramo {
  readonly desde: Decimal
  readonly hasta: Decimal | null
  /** Tipo en porcentaje. */
  readonly tipo: Decimal
  /**
   * Parte de la base que cae en el tramo, contada desde la referencia del
   * exceso que fija la norma; cero si la base no llega.
   */
  readonly base: Decimal
  /** Parte de la base por el tipo; null si la base no llega. */
  readonly cuota: Decimal | null
  /**
   * Cuota que la norma publica al empezar el tramo menos la que dejan los
   * tramos anteriores: cero si la escala es continua. Null si la base no
   * llega o la fuente no fija alguno de los dos anclajes.
   */
  readonly salto: Decimal | null
}

/** El segmento del catálogo que contiene la base, con sus operandos publicados. */
export interface SegmentoAplicado {
  readonly anclaje: Decimal
  readonly referencia: Decimal
  /** Tipo en porcentaje. */
  readonly tipo: Decimal
}

export interface Tramos {
  /** Identificador de la escala en el catálogo del motor, para quien lo audite. */
  readonly regla: string
  readonly base: Decimal
  readonly tramos: ReadonlyArray<Tramo>
  /** Null si ningún segmento contiene la base o su anclaje no está fijado. */
  readonly aplicado: SegmentoAplicado | null
  /** Importe exacto de la escala sobre la base y su céntimo consignado. */
  readonly exacto: Decimal
  readonly centimos: bigint
  readonly empateMedioCentimo: boolean
  /** Motivo por el que algún tramo no tiene cuota exacta. */
  readonly indeterminado: string | null
  /**
   * Parte de la base que cubre el mínimo personal y familiar (art. 56.2 LIRPF)
   * y la escala sobre ella, que se resta de la cuota (art. 63.1.2.º). Solo en
   * la escala sobre la base general.
   */
  readonly minimo: {
    readonly base: Decimal
    readonly exacto: Decimal
    readonly centimos: bigint
  } | null
}

const anclajeDe = (segmento: Segmento): Decimal | null =>
  segmento.anclaje._tag === "Indeterminado"
    ? null
    : exacto(segmento.anclaje.valor)

/** Cuota del segmento en un punto según su propia fórmula publicada. */
const cuotaDelSegmento = (segmento: Segmento, valor: Decimal) => {
  const anclaje = anclajeDe(segmento)
  return anclaje === null
    ? null
    : anclaje.plus(
        valor.minus(segmento.referencia).times(segmento.tipo).div(100)
      )
}

const tramosDe = (
  regla: ReglaEscala,
  baseCentimos: number,
  consignado: {
    readonly centimos: number
    readonly exacto: Decimal
    readonly empateMedioCentimo: boolean
  }
): Tramos => {
  const base = exacto(baseCentimos).div(100)
  // El segmento que contiene la base lo decide el catálogo, con sus extremos
  // abiertos o cerrados: los anteriores se recorren enteros.
  const evaluada = cuotaEscala(regla, base)
  const indice = evaluada._tag === "BaseSinSegmento" ? -1 : evaluada.segmento
  let indeterminado: string | null = null
  const tramos = regla.segmentos.map((segmento, i): Tramo => {
    const desde = exacto(segmento.desde.valor)
    const hasta = segmento.hasta === null ? null : exacto(segmento.hasta.valor)
    const tipo = exacto(segmento.tipo)
    const tope = i === indice ? base : hasta
    if (i > indice || tope === null || base.lte(0))
      return { desde, hasta, tipo, base: exacto(0), cuota: null, salto: null }
    const parte = tope.minus(segmento.referencia)
    const previo = regla.segmentos[i - 1]
    const acumulado =
      previo === undefined
        ? exacto(0)
        : previo.hasta === null
          ? null
          : cuotaDelSegmento(previo, exacto(previo.hasta.valor))
    const anclaje = anclajeDe(segmento)
    const salto =
      anclaje === null || acumulado === null ? null : anclaje.minus(acumulado)
    if (salto === null)
      indeterminado =
        segmento.anclaje._tag === "Indeterminado"
          ? segmento.anclaje.motivo
          : previo?.anclaje._tag === "Indeterminado"
            ? previo.anclaje.motivo
            : "La fuente no fija la cuota de este tramo."
    return {
      desde,
      hasta,
      tipo,
      base: parte,
      cuota: parte.times(tipo).div(100),
      salto,
    }
  })
  const segmento = regla.segmentos[indice]
  const anclaje = segmento === undefined ? null : anclajeDe(segmento)
  return {
    regla: regla.id,
    base,
    tramos,
    aplicado:
      segmento === undefined || anclaje === null
        ? null
        : {
            anclaje,
            referencia: exacto(segmento.referencia),
            tipo: exacto(segmento.tipo),
          },
    exacto: consignado.exacto,
    centimos: BigInt(consignado.centimos),
    empateMedioCentimo: consignado.empateMedioCentimo,
    indeterminado,
    minimo: null,
  }
}

/** Tramos del nodo si el nodo aplica una escala; null si no. */
export const tramosDeNodo = (
  liquidacion: LiquidacionAnualUnificada,
  id: IdNodoProcedencia
): Tramos | null => {
  const { cuotaGeneral, cuotasAhorro } = liquidacion.corte1
  const general = (casilla: typeof cuotaGeneral.estatal.escalaSobreBase) =>
    casilla.escala.regla._tag === "Escala"
      ? tramosDe(casilla.escala.regla, casilla.base.centimos, casilla)
      : null
  const conMinimo = (gravamen: typeof cuotaGeneral.estatal) => {
    const tramos = general(gravamen.escalaSobreBase)
    const sobreMinimo = gravamen.escalaSobreMinimo
    return tramos === null || sobreMinimo.base.centimos <= 0
      ? tramos
      : {
          ...tramos,
          minimo: {
            base: exacto(sobreMinimo.base.centimos).div(100),
            exacto: sobreMinimo.exacto,
            centimos: BigInt(sobreMinimo.centimos),
          },
        }
  }
  const ahorro = (gravamen: typeof cuotasAhorro.estatal) => {
    const sumando = gravamen.sumandos[0]
    return sumando === undefined
      ? null
      : tramosDe(sumando.escala.regla, sumando.base.centimos, sumando)
  }
  switch (id) {
    case "cuota_general.escala_sobre_base_estatal":
      return conMinimo(cuotaGeneral.estatal)
    case "cuota_general.escala_sobre_base_autonomica":
      return conMinimo(cuotaGeneral.autonomico)
    case "cuota_general.escala_sobre_minimo_estatal":
      return general(cuotaGeneral.estatal.escalaSobreMinimo)
    case "cuota_general.escala_sobre_minimo_autonomica":
      return general(cuotaGeneral.autonomico.escalaSobreMinimo)
    case "cuota_ahorro.estatal":
      return ahorro(cuotasAhorro.estatal)
    case "cuota_ahorro.autonomica":
      return ahorro(cuotasAhorro.autonomico)
    default:
      return null
  }
}

/**
 * La cuenta de la escala como la escribe la ley, con los operandos del
 * segmento que contiene la base: la cuota íntegra que la norma publica para
 * ese segmento, más lo que la base pasa de su referencia por su tipo. Así se
 * conserva un salto legal de la escala (Murcia 2022 por encima de 60.000 €)
 * y el redondeo de una cuota publicada. Da exactamente el importe antes de
 * redondear; si los operandos no lo dieran, no se escribe la igualdad. Null
 * también si la base no es positiva o la fuente no fija alguna cuota.
 */
export const aritmeticaDeEscala = (t: Tramos): string | null => {
  const a = t.aplicado
  if (a === null || t.base.lte(0) || t.indeterminado !== null) return null
  const exceso = t.base.minus(a.referencia)
  if (!a.anclaje.plus(exceso.times(a.tipo).div(100)).eq(t.exacto)) return null
  const resultado = `= ${formatearExacto(t.exacto)}`
  if (a.anclaje.isZero() && a.referencia.isZero())
    return `${formatearExacto(t.base)} × ${formatearTipo(a.tipo)} ${resultado}`
  return `${formatearExacto(a.anclaje)} + (${formatearExacto(t.base)} ${MENOS} ${formatearExacto(a.referencia)}) × ${formatearTipo(a.tipo)} ${resultado}`
}

/** La fórmula del motor sin el identificador de la escala, que va aparte. */
export const formulaSinRegla = (formula: string, t: Tramos | null): string =>
  t === null ? formula : formula.replace(` ${t.regla}`, "")

/** La cuenta del motor de un nodo en prosa, sin el identificador de su escala. */
export const cuentaDeNodo = (
  liquidacion: LiquidacionAnualUnificada,
  nodo: {
    readonly id: IdNodoProcedencia
    readonly cifra: { readonly formula: string }
  }
): string =>
  textoDelMotor(
    formulaSinRegla(nodo.cifra.formula, tramosDeNodo(liquidacion, nodo.id))
  )
