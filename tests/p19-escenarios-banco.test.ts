// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import type { CircunstanciasAutonomicasCorte1 } from "../lib/dominio/irpf/deducciones-autonomicas-aplicadas"
import { liquidarCorte1 } from "../lib/dominio/irpf/liquidar-corte1"
import { adaptarCasoCorte1 } from "./contraste/adaptador-corte1"
import { contrastarSuite } from "./contraste/contrastar"
import { MOTOR_CORTE1 } from "./contraste/motor-corte1"
import { cargarSuites } from "./contraste/suites"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const banco = cargarSuites().find(
  (s) => s.suite.nombre === "banco-normativo-2026-11-29"
)!.suite

const casoPorId = (id: string) => {
  const encontrado = banco.casos.find((c) => c.id === id)
  assert(encontrado !== undefined, `Falta el caso ${id} en el banco normativo`)
  return encontrado
}

const liquidarConCircunstancias = (
  id: string,
  circunstancias?: CircunstanciasAutonomicasCorte1
) =>
  Effect.gen(function* () {
    const adaptacion = adaptarCasoCorte1(casoPorId(id))
    assert(
      adaptacion._tag === "Expresable",
      `${id} debe ser expresable en el Corte 1`
    )
    return yield* liquidarCorte1({
      ...adaptacion.hechos,
      ...(circunstancias === undefined
        ? {}
        : { circunstanciasAutonomicas: circunstancias }),
    }).pipe(Effect.provideService(CatalogoNormativo, catalogo))
  })

