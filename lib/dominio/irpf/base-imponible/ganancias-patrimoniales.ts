/**
 * Clasificación de las ganancias y pérdidas patrimoniales entre renta
 * general y renta del ahorro (arts. 45 y 46 LIRPF). Las cuantías llegan ya
 * determinadas (arts. 33 a 39, exenciones incluidas); aquí se integran.
 *
 * - 2012: las derivadas de transmisiones, al ahorro.
 * - 2013-2014: al ahorro solo las transmisiones de elementos adquiridos con
 *   más de un año de antelación (plazo civil del art. 5.1 CC); el resto, a
 *   la general.
 * - Desde 2015: todas las derivadas de transmisiones, al ahorro.
 * - Siempre: las no derivadas de transmisiones, a la general.
 */
import { Result } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { BaseImponibleNoSoportada } from "./errores"
import { esFechaCivil, vencimientoPlazoEnAnios } from "./fechas"
import { sumarCentimos, type Centimos } from "./importes"
import { REFERENCIAS, reglaIntegracionTransmisiones } from "./normativa"
import { construirPaso, type PasoTraza, type ReferenciaBoe } from "./traza"

/** Cuantificación de la ganancia o pérdida desde la operación (arts. 34 a 37 LIRPF). */
export interface OperacionTransmision {
  readonly valorTransmisionCentimos: Centimos
  readonly gastosTransmisionCentimos?: Centimos
  readonly valorAdquisicionCentimos: Centimos
  readonly gastosMejorasCentimos?: Centimos
  /** Amortizaciones fiscalmente deducibles (art. 40 RIRPF): minoran el valor de adquisición. */
  readonly amortizacionesMinimasCentimos?: Centimos
}

/** Exenciones legales aplicables sobre ganancias patrimoniales positivas. */
export type ExencionGananciaPatrimonial =
  | {
      /** Art. 33.4.b) LIRPF: vivienda habitual transmitida por mayor de 65 años o gran dependencia. */
      readonly _tag: "ViviendaHabitualMayor65OGranDependencia"
    }
  | {
      /** Art. 38.1 LIRPF y art. 41 RIRPF: reinversión en vivienda habitual. */
      readonly _tag: "ReinversionViviendaHabitual"
      readonly valorTransmisionNetoCentimos: Centimos
      readonly prestamoPendienteCanceladoCentimos?: Centimos
      readonly importeReinvertidoCentimos: Centimos
    }
  | {
      /** Art. 38.3 LIRPF y art. 42 RIRPF (desde 2015): reinversión en renta vitalicia por mayor de 65 años (límite 240.000 €). */
      readonly _tag: "ReinversionRentaVitaliciaMayor65"
      readonly valorTransmisionNetoCentimos: Centimos
      readonly importeReinvertidoCentimos: Centimos
      /** Importes ya acogidos a esta exención en ejercicios anteriores (restan del límite global de 240.000 €). */
      readonly reinvertidoPrevioCentimos?: Centimos
    }

/** Regla antiaplicación de pérdidas por recompra de valores homogéneos (art. 33.5.f y g LIRPF). */
export interface RecompraValoresHomogeneos {
  readonly bloqueada: true
  /** Fracción de los valores transmitidos recomprados dentro del plazo (por defecto 1/1). */
  readonly proporcion?: {
    readonly numerador: number
    readonly denominador: number
  }
}

export type OrigenAlteracionPatrimonial =
  | {
      readonly _tag: "Transmision"
      /** Necesaria en 2013 y 2014 (fecha de adquisición del elemento o de la mejora). */
      readonly fechaAdquisicion?: string
      readonly fechaTransmision?: string
      /** En 2013 y 2014, si consta la tenencia superior al año sin fechas exactas. */
      readonly adquiridoConMasDeUnAnio?: boolean
    }
  | { readonly _tag: "NoTransmision" }

export interface AlteracionPatrimonial {
  readonly id: string
  /** Ganancia (positiva) o pérdida (negativa) ya cuantificada (o 0 si se calcula desde `operacion`). */
  readonly importeCentimos: Centimos
  /** Si se aporta, calcula la ganancia/pérdida desde los importes de transmisión y adquisición (arts. 34–37). */
  readonly operacion?: OperacionTransmision
  readonly exencion?: ExencionGananciaPatrimonial
  readonly recompraValoresHomogeneos?: RecompraValoresHomogeneos
  readonly origen: OrigenAlteracionPatrimonial
}

export type RentaDeIntegracion = "general" | "ahorro"

