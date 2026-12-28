/**
 * Reducción por aportaciones y contribuciones a sistemas de previsión social
 * (arts. 51 y 52 LIRPF; art. 51 RIRPF), partícipe a partícipe.
 *
 * Límite máximo conjunto: el menor del porcentaje de los rendimientos netos
 * del trabajo (art. 19) y de actividades económicas (antes del art. 32)
 * percibidos individualmente y del importe absoluto del ejercicio. Los
 * excesos de los cinco años anteriores se reducen primero. Lo no reducido
 * por el límite porcentual o por insuficiencia de base se traslada cinco
 * años; lo que excede del importe absoluto no.
 *
 * En 2021 y 2022 cada exceso respeta el límite de su procedencia: los de
 * aportaciones del contribuyente solo caben en el importe base (2.000 o
 * 1.500 euros) y los de contribuciones del promotor, también en el
 * incremento (art. 51 RIRPF según el Real Decreto 899/2021). La procedencia
 * de los excesos de 2016 a 2020 sigue la disp. trans. 19.ª RIRPF y la de los
 * de 2021 y 2022, la proporción de aportaciones y contribuciones. Desde 2023
 * el límite total incrementado opera con independencia de la procedencia.
 *
 * No se modelan las primas de seguros colectivos de dependencia (límite
 * propio de 5.000 euros), los seguros de dependencia del art. 51.5 a favor
 * de terceros ni los sistemas de los arts. 53, 54 y disp. adic. 11.ª.
 */
import Decimal from "decimal.js"
import { Result } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { TitularRenta } from "./actividades-economicas"
import { BaseImponibleNoSoportada } from "./errores"
import {
  aplicarFactor,
  aplicarFraccion,
  parteNoNegativa,
  sumarCentimos,
  type Centimos,
} from "./importes"
import {
  ANIOS_EXCESOS_PREVISION_SOCIAL,
  aportacionMaximaTrabajadorLey31_2022,
  REFERENCIAS,
  reglaExcesosPrevisionSocial,
  regimenLimitePrevisionSocial,
  UMBRAL_RENDIMIENTOS_EMPRESA_LEY_31_2022,
  type RegimenLimitePrevisionSocial,
} from "./normativa"
import {
  aplicarEnOrden,
  separarArrastrables,
  separarPorPlazo,
  totalPendiente,
  type PartidaPendiente,
} from "./partidas-pendientes"
import {
  construirPaso,
  pendienteVerificacion,
  type PasoTraza,
  type Verificacion,
} from "./traza"

export interface InstrumentoPrevisionEmpleo {
  readonly contribucionEmpresarialCentimos: Centimos
  /** Aportaciones del trabajador al mismo instrumento (incluidas las que la empresa aporta por decisión del trabajador). */
  readonly aportacionTrabajadorCentimos: Centimos
  /**
   * Rendimientos íntegros del trabajo procedentes de la empresa que realiza
   * la contribución. Desde 2023 es obligatorio cuando decide el multiplicador
   * del cuadro del art. 52.1.b.1.º (1 por encima de 60.000 euros).
   */
  readonly rendimientosIntegrosTrabajoEmpresaCentimos?: Centimos
}

export type ProcedenciaExcesoPrevisionSocial =
  | "aportacion-contribuyente"
  | "contribucion-promotor"

export interface ExcesoPrevisionSocial extends PartidaPendiente {
  /** Obligatoria para reducir el exceso en 2021 o 2022 (art. 51 y disp. trans. 19.ª RIRPF). */
  readonly procedencia?: ProcedenciaExcesoPrevisionSocial
}

