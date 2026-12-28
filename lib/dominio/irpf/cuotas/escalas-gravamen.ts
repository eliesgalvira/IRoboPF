import Decimal from "decimal.js"
import { Array as EffectArray, Match } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  obtenerTramosIrpfLegacy,
  type TramosIrpf,
} from "../../normativa/datos/irpf-estatal-2012-2026"

export interface TramoCuotaCalculado {
  readonly limiteInferior: Decimal
  readonly limiteSuperior: Decimal
  readonly baseAplicada: Decimal
  readonly tipo: Decimal
  /**
   * Cuota que la norma publica al superar el límite inferior menos la que
   * acumulan los tramos anteriores: cero salvo en un salto legal de la escala.
   */
  readonly salto: Decimal
  /** baseAplicada × tipo + salto. */
  readonly cuota: Decimal
}

export type TramoCuotaGeneralCalculado = TramoCuotaCalculado

export const calcularCuotaPorEscalaGeneral = ({
  anio,
  base,
}: {
  readonly anio: AnioFiscal
  readonly base: Decimal
}): Decimal =>
  EffectArray.reduce(
    calcularDesgloseCuotaPorEscala({
      base,
      tramos: obtenerTramosIrpfLegacy(anio),
    }),
    base.mul(0),
    (total, tramo) => total.plus(tramo.cuota)
  )

export const calcularDesgloseCuotaPorEscalaGeneral = ({
  anio,
  base,
}: {
  readonly anio: AnioFiscal
  readonly base: Decimal
}): ReadonlyArray<TramoCuotaGeneralCalculado> =>
  calcularDesgloseCuotaPorEscala({
    base,
    tramos: obtenerTramosIrpfLegacy(anio),
  })

export const calcularCuotaPorEscala = ({
  base,
  tramos,
}: {
  readonly base: Decimal
  readonly tramos: TramosIrpf
}): Decimal =>
  EffectArray.reduce(
    calcularDesgloseCuotaPorEscala({ base, tramos }),
    base.mul(0),
    (total, tramo) => total.plus(tramo.cuota)
  )

export const calcularDesgloseCuotaPorEscala = ({
  base,
  tramos,
}: {
  readonly base: Decimal
  readonly tramos: TramosIrpf
}): ReadonlyArray<TramoCuotaCalculado> =>
  Match.value(base).pipe(
    Match.when(
      (base) => base.lte(0),
      () => []
    ),
    Match.orElse(
      (base) =>
        EffectArray.reduce(
          tramos,
          {
            limiteAnterior: base.mul(0),
            cuotaAcumulada: base.mul(0),
            tramos: [] as ReadonlyArray<TramoCuotaGeneralCalculado>,
          },
          (estado, [limite, tipo, cuotaPublicada]) => {
            const baseRestante = Decimal.max(
              0,
              base.minus(estado.limiteAnterior)
            )
            const anchoTramo = limite.minus(estado.limiteAnterior)
            const importeEnTramo = Decimal.min(baseRestante, anchoTramo)
            // La cuota publicada rige solo si la base supera estrictamente
            // el límite anterior; en el límite queda la cuota acumulada.
            const salto =
              cuotaPublicada !== undefined && importeEnTramo.gt(0)
                ? cuotaPublicada.minus(estado.cuotaAcumulada)
                : base.mul(0)
            const tramo = {
              limiteInferior: estado.limiteAnterior,
              limiteSuperior: limite,
              baseAplicada: importeEnTramo,
              tipo,
              salto,
              cuota: importeEnTramo.mul(tipo).plus(salto),
            }

            return {
              limiteAnterior: limite,
              cuotaAcumulada: estado.cuotaAcumulada.plus(tramo.cuota),
              tramos: Match.value(importeEnTramo).pipe(
                Match.when(
                  (importeEnTramo) => importeEnTramo.gt(0),
                  () => [...estado.tramos, tramo]
                ),
                Match.orElse(() => estado.tramos)
              ),
            }
          }
        ).tramos
    )
  )
