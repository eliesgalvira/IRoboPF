import Decimal from "decimal.js"

import { redondearHalfUp, truncarDecimal } from "../../dinero/redondeo"

/**
 * Política de redondeo del bloque de cuota diferencial.
 *
 * - Una casilla `liquidada_half_up` nace de un cálculo exacto y se redondea al
 *   céntimo, la mitad hacia arriba (Ley 46/1998, art. 11.Uno, por analogía).
 * - Una casilla `operacion_sobre_casillas` suma o resta casillas ya liquidadas,
 *   como hacen las fórmulas impresas del Modelo 100; no se vuelve a redondear.
 * - Una casilla `importe_declarado` es un dato de entrada en céntimos
 *   (certificados de retenciones, abonos anticipados percibidos).
 *
 * Un empate a medio céntimo es el único caso en que half-up, half-even y
 * truncar divergen al céntimo; se marca para que la diferencia sea visible.
 */
export type PoliticaRedondeoCasilla =
  | "liquidada_half_up"
  | "operacion_sobre_casillas"
  | "importe_declarado"

export interface ImporteLiquidado {
  readonly exacto: Decimal
  readonly liquidado: Decimal
  readonly empateMedioCentimo: boolean
}

const CIEN = new Decimal(100)
const MEDIO = new Decimal("0.5")

export const esEmpateMedioCentimo = (valor: Decimal): boolean =>
  valor.mul(CIEN).abs().mod(1).eq(MEDIO)

export const liquidarHalfUp = (exacto: Decimal): ImporteLiquidado => ({
  exacto,
  liquidado: redondearHalfUp(exacto, 2),
  empateMedioCentimo: esEmpateMedioCentimo(exacto),
})

/** Un importe que ya está en céntimos no se redondea: se conserva tal cual. */
export const tieneComoMucho2Decimales = (valor: Decimal): boolean =>
  valor.decimalPlaces() <= 2

/**
 * Expresión de un tipo «con dos decimales» (arts. 80.2 y 63.2 LIRPF, art. 86.1
 * RIRPF). El BOE no dice si se redondea o se trunca. El algoritmo de retenciones
 * de la AEAT trunca y el ejemplo de doble imposición del Manual 2025 también
 * (17,10 % donde el redondeo daría 17,11 %). Se trunca y se conserva el valor
 * redondeado para mostrar cuándo la elección cambia el resultado.
 */
export interface TipoExpresado {
  readonly exacto: Decimal
  readonly tipo: Decimal
  readonly redondeadoHalfUp: Decimal
  readonly expresionCambiaResultado: boolean
}

export const expresarTipoDosDecimales = (exacto: Decimal): TipoExpresado => {
  const tipo = truncarDecimal(exacto, 2)
  const redondeadoHalfUp = redondearHalfUp(exacto, 2)

  return {
    exacto,
    tipo,
    redondeadoHalfUp,
    expresionCambiaResultado: !tipo.eq(redondeadoHalfUp),
  }
}

/**
 * Tipo previo entero de 2012-2014 (art. 86.1 RIRPF): por defecto si el primer
 * decimal es inferior a cinco y por exceso si es igual o superior.
 */
export const redondearTipoPrevioEntero = (exacto: Decimal): Decimal =>
  truncarDecimal(exacto, 1).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
