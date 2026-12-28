import type Decimal from "decimal.js"
import { Option } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { FuenteNormativaNormalizada } from "../../normativa/fuente-normativa"
import type { CierreCuotaDiferencial } from "../cuota-diferencial/cierre-cuota-diferencial"
import {
  casillasModelo100CierreAnual,
  estadoModelo100,
  ordenModelo100,
  type EstadoModelo100,
  type IdCasilla,
  type OrdenModelo100,
} from "../cuota-diferencial/casillas-modelo-100"
import { MODELO_CUOTA_GENERAL } from "../cuota-general/modelo-cuota-general"
import type { LiquidacionCorte1 } from "../liquidar-corte1"
import { cuantizar, type Desempate } from "../trabajo/traza-normativa"

export type { EstadoModelo100, IdCasilla, OrdenModelo100 }
export { estadoModelo100, ordenModelo100 }

/**
 * Importe consignado en una casilla del Modelo 100, en céntimos enteros.
 * `casilla` es el número impreso en el modelo del ejercicio, con sus ceros
 * iniciales, o null si el modelo de ese ejercicio no está publicado.
 */
export interface ImporteCasilla {
  readonly casilla: string | null
  readonly centimos: number
}

/**
 * Redondeo de liquidación de un resultado exacto en su casilla: conserva el
 * valor previo y la política que lo convirtió en céntimos.
 */
export interface ImporteCasillaCuantizado extends ImporteCasilla {
  readonly exacto: Decimal
  readonly politica: FuenteNormativaNormalizada
  /**
   * El resultado exacto cae justo en medio céntimo, así que el céntimo
   * consignado lo decide la regla de desempate de `politica`, no la
   * aritmética.
   */
  readonly empateMedioCentimo: boolean
}

/**
 * Por qué y dónde se redondea al céntimo. La frontera la fija el modelo del
 * ejercicio: cada casilla de aplicación de escala consigna un importe en
 * céntimos y las casillas de suma o resta operan sobre esos importes. El
 * desempate no lo fija ningún modelo 2012-2025.
 */
export const POLITICA_CUANTIZACION_CASILLA: FuenteNormativaNormalizada = {
  _tag: "FuenteNormativaNormalizada",
  titulo:
    "Ley 46/1998, art. 11, y AEAT, algoritmo de retenciones 2017, función REDONDEAR1",
  referencia: "https://www.boe.es/buscar/act.php?id=BOE-A-1998-29216#a11",
  nota: "Cada casilla se consigna al céntimo más próximo. El medio céntimo exacto de un importe no negativo sube: el art. 11.1 lo dispone para la conversión a euros («el redondeo se efectuará a la cifra superior») y la AEAT lo aplica a magnitudes finales en REDONDEAR1 («0,005 se redondea a 0,01»). Ningún modelo 2012-2025 imprime regla de redondeo ni de desempate, así que el desempate al alza se adopta por analogía y cada casilla que lo necesita queda marcada con `empateMedioCentimo`.",
}

/**
 * `desempate` decide el céntimo del medio céntimo exacto: al alza por la
 * política, o a la baja para ver qué importes dependen de él.
 */
export const cuantizarCasilla = (
  casilla: string | null,
  exacto: Decimal,
  desempate: Desempate = "mitadArriba"
): ImporteCasillaCuantizado => ({
  casilla,
  ...cuantizar(exacto, desempate),
  politica: POLITICA_CUANTIZACION_CASILLA,
})

// ---------------------------------------------------------------------------
// Correspondencia anual conciliada del Modelo 100 (2012–2025 definitivo, 2026 provisional).

export type ConceptoModelo100PrevioCierre =
  | "base_imponible_general"
  | "base_imponible_ahorro"
  | "base_liquidable_general"
  | "base_liquidable_general_sometida_gravamen"
  | "base_liquidable_ahorro"
  | "minimo_estatal"
  | "minimo_autonomico"
  | "minimo_en_base_general_estatal"
  | "minimo_en_base_general_autonomico"
  | "minimo_en_base_ahorro_estatal"
  | "minimo_en_base_ahorro_autonomico"
  | "cuota_general_estatal"
  | "cuota_general_autonomica"
  | "cuota_ahorro_estatal"
  | "cuota_ahorro_autonomica"
  | "cuota_integra_estatal"
  | "cuota_integra_autonomica"
  | "cuota_liquida_estatal"
  | "cuota_liquida_autonomica"

export type ConceptoModelo100 = ConceptoModelo100PrevioCierre | IdCasilla

