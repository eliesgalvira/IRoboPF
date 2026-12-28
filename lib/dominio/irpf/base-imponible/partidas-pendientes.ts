import type { Centimos } from "./importes"

/**
 * Importe positivo pendiente de compensar, deducir o reducir que procede de
 * un ejercicio anterior (saldos negativos, pérdidas, excesos de gastos o de
 * aportaciones).
 */
export interface PartidaPendiente {
  readonly anioOrigen: number
  readonly importeCentimos: Centimos
}

export interface AplicacionPartida {
  readonly anioOrigen: number
  readonly aplicadoCentimos: Centimos
}

/**
 * Separa las partidas aplicables en `anio` (originadas en los `plazo` años
 * anteriores) de las que están fuera de plazo, y ordena las aplicables de la
 * más antigua a la más reciente, conservando el orden de entrada dentro de
 * cada año.
 */
export const separarPorPlazo = <P extends PartidaPendiente>(
  partidas: ReadonlyArray<P>,
  anio: number,
  plazo: number
): {
  readonly aplicables: ReadonlyArray<P>
  readonly fueraDePlazo: ReadonlyArray<P>
} => ({
  aplicables: partidas
    .filter(
      (partida) =>
        partida.anioOrigen >= anio - plazo && partida.anioOrigen < anio
    )
    .toSorted((a, b) => a.anioOrigen - b.anioOrigen),
  fueraDePlazo: partidas.filter(
    (partida) => partida.anioOrigen < anio - plazo || partida.anioOrigen >= anio
  ),
})

/**
 * Aplica partidas de la más antigua a la más reciente hasta agotar
 * `disponible` y devuelve lo aplicado y lo que queda de cada partida.
 */
export const aplicarEnOrden = <P extends PartidaPendiente>(
  partidas: ReadonlyArray<P>,
  disponible: Centimos
): {
  readonly aplicadoCentimos: Centimos
  readonly restantes: ReadonlyArray<P>
  readonly aplicaciones: ReadonlyArray<AplicacionPartida>
} =>
  partidas.reduce<{
    readonly aplicadoCentimos: Centimos
    readonly restantes: ReadonlyArray<P>
    readonly aplicaciones: ReadonlyArray<AplicacionPartida>
  }>(
    (estado, partida) => {
      const aplicado = Math.min(
        partida.importeCentimos,
        Math.max(0, disponible - estado.aplicadoCentimos)
      )
      const resto = partida.importeCentimos - aplicado

      return {
        aplicadoCentimos: estado.aplicadoCentimos + aplicado,
        restantes:
          resto > 0
            ? [...estado.restantes, { ...partida, importeCentimos: resto }]
            : estado.restantes,
        aplicaciones:
          aplicado > 0
            ? [
                ...estado.aplicaciones,
                { anioOrigen: partida.anioOrigen, aplicadoCentimos: aplicado },
              ]
            : estado.aplicaciones,
      }
    },
    { aplicadoCentimos: 0, restantes: [], aplicaciones: [] }
  )

/**
 * Tras liquidar `anio`, separa lo que puede trasladarse al ejercicio
 * siguiente de lo que caduca por agotar el plazo.
 */
export const separarArrastrables = <P extends PartidaPendiente>(
  partidas: ReadonlyArray<P>,
  anio: number,
  plazo: number
): {
  readonly arrastrables: ReadonlyArray<P>
  readonly caducadas: ReadonlyArray<P>
} => ({
  arrastrables: partidas.filter(
    (partida) =>
      partida.importeCentimos > 0 && partida.anioOrigen > anio - plazo
  ),
  caducadas: partidas.filter(
    (partida) =>
      partida.importeCentimos > 0 && partida.anioOrigen <= anio - plazo
  ),
})

export const totalPendiente = (
  partidas: ReadonlyArray<PartidaPendiente>
): Centimos =>
  partidas.reduce((total, partida) => total + partida.importeCentimos, 0)
