import Decimal from "decimal.js"
import { Match } from "effect"

import type { Gravamen } from "../../../catalogo/esquema"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { Desempate } from "../trabajo/traza-normativa"
import {
  cuantizarCasilla,
  type ImporteCasillaCuantizado,
} from "../cuotas/casilla-modelo-100"
import {
  deduccionCeutaMelilla,
  type FundamentoNormativo,
  repartoDeduccion,
} from "./fundamentos"
import { MODELO_CUOTA_GENERAL, type PorGravamen } from "./modelo-cuota-general"
import type { PasoCalculo, ReferenciaModelo } from "./paso"

export type BaseLiquidable = "general" | "ahorro"

export type PorBase<T> = Readonly<Record<BaseLiquidable, T>>

/**
 * Una base liquidable con sus dos cuotas íntegras y la parte de la base que
 * corresponde a rentas obtenidas en Ceuta o Melilla (art. 68.4.3.º).
 *
 * Clasificar cada renta y repartir las reducciones de la base entre rentas
 * es del llamador; también excluir, para no residentes, las rentas de las
 * letras a), e) e i) del art. 68.4.3.º y las de instituciones de inversión
 * colectiva (art. 68.4.2.º).
 */
export interface BaseConRentasCeutaMelilla {
  readonly baseLiquidableCentimos: number
  /** Cuota estatal y autonómica de esta base (0532/0533 la general). */
  readonly cuota: PorGravamen<number>
  readonly enCiudadCentimos: number
}

/**
 * Supuesto del art. 68.4 que da derecho a la deducción.
 *
 * - `Residente` (1.º a): rentas obtenidas en Ceuta o Melilla.
 * - `ResidenteTresAnios` (1.º a y b): tres años de residencia y un tercio
 *   del patrimonio neto en la ciudad; suma rentas obtenidas fuera hasta el
 *   importe neto de los rendimientos y ganancias y pérdidas patrimoniales
 *   obtenidos en la ciudad.
 * - `NoResidente` (2.º): solo bases liquidables positivas. La cuota de una
 *   base no positiva es cero, así que la restricción no cambia el importe
 *   frente al residente: solo la cita y las rentas excluidas.
 */
export type SituacionCeutaMelilla =
  | { readonly _tag: "Residente" }
  | {
      readonly _tag: "ResidenteTresAnios"
      readonly fueraCentimos: PorBase<number>
      readonly importeNetoObtenidoEnCiudadCentimos: number
    }
  | { readonly _tag: "NoResidente" }

export interface HechosDeduccionCeutaMelilla {
  readonly ejercicio: AnioFiscal
  readonly situacion: SituacionCeutaMelilla
  readonly bases: PorBase<BaseConRentasCeutaMelilla>
}

export interface CuotaProporcional {
  readonly base: BaseLiquidable
  /** Parte de la base que da derecho a la deducción, tras el límite. */
  readonly parteCentimos: number
  /** (cuota estatal + cuota autonómica) × parte ÷ base, sin redondear. */
  readonly exacto: Decimal
}

export type DeduccionCeutaMelilla =
  | {
      readonly _tag: "Calculada"
      readonly ejercicio: AnioFiscal
      /** 50 hasta 2017; 60 desde 2018 (Ley 6/2018). */
      readonly porcentaje: number
      readonly proporcional: PorBase<CuotaProporcional>
      readonly total: ImporteCasillaCuantizado
      readonly parte: PorGravamen<ImporteCasillaCuantizado>
      readonly pasos: ReadonlyArray<PasoCalculo>
    }
  | {
      readonly _tag: "Pendiente"
      readonly ejercicio: AnioFiscal
      readonly motivo: string
      readonly fundamento: FundamentoNormativo
    }

const BASES: ReadonlyArray<BaseLiquidable> = ["general", "ahorro"]

const NOMBRE_BASE: PorBase<string> = {
  general: "general",
  ahorro: "del ahorro",
}

