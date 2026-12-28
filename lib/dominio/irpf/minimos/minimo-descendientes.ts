import type Decimal from "decimal.js"
import { Array as EffectArray, Match } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type { FamiliarFiscal } from "../caso-fiscal-anual"
import type { MinimosPersonalesFamiliaresIrpf } from "../comunidades/lectura-catalogo"
import type { PeriodoCivil } from "../cuota-general/anualidades-alimentos"

/**
 * Descendiente con derecho potencial al mínimo que opcionalmente declara los
 * períodos efectivos de convivencia en custodia compartida (STS 1054/2026) y
 * el número de titulares con igual derecho (art. 61.1.ª).
 */
export interface DescendienteConConvivencia extends FamiliarFiscal {
  readonly titulares?: number
  readonly periodosConvivencia?: ReadonlyArray<PeriodoCivil>
}

const minimoPorOrden = (
  indice: number,
  minimos: MinimosPersonalesFamiliaresIrpf
): Decimal =>
  Match.value(indice).pipe(
    Match.when(0, () => minimos.descendientes.primero),
    Match.when(1, () => minimos.descendientes.segundo),
    Match.when(2, () => minimos.descendientes.tercero),
    Match.orElse(() => minimos.descendientes.cuartoYSiguientes)
  )

export const obtenerMinimoDescendientes = (
  descendientes: ReadonlyArray<DescendienteConConvivencia>,
  minimos: MinimosPersonalesFamiliaresIrpf
): Decimal =>
  EffectArray.reduce(
    descendientes
      .filter(
        (d) =>
          d.periodosConvivencia === undefined ||
          d.periodosConvivencia.length > 0
      )
      .toSorted((a, b) => b.edad - a.edad),
    IMPORTE_CERO,
    (total, descendiente, indice) => {
      const titulares = descendiente.titulares ?? 1
      const incrementoMenorTres =
        descendiente.edad < 3
          ? minimos.descendientes.adicionalMenorTres
          : IMPORTE_CERO

      return total.plus(
        minimoPorOrden(indice, minimos)
          .plus(incrementoMenorTres)
          .div(titulares)
      )
    }
  )