export interface AportacionesPrevisionSocial {
  /** Aportaciones propias a planes individuales, planes de previsión asegurados, mutualidades y demás sistemas del art. 51.1 a 5. */
  readonly aportacionesPropiasCentimos: Centimos
  readonly instrumentosEmpleo?: ReadonlyArray<InstrumentoPrevisionEmpleo>
  /**
   * Aportaciones propias del empresario individual o profesional a planes de
   * empleo de los que es promotor y partícipe (y, desde 2023, a planes
   * sectoriales o de empleo simplificados de autónomos).
   */
  readonly aportacionesAutonomoPlanesEmpleoCentimos?: Centimos
  /** Primas a seguros privados de dependencia (art. 51.5 LIRPF): comparten límite conjunto del art. 52. */
  readonly primasSeguroDependenciaPrivadoCentimos?: Centimos
  /** Primas a seguros colectivos de dependencia satisfechas por la empresa (art. 52.1.b último párrafo, límite adicional de 5.000 € desde 2013). */
  readonly primasSeguroColectivoDependenciaCentimos?: Centimos
  /** 2012-2014: contribuyente mayor de 50 años a la fecha de devengo. */
  readonly mayorDe50Anios?: boolean
  /** Excesos no reducidos de los cinco ejercicios anteriores (art. 52.2). */
  readonly excesosPendientes?: ReadonlyArray<ExcesoPrevisionSocial>
}

export interface PrevisionSocialCalculada {
  readonly titular: TitularRenta
  readonly limitePorcentualCentimos: Centimos
  readonly limiteAbsolutoCentimos: Centimos
  readonly excesosAplicadosCentimos: Centimos
  readonly aportacionesDelEjercicioReduciblesCentimos: Centimos
  readonly aportacionesDelEjercicioAplicadasCentimos: Centimos
  readonly reduccionCentimos: Centimos
  readonly excesosPendientes: ReadonlyArray<ExcesoPrevisionSocial>
  readonly excesosCaducados: ReadonlyArray<ExcesoPrevisionSocial>
  readonly paso: PasoTraza
}

interface Composicion {
  readonly totalAportaciones: Centimos
  /** Importe absoluto que pueden alcanzar las aportaciones del ejercicio según su procedencia. */
  readonly reducibleAbsoluto: Centimos
  /** Límite absoluto máximo del ejercicio (importe total incrementado). */
  readonly limiteAbsoluto: Centimos
  /** Aportaciones del ejercicio que pueden ocupar el incremento por contribuciones empresariales. */
  readonly cualificadasIncremento: Centimos
  /** Contribuciones imputadas por el promotor en el ejercicio. */
  readonly contribucionesPromotor: Centimos
}

const PRECEPTO_UMBRAL_60000 = "art. 52.1.b).1.º LIRPF (Ley 31/2022)"

