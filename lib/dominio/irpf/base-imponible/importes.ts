import Decimal from "decimal.js"

import { redondearHalfUp } from "../../dinero/redondeo"

/**
 * Los importes del módulo son céntimos enteros. Toda multiplicación por un
 * porcentaje o fracción se redondea half-up al céntimo en el propio paso, que
 * es la frontera de redondeo declarada en la traza.
 */
export type Centimos = number

export const aplicarFactor = (
  importe: Centimos,
  factor: Decimal.Value
): Centimos => redondearHalfUp(new Decimal(importe).mul(factor), 0).toNumber()

export const aplicarFraccion = (
  importe: Centimos,
  numerador: number,
  denominador: number
): Centimos =>
  redondearHalfUp(
    new Decimal(importe).mul(numerador).div(denominador),
    0
  ).toNumber()

export const parteNoNegativa = (importe: Centimos): Centimos =>
  Math.max(0, importe)

export const sumarCentimos = (importes: ReadonlyArray<Centimos>): Centimos =>
  importes.reduce((total, importe) => total + importe, 0)
