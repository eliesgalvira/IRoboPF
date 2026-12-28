import Decimal from "decimal.js"

import type {
  DeduccionPreviaA2013,
  InversionVivienda,
  ViviendaHabitual,
} from "./entrada"
import { reparto, vivienda, type EvidenciaBoe } from "./evidencias"
import {
  desdeCentimos,
  fmt,
  minimo,
  porcentajeDe,
  sumar,
  type ResultadoDeduccion,
} from "./resultado"
import {
  consignar,
  paso,
  type Interpretacion,
  type PasoDeduccion,
  type Vigencia,
} from "./traza"

// Inversión en vivienda habitual. En 2012 rige el art. 68.1 en la redacción
// del RDL 20/2011; desde 2013 solo la DT 18.ª, que congela los arts. 67.1,
// 68.1, 77.1 y 78 en su redacción a 31 de diciembre de 2012.

const BASE_MAXIMA = new Decimal(9040)
const BASE_MAXIMA_ADECUACION = new Decimal(12080)
const PORCENTAJE_ESTATAL = new Decimal("7.5")
const PORCENTAJE_ADECUACION = new Decimal(10)

const vigenciaDe = (ejercicio: number): Vigencia =>
  ejercicio === 2012
    ? {
        ejercicio,
        redaccion:
          "Art. 68.1 LIRPF en la redacción del RDL 20/2011 (efectos 1-1-2011) y art. 78 en la de la Ley 22/2009",
        efectosDesde: "2011-01-01",
        efectosHasta: "2012-12-31",
        historial: [
          "El RDL 20/2011 suprime con efectos 1-1-2011 la base decreciente de la Ley 39/2010.",
          "La Ley 16/2012 suprime el art. 68.1 con efectos 1-1-2013.",
        ],
      }
    : {
        ejercicio,
        redaccion:
          "DT 18.ª LIRPF (Ley 16/2012, art. 1.9) con remisión a los arts. 67.1, 68.1, 77.1 y 78 a 31-12-2012",
        efectosDesde: "2013-01-01",
        efectosHasta: null,
        historial: [
          "Régimen transitorio para adquisiciones y obras con pagos anteriores a 1-1-2013.",
        ],
      }

interface Admision {
  readonly inversion: InversionVivienda
  readonly admitida: boolean
  readonly motivo: string
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
}

const obrasEnPlazo = (
  ejercicio: number,
  terminacion: "antes-de-2017" | "en-curso" | "posterior"
): boolean =>
  terminacion === "antes-de-2017" ||
  (terminacion === "en-curso" && ejercicio <= 2016)

const admitirTransitoria = (
  ejercicio: number,
  inversion: InversionVivienda
): Admision => {
  switch (inversion._tag) {
    case "AdquisicionOConstruccion":
      return {
        inversion,
        admitida: inversion.anteriorA2013,
        motivo: inversion.anteriorA2013
          ? "Adquirida o con pagos de construcción antes de 1-1-2013."
          : "Adquirida después de 31-12-2012.",
        evidencias: [vivienda.dt18Adquisicion],
      }
    case "RehabilitacionOAmpliacion":
    case "AdecuacionDiscapacidad": {
      const admitida =
        inversion.anteriorA2013 &&
        obrasEnPlazo(ejercicio, inversion.terminacion)
      return {
        inversion,
        admitida,
        motivo: admitida
          ? "Pagos anteriores a 1-1-2013 y obras terminadas o en curso dentro del plazo de 1-1-2017."
          : "Sin pagos anteriores a 1-1-2013 u obras no terminadas antes de 1-1-2017.",
        evidencias: [
          inversion._tag === "RehabilitacionOAmpliacion"
            ? vivienda.dt18Rehabilitacion
            : vivienda.dt18Adecuacion,
        ],
      }
    }
    case "CuentaVivienda":
      return {
        inversion,
        admitida: false,
        motivo:
          "La DT 18.ª.1 no ampara cantidades depositadas en cuentas vivienda desde 2013.",
        evidencias: [vivienda.dt18Remision, vivienda.supresion2013],
      }
  }
}

type RequisitoDeduccionPrevia = {
  readonly formula: string
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
  readonly interpretaciones: ReadonlyArray<Interpretacion>
} & (
  | { readonly _tag: "Cumple" }
  | { readonly _tag: "NoCumple"; readonly motivo: string }
  | { readonly _tag: "Pendiente"; readonly motivo: string }
)

/**
 * Párrafo final de la DT 18.ª.1: deducción practicada antes de 2013, salvo que
 * hubiera resultado de aplicación el art. 68.1.2.º a 31-12-2012. El criterio
 * del TEAC que también admite a quien no pudo deducir por no declarar o por
 * falta de cuota no figura en el BOE y deja el paso pendiente de verificar.
 */
