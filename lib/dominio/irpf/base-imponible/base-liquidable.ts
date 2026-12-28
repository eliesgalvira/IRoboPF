/**
 * De base imponible a base liquidable (arts. 50 a 55, 61 bis y 84 LIRPF).
 *
 * Las reducciones se practican exclusivamente y por el orden legal sin que
 * la base liquidable general pueda resultar negativa por ellas; el
 * remanente de las reducciones por tributación conjunta, pensiones
 * compensatorias y (hasta 2014) cuotas a partidos políticos minora la base
 * imponible del ahorro, que tampoco puede resultar negativa. Una base
 * liquidable general negativa (base imponible general negativa) se compensa
 * con las positivas de los cuatro años siguientes (art. 50.3).
 */
import { Result } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { TitularRenta } from "./actividades-economicas"
import { BaseImponibleNoSoportada } from "./errores"
import { parteNoNegativa, sumarCentimos, type Centimos } from "./importes"
import {
  ANIOS_COMPENSACION_SALDOS_NEGATIVOS,
  limiteAportacionesConyuge,
  limiteCuotasPartidosPoliticos,
  ordenReducciones,
  REFERENCIAS,
  reduccionTributacionConjunta,
  type ReduccionBaseImponible,
} from "./normativa"
import {
  aplicarEnOrden,
  separarArrastrables,
  separarPorPlazo,
  totalPendiente,
  type PartidaPendiente,
} from "./partidas-pendientes"
import {
  calcularReduccionPrevisionSocial,
  type AportacionesPrevisionSocial,
  type PrevisionSocialCalculada,
} from "./prevision-social"
import {
  combinarVerificaciones,
  construirPaso,
  pendienteVerificacion,
  type PasoTraza,
} from "./traza"

export type Tributacion =
  | { readonly _tag: "Individual" }
  | { readonly _tag: "ConjuntaBiparental" }
  | {
      readonly _tag: "ConjuntaMonoparental"
      /** El contribuyente convive con el padre o la madre de alguno de los hijos de la unidad familiar. */
      readonly conviveConProgenitorDeAlgunHijo: boolean
    }

export interface AportacionesAFavorDelConyuge {
  /** Aportaciones a sistemas de los que el cónyuge es partícipe, no reducidas por él. */
  readonly importeCentimos: Centimos
  readonly rendimientosNetosTrabajoYActividadesConyugeCentimos: Centimos
}

/** Art. 53 LIRPF: aportaciones a sistemas de previsión social de personas con discapacidad. */
export interface AportacionesPrevisionDiscapacidad {
  /** Aportaciones propias de la persona con discapacidad (límite 24.250 €, prioridad 1). */
  readonly aportacionPropiaCentimos?: Centimos
  /**
   * Aportaciones realizadas por el propio beneficiario con discapacidad cuando
   * quien declara es un pariente (art. 53.2 LIRPF: se reducen en primer lugar
   * antes de prorratear el margen restante entre los parientes aportantes).
   */
  readonly aportacionPropiaBeneficiarioCentimos?: Centimos
  /** Aportaciones realizadas por el contribuyente a favor de un pariente con discapacidad (límite 10.000 € por aportante). */
  readonly aportacionParienteCentimos?: Centimos
  /** Aportaciones de otros parientes a favor del mismo beneficiario para el prorrateo del tope conjunto de 24.250 € (art. 53.1.b y 53.2 LIRPF). */
  readonly otrasAportacionesMismoBeneficiarioCentimos?: Centimos
  /** Excesos no reducidos de los cinco ejercicios anteriores (art. 53.3). */
  readonly excesosPendientes?: ReadonlyArray<PartidaPendiente>
}

/** Art. 54 LIRPF: aportaciones a patrimonios protegidos de personas con discapacidad. */
export interface AportacionesPatrimonioProtegido {
  /** Aportación del contribuyente en el ejercicio (límite 10.000 € por aportante). */
  readonly aportacionCentimos: Centimos
  /** Aportaciones de otros contribuyentes al mismo patrimonio en el ejercicio (tope conjunto 24.250 €, con prorrateo). */
  readonly otrasAportacionesMismoPatrimonioCentimos?: Centimos
  /** Excesos no reducidos de los cuatro ejercicios anteriores (art. 54.4). */
  readonly excesosPendientes?: ReadonlyArray<PartidaPendiente>
}

