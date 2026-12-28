import { Result } from "effect"

import type { BaseImponibleNoSoportada } from "./errores"
import { aplicarFactor, sumarCentimos, type Centimos } from "./importes"
import type { ReduccionRendimientosIrregulares } from "./normativa"

export interface RendimientoIrregular {
  readonly id: string
  readonly rendimientoNetoCentimos: Centimos
}

/**
 * Reducción por rendimientos con período de generación superior a dos años
 * o notoriamente irregulares (arts. 23.3 y 26.2 LIRPF).
 *
 * - La base de reducción es la suma algebraica de los rendimientos irregulares
 *   de la fuente; si es nula o negativa, la reducción es 0 € (nunca negativa).
 * - Desde 2015, cuando la suma positiva supera la base máxima anual de
 *   300.000 € (30.000.000 céntimos), la base se topa en 300.000 € y se
 *   reparte proporcionalmente entre los rendimientos positivos en aritmética
 *   entera exacta (`BigInt`), conciliando cualquier resto en el último elemento.
 */
export const reducirRendimientosIrregulares = (
  rendimientos: ReadonlyArray<RendimientoIrregular>,
  regla: ReduccionRendimientosIrregulares,
  _precepto: string
): Result.Result<ReadonlyMap<string, Centimos>, BaseImponibleNoSoportada> => {
  if (rendimientos.length === 0) {
    return Result.succeed(new Map())
  }

  const sumaAlgebraica = sumarCentimos(
    rendimientos.map((rendimiento) => rendimiento.rendimientoNetoCentimos)
  )
  if (sumaAlgebraica <= 0) {
    return Result.succeed(new Map(rendimientos.map((r) => [r.id, 0])))
  }

  const baseComputable =
    regla.baseMaximaCentimos !== undefined
      ? Math.min(sumaAlgebraica, regla.baseMaximaCentimos)
      : sumaAlgebraica

  const positivos = rendimientos.filter((r) => r.rendimientoNetoCentimos > 0)
  const sumaPositivos = sumarCentimos(
    positivos.map((r) => r.rendimientoNetoCentimos)
  )

  if (baseComputable === sumaPositivos) {
    return Result.succeed(
      new Map(
        rendimientos.map((r) => [
          r.id,
          r.rendimientoNetoCentimos > 0
            ? aplicarFactor(r.rendimientoNetoCentimos, regla.porcentaje)
            : 0,
        ])
      )
    )
  }

  // Reparto proporcional exacto en BigInt de `baseComputable` entre los positivos.
  const baseBig = BigInt(baseComputable)
  const sumaPosBig = BigInt(sumaPositivos)
  const basesAsignadas = new Map<string, number>()
  let asignado = 0n
  for (let i = 0; i < positivos.length; i += 1) {
    const item = positivos[i]!
    const parte =
      i === positivos.length - 1
        ? baseBig - asignado
        : (baseBig * BigInt(item.rendimientoNetoCentimos) * 2n + sumaPosBig) /
          (2n * sumaPosBig)
    asignado += parte
    basesAsignadas.set(item.id, Number(parte))
  }

  return Result.succeed(
    new Map(
      rendimientos.map((r) => {
        const baseItem = basesAsignadas.get(r.id) ?? 0
        return [
          r.id,
          baseItem > 0 ? aplicarFactor(baseItem, regla.porcentaje) : 0,
        ]
      })
    )
  )
}
