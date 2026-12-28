import Decimal from "decimal.js"
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  calcularDeduccionArt80Bis,
  calcularDeduccionDa61,
} from "../deducciones-cuota-liquida"
import {
  calcularDeduccionDobleImposicionInternacional,
  parteBaseLiquidableGeneralEnExtranjero,
} from "../doble-imposicion-internacional"

const d = (valor: Decimal.Value) => new Decimal(valor)

describe("deducción por doble imposición internacional (art. 80 LIRPF)", () => {
  it.effect(
    "reproduce el ejemplo del Manual de Renta 2025: 889,20 por la parte general y 996 por la ganancia del ahorro",
    () =>
      Effect.gen(function* () {
        const baseGeneralExtranjera = parteBaseLiquidableGeneralEnExtranjero({
          baseLiquidableGeneral: d(31200),
          componentesPositivosBaseImponibleGeneral: d(36000),
          rentaObtenidaEnExtranjero: d(6000),
        })
        const deduccion = yield* calcularDeduccionDobleImposicionInternacional({
          cuotaLiquidaTotal: d("7330.25"),
          cuotaIntegraGeneral: d("6430.25"),
          cuotaIntegraAhorro: d(2400),
          baseLiquidableGeneral: d(31200),
          baseLiquidableAhorro: d(12000),
          rentas: [
            {
              naturaleza: "general",
              baseLiquidableGravadaEnExtranjero: baseGeneralExtranjera,
              impuestoSatisfechoEnExtranjero: d(1100),
            },
            {
              naturaleza: "ahorro_ganancia",
              baseLiquidableGravadaEnExtranjero: d(6000),
              impuestoSatisfechoEnExtranjero: d(1080),
            },
          ],
        })

        expect(baseGeneralExtranjera.toFixed(2)).toBe("5200.00")
        expect(deduccion.tipoMedioGeneral.tipo.toFixed(2)).toBe("17.10")
        expect(deduccion.tipoMedioAhorro.tipo.toFixed(2)).toBe("16.60")
        expect(
          deduccion.grupos.map(({ naturaleza, deduccion: importe }) => [
            naturaleza,
            importe.toFixed(2),
          ])
        ).toEqual([
          ["general", "889.20"],
          ["ahorro_ganancia", "996.00"],
        ])
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("1885.20")
      })
  )

  it.effect(
    "marca cuándo truncar el tipo medio cambia el resultado frente a redondearlo",
    () =>
      Effect.gen(function* () {
        // 17,1087... %: truncado 17,10 (Manual AEAT), redondeado 17,11 (889,72 en lugar de 889,20).
        const deduccion = yield* calcularDeduccionDobleImposicionInternacional({
          cuotaLiquidaTotal: d("7330.25"),
          cuotaIntegraGeneral: d("6430.25"),
          cuotaIntegraAhorro: d(2400),
          baseLiquidableGeneral: d(31200),
          baseLiquidableAhorro: d(12000),
          rentas: [],
        })

        expect(deduccion.tipoMedioGeneral.redondeadoHalfUp.toFixed(2)).toBe(
          "17.11"
        )
        expect(deduccion.tipoMedioGeneral.expresionCambiaResultado).toBe(true)
        expect(deduccion.tipoMedioAhorro.expresionCambiaResultado).toBe(false)
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("0.00")
      })
  )

  it.effect("compara rendimientos y ganancias del ahorro por separado", () =>
    Effect.gen(function* () {
      // Tipo medio del ahorro 20 %: rendimientos min(100, 200) = 100; ganancias min(500, 200) = 200.
      const deduccion = yield* calcularDeduccionDobleImposicionInternacional({
        cuotaLiquidaTotal: d(2400),
        cuotaIntegraGeneral: d(0),
        cuotaIntegraAhorro: d(2400),
        baseLiquidableGeneral: d(0),
        baseLiquidableAhorro: d(12000),
        rentas: [
          {
            naturaleza: "ahorro_rendimiento",
            baseLiquidableGravadaEnExtranjero: d(1000),
            impuestoSatisfechoEnExtranjero: d(100),
          },
          {
            naturaleza: "ahorro_ganancia",
            baseLiquidableGravadaEnExtranjero: d(1000),
            impuestoSatisfechoEnExtranjero: d(500),
          },
        ],
      })

      expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("300.00")
    })
  )

  it.effect(
    "señala el empate a medio céntimo al liquidar la casilla (10,005 → 10,01)",
    () =>
      Effect.gen(function* () {
        const deduccion = yield* calcularDeduccionDobleImposicionInternacional({
          cuotaLiquidaTotal: d(1000),
          cuotaIntegraGeneral: d(1000),
          cuotaIntegraAhorro: d(0),
          baseLiquidableGeneral: d(10000),
          baseLiquidableAhorro: d(0),
          rentas: [
            {
              naturaleza: "general",
              baseLiquidableGravadaEnExtranjero: d("100.05"),
              impuestoSatisfechoEnExtranjero: d(50),
            },
          ],
        })

        expect(deduccion.deduccion.exacto.toString()).toBe("10.005")
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("10.01")
        expect(deduccion.deduccion.empateMedioCentimo).toBe(true)
      })
  )

  it.effect("rechaza una base gravada fuera mayor que la base liquidable", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        calcularDeduccionDobleImposicionInternacional({
          cuotaLiquidaTotal: d(1000),
          cuotaIntegraGeneral: d(1000),
          cuotaIntegraAhorro: d(0),
          baseLiquidableGeneral: d(5000),
          baseLiquidableAhorro: d(0),
          rentas: [
            {
              naturaleza: "general",
              baseLiquidableGravadaEnExtranjero: d(6000),
              impuestoSatisfechoEnExtranjero: d(50),
            },
          ],
        })
      )

      expect(error).toMatchObject({
        _tag: "EntradaCuotaDiferencialInvalida",
        campo: "rentas",
      })
    })
  )
})

