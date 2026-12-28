import Decimal from "decimal.js"

import type { EficienciaEnergetica, ExcesoPendiente } from "./entrada"
import { eficiencia as E, type EvidenciaBoe } from "./evidencias"
import {
  CERO,
  desdeCentimos,
  fmt,
  minimo,
  ninguno,
  porcentajeDe,
  sumar,
  type ArrastreRehabilitacion,
  type ResultadoDeduccion,
} from "./resultado"
import {
  consignar,
  paso,
  type Interpretacion,
  type PasoDeduccion,
  type Vigencia,
} from "./traza"

// Obras de mejora de la eficiencia energética de viviendas (DA 50.ª, RDL
// 19/2021). Se resta de la cuota íntegra estatal después de las deducciones
// del art. 68. Los porcentajes y bases no han cambiado desde 2021; las
// prórrogas solo mueven los plazos.

const PRIMER_EJERCICIO = 2021
const BASE_DEMANDA = new Decimal(5000)
const BASE_CONSUMO = new Decimal(7500)
const BASE_REHABILITACION = new Decimal(5000)
const BASE_ACUMULADA = new Decimal(15000)
const EJERCICIOS_ARRASTRE = 4

const HISTORIAL_2025 = [
  "RDL 9/2024 prorrogó a 2025 y el Congreso lo derogó (Resolución de 22-1-2025).",
  "RDL 16/2025 prorrogó a 2026 y fue derogado (Resolución de 27-1-2026).",
  "RDL 2/2026 prorrogó a 2026 y fue derogado (Resolución de 26-2-2026).",
  "RDL 7/2026, art. 36.1, prorroga con efectos 1-1-2025; convalidado por Resolución de 26-3-2026.",
]

const plazoViviendas = (
  ejercicio: number
): {
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
  readonly redaccion: string
  readonly hasta: string
  readonly historial: ReadonlyArray<string>
} => {
  if (ejercicio <= 2022) {
    return {
      evidencias: [E.plazo1Hasta2022, E.plazo2Hasta2022],
      redaccion: "DA 50.ª.1 y 2 en la redacción del RDL 19/2021",
      hasta: "2022-12-31",
      historial: [],
    }
  }
  if (ejercicio === 2023) {
    return {
      evidencias: [E.plazo1Hasta2023, E.plazo2Hasta2023],
      redaccion: "DA 50.ª.1 y 2 prorrogadas por el RDL 18/2022, art. 21",
      hasta: "2023-12-31",
      historial: [],
    }
  }
  if (ejercicio === 2024) {
    return {
      evidencias: [E.plazo1Hasta2024, E.plazo2Hasta2024],
      redaccion: "DA 50.ª.1 y 2 prorrogadas por el RDL 8/2023, art. 16",
      hasta: "2024-12-31",
      historial: [],
    }
  }
  return {
    evidencias: [E.plazo1Hasta2026, E.plazo2Hasta2026, E.prorroga2025],
    redaccion: "DA 50.ª.1 y 2 prorrogadas por el RDL 7/2026, art. 36.1",
    hasta: "2026-12-31",
    historial: HISTORIAL_2025,
  }
}

const periodosRehabilitacion = (ejercicio: number): EvidenciaBoe => {
  if (ejercicio <= 2023) return E.periodos2023
  if (ejercicio === 2024) return E.periodos2024
  return ejercicio === 2025 ? E.periodos2025 : E.periodos2027
}

const ordenDe = (ejercicio: number): EvidenciaBoe =>
  ejercicio === 2026 ? E.orden2026 : E.orden2021

interface Arrastre {
  readonly base: Decimal
  readonly resultado: ArrastreRehabilitacion
  readonly formula: string
  readonly rechazados: boolean
  readonly interpretaciones: ReadonlyArray<Interpretacion>
}

/**
 * Base del apartado 3: pendientes de los cuatro ejercicios anteriores y
 * cantidades del ejercicio, hasta 5.000 € y sin que la base acumulada pase de
 * 15.000 €. Se consumen primero los excesos más antiguos. Un exceso anterior a
 * 2021 se rechaza: solo generan exceso las cantidades satisfechas desde la
 * entrada en vigor del RDL 19/2021, y no produce cuota ni arrastre.
 */