const composicionAportaciones = (
  regimen: RegimenLimitePrevisionSocial,
  aportaciones: AportacionesPrevisionSocial
): Result.Result<Composicion, BaseImponibleNoSoportada> => {
  const instrumentos = aportaciones.instrumentosEmpleo ?? []
  const autonomo = aportaciones.aportacionesAutonomoPlanesEmpleoCentimos ?? 0
  const contribucionesPromotor = sumarCentimos(
    instrumentos.map(
      (instrumento) => instrumento.contribucionEmpresarialCentimos
    )
  )
  const totalAportaciones = sumarCentimos([
    aportaciones.aportacionesPropiasCentimos,
    aportaciones.primasSeguroDependenciaPrivadoCentimos ?? 0,
    autonomo,
    ...instrumentos.flatMap((instrumento) => [
      instrumento.contribucionEmpresarialCentimos,
      instrumento.aportacionTrabajadorCentimos,
    ]),
  ])

  if (regimen._tag === "LimiteUnico") {
    const limiteAbsoluto =
      aportaciones.mayorDe50Anios === true
        ? regimen.importeMayores50Centimos
        : regimen.importeCentimos
    return Result.succeed({
      totalAportaciones,
      reducibleAbsoluto: Math.min(totalAportaciones, limiteAbsoluto),
      limiteAbsoluto,
      cualificadasIncremento: 0,
      contribucionesPromotor,
    })
  }

  const cualificados: Array<Centimos> = []
  for (const instrumento of instrumentos) {
    if (regimen.aportacionTrabajador === "no-cualifica") {
      cualificados.push(instrumento.contribucionEmpresarialCentimos)
      continue
    }
    if (regimen.aportacionTrabajador === "hasta-la-contribucion-empresarial") {
      cualificados.push(
        instrumento.contribucionEmpresarialCentimos +
          Math.min(
            instrumento.aportacionTrabajadorCentimos,
            instrumento.contribucionEmpresarialCentimos
          )
      )
      continue
    }
    const rendimientosEmpresa =
      instrumento.rendimientosIntegrosTrabajoEmpresaCentimos
    const cualificadoSegun = (superan60000: boolean) =>
      Math.min(
        instrumento.aportacionTrabajadorCentimos,
        aportacionMaximaTrabajadorLey31_2022(
          instrumento.contribucionEmpresarialCentimos,
          superan60000
        )
      )
    if (
      rendimientosEmpresa === undefined &&
      cualificadoSegun(false) !== cualificadoSegun(true)
    ) {
      return Result.fail(
        new BaseImponibleNoSoportada({
          motivo:
            "Aportación del trabajador al instrumento de empleo de su empresa sin los rendimientos íntegros del trabajo de esa empresa: el multiplicador del cuadro es 1 si superan 60.000 euros y cambia el incremento del límite.",
          precepto: PRECEPTO_UMBRAL_60000,
        })
      )
    }
    cualificados.push(
      instrumento.contribucionEmpresarialCentimos +
        cualificadoSegun(
          rendimientosEmpresa !== undefined &&
            rendimientosEmpresa > UMBRAL_RENDIMIENTOS_EMPRESA_LEY_31_2022
        )
    )
  }
  const empresarialCualificado = sumarCentimos(cualificados)
  const incremento =
    regimen.incrementoAutonomosCentimos === undefined
      ? Math.min(
          regimen.incrementoEmpresarialCentimos,
          empresarialCualificado + autonomo
        )
      : Math.min(
          regimen.incrementoEmpresarialCentimos,
          Math.min(
            regimen.incrementoEmpresarialCentimos,
            empresarialCualificado
          ) + Math.min(regimen.incrementoAutonomosCentimos, autonomo)
        )
  const limiteAbsoluto =
    regimen.importeBaseCentimos + regimen.incrementoEmpresarialCentimos

  return Result.succeed({
    totalAportaciones,
    reducibleAbsoluto: Math.min(
      totalAportaciones,
      regimen.importeBaseCentimos + incremento
    ),
    limiteAbsoluto,
    cualificadasIncremento: empresarialCualificado + autonomo,
    contribucionesPromotor,
  })
}

/**
 * 2021-2022: excesos anteriores con el límite de su procedencia y, después,
 * aportaciones del ejercicio en lo que quede de cada límite. Las
 * contribuciones del promotor ocupan primero el incremento y después el
 * importe base; las aportaciones del contribuyente, solo el importe base.
 */
const aplicarPorProcedencia = ({
  excesos,
  importeBase,
  incremento,
  tope,
  composicion,
}: {
  readonly excesos: ReadonlyArray<
    ExcesoPrevisionSocial & {
      readonly procedencia: ProcedenciaExcesoPrevisionSocial
    }
  >
  readonly importeBase: Centimos
  readonly incremento: Centimos
  /** Límite conjunto ya acotado por la base disponible. */
  readonly tope: Centimos
  readonly composicion: Composicion
}) => {
  const estado = excesos.reduce<{
    readonly propio: Centimos
    readonly promotor: Centimos
    readonly restantes: ReadonlyArray<ExcesoPrevisionSocial>
  }>(
    (acumulado, exceso) => {
      const usado = acumulado.propio + acumulado.promotor
      const baseOcupada =
        acumulado.propio + Math.max(0, acumulado.promotor - incremento)
      const disponible =
        exceso.procedencia === "aportacion-contribuyente"
          ? Math.min(tope - usado, importeBase - baseOcupada)
          : tope - usado
      const aplicado = Math.min(exceso.importeCentimos, Math.max(0, disponible))
      const resto = exceso.importeCentimos - aplicado
      return {
        propio:
          acumulado.propio +
          (exceso.procedencia === "aportacion-contribuyente" ? aplicado : 0),
        promotor:
          acumulado.promotor +
          (exceso.procedencia === "contribucion-promotor" ? aplicado : 0),
        restantes:
          resto > 0
            ? [...acumulado.restantes, { ...exceso, importeCentimos: resto }]
            : acumulado.restantes,
      }
    },
    { propio: 0, promotor: 0, restantes: [] }
  )
  const incrementoLibre = incremento - Math.min(estado.promotor, incremento)
  const baseLibre =
    importeBase - estado.propio - Math.max(0, estado.promotor - incremento)
  const desdeIncremento = Math.min(
    composicion.cualificadasIncremento,
    incrementoLibre
  )

  return {
    excesosAplicados: estado.propio + estado.promotor,
    excesosPropiosAplicados: estado.propio,
    restantes: estado.restantes,
    aplicablesSinTopes:
      desdeIncremento +
      Math.min(composicion.totalAportaciones - desdeIncremento, baseLibre),
  }
}