const SUPUESTO: Readonly<Record<SituacionCeutaMelilla["_tag"], string>> = {
  Residente: "1.º a)",
  ResidenteTresAnios: "1.º a) y b)",
  NoResidente: "2.º",
}

const euros = (centimos: number) => new Decimal(centimos).div(100)

/**
 * Parte de cada base que da derecho a la deducción. En el supuesto 1.º b) las
 * rentas obtenidas fuera se suman hasta el límite legal; si exceden el límite
 * y están en las dos bases, la ley no dice a cuál imputar el exceso y el
 * resultado queda pendiente.
 */
const partesConDerecho = (
  situacion: SituacionCeutaMelilla,
  bases: PorBase<BaseConRentasCeutaMelilla>
): PorBase<number> | string => {
  const enCiudad = {
    general: bases.general.enCiudadCentimos,
    ahorro: bases.ahorro.enCiudadCentimos,
  }
  return Match.valueTags(situacion, {
    Residente: () => enCiudad,
    NoResidente: () => enCiudad,
    ResidenteTresAnios: ({
      fueraCentimos,
      importeNetoObtenidoEnCiudadCentimos: limite,
    }) => {
      const fuera = fueraCentimos.general + fueraCentimos.ahorro
      if (
        fuera > limite &&
        fueraCentimos.general > 0 &&
        fueraCentimos.ahorro > 0
      ) {
        return `Las rentas obtenidas fuera de la ciudad (${euros(fuera).toFixed(2)} €) superan el límite del art. 68.4.1.º b) (${euros(limite).toFixed(2)} €) y figuran en las dos bases liquidables: la ley no dice a qué base imputar el exceso.`
      }
      const admitida = (base: BaseLiquidable) =>
        Math.min(fueraCentimos[base], limite)
      return {
        general: enCiudad.general + admitida("general"),
        ahorro: enCiudad.ahorro + admitida("ahorro"),
      }
    },
  })
}

/**
 * Deducción del art. 68.4 LIRPF, 2012-2026.
 *
 * El porcentaje (50 % hasta 2017, 60 % desde 2018) se aplica a la parte de
 * la suma de las cuotas íntegras estatal y autonómica que proporcionalmente
 * corresponde a las rentas con derecho, base por base. El importe total se
 * consigna al céntimo y cada gravamen se deduce el 50 % de ese total (arts.
 * 67.1.b y 77.1; casillas «Parte estatal: el 50 por 100 de [total]» y «Parte
 * autonómica» del modelo), consignado también al céntimo.
 *
 * Que la cuota líquida de cada gravamen no sea negativa (arts. 67.2 y 77.2)
 * se resuelve al restar todas las deducciones, fuera de este módulo.
 */
