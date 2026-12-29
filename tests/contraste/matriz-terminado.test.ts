import { describe, expect, it } from "vitest"

import { contrastarSuite } from "./contrastar"
import {
  COMPONENTES_CORTE_1,
  EJERCICIOS_CORTE_1,
  ESTADOS_TERMINADO,
  coberturaCatalogo,
  matrizTerminado,
  matrizTerminadoMarkdown,
} from "./matriz-terminado"
import type { SuiteContraste } from "./modelo"
import { MOTOR_CORTE1 } from "./motor-corte1"
import { cargarSuites } from "./suites"

const contrastadas = (suites: ReadonlyArray<SuiteContraste>) =>
  suites.map((suite) => ({
    suite,
    resultados: contrastarSuite(suite, MOTOR_CORTE1),
  }))

const matriz = matrizTerminado({
  cobertura: await coberturaCatalogo(),
  suites: contrastadas(cargarSuites().map((s) => s.suite)),
})
// Catálogo compilado de nuevo y suites releídas de disco.
const recalculada = matrizTerminado({
  cobertura: await coberturaCatalogo(),
  suites: contrastadas(cargarSuites().map((s) => s.suite)),
})
const invertida = matrizTerminado({
  cobertura: await coberturaCatalogo(),
  suites: contrastadas(
    cargarSuites()
      .toReversed()
      .map(({ suite }) => ({ ...suite, casos: suite.casos.toReversed() }))
  ),
})

describe("matriz de terminado del Corte 1", () => {
  it("es determinista: catálogo y suites recargados dan la misma matriz e informe", () => {
    expect(recalculada).toEqual(matriz)
    expect(matrizTerminadoMarkdown(recalculada)).toBe(
      matrizTerminadoMarkdown(matriz)
    )
  })

  it("no depende del orden de las suites ni de sus casos", () => {
    expect(invertida).toEqual(matriz)
  })

  it("tiene una celda por ejercicio, territorio y componente, y cada estado se explica", () => {
    expect(matriz.celdas).toHaveLength(
      EJERCICIOS_CORTE_1.length * 17 * COMPONENTES_CORTE_1.length
    )
    expect(
      new Set(
        matriz.celdas.map(
          (c) => `${c.ejercicio} ${c.territorio} ${c.componente}`
        )
      ).size
    ).toBe(matriz.celdas.length)
    expect(
      ESTADOS_TERMINADO.reduce((total, e) => total + matriz.resumen[e], 0)
    ).toBe(matriz.celdas.length)
    for (const celda of matriz.celdas) {
      const verde =
        celda.estado === "verde_open" || celda.estado === "verde_casilla"
      // Un verde se apoya en casos que coinciden; cualquier otro estado dice por qué.
      expect(celda.causas.length === 0, JSON.stringify(celda)).toBe(verde)
      if (verde) expect(celda.evidencias.length).toBeGreaterThan(0)
    }
    expect(matriz.terminado).toBe(matriz.resumen.rojo === 0)
  })

  it("solo pone en verde lo que el catálogo cubre y cierra", () => {
    const enVerde = matriz.celdas.filter(
      (c) => c.estado === "verde_open" || c.estado === "verde_casilla"
    )
    // El catálogo cubre los cuatro componentes (0 sin cobertura); 2026 sigue provisional al corte.
    expect(matriz.resumen.sin_cobertura).toBe(0)
    expect(enVerde.filter((c) => c.ejercicio === 2026)).toEqual([])
  })
})