describe("P19 · N020 acreditado y ramas completas de los 6 casos condicionados del banco normativo", () => {
  it("N020 (Aragón 2025, 30 € acreditados) coincide y los 6 casos originales sin hechos discriminantes permanecen condicionados", () => {
    const resultados = contrastarSuite(banco, MOTOR_CORTE1)
    const porId = new Map(resultados.map((r) => [r.id, r]))

    const n020 = porId.get("N020")!
    expect(n020.veredicto).toBe("coincide")
    expect(
      n020.campos.find((c) => c.campo === "cuota_liquida_autonomica")?.obtenido
    ).toBe(1275)
    expect(
      n020.campos.find((c) => c.campo === "cuota_liquida_total")?.obtenido
    ).toBe(5550)

    for (const id of ["N088", "N125", "N133", "N135", "N141", "N144"]) {
      expect(porId.get(id)?.veredicto, id).toBe("condicionado")
    }
  })

  it.effect(
    "N088 (Extremadura 2019 · viudedad DL 1/2018 art. 12): reproduce exactamente sus 2 escenarios",
    () =>
      Effect.gen(function* () {
        const caso = casoPorId("N088")
        const ramas: ReadonlyArray<CircunstanciasAutonomicasCorte1> = [
          { viudedad: { esViudo: false, sinCondenaViolenciaGenero: true } },
          { viudedad: { esViudo: true, sinCondenaViolenciaGenero: true } },
        ]
        expect(caso.escenarios).toHaveLength(ramas.length)
        for (const [i, esc] of caso.escenarios.entries()) {
          const liq = yield* liquidarConCircunstancias("N088", ramas[i])
          expect(liq.cuotaLiquida.autonomico.centimos, esc.supuesto).toBe(
            esc.cuotaLiquidaAutonomica
          )
          expect(liq.cuotaLiquidaTotalCentimos, esc.supuesto).toBe(
            esc.cuotaLiquidaTotal
          )
        }
      })
  )

  it.effect(
    "N125 (Canarias 2024 · familia numerosa DL 1/2009 art. 13): reproduce exactamente sus 5 escenarios",
    () =>
      Effect.gen(function* () {
        const caso = casoPorId("N125")
        const ramas: ReadonlyArray<CircunstanciasAutonomicasCorte1> = [
          {
            familiaNumerosa: {
              categoria: "ninguna",
              titularesConDerecho: 1,
            },
          },
          {
            familiaNumerosa: {
              categoria: "general",
              titularesConDerecho: 1,
            },
          },
          {
            familiaNumerosa: {
              categoria: "especial",
              titularesConDerecho: 1,
            },
          },
          {
            familiaNumerosa: {
              categoria: "general",
              titularesConDerecho: 2,
            },
          },
          {
            familiaNumerosa: {
              categoria: "especial",
              titularesConDerecho: 2,
            },
          },
        ]
        expect(caso.escenarios).toHaveLength(ramas.length)
        for (const [i, esc] of caso.escenarios.entries()) {
          const liq = yield* liquidarConCircunstancias("N125", ramas[i])
          expect(liq.cuotaLiquida.autonomico.centimos, esc.supuesto).toBe(
            esc.cuotaLiquidaAutonomica
          )
          expect(liq.cuotaLiquidaTotalCentimos, esc.supuesto).toBe(
            esc.cuotaLiquidaTotal
          )
        }

        // Regresión DL Canarias 1/2009 art. 13: familia numerosa general con discapacidad >= 65 %
        // aplica la cuantía incrementada de 1.326 € (132.600 céntimos), no 597 €.
        const liqDisc65 = yield* liquidarConCircunstancias("N125", {
          familiaNumerosa: {
            categoria: "general",
            titularesConDerecho: 1,
            algunMiembroDiscapacidad65: true,
          },
        })
        expect(liqDisc65.deduccionesAutonomicas.derechoTotalCentimos).toBe(
          132_600
        )
      })
  )

  it.effect(
    "N133 (Castilla y León 2025 · familia numerosa DL 1/2013 art. 4): reproduce exactamente sus 2 escenarios",
    () =>
      Effect.gen(function* () {
        const caso = casoPorId("N133")
        const ramas: ReadonlyArray<CircunstanciasAutonomicasCorte1> = [
          {
            familiaNumerosa: { categoria: "ninguna", titularesConDerecho: 2 },
          },
          {
            familiaNumerosa: { categoria: "general", titularesConDerecho: 2 },
          },
        ]
        expect(caso.escenarios).toHaveLength(ramas.length)
        for (const [i, esc] of caso.escenarios.entries()) {
          const liq = yield* liquidarConCircunstancias("N133", ramas[i])
          expect(liq.cuotaLiquida.autonomico.centimos, esc.supuesto).toBe(
            esc.cuotaLiquidaAutonomica
          )
          expect(liq.cuotaLiquidaTotalCentimos, esc.supuesto).toBe(
            esc.cuotaLiquidaTotal
          )
        }
      })
  )

  it.effect(
    "N135 (Extremadura 2025 · diagnóstico ELA DL 1/2018 art. 11 octies): reproduce exactamente sus 3 escenarios",
    () =>
      Effect.gen(function* () {
        const caso = casoPorId("N135")
        const ramas: ReadonlyArray<CircunstanciasAutonomicasCorte1> = [
          {
            diagnosticoEla: {
              tieneDiagnosticoElegible: false,
              titularesConDerecho: 1,
            },
          },
          {
            diagnosticoEla: {
              tieneDiagnosticoElegible: true,
              titularesConDerecho: 1,
            },
          },
          {
            diagnosticoEla: {
              tieneDiagnosticoElegible: true,
              titularesConDerecho: 2,
            },
          },
        ]
        expect(caso.escenarios).toHaveLength(ramas.length)
        for (const [i, esc] of caso.escenarios.entries()) {
          const liq = yield* liquidarConCircunstancias("N135", ramas[i])
          expect(liq.cuotaLiquida.autonomico.centimos, esc.supuesto).toBe(
            esc.cuotaLiquidaAutonomica
          )
          expect(liq.cuotaLiquidaTotalCentimos, esc.supuesto).toBe(
            esc.cuotaLiquidaTotal
          )
        }
      })
  )

  it.effect(
    "N141 (Galicia 2026 · familia numerosa DL 1/2011 art. 5.Cuatro): reproduce exactamente sus 3 escenarios",
    () =>
      Effect.gen(function* () {
        const caso = casoPorId("N141")
        const ramas: ReadonlyArray<CircunstanciasAutonomicasCorte1> = [
          {
            familiaNumerosa: { categoria: "ninguna", titularesConDerecho: 1 },
          },
          {
            familiaNumerosa: { categoria: "general", titularesConDerecho: 1 },
          },
          {
            familiaNumerosa: { categoria: "especial", titularesConDerecho: 1 },
          },
        ]
        expect(caso.escenarios).toHaveLength(ramas.length)
        for (const [i, esc] of caso.escenarios.entries()) {
          const liq = yield* liquidarConCircunstancias("N141", ramas[i])
          expect(liq.cuotaLiquida.autonomico.centimos, esc.supuesto).toBe(
            esc.cuotaLiquidaAutonomica
          )
          expect(liq.cuotaLiquidaTotalCentimos, esc.supuesto).toBe(
            esc.cuotaLiquidaTotal
          )
        }
      })
  )

  it.effect(
    "N144 (La Rioja 2026 · enfermedad celiaca Ley 10/2017 art. 32.20): reproduce exactamente sus 2 escenarios",
    () =>
      Effect.gen(function* () {
        const caso = casoPorId("N144")
        const ramas: ReadonlyArray<CircunstanciasAutonomicasCorte1> = [
          { enfermedadCeliaca: { personasDiagnosticadas: 0 } },
          { enfermedadCeliaca: { personasDiagnosticadas: 1 } },
        ]
        expect(caso.escenarios).toHaveLength(ramas.length)
        for (const [i, esc] of caso.escenarios.entries()) {
          const liq = yield* liquidarConCircunstancias("N144", ramas[i])
          expect(liq.cuotaLiquida.autonomico.centimos, esc.supuesto).toBe(
            esc.cuotaLiquidaAutonomica
          )
          expect(liq.cuotaLiquidaTotalCentimos, esc.supuesto).toBe(
            esc.cuotaLiquidaTotal
          )
        }
      })
  )
})