export type EtapaCasillaModelo100 =
  | "bases"
  | "minimos"
  | "cuota_general"
  | "cuota_ahorro"
  | "cuota_integra"
  | "cuota_liquida"
  | "cierre_y_pagos"
  | "resultado"

export interface CorrespondenciaAnualModelo100 {
  readonly ejercicio: AnioFiscal
  readonly estado: EstadoModelo100
  readonly orden: OrdenModelo100 | null
  readonly sha256PdfBoe: string | null
  readonly notaProvisional: string | null
  readonly casillas: Readonly<Partial<Record<ConceptoModelo100, string>>>
}

interface CasillasPreviasAnuales {
  readonly baseImponibleGeneral: string
  readonly baseImponibleAhorro: string
  readonly baseLiquidableGeneral: string
  readonly baseLiquidableAhorro: string
  readonly minimoAhorroEstatal: string
  readonly minimoAhorroAutonomico: string
  readonly cuotaAhorroEstatal: string
  readonly cuotaAhorroAutonomica: string
  readonly cuotaLiquidaEstatal: string
  readonly cuotaLiquidaAutonomica: string
}

const PREVIAS_DESDE_2018: CasillasPreviasAnuales = {
  baseImponibleGeneral: "0435",
  baseImponibleAhorro: "0460",
  baseLiquidableGeneral: "0500",
  baseLiquidableAhorro: "0510",
  minimoAhorroEstatal: "0522",
  minimoAhorroAutonomico: "0524",
  cuotaAhorroEstatal: "0540",
  cuotaAhorroAutonomica: "0541",
  cuotaLiquidaEstatal: "0570",
  cuotaLiquidaAutonomica: "0571",
}

const PREVIAS_POR_ANIO: Readonly<
  Partial<Record<AnioFiscal, CasillasPreviasAnuales>>
> = {
  2012: {
    baseImponibleGeneral: "455",
    baseImponibleAhorro: "465",
    baseLiquidableGeneral: "618",
    baseLiquidableAhorro: "630",
    minimoAhorroEstatal: "681",
    minimoAhorroAutonomico: "684",
    cuotaAhorroEstatal: "696",
    cuotaAhorroAutonomica: "738",
    cuotaLiquidaEstatal: "720",
    cuotaLiquidaAutonomica: "721",
  },
  2013: {
    baseImponibleGeneral: "366",
    baseImponibleAhorro: "374",
    baseLiquidableGeneral: "411",
    baseLiquidableAhorro: "419",
    minimoAhorroEstatal: "440",
    minimoAhorroAutonomico: "442",
    cuotaAhorroEstatal: "463",
    cuotaAhorroAutonomica: "464",
    cuotaLiquidaEstatal: "492",
    cuotaLiquidaAutonomica: "493",
  },
  2014: {
    baseImponibleGeneral: "430",
    baseImponibleAhorro: "445",
    baseLiquidableGeneral: "488",
    baseLiquidableAhorro: "495",
    minimoAhorroEstatal: "518",
    minimoAhorroAutonomico: "520",
    cuotaAhorroEstatal: "541",
    cuotaAhorroAutonomica: "542",
    cuotaLiquidaEstatal: "570",
    cuotaLiquidaAutonomica: "571",
  },
  2015: {
    baseImponibleGeneral: "380",
    baseImponibleAhorro: "395",
    baseLiquidableGeneral: "435",
    baseLiquidableAhorro: "445",
    minimoAhorroEstatal: "466",
    minimoAhorroAutonomico: "468",
    cuotaAhorroEstatal: "484",
    cuotaAhorroAutonomica: "485",
    cuotaLiquidaEstatal: "515",
    cuotaLiquidaAutonomica: "516",
  },
  2016: {
    baseImponibleGeneral: "392",
    baseImponibleAhorro: "405",
    baseLiquidableGeneral: "445",
    baseLiquidableAhorro: "455",
    minimoAhorroEstatal: "476",
    minimoAhorroAutonomico: "478",
    cuotaAhorroEstatal: "494",
    cuotaAhorroAutonomica: "495",
    cuotaLiquidaEstatal: "520",
    cuotaLiquidaAutonomica: "521",
  },
  2017: {
    baseImponibleGeneral: "0415",
    baseImponibleAhorro: "0435",
    baseLiquidableGeneral: "0473",
    baseLiquidableAhorro: "0480",
    minimoAhorroEstatal: "0492",
    minimoAhorroAutonomico: "0494",
    cuotaAhorroEstatal: "0510",
    cuotaAhorroAutonomica: "0511",
    cuotaLiquidaEstatal: "0535",
    cuotaLiquidaAutonomica: "0536",
  },
  2018: PREVIAS_DESDE_2018,
  2019: PREVIAS_DESDE_2018,
  2020: PREVIAS_DESDE_2018,
  2021: PREVIAS_DESDE_2018,
  2022: PREVIAS_DESDE_2018,
  2023: PREVIAS_DESDE_2018,
  2024: PREVIAS_DESDE_2018,
  2025: PREVIAS_DESDE_2018,
}

