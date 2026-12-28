/**
 * Integración y compensación de rentas (arts. 47 a 49 LIRPF, disp. adic. 12.ª
 * y disp. trans. 7.ª) en dos fases por base, como el Manual AEAT:
 *
 * Base general. Fase 1: los rendimientos e imputaciones se compensan sin
 * límite; el saldo negativo de ganancias y pérdidas se compensa con el saldo
 * positivo de rendimientos hasta el 25 por ciento (10 por ciento en
 * 2013-2014). Fase 2: las pérdidas pendientes de los cuatro años anteriores,
 * de la más antigua a la más reciente, primero con el saldo positivo de
 * ganancias del ejercicio y después con el de rendimientos dentro del mismo
 * límite conjunto.
 *
 * Base del ahorro. Fase 1: compensación cruzada entre rendimientos y
 * ganancias (0 por ciento hasta 2014; 10, 15, 20 y desde 2018 25 por
 * ciento). Fase 2: cada saldo pendiente primero con su propio componente y
 * después, si su origen es de 2015 o posterior, con el otro dentro del
 * límite conjunto.
 */
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  aplicarFactor,
  parteNoNegativa,
  sumarCentimos,
  type Centimos,
} from "./importes"
import {
  ANIOS_COMPENSACION_SALDOS_NEGATIVOS,
  REFERENCIAS,
  regimenCompensacionAhorro,
  regimenCompensacionGeneral,
} from "./normativa"
import {
  aplicarEnOrden,
  separarArrastrables,
  separarPorPlazo,
  totalPendiente,
  type PartidaPendiente,
} from "./partidas-pendientes"
import { construirPaso, pendienteVerificacion, type PasoTraza } from "./traza"

export interface PerdidaGeneralPendiente extends PartidaPendiente {
  /**
   * Orígenes 2013 y 2014: la partida procede de pérdidas por transmisiones
   * integradas en la base general (disp. trans. 7.ª.6 desde 2015).
   */
  readonly derivadaDeTransmisiones?: boolean
}

export interface PartidasPendientesCompensacion {
  /** Saldos negativos de ganancias y pérdidas de la base general (art. 48.b). */
  readonly perdidasGeneral: ReadonlyArray<PerdidaGeneralPendiente>
  /** Saldos negativos de rendimientos del ahorro (art. 49.1.a). */
  readonly rendimientosAhorroNegativos: ReadonlyArray<PartidaPendiente>
  /** Saldos negativos de ganancias y pérdidas del ahorro (art. 49.1.b). */
  readonly perdidasAhorro: ReadonlyArray<PartidaPendiente>
}

export const sinPartidasPendientesCompensacion: PartidasPendientesCompensacion =
  {
    perdidasGeneral: [],
    rendimientosAhorroNegativos: [],
    perdidasAhorro: [],
  }

export interface EntradaIntegracionCompensacion {
  readonly anio: AnioFiscal
  /** Saldo de rendimientos e imputaciones de renta general (art. 48.a); puede ser negativo. */
  readonly saldoRendimientosEImputacionesCentimos: Centimos
  /** Saldo de ganancias y pérdidas de la renta general (art. 48.b). */
  readonly saldoGananciasGeneralCentimos: Centimos
  /** Parte del saldo anterior procedente de transmisiones (solo 2013-2014). */
  readonly saldoGananciasGeneralDeTransmisionesCentimos: Centimos
  /** Saldo de rendimientos del capital mobiliario del ahorro (art. 49.1.a). */
  readonly saldoRendimientosAhorroCentimos: Centimos
  /** Saldo de ganancias y pérdidas del ahorro (art. 49.1.b). */
  readonly saldoGananciasAhorroCentimos: Centimos
  readonly pendientes: PartidasPendientesCompensacion
}

export interface IntegracionCompensacionCalculada {
  readonly baseImponibleGeneralCentimos: Centimos
  readonly baseImponibleAhorroCentimos: Centimos
  readonly pendientesSiguienteEjercicio: PartidasPendientesCompensacion
  readonly caducadas: PartidasPendientesCompensacion
  readonly fueraDePlazo: PartidasPendientesCompensacion
  readonly pasos: ReadonlyArray<PasoTraza>
}

