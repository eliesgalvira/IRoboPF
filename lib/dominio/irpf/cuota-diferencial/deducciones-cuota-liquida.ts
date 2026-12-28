import Decimal from "decimal.js"
import { Effect } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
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
 * Deducciones de la cuota líquida total distintas de la doble imposición
 * internacional que llevan a la cuota resultante de la autoliquidación:
 * - art. 80 bis LIRPF (2012-2014), que el art. 79 de entonces resta antes de
 *   los pagos a cuenta;
 * - DA 61.ª LIRPF (2025-2026), que se resta tras la del art. 80;
 * - las de los arts. 91.10 y 92.4 LIRPF (transparencia fiscal internacional y
 *   derechos de imagen), que se declaran con su límite.
 */

const d = (valor: Decimal.Value) => new Decimal(valor)
const CERO = d(0)
const CIEN = d(100)

export interface EntradaDeduccionArt80Bis {
  readonly anio: AnioFiscal
  /** Base imponible general más la del ahorro. */
  readonly baseImponible: Decimal
  /** Rendimientos netos del trabajo y de actividades minorados por las reducciones de los arts. 20 y 32. */
  readonly rendimientosNetosReducidosTrabajoYActividades: Decimal
  readonly cuotaIntegraGeneralEstatal: Decimal
  readonly cuotaIntegraGeneralAutonomica: Decimal
  readonly baseLiquidableGeneral: Decimal
}

export interface DeduccionArt80Bis {
  readonly _tag: "DeduccionArt80Bis"
  readonly importeSegunBase: Decimal
  readonly tipoMedioEstatal: TipoExpresado
  readonly tipoMedioAutonomico: TipoExpresado
  readonly limite: Decimal
  readonly deduccion: ImporteLiquidado
  readonly procedencia: ProcedenciaPaso
}

const tipoMedio = (cuota: Decimal, base: Decimal) =>
  expresarTipoDosDecimales(base.gt(0) ? cuota.div(base).mul(CIEN) : CERO)

export const calcularDeduccionArt80Bis = Effect.fn(
  "CuotaDiferencial.deduccionArt80Bis"
)(function* (entrada: EntradaDeduccionArt80Bis) {
  if (entrada.anio < 2012 || entrada.anio > 2014) {
    return yield* Effect.fail(
      entradaInvalida(
        "anio",
        "La deducción del art. 80 bis LIRPF se suprimió con efectos de 1 de enero de 2015."
      )
    )
  }

  yield* exigirNoNegativo("baseImponible", entrada.baseImponible)
  yield* exigirNoNegativo(
    "rendimientosNetosReducidosTrabajoYActividades",
    entrada.rendimientosNetosReducidosTrabajoYActividades
  )
  yield* exigirNoNegativo(
    "cuotaIntegraGeneralEstatal",
    entrada.cuotaIntegraGeneralEstatal
  )
  yield* exigirNoNegativo(
    "cuotaIntegraGeneralAutonomica",
    entrada.cuotaIntegraGeneralAutonomica
  )
  yield* exigirNoNegativo(
    "baseLiquidableGeneral",
    entrada.baseLiquidableGeneral
  )

  const importeSegunBase = entrada.baseImponible.lte(8000)
    ? d(400)
    : entrada.baseImponible.lt(12000)
      ? d(400).minus(entrada.baseImponible.minus(8000).mul("0.1"))
      : CERO
  const tipoMedioEstatal = tipoMedio(
    entrada.cuotaIntegraGeneralEstatal,
    entrada.baseLiquidableGeneral
  )
  const tipoMedioAutonomico = tipoMedio(
    entrada.cuotaIntegraGeneralAutonomica,
    entrada.baseLiquidableGeneral
  )
  const limite = entrada.rendimientosNetosReducidosTrabajoYActividades
    .mul(tipoMedioEstatal.tipo.plus(tipoMedioAutonomico.tipo))
    .div(CIEN)

  return {
    _tag: "DeduccionArt80Bis",
    importeSegunBase,
    tipoMedioEstatal,
    tipoMedioAutonomico,
    limite,
    deduccion: liquidarHalfUp(Decimal.min(importeSegunBase, limite)),
    procedencia: procedencia([
      REFERENCIAS.lirpfArt80Bis,
      REFERENCIAS.lirpfArt79Hasta2014,
      comoPendiente(
        REFERENCIAS.lirpfArt80Bis,
        "Los tipos medios de los arts. 63.2 y 74.2 se truncan a dos decimales, como el resto de tipos expresados con dos decimales."
      ),
    ]),
  } satisfies DeduccionArt80Bis
})

interface ParametrosDa61 {
  readonly umbral: Decimal
  readonly inicioTramo: Decimal
  readonly importeMaximo: Decimal
}

