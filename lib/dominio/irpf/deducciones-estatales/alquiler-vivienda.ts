import Decimal from "decimal.js"

import type { AlquilerViviendaHabitual } from "./entrada"
import { alquiler } from "./evidencias"
import { evidenciaSoloEstatal, evidenciasMitad } from "./reparto"
import {
  CERO,
  desdeCentimos,
  fmt,
  minimo,
  ninguno,
  porcentajeDe,
  repartirPorMitad,
  type ResultadoDeduccion,
} from "./resultado"
import { consignar, paso, type PasoDeduccion, type Vigencia } from "./traza"

// Alquiler de la vivienda habitual. Art. 68.7 hasta 2014 y, desde 2015, la
// DT 15.ª con remisión a la redacción a 31-12-2014: 10,05 % repartido al 50 %
// entre cuotas. En 2026 el RDL 29/2026 añade un art. 68.6 íntegramente
// estatal, incompatible con la DT 15.ª para la misma vivienda (DT 15.ª.3).

interface Parametros {
  readonly limiteBase: Decimal
  readonly umbralBaseFija: Decimal
  readonly baseFija: Decimal
  readonly pendiente: Decimal
  readonly porcentaje: Decimal
}

const ARTICULO_687: Parametros = {
  limiteBase: new Decimal("24107.2"),
  umbralBaseFija: new Decimal("17707.2"),
  baseFija: new Decimal(9040),
  pendiente: new Decimal("1.4125"),
  porcentaje: new Decimal("10.05"),
}

const ARTICULO_686: Parametros = {
  limiteBase: new Decimal("33007.2"),
  umbralBaseFija: new Decimal("23007.2"),
  baseFija: new Decimal(11630),
  pendiente: new Decimal("1.163"),
  porcentaje: new Decimal(10),
}

/** Base máxima según la base imponible; cero si no es inferior al límite. */
export const baseMaximaAlquiler = (
  parametros: Parametros,
  baseImponible: Decimal
): Decimal => {
  if (baseImponible.gte(parametros.limiteBase)) {
    return CERO
  }
  return baseImponible.lte(parametros.umbralBaseFija)
    ? parametros.baseFija
    : parametros.baseFija.minus(
        parametros.pendiente.mul(baseImponible.minus(parametros.umbralBaseFija))
      )
}

export const PARAMETROS_ALQUILER = { ARTICULO_687, ARTICULO_686 } as const

const vigencia687 = (ejercicio: number): Vigencia =>
  ejercicio <= 2014
    ? {
        ejercicio,
        redaccion:
          "Art. 68.7 LIRPF (Ley 39/2010, efectos 1-1-2011), sin cambios hasta su supresión",
        efectosDesde: "2011-01-01",
        efectosHasta: "2014-12-31",
        historial: [
          "La Ley 26/2014 suprime el apartado 7 con efectos 1-1-2015.",
        ],
      }
    : {
        ejercicio,
        redaccion:
          "DT 15.ª LIRPF (Ley 26/2014, art. 1.89) con remisión a los arts. 67.1, 68.7 y 77.1 a 31-12-2014",
        efectosDesde: "2015-01-01",
        efectosHasta: null,
        historial:
          ejercicio === 2026
            ? [
                "El RDL 29/2026 añade la DT 15.ª.3 (incompatibilidad con el nuevo art. 68.6); el RDL 26/2026 que la añadió antes fue derogado el 2-10-2026.",
              ]
            : [],
      }

const VIGENCIA_686: Vigencia = {
  ejercicio: 2026,
  redaccion:
    "Art. 68.6 LIRPF añadido por el RDL 29/2026, art. 6.Segundo.Cuatro",
  efectosDesde: "2026-10-08",
  efectosHasta: null,
  historial: [
    "El RDL 26/2026 lo añadió el 1-10-2026 y el Congreso lo derogó el 2-10-2026.",
    "El RDL 29/2026 lo añade de nuevo con efectos 8-10-2026; convalidado por Resolución de 12-11-2026.",
  ],
}

