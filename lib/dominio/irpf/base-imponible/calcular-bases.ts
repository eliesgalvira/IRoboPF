/**
 * Bases imponible y liquidable del IRPF (2012-2026) con traza normativa
 * verificable por paso.
 *
 * Recibe los rendimientos del trabajo ya calculados (neto del art. 19 y neto
 * reducido tras el art. 20) y calcula el resto de rentas, su integración y
 * compensación, las reducciones de la base imponible y las partidas que se
 * trasladan al ejercicio siguiente. Un caso reconocido pero no modelado
 * termina en `BaseImponibleNoSoportada`, nunca en un cero.
 */
import { Effect, Result } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  calcularActividadesEconomicas,
  type ActividadEstimacionDirectaSimplificada,
  type ActividadesEconomicasCalculadas,
  type TitularRenta,
} from "./actividades-economicas"
import {
  calcularBaseLiquidable,
  type AportacionesAFavorDelConyuge,
  type AportacionesMutualidadDeportistas,
  type AportacionesPatrimonioProtegido,
  type AportacionesPrevisionDiscapacidad,
  type BaseLiquidableCalculada,
  type ReduccionAplicada,
  type Tributacion,
} from "./base-liquidable"
import {
  calcularCapitalInmobiliario,
  type CapitalInmobiliarioCalculado,
  type InmuebleArrendado,
} from "./capital-inmobiliario"
import {
  calcularCapitalMobiliario,
  type CapitalMobiliarioCalculado,
  type RendimientoCapitalMobiliario,
} from "./capital-mobiliario"
import {
  clasificarGananciasPatrimoniales,
  type AlteracionPatrimonial,
  type GananciasPatrimonialesClasificadas,
} from "./ganancias-patrimoniales"
import {
  calcularImputacionRentasInmobiliarias,
  type ImputacionRentasInmobiliariasCalculada,
  type InmuebleConImputacion,
} from "./imputacion-rentas-inmobiliarias"
import { BaseImponibleNoSoportada } from "./errores"
import { sumarCentimos, type Centimos } from "./importes"
import {
  integrarYCompensarRentas,
  sinPartidasPendientesCompensacion,
  type IntegracionCompensacionCalculada,
  type PartidasPendientesCompensacion,
} from "./integracion-compensacion"
import {
  ANIOS_COMPENSACION_SALDOS_NEGATIVOS,
  REFERENCIAS,
  TESTIGOS_AEAT,
} from "./normativa"
import {
  separarArrastrables,
  type PartidaPendiente,
} from "./partidas-pendientes"
import type {
  AportacionesPrevisionSocial,
  ExcesoPrevisionSocial,
} from "./prevision-social"
import { construirPaso, type PasoTraza } from "./traza"

export interface RendimientoTrabajoIntegrable {
  readonly titular: TitularRenta
  /** Rendimiento neto del trabajo del art. 19 LIRPF (base del límite del art. 52). */
  readonly rendimientoNetoCentimos: Centimos
  /** Rendimiento neto reducido tras el art. 20 LIRPF (integra la base general). */
  readonly rendimientoNetoReducidoCentimos: Centimos
}

/**
 * Rendimiento de una actividad económica ya calculado por el módulo de
 * autónomos (arts. 28, 30 y 32 LIRPF): se integra en la base general sin
 * volver a aplicar provisiones, difícil justificación ni reducciones del art. 32.
 */
export interface RendimientoActividadIntegrable {
  readonly titular: TitularRenta
  /** Rendimiento neto previo a las reducciones del art. 32 (base del límite del art. 52). */
  readonly rendimientoNetoCentimos: Centimos
  /** Rendimiento neto reducido tras el art. 32 (integra la base general). */
  readonly rendimientoNetoReducidoCentimos: Centimos
}

export const sinPartidasPendientesBases: PartidasPendientesBases = {
  compensacion: sinPartidasPendientesCompensacion,
  basesLiquidablesGeneralesNegativas: [],
}

export interface PartidasPendientesBases {
  readonly compensacion: PartidasPendientesCompensacion
  /** Bases liquidables generales negativas de ejercicios anteriores (art. 50.3). */
  readonly basesLiquidablesGeneralesNegativas: ReadonlyArray<PartidaPendiente>
  /**
   * Excesos de intereses y reparación por inmueble (art. 23.1.a.1.º). Se
   * aplican al inmueble del mismo `id`; no pueden venir también en el propio
   * inmueble.
   */
  readonly excesosGastosInmobiliario?: Readonly<
    Record<string, ReadonlyArray<PartidaPendiente>>
  >
  /**
   * Excesos de aportaciones a previsión social por partícipe (art. 52.2).
   * No pueden venir también en sus aportaciones.
   */
  readonly excesosPrevisionSocial?: Readonly<
    Partial<Record<TitularRenta, ReadonlyArray<ExcesoPrevisionSocial>>>
  >
}