const requisitoDeduccionPrevia = (
  previa: DeduccionPreviaA2013
): RequisitoDeduccionPrevia => {
  switch (previa._tag) {
    case "Practicada":
      return {
        _tag: "Cumple",
        formula: "deducción practicada antes de 1-1-2013 = sí",
        evidencias: [vivienda.dt18DeduccionPrevia],
        interpretaciones: [],
      }
    case "ExcepcionArticulo68_1_2":
      return {
        _tag: "Cumple",
        formula:
          previa.supuesto === "inversion-en-viviendas-anteriores"
            ? "deducción practicada antes de 1-1-2013 = no; art. 68.1.2.º: lo invertido a 31-12-2012 no superaba lo deducido por viviendas anteriores"
            : "deducción practicada antes de 1-1-2013 = no; art. 68.1.2.º: lo invertido a 31-12-2012 no superaba la ganancia exenta por reinversión",
        evidencias: [
          vivienda.dt18DeduccionPrevia,
          previa.supuesto === "inversion-en-viviendas-anteriores"
            ? vivienda.articulo68_1_2Inversion
            : vivienda.articulo68_1_2Reinversion,
        ],
        interpretaciones: [],
      }
    case "SinDeduccionConDerecho":
      return {
        _tag: "Cumple",
        formula:
          previa.supuesto === "sin-obligacion-de-declarar"
            ? "deducción practicada antes de 1-1-2013 = no; sin obligación de declarar"
            : "deducción practicada antes de 1-1-2013 = no; sin cuota íntegra en ningún ejercicio anterior a 2013",
        evidencias: [vivienda.dt18DeduccionPrevia],
        interpretaciones: [
          {
            id: "vivienda-dt18-criterio-teac",
            regla:
              "Cumple el requisito quien no dedujo antes de 2013 por no estar obligado a declarar o, estándolo, por no tener cuota íntegra en ninguno de esos ejercicios.",
            motivo:
              "Criterio del TEAC (Resolución de 22-4-2024, RG 00/00765/2023, unificación de criterio) recogido en el Manual práctico de Renta de la AEAT; el literal de la DT 18.ª.1 solo exceptúa el art. 68.1.2.º.",
          },
        ],
      }
    case "NoPracticada":
      return {
        _tag: "NoCumple",
        motivo:
          "No se practicó la deducción por la vivienda en un ejercicio anterior a 2013 y no concurre la excepción del art. 68.1.2.º (DT 18.ª.1).",
        formula:
          "deducción practicada antes de 1-1-2013 = no; excepción del art. 68.1.2.º = no",
        evidencias: [vivienda.dt18DeduccionPrevia],
        interpretaciones: [],
      }
    case "MotivoDesconocido":
      return {
        _tag: "Pendiente",
        motivo:
          "No consta si la falta de deducción antes de 2013 se debe al art. 68.1.2.º o a otra causa que conserve el derecho (DT 18.ª.1).",
        formula:
          "deducción practicada antes de 1-1-2013 = no; motivo = desconocido",
        evidencias: [vivienda.dt18DeduccionPrevia],
        interpretaciones: [],
      }
  }
}

const esAdecuacion = (inversion: InversionVivienda): boolean =>
  inversion._tag === "AdecuacionDiscapacidad"

