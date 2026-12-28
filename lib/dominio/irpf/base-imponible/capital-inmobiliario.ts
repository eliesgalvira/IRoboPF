/**
 * Rendimientos del capital inmobiliario (arts. 22 a 24 LIRPF; arts. 13 y 14
 * RIRPF), inmueble a inmueble: límite conjunto de intereses y reparación con
 * excesos deducibles en los cuatro años siguientes, amortización, reducción
 * por arrendamiento de vivienda según el ejercicio y la fecha del contrato,
 * reducción por irregularidad y rendimiento mínimo en caso de parentesco.
 */
import Decimal from "decimal.js"
import { Result } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { BaseImponibleNoSoportada } from "./errores"
import { esFechaCivil } from "./fechas"
import {
  calcularImputacionInmueble,
  type InmuebleConImputacion,
} from "./imputacion-rentas-inmobiliarias"
import {
  aplicarFactor,
  aplicarFraccion,
  parteNoNegativa,
  sumarCentimos,
  type Centimos,
} from "./importes"
import { reducirRendimientosIrregulares } from "./irregulares"
import {
  ANIOS_COMPENSACION_SALDOS_NEGATIVOS,
  coeficienteAmortizacionInmuebles,
  LIMITE_CONTRATOS_DT_38_2,
  PORCENTAJES_LEY_12_2023,
  REFERENCIAS,
  reduccionIrregularesCapitalInmobiliario,
  referenciasGastosInmobiliario,
  regimenReduccionArrendamientoVivienda,
  TESTIGOS_AEAT,
  type RegimenReduccionArrendamientoVivienda,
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

export interface ElementoAmortizable {
  /** Mayor de coste de adquisición satisfecho o valor catastral, sin el suelo. */
  readonly baseAmortizacionCentimos: Centimos
  /** Parte del año en que el elemento produce rendimientos; por defecto, el año entero. */
  readonly fraccionAnio?: {
    readonly numerador: number
    readonly denominador: number
  }
}

export interface ContratoArrendamientoVivienda {
  readonly fechaCelebracion: string
  /** Número de arrendatarios; por defecto, 1. */
  readonly arrendatarios?: number
  /**
   * 2012-2014 (art. 23.2.2.º y disp. trans. 19.ª): arrendatarios de 18 a 30
   * años (35 si el contrato con ellos es anterior a 2011) con rendimientos
   * netos del trabajo o de actividades superiores al IPREM.
   */
  readonly arrendatariosConReduccionDel100?: number
  /** Ley 12/2023: vivienda situada en zona de mercado residencial tensionado. */
  readonly zonaMercadoTensionado?: boolean
  /**
   * Ley 12/2023, obligatorio en zona tensionada: el contrato respeta el
   * límite de renta del art. 17.6 LAU. Si lo incumple, no hay reducción
   * (art. 23.2, penúltimo párrafo).
   */
  readonly cumpleLimiteRentaArt17_6LAU?: boolean
  /** Ley 12/2023: nuevo contrato del mismo arrendador con renta inicial rebajada más de un 5 %. */
  readonly rentaRebajadaMasDel5PorCiento?: boolean
  /** Ley 12/2023: el contribuyente alquila la vivienda por primera vez. */
  readonly primerArrendamiento?: boolean
  /** Ley 12/2023: arrendatarios de 18 a 35 años. */
  readonly arrendatariosDe18a35Anios?: number
  /** Ley 12/2023: arrendataria una Administración o entidad sin fines lucrativos para alquiler social, o vivienda con renta limitada por un programa público. */
  readonly alquilerSocialOProgramaPublico?: boolean
  /** Ley 12/2023: rehabilitación del art. 41.1 RIRPF terminada en los dos años anteriores al contrato. */
  readonly rehabilitacionEnLosDosAniosAnteriores?: boolean
  /** Disp. trans. 38.ª: fecha en que se cumple el plazo mínimo de cinco años si el contrato se prorroga tácitamente. */
  readonly finPlazoMinimoProrrogaTacita?: string
}

export type UsoInmuebleArrendado =
  | {
      readonly _tag: "Vivienda"
      readonly contrato: ContratoArrendamientoVivienda
    }
  | { readonly _tag: "OtroUso" }

export interface InmuebleArrendado {
  readonly id: string
  readonly rendimientoIntegroCentimos: Centimos
  readonly interesesYGastosFinanciacionCentimos: Centimos
  readonly reparacionYConservacionCentimos: Centimos
  /** Excesos de intereses y reparación de ejercicios anteriores (art. 23.1.a.1.º). */
  readonly excesosPendientes?: ReadonlyArray<PartidaPendiente>
  /** Tributos, comunidad, seguros, servicios de terceros, saldos de dudoso cobro y demás gastos sin límite. */
  readonly otrosGastosDeduciblesCentimos: Centimos
  readonly elementosAmortizables?: ReadonlyArray<ElementoAmortizable>
  /** Amortización de bienes muebles cedidos con el inmueble (tabla simplificada, art. 14.2.b RIRPF). */
  readonly amortizacionBienesMueblesCentimos?: Centimos
  readonly uso: UsoInmuebleArrendado
  /** Período de generación superior a dos años o notoriamente irregular (art. 23.3). */
  readonly irregular?: boolean
  /** Arrendatario cónyuge o pariente hasta el tercer grado: datos del art. 85 para el mínimo del art. 24. */
  readonly arrendatarioPariente?: Omit<InmuebleConImputacion, "id">
}

export interface InmuebleArrendadoCalculado {
  readonly id: string
  readonly gastosFinanciacionYConservacionAplicadosCentimos: Centimos
  readonly amortizacionCentimos: Centimos
  readonly rendimientoNetoCentimos: Centimos
  readonly reduccionArrendamientoViviendaCentimos: Centimos
  readonly reduccionIrregularCentimos: Centimos
  readonly rendimientoNetoReducidoCentimos: Centimos
  readonly rendimientoComputableCentimos: Centimos
  readonly excesosPendientes: ReadonlyArray<PartidaPendiente>
  readonly excesosCaducados: ReadonlyArray<PartidaPendiente>
}

export interface CapitalInmobiliarioCalculado {
  readonly inmuebles: ReadonlyArray<InmuebleArrendadoCalculado>
  /** Suma de rendimientos computables, que integra la renta general. */
  readonly totalCentimos: Centimos
  readonly pasos: ReadonlyArray<PasoTraza>
}

const NOTA_PRORRATEO_AMORTIZACION =
  "Prorrateo temporal de la amortización: el art. 14.2.a RIRPF fija el 3 por ciento anual sin regla expresa de prorrateo; se sigue la práctica del Manual AEAT."

const factorLey12_2023 = (
  contrato: ContratoArrendamientoVivienda
): { readonly factor: Decimal; readonly supuesto: string } => {
  if (
    contrato.zonaMercadoTensionado === true &&
    contrato.cumpleLimiteRentaArt17_6LAU === false
  ) {
    return {
      factor: new Decimal(0),
      supuesto:
        "art. 23.2, penúltimo párrafo: contrato en zona tensionada que incumple el límite de renta del art. 17.6 LAU",
    }
  }
  if (
    contrato.zonaMercadoTensionado === true &&
    contrato.rentaRebajadaMasDel5PorCiento === true
  ) {
    return {
      factor: PORCENTAJES_LEY_12_2023.zonaTensionadaConRebaja,
      supuesto: "art. 23.2.a): zona tensionada y renta rebajada más de un 5 %",
    }
  }
  const restante =
    contrato.rehabilitacionEnLosDosAniosAnteriores === true
      ? PORCENTAJES_LEY_12_2023.rehabilitacion
      : PORCENTAJES_LEY_12_2023.general
  if (contrato.alquilerSocialOProgramaPublico === true) {
    return {
      factor: PORCENTAJES_LEY_12_2023.incrementada,
      supuesto: "art. 23.2.b).2.º: alquiler social o programa público",
    }
  }
  const arrendatarios = contrato.arrendatarios ?? 1
  const jovenes = contrato.arrendatariosDe18a35Anios ?? 0
  if (
    contrato.primerArrendamiento === true &&
    contrato.zonaMercadoTensionado === true &&
    jovenes > 0
  ) {
    const fraccion = new Decimal(jovenes).div(arrendatarios)
    return {
      factor: fraccion
        .mul(PORCENTAJES_LEY_12_2023.incrementada)
        .plus(new Decimal(1).minus(fraccion).mul(restante)),
      supuesto: `art. 23.2.b).1.º: primer arrendamiento en zona tensionada a ${jovenes} de ${arrendatarios} arrendatarios de 18 a 35 años; el resto al ${restante.mul(100).toString()} %`,
    }
  }
  return {
    factor: restante,
    supuesto:
      contrato.rehabilitacionEnLosDosAniosAnteriores === true
        ? "art. 23.2.c): rehabilitación en los dos años anteriores"
        : "art. 23.2.d): resto de arrendamientos",
  }
}

const factorReduccionVivienda = (
  regimen: Exclude<
    RegimenReduccionArrendamientoVivienda,
    { readonly _tag: "RegimenRealDecretoLey29_2026" }
  >,
  contrato: ContratoArrendamientoVivienda,
  rendimientoNeto: Centimos
): {
  readonly factor: Decimal
  readonly base: Centimos
  readonly supuesto: string
} => {
  if (regimen._tag === "Reduccion60SobreRendimientoPositivo") {
    return {
      factor: regimen.porcentaje,
      base: parteNoNegativa(rendimientoNeto),
      supuesto: "60 % sobre el rendimiento neto positivo",
    }
  }
  if (regimen._tag === "ReduccionEscalonadaLey12_2023") {
    const ley12 = factorLey12_2023(contrato)
    return {
      factor: ley12.factor,
      base: parteNoNegativa(rendimientoNeto),
      supuesto: ley12.supuesto,
    }
  }
  const arrendatarios = contrato.arrendatarios ?? 1
  const jovenes = contrato.arrendatariosConReduccionDel100 ?? 0
  // Art. 16.2 RIRPF: sin incremento al 100 % si el rendimiento neto es negativo.
  const conDerecho = rendimientoNeto < 0 ? 0 : jovenes
  const fraccion = new Decimal(conDerecho).div(arrendatarios)
  return {
    factor: fraccion
      .mul(regimen.porcentajeArrendatarioJoven)
      .plus(new Decimal(1).minus(fraccion).mul(regimen.porcentajeGeneral)),
    base: rendimientoNeto,
    supuesto:
      conDerecho > 0
        ? `60 % con 100 % para ${conDerecho} de ${arrendatarios} arrendatarios jóvenes, sobre el rendimiento neto positivo`
        : jovenes > 0
          ? "60 % sobre el rendimiento neto negativo, sin el incremento al 100 % por arrendatarios jóvenes (art. 16.2 RIRPF)"
          : "60 % sobre el rendimiento neto, positivo o negativo",
  }
}

const reduccionArrendamientoVivienda = (
  anio: AnioFiscal,
  inmueble: InmuebleArrendado,
  rendimientoNeto: Centimos
): Result.Result<
  {
    readonly reduccion: Centimos
    readonly paso: PasoTraza | undefined
  },
  BaseImponibleNoSoportada
> => {
  if (inmueble.uso._tag === "OtroUso") {
    return Result.succeed({ reduccion: 0, paso: undefined })
  }
  const contrato = inmueble.uso.contrato
  const fechasInvalidas = [
    contrato.fechaCelebracion,
    contrato.finPlazoMinimoProrrogaTacita,
  ].filter(
    (fecha): fecha is string => fecha !== undefined && !esFechaCivil(fecha)
  )
  if (fechasInvalidas.length > 0) {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo: `Inmueble ${inmueble.id}: ${fechasInvalidas.map((fecha) => `«${fecha}»`).join(" y ")} no es una fecha civil con formato AAAA-MM-DD; el régimen de la reducción depende de la fecha del contrato.`,
        precepto: "art. 23.2 y disp. trans. 38.ª LIRPF",
      })
    )
  }
  const regimen = regimenReduccionArrendamientoVivienda(
    anio,
    contrato.fechaCelebracion
  )

  if (
    anio === 2026 &&
    contrato.finPlazoMinimoProrrogaTacita !== undefined &&
    contrato.finPlazoMinimoProrrogaTacita > LIMITE_CONTRATOS_DT_38_2
  ) {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo: `Inmueble ${inmueble.id}: prórroga tácita con plazo mínimo cumplido después del 1-12-2026; la reducción del 80 por ciento depende del índice de precios y de la condición de gran tenedor.`,
        precepto:
          "disp. trans. 38.ª y art. 23.2 LIRPF (Real Decreto-ley 29/2026)",
      })
    )
  }

  const valor = regimen.valor
  if (valor._tag === "RegimenRealDecretoLey29_2026") {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo: `Inmueble ${inmueble.id}: contrato celebrado después del 1-12-2026; su reducción (100 a 15 por ciento) depende del índice de precios de referencia, la renta anterior y la condición de gran tenedor.`,
        precepto: "art. 23.2 LIRPF según el Real Decreto-ley 29/2026",
      })
    )
  }

  const zonaTensionadaLey12_2023 =
    valor._tag === "ReduccionEscalonadaLey12_2023" &&
    contrato.zonaMercadoTensionado === true
  if (
    zonaTensionadaLey12_2023 &&
    contrato.cumpleLimiteRentaArt17_6LAU === undefined
  ) {
    return Result.fail(
      new BaseImponibleNoSoportada({
        motivo: `Inmueble ${inmueble.id}: contrato en zona de mercado residencial tensionado sin indicar si respeta el límite de renta del art. 17.6 LAU; si lo incumple no hay reducción.`,
        precepto: "art. 23.2 LIRPF (Ley 12/2023) y art. 17.6 LAU",
      })
    )
  }

  const { factor, base, supuesto } = factorReduccionVivienda(
    valor,
    contrato,
    rendimientoNeto
  )
  const reduccion = aplicarFactor(base, factor)

  return Result.succeed({
    reduccion,
    paso: construirPaso({
      anio,
      id: `capital-inmobiliario.${inmueble.id}.reduccion-vivienda`,
      titulo: `Reducción por arrendamiento de vivienda ${inmueble.id}`,
      formula: `reducción = ${valor._tag === "Reduccion60O100SobreRendimientoNeto" ? "rendimiento neto" : "max(0, rendimiento neto)"} × ${factor.mul(100).toDecimalPlaces(4).toString()} % (${supuesto}); contrato de ${contrato.fechaCelebracion}`,
      importesCentimos: { baseReduccion: base, reduccion },
      parametros: [regimen],
      referencias: zonaTensionadaLey12_2023
        ? [REFERENCIAS.limiteRentaZonaTensionada]
        : [],
      notas: [
        "Se asume que el rendimiento se declara en autoliquidación presentada antes de cualquier procedimiento de comprobación (requisito del art. 23.2).",
      ],
    }),
  })
}

