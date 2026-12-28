/**
 * Rendimientos del capital mobiliario (arts. 25, 26 y 46.a LIRPF).
 *
 * Los de los apartados 1, 2 y 3 del art. 25 integran la renta del ahorro,
 * salvo la parte de los del apartado 2 cedidos a una entidad vinculada que
 * exceda del triple de sus fondos propios en la parte que corresponda a la
 * participación del contribuyente, que va a la renta general como los del
 * apartado 4.
 *
 * En 2012-2014 los dividendos y participaciones en beneficios del art.
 * 25.1.a) y b) están exentos hasta 1.500 euros anuales (art. 7.y LIRPF),
 * salvo los de instituciones de inversión colectiva y los afectados por la
 * transmisión de valores homogéneos del segundo párrafo de esa letra. La
 * exención se resta del rendimiento íntegro y los gastos de administración y
 * depósito se deducen después (Modelo 100 de 2013, casillas 023 y 029).
 */
import Decimal from "decimal.js"
import { Result } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { BaseImponibleNoSoportada } from "./errores"
import {
  aplicarFactor,
  parteNoNegativa,
  sumarCentimos,
  type Centimos,
} from "./importes"
import { reducirRendimientosIrregulares } from "./irregulares"
import {
  limiteExencionDividendos,
  participacionPresuntaEntidadVinculada,
  REFERENCIAS,
  reduccionIrregularesCapitalMobiliario,
  referenciasCapitalMobiliario,
} from "./normativa"
import { construirPaso, type PasoTraza } from "./traza"

export type ClaseRendimientoCapitalMobiliario =
  /** Art. 25.1: participación en fondos propios de entidades. */
  | "participacion-fondos-propios"
  /** Art. 25.2: cesión a terceros de capitales propios. */
  | "cesion-capitales-propios"
  /** Art. 25.3: operaciones de capitalización, seguros de vida o invalidez y rentas por imposición de capitales. */
  | "capitalizacion-y-seguros"
  /** Art. 25.4: propiedad intelectual o industrial, asistencia técnica, arrendamiento de bienes muebles, negocios o minas, subarrendamientos y cesión de la imagen. */
  | "otros-apartado-4"

export type ParticipacionEnEntidadVinculada =
  | {
      readonly _tag: "ParticipacionSocioEntidad"
      /** Porcentaje de participación del contribuyente (0 a 100). */
      readonly porcentaje: number
    }
  | { readonly _tag: "VinculacionNoSocietaria" }

export interface CesionAEntidadVinculada {
  readonly capitalesPropiosCedidosCentimos: Centimos
  /** Fondos propios del balance del último ejercicio cerrado antes del devengo. */
  readonly fondosPropiosEntidadCentimos: Centimos
  readonly participacion: ParticipacionEnEntidadVinculada
}

export type RentaAsegurada =
  | {
      /** Art. 25.3.a).2.º LIRPF: renta vitalicia inmediata (40/35/28/24/20/8 % según edad). */
      readonly _tag: "VitaliciaInmediata"
      readonly anualidadCentimos: Centimos
      readonly edadPerceptorConstitucion: number
    }
  | {
      /** Art. 25.3.a).3.º LIRPF: renta temporal inmediata (12/16/20/25 % según duración). */
      readonly _tag: "TemporalInmediata"
      readonly anualidadCentimos: Centimos
      readonly duracionAnios: number
    }

export interface RendimientoCapitalMobiliario {
  readonly id: string
  readonly clase: ClaseRendimientoCapitalMobiliario
  /** Puede ser negativo (p. ej. transmisión o amortización de activos del art. 25.2). */
  readonly rendimientoIntegroCentimos: Centimos
  /** Solo apartado 3: si se aporta, calcula el íntegro con los porcentajes del art. 25.3.a).2.º y 3.º. */
  readonly rentaAsegurada?: RentaAsegurada
  /**
   * Art. 26.1.a: gastos de administración y depósito de valores negociables
   * (apartados 1 a 3); art. 26.1.b: gastos necesarios y deterioro (apartado 4).
   */
  readonly gastosDeduciblesCentimos: Centimos
  /** Solo apartado 4: período de generación superior a dos años o notoriamente irregular (art. 26.2). */
  readonly irregular?: boolean
  /** Solo apartado 2. */
  readonly cesionAEntidadVinculada?: CesionAEntidadVinculada
  /**
   * Solo apartado 1 y obligatorio en 2012-2014 (art. 7.y): `true` si son
   * dividendos o participaciones en beneficios del art. 25.1.a) o b) que no
   * distribuye una institución de inversión colectiva ni proceden de valores
   * adquiridos en los dos meses (un año si no cotizan) anteriores al pago con
   * transmisión de valores homogéneos en el mismo plazo posterior.
   */
  readonly elegibleExencionDividendos?: boolean
}

export interface RendimientoCapitalMobiliarioCalculado {
  readonly id: string
  readonly clase: ClaseRendimientoCapitalMobiliario
  /** Parte del rendimiento íntegro exenta por el art. 7.y (2012-2014). */
  readonly exentoCentimos: Centimos
  readonly rendimientoNetoCentimos: Centimos
  readonly aRentaGeneralCentimos: Centimos
  readonly aRentaAhorroCentimos: Centimos
}