const NOTA_REPARTO_PERDIDAS_TRANSMISION =
  "Reparto del saldo negativo general de 2013-2014 entre la parte procedente de transmisiones y el resto: se imputa a transmisiones hasta su saldo negativo propio (lectura no fijada por la disp. trans. 7.ª.6)."

interface Consumo<P extends PartidaPendiente> {
  readonly aplicado: Centimos
  readonly restantes: ReadonlyArray<P>
}

const consumirConLimite = <P extends PartidaPendiente>(
  partidas: ReadonlyArray<P>,
  disponible: Centimos
): Consumo<P> => {
  const { aplicadoCentimos, restantes } = aplicarEnOrden(partidas, disponible)
  return { aplicado: aplicadoCentimos, restantes }
}

const integrarBaseGeneral = (entrada: EntradaIntegracionCompensacion) => {
  const { anio } = entrada
  const regimen = regimenCompensacionGeneral(anio)
  const rendimientos = entrada.saldoRendimientosEImputacionesCentimos
  const ganancias = entrada.saldoGananciasGeneralCentimos
  const rendimientosPositivos = parteNoNegativa(rendimientos)
  const techoGeneral = aplicarFactor(
    rendimientosPositivos,
    regimen.valor.porcentajeLimite
  )
  const techoConjunto =
    regimen.valor.porcentajePerdidasHasta2012 === undefined
      ? techoGeneral
      : aplicarFactor(
          rendimientosPositivos,
          regimen.valor.porcentajePerdidasHasta2012
        )

  const { aplicables, fueraDePlazo } = separarPorPlazo(
    entrada.pendientes.perdidasGeneral,
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )
  const alAhorro = (partida: PerdidaGeneralPendiente) =>
    regimen.valor.transmisiones2013y2014AlAhorro &&
    partida.derivadaDeTransmisiones === true &&
    (partida.anioOrigen === 2013 || partida.anioOrigen === 2014)
  const pendientesGenerales = aplicables.filter((partida) => !alAhorro(partida))
  const transmisionesAlAhorro: ReadonlyArray<PartidaPendiente> = aplicables
    .filter(alAhorro)
    .map(({ anioOrigen, importeCentimos }) => ({ anioOrigen, importeCentimos }))

  // Fase 1: pérdidas del ejercicio contra rendimientos.
  const compensadaEjercicio =
    ganancias < 0 ? Math.min(-ganancias, techoGeneral, techoConjunto) : 0
  const perdidaNueva = ganancias < 0 ? -ganancias - compensadaEjercicio : 0

  // Fase 2: pérdidas pendientes, primero con ganancias y después con rendimientos.
  const estado = pendientesGenerales.reduce(
    (acumulado, partida) => {
      const conGanancias = Math.min(
        partida.importeCentimos,
        acumulado.gananciasDisponibles
      )
      const resto = partida.importeCentimos - conGanancias
      const anteriorA2013 =
        regimen.valor.porcentajePerdidasHasta2012 !== undefined &&
        partida.anioOrigen <= 2012
      const limite = anteriorA2013
        ? techoConjunto - acumulado.usadoConjunto
        : Math.min(
            techoGeneral - acumulado.usadoGeneral,
            techoConjunto - acumulado.usadoConjunto
          )
      const conRendimientos = Math.min(resto, parteNoNegativa(limite))
      const restante = resto - conRendimientos

      return {
        gananciasDisponibles: acumulado.gananciasDisponibles - conGanancias,
        usadoGeneral:
          acumulado.usadoGeneral + (anteriorA2013 ? 0 : conRendimientos),
        usadoConjunto: acumulado.usadoConjunto + conRendimientos,
        aplicadasConGanancias: acumulado.aplicadasConGanancias + conGanancias,
        aplicadasConRendimientos:
          acumulado.aplicadasConRendimientos + conRendimientos,
        restantes:
          restante > 0
            ? [
                ...acumulado.restantes,
                { ...partida, importeCentimos: restante },
              ]
            : acumulado.restantes,
      }
    },
    {
      gananciasDisponibles: parteNoNegativa(ganancias),
      usadoGeneral: compensadaEjercicio,
      usadoConjunto: compensadaEjercicio,
      aplicadasConGanancias: 0,
      aplicadasConRendimientos: 0,
      restantes: [] as ReadonlyArray<PerdidaGeneralPendiente>,
    }
  )

  const baseImponibleGeneral =
    rendimientos -
    compensadaEjercicio -
    estado.aplicadasConRendimientos +
    estado.gananciasDisponibles

  const partidaTransmisiones2013y2014 =
    (anio === 2013 || anio === 2014) && perdidaNueva > 0
      ? Math.min(
          perdidaNueva,
          parteNoNegativa(-entrada.saldoGananciasGeneralDeTransmisionesCentimos)
        )
      : 0
  const nuevas: ReadonlyArray<PerdidaGeneralPendiente> =
    perdidaNueva === 0
      ? []
      : partidaTransmisiones2013y2014 > 0
        ? [
            ...(perdidaNueva - partidaTransmisiones2013y2014 > 0
              ? [
                  {
                    anioOrigen: anio,
                    importeCentimos:
                      perdidaNueva - partidaTransmisiones2013y2014,
                    derivadaDeTransmisiones: false,
                  },
                ]
              : []),
            {
              anioOrigen: anio,
              importeCentimos: partidaTransmisiones2013y2014,
              derivadaDeTransmisiones: true,
            },
          ]
        : [{ anioOrigen: anio, importeCentimos: perdidaNueva }]
  const { arrastrables, caducadas } = separarArrastrables(
    [...estado.restantes, ...nuevas],
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )

  const pasos = [
    construirPaso({
      anio,
      id: "integracion.general.ejercicio",
      titulo:
        "Base imponible general: integración y compensación del ejercicio",
      formula: `saldo negativo de ganancias y pérdidas compensable hasta el ${regimen.valor.porcentajeLimite.mul(100).toString()} % del saldo positivo de rendimientos e imputaciones`,
      importesCentimos: {
        saldoRendimientosEImputaciones: rendimientos,
        saldoGananciasYPerdidas: ganancias,
        limiteCompensacion: techoGeneral,
        ...(techoConjunto === techoGeneral
          ? {}
          : { limiteConjuntoConPerdidasHasta2012: techoConjunto }),
        perdidasDelEjercicioCompensadas: compensadaEjercicio,
        perdidasDelEjercicioPendientes: perdidaNueva,
      },
      parametros: [regimen],
      referencias: [REFERENCIAS.rentaGeneral],
      verificaciones:
        partidaTransmisiones2013y2014 > 0
          ? [pendienteVerificacion(NOTA_REPARTO_PERDIDAS_TRANSMISION)]
          : [],
    }),
    construirPaso({
      anio,
      id: "integracion.general.pendientes",
      titulo:
        "Base imponible general: compensación de pérdidas de ejercicios anteriores",
      formula:
        "pérdidas pendientes (de la más antigua) con el saldo positivo de ganancias y después con rendimientos dentro del límite conjunto; base imponible general = rendimientos − compensaciones + ganancias restantes",
      importesCentimos: {
        pendientesAplicables: totalPendiente(pendientesGenerales),
        pendientesTrasladadasAlAhorro: totalPendiente(transmisionesAlAhorro),
        pendientesFueraDePlazo: totalPendiente(fueraDePlazo),
        aplicadasConGanancias: estado.aplicadasConGanancias,
        aplicadasConRendimientos: estado.aplicadasConRendimientos,
        pendientesCaducadas: totalPendiente(caducadas),
        baseImponibleGeneral,
      },
      parametros: [regimen],
    }),
  ]

  return {
    baseImponibleGeneral,
    transmisionesAlAhorro,
    arrastrables,
    caducadas,
    fueraDePlazo,
    pasos,
  }
}