const amortizacionInmueble = (
  anio: AnioFiscal,
  inmueble: InmuebleArrendado
): {
  readonly amortizacion: Centimos
  readonly verificaciones: ReadonlyArray<Verificacion>
} => {
  const coeficiente = coeficienteAmortizacionInmuebles(anio).valor
  const elementos = inmueble.elementosAmortizables ?? []
  const prorrateado = elementos.some(
    (elemento) =>
      elemento.fraccionAnio !== undefined &&
      elemento.fraccionAnio.numerador !== elemento.fraccionAnio.denominador
  )
  const amortizacionElementos = sumarCentimos(
    elementos.map((elemento) =>
      elemento.fraccionAnio === undefined
        ? aplicarFactor(elemento.baseAmortizacionCentimos, coeficiente)
        : aplicarFraccion(
            aplicarFactor(elemento.baseAmortizacionCentimos, coeficiente),
            elemento.fraccionAnio.numerador,
            elemento.fraccionAnio.denominador
          )
    )
  )

  return {
    amortizacion:
      amortizacionElementos + (inmueble.amortizacionBienesMueblesCentimos ?? 0),
    verificaciones: prorrateado
      ? [pendienteVerificacion(NOTA_PRORRATEO_AMORTIZACION)]
      : [],
  }
}

