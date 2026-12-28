// Parámetro normativo con su vigencia adjudicada y la lectura de cada cifra
// en su evidencia. Solo una `EvidenciaBoe` (verificada) puede aportar
// cifras: por construcción, ningún importe procede de un fundamento
// pendiente.
import Decimal from "decimal.js"
import { Option } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { EvidenciaId } from "./evidencia"

export interface Lectura {
  readonly evidencia: EvidenciaId
  // Cifra tal como aparece en el literal («2.000», «0,405», «19.747,5»).
  readonly cifra: string
  // En una fila de tabla, índice de la celda (desde 0); `null` en prosa.
  readonly celda: number | null
}

export type Unidad =
  | "euros"
  | "euros-mes"
  | "porcentaje"
  | "coeficiente"
  | "anios"

export interface ParametroNormativo {
  readonly id: string
  readonly unidad: Unidad
  // Decimal canónico. Un porcentaje se guarda en puntos («7», no «0.07»).
  readonly valor: string
  readonly desde: AnioFiscal
  readonly hasta: AnioFiscal
  // «suma»: el valor es la suma de las lecturas (p. ej. 5 % + 5 puntos).
  readonly operacion: "lectura" | "suma"
  readonly lecturas: readonly [Lectura, ...ReadonlyArray<Lectura>]
  // `hasta` es un ejercicio aún no devengado en la fecha de corte documental.
  readonly provisional: boolean
  // Por qué la vigencia abarca esos ejercicios (efectos, disposición final).
  readonly fundamentoVigencia: string
}

// Ejercicios en los que la norma no fija el parámetro (p. ej. un límite que
// aún no existía). Solo ahí la ausencia es legal; en cualquier otro
// ejercicio sin tramo, el cálculo queda `Incompleto`.
export interface AusenciaLegal {
  readonly desde: AnioFiscal
  readonly hasta: AnioFiscal
  readonly motivo: string
}

export interface SerieParametro {
  readonly id: string
  readonly descripcion: string
  readonly tramos: ReadonlyArray<ParametroNormativo>
  readonly ausenciaLegal?: AusenciaLegal
}

export const ausenteLegalmenteEn = (
  serie: SerieParametro,
  ejercicio: AnioFiscal
): boolean =>
  serie.ausenciaLegal !== undefined &&
  serie.ausenciaLegal.desde <= ejercicio &&
  ejercicio <= serie.ausenciaLegal.hasta

export const buscarParametro = (
  serie: SerieParametro,
  ejercicio: AnioFiscal
): Option.Option<ParametroNormativo> =>
  Option.fromNullishOr(
    serie.tramos.find(
      (parametro) =>
        parametro.desde <= ejercicio && ejercicio <= parametro.hasta
    )
  )

export const valorDecimal = (parametro: ParametroNormativo): Decimal =>
  new Decimal(parametro.valor)

// Fracción para operar: 7 (puntos) → 0,07.
export const comoFraccion = (parametro: ParametroNormativo): Decimal =>
  parametro.unidad === "porcentaje"
    ? valorDecimal(parametro).div(100)
    : valorDecimal(parametro)

export const evidenciasDe = (
  parametro: ParametroNormativo
): ReadonlyArray<EvidenciaId> =>
  parametro.lecturas.map((lectura) => lectura.evidencia)
