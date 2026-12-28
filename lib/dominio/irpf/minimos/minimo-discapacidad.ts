import type Decimal from "decimal.js"
import { Array as EffectArray, Match } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type {
  DiscapacidadFiscal,
  FamiliarFiscal,
  SituacionFamiliarIndividual,
} from "../caso-fiscal-anual"
import type {
  MinimoDiscapacidadIrpf,
  MinimosPersonalesFamiliaresIrpf,
} from "../comunidades/lectura-catalogo"

const obtenerMinimoPorDiscapacidad = (
  discapacidad: DiscapacidadFiscal,
  minimos: MinimoDiscapacidadIrpf
): Decimal =>
  Match.valueTags(discapacidad, {
    SinDiscapacidad: () => IMPORTE_CERO,
    Discapacidad33a64: ({ necesitaAyudaOMovilidadReducida }) =>
      necesitaAyudaOMovilidadReducida
        ? minimos.grado33Hasta65.plus(minimos.gastosAsistencia)
        : minimos.grado33Hasta65,
    Discapacidad65OMas: () =>
      minimos.grado65OMas.plus(minimos.gastosAsistencia),
  })

export const obtenerMinimoDiscapacidadContribuyente = (
  situacionFamiliar: SituacionFamiliarIndividual,
  minimos: MinimosPersonalesFamiliaresIrpf
): Decimal =>
  obtenerMinimoPorDiscapacidad(
    situacionFamiliar.discapacidad,
    minimos.discapacidad.contribuyente
  )

export const obtenerMinimoDiscapacidadFamiliares = (
  familiares: ReadonlyArray<FamiliarFiscal>,
  minimos: MinimosPersonalesFamiliaresIrpf
): Decimal =>
  EffectArray.reduce(familiares, IMPORTE_CERO, (total, familiar) =>
    total.plus(
      obtenerMinimoPorDiscapacidad(
        familiar.discapacidad,
        minimos.discapacidad.descendiente
      )
    )
  )

export const obtenerMinimoDiscapacidadAscendientes = (
  ascendientes: ReadonlyArray<FamiliarFiscal>,
  minimos: MinimosPersonalesFamiliaresIrpf
): Decimal =>
  EffectArray.reduce(ascendientes, IMPORTE_CERO, (total, ascendiente) =>
    total.plus(
      obtenerMinimoPorDiscapacidad(
        ascendiente.discapacidad,
        minimos.discapacidad.ascendiente
      )
    )
  )
