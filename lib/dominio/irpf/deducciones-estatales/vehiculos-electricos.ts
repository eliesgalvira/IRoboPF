import Decimal from "decimal.js"

import type { VehiculoElectrico, VehiculosElectricos } from "./entrada"
import { vehiculos as E, type EvidenciaBoe } from "./evidencias"
import {
  CERO,
  desdeCentimos,
  fmt,
  minimo,
  ninguno,
  porcentajeDe,
  sumar,
  type ResultadoDeduccion,
} from "./resultado"
import { consignar, paso, type PasoDeduccion, type Vigencia } from "./traza"

// Vehículos eléctricos enchufables y de pila de combustible y puntos de
// recarga (DA 58.ª, RDL 5/2023). Solo minora la cuota íntegra estatal, después
// de las deducciones del art. 68. Porcentajes y bases no han cambiado; las
// prórrogas mueven el plazo.

const ENTRADA_EN_VIGOR = "2023-06-30"
const PRIMER_EJERCICIO = 2023
const BASE_VEHICULO = new Decimal(20000)
const BASE_RECARGA = new Decimal(4000)
const PORCENTAJE = 15
const PAGO_A_CUENTA_MINIMO = 25

interface Plazo {
  readonly vehiculo: ReadonlyArray<EvidenciaBoe>
  readonly recarga: ReadonlyArray<EvidenciaBoe>
  readonly vigencia: Vigencia
}

const plazo = (ejercicio: number): Plazo => {
  const vigencia = (
    redaccion: string,
    hasta: string,
    historial: ReadonlyArray<string>
  ): Vigencia => ({
    ejercicio,
    redaccion,
    efectosDesde: ENTRADA_EN_VIGOR,
    efectosHasta: hasta,
    historial,
  })
  if (ejercicio <= 2024) {
    return {
      vehiculo: [E.vehiculoHasta2024],
      recarga: [E.recargaHasta2024],
      vigencia: vigencia(
        "DA 58.ª añadida por el RDL 5/2023, art. 189 (efectos 30-6-2023)",
        "2024-12-31",
        []
      ),
    }
  }
  if (ejercicio === 2025) {
    return {
      vehiculo: [E.vehiculoHasta2025, E.prorroga2025],
      recarga: [E.recargaHasta2025, E.prorroga2025],
      vigencia: vigencia(
        "DA 58.ª prorrogada por el RDL 3/2025, disposición final 1.ª",
        "2025-12-31",
        [
          "RDL 9/2024 prorrogó a 2025 y el Congreso lo derogó (Resolución de 22-1-2025).",
          "RDL 3/2025 prorroga con efectos 1-1-2025; convalidado por el Congreso.",
        ]
      ),
    }
  }
  return {
    vehiculo: [E.vehiculoHasta2026, E.prorroga2026],
    recarga: [E.recargaHasta2026, E.prorroga2026],
    vigencia: vigencia(
      "DA 58.ª prorrogada por el RDL 7/2026, art. 36.2",
      "2026-12-31",
      [
        "RDL 16/2025 prorrogó a 2026 y fue derogado (Resolución de 27-1-2026).",
        "RDL 2/2026 prorrogó a 2026 y fue derogado (Resolución de 26-2-2026).",
        "RDL 7/2026 prorroga con efectos 1-1-2026; convalidado por Resolución de 26-3-2026.",
      ]
    ),
  }
}

const orden = (ejercicio: number): EvidenciaBoe =>
  ejercicio === 2026 ? E.orden2026 : E.orden2023

const anio = (fecha: string): number => Number(fecha.slice(0, 4))

const fechaLegible = (fecha: string): string =>
  `${Number(fecha.slice(8, 10))}-${Number(fecha.slice(5, 7))}-${fecha.slice(0, 4)}`

/**
 * Motivo por el que el vehículo no da derecho en el ejercicio, o null. En la
 * letra a) la adquisición debe caer entre el 30-6-2023 y el final del plazo de
 * la redacción que rige el ejercicio de la matriculación.
 */
const motivoVehiculoExcluido = (
  ejercicio: number,
  vehiculo: VehiculoElectrico,
  finPlazo: string
): string | null => {
  if (vehiculo._tag === "Matriculacion") {
    if (vehiculo.fechaAdquisicion < ENTRADA_EN_VIGOR) {
      return "Adquirido antes de la entrada en vigor del RDL 5/2023 (30-6-2023)."
    }
    if (anio(vehiculo.fechaMatriculacion) !== ejercicio) {
      return "La letra a) se practica en el ejercicio de la matriculación."
    }
    return vehiculo.fechaAdquisicion > finPlazo
      ? `Adquirido después del ${fechaLegible(finPlazo)}, fin del plazo de adquisición de la letra a).`
      : null
  }
  if (vehiculo.fechaPago < ENTRADA_EN_VIGOR) {
    return "Cantidad a cuenta abonada antes del 30-6-2023."
  }
  if (anio(vehiculo.fechaPago) !== ejercicio) {
    return "La letra b) se practica en el ejercicio en que se abona la cantidad a cuenta."
  }
  const minimo25 = porcentajeDe(
    desdeCentimos(vehiculo.valorAdquisicionCentimos),
    PAGO_A_CUENTA_MINIMO
  )
  return desdeCentimos(vehiculo.cantidadACuentaCentimos).gte(minimo25)
    ? null
    : "La cantidad a cuenta no llega al 25 % del valor de adquisición."
}

