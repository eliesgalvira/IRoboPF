import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  calcularDeduccionesAutonomicasAplicadas,
  obtenerControlDeduccionAutonomica,
} from "../lib/dominio/irpf/deducciones-autonomicas-aplicadas"
import { DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS } from "../lib/dominio/normativa/datos/deducciones-autonomicas-2025"

describe("deducciones autonómicas aplicadas", () => {
  it.effect(
    "todas las deducciones implementadas tienen control y cálculo de prueba",
    () =>
      Effect.gen(function* () {
        const controles = DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS.valor.map(
          obtenerControlDeduccionAutonomica
        )

        expect(controles.every(Option.isSome)).toBe(true)
        expect(controles).toHaveLength(351)

        yield* Effect.forEach(controles, (controlOption) =>
          Effect.sync(() => {
            const control = Option.getOrThrow(controlOption)
            const importeCalculado = calcularDeduccionesAutonomicasAplicadas(
              control.entradasPrueba
            )

            expect(importeCalculado, control.codigo).toBeCloseTo(
              control.importeEsperadoPrueba,
              2
            )
            expect(importeCalculado, control.codigo).toBeGreaterThan(0)
          })
        )
      })
  )
})
