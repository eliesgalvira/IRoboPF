import type Decimal from "decimal.js"

import { redondearImporteLiquidado } from "../../dinero/importe-monetario"
import type { EvidenciaBoe } from "./evidencias"

/**
 * `verificado_boe`: cada número del paso sale de literales del BOE cotejados
 * con su captura. `pendiente_verificacion`: el paso depende además de una
 * interpretación que el BOE no fija (reparto de redondeos, orden de arrastres,
 * porcentajes aportados por quien llama) y que falta contrastar con Renta WEB.
 */
export type EstadoVerificacion = "verificado_boe" | "pendiente_verificacion"

export interface Interpretacion {
  readonly id: string
  readonly regla: string
  readonly motivo: string
}

/** Redacción que rige el paso en el ejercicio y por qué rige. */
export interface Vigencia {
  readonly ejercicio: number
  readonly redaccion: string
  readonly efectosDesde: string | null
  readonly efectosHasta: string | null
  /** Prórrogas, derogaciones y convalidaciones que explican la redacción. */
  readonly historial: ReadonlyArray<string>
}

export interface PasoDeduccion {
  readonly id: string
  readonly descripcion: string
  readonly formula: string
  readonly resultado: string
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
  readonly interpretaciones: ReadonlyArray<Interpretacion>
  readonly vigencia: Vigencia
  readonly estado: EstadoVerificacion
}

export const paso = (
  datos: Omit<PasoDeduccion, "estado" | "interpretaciones"> & {
    readonly interpretaciones?: ReadonlyArray<Interpretacion>
  }
): PasoDeduccion => {
  const interpretaciones = datos.interpretaciones ?? []
  return {
    ...datos,
    interpretaciones,
    estado:
      interpretaciones.length === 0
        ? "verificado_boe"
        : "pendiente_verificacion",
  }
}

export const estadoConjunto = (
  pasos: ReadonlyArray<PasoDeduccion>
): EstadoVerificacion =>
  pasos.every((p) => p.estado === "verificado_boe")
    ? "verificado_boe"
    : "pendiente_verificacion"

/** Importe exacto y el que se consigna al céntimo (redondeo half-up). */
export interface ImporteConsignado {
  readonly exacto: string
  readonly centimos: number
}

export const consignar = (exacto: Decimal): ImporteConsignado => ({
  exacto: exacto.toString(),
  centimos: redondearImporteLiquidado(exacto).mul(100).toNumber(),
})