const NOTA_EXCESOS_2022 =
  "Excesos de años anteriores en 2022: los de aportaciones del contribuyente se limitan al importe base de 1.500 euros; el art. 51 RIRPF no fija si las del trabajador al instrumento de empleo de su empresa cualifican para el incremento de ese año."

const NOTA_PROCEDENCIA_POR_EJERCICIO =
  "Procedencia del exceso por ejercicio: la disp. trans. 19.ª RIRPF atribuye al promotor los excesos de 2016 a 2020 hasta el total de contribuciones de esos ejercicios; aquí se limita a las del propio ejercicio."

const NOTA_PROCEDENCIA_AUTONOMO =
  "Exceso con aportaciones del empresario a planes de empleo de los que es promotor y partícipe: el art. 51 RIRPF no fija si son aportaciones del contribuyente o contribuciones del promotor; el exceso queda sin procedencia y su reducción en 2021 o 2022 se rechaza."

/** Procedencia del exceso nacido en `anio` (disp. trans. 19.ª y art. 51 RIRPF). */
const repartirExcesoDelEjercicio = (
  anio: AnioFiscal,
  exceso: Centimos,
  composicion: Composicion,
  autonomo: Centimos
): {
  readonly partidas: ReadonlyArray<ExcesoPrevisionSocial>
  readonly verificaciones: ReadonlyArray<Verificacion>
} => {
  if (exceso <= 0) {
    return { partidas: [], verificaciones: [] }
  }
  // Hasta 2015 el exceso caduca antes de 2021 y desde 2023 la procedencia no
  // limita su reducción.
  if (anio <= 2015 || anio >= 2023) {
    return {
      partidas: [{ anioOrigen: anio, importeCentimos: exceso }],
      verificaciones: [],
    }
  }
  if (autonomo > 0) {
    return {
      partidas: [{ anioOrigen: anio, importeCentimos: exceso }],
      verificaciones: [pendienteVerificacion(NOTA_PROCEDENCIA_AUTONOMO)],
    }
  }
  const promotor =
    anio <= 2020
      ? Math.min(exceso, composicion.contribucionesPromotor)
      : aplicarFraccion(
          exceso,
          composicion.contribucionesPromotor,
          composicion.totalAportaciones
        )
  const partidas: ReadonlyArray<ExcesoPrevisionSocial> = [
    ...(promotor > 0
      ? [
          {
            anioOrigen: anio,
            importeCentimos: promotor,
            procedencia: "contribucion-promotor" as const,
          },
        ]
      : []),
    ...(exceso - promotor > 0
      ? [
          {
            anioOrigen: anio,
            importeCentimos: exceso - promotor,
            procedencia: "aportacion-contribuyente" as const,
          },
        ]
      : []),
  ]
  return {
    partidas,
    verificaciones:
      anio <= 2020 && promotor > 0
        ? [pendienteVerificacion(NOTA_PROCEDENCIA_POR_EJERCICIO)]
        : [],
  }
}

const conProcedencia = (
  exceso: ExcesoPrevisionSocial
): exceso is ExcesoPrevisionSocial & {
  readonly procedencia: ProcedenciaExcesoPrevisionSocial
} => exceso.procedencia !== undefined

