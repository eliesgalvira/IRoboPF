import Decimal from "decimal.js"
import { Effect } from "effect"

import { entradaInvalida, exigirNoNegativo } from "./errores"
import {
  comoPendiente,
  procedencia,
  REFERENCIAS,
  TESTIGOS,
  type ProcedenciaPaso,
} from "./procedencia"
import {
  expresarTipoDosDecimales,
  liquidarHalfUp,
  type ImporteLiquidado,
  type TipoExpresado,
} from "./redondeo"

/**
 * Deducción por doble imposición internacional (art. 80 LIRPF), igual en
 * 2012-2026 en sus apartados 1 y 2: la menor entre el impuesto satisfecho en el
 * extranjero y el tipo medio efectivo aplicado a la parte de base liquidable
 * gravada fuera, distinguiendo rentas generales y del ahorro.
 *
 * Como el Manual de la AEAT, la cuota líquida total se reparte entre la parte
 * general y la del ahorro en proporción a sus cuotas íntegras; la parte del
 * ahorro compara por separado rendimientos y ganancias, la general no.
 */

export type NaturalezaRentaExtranjera =
  | "general"
  | "ahorro_rendimiento"
  | "ahorro_ganancia"

export interface RentaGravadaEnExtranjero {
  readonly naturaleza: NaturalezaRentaExtranjera
  readonly baseLiquidableGravadaEnExtranjero: Decimal
  readonly impuestoSatisfechoEnExtranjero: Decimal
}

export interface EntradaDobleImposicionInternacional {
  /** Suma de las cuotas líquidas estatal y autonómica (art. 79 LIRPF). */
  readonly cuotaLiquidaTotal: Decimal
  /** Cuotas íntegras general y del ahorro, estatal más autonómica. */
  readonly cuotaIntegraGeneral: Decimal
  readonly cuotaIntegraAhorro: Decimal
  readonly baseLiquidableGeneral: Decimal
  readonly baseLiquidableAhorro: Decimal
  readonly rentas: ReadonlyArray<RentaGravadaEnExtranjero>
}

export interface GrupoDobleImposicion {
  readonly naturaleza: NaturalezaRentaExtranjera
  readonly impuestoSatisfechoEnExtranjero: Decimal
  readonly baseLiquidableGravadaEnExtranjero: Decimal
  readonly tipoMedioEfectivo: Decimal
  readonly impuestoEspanol: Decimal
  readonly deduccion: Decimal
}

export interface DeduccionDobleImposicionInternacional {
  readonly _tag: "DeduccionDobleImposicionInternacional"
  readonly cuotaLiquidaGeneral: Decimal
  readonly cuotaLiquidaAhorro: Decimal
  readonly tipoMedioGeneral: TipoExpresado
  readonly tipoMedioAhorro: TipoExpresado
  readonly grupos: ReadonlyArray<GrupoDobleImposicion>
  readonly deduccion: ImporteLiquidado
  readonly procedencia: ProcedenciaPaso
}

const CERO = new Decimal(0)
const CIEN = new Decimal(100)
const NATURALEZAS: ReadonlyArray<NaturalezaRentaExtranjera> = [
  "general",
  "ahorro_rendimiento",
  "ahorro_ganancia",
]

/** Parte de base liquidable general gravada fuera (Manual AEAT): BLG × renta extranjera / componentes positivos de la BIG. */
export const parteBaseLiquidableGeneralEnExtranjero = ({
  baseLiquidableGeneral,
  componentesPositivosBaseImponibleGeneral,
  rentaObtenidaEnExtranjero,
}: {
  readonly baseLiquidableGeneral: Decimal
  readonly componentesPositivosBaseImponibleGeneral: Decimal
  readonly rentaObtenidaEnExtranjero: Decimal
}): Decimal =>
  componentesPositivosBaseImponibleGeneral.gt(0)
    ? baseLiquidableGeneral
        .mul(rentaObtenidaEnExtranjero)
        .div(componentesPositivosBaseImponibleGeneral)
    : CERO

const tipoMedio = (cuota: Decimal, base: Decimal): TipoExpresado =>
  expresarTipoDosDecimales(base.gt(0) ? cuota.div(base).mul(CIEN) : CERO)