export interface AlteracionClasificada {
  readonly id: string
  readonly importeBrutoCentimos: Centimos
  readonly exentoCentimos: Centimos
  readonly perdidaDiferidaPorRecompraCentimos: Centimos
  readonly importeCentimos: Centimos
  readonly renta: RentaDeIntegracion
  readonly derivaDeTransmision: boolean
}

export interface GananciasPatrimonialesClasificadas {
  readonly alteraciones: ReadonlyArray<AlteracionClasificada>
  readonly saldoGeneralCentimos: Centimos
  /** Parte del saldo general procedente de transmisiones (solo 2013-2014). */
  readonly saldoGeneralDeTransmisionesCentimos: Centimos
  readonly saldoAhorroCentimos: Centimos
  readonly totalExentoCentimos: Centimos
  readonly totalPerdidaDiferidaPorRecompraCentimos: Centimos
  readonly pasos: ReadonlyArray<PasoTraza>
}

const PRECEPTO_FECHAS = "art. 46.b) LIRPF y art. 5.1 Código Civil"
const LIMITE_RENTA_VITALICIA_CENTIMOS = 24_000_000n

const redondearDivisionMitadArriba = (
  numerador: bigint,
  denominador: bigint
): bigint => (numerador * 2n + denominador) / (2n * denominador)

const cuantificarAlteracion = (
  anio: AnioFiscal,
  alteracion: AlteracionPatrimonial,
  consumidoRentaVitaliciaEjercicioCentimos: bigint
): Result.Result<
  {
    readonly bruto: Centimos
    readonly exento: Centimos
    readonly diferidaRecompra: Centimos
    readonly computable: Centimos
    readonly baseExencionRentaVitaliciaConsumida: bigint
    readonly referenciasExtra: ReadonlyArray<ReferenciaBoe>
  },
  BaseImponibleNoSoportada
> => {
  const referenciasExtra: Array<ReferenciaBoe> = []
  let brutoBig: bigint
  if (alteracion.operacion !== undefined) {
    const op = alteracion.operacion
    const vtNeto =
      BigInt(op.valorTransmisionCentimos) -
      BigInt(op.gastosTransmisionCentimos ?? 0)
    const vaNeto =
      BigInt(op.valorAdquisicionCentimos) +
      BigInt(op.gastosMejorasCentimos ?? 0) -
      BigInt(op.amortizacionesMinimasCentimos ?? 0)
    brutoBig = vtNeto - vaNeto
    referenciasExtra.push(REFERENCIAS.cuantificacionGanancias)
  } else {
    brutoBig = BigInt(alteracion.importeCentimos)
  }

  let exentoBig = 0n
  let baseExencionRentaVitaliciaConsumida = 0n
  if (alteracion.exencion !== undefined && brutoBig > 0n) {
    const ex = alteracion.exencion
    if (ex._tag === "ViviendaHabitualMayor65OGranDependencia") {
      exentoBig = brutoBig
      referenciasExtra.push(REFERENCIAS.exencionViviendaMayor65)
    } else if (ex._tag === "ReinversionViviendaHabitual") {
      const netoAReinvertir =
        BigInt(ex.valorTransmisionNetoCentimos) -
        BigInt(ex.prestamoPendienteCanceladoCentimos ?? 0)
      if (netoAReinvertir <= 0n) {
        return Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Alteración ${alteracion.id}: el importe neto a reinvertir debe ser positivo.`,
            precepto: "art. 38.1 LIRPF y art. 41 RIRPF",
          })
        )
      }
      const reinvertido = BigInt(Math.max(0, ex.importeReinvertidoCentimos))
      exentoBig =
        reinvertido >= netoAReinvertir
          ? brutoBig
          : redondearDivisionMitadArriba(brutoBig * reinvertido, netoAReinvertir)
      referenciasExtra.push(REFERENCIAS.reinversionViviendaHabitual)
    } else {
      if (anio < 2015) {
        return Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Alteración ${alteracion.id}: la exención por reinversión en renta vitalicia (art. 38.3 LIRPF) rige desde el 1 de enero de 2015 (Ley 26/2014).`,
            precepto: "art. 38.3 LIRPF",
          })
        )
      }
      const vtNeto = BigInt(ex.valorTransmisionNetoCentimos)
      if (vtNeto <= 0n) {
        return Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Alteración ${alteracion.id}: el valor de transmisión neto debe ser positivo para calcular la exención del art. 38.3.`,
            precepto: "art. 38.3 LIRPF y art. 42 RIRPF",
          })
        )
      }
      const previoEjerciciosAnteriores = BigInt(
        Math.max(0, ex.reinvertidoPrevioCentimos ?? 0)
      )
      const consumidoTotalPrevio =
        previoEjerciciosAnteriores + consumidoRentaVitaliciaEjercicioCentimos
      const margenDisponible =
        LIMITE_RENTA_VITALICIA_CENTIMOS > consumidoTotalPrevio
          ? LIMITE_RENTA_VITALICIA_CENTIMOS - consumidoTotalPrevio
          : 0n
      const reinvertido = BigInt(Math.max(0, ex.importeReinvertidoCentimos))
      const baseExencion =
        reinvertido < margenDisponible
          ? reinvertido < vtNeto
            ? reinvertido
            : vtNeto
          : margenDisponible < vtNeto
            ? margenDisponible
            : vtNeto
      baseExencionRentaVitaliciaConsumida = baseExencion
      exentoBig =
        baseExencion >= vtNeto
          ? brutoBig
          : redondearDivisionMitadArriba(brutoBig * baseExencion, vtNeto)
      referenciasExtra.push(REFERENCIAS.reinversionRentaVitalicia)
    }
  }

  let computableBig = brutoBig - exentoBig
  let diferidaBig = 0n
  if (
    alteracion.recompraValoresHomogeneos !== undefined &&
    computableBig < 0n
  ) {
    const perdidaAbs = -computableBig
    const prop = alteracion.recompraValoresHomogeneos.proporcion
    if (prop === undefined) {
      diferidaBig = perdidaAbs
    } else {
      if (prop.denominador <= 0 || prop.numerador < 0 || prop.numerador > prop.denominador) {
        return Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Alteración ${alteracion.id}: proporción de recompra inválida (${prop.numerador}/${prop.denominador}).`,
            precepto: "art. 33.5.f) y g) LIRPF",
          })
        )
      }
      diferidaBig = redondearDivisionMitadArriba(
        perdidaAbs * BigInt(prop.numerador),
        BigInt(prop.denominador)
      )
    }
    computableBig = -(perdidaAbs - diferidaBig)
    referenciasExtra.push(REFERENCIAS.recompraValoresHomogeneos)
  }

  return Result.succeed({
    bruto: Number(brutoBig),
    exento: Number(exentoBig),
    diferidaRecompra: Number(diferidaBig),
    computable: Number(computableBig),
    baseExencionRentaVitaliciaConsumida,
    referenciasExtra,
  })
}