const integrarBaseAhorro = (
  entrada: EntradaIntegracionCompensacion,
  transmisionesAlAhorro: ReadonlyArray<PartidaPendiente>
) => {
  const { anio } = entrada
  const regimen = regimenCompensacionAhorro(anio)
  const porcentaje = regimen.valor.porcentajeCruzado
  const rendimientos = entrada.saldoRendimientosAhorroCentimos
  const ganancias = entrada.saldoGananciasAhorroCentimos
  const techoContraGanancias = aplicarFactor(
    parteNoNegativa(ganancias),
    porcentaje
  )
  const techoContraRendimientos = aplicarFactor(
    parteNoNegativa(rendimientos),
    porcentaje
  )

  // Fase 1: compensación cruzada del ejercicio.
  const rendimientosCompensados =
    rendimientos < 0 ? Math.min(-rendimientos, techoContraGanancias) : 0
  const gananciasCompensadas =
    ganancias < 0 ? Math.min(-ganancias, techoContraRendimientos) : 0
  const rendimientosNegativosNuevos =
    rendimientos < 0 ? -rendimientos - rendimientosCompensados : 0
  const perdidasNuevas = ganancias < 0 ? -ganancias - gananciasCompensadas : 0
  const rendimientosTrasFase1 =
    parteNoNegativa(rendimientos) - gananciasCompensadas
  const gananciasTrasFase1 =
    parteNoNegativa(ganancias) - rendimientosCompensados

  // Fase 2, primero: cada saldo pendiente con su propio componente.
  const rendimientosPendientes = separarPorPlazo(
    entrada.pendientes.rendimientosAhorroNegativos,
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )
  const perdidasPendientes = separarPorPlazo(
    [...entrada.pendientes.perdidasAhorro, ...transmisionesAlAhorro],
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )
  const propiosRendimientos = consumirConLimite(
    rendimientosPendientes.aplicables,
    rendimientosTrasFase1
  )
  const propiosGanancias = consumirConLimite(
    perdidasPendientes.aplicables,
    gananciasTrasFase1
  )

  // Fase 2, después: compensación cruzada de saldos con origen desde 2015.
  const conCruce = (partida: PartidaPendiente) =>
    partida.anioOrigen >= regimen.valor.primerOrigenConCompensacionCruzada
  const rendimientosRestantesTrasPropios =
    rendimientosTrasFase1 - propiosRendimientos.aplicado
  const gananciasRestantesTrasPropios =
    gananciasTrasFase1 - propiosGanancias.aplicado
  const cruceRendimientos = consumirConLimite(
    propiosRendimientos.restantes.filter(conCruce),
    Math.min(
      gananciasRestantesTrasPropios,
      techoContraGanancias - rendimientosCompensados
    )
  )
  const crucePerdidas = consumirConLimite(
    propiosGanancias.restantes.filter(conCruce),
    Math.min(
      rendimientosRestantesTrasPropios,
      techoContraRendimientos - gananciasCompensadas
    )
  )

  const rendimientosFinales =
    rendimientosRestantesTrasPropios - crucePerdidas.aplicado
  const gananciasFinales =
    gananciasRestantesTrasPropios - cruceRendimientos.aplicado
  const baseImponibleAhorro = rendimientosFinales + gananciasFinales

  const restantesRendimientos = [
    ...propiosRendimientos.restantes.filter((partida) => !conCruce(partida)),
    ...cruceRendimientos.restantes,
    ...(rendimientosNegativosNuevos > 0
      ? [{ anioOrigen: anio, importeCentimos: rendimientosNegativosNuevos }]
      : []),
  ]
  const restantesPerdidas = [
    ...propiosGanancias.restantes.filter((partida) => !conCruce(partida)),
    ...crucePerdidas.restantes,
    ...(perdidasNuevas > 0
      ? [{ anioOrigen: anio, importeCentimos: perdidasNuevas }]
      : []),
  ]
  const rendimientosArrastre = separarArrastrables(
    restantesRendimientos,
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )
  const perdidasArrastre = separarArrastrables(
    restantesPerdidas,
    anio,
    ANIOS_COMPENSACION_SALDOS_NEGATIVOS
  )

  const pasos = [
    construirPaso({
      anio,
      id: "integracion.ahorro.ejercicio",
      titulo:
        "Base imponible del ahorro: integración y compensación del ejercicio",
      formula: porcentaje.isZero()
        ? "rendimientos y ganancias del ahorro se integran por separado, sin compensación cruzada"
        : `compensación cruzada de saldos negativos hasta el ${porcentaje.mul(100).toString()} % del saldo positivo del otro componente`,
      importesCentimos: {
        saldoRendimientos: rendimientos,
        saldoGananciasYPerdidas: ganancias,
        limiteContraGanancias: techoContraGanancias,
        limiteContraRendimientos: techoContraRendimientos,
        rendimientosNegativosCompensados: rendimientosCompensados,
        perdidasCompensadas: gananciasCompensadas,
        rendimientosNegativosPendientes: rendimientosNegativosNuevos,
        perdidasPendientes: perdidasNuevas,
      },
      parametros: [regimen],
    }),
    construirPaso({
      anio,
      id: "integracion.ahorro.pendientes",
      titulo:
        "Base imponible del ahorro: compensación de saldos de ejercicios anteriores",
      formula:
        "saldos pendientes con su propio componente y, si su origen es de 2015 o posterior, con el otro dentro del límite conjunto; base imponible del ahorro = rendimientos restantes + ganancias restantes",
      importesCentimos: {
        rendimientosPendientesAplicables: totalPendiente(
          rendimientosPendientes.aplicables
        ),
        perdidasPendientesAplicables: totalPendiente(
          perdidasPendientes.aplicables
        ),
        perdidasGeneralesTrasladadasDe2013y2014: totalPendiente(
          transmisionesAlAhorro
        ),
        rendimientosPendientesConRendimientos: propiosRendimientos.aplicado,
        perdidasPendientesConGanancias: propiosGanancias.aplicado,
        rendimientosPendientesConGanancias: cruceRendimientos.aplicado,
        perdidasPendientesConRendimientos: crucePerdidas.aplicado,
        pendientesFueraDePlazo: sumarCentimos([
          totalPendiente(rendimientosPendientes.fueraDePlazo),
          totalPendiente(perdidasPendientes.fueraDePlazo),
        ]),
        pendientesCaducadas: sumarCentimos([
          totalPendiente(rendimientosArrastre.caducadas),
          totalPendiente(perdidasArrastre.caducadas),
        ]),
        baseImponibleAhorro,
      },
      parametros: [regimen],
    }),
  ]

  return {
    baseImponibleAhorro,
    rendimientosArrastre,
    perdidasArrastre,
    fueraDePlazo: {
      rendimientos: rendimientosPendientes.fueraDePlazo,
      perdidas: perdidasPendientes.fueraDePlazo,
    },
    pasos,
  }
}