export const calcularDeduccionDobleImposicionInternacional = Effect.fn(
  "CuotaDiferencial.dobleImposicionInternacional"
)(function* (entrada: EntradaDobleImposicionInternacional) {
  yield* exigirNoNegativo("cuotaLiquidaTotal", entrada.cuotaLiquidaTotal)
  yield* exigirNoNegativo("cuotaIntegraGeneral", entrada.cuotaIntegraGeneral)
  yield* exigirNoNegativo("cuotaIntegraAhorro", entrada.cuotaIntegraAhorro)
  yield* exigirNoNegativo(
    "baseLiquidableGeneral",
    entrada.baseLiquidableGeneral
  )
  yield* exigirNoNegativo("baseLiquidableAhorro", entrada.baseLiquidableAhorro)

  for (const renta of entrada.rentas) {
    yield* exigirNoNegativo(
      "rentas.baseLiquidableGravadaEnExtranjero",
      renta.baseLiquidableGravadaEnExtranjero
    )
    yield* exigirNoNegativo(
      "rentas.impuestoSatisfechoEnExtranjero",
      renta.impuestoSatisfechoEnExtranjero
    )
  }

  const sumaBase = (naturalezas: ReadonlyArray<NaturalezaRentaExtranjera>) =>
    entrada.rentas
      .filter(({ naturaleza }) => naturalezas.includes(naturaleza))
      .reduce(
        (total, renta) => total.plus(renta.baseLiquidableGravadaEnExtranjero),
        CERO
      )

  if (sumaBase(["general"]).gt(entrada.baseLiquidableGeneral)) {
    return yield* Effect.fail(
      entradaInvalida(
        "rentas",
        "La base gravada en el extranjero supera la base liquidable general."
      )
    )
  }

  if (
    sumaBase(["ahorro_rendimiento", "ahorro_ganancia"]).gt(
      entrada.baseLiquidableAhorro
    )
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "rentas",
        "La base gravada en el extranjero supera la base liquidable del ahorro."
      )
    )
  }

  const cuotaIntegraTotal = entrada.cuotaIntegraGeneral.plus(
    entrada.cuotaIntegraAhorro
  )
  const reparto = (cuotaIntegra: Decimal) =>
    cuotaIntegraTotal.gt(0)
      ? entrada.cuotaLiquidaTotal.mul(cuotaIntegra).div(cuotaIntegraTotal)
      : CERO
  const cuotaLiquidaGeneral = reparto(entrada.cuotaIntegraGeneral)
  const cuotaLiquidaAhorro = reparto(entrada.cuotaIntegraAhorro)
  const tipoMedioGeneral = tipoMedio(
    cuotaLiquidaGeneral,
    entrada.baseLiquidableGeneral
  )
  const tipoMedioAhorro = tipoMedio(
    cuotaLiquidaAhorro,
    entrada.baseLiquidableAhorro
  )

  const grupos = NATURALEZAS.flatMap(
    (naturaleza): ReadonlyArray<GrupoDobleImposicion> => {
      const rentas = entrada.rentas.filter(
        (renta) => renta.naturaleza === naturaleza
      )

      if (rentas.length === 0) {
        return []
      }

      const impuesto = rentas.reduce(
        (total, renta) => total.plus(renta.impuestoSatisfechoEnExtranjero),
        CERO
      )
      const base = sumaBase([naturaleza])
      const tipo =
        naturaleza === "general" ? tipoMedioGeneral.tipo : tipoMedioAhorro.tipo
      const impuestoEspanol = base.mul(tipo).div(CIEN)

      return [
        {
          naturaleza,
          impuestoSatisfechoEnExtranjero: impuesto,
          baseLiquidableGravadaEnExtranjero: base,
          tipoMedioEfectivo: tipo,
          impuestoEspanol,
          deduccion: Decimal.min(impuesto, impuestoEspanol),
        },
      ]
    }
  )

  return {
    _tag: "DeduccionDobleImposicionInternacional",
    cuotaLiquidaGeneral,
    cuotaLiquidaAhorro,
    tipoMedioGeneral,
    tipoMedioAhorro,
    grupos,
    deduccion: liquidarHalfUp(
      grupos.reduce((total, grupo) => total.plus(grupo.deduccion), CERO)
    ),
    procedencia: procedencia(
      [
        REFERENCIAS.lirpfArt80,
        comoPendiente(
          REFERENCIAS.lirpfArt80,
          "Reparto de la cuota líquida en proporción a las cuotas íntegras, comparación separada de rendimientos y ganancias del ahorro y tipo medio truncado a dos decimales: criterio del Manual AEAT 2025, no escrito en la ley."
        ),
      ],
      [TESTIGOS.manualRenta2025]
    ),
  } satisfies DeduccionDobleImposicionInternacional
})