export const calcularVehiculosElectricos = (
  ejercicio: number,
  entrada: VehiculosElectricos
): ResultadoDeduccion => {
  if (ejercicio < PRIMER_EJERCICIO) {
    return {
      _tag: "NoAplicable",
      clave: "vehiculos-electricos",
      motivo: "La DA 58.ª se añade con efectos desde el 30-6-2023.",
      pasos: [],
    }
  }
  const {
    vehiculo: plazoVehiculo,
    recarga: plazoRecarga,
    vigencia,
  } = plazo(ejercicio)
  const pasos: Array<PasoDeduccion> = []

  const vehiculo = entrada.vehiculo
  const finPlazo = vigencia.efectosHasta ?? `${ejercicio}-12-31`
  const motivo =
    vehiculo === null
      ? null
      : motivoVehiculoExcluido(ejercicio, vehiculo, finPlazo)
  if (
    vehiculo?._tag === "Matriculacion" &&
    motivo === null &&
    vehiculo.fechaAdquisicion > vehiculo.fechaMatriculacion
  ) {
    return {
      _tag: "Pendiente",
      clave: "vehiculos-electricos",
      causa:
        "La fecha de adquisición es posterior a la de matriculación: no consta que se adquiriera un vehículo nuevo matriculado en el ejercicio (DA 58.ª.1.a).",
      pasos: [
        paso({
          id: "vehiculos.vehiculo",
          descripcion: "Fechas de adquisición y matriculación incoherentes",
          formula: `adquisición ${vehiculo.fechaAdquisicion} > matriculación ${vehiculo.fechaMatriculacion}`,
          resultado: "pendiente",
          evidencias: [E.porcentajeVehiculo, ...plazoVehiculo],
          vigencia,
        }),
      ],
    }
  }
  const deduccionVehiculo =
    vehiculo === null || motivo !== null
      ? CERO
      : porcentajeDe(
          minimo(
            desdeCentimos(vehiculo.valorAdquisicionCentimos),
            BASE_VEHICULO
          ),
          PORCENTAJE
        )
  if (vehiculo !== null) {
    const valor = desdeCentimos(vehiculo.valorAdquisicionCentimos)
    pasos.push(
      paso({
        id: "vehiculos.vehiculo",
        descripcion:
          motivo ??
          (vehiculo._tag === "Matriculacion"
            ? "Vehículo eléctrico nuevo matriculado en el ejercicio (letra a)"
            : "Cantidad a cuenta de al menos el 25 % abonada en el ejercicio (letra b)"),
        formula:
          motivo === null
            ? `min(${fmt(valor)}, 20000.00) × 15 %`
            : "sin derecho en el ejercicio",
        resultado: fmt(deduccionVehiculo),
        evidencias: [
          E.porcentajeVehiculo,
          E.baseVehiculo,
          ...(vehiculo._tag === "PagoACuenta" ? [E.pagoACuenta] : []),
          ...plazoVehiculo,
        ],
        vigencia,
      })
    )
  }

  const recarga = desdeCentimos(entrada.puntoRecargaCentimos)
  const deduccionRecarga = porcentajeDe(
    minimo(recarga, BASE_RECARGA),
    PORCENTAJE
  )
  if (entrada.puntoRecargaCentimos > 0) {
    pasos.push(
      paso({
        id: "vehiculos.punto-recarga",
        descripcion:
          "Punto de recarga cuya instalación finaliza en el ejercicio (apartado 3)",
        formula: `min(${fmt(recarga)}, 4000.00) × 15 %`,
        resultado: fmt(deduccionRecarga),
        evidencias: [E.porcentajeRecarga, E.baseRecarga, ...plazoRecarga],
        vigencia,
      })
    )
  }

  const total = sumar([deduccionVehiculo, deduccionRecarga])
  if (total.isZero()) {
    return {
      _tag: "NoAplicable",
      clave: "vehiculos-electricos",
      motivo: motivo ?? "Sin vehículo ni punto de recarga con derecho.",
      pasos,
    }
  }
  pasos.push(
    paso({
      id: "vehiculos.orden",
      descripcion:
        "Se resta de la cuota íntegra estatal después de las deducciones del art. 68",
      formula: `${fmt(deduccionVehiculo)} + ${fmt(deduccionRecarga)}`,
      resultado: fmt(total),
      evidencias: [orden(ejercicio)],
      vigencia,
    })
  )
  return {
    _tag: "Calculada",
    clave: "vehiculos-electricos",
    grupo: "disposiciones-adicionales",
    estatal: consignar(total),
    autonomica: ninguno,
    pasos,
    arrastre: null,
  }
}
