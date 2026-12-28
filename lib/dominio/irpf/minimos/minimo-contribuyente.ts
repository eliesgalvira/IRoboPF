import type Decimal from "decimal.js"
import { Match } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type { MinimosPersonalesFamiliaresIrpf } from "../comunidades/lectura-catalogo"

export const obtenerMinimoContribuyente = ({
  edad,
  minimos,
}: {
  readonly edad: number
  readonly minimos: MinimosPersonalesFamiliaresIrpf
}): Decimal => {
  const minimoBase = minimos.contribuyente.general
  const incrementoMayor65 = Match.value(edad).pipe(
    Match.when(
      (edad) => edad >= 65,
      () => minimos.contribuyente.adicionalMayor65
    ),
    Match.orElse(() => IMPORTE_CERO)
  )
  const incrementoMayor75 = Match.value(edad).pipe(
    Match.when(
      (edad) => edad > 75,
      () => minimos.contribuyente.adicionalMayor75
    ),
    Match.orElse(() => IMPORTE_CERO)
  )

  return minimoBase.plus(incrementoMayor65).plus(incrementoMayor75)
}