export interface CapitalMobiliarioCalculado {
  readonly rendimientos: ReadonlyArray<RendimientoCapitalMobiliarioCalculado>
  readonly reduccionIrregularesCentimos: Centimos
  /** Rendimiento neto reducido que integra la base imponible general. */
  readonly rentaGeneralCentimos: Centimos
  /** Saldo de rendimientos del ahorro (puede ser negativo). */
  readonly saldoRentaAhorroCentimos: Centimos
  readonly pasos: ReadonlyArray<PasoTraza>
}

const parteVinculadaARentaGeneral = (
  anio: AnioFiscal,
  rendimientoNeto: Centimos,
  cesion: CesionAEntidadVinculada
) => {
  const presunta = participacionPresuntaEntidadVinculada(anio)
  const participacion =
    cesion.participacion._tag === "ParticipacionSocioEntidad"
      ? new Decimal(cesion.participacion.porcentaje).div(100)
      : presunta.valor
  // Con fondos propios nulos o negativos no hay capital cedido dentro del
  // límite: todo el rendimiento va a la general, nunca más del 100 %.
  const limite = Decimal.max(
    0,
    new Decimal(cesion.fondosPropiosEntidadCentimos).mul(3).mul(participacion)
  )
  const exceso = Decimal.max(
    0,
    new Decimal(cesion.capitalesPropiosCedidosCentimos).minus(limite)
  )
  const fraccionGeneral =
    cesion.capitalesPropiosCedidosCentimos > 0
      ? exceso.div(cesion.capitalesPropiosCedidosCentimos)
      : new Decimal(0)

  return {
    aRentaGeneral: aplicarFactor(rendimientoNeto, fraccionGeneral),
    limiteCapitales: limite
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toNumber(),
    excesoCapitales: exceso
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toNumber(),
    parametroPresunta:
      cesion.participacion._tag === "VinculacionNoSocietaria" ? [presunta] : [],
  }
}

const porcentajeRentaVitalicia = (edad: number): bigint => {
  if (edad < 40) return 40n
  if (edad <= 49) return 35n
  if (edad <= 59) return 28n
  if (edad <= 65) return 24n
  if (edad <= 69) return 20n
  return 8n
}

const porcentajeRentaTemporal = (duracionAnios: number): bigint => {
  if (duracionAnios <= 5) return 12n
  if (duracionAnios <= 10) return 16n
  if (duracionAnios <= 15) return 20n
  return 25n
}

const integroEfectivoCapitalMobiliario = (
  rendimiento: RendimientoCapitalMobiliario
): { readonly integro: Centimos; readonly esRentaAsegurada: boolean } => {
  if (
    rendimiento.clase !== "capitalizacion-y-seguros" ||
    rendimiento.rentaAsegurada === undefined
  ) {
    return {
      integro: rendimiento.rendimientoIntegroCentimos,
      esRentaAsegurada: false,
    }
  }
  const renta = rendimiento.rentaAsegurada
  const pct =
    renta._tag === "VitaliciaInmediata"
      ? porcentajeRentaVitalicia(renta.edadPerceptorConstitucion)
      : porcentajeRentaTemporal(renta.duracionAnios)
  const anualidad = BigInt(Math.max(0, renta.anualidadCentimos))
  const integro = Number((anualidad * pct * 2n + 100n) / 200n)
  return { integro, esRentaAsegurada: true }
}