const ANIOS_MODELO_100: ReadonlyArray<AnioFiscal> = [
  2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
  2025, 2026,
]

const construirCorrespondenciaAnual = (
  ejercicio: AnioFiscal
): CorrespondenciaAnualModelo100 => {
  const modeloGeneral = MODELO_CUOTA_GENERAL[ejercicio]
  const previas = PREVIAS_POR_ANIO[ejercicio]
  const orden = Option.getOrNull(ordenModelo100(ejercicio))
  const estado = estadoModelo100(ejercicio)

  if (
    estado === "provisional" ||
    modeloGeneral._tag !== "ModeloPublicado" ||
    previas === undefined ||
    orden === null
  ) {
    return {
      ejercicio,
      estado: "provisional",
      orden: null,
      sha256PdfBoe: null,
      notaProvisional:
        modeloGeneral._tag === "ModeloPendiente"
          ? modeloGeneral.nota
          : "Modelo 100 del ejercicio pendiente de aprobación oficial en el BOE.",
      casillas: {},
    }
  }

  const cGen = modeloGeneral.casillas
  const cCierre = casillasModelo100CierreAnual(ejercicio)

  return {
    ejercicio,
    estado: "definitivo",
    orden,
    sha256PdfBoe: modeloGeneral.sha256,
    notaProvisional: null,
    casillas: {
      base_imponible_general: previas.baseImponibleGeneral,
      base_imponible_ahorro: previas.baseImponibleAhorro,
      base_liquidable_general: previas.baseLiquidableGeneral,
      base_liquidable_general_sometida_gravamen: cGen.baseLiquidableGeneral,
      base_liquidable_ahorro: previas.baseLiquidableAhorro,
      minimo_estatal: cGen.minimo.estatal,
      minimo_autonomico: cGen.minimo.autonomico,
      minimo_en_base_general_estatal: cGen.minimoEnBaseGeneral.estatal,
      minimo_en_base_general_autonomico: cGen.minimoEnBaseGeneral.autonomico,
      minimo_en_base_ahorro_estatal: previas.minimoAhorroEstatal,
      minimo_en_base_ahorro_autonomico: previas.minimoAhorroAutonomico,
      cuota_general_estatal: cGen.cuotaGeneral.estatal,
      cuota_general_autonomica: cGen.cuotaGeneral.autonomico,
      cuota_ahorro_estatal: previas.cuotaAhorroEstatal,
      cuota_ahorro_autonomica: previas.cuotaAhorroAutonomica,
      cuota_integra_estatal: cGen.cuotaIntegra.estatal,
      cuota_integra_autonomica: cGen.cuotaIntegra.autonomico,
      cuota_liquida_estatal: previas.cuotaLiquidaEstatal,
      cuota_liquida_autonomica: previas.cuotaLiquidaAutonomica,
      ...cCierre,
    },
  }
}

export const CORRESPONDENCIA_ANUAL_MODELO_100: Readonly<
  Record<AnioFiscal, CorrespondenciaAnualModelo100>
> = Object.fromEntries(
  ANIOS_MODELO_100.map((anio) => [anio, construirCorrespondenciaAnual(anio)])
) as Readonly<Record<AnioFiscal, CorrespondenciaAnualModelo100>>

export const correspondenciaAnualModelo100 = (
  ejercicio: AnioFiscal
): CorrespondenciaAnualModelo100 => CORRESPONDENCIA_ANUAL_MODELO_100[ejercicio]

export const numeroCasillaUnificada = (
  ejercicio: AnioFiscal,
  concepto: ConceptoModelo100
): string | null =>
  CORRESPONDENCIA_ANUAL_MODELO_100[ejercicio].casillas[concepto] ?? null

// ---------------------------------------------------------------------------
// Proyección unificada de casillas del Modelo 100 de punta a punta.

