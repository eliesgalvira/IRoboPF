// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../../lib/catalogo/catalogo-normativo"
import { liquidarCorte1 } from "../../lib/dominio/irpf/liquidar-corte1"
import {
  COHORTE_ESTRATIFICADA_P21,
  HUELLA_COHORTE_P21_SHA256,
} from "./cohorte-estratificada-p21"
import { contrastarSuite } from "./contrastar"
import { MOTOR_CORTE1 } from "./motor-corte1"
import { cargarSuites } from "./suites"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

describe("P21 · Cohorte estratificada de 68 perfiles comunes (separada de las 85 capturas verificadas de Open)", () => {
  it("cubre los 17 territorios de régimen común en 2024 y 2025 con 68 perfiles sintéticos sin datos personales y huella SHA-256", () => {
    expect(COHORTE_ESTRATIFICADA_P21).toHaveLength(68)
    const ids = COHORTE_ESTRATIFICADA_P21.map((p) => p.id)
    expect(new Set(ids).size).toBe(68)
    expect(HUELLA_COHORTE_P21_SHA256).toMatch(/^[0-9a-f]{64}$/)

    const terr2025 = new Set(
      COHORTE_ESTRATIFICADA_P21.filter(
        (p) => p.estrato === "territorial_2025"
      ).map((p) => p.hechos.residencia)
    )
    const terr2024 = new Set(
      COHORTE_ESTRATIFICADA_P21.filter(
        (p) => p.estrato === "territorial_2024"
      ).map((p) => p.hechos.residencia)
    )
    expect(terr2025.size).toBe(17)
    expect(terr2024.size).toBe(17)

    // Todos los perfiles quedan etiquetados honestamente como pendientes de captura Open en vivo.
    for (const p of COHORTE_ESTRATIFICADA_P21) {
      expect(p.origen).toBe(
        "cohorte_estratificada_sintetica_pendiente_captura_open"
      )
      expect(p.huellaEntradaSha256).toMatch(/^[0-9a-f]{64}$/)
    }
  })

  it.effect(
    "liquida los 68 perfiles estratificados sin errores y cumple los invariantes contables y de progresividad",
    () =>
      Effect.gen(function* () {
        const resultados = new Map<
          string,
          { readonly total: number; readonly est: number; readonly aut: number }
        >()

        for (const perfil of COHORTE_ESTRATIFICADA_P21) {
          const liq = yield* liquidarCorte1(perfil.hechos).pipe(
            Effect.provideService(CatalogoNormativo, catalogo)
          )

          for (const g of ["estatal", "autonomico"] as const) {
            expect(liq.cuotaIntegra[g].centimos, `${perfil.id}/${g}`).toBe(
              liq.cuotaGeneral[g].cuota.centimos +
                liq.cuotasAhorro[g].cuota.centimos
            )
            expect(
              liq.cuotaLiquida[g].centimos,
              `${perfil.id}/${g} >= 0`
            ).toBeGreaterThanOrEqual(0)
            expect(
              liq.cuotaLiquida[g].centimos,
              `${perfil.id}/${g} <= integra`
            ).toBeLessThanOrEqual(liq.cuotaIntegra[g].centimos)
          }
          expect(liq.cuotaLiquidaTotalCentimos, perfil.id).toBe(
            liq.cuotaLiquida.estatal.centimos +
              liq.cuotaLiquida.autonomico.centimos
          )

          if (
            perfil.hechos.residencia === "ceuta" ||
            perfil.hechos.residencia === "melilla"
          ) {
            expect(liq.deduccionCeutaMelilla, perfil.id).not.toBeNull()
            expect(
              liq.deduccionCeutaMelilla?.total.centimos,
              perfil.id
            ).toBeGreaterThan(0)
          }

          resultados.set(perfil.id, {
            total: liq.cuotaLiquidaTotalCentimos,
            est: liq.cuotaLiquida.estatal.centimos,
            aut: liq.cuotaLiquida.autonomico.centimos,
          })
        }

        // Progresividad estricta a lo largo de los 10 tramos salariales AEAT en Madrid y Cataluña 2025
        for (const prefijo of ["P21-MAD-", "P21-CAT-"]) {
          let anterior = -1
          for (let i = 1; i <= 10; i++) {
            const id = `${prefijo}${String(i).padStart(2, "0")}`
            const actual = resultados.get(id)!.total
            expect(actual, `${id} > tramo anterior`).toBeGreaterThan(anterior)
            anterior = actual
          }
        }
      })
  )

  it("mantiene intactas y separadas las 85 capturas verificadas de Renta WEB Open", () => {
    const open = cargarSuites().find(
      (s) => s.suite.nombre === "renta-web-open"
    )!
    expect(open.suite.casos).toHaveLength(85)
    const res = contrastarSuite(open.suite, MOTOR_CORTE1)
    const cuenta = (v: string) => res.filter((r) => r.veredicto === v).length
    expect(cuenta("coincide")).toBe(19)
    expect(cuenta("empate_pendiente")).toBe(49)
    expect(cuenta("lectura_pendiente")).toBe(17)
    expect(cuenta("discrepa")).toBe(0)
    expect(cuenta("error_motor")).toBe(0)
  })
})