export const arrastreRehabilitacion = (
  ejercicio: number,
  entrada: EficienciaEnergetica["rehabilitacionEdificio"]
): Arrastre => {
  const nacido = (e: ExcesoPendiente) => e.ejercicioOrigen >= PRIMER_EJERCICIO
  const enPlazo = (e: ExcesoPendiente) =>
    e.ejercicioOrigen >= ejercicio - EJERCICIOS_ARRASTRE &&
    e.ejercicioOrigen < ejercicio
  const rechazados = entrada.excesosPendientes.filter((e) => !nacido(e))
  const posibles = entrada.excesosPendientes.filter(nacido)
  const validos = posibles
    .filter(enPlazo)
    .toSorted((a, b) => a.ejercicioOrigen - b.ejercicioOrigen)
  const caducados = posibles.filter((e) => !enPlazo(e))
  const acumuladaPrevia = desdeCentimos(entrada.baseAcumuladaPreviaCentimos)
  const tope = minimo(
    BASE_REHABILITACION,
    Decimal.max(CERO, BASE_ACUMULADA.minus(acumuladaPrevia))
  )
  const cola: ReadonlyArray<ExcesoPendiente> = [
    ...validos,
    {
      ejercicioOrigen: ejercicio,
      centimos: entrada.cantidadesEjercicioCentimos,
    },
  ]
  const { usado, restantes } = cola.reduce<{
    readonly usado: number
    readonly restantes: ReadonlyArray<ExcesoPendiente>
  }>(
    (estado, exceso) => {
      const libre = tope.mul(100).toNumber() - estado.usado
      const toma = Math.min(libre, exceso.centimos)
      const queda = exceso.centimos - toma
      return {
        usado: estado.usado + toma,
        restantes:
          queda > 0
            ? [...estado.restantes, { ...exceso, centimos: queda }]
            : estado.restantes,
      }
    },
    { usado: 0, restantes: [] }
  )
  const base = desdeCentimos(usado)
  const rechazo = rechazados
    .map(
      (e) =>
        `exceso de ${e.ejercicioOrigen} (${fmt(desdeCentimos(e.centimos))}) rechazado por anterior a 2021; `
    )
    .join("")
  return {
    base,
    resultado: {
      excesosPendientes: restantes,
      excesosCaducados: caducados,
      excesosRechazados: rechazados,
      baseAcumuladaCentimos: entrada.baseAcumuladaPreviaCentimos + usado,
    },
    formula: `${rechazo}min(${fmt(sumar(cola.map((e) => desdeCentimos(e.centimos))))}, 5000.00, 15000.00 − ${fmt(acumuladaPrevia)}) = ${fmt(base)}`,
    rechazados: rechazados.length > 0,
    interpretaciones:
      validos.length > 0 && restantes.length > 0
        ? [
            {
              id: "eficiencia-arrastre-fifo",
              regla:
                "Los excesos pendientes se aplican del más antiguo al más reciente y antes que las cantidades del ejercicio.",
              motivo:
                "La DA 50.ª.3 no fija el orden; solo decide qué exceso caduca antes, no el importe del ejercicio.",
            },
          ]
        : [],
  }
}