const noAplicable = (
  motivo: string,
  pasos: ReadonlyArray<PasoDeduccion>
): ResultadoDeduccion => ({
  _tag: "NoAplicable",
  clave: "alquiler-vivienda-habitual",
  motivo,
  pasos,
})

export const calcularAlquilerVivienda = (
  ejercicio: number,
  baseImponible: Decimal,
  entrada: AlquilerViviendaHabitual
): ResultadoDeduccion => {
  const cantidades = desdeCentimos(entrada.cantidadesCentimos)
  const regimen = entrada.regimen

  if (regimen._tag === "Articulo686") {
    if (ejercicio < 2026) {
      return noAplicable(
        "El art. 68.6 (alquiler) solo existe desde el RDL 29/2026.",
        []
      )
    }
    const otraVivienda = regimen.otraVivienda
    const pasoOtraVivienda = paso({
      id: "alquiler.requisito-otra-vivienda",
      descripcion:
        "Sin otra vivienda a menos de 50 km durante la mitad del período, salvo resolución que impida usarla como residencia",
      formula:
        otraVivienda._tag === "SinOtraVivienda"
          ? "otra vivienda a menos de 50 km = no"
          : otraVivienda._tag === "UsoImpedidoPorResolucion"
            ? `otra vivienda a menos de 50 km = sí; uso como residencia impedido por resolución ${otraVivienda.resolucion}`
            : "otra vivienda a menos de 50 km = sí; uso como residencia no impedido",
      resultado:
        otraVivienda._tag === "ConOtraVivienda"
          ? "no aplicable"
          : "requisito cumplido",
      evidencias: [alquiler.articulo686OtraVivienda],
      vigencia: VIGENCIA_686,
    })
    if (otraVivienda._tag === "ConOtraVivienda") {
      return noAplicable(
        "Titularidad de otra vivienda a menos de 50 km durante la mitad del período sin resolución que impida su uso como residencia (art. 68.6).",
        [pasoOtraVivienda]
      )
    }
    const baseMaxima = baseMaximaAlquiler(ARTICULO_686, baseImponible)
    const pasoBase = paso({
      id: "alquiler.base-maxima",
      descripcion: "Base máxima del art. 68.6 según la base imponible",
      formula: baseImponible.gte(ARTICULO_686.limiteBase)
        ? `base imponible ${fmt(baseImponible)} ≥ 33007.20`
        : baseImponible.lte(ARTICULO_686.umbralBaseFija)
          ? `base imponible ${fmt(baseImponible)} ≤ 23007.20 → 11630.00`
          : `11630 − 1,163 × (${fmt(baseImponible)} − 23007.20)`,
      resultado: fmt(baseMaxima),
      evidencias: [
        alquiler.articulo686,
        alquiler.articulo686BaseFija,
        alquiler.articulo686BaseDecreciente,
      ],
      vigencia: VIGENCIA_686,
    })
    if (baseMaxima.isZero()) {
      return noAplicable(
        "La base imponible no es inferior a 33.007,20 € (art. 68.6).",
        [pasoOtraVivienda, pasoBase]
      )
    }
    const base = minimo(cantidades, baseMaxima)
    const deduccion = porcentajeDe(base, ARTICULO_686.porcentaje)
    return {
      _tag: "Calculada",
      clave: "alquiler-vivienda-habitual",
      grupo: "articulo-67-1",
      estatal: consignar(deduccion),
      autonomica: ninguno,
      pasos: [
        pasoOtraVivienda,
        pasoBase,
        paso({
          id: "alquiler.deduccion",
          descripcion:
            "10 % íntegramente estatal (art. 67.1.a); la DT 15.ª deja de aplicarse a esta vivienda",
          formula: `min(${fmt(cantidades)}, ${fmt(baseMaxima)}) × 10 %`,
          resultado: fmt(deduccion),
          evidencias: [
            alquiler.articulo686,
            evidenciaSoloEstatal(ejercicio),
            alquiler.dt15Incompatibilidad,
            alquiler.articulo686Efectos,
            alquiler.articulo686EntradaEnVigor,
          ],
          interpretaciones: [
            {
              id: "alquiler-68-6-efectos-2026",
              regla:
                "Se deducen las cantidades del ejercicio 2026 que declara quien llama.",
              motivo:
                "El art. 68.6 surte efectos desde el 8-10-2026 en un período que empezó el 1-1-2026; el BOE no aclara si cuentan los alquileres pagados antes de esa fecha.",
            },
          ],
          vigencia: VIGENCIA_686,
        }),
      ],
      arrastre: null,
    }
  }

  const vigencia = vigencia687(ejercicio)
  const texto687 =
    ejercicio === 2012
      ? [
          alquiler.articulo687de2012,
          alquiler.articulo687BaseFijade2012,
          alquiler.articulo687BaseDecrecientede2012,
        ]
      : [
          alquiler.articulo687,
          alquiler.articulo687BaseFija,
          alquiler.articulo687BaseDecreciente,
        ]
  const pasos: Array<PasoDeduccion> = []
  if (ejercicio >= 2015) {
    const cumple =
      regimen.contratoYPagosAntesDe2015 && regimen.derechoADeduccionAntesDe2015
    pasos.push(
      paso({
        id: "alquiler.requisitos-dt15",
        descripcion: "Contrato y pagos antes de 2015 con derecho a deducción",
        formula: `contrato y pagos antes de 1-1-2015 = ${regimen.contratoYPagosAntesDe2015 ? "sí" : "no"}; derecho a deducción antes de 2015 = ${regimen.derechoADeduccionAntesDe2015 ? "sí" : "no"}`,
        resultado: cumple ? "régimen transitorio aplicable" : "no aplicable",
        evidencias: [
          alquiler.supresion2015,
          alquiler.dt15Requisito,
          alquiler.dt15DerechoPrevio,
        ],
        vigencia,
      })
    )
    if (!cumple) {
      return noAplicable(
        "No cumple los requisitos del régimen transitorio (DT 15.ª.1).",
        pasos
      )
    }
  }

  const baseMaxima = baseMaximaAlquiler(ARTICULO_687, baseImponible)
  pasos.push(
    paso({
      id: "alquiler.base-maxima",
      descripcion: "Base máxima del art. 68.7 según la base imponible",
      formula: baseImponible.gte(ARTICULO_687.limiteBase)
        ? `base imponible ${fmt(baseImponible)} ≥ 24107.20`
        : baseImponible.lte(ARTICULO_687.umbralBaseFija)
          ? `base imponible ${fmt(baseImponible)} ≤ 17707.20 → 9040.00`
          : `9040 − 1,4125 × (${fmt(baseImponible)} − 17707.20)`,
      resultado: fmt(baseMaxima),
      evidencias: texto687,
      vigencia,
    })
  )
  if (baseMaxima.isZero()) {
    return noAplicable(
      "La base imponible no es inferior a 24.107,20 € (art. 68.7).",
      pasos
    )
  }

  const base = minimo(cantidades, baseMaxima)
  const total = porcentajeDe(base, ARTICULO_687.porcentaje)
  const { estatal, autonomica, interpretaciones } = repartirPorMitad(total)
  pasos.push(
    paso({
      id: "alquiler.deduccion",
      descripcion: "10,05 % repartido al 50 % entre cuota estatal y autonómica",
      formula: `min(${fmt(cantidades)}, ${fmt(baseMaxima)}) × 10,05 % = ${fmt(total)}; 50 % a cada cuota`,
      resultado: `${fmt(desdeCentimos(estatal.centimos))} + ${fmt(desdeCentimos(autonomica.centimos))}`,
      evidencias: [
        texto687[0],
        ...evidenciasMitad(Math.min(ejercicio, 2014)),
        ...(ejercicio >= 2015 ? [alquiler.dt15Remision] : []),
      ],
      interpretaciones,
      vigencia,
    })
  )

  return {
    _tag: "Calculada",
    clave: "alquiler-vivienda-habitual",
    grupo: "articulo-67-1",
    estatal,
    autonomica,
    pasos,
    arrastre: null,
  }
}