/**
 * Las fechas que se aportan han de ser fechas civiles y la adquisición no
 * puede ser posterior a la transmisión; si no, el plazo del art. 46.b) no es
 * computable.
 */
const validarFechas = (
  alteracion: AlteracionPatrimonial
): Result.Result<void, BaseImponibleNoSoportada> => {
  if (alteracion.origen._tag === "NoTransmision") {
    return Result.void
  }
  const { fechaAdquisicion, fechaTransmision } = alteracion.origen
  const invalidas = [fechaAdquisicion, fechaTransmision].filter(
    (fecha): fecha is string => fecha !== undefined && !esFechaCivil(fecha)
  )
  if (invalidas.length > 0) {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo: `Alteración ${alteracion.id}: ${invalidas.map((fecha) => `«${fecha}»`).join(" y ")} no es una fecha civil con formato AAAA-MM-DD.`,
        precepto: PRECEPTO_FECHAS,
      })
    )
  }
  if (
    fechaAdquisicion !== undefined &&
    fechaTransmision !== undefined &&
    fechaAdquisicion > fechaTransmision
  ) {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo: `Alteración ${alteracion.id}: la fecha de adquisición (${fechaAdquisicion}) es posterior a la de transmisión (${fechaTransmision}).`,
        precepto: PRECEPTO_FECHAS,
      })
    )
  }
  return Result.void
}

const clasificar = (
  anio: AnioFiscal,
  alteracion: AlteracionPatrimonial,
  consumidoRentaVitaliciaEjercicioCentimos: bigint
): Result.Result<
  {
    readonly clasificada: AlteracionClasificada
    readonly baseExencionRentaVitaliciaConsumida: bigint
    readonly referencias: ReadonlyArray<ReferenciaBoe>
  },
  BaseImponibleNoSoportada
