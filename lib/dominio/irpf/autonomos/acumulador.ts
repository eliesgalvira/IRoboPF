// Acumulador de la traza de un cálculo: registra pasos, causas de
// incompletitud y supuestos fuera de alcance, y cierra en un `Resultado`.
// Cada cálculo crea el suyo; nada se comparte entre llamadas.
//
// Invariante: un tramo del cálculo solo devuelve `Option.none()` a través de
// `falta`, `parametro` o `incorporar`, que registran la causa a la vez.
import Decimal from "decimal.js"
import { Option } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { EvidenciaId } from "./evidencia"
import {
  ausenteLegalmenteEn,
  buscarParametro,
  evidenciasDe,
  type ParametroNormativo,
  type SerieParametro,
} from "./parametro"
import { esVerificada } from "./registro"
import {
  calculado,
  estadoDeFundamentos,
  fueraDeAlcance,
  incompleto,
  type CausaIncompleto,
  type Paso,
  type Resultado,
} from "./traza"

export interface Respaldo {
  readonly parametros?: ReadonlyArray<ParametroNormativo>
  readonly fundamentos?: ReadonlyArray<EvidenciaId>
}

export const esProvisionalEn = (
  parametro: ParametroNormativo,
  ejercicio: AnioFiscal
): boolean => parametro.provisional && parametro.hasta === ejercicio

export const crearPaso = (
  ejercicio: AnioFiscal,
  id: string,
  concepto: string,
  formula: string,
  resultado: Decimal,
  respaldo: Respaldo
): Paso => {
  const parametros = respaldo.parametros ?? []
  const fundamentos = [
    ...new Set([
      ...parametros.flatMap(evidenciasDe),
      ...(respaldo.fundamentos ?? []),
    ]),
  ]
  return {
    id,
    concepto,
    formula,
    resultado,
    fundamentos,
    estado: estadoDeFundamentos(fundamentos, esVerificada),
    provisional: parametros.some((parametro) =>
      esProvisionalEn(parametro, ejercicio)
    ),
  }
}

export interface Acumulador {
  readonly ejercicio: AnioFiscal
  readonly paso: (
    id: string,
    concepto: string,
    formula: string,
    resultado: Decimal,
    respaldo: Respaldo
  ) => Decimal
  readonly falta: <A>(causa: CausaIncompleto) => Option.Option<A>
  readonly parametro: (
    serie: SerieParametro
  ) => Option.Option<ParametroNormativo>
  // `some(none)`: el ejercicio está en la ausencia legal declarada por la
  // serie. `none`: laguna (causa registrada). Nunca confunde una con otra.
  readonly parametroOpcional: (
    serie: SerieParametro
  ) => Option.Option<Option.Option<ParametroNormativo>>
  readonly incorporar: <A>(
    prefijo: string,
    resultado: Resultado<A>
  ) => Option.Option<A>
  readonly hayFaltas: () => boolean
  readonly cerrar: <A>(valor: Option.Option<A>) => Resultado<A>
}

export const crearAcumulador = (ejercicio: AnioFiscal): Acumulador => {
  const pasos: Array<Paso> = []
  const causas: Array<CausaIncompleto> = []
  const fuera: Array<string> = []

  const falta = <A>(causa: CausaIncompleto): Option.Option<A> => {
    causas.push(causa)
    return Option.none()
  }

  const parametro = (
    serie: SerieParametro
  ): Option.Option<ParametroNormativo> =>
    Option.match(buscarParametro(serie, ejercicio), {
      onNone: () =>
        falta<ParametroNormativo>({
          concepto: serie.descripcion,
          motivo: `Sin parámetro verificado para el ejercicio ${ejercicio}.`,
          fundamentos: [],
        }),
      onSome: Option.some,
    })

  return {
    ejercicio,
    paso: (id, concepto, formula, resultado, respaldo) => {
      pasos.push(
        crearPaso(ejercicio, id, concepto, formula, resultado, respaldo)
      )
      return resultado
    },
    falta,
    parametro,
    parametroOpcional: (serie) =>
      ausenteLegalmenteEn(serie, ejercicio) &&
      Option.isNone(buscarParametro(serie, ejercicio))
        ? Option.some(Option.none())
        : Option.map(parametro(serie), Option.some),
    incorporar: (prefijo, resultado) => {
      switch (resultado._tag) {
        case "Calculado":
          pasos.push(
            ...resultado.pasos.map((paso) => ({
              ...paso,
              id: `${prefijo}.${paso.id}`,
            }))
          )
          return Option.some(resultado.valor)
        case "Incompleto":
          pasos.push(
            ...resultado.pasos.map((paso) => ({
              ...paso,
              id: `${prefijo}.${paso.id}`,
            }))
          )
          causas.push(
            ...resultado.causas.map((causa) => ({
              ...causa,
              concepto: `${prefijo}: ${causa.concepto}`,
            }))
          )
          return Option.none()
        case "FueraDeAlcance":
          fuera.push(`${prefijo}: ${resultado.motivo}`)
          return Option.none()
      }
    },
    hayFaltas: () => causas.length > 0 || fuera.length > 0,
    cerrar: <A>(valor: Option.Option<A>): Resultado<A> => {
      if (fuera.length > 0) return fueraDeAlcance(fuera.join(" "))
      const [primera, ...resto] = causas
      if (primera !== undefined) return incompleto([primera, ...resto], pasos)
      return Option.match(valor, {
        onNone: () => {
          throw new Error(
            "Invariante de la traza: valor ausente sin causa registrada."
          )
        },
        onSome: (calculo) => calculado(calculo, pasos),
      })
    },
  }
}

export const suma = (importes: ReadonlyArray<Decimal>): Decimal =>
  importes.reduce((total, importe) => total.plus(importe), IMPORTE_CERO)

export const minimo = (a: Decimal, b: Decimal): Decimal => Decimal.min(a, b)

export const maximo = (a: Decimal, b: Decimal): Decimal => Decimal.max(a, b)

// Formato estable para fórmulas de la traza.
export const fmt = (importe: Decimal): string => importe.toString()