export const calcularEficienciaEnergetica = (
  ejercicio: number,
  entrada: EficienciaEnergetica
): ResultadoDeduccion => {
  const rehabilitacion = entrada.rehabilitacionEdificio
  const declarado =
    entrada.reduccionDemandaCentimos +
    entrada.mejoraConsumoCentimos +
    rehabilitacion.cantidadesEjercicioCentimos +
    rehabilitacion.excesosPendientes.reduce((t, e) => t + e.centimos, 0)
  if (ejercicio < PRIMER_EJERCICIO || declarado === 0) {
    return {
      _tag: "NoAplicable",
      clave: "eficiencia-energetica",
      motivo:
        ejercicio < PRIMER_EJERCICIO
          ? "La DA 50.ª se añade por el RDL 19/2021 (desde el 6-10-2021)."
          : "Sin cantidades por obras de eficiencia energética.",
      pasos: [],
    }
  }

  const plazo = plazoViviendas(ejercicio)
  const vigenciaViviendas: Vigencia = {
    ejercicio,
    redaccion: plazo.redaccion,
    efectosDesde: "2021-10-06",
    efectosHasta: plazo.hasta,
    historial: plazo.historial,
  }
  const vigenciaEdificio: Vigencia = {
    ejercicio,
    redaccion:
      "DA 50.ª.3 (RDL 19/2021) con los períodos de su última prórroga aplicable",
    efectosDesde: "2021-10-06",
    efectosHasta: null,
    historial: [],
  }
  const pasos: Array<PasoDeduccion> = []

  const demanda = minimo(
    desdeCentimos(entrada.reduccionDemandaCentimos),
    BASE_DEMANDA
  )
  const consumo = minimo(
    desdeCentimos(entrada.mejoraConsumoCentimos),
    BASE_CONSUMO
  )
  const deduccionDemanda = porcentajeDe(demanda, 20)
  const deduccionConsumo = porcentajeDe(consumo, 40)
  if (entrada.reduccionDemandaCentimos > 0) {
    pasos.push(
      paso({
        id: "eficiencia.demanda",
        descripcion:
          "Reducción de al menos un 7 % de la demanda de calefacción y refrigeración (apartado 1)",
        formula: `min(${fmt(desdeCentimos(entrada.reduccionDemandaCentimos))}, 5000.00) × 20 %`,
        resultado: fmt(deduccionDemanda),
        evidencias: [E.porcentajeDemanda, E.baseDemanda, ...plazo.evidencias],
        vigencia: vigenciaViviendas,
      })
    )
  }
  if (entrada.mejoraConsumoCentimos > 0) {
    pasos.push(
      paso({
        id: "eficiencia.consumo",
        descripcion:
          "Reducción de al menos un 30 % del consumo de energía primaria no renovable o clase A o B (apartado 2)",
        formula: `min(${fmt(desdeCentimos(entrada.mejoraConsumoCentimos))}, 7500.00) × 40 %`,
        resultado: fmt(deduccionConsumo),
        evidencias: [E.baseDemanda, E.baseConsumo, ...plazo.evidencias],
        vigencia: vigenciaViviendas,
      })
    )
  }

  const arrastre = arrastreRehabilitacion(ejercicio, rehabilitacion)
  const deduccionEdificio = porcentajeDe(arrastre.base, 60)
  const hayEdificio =
    rehabilitacion.cantidadesEjercicioCentimos > 0 ||
    rehabilitacion.excesosPendientes.length > 0
  if (hayEdificio) {
    pasos.push(
      paso({
        id: "eficiencia.edificio",
        descripcion:
          "Rehabilitación energética del edificio residencial (apartado 3), con arrastre de cuatro ejercicios",
        formula: `${arrastre.formula}; × 60 %`,
        resultado: fmt(deduccionEdificio),
        evidencias: [
          ...(arrastre.rechazados ? [E.origenRehabilitacion] : []),
          E.porcentajeRehabilitacion,
          E.arrastreRehabilitacion,
          periodosRehabilitacion(ejercicio),
        ],
        interpretaciones: arrastre.interpretaciones,
        vigencia: vigenciaEdificio,
      })
    )
  }

  const partes = [deduccionDemanda, deduccionConsumo, deduccionEdificio]
  pasos.push(
    paso({
      id: "eficiencia.orden",
      descripcion:
        "Se resta de la cuota íntegra estatal después de las deducciones del art. 68",
      formula: partes.map(fmt).join(" + "),
      resultado: fmt(sumar(partes)),
      evidencias: [ordenDe(ejercicio)],
      vigencia: vigenciaViviendas,
    })
  )

  return {
    _tag: "Calculada",
    clave: "eficiencia-energetica",
    grupo: "disposiciones-adicionales",
    estatal: consignar(sumar(partes)),
    autonomica: ninguno,
    pasos,
    arrastre: hayEdificio ? arrastre.resultado : null,
  }
}
