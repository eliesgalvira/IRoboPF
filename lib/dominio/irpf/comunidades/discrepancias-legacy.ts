import type { FechaCivil, Residencia } from "../../../catalogo/esquema"

/**
 * Dónde se aparta la liquidación legacy del catálogo normativo, una fila por
 * discrepancia. Al borrar una fila, la liquidación adopta lo que dice el
 * catálogo en ese territorio y esos devengos.
 */
export interface DiscrepanciaLegacy {
  readonly residencia: Residencia
  /** Primer y último devengo afectados. */
  readonly desde: FechaCivil
  readonly hasta: FechaCivil
  /** Límite de tramo en el catálogo y el que usa la liquidación legacy. */
  readonly limites: Readonly<Record<string, string>>
}

const fecha = (valor: string) => valor as FechaCivil

export const DISCREPANCIAS_LEGACY: ReadonlyArray<DiscrepanciaLegacy> = [
  // El BOC y el manual de la AEAT abren cada tramo en «12.450,01» con un resto
  // de 5.257,20 €: el catálogo mide desde el céntimo y la liquidación desde el
  // límite anterior. Ninguna fuente dice cuál; difieren en menos de un céntimo.
  // El de 120.000 € existe desde 2020.
  {
    residencia: "canarias",
    desde: fecha("2015-01-01"),
    hasta: fecha("2021-12-31"),
    limites: {
      "17707.21": "17707.2",
      "33007.21": "33007.2",
      "53407.21": "53407.2",
      "90000.01": "90000",
      "120000.01": "120000",
    },
  },
]
