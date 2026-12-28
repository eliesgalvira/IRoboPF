import type Decimal from "decimal.js"

import type { ReglaAplicada } from "../../../catalogo/consulta"
import type { Gravamen } from "../../../catalogo/esquema"
import type { FundamentoNormativo } from "./fundamentos"

export type IdPaso =
  | "base-liquidable-general"
  | "anualidades"
  | "minimo"
  | "minimo-en-base-general"
  | "minimo-incrementado-en-base-general"
  | "escala-sobre-resto-base"
  | "escala-sobre-anualidades"
  | "escala-sobre-base"
  | "escala-sobre-minimo"
  | "complemento-sobre-resto-base"
  | "complemento-sobre-anualidades"
  | "complemento-sobre-base"
  | "complemento-sobre-minimo"
  | "cuota-complemento"
  | "cuota-escala-estatal"
  | "cuota-general"
  | "cuota-proporcional-ceuta-melilla"
  | "deduccion-ceuta-melilla"
  | "deduccion-ceuta-melilla-parte"

/** De dónde sale el importe de un paso. */
export type FuentePaso =
  | { readonly _tag: "Hecho" }
  | {
      readonly _tag: "Escala"
      /** Aplicación aprobada del catálogo C1, su regla y su procedencia. */
      readonly escala: ReglaAplicada
      /** Índice del segmento de la regla que contiene la base. */
      readonly segmento: number
      /** Por qué se eligió la rama cuando la celda tiene dos; null si una. */
      readonly seleccion: string | null
    }
  | { readonly _tag: "Precepto"; readonly fundamento: FundamentoNormativo }

/** Página del PDF oficial del modelo donde se imprime la casilla. */
export interface ReferenciaModelo {
  readonly boe: string
  readonly url: string
  readonly sha256: string
  readonly pagina: number
}

/**
 * Un paso de la traza: qué se calcula, con qué operación, en qué casilla se
 * consigna y qué documento lo respalda. Los pasos se emiten en el orden del
 * modelo, de modo que cada operación solo cita pasos anteriores.
 */
export interface PasoCalculo {
  readonly id: IdPaso
  readonly gravamen: Gravamen | null
  readonly descripcion: string
  readonly casilla: string | null
  /**
   * Importe consignado; null si el paso es un resultado intermedio que el
   * modelo no consigna y, por tanto, no se redondea.
   */
  readonly centimos: number | null
  /** Resultado antes de consignarlo; null si el paso opera con céntimos. */
  readonly exacto: Decimal | null
  readonly empateMedioCentimo: boolean
  readonly operacion: string
  readonly fuente: FuentePaso
  readonly modelo: ReferenciaModelo | null
}
