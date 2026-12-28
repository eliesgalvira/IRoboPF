/**
 * Imputación de rentas inmobiliarias (art. 85 LIRPF y disp. adic. 55.ª).
 *
 * Inmuebles urbanos (o rústicos con construcciones no indispensables) no
 * afectos a actividades ni generadores de rendimientos del capital, excluida
 * la vivienda habitual y el suelo no edificado. La renta imputada integra la
 * renta general (art. 45 LIRPF).
 */
import Decimal from "decimal.js"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { diasDelAnio } from "./fechas"
import { sumarCentimos, type Centimos } from "./importes"
import {
  imputacionSinValorCatastral,
  porcentajeImputacionConValorCatastral,
  REFERENCIAS,
  type RevisionValorCatastral,
} from "./normativa"
import { construirPaso, type ParametroNormativo, type PasoTraza } from "./traza"

export type ValorBaseImputacion =
  | {
      readonly _tag: "ValorCatastral"
      readonly valorCatastralCentimos: Centimos
      readonly revision: RevisionValorCatastral
    }
  | {
      /** Sin valor catastral o sin notificar al titular a la fecha de devengo. */
      readonly _tag: "SinValorCatastral"
      readonly valorComprobadoCentimos: Centimos
      readonly precioAdquisicionCentimos: Centimos
    }

export interface InmuebleConImputacion {
  readonly id: string
  readonly valor: ValorBaseImputacion
  /** Días a disposición del titular en el período; por defecto, el año entero. */
  readonly diasComputables?: number
  /** Porcentaje de titularidad (0 a 100); por defecto, 100. */
  readonly porcentajeTitularidad?: number
}

export interface ImputacionCalculada {
  readonly id: string
  readonly porcentajeImputacion: string
  readonly baseImputacionCentimos: Centimos
  readonly imputacionCentimos: Centimos
}

const reglaImputacion = (
  anio: AnioFiscal,
  valor: ValorBaseImputacion
): {
  readonly parametro: ParametroNormativo<Decimal>
  readonly base: Decimal
} => {
  if (valor._tag === "ValorCatastral") {
    return {
      parametro: porcentajeImputacionConValorCatastral(anio, valor.revision),
      base: new Decimal(valor.valorCatastralCentimos),
    }
  }
  const parametro = imputacionSinValorCatastral(anio)
  const mayorValor = Math.max(
    valor.valorComprobadoCentimos,
    valor.precioAdquisicionCentimos
  )
  return {
    parametro: { ...parametro, valor: parametro.valor.porcentaje },
    base: new Decimal(mayorValor).mul(parametro.valor.fraccionBase),
  }
}

export const calcularImputacionInmueble = (
  anio: AnioFiscal,
  inmueble: InmuebleConImputacion
): { readonly imputacion: ImputacionCalculada; readonly paso: PasoTraza } => {
  const dias = inmueble.diasComputables ?? diasDelAnio(anio)
  const titularidad = new Decimal(inmueble.porcentajeTitularidad ?? 100).div(
    100
  )
  const regla = reglaImputacion(anio, inmueble.valor)

  const imputacion = regla.base
    .mul(regla.parametro.valor)
    .mul(dias)
    .div(diasDelAnio(anio))
    .mul(titularidad)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber()
  const baseImputacion = regla.base
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber()

  return {
    imputacion: {
      id: inmueble.id,
      porcentajeImputacion: regla.parametro.valor.toString(),
      baseImputacionCentimos: baseImputacion,
      imputacionCentimos: imputacion,
    },
    paso: construirPaso({
      anio,
      id: `imputacion-rentas.${inmueble.id}`,
      titulo: `Imputación de rentas inmobiliarias ${inmueble.id}`,
      formula: `renta imputada = base × ${regla.parametro.valor.mul(100).toString()} % × ${dias}/${diasDelAnio(anio)} días × ${titularidad.mul(100).toString()} % de titularidad`,
      importesCentimos: {
        baseImputacion,
        rentaImputada: imputacion,
      },
      parametros: [regla.parametro],
      referencias: [REFERENCIAS.rentaGeneral],
    }),
  }
}

export interface ImputacionRentasInmobiliariasCalculada {
  readonly imputaciones: ReadonlyArray<ImputacionCalculada>
  readonly totalCentimos: Centimos
  readonly pasos: ReadonlyArray<PasoTraza>
}

export const calcularImputacionRentasInmobiliarias = (
  anio: AnioFiscal,
  inmuebles: ReadonlyArray<InmuebleConImputacion>
): ImputacionRentasInmobiliariasCalculada => {
  const calculadas = inmuebles.map((inmueble) =>
    calcularImputacionInmueble(anio, inmueble)
  )

  return {
    imputaciones: calculadas.map(({ imputacion }) => imputacion),
    totalCentimos: sumarCentimos(
      calculadas.map(({ imputacion }) => imputacion.imputacionCentimos)
    ),
    pasos: calculadas.map(({ paso }) => paso),
  }
}