export const integrarYCompensarRentas = (
  entrada: EntradaIntegracionCompensacion
): IntegracionCompensacionCalculada => {
  const general = integrarBaseGeneral(entrada)
  const ahorro = integrarBaseAhorro(entrada, general.transmisionesAlAhorro)

  return {
    baseImponibleGeneralCentimos: general.baseImponibleGeneral,
    baseImponibleAhorroCentimos: ahorro.baseImponibleAhorro,
    pendientesSiguienteEjercicio: {
      perdidasGeneral: general.arrastrables,
      rendimientosAhorroNegativos: ahorro.rendimientosArrastre.arrastrables,
      perdidasAhorro: ahorro.perdidasArrastre.arrastrables,
    },
    caducadas: {
      perdidasGeneral: general.caducadas,
      rendimientosAhorroNegativos: ahorro.rendimientosArrastre.caducadas,
      perdidasAhorro: ahorro.perdidasArrastre.caducadas,
    },
    fueraDePlazo: {
      perdidasGeneral: general.fueraDePlazo,
      rendimientosAhorroNegativos: ahorro.fueraDePlazo.rendimientos,
      perdidasAhorro: ahorro.fueraDePlazo.perdidas,
    },
    pasos: [...general.pasos, ...ahorro.pasos],
  }
}