> =>
  Result.gen(function* () {
    const q = yield* cuantificarAlteracion(
      anio,
      alteracion,
      consumidoRentaVitaliciaEjercicioCentimos
    )
    const construir = (
      renta: RentaDeIntegracion,
      derivaDeTransmision: boolean
    ) => ({
      clasificada: {
        id: alteracion.id,
        importeBrutoCentimos: q.bruto,
        exentoCentimos: q.exento,
        perdidaDiferidaPorRecompraCentimos: q.diferidaRecompra,
        importeCentimos: q.computable,
        renta,
        derivaDeTransmision,
      },
      baseExencionRentaVitaliciaConsumida: q.baseExencionRentaVitaliciaConsumida,
      referencias: q.referenciasExtra,
    })

    if (alteracion.origen._tag === "NoTransmision") {
      return construir("general", false)
    }
    if (
      reglaIntegracionTransmisiones(anio).valor === "transmisiones-al-ahorro"
    ) {
      return construir("ahorro", true)
    }
    const { fechaAdquisicion, fechaTransmision, adquiridoConMasDeUnAnio } =
      alteracion.origen
    if (fechaAdquisicion === undefined || fechaTransmision === undefined) {
      if (adquiridoConMasDeUnAnio !== undefined) {
        return construir(adquiridoConMasDeUnAnio ? "ahorro" : "general", true)
      }
      return yield* Result.fail(
        new BaseImponibleNoSoportada({
          motivo: `Alteración ${alteracion.id}: en ${anio} la integración depende de si el elemento se adquirió con más de un año de antelación y faltan las fechas de adquisición o transmisión.`,
          precepto: "art. 46.b) LIRPF (redacción de la Ley 16/2012)",
        })
      )
    }

    return construir(
      fechaTransmision > vencimientoPlazoEnAnios(fechaAdquisicion, 1)
        ? "ahorro"
        : "general",
      true
    )
  })

export const clasificarGananciasPatrimoniales = (
  anio: AnioFiscal,
  alteraciones: ReadonlyArray<AlteracionPatrimonial>
): Result.Result<
  GananciasPatrimonialesClasificadas,
  BaseImponibleNoSoportada
> =>
  Result.gen(function* () {
    const clasificadas: Array<AlteracionClasificada> = []
    const referenciasExtra: Array<ReferenciaBoe> = []
    let consumidoRentaVitaliciaEjercicioCentimos = 0n
    for (const alteracion of alteraciones) {
      yield* validarFechas(alteracion)
      const res = yield* clasificar(
        anio,
        alteracion,
        consumidoRentaVitaliciaEjercicioCentimos
      )
      consumidoRentaVitaliciaEjercicioCentimos +=
        res.baseExencionRentaVitaliciaConsumida
      clasificadas.push(res.clasificada)
      referenciasExtra.push(...res.referencias)
    }
    const suma = (filtro: (alteracion: AlteracionClasificada) => boolean) =>
      sumarCentimos(
        clasificadas
          .filter(filtro)
          .map((alteracion) => alteracion.importeCentimos)
      )
    const saldoGeneral = suma((alteracion) => alteracion.renta === "general")
    const saldoGeneralDeTransmisiones = suma(
      (alteracion) =>
        alteracion.renta === "general" && alteracion.derivaDeTransmision
    )
    const saldoAhorro = suma((alteracion) => alteracion.renta === "ahorro")
    const totalExento = sumarCentimos(clasificadas.map((a) => a.exentoCentimos))
    const totalDiferida = sumarCentimos(
      clasificadas.map((a) => a.perdidaDiferidaPorRecompraCentimos)
    )
    const regla = reglaIntegracionTransmisiones(anio)

    return {
      alteraciones: clasificadas,
      saldoGeneralCentimos: saldoGeneral,
      saldoGeneralDeTransmisionesCentimos: saldoGeneralDeTransmisiones,
      saldoAhorroCentimos: saldoAhorro,
      totalExentoCentimos: totalExento,
      totalPerdidaDiferidaPorRecompraCentimos: totalDiferida,
      pasos:
        clasificadas.length === 0
          ? []
          : [
              construirPaso({
                anio,
                id: "ganancias-patrimoniales.clasificacion",
                titulo: "Clasificación de ganancias y pérdidas patrimoniales",
                formula:
                  regla.valor === "transmisiones-al-ahorro"
                    ? "derivadas de transmisiones → ahorro; no derivadas de transmisiones → general"
                    : "transmisiones de elementos adquiridos con más de un año de antelación → ahorro; resto → general",
                importesCentimos: {
                  saldoGeneral,
                  saldoGeneralDeTransmisiones,
                  saldoAhorro,
                  ...(totalExento > 0 ? { totalExento } : {}),
                  ...(totalDiferida > 0
                    ? { perdidaDiferidaPorRecompra: totalDiferida }
                    : {}),
                },
                parametros: [regla],
                referencias: referenciasExtra,
              }),
            ],
    }
  })