interface InmueblePrevio {
  readonly inmueble: InmuebleArrendado
  readonly rendimientoNeto: Centimos
  readonly reduccionVivienda: Centimos
  readonly calculoParcial: Omit<
    InmuebleArrendadoCalculado,
    | "reduccionArrendamientoViviendaCentimos"
    | "reduccionIrregularCentimos"
    | "rendimientoNetoReducidoCentimos"
    | "rendimientoComputableCentimos"
  >
  readonly pasos: ReadonlyArray<PasoTraza>
}

const calcularInmueblePrevio = (
  anio: AnioFiscal,
  inmueble: InmuebleArrendado
): Result.Result<InmueblePrevio, BaseImponibleNoSoportada> =>
  Result.gen(function* () {
    const referencias = referenciasGastosInmobiliario(anio)
    const limite = parteNoNegativa(inmueble.rendimientoIntegroCentimos)
    const { aplicables, fueraDePlazo } = separarPorPlazo(
      inmueble.excesosPendientes ?? [],
      anio,
      ANIOS_COMPENSACION_SALDOS_NEGATIVOS
    )
    const pendientes = aplicarEnOrden(aplicables, limite)
    const corrientes =
      inmueble.interesesYGastosFinanciacionCentimos +
      inmueble.reparacionYConservacionCentimos
    const corrientesAplicados = Math.min(
      corrientes,
      limite - pendientes.aplicadoCentimos
    )
    const excesoDelEjercicio = corrientes - corrientesAplicados
    const { arrastrables, caducadas } = separarArrastrables(
      [
        ...pendientes.restantes,
        ...(excesoDelEjercicio > 0
          ? [{ anioOrigen: anio, importeCentimos: excesoDelEjercicio }]
          : []),
      ],
      anio,
      ANIOS_COMPENSACION_SALDOS_NEGATIVOS
    )
    const gastosLimitados = pendientes.aplicadoCentimos + corrientesAplicados
    const { amortizacion, verificaciones } = amortizacionInmueble(
      anio,
      inmueble
    )
    const rendimientoNeto =
      inmueble.rendimientoIntegroCentimos -
      gastosLimitados -
      inmueble.otrosGastosDeduciblesCentimos -
      amortizacion

    const pasoGastos = construirPaso({
      anio,
      id: `capital-inmobiliario.${inmueble.id}.rendimiento-neto`,
      titulo: `Rendimiento neto del capital inmobiliario ${inmueble.id}`,
      formula:
        "intereses y reparación (primero los excesos de años anteriores) ≤ rendimiento íntegro; rendimiento neto = íntegro − gastos limitados − otros gastos − amortización (3 % de la base sin suelo)",
      importesCentimos: {
        rendimientoIntegro: inmueble.rendimientoIntegroCentimos,
        excesosAnterioresAplicados: pendientes.aplicadoCentimos,
        interesesYReparacionDelEjercicio: corrientes,
        interesesYReparacionAplicados: corrientesAplicados,
        excesoDelEjercicioPendiente: excesoDelEjercicio,
        excesosFueraDePlazo: totalPendiente(fueraDePlazo),
        excesosCaducados: totalPendiente(caducadas),
        otrosGastos: inmueble.otrosGastosDeduciblesCentimos,
        amortizacion,
        rendimientoNeto,
      },
      parametros: [coeficienteAmortizacionInmuebles(anio)],
      referencias: [...referencias, REFERENCIAS.excesosGastosInmobiliario],
      testigos: [TESTIGOS_AEAT.gastosFinanciacionPendientesPrimero],
      verificaciones,
    })

    const vivienda = yield* reduccionArrendamientoVivienda(
      anio,
      inmueble,
      rendimientoNeto
    )

    return {
      inmueble,
      rendimientoNeto,
      reduccionVivienda: vivienda.reduccion,
      calculoParcial: {
        id: inmueble.id,
        gastosFinanciacionYConservacionAplicadosCentimos: gastosLimitados,
        amortizacionCentimos: amortizacion,
        rendimientoNetoCentimos: rendimientoNeto,
        excesosPendientes: arrastrables,
        excesosCaducados: caducadas,
      },
      pasos:
        vivienda.paso === undefined
          ? [pasoGastos]
          : [pasoGastos, vivienda.paso],
    }
  })