export const calcularCapitalMobiliario = (
  anio: AnioFiscal,
  rendimientos: ReadonlyArray<RendimientoCapitalMobiliario>
): Result.Result<CapitalMobiliarioCalculado, BaseImponibleNoSoportada> =>
  Result.gen(function* () {
    const referencias = referenciasCapitalMobiliario(anio)
    const referenciasRenta = [
      REFERENCIAS.rentaGeneral,
      anio <= 2012
        ? REFERENCIAS.rentaAhorro2009
        : anio <= 2014
          ? REFERENCIAS.rentaAhorro2013
          : REFERENCIAS.rentaAhorro2015,
    ]

    const exencion = limiteExencionDividendos(anio)
    const limiteExencion = exencion.valor
    const exentos: Array<Centimos> = []
    for (const rendimiento of rendimientos) {
      if (
        limiteExencion === undefined ||
        rendimiento.clase !== "participacion-fondos-propios"
      ) {
        exentos.push(0)
        continue
      }
      if (rendimiento.elegibleExencionDividendos === undefined) {
        return yield* Result.fail(
          new BaseImponibleNoSoportada({
            motivo: `Rendimiento ${rendimiento.id}: en ${anio} los dividendos y participaciones en beneficios están exentos hasta 1.500 euros salvo los de instituciones de inversión colectiva o con transmisión de valores homogéneos; falta indicar si es elegible.`,
            precepto: "art. 7.y) LIRPF",
          })
        )
      }
      exentos.push(
        rendimiento.elegibleExencionDividendos
          ? Math.min(
              parteNoNegativa(rendimiento.rendimientoIntegroCentimos),
              limiteExencion - sumarCentimos(exentos)
            )
          : 0
      )
    }

    const calculados = rendimientos.map((rendimiento, indice) => {
      const exento = exentos[indice] ?? 0
      const { integro, esRentaAsegurada } =
        integroEfectivoCapitalMobiliario(rendimiento)
      const rendimientoNeto =
        integro - exento - rendimiento.gastosDeduciblesCentimos
      const vinculada =
        rendimiento.clase === "cesion-capitales-propios" &&
        rendimiento.cesionAEntidadVinculada !== undefined
          ? parteVinculadaARentaGeneral(
              anio,
              rendimientoNeto,
              rendimiento.cesionAEntidadVinculada
            )
          : undefined
      const aRentaGeneral =
        rendimiento.clase === "otros-apartado-4"
          ? rendimientoNeto
          : (vinculada?.aRentaGeneral ?? 0)
      const calculado: RendimientoCapitalMobiliarioCalculado = {
        id: rendimiento.id,
        clase: rendimiento.clase,
        exentoCentimos: exento,
        rendimientoNetoCentimos: rendimientoNeto,
        aRentaGeneralCentimos: aRentaGeneral,
        aRentaAhorroCentimos: rendimientoNeto - aRentaGeneral,
      }
      const paso = construirPaso({
        anio,
        id: `capital-mobiliario.${rendimiento.id}`,
        titulo: `Rendimiento del capital mobiliario ${rendimiento.id}`,
        formula:
          vinculada === undefined
            ? esRentaAsegurada
              ? "rendimiento íntegro = anualidad × porcentaje legal (art. 25.3.a.2.º/3.º LIRPF); a la renta del ahorro"
              : exento > 0
                ? "rendimiento neto = íntegro − exento del art. 7.y (hasta 1.500 euros anuales) − gastos deducibles; a la renta del ahorro"
                : "rendimiento neto = íntegro − gastos deducibles; apartados 1 a 3 del art. 25 a la renta del ahorro, apartado 4 a la general"
            : "parte general = rendimiento neto × max(0, capitales cedidos − max(0, 3 × fondos propios × participación)) / capitales cedidos",
        importesCentimos: {
          rendimientoIntegro: integro,
          ...(exento > 0 ? { exentoArticulo7y: exento } : {}),
          gastosDeducibles: rendimiento.gastosDeduciblesCentimos,
          rendimientoNeto,
          ...(vinculada === undefined
            ? {}
            : {
                limiteCapitalesTripleFondosPropios: vinculada.limiteCapitales,
                excesoCapitalesCedidos: vinculada.excesoCapitales,
              }),
          aRentaGeneral,
          aRentaAhorro: calculado.aRentaAhorroCentimos,
        },
        parametros: [
          ...(vinculada?.parametroPresunta ?? []),
          ...(rendimiento.clase === "participacion-fondos-propios" &&
          limiteExencion !== undefined
            ? [exencion]
            : []),
        ],
        referencias: [
          ...referencias,
          ...referenciasRenta,
          ...(esRentaAsegurada ? [REFERENCIAS.rentasVitaliciasYTemporales] : []),
        ],
      })
      return { calculado, paso, irregular: rendimiento.irregular === true }
    })

    const regla = reduccionIrregularesCapitalMobiliario(anio)
    const irregulares = calculados
      .filter(
        ({ calculado, irregular }) =>
          irregular && calculado.clase === "otros-apartado-4"
      )
      .map(({ calculado }) => ({
        id: calculado.id,
        rendimientoNetoCentimos: calculado.rendimientoNetoCentimos,
      }))
    const reducciones = yield* reducirRendimientosIrregulares(
      irregulares,
      regla.valor,
      "art. 26.2 LIRPF"
    )
    const reduccionIrregulares = sumarCentimos([...reducciones.values()])
    const rentaGeneralPrevia = sumarCentimos(
      calculados.map(({ calculado }) => calculado.aRentaGeneralCentimos)
    )
    const saldoRentaAhorro = sumarCentimos(
      calculados.map(({ calculado }) => calculado.aRentaAhorroCentimos)
    )

    const pasoTotales = construirPaso({
      anio,
      id: "capital-mobiliario.totales",
      titulo: "Capital mobiliario: renta general reducida y saldo del ahorro",
      formula:
        "renta general = Σ partes generales − reducción del art. 26.2; saldo del ahorro = Σ partes del ahorro",
      importesCentimos: {
        rentaGeneralPrevia,
        reduccionIrregulares,
        rentaGeneral: rentaGeneralPrevia - reduccionIrregulares,
        saldoRentaAhorro,
      },
      parametros: irregulares.length > 0 ? [regla] : [],
      referencias,
    })

    return {
      rendimientos: calculados.map(({ calculado }) => calculado),
      reduccionIrregularesCentimos: reduccionIrregulares,
      rentaGeneralCentimos: rentaGeneralPrevia - reduccionIrregulares,
      saldoRentaAhorroCentimos: saldoRentaAhorro,
      pasos: [...calculados.map(({ paso }) => paso), pasoTotales],
    }
  })
