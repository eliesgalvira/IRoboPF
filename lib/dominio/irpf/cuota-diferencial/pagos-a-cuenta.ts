import Decimal from "decimal.js"
import { Effect } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { IdCasilla } from "./casillas-modelo-100"
import { entradaInvalida, exigirImporteDeclarado } from "./errores"

/**
 * Retenciones, ingresos a cuenta y pagos fraccionados efectivamente
 * soportados (arts. 79 y 99 a 101 LIRPF). El módulo no los recalcula: acepta
 * el importe certificado por el pagador o ingresado en los modelos 130/131,
 * comprueba que es un importe en céntimos y lo lleva a su casilla.
 */
export type ClasePagoACuenta =
  | "rendimientos_trabajo"
  | "capital_mobiliario"
  | "arrendamientos_inmuebles_urbanos"
  | "actividades_economicas"
  | "atribucion_capital_mobiliario"
  | "atribucion_capital_inmobiliario"
  | "atribucion_actividades_economicas"
  | "atribucion_ganancias_patrimoniales"
  | "imputacion_aie_ute"
  | "ingresos_a_cuenta_art_92_8"
  | "ganancias_patrimoniales_y_premios"
  | "pagos_fraccionados_actividades"
  | "cuotas_irnr_cambio_residencia"
  | "retenciones_directiva_2003_48"

export interface PagoACuentaDeclarado {
  readonly clase: ClasePagoACuenta
  readonly importe: Decimal
  readonly origen: string
}

const CASILLA_POR_CLASE: Readonly<Record<ClasePagoACuenta, IdCasilla>> = {
  rendimientos_trabajo: "pagos_rendimientos_trabajo",
  capital_mobiliario: "pagos_capital_mobiliario",
  arrendamientos_inmuebles_urbanos: "pagos_arrendamientos_inmuebles_urbanos",
  actividades_economicas: "pagos_actividades_economicas",
  atribucion_capital_mobiliario: "pagos_atribucion_capital_mobiliario",
  atribucion_capital_inmobiliario: "pagos_atribucion_capital_inmobiliario",
  atribucion_actividades_economicas: "pagos_atribucion_actividades_economicas",
  atribucion_ganancias_patrimoniales:
    "pagos_atribucion_ganancias_patrimoniales",
  imputacion_aie_ute: "pagos_imputacion_aie_ute",
  ingresos_a_cuenta_art_92_8: "pagos_ingresos_a_cuenta_art_92_8",
  ganancias_patrimoniales_y_premios: "pagos_ganancias_patrimoniales_y_premios",
  pagos_fraccionados_actividades: "pagos_fraccionados_actividades",
  cuotas_irnr_cambio_residencia: "pagos_cuotas_irnr_cambio_residencia",
  retenciones_directiva_2003_48: "pagos_retenciones_directiva_2003_48",
}

const ES_ATRIBUCION: Readonly<Record<ClasePagoACuenta, boolean>> = {
  rendimientos_trabajo: false,
  capital_mobiliario: false,
  arrendamientos_inmuebles_urbanos: false,
  actividades_economicas: false,
  atribucion_capital_mobiliario: true,
  atribucion_capital_inmobiliario: true,
  atribucion_actividades_economicas: true,
  atribucion_ganancias_patrimoniales: true,
  imputacion_aie_ute: false,
  ingresos_a_cuenta_art_92_8: false,
  ganancias_patrimoniales_y_premios: false,
  pagos_fraccionados_actividades: false,
  cuotas_irnr_cambio_residencia: false,
  retenciones_directiva_2003_48: false,
}

export interface PagoACuentaEnCasilla {
  readonly casilla: IdCasilla
  readonly importe: Decimal
  readonly clases: ReadonlyArray<ClasePagoACuenta>
  /** Cada certificado o modelo que suma en la casilla, con su origen, en el orden declarado. */
  readonly pagos: ReadonlyArray<PagoACuentaDeclarado>
}

export interface PagosACuentaAceptados {
  readonly _tag: "PagosACuentaAceptados"
  readonly porCasilla: ReadonlyArray<PagoACuentaEnCasilla>
  readonly total: Decimal
}

/**
 * Hasta 2018 el modelo tiene una sola casilla de retenciones atribuidas por
 * entidades en régimen de atribución de rentas; desde 2019, una por clase.
 */
const casillaDeClase = (
  anio: AnioFiscal,
  clase: ClasePagoACuenta
): IdCasilla =>
  anio <= 2018 && ES_ATRIBUCION[clase]
    ? "pagos_atribucion_rentas"
    : CASILLA_POR_CLASE[clase]

export const aceptarPagosACuenta = Effect.fn(
  "CuotaDiferencial.aceptarPagosACuenta"
)(function* (anio: AnioFiscal, pagos: ReadonlyArray<PagoACuentaDeclarado>) {
  for (const pago of pagos) {
    yield* exigirImporteDeclarado(`pagosACuenta.${pago.clase}`, pago.importe)

    if (pago.origen.trim().length === 0) {
      return yield* Effect.fail(
        entradaInvalida(
          `pagosACuenta.${pago.clase}`,
          "Cada pago a cuenta debe identificar su origen (certificado, modelo 130/131...)."
        )
      )
    }
  }

  const porCasilla = pagos.reduce<ReadonlyArray<PagoACuentaEnCasilla>>(
    (acumulado, pago) => {
      const casilla = casillaDeClase(anio, pago.clase)
      const existente = acumulado.find((entrada) => entrada.casilla === casilla)

      return existente === undefined
        ? [
            ...acumulado,
            {
              casilla,
              importe: pago.importe,
              clases: [pago.clase],
              pagos: [pago],
            },
          ]
        : acumulado.map((entrada) =>
            entrada.casilla === casilla
              ? {
                  casilla,
                  importe: entrada.importe.plus(pago.importe),
                  clases: entrada.clases.includes(pago.clase)
                    ? entrada.clases
                    : [...entrada.clases, pago.clase],
                  pagos: [...entrada.pagos, pago],
                }
              : entrada
          )
    },
    []
  )

  return {
    _tag: "PagosACuentaAceptados",
    porCasilla,
    total: porCasilla.reduce(
      (total, entrada) => total.plus(entrada.importe),
      new Decimal(0)
    ),
  } satisfies PagosACuentaAceptados
})
