import Decimal from "decimal.js"
import { describe, expect, it } from "@effect/vitest"

import { calcularDonativos } from "../donativos"
import { cuotas, donativo, donativos, idsPasos } from "./entradas"

const SIN_TOPE = new Decimal(100_000)

describe("donativos de la Ley 49/2002 por ejercicio", () => {
  // 1.000 € a una sola entidad sin recurrencia; cada fila es un salto de escala.
  it.each([
    [2012, 12_500], // 25 %
    [2014, 12_500],
    [2016, 18_375], // 150 × 75 % + 850 × 30 % = 367,50
    [2019, 18_375],
    [2020, 20_875], // 150 × 80 % + 850 × 35 % = 417,50
    [2023, 20_875],
    [2024, 25_000], // 250 × 80 % + 750 × 40 % = 500
    [2026, 25_000],
  ])("%i: mitad de la deducción en cada cuota", (ejercicio, mitad) => {
    const resultado = calcularDonativos(
      ejercicio,
      SIN_TOPE,
      donativos({ ley49: [donativo(100_000)] })
    )
    expect(cuotas(resultado)).toEqual({ estatal: mitad, autonomica: mitad })
  })

  it("2015 aplica los porcentajes transitorios 50 % y 27,5 % y marca el redondeo del reparto", () => {
    // 150 × 50 % + 850 × 27,5 % = 308,75; la mitad exacta es 154,375.
    const resultado = calcularDonativos(
      2015,
      SIN_TOPE,
      donativos({ ley49: [donativo(100_000)] })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 15_438, autonomica: 15_438 })
    const reparto = resultado.pasos.find((p) => p.id === "donativos.reparto")
    expect(reparto?.estado).toBe("pendiente_verificacion")
    expect(reparto?.interpretaciones.map((i) => i.id)).toEqual([
      "redondeo-reparto-mitad",
    ])
  })

  it.each([
    [2014, 12_500], // sin porcentaje plurianual antes de 2015
    [2015, 17_563], // 75 + 850 × 32,5 % = 351,25
    [2016, 20_500], // 112,50 + 850 × 35 % = 410
    [2020, 23_000], // 120 + 850 × 40 % = 460
    [2024, 26_875], // 200 + 750 × 45 % = 537,50
  ])(
    "%i: la recurrencia eleva el porcentaje del exceso de una entidad",
    (ejercicio, mitad) => {
      const resultado = calcularDonativos(
        ejercicio,
        SIN_TOPE,
        donativos({ ley49: [donativo(100_000, { plurianual: true })] })
      )
      expect(cuotas(resultado)).toEqual({ estatal: mitad, autonomica: mitad })
    }
  )

  it("el tramo inicial pasa de 150 € a 250 € en 2024", () => {
    const de250 = donativos({ ley49: [donativo(25_000)] })
    // 2023: 150 × 80 % + 100 × 35 % = 155; 2024: 250 × 80 % = 200.
    expect(cuotas(calcularDonativos(2023, SIN_TOPE, de250))).toEqual({
      estatal: 7_750,
      autonomica: 7_750,
    })
    expect(cuotas(calcularDonativos(2024, SIN_TOPE, de250))).toEqual({
      estatal: 10_000,
      autonomica: 10_000,
    })
  })

  it("con varias entidades sin recurrencia la escala se aplica a la suma", () => {
    const resultado = calcularDonativos(
      2024,
      SIN_TOPE,
      donativos({
        ley49: [donativo(20_000), donativo(20_000, { entidad: "Entidad B" })],
      })
    )
    // 250 × 80 % + 150 × 40 % = 260.
    expect(cuotas(resultado)).toEqual({ estatal: 13_000, autonomica: 13_000 })
  })

  it("varias entidades con alguna recurrente y base sobre el umbral quedan pendientes", () => {
    const resultado = calcularDonativos(
      2024,
      SIN_TOPE,
      donativos({
        ley49: [
          donativo(20_000, { plurianual: true }),
          donativo(20_000, { entidad: "Entidad B" }),
        ],
      })
    )
    expect(resultado._tag).toBe("Pendiente")
  })

  it("varias entidades con alguna recurrente pero dentro del umbral se calculan", () => {
    const resultado = calcularDonativos(
      2024,
      SIN_TOPE,
      donativos({
        ley49: [
          donativo(10_000, { plurianual: true }),
          donativo(10_000, { entidad: "Entidad B" }),
        ],
      })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 8_000, autonomica: 8_000 })
  })

  it("las actividades prioritarias quedan pendientes", () => {
    const resultado = calcularDonativos(
      2024,
      SIN_TOPE,
      donativos({ ley49: [donativo(10_000, { actividadPrioritaria: true })] })
    )
    expect(resultado._tag).toBe("Pendiente")
  })
})

describe("cuotas a partidos políticos (art. 68.3.c)", () => {
  it("antes de 2015 no son deducción", () => {
    const resultado = calcularDonativos(
      2014,
      SIN_TOPE,
      donativos({ partidosPoliticosCentimos: 100_000 })
    )
    expect(resultado._tag).toBe("NoAplicable")
    expect(idsPasos(resultado)).toContain("donativos.partidos-no-vigente")
  })

  it("desde 2015 deducen el 20 % con base máxima de 600 €", () => {
    const resultado = calcularDonativos(
      2015,
      SIN_TOPE,
      donativos({ partidosPoliticosCentimos: 100_000 })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 6_000, autonomica: 6_000 })
  })
})

describe("tope del 10 % de la base liquidable (art. 69.1)", () => {
  it("una sola letra que excede se recorta al 10 %", () => {
    // Límite 500 €: 250 × 80 % + 250 × 40 % = 300.
    const resultado = calcularDonativos(
      2024,
      new Decimal(5_000),
      donativos({ ley49: [donativo(100_000)] })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 15_000, autonomica: 15_000 })
  })

  it("una base igual al límite no se recorta", () => {
    const resultado = calcularDonativos(
      2016,
      new Decimal(10_000),
      donativos({ fundacionesNoLey49Centimos: 100_000 })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 5_000, autonomica: 5_000 })
  })

  it("varias letras que exceden quedan pendientes", () => {
    const resultado = calcularDonativos(
      2024,
      new Decimal(5_000),
      donativos({
        ley49: [donativo(50_000)],
        fundacionesNoLey49Centimos: 10_000,
      })
    )
    expect(resultado._tag).toBe("Pendiente")
  })

  it("varias letras dentro del límite suman sus deducciones", () => {
    // 250 × 80 % + 50 × 40 % = 220; 100 × 10 % = 10; 100 × 20 % = 20.
    const resultado = calcularDonativos(
      2024,
      SIN_TOPE,
      donativos({
        ley49: [donativo(30_000)],
        fundacionesNoLey49Centimos: 10_000,
        partidosPoliticosCentimos: 10_000,
      })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 12_500, autonomica: 12_500 })
  })

  it("con base liquidable cero no hay deducción", () => {
    const resultado = calcularDonativos(
      2024,
      new Decimal(0),
      donativos({ ley49: [donativo(10_000)] })
    )
    expect(resultado._tag).toBe("NoAplicable")
  })
})