export interface CasillaModelo100Unificada {
  readonly concepto: ConceptoModelo100
  readonly numero: string | null
  readonly etiqueta: string
  readonly etapa: EtapaCasillaModelo100
  /** Importe firmado en céntimos enteros exactos. */
  readonly centimos: number
  /** Importe exacto previo al redondeo en texto decimal si difiere o se traza. */
  readonly exacto: string | null
  readonly empateMedioCentimo: boolean
  readonly estadoModelo: EstadoModelo100
  readonly fuenteBoe: string | null
}

export interface ProyeccionModelo100 {
  readonly ejercicio: AnioFiscal
  readonly estado: EstadoModelo100
  readonly orden: OrdenModelo100 | null
  readonly sha256PdfBoe: string | null
  readonly notaProvisional: string | null
  readonly casillas: ReadonlyArray<CasillaModelo100Unificada>
}

/** Convierte un importe en euros con 2 decimales exactos a céntimos enteros vía BigInt. */
const decimalEurosACentimosExacto = (valor: Decimal): number => {
  const texto = valor.toFixed(2)
  const negativo = texto.startsWith("-")
  const abs = negativo ? texto.slice(1) : texto
  const [enteros, decimales = "00"] = abs.split(".")
  const centimos = BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0"))
  return Number(negativo ? -centimos : centimos)
}

