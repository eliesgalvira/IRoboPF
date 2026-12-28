/** Las cifras se pintan desde céntimos `bigint` sin pasar por `number`. */
import { describe, expect, it } from "vitest"

import { formatearEuros, formatearExacto, leerImporte } from "./dinero"

describe("dinero desde bigint", () => {
  it("formatea céntimos con miles, coma decimal y menos tipográfico", () => {
    expect(formatearEuros(2_800_000n)).toBe("28.000,00")
    expect(formatearEuros(-28_549n)).toBe("−285,49")
    expect(formatearEuros(5n)).toBe("0,05")
    expect(formatearEuros(0n, { signo: "siempre" })).toBe("0,00")
    expect(formatearEuros(36_992n, { signo: "siempre" })).toBe("+369,92")
  })

  it("no pierde céntimos por encima de 2^53", () => {
    expect(formatearEuros(900_719_925_474_099_312n)).toBe(
      "9.007.199.254.740.993,12"
    )
  })

  it("enseña el importe exacto antes de redondear sin redondearlo", () => {
    expect(formatearExacto("4079.7134")).toBe("4.079,7134")
    expect(formatearExacto("-0.005")).toBe("−0,005")
    expect(formatearExacto("1814.4")).toBe("1.814,40")
  })

  it("lee lo que se teclea en formato español y rechaza más de dos decimales", () => {
    expect(leerImporte("28.000,5")).toBe(2_800_050n)
    expect(leerImporte("1814,40 €")).toBe(181_440n)
    expect(leerImporte("1,234")).toBeNull()
    expect(leerImporte("-5")).toBeNull()
  })

  it("el punto separa miles sólo de tres en tres y si no es el decimal del teclado", () => {
    expect(leerImporte("1.814")).toBe(181_400n)
    expect(leerImporte("1814.40")).toBe(181_440n)
    expect(leerImporte("28000.5")).toBe(2_800_050n)
    expect(leerImporte("1.814.40")).toBeNull()
    expect(leerImporte("18.14,40")).toBeNull()
  })
})
