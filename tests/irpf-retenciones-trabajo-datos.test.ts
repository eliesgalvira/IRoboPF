import { describe, expect, it } from "@effect/vitest"

import { umbralRetencionTrabajoEuros } from "../lib/dominio/normativa/datos/irpf-retenciones-trabajo-2012-2026"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"

describe("datos de retenciones de trabajo", () => {
  it("modela situacion 1 sin descendientes como combinacion inexistente", () => {
    expect(
      umbralRetencionTrabajoEuros({
        anio: 2026,
        numeroDescendientes: 0,
        situacionFamiliar: "situacion1",
      })
    ).toBeNull()
  })

  it.each([
    [2018, "2018-07-04", 17_138],
    [2018, "2018-07-05", 17_492],
    [2023, "2023-01-31", 17_634],
    [2023, "2023-02-01", 19_241],
    [2024, "2024-02-07", 19_241],
    [2024, "2024-02-08", 19_262],
  ] as const satisfies ReadonlyArray<readonly [AnioFiscal, string, number]>)(
    "resuelve el cambio intra-anual de %i en %s",
    (anio, fecha, esperado) => {
      expect(
        umbralRetencionTrabajoEuros({
          anio,
          fecha,
          numeroDescendientes: 2,
          situacionFamiliar: "situacion2",
        })
      ).toBe(esperado)
    }
  )
})
