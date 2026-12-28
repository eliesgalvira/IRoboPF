import type { ClaveDeduccion } from "../deducciones-estatales/resultado"
import type { Reglas2025 } from "./hechos"
import type { Solicitud } from "./solicitud"

/** La deducción estatal por vivienda habitual (DT 18.ª LIRPF), como otra ficha de la declaración. */
export const INVERSION_VIVIENDA_ESTATAL =
  "vivienda-habitual" satisfies ClaveDeduccion
/** La deducción estatal por obras de eficiencia energética (DA 50.ª LIRPF). */
export const EFICIENCIA_ENERGETICA_ESTATAL =
  "eficiencia-energetica" satisfies ClaveDeduccion

/**
 * Fichas que no pueden ir juntas en una declaración: dos cualesquiera de `fichas` o, si hay `con`,
 * una de `fichas` con una de `con`, que también puede ser una deducción estatal.
 */
export interface Incompatibilidad2025 {
  readonly fichas: ReadonlyArray<string>
  readonly con?: ReadonlyArray<string>
  readonly motivo: string
  /**
   * Solo son incompatibles por un mismo hecho (un hijo, una vivienda, una inversión) y la solicitud no
   * dice si lo es: las de `fichas` van por importe declarado. Dice qué solicitudes pueden coincidir.
   */
  readonly mismoHecho?: (s: Solicitud) => boolean
}

export const siempre = (): boolean => true

/** Todo lo que el motor sabe de una comunidad: quitarla de la tabla no toca a las demás. */
export interface Comunidad2025 {
  readonly reglas: Reglas2025
  readonly incompatibles?: ReadonlyArray<Incompatibilidad2025>
}