export interface EntradaBasesIrpf {
  readonly anio: AnioFiscal
  readonly tributacion: Tributacion
  readonly rendimientosTrabajo: ReadonlyArray<RendimientoTrabajoIntegrable>
  readonly capitalMobiliario: ReadonlyArray<RendimientoCapitalMobiliario>
  readonly capitalInmobiliario: ReadonlyArray<InmuebleArrendado>
  readonly inmueblesConImputacion: ReadonlyArray<InmuebleConImputacion>
  readonly actividades: ReadonlyArray<ActividadEstimacionDirectaSimplificada>
  /** Actividades ya liquidadas con sus gastos y reducciones del art. 32; no se vuelven a reducir. */
  readonly rendimientosActividadesYaCalculados?: ReadonlyArray<RendimientoActividadIntegrable>
  readonly gananciasPatrimoniales: ReadonlyArray<AlteracionPatrimonial>
  readonly previsionSocial: Readonly<
    Partial<Record<TitularRenta, AportacionesPrevisionSocial>>
  >
  readonly aportacionesAFavorDelConyuge?: AportacionesAFavorDelConyuge
  readonly previsionDiscapacidad?: AportacionesPrevisionDiscapacidad
  readonly patrimonioProtegido?: AportacionesPatrimonioProtegido
  readonly mutualidadDeportistas?: AportacionesMutualidadDeportistas
  readonly pensionesCompensatoriasCentimos?: Centimos
  readonly cuotasPartidosPoliticosCentimos?: Centimos
  readonly pendientes: PartidasPendientesBases
}

/** Partidas que pasan al ejercicio siguiente: es su entrada `pendientes` tal cual. */
export interface PartidasPendientesSiguienteEjercicio extends PartidasPendientesBases {
  readonly excesosGastosInmobiliario: Readonly<
    Record<string, ReadonlyArray<PartidaPendiente>>
  >
  readonly excesosPrevisionSocial: Readonly<
    Partial<Record<TitularRenta, ReadonlyArray<ExcesoPrevisionSocial>>>
  >
}

export interface BasesIrpfCalculadas {
  readonly _tag: "BasesIrpfCalculadas"
  readonly anio: AnioFiscal
  readonly rentaGeneral: {
    readonly trabajoCentimos: Centimos
    readonly capitalMobiliarioCentimos: Centimos
    readonly capitalInmobiliarioCentimos: Centimos
    readonly imputacionRentasInmobiliariasCentimos: Centimos
    readonly actividadesEconomicasCentimos: Centimos
    readonly saldoRendimientosEImputacionesCentimos: Centimos
    readonly saldoGananciasPatrimonialesCentimos: Centimos
  }
  readonly rentaAhorro: {
    readonly saldoCapitalMobiliarioCentimos: Centimos
    readonly saldoGananciasPatrimonialesCentimos: Centimos
  }
  readonly baseImponibleGeneralCentimos: Centimos
  readonly baseImponibleAhorroCentimos: Centimos
  readonly reducciones: ReadonlyArray<ReduccionAplicada>
  readonly baseLiquidableGeneralCentimos: Centimos
  readonly baseLiquidableGeneralSometidaAGravamenCentimos: Centimos
  readonly baseLiquidableAhorroCentimos: Centimos
  readonly detalle: {
    readonly capitalMobiliario: CapitalMobiliarioCalculado
    readonly capitalInmobiliario: CapitalInmobiliarioCalculado
    readonly imputacionRentasInmobiliarias: ImputacionRentasInmobiliariasCalculada
    readonly actividadesEconomicas: ActividadesEconomicasCalculadas
    readonly gananciasPatrimoniales: GananciasPatrimonialesClasificadas
    readonly integracionCompensacion: IntegracionCompensacionCalculada
    readonly baseLiquidable: BaseLiquidableCalculada
  }
  readonly pendientesSiguienteEjercicio: PartidasPendientesSiguienteEjercicio
  readonly traza: ReadonlyArray<PasoTraza>
}

const sumaPorTitular = (
  rendimientos: ReadonlyArray<{
    readonly titular: TitularRenta
    readonly rendimientoNetoCentimos: Centimos
  }>,
  titular: TitularRenta
): Centimos =>
  sumarCentimos(
    rendimientos
      .filter((rendimiento) => rendimiento.titular === titular)
      .map((rendimiento) => rendimiento.rendimientoNetoCentimos)
  )