/** DA 11.ª LIRPF: aportaciones a la mutualidad de previsión social de deportistas profesionales y de alto nivel. */
export interface AportacionesMutualidadDeportistas {
  readonly aportacionCentimos: Centimos
  /** Titular mutualista (en tributación conjunta el límite del art. 84.2.1.º es individual por deportista; por defecto "declarante"). */
  readonly titular?: TitularRenta
  /** Excesos no reducidos de los cinco ejercicios anteriores. */
  readonly excesosPendientes?: ReadonlyArray<PartidaPendiente>
}

export interface EntradaBaseLiquidable {
  readonly anio: AnioFiscal
  readonly tributacion: Tributacion
  readonly baseImponibleGeneralCentimos: Centimos
  readonly baseImponibleAhorroCentimos: Centimos
  /** Rendimientos netos del trabajo (art. 19) y de actividades (antes del art. 32) de cada miembro. */
  readonly rendimientosNetosTrabajoYActividades: Readonly<
    Record<TitularRenta, Centimos>
  >
  /** Aportaciones de cada partícipe; en tributación conjunta, límites individuales (art. 84.2.1.º). */
  readonly previsionSocial: Readonly<
    Partial<Record<TitularRenta, AportacionesPrevisionSocial>>
  >
  readonly aportacionesAFavorDelConyuge?: AportacionesAFavorDelConyuge
  readonly previsionDiscapacidad?: AportacionesPrevisionDiscapacidad
  readonly patrimonioProtegido?: AportacionesPatrimonioProtegido
  readonly mutualidadDeportistas?: AportacionesMutualidadDeportistas
  /** Pensiones compensatorias al cónyuge y anualidades por alimentos (salvo a hijos) fijadas judicialmente. */
  readonly pensionesCompensatoriasCentimos?: Centimos
  /** Cuotas de afiliación y aportaciones a partidos políticos (reducción solo hasta 2014). */
  readonly cuotasPartidosPoliticosCentimos?: Centimos
  readonly basesLiquidablesGeneralesNegativasPendientes: ReadonlyArray<PartidaPendiente>
}

export interface ReduccionAplicada {
  readonly reduccion: ReduccionBaseImponible
  readonly aplicadaEnGeneralCentimos: Centimos
  readonly aplicadaEnAhorroCentimos: Centimos
}

export interface BaseLiquidableCalculada {
  readonly reducciones: ReadonlyArray<ReduccionAplicada>
  readonly previsionSocial: ReadonlyArray<PrevisionSocialCalculada>
  readonly baseLiquidableGeneralCentimos: Centimos
  readonly basesLiquidablesNegativasAplicadasCentimos: Centimos
  readonly baseLiquidableGeneralSometidaAGravamenCentimos: Centimos
  readonly baseLiquidableAhorroCentimos: Centimos
  readonly basesLiquidablesGeneralesNegativasPendientes: ReadonlyArray<PartidaPendiente>
  readonly basesLiquidablesGeneralesNegativasCaducadas: ReadonlyArray<PartidaPendiente>
  readonly excesosPrevisionDiscapacidadPendientes: ReadonlyArray<PartidaPendiente>
  readonly excesosPatrimonioProtegidoPendientes: ReadonlyArray<PartidaPendiente>
  readonly excesosMutualidadDeportistasPendientes: ReadonlyArray<PartidaPendiente>
  readonly pasos: ReadonlyArray<PasoTraza>
}

interface Estado {
  readonly general: Centimos
  readonly ahorro: Centimos
  readonly reducciones: ReadonlyArray<ReduccionAplicada>
  readonly previsionSocial: ReadonlyArray<PrevisionSocialCalculada>
  readonly excesosPrevisionDiscapacidadPendientes: ReadonlyArray<PartidaPendiente>
  readonly excesosPatrimonioProtegidoPendientes: ReadonlyArray<PartidaPendiente>
  readonly excesosMutualidadDeportistasPendientes: ReadonlyArray<PartidaPendiente>
  readonly pasos: ReadonlyArray<PasoTraza>
}

const aplicarConRemanente = (
  estado: Estado,
  importe: Centimos,
  conRemanenteEnAhorro: boolean
) => {
  const enGeneral = Math.min(importe, parteNoNegativa(estado.general))
  const enAhorro = conRemanenteEnAhorro
    ? Math.min(importe - enGeneral, estado.ahorro)
    : 0
  return { enGeneral, enAhorro, sinAplicar: importe - enGeneral - enAhorro }
}