describe("deducción por obtención de rendimientos del trabajo (DA 61.ª LIRPF)", () => {
  it.effect("reproduce los ejemplos 1 y 3 del Manual de Renta 2025", () =>
    Effect.gen(function* () {
      const ejemplo1 = yield* calcularDeduccionDa61({
        anio: 2025,
        rendimientosIntegrosTrabajoRelacionLaboral: d(16500),
        rentasDistintasNoExentas: d(0),
        rendimientosNetosTrabajoComputados: d(8000),
        baseLiquidableGeneral: d(8000),
        cuotaIntegraGeneral: d("187.19"),
      })
      const ejemplo3 = yield* calcularDeduccionDa61({
        anio: 2025,
        rendimientosIntegrosTrabajoRelacionLaboral: d(17500),
        rentasDistintasNoExentas: d(3800),
        rendimientosNetosTrabajoComputados: d(9000),
        baseLiquidableGeneral: d(12000),
        cuotaIntegraGeneral: d(1000),
      })

      expect(ejemplo1.importeSegunRendimientos.toFixed(2)).toBe("340.00")
      expect(ejemplo1.deduccion.liquidado.toFixed(2)).toBe("187.19")
      expect(ejemplo3.importeSegunRendimientos.toFixed(2)).toBe("155.20")
      expect(ejemplo3.deduccion.liquidado.toFixed(2)).toBe("155.20")
    })
  )

  it.effect(
    "aplica las cuantías de 2026 y excluye a quien supera 6.500 euros de otras rentas",
    () =>
      Effect.gen(function* () {
        const base = {
          anio: 2026,
          rentasDistintasNoExentas: d(0),
          rendimientosNetosTrabajoComputados: d(10000),
          baseLiquidableGeneral: d(10000),
          cuotaIntegraGeneral: d(5000),
        } as const
        const importe = (rit: Decimal.Value, otras: Decimal.Value = 0) =>
          calcularDeduccionDa61({
            ...base,
            rendimientosIntegrosTrabajoRelacionLaboral: d(rit),
            rentasDistintasNoExentas: d(otras),
          }).pipe(Effect.map(({ deduccion }) => deduccion.liquidado.toFixed(2)))

        expect(yield* importe(17094)).toBe("590.89")
        expect(yield* importe(18000)).toBe("409.69")
        expect(yield* importe("20048.45")).toBe("0.00")
        expect(yield* importe(15000, "6500.01")).toBe("0.00")

        const anterior = yield* Effect.flip(
          calcularDeduccionDa61({
            ...base,
            anio: 2024,
            rendimientosIntegrosTrabajoRelacionLaboral: d(15000),
          })
        )

        expect(anterior._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )
})

describe("deducción del art. 80 bis LIRPF (2012-2014)", () => {
  it.effect(
    "decrece desde 400 euros con la base imponible y la limita el tipo medio por los rendimientos",
    () =>
      Effect.gen(function* () {
        const entrada = {
          anio: 2013,
          baseImponible: d(10000),
          rendimientosNetosReducidosTrabajoYActividades: d(9000),
          cuotaIntegraGeneralEstatal: d(600),
          cuotaIntegraGeneralAutonomica: d(600),
          baseLiquidableGeneral: d(10000),
        } as const
        const sinLimite = yield* calcularDeduccionArt80Bis(entrada)
        const limitada = yield* calcularDeduccionArt80Bis({
          ...entrada,
          rendimientosNetosReducidosTrabajoYActividades: d(1000),
        })
        const suprimida = yield* Effect.flip(
          calcularDeduccionArt80Bis({ ...entrada, anio: 2015 })
        )

        expect(sinLimite.importeSegunBase.toFixed(2)).toBe("200.00")
        expect(sinLimite.limite.toFixed(2)).toBe("1080.00")
        expect(sinLimite.deduccion.liquidado.toFixed(2)).toBe("200.00")
        expect(limitada.deduccion.liquidado.toFixed(2)).toBe("120.00")
        expect(suprimida._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )
})
