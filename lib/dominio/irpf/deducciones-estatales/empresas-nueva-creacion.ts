import Decimal from "decimal.js"

import type { SuscripcionEmpresa } from "./entrada"
import { empresas as E, type EvidenciaBoe } from "./evidencias"
import { evidenciaSoloEstatal } from "./reparto"
import {
  desdeCentimos,
  fmt,
  minimo,
  ninguno,
  porcentajeDe,
  sumar,
  type ResultadoDeduccion,
} from "./resultado"
import { consignar, paso, type Vigencia } from "./traza"

// Inversión en empresas de nueva o reciente creación (art. 68.1 desde la Ley
// 14/2013). Solo minora la cuota íntegra estatal (art. 67.1.a).

interface RegimenEmpresas {
  readonly desde: string
  readonly porcentaje: Decimal
  readonly baseMaxima: Decimal
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
  readonly vigencia: Vigencia
}

export const regimenEmpresas = (ejercicio: number): RegimenEmpresas | null => {
  const regimen = (
    desde: string,
    porcentaje: number,
    baseMaxima: number,
    evidencias: ReadonlyArray<EvidenciaBoe>,
    redaccion: string,
    efectosHasta: string | null
  ): RegimenEmpresas => ({
    desde,
    porcentaje: new Decimal(porcentaje),
    baseMaxima: new Decimal(baseMaxima),
    evidencias,
    vigencia: {
      ejercicio,
      redaccion,
      efectosDesde: desde,
      efectosHasta,
      historial: [],
    },
  })
  if (ejercicio === 2012) return null
  if (ejercicio <= 2014) {
    return regimen(
      ejercicio === 2013 ? "2013-09-29" : "2014-01-01",
      20,
      50000,
      [E.alta2013, E.entradaEnVigor2013, E.porcentaje2013, E.base2013],
      "Art. 68.1 LIRPF añadido por la Ley 14/2013, art. 27.4 (en vigor el 29-9-2013)",
      "2017-12-31"
    )
  }
  if (ejercicio <= 2017) {
    return regimen(
      `${ejercicio}-01-01`,
      20,
      50000,
      [E.porcentaje2015, E.base2015],
      "Art. 68.1 LIRPF en la redacción de la Ley 26/2014",
      "2017-12-31"
    )
  }
  if (ejercicio <= 2022) {
    return regimen(
      `${ejercicio}-01-01`,
      30,
      60000,
      [E.efectos2018, E.porcentaje2018, E.base2018],
      "Art. 68.1.1.º LIRPF en la redacción de la Ley 6/2018, art. 66 (efectos 1-1-2018)",
      "2022-12-31"
    )
  }
  return ejercicio === 2026
    ? regimen(
        "2026-01-01",
        50,
        100000,
        [E.efectos2023, E.porcentaje2026, E.base2026],
        "Art. 68.1 LIRPF en la redacción de la Ley 28/2022, DF 3.ª.4 (efectos 1-1-2023)",
        null
      )
    : regimen(
        `${ejercicio}-01-01`,
        50,
        100000,
        [E.efectos2023, E.porcentaje2023, E.base2023],
        "Art. 68.1 LIRPF en la redacción de la Ley 28/2022, DF 3.ª.4 (efectos 1-1-2023)",
        null
      )
}

export const calcularEmpresasNuevaCreacion = (
  ejercicio: number,
  suscripciones: ReadonlyArray<SuscripcionEmpresa>
): ResultadoDeduccion => {
  const regimen = regimenEmpresas(ejercicio)
  if (regimen === null) {
    return {
      _tag: "NoAplicable",
      clave: "empresas-nueva-creacion",
      motivo:
        "En 2012 el art. 68.1 regulaba la vivienda habitual; la deducción por empresas de nueva creación nace con la Ley 14/2013.",
      pasos: [
        paso({
          id: "empresas.no-vigente",
          descripcion: "Deducción no vigente en 2012",
          formula: "art. 68.1 añadido por la Ley 14/2013",
          resultado: "no aplicable",
          evidencias: [E.alta2013],
          vigencia: {
            ejercicio,
            redaccion: "Art. 68.1 LIRPF (vivienda habitual) en 2012",
            efectosDesde: null,
            efectosHasta: null,
            historial: [],
          },
        }),
      ],
    }
  }

  const fin = `${ejercicio}-12-31`
  const enPlazo = suscripciones.filter(
    (s) => s.fecha >= regimen.desde && s.fecha <= fin
  )
  const fuera = suscripciones.filter((s) => !enPlazo.includes(s))
  const suma = sumar(enPlazo.map((s) => desdeCentimos(s.importeCentimos)))
  const base = minimo(suma, regimen.baseMaxima)
  const deduccion = porcentajeDe(base, regimen.porcentaje)

  if (base.isZero()) {
    return {
      _tag: "NoAplicable",
      clave: "empresas-nueva-creacion",
      motivo: `Sin suscripciones entre ${regimen.desde} y ${fin}.`,
      pasos: [],
    }
  }

  return {
    _tag: "Calculada",
    clave: "empresas-nueva-creacion",
    grupo: "articulo-67-1",
    estatal: consignar(deduccion),
    autonomica: ninguno,
    pasos: [
      paso({
        id: "empresas.base",
        descripcion: `Suscripciones entre ${regimen.desde} y ${fin}, con base máxima de ${fmt(regimen.baseMaxima)} €`,
        formula: `min(${fmt(suma)}, ${fmt(regimen.baseMaxima)})${fuera.length > 0 ? `; ${fuera.length} suscripciones fuera de plazo excluidas` : ""}`,
        resultado: fmt(base),
        evidencias: regimen.evidencias,
        vigencia: regimen.vigencia,
      }),
      paso({
        id: "empresas.deduccion",
        descripcion: "Deducción íntegramente estatal (art. 67.1.a)",
        formula: `${fmt(base)} × ${regimen.porcentaje.toString()} %`,
        resultado: fmt(deduccion),
        evidencias: [...regimen.evidencias, evidenciaSoloEstatal(ejercicio)],
        vigencia: regimen.vigencia,
      }),
    ],
    arrastre: null,
  }
}
