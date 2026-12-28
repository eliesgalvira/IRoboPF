// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { expect, layer } from "@effect/vitest"

import fixture from "./fixtures/caracterizacion-legacy.json"
import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import {
  calcularSalarioLegacy,
  CompatibilidadSalarioLegacy,
} from "../lib/dominio/compatibilidad-legacy/calculo-salario-legacy"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import { ANIOS_LIQUIDACION_LEGACY } from "./oraculo-legacy/calculo-salario-irpf"
import {
  compararConDetalleAnual,
  sinPrecisionDecimal,
} from "./helpers/liquidacion-legacy"

layer(CatalogoNormativo.layer)("calcularSalarioLegacy", (it) => {
  it.effect("expone el adaptador salarial legacy como servicio Effect", () =>
    Effect.gen(function* () {
      const compatibilidad = yield* CompatibilidadSalarioLegacy

      const resultado = yield* compatibilidad.calcular({
        anio: 2025,
        salarioBrutoAnualCentimos: 3_000_000,
      })

      expect(resultado.irpfFinalCentimos).toBe(492_780)
    }).pipe(Effect.provide(CompatibilidadSalarioLegacy.layer))
  )

  it.effect(
    "reproduce el desglose salarial del caso fiscal simplificado legacy",
    () =>
      Effect.gen(function* () {
        const resultado = yield* calcularSalarioLegacy({
          anio: 2025,
          salarioBrutoAnualCentimos: 3_000_000,
        })

        expect(sinPrecisionDecimal(resultado)).toEqual({
          salarioBrutoAnualCentimos: 3_000_000,
          cotizacionEmpresarialCentimos: 962_100,
          costeLaboralCentimos: 3_962_100,
          cotizacionTrabajadorCentimos: 194_400,
          irpfFinalCentimos: 492_780,
          salarioNetoAnualCentimos: 2_312_820,
        })
      })
  )

  it.effect(
    "distingue el umbral visible de IRPF final entre 2025 y la referencia técnica 2026",
    () =>
      Effect.gen(function* () {
        const salarioBrutoAnualCentimos = 1_700_000
        const resultado2025 = yield* calcularSalarioLegacy({
          anio: 2025,
          salarioBrutoAnualCentimos,
          comunidadAutonoma: "simulada-estatal",
        })
        const resultado2026 = yield* calcularSalarioLegacy({
          anio: 2026,
          salarioBrutoAnualCentimos,
          comunidadAutonoma: "simulada-estatal",
        })

        expect(resultado2025.irpfFinalCentimos).toBe(29_154)
        expect(resultado2026.irpfFinalCentimos).toBe(0)
      })
  )

  it.effect(
    "aplica el perfil pareja con hijos al límite de retención técnico 2026",
    () =>
      Effect.gen(function* () {
        const salarioBrutoAnualCentimos = 1_800_000
        const soltero = yield* calcularSalarioLegacy({
          anio: 2026,
          salarioBrutoAnualCentimos,
          comunidadAutonoma: "simulada-estatal",
        })
        const parejaConHijos = yield* calcularSalarioLegacy({
          anio: 2026,
          salarioBrutoAnualCentimos,
          comunidadAutonoma: "simulada-estatal",
          perfilAuditoria: "pareja_con_hijos",
        })

        expect(soltero.irpfFinalCentimos).toBeGreaterThan(0)
        expect(parejaConHijos.irpfFinalCentimos).toBe(0)
      })
  )

  it.effect(
    "expone la cuota anual para el marginal sin contaminarla con el límite de retención",
    () =>
      Effect.gen(function* () {
        const resultado18000 = yield* calcularSalarioLegacy({
          anio: 2025,
          salarioBrutoAnualCentimos: 1_800_000,
          comunidadAutonoma: "simulada-estatal",
        })
        const resultado19000 = yield* calcularSalarioLegacy({
          anio: 2025,
          salarioBrutoAnualCentimos: 1_900_000,
          comunidadAutonoma: "simulada-estatal",
        })
        const resultado20000 = yield* calcularSalarioLegacy({
          anio: 2025,
          salarioBrutoAnualCentimos: 2_000_000,
          comunidadAutonoma: "simulada-estatal",
        })

        const marginal18000A19000 =
          ((resultado19000.irpfCuotaTrasDeduccionSmiCentimos ?? 0) -
            (resultado18000.irpfCuotaTrasDeduccionSmiCentimos ?? 0)) /
          100_000
        const marginal19000A20000 =
          ((resultado20000.irpfCuotaTrasDeduccionSmiCentimos ?? 0) -
            (resultado19000.irpfCuotaTrasDeduccionSmiCentimos ?? 0)) /
          100_000

        expect(resultado19000.irpfFinalCentimos).toBeLessThan(
          resultado19000.irpfCuotaTrasDeduccionSmiCentimos ?? 0
        )
        expect(marginal18000A19000).toBeGreaterThan(0.58)
        expect(marginal18000A19000).toBeLessThan(0.59)
        expect(marginal19000A20000).toBeGreaterThan(0.47)
        expect(marginal19000A20000).toBeLessThan(0.49)
      })
  )

  it("mantiene los casos 2012-2025 de la fixture usando la conciliacion del simulador legacy", async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const casosConLiquidacionNueva = fixture.casos.filter((caso) =>
          ANIOS_LIQUIDACION_LEGACY.includes(caso.anio)
        )

        for (const caso of casosConLiquidacionNueva) {
          const resultado = yield* calcularSalarioLegacy({
            anio: caso.anio as AnioFiscal,
            salarioBrutoAnualCentimos: caso.salarioBrutoAnualCentimos,
          })

          expect(sinPrecisionDecimal(resultado)).toEqual(caso.desglose)
        }
      }).pipe(Effect.provide(CatalogoNormativo.layer))
    )
  })

  it.effect.each(ANIOS_LIQUIDACION_LEGACY)(
    "coincide con el detalle anual de %s cada 1.000 €",
    (anio) => compararConDetalleAnual(anio as AnioFiscal, 1_000)
  )
})
