import { describe, expect, it } from "vitest"

import { contrastarSuite } from "./contrastar"
import { diferenciasLineaBase, lineaBase } from "./linea-base"
import { MOTOR_CORTE1 } from "./motor-corte1"
import { cargarSuites } from "./suites"

const suites = cargarSuites()

describe.each(suites.map((s) => [s.suite.nombre, s] as const))(
  "suite %s",
  (_, enDisco) => {
    it("liquidarCorte1 reproduce la línea base", () => {
      expect(
        enDisco.lineaBase,
        "falta linea-base-corte1.json: `bun run contraste:linea-base`"
      ).toBeDefined()
      // Una mejora también falla: revisa el cambio y regenera con `bun run contraste:linea-base`.
      expect(
        diferenciasLineaBase(
          enDisco.lineaBase ?? {},
          lineaBase(contrastarSuite(enDisco.suite, MOTOR_CORTE1))
        )
      ).toEqual([])
    })
  }
)

describe("banco normativo 2026-11-29 (regresión)", () => {
  const banco = suites.find(
    (s) => s.suite.nombre === "banco-normativo-2026-11-29"
  )!.suite

  it("conserva los 150 casos, los 17 territorios y los 25 contraejemplos", () => {
    expect(banco.oraculo.rol).toBe("regresion")
    expect(banco.casos).toHaveLength(150)
    expect(new Set(banco.casos.map((c) => c.territorio)).size).toBe(17)
    const defectos = banco.casos.flatMap((c) =>
      c.defecto === null ? [] : [c.defecto]
    )
    expect(new Set(defectos).size).toBe(25)
    expect(defectos).toHaveLength(25)
  })

  it("mantiene a la vista los 11 empates de medio céntimo sin criterio normativo", () => {
    expect(
      banco.casos.filter((c) => c.empates.length > 0).map((c) => c.id)
    ).toEqual([
      "N003",
      "N019",
      "N028",
      "N037",
      "N044",
      "N057",
      "N094",
      "N132",
      "N139",
      "N140",
      "N150",
    ])
  })
})