export const calcularReduccionPrevisionSocial = ({
  anio,
  titular,
  aportaciones,
  rendimientosNetosTrabajoYActividadesCentimos,
  baseDisponibleCentimos,
}: {
  readonly anio: AnioFiscal
  readonly titular: TitularRenta
  readonly aportaciones: AportacionesPrevisionSocial
  readonly rendimientosNetosTrabajoYActividadesCentimos: Centimos
  readonly baseDisponibleCentimos: Centimos
}): Result.Result<PrevisionSocialCalculada, BaseImponibleNoSoportada> =>
  Result.gen(function* () {
    const regimen = regimenLimitePrevisionSocial(anio)
    const reglaExcesos = reglaExcesosPrevisionSocial(anio)
    const porcentaje =
      regimen.valor._tag === "LimiteUnico" &&
      aportaciones.mayorDe50Anios === true
        ? regimen.valor.porcentajeRendimientosMayores50
        : regimen.valor.porcentajeRendimientos
    const limitePorcentual = aplicarFactor(
      parteNoNegativa(rendimientosNetosTrabajoYActividadesCentimos),
      porcentaje
    )
    const composicion = yield* composicionAportaciones(
      regimen.valor,
      aportaciones
    )
    const limiteConjunto = Math.min(
      limitePorcentual,
      composicion.limiteAbsoluto
    )
    const base = parteNoNegativa(baseDisponibleCentimos)
    const tope = Math.min(limiteConjunto, base)

    const { aplicables, fueraDePlazo } = separarPorPlazo(
      aportaciones.excesosPendientes ?? [],
      anio,
      ANIOS_EXCESOS_PREVISION_SOCIAL
    )
    const regimenConIncrementos =
      regimen.valor._tag === "LimiteConIncrementos" ? regimen.valor : undefined
    const porProcedencia =
      regimenConIncrementos !== undefined &&
      reglaExcesos.valor === "limites-de-cada-aportacion"
    const aplicablesConProcedencia = aplicables.filter(conProcedencia)
    if (porProcedencia && aplicablesConProcedencia.length < aplicables.length) {
      return yield* Result.fail(
        new BaseImponibleNoSoportada({
          motivo: `Excesos de previsión social de años anteriores (${titular}) sin procedencia en ${anio}: los de aportaciones del contribuyente solo caben en el importe base y los de contribuciones del promotor también en el incremento.`,
          precepto: "art. 52.1.b) LIRPF, art. 51 y disp. trans. 19.ª RIRPF",
        })
      )
    }

    const aplicacion =
      porProcedencia && regimenConIncrementos !== undefined
        ? aplicarPorProcedencia({
            excesos: aplicablesConProcedencia,
            importeBase: regimenConIncrementos.importeBaseCentimos,
            incremento: regimenConIncrementos.incrementoEmpresarialCentimos,
            tope,
            composicion,
          })
        : (() => {
            const excesos = aplicarEnOrden(aplicables, tope)
            return {
              excesosAplicados: excesos.aplicadoCentimos,
              excesosPropiosAplicados: undefined,
              restantes: excesos.restantes,
              aplicablesSinTopes: Math.min(
                composicion.reducibleAbsoluto,
                composicion.limiteAbsoluto - excesos.aplicadoCentimos
              ),
            }
          })()
    const excesosAplicados = aplicacion.excesosAplicados
    const aplicadasDelEjercicio = Math.min(
      aplicacion.aplicablesSinTopes,
      tope - excesosAplicados
    )
    const porLimiteAbsoluto =
      composicion.reducibleAbsoluto - aplicacion.aplicablesSinTopes
    const excesoDelEjercicio =
      aplicacion.aplicablesSinTopes - aplicadasDelEjercicio
    const reparto = repartirExcesoDelEjercicio(
      anio,
      excesoDelEjercicio,
      composicion,
      aportaciones.aportacionesAutonomoPlanesEmpleoCentimos ?? 0
    )
    const { arrastrables, caducadas } = separarArrastrables(
      [...aplicacion.restantes, ...reparto.partidas],
      anio,
      ANIOS_EXCESOS_PREVISION_SOCIAL
    )
    const reduccionOrdinaria = excesosAplicados + aplicadasDelEjercicio
    // Art. 52.1.b) último párrafo (desde 2013): límite adicional independiente de 5.000 €
    // anuales para primas a seguros colectivos de dependencia satisfechas por la empresa.
    const primasColectivoDependencia =
      aportaciones.primasSeguroColectivoDependenciaCentimos ?? 0
    if (primasColectivoDependencia > 0 && anio < 2013) {
      return yield* Result.fail(
        new BaseImponibleNoSoportada({
          motivo:
            "El límite adicional de 5.000 € para seguros colectivos de dependencia (art. 52.1.b último párrafo LIRPF) rige desde el 1 de enero de 2013 (Ley 16/2012).",
          precepto: "art. 52.1.b) LIRPF",
        })
      )
    }
    const baseTrasOrdinaria = parteNoNegativa(base - reduccionOrdinaria)
    const reduccionColectivoDependencia =
      primasColectivoDependencia > 0
        ? Math.min(primasColectivoDependencia, 500_000, baseTrasOrdinaria)
        : 0
    const reduccion = reduccionOrdinaria + reduccionColectivoDependencia

    const verificaciones: ReadonlyArray<Verificacion> = [
      ...(anio === 2022 && aplicables.length > 0
        ? [pendienteVerificacion(NOTA_EXCESOS_2022)]
        : []),
      ...reparto.verificaciones,
    ]

    return {
      titular,
      limitePorcentualCentimos: limitePorcentual,
      limiteAbsolutoCentimos: composicion.limiteAbsoluto,
      excesosAplicadosCentimos: excesosAplicados,
      aportacionesDelEjercicioReduciblesCentimos: composicion.reducibleAbsoluto,
      aportacionesDelEjercicioAplicadasCentimos: aplicadasDelEjercicio,
      reduccionCentimos: reduccion,
      excesosPendientes: arrastrables,
      excesosCaducados: caducadas,
      paso: construirPaso({
        anio,
        id: `reducciones.prevision-social.${titular}`,
        titulo: `Reducción por aportaciones a sistemas de previsión social (${titular})`,
        formula: `reducción = excesos anteriores + aportaciones del ejercicio ≤ min(${new Decimal(porcentaje).mul(100).toString()} % de rendimientos netos del trabajo y actividades, importe absoluto) y ≤ base disponible${porProcedencia ? "; los excesos y aportaciones del contribuyente, solo dentro del importe base" : ""}${reduccionColectivoDependencia > 0 ? " + primas seguro colectivo de dependencia (límite adicional 5.000 €)" : ""}`,
        importesCentimos: {
          rendimientosNetosTrabajoYActividades:
            rendimientosNetosTrabajoYActividadesCentimos,
          limitePorcentual,
          limiteAbsoluto: composicion.limiteAbsoluto,
          aportacionesDelEjercicio: composicion.totalAportaciones,
          aportacionesDelEjercicioReducibles: composicion.reducibleAbsoluto,
          excesosAnterioresAplicables: totalPendiente(aplicables),
          excesosAnterioresFueraDePlazo: totalPendiente(fueraDePlazo),
          excesosAnterioresAplicados: excesosAplicados,
          ...(aplicacion.excesosPropiosAplicados === undefined
            ? {}
            : {
                excesosAnterioresDelContribuyenteAplicados:
                  aplicacion.excesosPropiosAplicados,
              }),
          aportacionesDelEjercicioAplicadas: aplicadasDelEjercicio,
          ...(reduccionColectivoDependencia > 0
            ? { seguroColectivoDependencia: reduccionColectivoDependencia }
            : {}),
          excesoDelEjercicioTrasladable: excesoDelEjercicio,
          excedeLimiteAbsolutoSinTraslado:
            composicion.totalAportaciones -
            composicion.reducibleAbsoluto +
            porLimiteAbsoluto,
          excesosCaducados: totalPendiente(caducadas),
          baseDisponible: base,
          reduccion,
        },
        parametros: [regimen, reglaExcesos],
        referencias:
          reduccionColectivoDependencia > 0
            ? [REFERENCIAS.seguroColectivoDependencia]
            : [],
        verificaciones,
      }),
    } satisfies PrevisionSocialCalculada
  })