const PRECEPTO_ARRASTRES = "art. 23.1.a).1.º y art. 52.2 LIRPF"

/**
 * Lleva a cada inmueble los excesos de `pendientes`; los de inmuebles sin
 * rendimientos este año siguen pendientes hasta caducar. Los excesos se
 * asignan por `id`, así que un `id` repetido se rechaza: ambos inmuebles
 * descontarían el mismo saldo y la salida conservaría sólo uno de ellos.
 */
const inmueblesConArrastres = (
  anio: AnioFiscal,
  inmuebles: ReadonlyArray<InmuebleArrendado>,
  arrastres: Readonly<Record<string, ReadonlyArray<PartidaPendiente>>>
) =>
  Result.gen(function* () {
    const vistos = new Set<string>()
    for (const { id } of inmuebles) {
      if (vistos.has(id)) {
        return yield* Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Inmueble ${id}: identificador repetido en el capital inmobiliario; sus excesos de intereses y reparación pendientes se aplicarían dos veces.`,
            precepto: PRECEPTO_ARRASTRES,
          })
        )
      }
      vistos.add(id)
    }
    const conArrastres: Array<InmuebleArrendado> = []
    for (const inmueble of inmuebles) {
      const arrastrados = arrastres[inmueble.id] ?? []
      if (arrastrados.length === 0) {
        conArrastres.push(inmueble)
        continue
      }
      if ((inmueble.excesosPendientes ?? []).length > 0) {
        return yield* Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Inmueble ${inmueble.id}: excesos de intereses y reparación a la vez en el inmueble y en las partidas pendientes; se aplicarían dos veces.`,
            precepto: PRECEPTO_ARRASTRES,
          })
        )
      }
      conArrastres.push({ ...inmueble, excesosPendientes: arrastrados })
    }
    const ids = new Set(inmuebles.map((inmueble) => inmueble.id))
    const sinRendimientos = Object.entries(arrastres).flatMap(
      ([id, partidas]) => {
        const { arrastrables } = separarArrastrables(
          partidas,
          anio,
          ANIOS_COMPENSACION_SALDOS_NEGATIVOS
        )
        return ids.has(id) || arrastrables.length === 0
          ? []
          : [[id, arrastrables] as const]
      }
    )
    return { inmuebles: conArrastres, sinRendimientos }
  })

/**
 * Lleva a cada partícipe sus excesos de `pendientes`, aunque no aporte este
 * año. Entrada y arrastres van indexados por `TitularRenta`, así que un
 * partícipe no puede repetirse.
 */