const PARAMETROS_DA61: Readonly<Partial<Record<AnioFiscal, ParametrosDa61>>> = {
  2025: { umbral: d(18276), inicioTramo: d(16576), importeMaximo: d(340) },
  2026: {
    umbral: d("20048.45"),
    inicioTramo: d(17094),
    importeMaximo: d("590.89"),
  },
}

/** Ejercicios en los que rige la DA 61.ª con cuantías de este módulo. */
export const rigeDeduccionDa61 = (anio: AnioFiscal): boolean =>
  PARAMETROS_DA61[anio] !== undefined

export interface EntradaDeduccionDa61 {
  readonly anio: AnioFiscal
  readonly rendimientosIntegrosTrabajoRelacionLaboral: Decimal
  readonly rentasDistintasNoExentas: Decimal
  /** Rendimientos netos de esos trabajos computados para determinar la base liquidable general. */
  readonly rendimientosNetosTrabajoComputados: Decimal
  readonly baseLiquidableGeneral: Decimal
  /** Cuota íntegra general, estatal más autonómica. */
  readonly cuotaIntegraGeneral: Decimal
}

export interface DeduccionDa61 {
  readonly _tag: "DeduccionDa61"
  readonly importeSegunRendimientos: Decimal
  readonly limite: Decimal
  readonly deduccion: ImporteLiquidado
  readonly procedencia: ProcedenciaPaso
}

export const calcularDeduccionDa61 = Effect.fn(
  "CuotaDiferencial.deduccionDa61"
)(function* (entrada: EntradaDeduccionDa61) {
  const parametros = PARAMETROS_DA61[entrada.anio]

  if (parametros === undefined) {
    return yield* Effect.fail(
      entradaInvalida(
        "anio",
        "La DA 61.ª LIRPF rige desde el 1 de enero de 2025; sus cuantías de 2027 no son de este ámbito."
      )
    )
  }

  yield* exigirNoNegativo(
    "rendimientosIntegrosTrabajoRelacionLaboral",
    entrada.rendimientosIntegrosTrabajoRelacionLaboral
  )
  yield* exigirNoNegativo(
    "rentasDistintasNoExentas",
    entrada.rentasDistintasNoExentas
  )
  yield* exigirNoNegativo(
    "rendimientosNetosTrabajoComputados",
    entrada.rendimientosNetosTrabajoComputados
  )
  yield* exigirNoNegativo(
    "baseLiquidableGeneral",
    entrada.baseLiquidableGeneral
  )
  yield* exigirNoNegativo("cuotaIntegraGeneral", entrada.cuotaIntegraGeneral)

  const rit = entrada.rendimientosIntegrosTrabajoRelacionLaboral
  const importeSegunRendimientos =
    rit.gte(parametros.umbral) || entrada.rentasDistintasNoExentas.gt(6500)
      ? CERO
      : rit.lte(parametros.inicioTramo)
        ? parametros.importeMaximo
        : Decimal.max(
            CERO,
            parametros.importeMaximo.minus(
              rit.minus(parametros.inicioTramo).mul("0.2")
            )
          )
  const proporcion = entrada.baseLiquidableGeneral.gt(0)
    ? Decimal.min(
        1,
        entrada.rendimientosNetosTrabajoComputados.div(
          entrada.baseLiquidableGeneral
        )
      )
    : CERO
  const limite = entrada.cuotaIntegraGeneral.mul(proporcion)

  return {
    _tag: "DeduccionDa61",
    importeSegunRendimientos,
    limite,
    deduccion: liquidarHalfUp(Decimal.min(importeSegunRendimientos, limite)),
    procedencia: procedencia(
      [
        REFERENCIAS.lirpfDa61,
        comoPendiente(
          REFERENCIAS.lirpfDa61,
          "El límite toma la cuota íntegra general en proporción a los rendimientos netos sobre la base liquidable general; el Manual 2025 sólo ilustra el caso en que esos rendimientos son toda la base."
        ),
      ],
      [TESTIGOS.manualRenta2025]
    ),
  } satisfies DeduccionDa61
})

/** Deducción de los arts. 91.10 o 92.4 LIRPF: impuesto deducible con el límite de la cuota española por la renta imputada. */
export interface DeduccionImputacionDeclarada {
  readonly impuestoDeducible: Decimal
  readonly limiteCuotaIntegraRentaImputada: Decimal
}

export const calcularDeduccionImputacion = Effect.fn(
  "CuotaDiferencial.deduccionImputacion"
)(function* (campo: string, declarada: DeduccionImputacionDeclarada) {
  yield* exigirNoNegativo(
    `${campo}.impuestoDeducible`,
    declarada.impuestoDeducible
  )
  yield* exigirNoNegativo(
    `${campo}.limiteCuotaIntegraRentaImputada`,
    declarada.limiteCuotaIntegraRentaImputada
  )

  return liquidarHalfUp(
    Decimal.min(
      declarada.impuestoDeducible,
      declarada.limiteCuotaIntegraRentaImputada
    )
  )
})