export const proyectarModelo100Unificado = ({
  ejercicio,
  corte1,
  cierre,
}: {
  readonly ejercicio: AnioFiscal
  readonly corte1: LiquidacionCorte1
  readonly cierre: CierreCuotaDiferencial
}): ProyeccionModelo100 => {
  const corr = correspondenciaAnualModelo100(ejercicio)
  const fuenteBoe = corr.orden?.idBoe ?? null

  const fila = (
    concepto: ConceptoModelo100,
    etiqueta: string,
    etapa: EtapaCasillaModelo100,
    centimos: number,
    opciones?: {
      readonly numeroExplicito?: string | null
      readonly exacto?: string | null
      readonly empateMedioCentimo?: boolean
    }
  ): CasillaModelo100Unificada => ({
    concepto,
    numero:
      opciones?.numeroExplicito !== undefined
        ? opciones.numeroExplicito
        : (corr.casillas[concepto] ?? null),
    etiqueta,
    etapa,
    centimos,
    exacto: opciones?.exacto ?? null,
    empateMedioCentimo: opciones?.empateMedioCentimo ?? false,
    estadoModelo: corr.estado,
    fuenteBoe,
  })

  const previas: ReadonlyArray<CasillaModelo100Unificada> = [
    fila(
      "base_imponible_general",
      "Base imponible general",
      "bases",
      corte1.bases.baseImponibleGeneral
    ),
    fila(
      "base_imponible_ahorro",
      "Base imponible del ahorro",
      "bases",
      corte1.bases.baseImponibleAhorro
    ),
    fila(
      "base_liquidable_general",
      "Base liquidable general",
      "bases",
      corte1.bases.baseLiquidableGeneral
    ),
    fila(
      "base_liquidable_general_sometida_gravamen",
      "Base liquidable general sometida a gravamen",
      "bases",
      corte1.cuotaGeneral.baseLiquidableGeneral.centimos,
      { numeroExplicito: corte1.cuotaGeneral.baseLiquidableGeneral.casilla }
    ),
    fila(
      "base_liquidable_ahorro",
      "Base liquidable del ahorro",
      "bases",
      corte1.cuotasAhorro.baseLiquidableAhorro.centimos,
      { numeroExplicito: corte1.cuotasAhorro.baseLiquidableAhorro.casilla }
    ),
    fila(
      "minimo_estatal",
      "Mínimo personal y familiar estatal",
      "minimos",
      corte1.minimos.estatal.total.centimos,
      { numeroExplicito: corte1.cuotaGeneral.estatal.minimo.casilla }
    ),
    fila(
      "minimo_autonomico",
      "Mínimo personal y familiar autonómico",
      "minimos",
      corte1.minimos.autonomico.total.centimos,
      { numeroExplicito: corte1.cuotaGeneral.autonomico.minimo.casilla }
    ),
    fila(
      "minimo_en_base_general_estatal",
      "Mínimo personal y familiar en base general (estatal)",
      "minimos",
      corte1.cuotaGeneral.estatal.minimoEnBaseGeneral.centimos,
      {
        numeroExplicito:
          corte1.cuotaGeneral.estatal.minimoEnBaseGeneral.casilla,
      }
    ),
    fila(
      "minimo_en_base_general_autonomico",
      "Mínimo personal y familiar en base general (autonómico)",
      "minimos",
      corte1.cuotaGeneral.autonomico.minimoEnBaseGeneral.centimos,
      {
        numeroExplicito:
          corte1.cuotaGeneral.autonomico.minimoEnBaseGeneral.casilla,
      }
    ),
    fila(
      "minimo_en_base_ahorro_estatal",
      "Mínimo personal y familiar en base del ahorro (estatal)",
      "minimos",
      corte1.cuotasAhorro.estatal.minimoAhorro.centimos,
      { numeroExplicito: corte1.cuotasAhorro.estatal.minimoAhorro.casilla }
    ),
    fila(
      "minimo_en_base_ahorro_autonomico",
      "Mínimo personal y familiar en base del ahorro (autonómico)",
      "minimos",
      corte1.cuotasAhorro.autonomico.minimoAhorro.centimos,
      { numeroExplicito: corte1.cuotasAhorro.autonomico.minimoAhorro.casilla }
    ),
    fila(
      "cuota_general_estatal",
      "Cuota correspondiente a la base liquidable general (estatal)",
      "cuota_general",
      corte1.cuotaGeneral.estatal.cuota.centimos,
      {
        numeroExplicito: corte1.cuotaGeneral.estatal.cuota.casilla,
        empateMedioCentimo:
          corte1.cuotaGeneral.estatal.escalaSobreBase.empateMedioCentimo ||
          corte1.cuotaGeneral.estatal.escalaSobreMinimo.empateMedioCentimo,
      }
    ),
    fila(
      "cuota_general_autonomica",
      "Cuota correspondiente a la base liquidable general (autonómica)",
      "cuota_general",
      corte1.cuotaGeneral.autonomico.cuota.centimos,
      {
        numeroExplicito: corte1.cuotaGeneral.autonomico.cuota.casilla,
        empateMedioCentimo:
          corte1.cuotaGeneral.autonomico.escalaSobreBase.empateMedioCentimo ||
          corte1.cuotaGeneral.autonomico.escalaSobreMinimo.empateMedioCentimo,
      }
    ),
    fila(
      "cuota_ahorro_estatal",
      "Cuota correspondiente a la base liquidable del ahorro (estatal)",
      "cuota_ahorro",
      corte1.cuotasAhorro.estatal.cuota.centimos,
      { numeroExplicito: corte1.cuotasAhorro.estatal.cuota.casilla }
    ),
    fila(
      "cuota_ahorro_autonomica",
      "Cuota correspondiente a la base liquidable del ahorro (autonómica)",
      "cuota_ahorro",
      corte1.cuotasAhorro.autonomico.cuota.centimos,
      { numeroExplicito: corte1.cuotasAhorro.autonomico.cuota.casilla }
    ),
    fila(
      "cuota_integra_estatal",
      "Cuota íntegra estatal",
      "cuota_integra",
      corte1.cuotaIntegra.estatal.centimos,
      { numeroExplicito: corte1.cuotaIntegra.estatal.casilla }
    ),
    fila(
      "cuota_integra_autonomica",
      "Cuota íntegra autonómica",
      "cuota_integra",
      corte1.cuotaIntegra.autonomico.centimos,
      { numeroExplicito: corte1.cuotaIntegra.autonomico.casilla }
    ),
    fila(
      "cuota_liquida_estatal",
      "Cuota líquida estatal",
      "cuota_liquida",
      corte1.cuotaLiquida.estatal.centimos
    ),
    fila(
      "cuota_liquida_autonomica",
      "Cuota líquida autonómica",
      "cuota_liquida",
      corte1.cuotaLiquida.autonomico.centimos
    ),
  ]

  const deCierre: ReadonlyArray<CasillaModelo100Unificada> =
    cierre.casillas.map((casilla) =>
      fila(
        casilla.id,
        casilla.descripcion,
        casilla.id === "resultado_declaracion"
          ? "resultado"
          : "cierre_y_pagos",
        decimalEurosACentimosExacto(casilla.liquidado),
        {
          numeroExplicito: Option.getOrNull(casilla.numero),
          exacto: casilla.exacto.toString(),
          empateMedioCentimo:
            casilla.exacto.mul(200).isInteger() &&
            !casilla.exacto.mul(100).isInteger(),
        }
      )
    )

  return {
    ejercicio,
    estado: corr.estado,
    orden: corr.orden,
    sha256PdfBoe: corr.sha256PdfBoe,
    notaProvisional: corr.notaProvisional,
    casillas: [...previas, ...deCierre],
  }
}