export const calcularViviendaHabitual = (
  ejercicio: number,
  entrada: ViviendaHabitual
): ResultadoDeduccion => {
  const vigencia = vigenciaDe(ejercicio)
  const transitoria = ejercicio >= 2013
  const pasos: Array<PasoDeduccion> = []

  if (transitoria) {
    const requisito = requisitoDeduccionPrevia(entrada.deduccionPreviaA2013)
    const pasoRequisito = paso({
      id: "vivienda.requisito-deduccion-previa",
      descripcion:
        "Deducción practicada antes de 2013 o excepción del art. 68.1.2.º",
      formula: requisito.formula,
      resultado:
        requisito._tag === "Cumple"
          ? "requisito cumplido"
          : requisito._tag === "NoCumple"
            ? "no aplicable"
            : "pendiente",
      evidencias: requisito.evidencias,
      interpretaciones: requisito.interpretaciones,
      vigencia,
    })
    if (requisito._tag === "NoCumple") {
      return {
        _tag: "NoAplicable",
        clave: "vivienda-habitual",
        motivo: requisito.motivo,
        pasos: [pasoRequisito],
      }
    }
    if (requisito._tag === "Pendiente") {
      return {
        _tag: "Pendiente",
        clave: "vivienda-habitual",
        causa: requisito.motivo,
        pasos: [pasoRequisito],
      }
    }
    pasos.push(pasoRequisito)
  }

  const admisiones: ReadonlyArray<Admision> = transitoria
    ? entrada.inversiones.map((inversion) =>
        admitirTransitoria(ejercicio, inversion)
      )
    : entrada.inversiones.map((inversion) => ({
        inversion,
        admitida: true,
        motivo: "Ejercicio 2012: art. 68.1 vigente.",
        evidencias: [vivienda.porcentajeEstatal],
      }))

  if (transitoria) {
    pasos.push(
      paso({
        id: "vivienda.requisitos-dt18",
        descripcion: "Inversiones amparadas por el régimen transitorio",
        formula: admisiones
          .map(
            (a) =>
              `${a.inversion._tag} ${fmt(desdeCentimos(a.inversion.cantidadesCentimos))} €: ${a.admitida ? "admitida" : "excluida"} (${a.motivo})`
          )
          .join("; "),
        resultado: `${admisiones.filter((a) => a.admitida).length} de ${admisiones.length} admitidas`,
        evidencias: [...new Set(admisiones.flatMap((a) => a.evidencias))],
        vigencia,
      })
    )
  }

  const admitidas = admisiones.filter((a) => a.admitida)
  if (admitidas.length === 0) {
    return {
      _tag: "NoAplicable",
      clave: "vivienda-habitual",
      motivo: "Ninguna inversión cumple los requisitos de la DT 18.ª.",
      pasos,
    }
  }

  const cantidades = (filtro: (i: InversionVivienda) => boolean) =>
    sumar(
      admitidas
        .filter((a) => filtro(a.inversion))
        .map((a) => desdeCentimos(a.inversion.cantidadesCentimos))
    )
  const sumaGeneral = cantidades((i) => !esAdecuacion(i))
  const sumaAdecuacion = cantidades(esAdecuacion)
  const baseGeneral = minimo(sumaGeneral, BASE_MAXIMA)
  const baseAdecuacion = minimo(sumaAdecuacion, BASE_MAXIMA_ADECUACION)
  const conCuenta = admitidas.some((a) => a.inversion._tag === "CuentaVivienda")

  pasos.push(
    paso({
      id: "vivienda.base",
      descripcion:
        "Base de adquisición, rehabilitación y cuenta vivienda (9.040 €) y base de adecuación (12.080 €, independiente)",
      formula: `min(${fmt(sumaGeneral)}, 9040.00) = ${fmt(baseGeneral)}; min(${fmt(sumaAdecuacion)}, 12080.00) = ${fmt(baseAdecuacion)}`,
      resultado: fmt(baseGeneral.plus(baseAdecuacion)),
      evidencias: [
        vivienda.baseMaxima,
        ...(conCuenta ? [vivienda.cuentaVivienda] : []),
        vivienda.adecuacionBase,
      ],
      vigencia,
    })
  )

  const remision = transitoria ? [vivienda.dt18Remision] : []
  const estatal = porcentajeDe(baseGeneral, PORCENTAJE_ESTATAL).plus(
    porcentajeDe(baseAdecuacion, PORCENTAJE_ADECUACION)
  )
  pasos.push(
    paso({
      id: "vivienda.estatal",
      descripcion: "Deducción estatal (art. 67.1.a en redacción de 2012)",
      formula: `${fmt(baseGeneral)} × 7,5 % + ${fmt(baseAdecuacion)} × 10 %`,
      resultado: fmt(estatal),
      evidencias: [
        vivienda.porcentajeEstatal,
        vivienda.adecuacionPorcentaje,
        reparto.estatalVivienda2010,
        ...remision,
      ],
      vigencia,
    })
  )

  const tramo = entrada.tramoAutonomico
  const [porcentajeGeneral, porcentajeAdecuacion, interpretaciones] =
    tramo._tag === "Supletorio"
      ? [new Decimal("7.5"), new Decimal(10), [] as Array<Interpretacion>]
      : [
          new Decimal(tramo.porcentajeGeneral),
          new Decimal(tramo.porcentajeAdecuacion),
          [
            {
              id: "vivienda-tramo-autonomico-aprobado",
              regla: `Porcentajes aprobados por la Comunidad: ${tramo.porcentajeGeneral} % y ${tramo.porcentajeAdecuacion} % (${tramo.fuente}).`,
              motivo:
                "Los aporta quien llama; este módulo solo verifica los porcentajes supletorios del art. 78.2.",
            },
          ],
        ]
  const autonomica = porcentajeDe(baseGeneral, porcentajeGeneral).plus(
    porcentajeDe(baseAdecuacion, porcentajeAdecuacion)
  )
  pasos.push(
    paso({
      id: "vivienda.autonomica",
      descripcion: "Tramo autonómico (arts. 77.1.a y 78 en redacción de 2012)",
      formula: `${fmt(baseGeneral)} × ${porcentajeGeneral.toString().replace(".", ",")} % + ${fmt(baseAdecuacion)} × ${porcentajeAdecuacion.toString().replace(".", ",")} %`,
      resultado: fmt(autonomica),
      evidencias: [
        vivienda.tramoAutonomicoGeneral,
        vivienda.tramoAutonomicoAdecuacion,
        reparto.autonomicaVivienda2010,
        ...remision,
      ],
      interpretaciones,
      vigencia,
    })
  )

  return {
    _tag: "Calculada",
    clave: "vivienda-habitual",
    grupo: "articulo-67-1",
    estatal: consignar(estatal),
    autonomica: consignar(autonomica),
    pasos,
    arrastre: null,
  }
}
