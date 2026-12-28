/**
 * Rendimiento neto de actividades económicas en estimación directa
 * simplificada (arts. 28 y 30 LIRPF; art. 30 RIRPF), antes de las
 * reducciones del art. 32 LIRPF, que no se modelan.
 *
 * Las provisiones deducibles y los gastos de difícil justificación se
 * cuantifican actividad por actividad sobre el rendimiento neto positivo
 * previo; desde 2015 el conjunto de actividades de la declaración no puede
 * superar 2.000 euros anuales y el exceso se reparte en proporción.
 */
import Decimal from "decimal.js"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  aplicarFactor,
  parteNoNegativa,
  sumarCentimos,
  type Centimos,
} from "./importes"
import {
  provisionesYGastosDificilJustificacion,
  TESTIGOS_AEAT,
} from "./normativa"
import { construirPaso, type PasoTraza } from "./traza"

export type TitularRenta = "declarante" | "conyuge"

export interface ActividadEstimacionDirectaSimplificada {
  readonly id: string
  /** Miembro que ejerce la actividad; por defecto, el declarante. */
  readonly titular?: TitularRenta
  readonly ingresosIntegrosCentimos: Centimos
  /** Gastos deducibles, incluidas las amortizaciones, sin provisiones ni gastos de difícil justificación. */
  readonly gastosDeduciblesCentimos: Centimos
}

export interface ActividadCalculada {
  readonly id: string
  readonly titular: TitularRenta
  readonly rendimientoNetoPrevioCentimos: Centimos
  readonly provisionesYGastosDificilJustificacionCentimos: Centimos
  readonly rendimientoNetoCentimos: Centimos
}

export interface ActividadesEconomicasCalculadas {
  readonly actividades: ReadonlyArray<ActividadCalculada>
  /** Rendimiento neto conjunto, que integra la renta general. */
  readonly totalCentimos: Centimos
  /** Rendimiento neto por miembro, para el límite del art. 52 LIRPF. */
  readonly porTitular: Readonly<Record<TitularRenta, Centimos>>
  readonly pasos: ReadonlyArray<PasoTraza>
}

const repartirTope = (
  importes: ReadonlyArray<Centimos>,
  tope: Centimos
): ReadonlyArray<Centimos> => {
  const total = sumarCentimos(importes)
  if (total <= tope) {
    return importes
  }
  const repartidos = importes.map((importe) =>
    new Decimal(importe)
      .mul(tope)
      .div(total)
      .toDecimalPlaces(0, Decimal.ROUND_DOWN)
      .toNumber()
  )
  const resto = tope - sumarCentimos(repartidos)
  const ultimoConImporte = importes.findLastIndex((importe) => importe > 0)

  return repartidos.map((importe, indice) =>
    indice === ultimoConImporte ? importe + resto : importe
  )
}

export const calcularActividadesEconomicas = (
  anio: AnioFiscal,
  actividades: ReadonlyArray<ActividadEstimacionDirectaSimplificada>
): ActividadesEconomicasCalculadas => {
  const regla = provisionesYGastosDificilJustificacion(anio)
  const previos = actividades.map(
    (actividad) =>
      actividad.ingresosIntegrosCentimos - actividad.gastosDeduciblesCentimos
  )
  const sinTope = previos.map((previo) =>
    aplicarFactor(parteNoNegativa(previo), regla.valor.porcentaje)
  )
  const conTope =
    regla.valor.topeAnualCentimos === undefined
      ? sinTope
      : repartirTope(sinTope, regla.valor.topeAnualCentimos)

  const calculadas = actividades.map(
    (actividad, indice): ActividadCalculada => ({
      id: actividad.id,
      titular: actividad.titular ?? "declarante",
      rendimientoNetoPrevioCentimos: previos[indice] ?? 0,
      provisionesYGastosDificilJustificacionCentimos: conTope[indice] ?? 0,
      rendimientoNetoCentimos: (previos[indice] ?? 0) - (conTope[indice] ?? 0),
    })
  )
  const totalSinTope = sumarCentimos(sinTope)
  const totalAplicado = sumarCentimos(conTope)
  const total = sumarCentimos(
    calculadas.map((actividad) => actividad.rendimientoNetoCentimos)
  )
  const netoDe = (titular: TitularRenta) =>
    sumarCentimos(
      calculadas
        .filter((actividad) => actividad.titular === titular)
        .map((actividad) => actividad.rendimientoNetoCentimos)
    )

  return {
    actividades: calculadas,
    totalCentimos: total,
    porTitular: {
      declarante: netoDe("declarante"),
      conyuge: netoDe("conyuge"),
    },
    pasos:
      actividades.length === 0
        ? []
        : [
            ...calculadas.map((actividad) =>
              construirPaso({
                anio,
                id: `actividades.${actividad.id}`,
                titulo: `Actividad en estimación directa simplificada ${actividad.id}`,
                formula: `rendimiento neto = (ingresos − gastos) − ${regla.valor.porcentaje.mul(100).toString()} % de la diferencia positiva`,
                importesCentimos: {
                  rendimientoNetoPrevio:
                    actividad.rendimientoNetoPrevioCentimos,
                  provisionesYGastosDificilJustificacion:
                    actividad.provisionesYGastosDificilJustificacionCentimos,
                  rendimientoNeto: actividad.rendimientoNetoCentimos,
                },
                parametros: [regla],
              })
            ),
            construirPaso({
              anio,
              id: "actividades.totales",
              titulo:
                "Actividades económicas: provisiones y gastos de difícil justificación del conjunto",
              formula:
                regla.valor.topeAnualCentimos === undefined
                  ? "Σ porcentaje por actividad, sin tope anual"
                  : "min(Σ porcentaje por actividad, 2.000 euros) para el conjunto de actividades de la declaración",
              importesCentimos: {
                provisionesYGastosSinTope: totalSinTope,
                provisionesYGastosAplicados: totalAplicado,
                rendimientoNetoTotal: total,
              },
              parametros: [regla],
              testigos:
                regla.valor.topeAnualCentimos === undefined
                  ? []
                  : [TESTIGOS_AEAT.estimacionDirectaSimplificada],
              notas: [
                "Se asume que no se opta por la reducción del art. 26.1 RIRPF (art. 32.2.1.º LIRPF), incompatible con este porcentaje; las reducciones del art. 32 no se modelan.",
              ],
            }),
          ],
  }
}