export const calcularDeduccionCeutaMelilla = (
  hechos: HechosDeduccionCeutaMelilla,
  desempate: Desempate = "mitadArriba"
): DeduccionCeutaMelilla => {
  const { ejercicio, situacion, bases } = hechos
  const fundamento = deduccionCeutaMelilla(ejercicio)
  const partes = partesConDerecho(situacion, bases)
  if (typeof partes === "string") {
    return { _tag: "Pendiente", ejercicio, motivo: partes, fundamento }
  }
  // Solo las bases positivas tienen cuota; en ellas la proporción no puede
  // salir de [0, 1].
  const excedida = BASES.find(
    (base) =>
      bases[base].baseLiquidableCentimos > 0 &&
      (partes[base] < 0 || partes[base] > bases[base].baseLiquidableCentimos)
  )
  if (excedida !== undefined) {
    return {
      _tag: "Pendiente",
      ejercicio,
      motivo: `La parte de la base liquidable ${NOMBRE_BASE[excedida]} con derecho a la deducción (${euros(partes[excedida]).toFixed(2)} €) no está entre cero y la base (${euros(bases[excedida].baseLiquidableCentimos).toFixed(2)} €).`,
      fundamento,
    }
  }

  const modelo = MODELO_CUOTA_GENERAL[ejercicio]
  const casillas =
    modelo._tag === "ModeloPublicado"
      ? modelo.casillas.deduccionCeutaMelilla
      : null
  const referencia: ReferenciaModelo | null =
    modelo._tag === "ModeloPublicado"
      ? {
          boe: modelo.boe,
          url: modelo.url,
          sha256: modelo.sha256,
          pagina: modelo.paginas.deduccionCeutaMelilla,
        }
      : null
  const reparto = repartoDeduccion(ejercicio)
  const porcentaje = ejercicio <= 2017 ? 50 : 60
  const supuesto = `art. 68.4.${SUPUESTO[situacion._tag]}`

  const proporcional = (base: BaseLiquidable): CuotaProporcional => {
    const { baseLiquidableCentimos, cuota } = bases[base]
    const parteCentimos = baseLiquidableCentimos > 0 ? partes[base] : 0
    return {
      base,
      parteCentimos,
      exacto:
        parteCentimos === 0
          ? new Decimal(0)
          : euros(cuota.estatal + cuota.autonomico)
              .mul(parteCentimos)
              .div(baseLiquidableCentimos),
    }
  }
  const porBase = {
    general: proporcional("general"),
    ahorro: proporcional("ahorro"),
  }
  const total = cuantizarCasilla(
    casillas?.total ?? null,
    porBase.general.exacto.add(porBase.ahorro.exacto).mul(porcentaje).div(100),
    desempate
  )
  const mitad = (gravamen: Gravamen) =>
    cuantizarCasilla(
      casillas?.parte[gravamen] ?? null,
      euros(total.centimos).div(2),
      desempate
    )
  const parte = { estatal: mitad("estatal"), autonomico: mitad("autonomico") }

  const pasos: Array<PasoCalculo> = BASES.map((base) => ({
    id: "cuota-proporcional-ceuta-melilla",
    gravamen: null,
    descripcion: `Parte de las cuotas estatal y autonómica de la base liquidable ${NOMBRE_BASE[base]} que corresponde a rentas con derecho a la deducción (${supuesto})`,
    casilla: null,
    centimos: null,
    exacto: porBase[base].exacto,
    empateMedioCentimo: false,
    operacion: `(${euros(bases[base].cuota.estatal).toFixed(2)} + ${euros(bases[base].cuota.autonomico).toFixed(2)}) × ${euros(porBase[base].parteCentimos).toFixed(2)} ÷ ${euros(bases[base].baseLiquidableCentimos).toFixed(2)}; sin casilla en el modelo`,
    fuente: { _tag: "Precepto", fundamento },
    modelo: null,
  }))
  pasos.push({
    id: "deduccion-ceuta-melilla",
    gravamen: null,
    descripcion:
      "Importe total de la deducción por razón de las rentas obtenidas en Ceuta o en Melilla",
    casilla: total.casilla,
    centimos: total.centimos,
    exacto: total.exacto,
    empateMedioCentimo: total.empateMedioCentimo,
    operacion: `${porcentaje} % × (cuota proporcional general + cuota proporcional del ahorro)`,
    fuente: { _tag: "Precepto", fundamento },
    modelo: referencia,
  })
  for (const gravamen of ["estatal", "autonomico"] as const) {
    pasos.push({
      id: "deduccion-ceuta-melilla-parte",
      gravamen,
      descripcion: `Deducción por rentas obtenidas en Ceuta o Melilla, parte ${gravamen === "estatal" ? "estatal" : "autonómica"}`,
      casilla: parte[gravamen].casilla,
      centimos: parte[gravamen].centimos,
      exacto: parte[gravamen].exacto,
      empateMedioCentimo: parte[gravamen].empateMedioCentimo,
      operacion: `50 % de ${total.casilla === null ? "el importe total" : `[${total.casilla}]`}`,
      fuente: { _tag: "Precepto", fundamento: reparto[gravamen] },
      modelo: referencia,
    })
  }

  return {
    _tag: "Calculada",
    ejercicio,
    porcentaje,
    proporcional: porBase,
    total,
    parte,
    pasos,
  }
}