const previsionSocialConArrastres = (
  previsionSocial: EntradaBasesIrpf["previsionSocial"],
  arrastres: NonNullable<PartidasPendientesBases["excesosPrevisionSocial"]>
) =>
  Result.gen(function* () {
    const conArrastres: Partial<
      Record<TitularRenta, AportacionesPrevisionSocial>
    > = {}
    for (const titular of ["declarante", "conyuge"] as const) {
      const aportaciones = previsionSocial[titular]
      const arrastrados = arrastres[titular] ?? []
      if (arrastrados.length === 0) {
        if (aportaciones !== undefined) {
          conArrastres[titular] = aportaciones
        }
        continue
      }
      if ((aportaciones?.excesosPendientes ?? []).length > 0) {
        return yield* Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Previsión social (${titular}): excesos a la vez en las aportaciones y en las partidas pendientes; se reducirían dos veces.`,
            precepto: PRECEPTO_ARRASTRES,
          })
        )
      }
      conArrastres[titular] = {
        ...(aportaciones ?? { aportacionesPropiasCentimos: 0 }),
        excesosPendientes: arrastrados,
      }
    }
    return conArrastres
  })

export const calcularBasesIrpf = Effect.fn("BasesIrpf.calcular")(function* (
  entrada: EntradaBasesIrpf
) {
  const { anio } = entrada
  yield* Effect.annotateCurrentSpan("irpf.anio", anio)

  const actividadesYaCalculadas =
    entrada.rendimientosActividadesYaCalculados ?? []
  const rentasDelConyuge =
    entrada.rendimientosTrabajo.some((r) => r.titular === "conyuge") ||
    entrada.actividades.some((a) => a.titular === "conyuge") ||
    actividadesYaCalculadas.some((a) => a.titular === "conyuge") ||
    entrada.previsionSocial.conyuge !== undefined ||
    (entrada.pendientes.excesosPrevisionSocial?.conyuge ?? []).length > 0
  if (entrada.tributacion._tag === "Individual" && rentasDelConyuge) {
    return yield* new BaseImponibleNoSoportada({
      motivo:
        "Tributación individual con rentas o aportaciones del cónyuge: se declaran en su propia autoliquidación.",
      precepto: "arts. 82 y 84 LIRPF",
    })
  }
  if (entrada.tributacion._tag === "ConjuntaMonoparental" && rentasDelConyuge) {
    return yield* new BaseImponibleNoSoportada({
      motivo:
        "Tributación conjunta monoparental con rentas o aportaciones de un cónyuge: la unidad familiar monoparental la forman el padre o la madre y los hijos, sin cónyuge.",
      precepto: "art. 82.1.2.ª LIRPF",
    })
  }

  const inmobiliario = yield* inmueblesConArrastres(
    anio,
    entrada.capitalInmobiliario,
    entrada.pendientes.excesosGastosInmobiliario ?? {}
  )
  const previsionSocial = yield* previsionSocialConArrastres(
    entrada.previsionSocial,
    entrada.pendientes.excesosPrevisionSocial ?? {}
  )

  const capitalMobiliario = yield* calcularCapitalMobiliario(
    anio,
    entrada.capitalMobiliario
  )
  const capitalInmobiliario = yield* calcularCapitalInmobiliario(
    anio,
    inmobiliario.inmuebles
  )
  const imputacion = calcularImputacionRentasInmobiliarias(
    anio,
    entrada.inmueblesConImputacion
  )
  const actividades = calcularActividadesEconomicas(anio, entrada.actividades)
  const ganancias = yield* clasificarGananciasPatrimoniales(
    anio,
    entrada.gananciasPatrimoniales
  )

  const trabajo = sumarCentimos(
    entrada.rendimientosTrabajo.map(
      (rendimiento) => rendimiento.rendimientoNetoReducidoCentimos
    )
  )
  const actividadesEconomicasTotal =
    actividades.totalCentimos +
    sumarCentimos(
      actividadesYaCalculadas.map(
        (rendimiento) => rendimiento.rendimientoNetoReducidoCentimos
      )
    )
  const saldoRendimientosEImputaciones = sumarCentimos([
    trabajo,
    capitalMobiliario.rentaGeneralCentimos,
    capitalInmobiliario.totalCentimos,
    imputacion.totalCentimos,
    actividadesEconomicasTotal,
  ])
  const pasoRentaGeneral = construirPaso({
    anio,
    id: "integracion.rendimientos-e-imputaciones",
    titulo: "Rendimientos e imputaciones de la renta general",
    formula:
      "trabajo (neto reducido) + capital mobiliario general + capital inmobiliario + imputación de rentas inmobiliarias + actividades económicas, integrados y compensados sin limitación",
    importesCentimos: {
      trabajo,
      capitalMobiliario: capitalMobiliario.rentaGeneralCentimos,
      capitalInmobiliario: capitalInmobiliario.totalCentimos,
      imputacionRentasInmobiliarias: imputacion.totalCentimos,
      actividadesEconomicas: actividadesEconomicasTotal,
      saldoRendimientosEImputaciones,
    },
    referencias: [
      REFERENCIAS.rentaGeneral,
      anio <= 2012
        ? REFERENCIAS.compensacionGeneral2007
        : anio <= 2014
          ? REFERENCIAS.compensacionGeneral2013
          : REFERENCIAS.compensacionGeneral2015,
    ],
    testigos: anio === 2025 ? [TESTIGOS_AEAT.integracionCompensacion] : [],
  })

  const integracion = integrarYCompensarRentas({
    anio,
    saldoRendimientosEImputacionesCentimos: saldoRendimientosEImputaciones,
    saldoGananciasGeneralCentimos: ganancias.saldoGeneralCentimos,
    saldoGananciasGeneralDeTransmisionesCentimos:
      ganancias.saldoGeneralDeTransmisionesCentimos,
    saldoRendimientosAhorroCentimos: capitalMobiliario.saldoRentaAhorroCentimos,
    saldoGananciasAhorroCentimos: ganancias.saldoAhorroCentimos,
    pendientes: entrada.pendientes.compensacion,
  })

  const baseLiquidable = yield* calcularBaseLiquidable({
    anio,
    tributacion: entrada.tributacion,
    baseImponibleGeneralCentimos: integracion.baseImponibleGeneralCentimos,
    baseImponibleAhorroCentimos: integracion.baseImponibleAhorroCentimos,
    rendimientosNetosTrabajoYActividades: {
      declarante:
        sumaPorTitular(entrada.rendimientosTrabajo, "declarante") +
        actividades.porTitular.declarante +
        sumaPorTitular(actividadesYaCalculadas, "declarante"),
      conyuge:
        sumaPorTitular(entrada.rendimientosTrabajo, "conyuge") +
        actividades.porTitular.conyuge +
        sumaPorTitular(actividadesYaCalculadas, "conyuge"),
    },
    previsionSocial,
    ...(entrada.aportacionesAFavorDelConyuge === undefined
      ? {}
      : { aportacionesAFavorDelConyuge: entrada.aportacionesAFavorDelConyuge }),
    ...(entrada.previsionDiscapacidad === undefined
      ? {}
      : { previsionDiscapacidad: entrada.previsionDiscapacidad }),
    ...(entrada.patrimonioProtegido === undefined
      ? {}
      : { patrimonioProtegido: entrada.patrimonioProtegido }),
    ...(entrada.mutualidadDeportistas === undefined
      ? {}
      : { mutualidadDeportistas: entrada.mutualidadDeportistas }),
    ...(entrada.pensionesCompensatoriasCentimos === undefined
      ? {}
      : {
          pensionesCompensatoriasCentimos:
            entrada.pensionesCompensatoriasCentimos,
        }),
    ...(entrada.cuotasPartidosPoliticosCentimos === undefined
      ? {}
      : {
          cuotasPartidosPoliticosCentimos:
            entrada.cuotasPartidosPoliticosCentimos,
        }),
    basesLiquidablesGeneralesNegativasPendientes:
      entrada.pendientes.basesLiquidablesGeneralesNegativas,
  })

  return {
    _tag: "BasesIrpfCalculadas",
    anio,
    rentaGeneral: {
      trabajoCentimos: trabajo,
      capitalMobiliarioCentimos: capitalMobiliario.rentaGeneralCentimos,
      capitalInmobiliarioCentimos: capitalInmobiliario.totalCentimos,
      imputacionRentasInmobiliariasCentimos: imputacion.totalCentimos,
      actividadesEconomicasCentimos: actividadesEconomicasTotal,
      saldoRendimientosEImputacionesCentimos: saldoRendimientosEImputaciones,
      saldoGananciasPatrimonialesCentimos: ganancias.saldoGeneralCentimos,
    },
    rentaAhorro: {
      saldoCapitalMobiliarioCentimos:
        capitalMobiliario.saldoRentaAhorroCentimos,
      saldoGananciasPatrimonialesCentimos: ganancias.saldoAhorroCentimos,
    },
    baseImponibleGeneralCentimos: integracion.baseImponibleGeneralCentimos,
    baseImponibleAhorroCentimos: integracion.baseImponibleAhorroCentimos,
    reducciones: baseLiquidable.reducciones,
    baseLiquidableGeneralCentimos: baseLiquidable.baseLiquidableGeneralCentimos,
    baseLiquidableGeneralSometidaAGravamenCentimos:
      baseLiquidable.baseLiquidableGeneralSometidaAGravamenCentimos,
    baseLiquidableAhorroCentimos: baseLiquidable.baseLiquidableAhorroCentimos,
    detalle: {
      capitalMobiliario,
      capitalInmobiliario,
      imputacionRentasInmobiliarias: imputacion,
      actividadesEconomicas: actividades,
      gananciasPatrimoniales: ganancias,
      integracionCompensacion: integracion,
      baseLiquidable,
    },
    pendientesSiguienteEjercicio: {
      compensacion: integracion.pendientesSiguienteEjercicio,
      basesLiquidablesGeneralesNegativas:
        baseLiquidable.basesLiquidablesGeneralesNegativasPendientes,
      excesosGastosInmobiliario: Object.fromEntries([
        ...capitalInmobiliario.inmuebles.map(
          (inmueble) => [inmueble.id, inmueble.excesosPendientes] as const
        ),
        ...inmobiliario.sinRendimientos,
      ]),
      excesosPrevisionSocial: Object.fromEntries(
        baseLiquidable.previsionSocial.map((calculada) => [
          calculada.titular,
          calculada.excesosPendientes,
        ])
      ),
    },
    traza: [
      ...capitalMobiliario.pasos,
      ...capitalInmobiliario.pasos,
      ...imputacion.pasos,
      ...actividades.pasos,
      ...ganancias.pasos,
      pasoRentaGeneral,
      ...integracion.pasos,
      ...baseLiquidable.pasos,
    ],
  } satisfies BasesIrpfCalculadas
})