const NOTA_REPARTO_BASE_ENTRE_PARTICIPES =
  "Tributación conjunta con base insuficiente para las reducciones de varios partícipes: se aplican en el orden de entrada; el reparto no está fijado por el art. 84.2.1.º."

export const calcularBaseLiquidable = (
  entrada: EntradaBaseLiquidable
): Result.Result<BaseLiquidableCalculada, BaseImponibleNoSoportada> => {
  const { anio } = entrada
  if (
    entrada.tributacion._tag !== "Individual" &&
    entrada.aportacionesAFavorDelConyuge !== undefined
  ) {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo:
          "Aportaciones a favor del cónyuge en tributación conjunta: el cónyuge reduce las suyas como partícipe de la unidad familiar.",
        precepto: "art. 51.7 y art. 84.2.1.º LIRPF",
      })
    )
  }

  const orden = ordenReducciones(anio)
  const conRemanente = (reduccion: ReduccionBaseImponible) =>
    orden.valor.conRemanenteEnAhorro.includes(reduccion)

  const pasoReduccion = (
    reduccion: ReduccionBaseImponible,
    titulo: string,
    importe: Centimos,
    aplicada: ReturnType<typeof aplicarConRemanente>,
    extra: Omit<
      Parameters<typeof construirPaso>[0],
      "anio" | "id" | "titulo" | "formula" | "importesCentimos"
    >
  ) =>
    construirPaso({
      anio,
      id: `reducciones.${reduccion}`,
      titulo,
      formula: conRemanente(reduccion)
        ? "se aplica a la base imponible general sin hacerla negativa; el remanente minora la del ahorro sin hacerla negativa"
        : "se aplica a la base imponible general sin hacerla negativa",
      importesCentimos: {
        importe,
        aplicadaEnGeneral: aplicada.enGeneral,
        aplicadaEnAhorro: aplicada.enAhorro,
        sinAplicar: aplicada.sinAplicar,
      },
      ...extra,
    })

  const etapaPrevisionSocial = (
    estado: Estado
  ): Result.Result<Estado, BaseImponibleNoSoportada> =>
    Result.gen(function* () {
      const participes = (["declarante", "conyuge"] as const).flatMap(
        (titular) => {
          const aportaciones = entrada.previsionSocial[titular]
          return aportaciones === undefined ? [] : [{ titular, aportaciones }]
        }
      )
      let general = parteNoNegativa(estado.general)
      const calculadas: Array<PrevisionSocialCalculada> = []
      for (const { titular, aportaciones } of participes) {
        const calculada = yield* calcularReduccionPrevisionSocial({
          anio,
          titular,
          aportaciones,
          rendimientosNetosTrabajoYActividadesCentimos:
            entrada.rendimientosNetosTrabajoYActividades[titular],
          baseDisponibleCentimos: general,
        })
        general -= calculada.reduccionCentimos
        calculadas.push(calculada)
      }
      if (calculadas.length === 0) {
        return estado
      }
      const reduccion = sumarCentimos(
        calculadas.map((calculada) => calculada.reduccionCentimos)
      )
      const baseInsuficienteEntreVarios =
        calculadas.length > 1 &&
        general === 0 &&
        calculadas.some((calculada) => calculada.excesosPendientes.length > 0)
      return {
        ...estado,
        general: estado.general - reduccion,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "prevision-social",
            aplicadaEnGeneralCentimos: reduccion,
            aplicadaEnAhorroCentimos: 0,
          },
        ],
        previsionSocial: calculadas,
        pasos: [
          ...estado.pasos,
          ...calculadas.map((calculada) =>
            baseInsuficienteEntreVarios
              ? {
                  ...calculada.paso,
                  verificacion: combinarVerificaciones([
                    calculada.paso.verificacion,
                    pendienteVerificacion(NOTA_REPARTO_BASE_ENTRE_PARTICIPES),
                  ]),
                }
              : calculada.paso
          ),
        ],
      }
    })

  const etapas: Readonly<
    Record<
      Exclude<ReduccionBaseImponible, "prevision-social">,
      (estado: Estado) => Estado
    >
  > = {
    "tributacion-conjunta": (estado) => {
      const { tributacion } = entrada
      if (tributacion._tag === "Individual") {
        return estado
      }
      const modalidad =
        tributacion._tag === "ConjuntaBiparental"
          ? "biparental"
          : "monoparental"
      const parametro = reduccionTributacionConjunta(modalidad)
      const excluida =
        tributacion._tag === "ConjuntaMonoparental" &&
        tributacion.conviveConProgenitorDeAlgunHijo
      const importe = excluida ? 0 : parametro.valor
      const aplicada = aplicarConRemanente(estado, importe, true)
      return {
        ...estado,
        general: estado.general - aplicada.enGeneral,
        ahorro: estado.ahorro - aplicada.enAhorro,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "tributacion-conjunta",
            aplicadaEnGeneralCentimos: aplicada.enGeneral,
            aplicadaEnAhorroCentimos: aplicada.enAhorro,
          },
        ],
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "tributacion-conjunta",
            excluida
              ? "Reducción por tributación conjunta monoparental excluida por convivencia con el otro progenitor"
              : `Reducción por tributación conjunta (unidad ${modalidad})`,
            importe,
            aplicada,
            { parametros: [parametro, orden] }
          ),
        ],
      }
    },
    "prevision-social-conyuge": (estado) => {
      const aportaciones = entrada.aportacionesAFavorDelConyuge
      if (aportaciones === undefined) {
        return estado
      }
      const parametro = limiteAportacionesConyuge(anio)
      const conDerecho =
        aportaciones.rendimientosNetosTrabajoYActividadesConyugeCentimos <
        parametro.valor.umbralRendimientosConyugeCentimos
      const importe = conDerecho
        ? Math.min(aportaciones.importeCentimos, parametro.valor.limiteCentimos)
        : 0
      const aplicada = aplicarConRemanente(estado, importe, false)
      return {
        ...estado,
        general: estado.general - aplicada.enGeneral,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "prevision-social-conyuge",
            aplicadaEnGeneralCentimos: aplicada.enGeneral,
            aplicadaEnAhorroCentimos: 0,
          },
        ],
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "prevision-social-conyuge",
            conDerecho
              ? "Reducción por aportaciones a sistemas de previsión social del cónyuge"
              : "Aportaciones al cónyuge sin reducción: sus rendimientos netos alcanzan 8.000 euros",
            importe,
            aplicada,
            {
              parametros: [parametro],
              notas: [
                "Lo no reducido no se traslada en la declaración del aportante; el traslado de excesos lo solicita el cónyuge partícipe.",
              ],
            }
          ),
        ],
      }
    },
    "prevision-discapacidad": (estado) => {
      const d = entrada.previsionDiscapacidad
      if (d === undefined) return estado
      const LIMITE_CONJUNTO = 2_425_000n // 24.250 €
      const LIMITE_PARIENTE = 1_000_000n // 10.000 €
      const propia = BigInt(parteNoNegativa(d.aportacionPropiaCentimos ?? 0))
      const propiaBeneficiario = BigInt(
        parteNoNegativa(d.aportacionPropiaBeneficiarioCentimos ?? 0)
      )
      const pariente = BigInt(
        parteNoNegativa(d.aportacionParienteCentimos ?? 0)
      )
      const otrasParientes = BigInt(
        parteNoNegativa(d.otrasAportacionesMismoBeneficiarioCentimos ?? 0)
      )
      // Art. 53.1 y 53.2 LIRPF: prioridad a las aportaciones de la propia persona
      // con discapacidad; el margen restante hasta 24.250 € se prorratea de forma
      // proporcional entre todos los parientes aportantes (tope individual 10.000 €).
      const propiaReducible =
        propia < LIMITE_CONJUNTO ? propia : LIMITE_CONJUNTO
      const propiaTotalBeneficiario =
        propiaReducible + propiaBeneficiario < LIMITE_CONJUNTO
          ? propiaReducible + propiaBeneficiario
          : LIMITE_CONJUNTO
      const margenParaParientes = LIMITE_CONJUNTO - propiaTotalBeneficiario
      const parienteTope =
        pariente < LIMITE_PARIENTE ? pariente : LIMITE_PARIENTE
      const totalParientes = parienteTope + otrasParientes
      const parienteReducible =
        parienteTope === 0n || margenParaParientes === 0n
          ? 0n
          : totalParientes <= margenParaParientes
            ? parienteTope
            : (parienteTope * margenParaParientes * 2n + totalParientes) /
              (2n * totalParientes)
      const delEjercicio = Number(propiaReducible + parienteReducible)
      const { aplicables } = separarPorPlazo(
        d.excesosPendientes ?? [],
        anio,
        5
      )
      const disponible = parteNoNegativa(estado.general)
      const capTotal = Math.min(disponible, Number(LIMITE_CONJUNTO))
      const exAplicados = aplicarEnOrden(aplicables, capTotal)
      const restoCap = capTotal - exAplicados.aplicadoCentimos
      const aplicadoEjercicio = Math.min(delEjercicio, restoCap)
      const totalAplicado = exAplicados.aplicadoCentimos + aplicadoEjercicio
      const excesoNuevo = delEjercicio - aplicadoEjercicio
      const { arrastrables } = separarArrastrables(
        [
          ...exAplicados.restantes,
          ...(excesoNuevo > 0
            ? [{ anioOrigen: anio, importeCentimos: excesoNuevo }]
            : []),
        ],
        anio,
        5
      )
      const aplicada = {
        enGeneral: totalAplicado,
        enAhorro: 0,
        sinAplicar: excesoNuevo,
      }
      return {
        ...estado,
        general: estado.general - totalAplicado,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "prevision-discapacidad",
            aplicadaEnGeneralCentimos: totalAplicado,
            aplicadaEnAhorroCentimos: 0,
          },
        ],
        excesosPrevisionDiscapacidadPendientes: arrastrables,
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "prevision-discapacidad",
            "Reducción por aportaciones a sistemas de previsión social de personas con discapacidad (art. 53)",
            delEjercicio + totalPendiente(aplicables),
            aplicada,
            {
              referencias: [REFERENCIAS.previsionSocialDiscapacidad],
            }
          ),
        ],
      }
    },
    "patrimonio-protegido": (estado) => {
      const p = entrada.patrimonioProtegido
      if (p === undefined) return estado
      const LIMITE_CONJUNTO = 2_425_000n // 24.250 €
      const LIMITE_APORTANTE = 1_000_000n // 10.000 €
      const propia = BigInt(parteNoNegativa(p.aportacionCentimos))
      const otras = BigInt(
        parteNoNegativa(p.otrasAportacionesMismoPatrimonioCentimos ?? 0)
      )
      const propiaTopeInd = propia < LIMITE_APORTANTE ? propia : LIMITE_APORTANTE
      const totalAportantes = propiaTopeInd + otras
      // Art. 54.3: si la suma de aportaciones supera 24.250 €, prorrateo proporcional exacto.
      const topeConjuntoPropia =
        totalAportantes <= LIMITE_CONJUNTO
          ? propiaTopeInd
          : (propiaTopeInd * LIMITE_CONJUNTO * 2n + totalAportantes) /
            (2n * totalAportantes)
      const reducibleEjercicio = Number(topeConjuntoPropia)
      const { aplicables } = separarPorPlazo(
        p.excesosPendientes ?? [],
        anio,
        4
      )
      const disponible = parteNoNegativa(estado.general)
      const cap = Math.min(disponible, Number(LIMITE_APORTANTE))
      const exAplicados = aplicarEnOrden(aplicables, cap)
      const aplicadoEjercicio = Math.min(
        reducibleEjercicio,
        cap - exAplicados.aplicadoCentimos
      )
      const totalAplicado = exAplicados.aplicadoCentimos + aplicadoEjercicio
      // Art. 54.4: el exceso (sobre 10.000 € o por insuficiencia de base) se traslada 4 años.
      const excesoNuevo = Number(propia) - aplicadoEjercicio
      const { arrastrables } = separarArrastrables(
        [
          ...exAplicados.restantes,
          ...(excesoNuevo > 0
            ? [{ anioOrigen: anio, importeCentimos: excesoNuevo }]
            : []),
        ],
        anio,
        4
      )
      const aplicada = {
        enGeneral: totalAplicado,
        enAhorro: 0,
        sinAplicar: excesoNuevo,
      }
      return {
        ...estado,
        general: estado.general - totalAplicado,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "patrimonio-protegido",
            aplicadaEnGeneralCentimos: totalAplicado,
            aplicadaEnAhorroCentimos: 0,
          },
        ],
        excesosPatrimonioProtegidoPendientes: arrastrables,
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "patrimonio-protegido",
            "Reducción por aportaciones a patrimonios protegidos de personas con discapacidad (art. 54)",
            Number(propia) + totalPendiente(aplicables),
            aplicada,
            {
              referencias: [REFERENCIAS.patrimonioProtegidoDiscapacidad],
            }
          ),
        ],
      }
    },
    "mutualidad-deportistas": (estado) => {
      const dep = entrada.mutualidadDeportistas
      if (dep === undefined) return estado
      const LIMITE_ANUAL = 2_425_000 // 24.250 €
      // DA 11.ª.1.5.a) y art. 84.2.1.º LIRPF: el límite de rendimientos netos del
      // trabajo y actividades económicas se calcula individualmente para el deportista.
      const titular = dep.titular ?? "declarante"
      const rntRae = parteNoNegativa(
        entrada.rendimientosNetosTrabajoYActividades[titular]
      )
      const topeNormativo = Math.min(LIMITE_ANUAL, rntRae)
      const { aplicables } = separarPorPlazo(
        dep.excesosPendientes ?? [],
        anio,
        5
      )
      const disponible = Math.min(parteNoNegativa(estado.general), topeNormativo)
      const exAplicados = aplicarEnOrden(aplicables, disponible)
      const aportacion = parteNoNegativa(dep.aportacionCentimos)
      const reducible = Math.min(aportacion, LIMITE_ANUAL)
      const aplicadoEjercicio = Math.min(
        reducible,
        disponible - exAplicados.aplicadoCentimos
      )
      const totalAplicado = exAplicados.aplicadoCentimos + aplicadoEjercicio
      const excesoNuevo = reducible - aplicadoEjercicio
      const { arrastrables } = separarArrastrables(
        [
          ...exAplicados.restantes,
          ...(excesoNuevo > 0
            ? [{ anioOrigen: anio, importeCentimos: excesoNuevo }]
            : []),
        ],
        anio,
        5
      )
      const aplicada = {
        enGeneral: totalAplicado,
        enAhorro: 0,
        sinAplicar: excesoNuevo,
      }
      return {
        ...estado,
        general: estado.general - totalAplicado,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "mutualidad-deportistas",
            aplicadaEnGeneralCentimos: totalAplicado,
            aplicadaEnAhorroCentimos: 0,
          },
        ],
        excesosMutualidadDeportistasPendientes: arrastrables,
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "mutualidad-deportistas",
            "Reducción por aportaciones a la mutualidad de previsión social de deportistas profesionales (DA 11.ª)",
            aportacion + totalPendiente(aplicables),
            aplicada,
            {
              referencias: [REFERENCIAS.mutualidadDeportistas],
            }
          ),
        ],
      }
    },
    "pensiones-compensatorias": (estado) => {
      const importe = entrada.pensionesCompensatoriasCentimos ?? 0
      if (importe === 0) {
        return estado
      }
      const aplicada = aplicarConRemanente(
        estado,
        importe,
        conRemanente("pensiones-compensatorias")
      )
      return {
        ...estado,
        general: estado.general - aplicada.enGeneral,
        ahorro: estado.ahorro - aplicada.enAhorro,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "pensiones-compensatorias",
            aplicadaEnGeneralCentimos: aplicada.enGeneral,
            aplicadaEnAhorroCentimos: aplicada.enAhorro,
          },
        ],
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "pensiones-compensatorias",
            "Reducción por pensiones compensatorias y anualidades por alimentos",
            importe,
            aplicada,
            {
              parametros: [orden],
              referencias: [REFERENCIAS.pensionesCompensatorias],
            }
          ),
        ],
      }
    },
    "partidos-politicos": (estado) => {
      const cuotas = entrada.cuotasPartidosPoliticosCentimos ?? 0
      if (cuotas === 0) {
        return estado
      }
      const parametro = limiteCuotasPartidosPoliticos(anio)
      const limite = parametro.valor
      const importe = limite === undefined ? 0 : Math.min(cuotas, limite)
      const aplicada = aplicarConRemanente(
        estado,
        importe,
        conRemanente("partidos-politicos")
      )
      return {
        ...estado,
        general: estado.general - aplicada.enGeneral,
        ahorro: estado.ahorro - aplicada.enAhorro,
        reducciones: [
          ...estado.reducciones,
          {
            reduccion: "partidos-politicos",
            aplicadaEnGeneralCentimos: aplicada.enGeneral,
            aplicadaEnAhorroCentimos: aplicada.enAhorro,
          },
        ],
        pasos: [
          ...estado.pasos,
          pasoReduccion(
            "partidos-politicos",
            limite === undefined
              ? "Cuotas a partidos políticos: sin reducción de la base desde 2015 (art. 61 bis suprimido)"
              : "Reducción por cuotas y aportaciones a partidos políticos (máximo 600 euros)",
            importe,
            aplicada,
            { parametros: [parametro] }
          ),
        ],
      }
    },
  }

  const etapasEnOrden: ReadonlyArray<ReduccionBaseImponible> =
    anio <= 2014
      ? orden.valor.orden
      : [
          ...orden.valor.orden,
          ...(entrada.cuotasPartidosPoliticosCentimos === undefined
            ? []
            : ["partidos-politicos" as const]),
        ]
  let tras: Estado = {
    general: entrada.baseImponibleGeneralCentimos,
    ahorro: parteNoNegativa(entrada.baseImponibleAhorroCentimos),
    reducciones: [],
    previsionSocial: [],
    excesosPrevisionDiscapacidadPendientes: [],
    excesosPatrimonioProtegidoPendientes: [],
    excesosMutualidadDeportistasPendientes: [],
    pasos: [],
  }
  for (const reduccion of etapasEnOrden) {
    if (reduccion === "prevision-social") {
      const siguiente = etapaPrevisionSocial(tras)
      if (Result.isFailure(siguiente)) {
        return Result.fail(siguiente.failure)
      }
      tras = siguiente.success
    } else {
      tras = etapas[reduccion](tras)
    }
  }

  const baseLiquidableGeneral = tras.general
  const { aplicables, fueraDePlazo } = separarPorPlazo(
    entrada.basesLiquidablesGeneralesNegativasPendientes,
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )
  const compensacion = aplicarEnOrden(
    aplicables,
    parteNoNegativa(baseLiquidableGeneral)
  )
  const sometida = baseLiquidableGeneral - compensacion.aplicadoCentimos
  const { arrastrables, caducadas } = separarArrastrables(
    [
      ...compensacion.restantes,
      ...(baseLiquidableGeneral < 0
        ? [{ anioOrigen: anio, importeCentimos: -baseLiquidableGeneral }]
        : []),
    ],
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )

  const pasoBases = construirPaso({
    anio,
    id: "base-liquidable.resultado",
    titulo: "Bases liquidables general y del ahorro",
    formula:
      "base liquidable general = base imponible general − reducciones (sin hacerla negativa por ellas); sometida a gravamen = base liquidable general − bases liquidables generales negativas de los cuatro años anteriores; base liquidable del ahorro = base imponible del ahorro − remanentes",
    importesCentimos: {
      baseImponibleGeneral: entrada.baseImponibleGeneralCentimos,
      baseImponibleAhorro: entrada.baseImponibleAhorroCentimos,
      baseLiquidableGeneral,
      basesNegativasAplicables: totalPendiente(aplicables),
      basesNegativasFueraDePlazo: totalPendiente(fueraDePlazo),
      basesNegativasAplicadas: compensacion.aplicadoCentimos,
      baseLiquidableGeneralSometidaAGravamen: sometida,
      baseLiquidableAhorro: tras.ahorro,
      baseNegativaNueva: baseLiquidableGeneral < 0 ? -baseLiquidableGeneral : 0,
      basesNegativasCaducadas: totalPendiente(caducadas),
    },
    parametros: [orden],
  })

  return Result.succeed({
    reducciones: tras.reducciones,
    previsionSocial: tras.previsionSocial,
    baseLiquidableGeneralCentimos: baseLiquidableGeneral,
    basesLiquidablesNegativasAplicadasCentimos: compensacion.aplicadoCentimos,
    baseLiquidableGeneralSometidaAGravamenCentimos: sometida,
    baseLiquidableAhorroCentimos: tras.ahorro,
    basesLiquidablesGeneralesNegativasPendientes: arrastrables,
    basesLiquidablesGeneralesNegativasCaducadas: caducadas,
    excesosPrevisionDiscapacidadPendientes:
      tras.excesosPrevisionDiscapacidadPendientes,
    excesosPatrimonioProtegidoPendientes:
      tras.excesosPatrimonioProtegidoPendientes,
    excesosMutualidadDeportistasPendientes:
      tras.excesosMutualidadDeportistasPendientes,
    pasos: [...tras.pasos, pasoBases],
  })
}