export const calcularCapitalInmobiliario = (
  anio: AnioFiscal,
  inmuebles: ReadonlyArray<InmuebleArrendado>
): Result.Result<CapitalInmobiliarioCalculado, BaseImponibleNoSoportada> =>
  Result.gen(function* () {
    const previos: Array<InmueblePrevio> = []
    for (const inmueble of inmuebles) {
      previos.push(yield* calcularInmueblePrevio(anio, inmueble))
    }

    const reglaIrregulares = reduccionIrregularesCapitalInmobiliario(anio)
    const irregulares = previos.filter(
      (previo) => previo.inmueble.irregular === true
    )
    const reducciones = yield* reducirRendimientosIrregulares(
      irregulares.map((previo) => ({
        id: previo.inmueble.id,
        rendimientoNetoCentimos:
          previo.rendimientoNeto - previo.reduccionVivienda,
      })),
      reglaIrregulares.valor,
      "art. 23.3 LIRPF"
    )

    const calculados = previos.map((previo) => {
      const reduccionIrregular = reducciones.get(previo.inmueble.id) ?? 0
      const rendimientoNetoReducido =
        previo.rendimientoNeto - previo.reduccionVivienda - reduccionIrregular
      const pariente =
        previo.inmueble.arrendatarioPariente === undefined
          ? undefined
          : calcularImputacionInmueble(anio, {
              id: `${previo.inmueble.id}.minimo-parentesco`,
              ...previo.inmueble.arrendatarioPariente,
            })
      const rendimientoComputable =
        pariente === undefined
          ? rendimientoNetoReducido
          : Math.max(
              rendimientoNetoReducido,
              pariente.imputacion.imputacionCentimos
            )

      const pasos: ReadonlyArray<PasoTraza> = [
        ...previo.pasos,
        ...(reduccionIrregular > 0
          ? [
              construirPaso({
                anio,
                id: `capital-inmobiliario.${previo.inmueble.id}.reduccion-irregular`,
                titulo: `Reducción por irregularidad ${previo.inmueble.id}`,
                formula: `reducción = (rendimiento neto − reducción por vivienda) × ${reglaIrregulares.valor.porcentaje.mul(100).toString()} %`,
                importesCentimos: {
                  baseReduccion:
                    previo.rendimientoNeto - previo.reduccionVivienda,
                  reduccionIrregular,
                },
                parametros: [reglaIrregulares],
              }),
            ]
          : []),
        ...(pariente === undefined
          ? []
          : [
              construirPaso({
                anio,
                id: `capital-inmobiliario.${previo.inmueble.id}.minimo-parentesco`,
                titulo: `Rendimiento mínimo por parentesco ${previo.inmueble.id}`,
                formula:
                  "rendimiento computable = max(rendimiento neto reducido, renta del art. 85)",
                importesCentimos: {
                  rendimientoNetoReducido,
                  rentaImputableArticulo85:
                    pariente.imputacion.imputacionCentimos,
                  rendimientoComputable,
                },
                parametros: [],
                referencias: [
                  REFERENCIAS.parentesco,
                  ...pariente.paso.referencias,
                ],
                testigos: [
                  TESTIGOS_AEAT.casoParentesco,
                  ...pariente.paso.testigos,
                ],
                notas: pariente.paso.notas,
                verificaciones: [pariente.paso.verificacion],
              }),
            ]),
      ]

      return {
        calculado: {
          ...previo.calculoParcial,
          reduccionArrendamientoViviendaCentimos: previo.reduccionVivienda,
          reduccionIrregularCentimos: reduccionIrregular,
          rendimientoNetoReducidoCentimos: rendimientoNetoReducido,
          rendimientoComputableCentimos: rendimientoComputable,
        } satisfies InmuebleArrendadoCalculado,
        pasos,
      }
    })

    return {
      inmuebles: calculados.map(({ calculado }) => calculado),
      totalCentimos: sumarCentimos(
        calculados.map(
          ({ calculado }) => calculado.rendimientoComputableCentimos
        )
      ),
      pasos: calculados.flatMap(({ pasos }) => pasos),
    }
  })
