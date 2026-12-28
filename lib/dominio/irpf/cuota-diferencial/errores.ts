import Decimal from "decimal.js"
import { Effect } from "effect"

import { tieneComoMucho2Decimales } from "./redondeo"

/** Entrada que el dominio rechaza: el llamador puede corregirla y reintentar. */
export interface EntradaCuotaDiferencialInvalida {
  readonly _tag: "EntradaCuotaDiferencialInvalida"
  readonly campo: string
  readonly motivo: string
}

/** Supuesto reconocido cuyas reglas este módulo todavía no implementa. */
export interface SupuestoCuotaDiferencialNoSoportado {
  readonly _tag: "SupuestoCuotaDiferencialNoSoportado"
  readonly supuesto: string
  readonly motivo: string
}

export type ErrorCuotaDiferencial =
  | EntradaCuotaDiferencialInvalida
  | SupuestoCuotaDiferencialNoSoportado

export const entradaInvalida = (
  campo: string,
  motivo: string
): EntradaCuotaDiferencialInvalida => ({
  _tag: "EntradaCuotaDiferencialInvalida",
  campo,
  motivo,
})

export const supuestoNoSoportado = (
  supuesto: string,
  motivo: string
): SupuestoCuotaDiferencialNoSoportado => ({
  _tag: "SupuestoCuotaDiferencialNoSoportado",
  supuesto,
  motivo,
})

export const exigirNoNegativo = (
  campo: string,
  valor: Decimal
): Effect.Effect<Decimal, EntradaCuotaDiferencialInvalida> =>
  valor.isNegative()
    ? Effect.fail(entradaInvalida(campo, "No puede ser negativo."))
    : Effect.succeed(valor)

/** Importe declarado (certificado, abono percibido): no negativo y en céntimos. */
export const exigirImporteDeclarado = (
  campo: string,
  valor: Decimal
): Effect.Effect<Decimal, EntradaCuotaDiferencialInvalida> =>
  valor.isNegative() || !tieneComoMucho2Decimales(valor)
    ? Effect.fail(
        entradaInvalida(
          campo,
          "Un importe declarado debe ser no negativo y estar expresado en céntimos."
        )
      )
    : Effect.succeed(valor)

export const exigirMeses = (
  campo: string,
  meses: ReadonlyArray<number>
): Effect.Effect<ReadonlyArray<number>, EntradaCuotaDiferencialInvalida> =>
  meses.every((mes) => Number.isInteger(mes) && mes >= 1 && mes <= 12) &&
  new Set(meses).size === meses.length
    ? Effect.succeed(meses)
    : Effect.fail(
        entradaInvalida(
          campo,
          "Los meses deben ser enteros de 1 a 12 sin repetir."
        )
      )

export const exigirEnteroPositivo = (
  campo: string,
  valor: number
): Effect.Effect<number, EntradaCuotaDiferencialInvalida> =>
  Number.isInteger(valor) && valor >= 1
    ? Effect.succeed(valor)
    : Effect.fail(
        entradaInvalida(campo, "Debe ser un entero mayor o igual que 1.")
      )
