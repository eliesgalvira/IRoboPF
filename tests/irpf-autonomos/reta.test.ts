// RETA: base elegida (2022) y regularización por ingresos reales (2023–2026).
import Decimal from "decimal.js"
import { Option } from "effect"
import { describe, expect, it } from "vitest"

import { COTIZACION_INGRESOS_REALES } from "../../lib/dominio/irpf/autonomos/datos-reta"
import { calcularRendimientoNeto } from "../../lib/dominio/irpf/autonomos/rendimiento-neto"
import {
  buscarTramo,
  calcularCotizacion2022,
  calcularRegularizacion,
} from "../../lib/dominio/irpf/autonomos/reta"
import {
  calculado,
  d,
  datosRendimiento,
  doceMeses,
  expectImporte,
  gasto,
  mesesCompletos,
  paso,
} from "./ayudas"

const doce = (base: Decimal.Value) => Array.from({ length: 12 }, () => d(base))

const tramoDe = (
  ejercicio: 2023 | 2024 | 2025 | 2026,
  promedio: Decimal.Value
) =>
  Option.map(
    buscarTramo(COTIZACION_INGRESOS_REALES[ejercicio].tramos, d(promedio)),
    (tramo) => `${tramo.tabla}-${tramo.tramo}`
  )

describe("búsqueda de tramo", () => {
  it("respeta la inclusión de cada extremo", () => {
    expect(tramoDe(2023, 670)).toEqual(Option.some("reducida-1"))
    expect(tramoDe(2023, "670.01")).toEqual(Option.some("reducida-2"))
    expect(tramoDe(2023, "1166.69")).toEqual(Option.some("reducida-3"))
    expect(tramoDe(2023, "1166.70")).toEqual(Option.some("general-1"))
    expect(tramoDe(2024, 6000)).toEqual(Option.some("general-11"))
    expect(tramoDe(2024, "6000.01")).toEqual(Option.some("general-12"))
    expect(tramoDe(2025, -500)).toEqual(Option.some("reducida-1"))
  })
})

describe("2022: base elegida", () => {
  it("base mínima general: 960,60 × 30,6 % = 293,94 al mes", () => {
    const resultado = calculado(
      calcularCotizacion2022({
        edadA1DeEnero: 40,
        basesMensuales: doce("960.60"),
      })
    )
    expectImporte(resultado.valor.tipoTotal, "30.6")
    expectImporte(resultado.valor.cuotasMensuales[0] ?? d(0), "293.94")
    expectImporte(resultado.valor.cuotaAnual, "3527.28")
  })

  it("48 o más años: límites de 1.035,90 a 2.113,20", () => {
    expectImporte(
      calculado(
        calcularCotizacion2022({
          edadA1DeEnero: 48,
          basesMensuales: doce("1035.90"),
        })
      ).valor.cuotasMensuales[0] ?? d(0),
      "316.99"
    )
    expect(
      calcularCotizacion2022({ edadA1DeEnero: 50, basesMensuales: doce(2200) })
        ._tag
    ).toBe("Incompleto")
  })

  it("47 años: incompleto (regla de opción no modelada)", () => {
    expect(
      calcularCotizacion2022({ edadA1DeEnero: 47, basesMensuales: doce(1000) })
        ._tag
    ).toBe("Incompleto")
  })
})

describe("2023–2026: regularización por ingresos reales", () => {
  it("R06 (2024): consultoría con 85.000 de ingresos, base provisional 1.200", () => {
    const cuotas = d("4507.20")
    const rendimiento = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          ingresos: d(85000),
          gastos: [gasto("gastos acreditados", 12000)],
          cuotasSeguridadSocial: cuotas,
        })
      )
    )
    expectImporte(rendimiento.valor.dificilJustificacion, "2000")
    expectImporte(rendimiento.valor.rendimientoNeto, "66492.8")

    const regularizacion = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: rendimiento.valor.rendimientoNeto,
        cuotasSeguridadSocial: cuotas,
        meses: doceMeses(2024, 1200),
      })
    )
    const { valor } = regularizacion
    // (66.492,80 + 4.507,20) × 93 % = 66.030; × 30 / 366 días = 5.412,30
    expectImporte(valor.rendimientoComputable, "71000")
    expectImporte(valor.rendimientoComputableNeto, "66030")
    expect(valor.diasRegularizables).toBe(366)
    expectImporte(valor.promedioMensual, "5412.3")
    expect(`${valor.tramo.tabla}-${valor.tramo.tramo}`).toBe("general-11")
    expectImporte(valor.tipoTotal, "31.3")
    // 14.400 × 30 / 366 = 1.180,33 < 1.454,25: todas las bases a la mínima.
    expectImporte(valor.promedioBases, "1180.33")
    expect(valor.contraste).toBe("inferior")
    // 1.200 × 31,3 % = 375,60; 1.454,25 × 31,3 % = 455,18
    expectImporte(valor.cuotaProvisional, "4507.2")
    expectImporte(valor.cuotaDefinitiva, "5462.16")
    expectImporte(valor.diferencia, "954.96")
    expect(regularizacion.provisional).toBe(false)
  })

  it("el divisor son los días regularizables, no los meses: cambia el tramo", () => {
    const { valor } = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: d(22644),
        cuotasSeguridadSocial: d(3756),
        meses: doceMeses(2024, 1000),
      })
    )
    // 26.400 × 93 % = 24.552; × 30 / 366 = 2.012,46 → tramo 5 (no 2.046 / tramo 6)
    expectImporte(valor.promedioMensual, "2012.46")
    expect(`${valor.tramo.tabla}-${valor.tramo.tramo}`).toBe("general-5")
    // (1.062,09 × 31,3 % = 332,43 − 313) × 12 = 233,16 (no 294,60)
    expectImporte(valor.cuotaDefinitiva, "3989.16")
    expectImporte(valor.diferencia, "233.16")
  })

  it("365 días en 2025 y 366 en 2024", () => {
    const de = (ejercicio: 2024 | 2025) =>
      calculado(
        calcularRegularizacion({
          ejercicio,
          rendimientoNeto: d(20000),
          cuotasSeguridadSocial: d(4000),
          meses: doceMeses(ejercicio, 1000),
        })
      ).valor
    expect(de(2024).diasRegularizables).toBe(366)
    expect(de(2025).diasRegularizables).toBe(365)
    // 22.320 × 30 / 366 = 1.829,51; × 30 / 365 = 1.834,52
    expectImporte(de(2024).promedioMensual, "1829.51")
    expectImporte(de(2025).promedioMensual, "1834.52")
  })

  it("base promedio dentro del tramo: las bases provisionales son definitivas aunque un mes esté por debajo", () => {
    const { valor } = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: d("23899.40"),
        cuotasSeguridadSocial: d("4507.20"),
        meses: mesesCompletos(
          2024,
          [
            1000, 1000, 1000, 1000, 1000, 1000, 1400, 1400, 1400, 1400, 1400,
            1400,
          ]
        ),
      })
    )
    // 28.406,60 × 93 % × 30 / 366 = 2.165,42 → tramo 6 [1.078,43, 2.330]
    expect(valor.tramo.tramo).toBe(6)
    // 14.400 × 30 / 366 = 1.180,33: dentro
    expectImporte(valor.promedioBases, "1180.33")
    expect(valor.contraste).toBe("dentro")
    expectImporte(valor.cuotaDefinitiva, "4507.2")
    // Recortar mes a mes reclamaría 147,30.
    expectImporte(valor.diferencia, "0")
  })

  it("base promedio por debajo del tramo: todas a la mínima, compensando diferencias de ambos signos", () => {
    const { valor } = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: d("24462.80"),
        cuotasSeguridadSocial: d("3943.80"),
        meses: mesesCompletos(
          2024,
          [800, 800, 800, 800, 800, 800, 1300, 1300, 1300, 1300, 1300, 1300]
        ),
      })
    )
    expect(valor.tramo.tramo).toBe(6)
    // 12.600 × 30 / 366 = 1.032,79 < 1.078,43
    expectImporte(valor.promedioBases, "1032.79")
    expect(valor.contraste).toBe("inferior")
    // 6 × 250,40 + 6 × 406,90 = 3.943,80; 12 × 337,55 = 4.050,60
    expectImporte(valor.cuotaProvisional, "3943.8")
    expectImporte(valor.cuotaDefinitiva, "4050.6")
    // Subir solo los meses de 800 reclamaría 522,90.
    expectImporte(valor.diferencia, "106.8")
    expect(valor.meses.map((mes) => mes.baseDefinitiva.toString())).toEqual(
      Array.from({ length: 12 }, () => "1078.43")
    )
  })

  it("devolución de oficio si la base promedio supera la máxima del tramo", () => {
    const cuotas = d(7512)
    const { valor } = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: d(5000),
        cuotasSeguridadSocial: cuotas,
        meses: doceMeses(2024, 2000),
      })
    )
    // 12.512 × 93 % × 30 / 366 = 953,78 → tramo 3 reducido, máxima 1.166,70
    expect(`${valor.tramo.tabla}-${valor.tramo.tramo}`).toBe("reducida-3")
    expect(valor.contraste).toBe("superior")
    expectImporte(valor.cuotaDefinitiva, "4382.16")
    expectImporte(valor.diferencia, "-3129.84")
  })

  it("seis meses de alta: el rendimiento se reparte entre sus 181 días", () => {
    const { valor, pasos } = calculado(
      calcularRegularizacion({
        ejercicio: 2025,
        rendimientoNeto: d(12000),
        cuotasSeguridadSocial: d(1884),
        meses: mesesCompletos(2025, [1000, 1000, 1000, 1000, 1000, 1000]),
      })
    )
    // (12.000 + 1.884) × 93 % × 30 / 181 = 2.140,13 → tramo 6 (2025), mínima 1.274,51
    expect(valor.diasRegularizables).toBe(181)
    expectImporte(valor.promedioMensual, "2140.13")
    expect(valor.tramo.tramo).toBe(6)
    // 1.274,51 × 31,4 % = 400,196... → 400,20 × 6
    expectImporte(valor.cuotaDefinitiva, "2401.2")
    expect(paso(pasos, "promedio-mensual").estado).toBe(
      "pendiente_verificacion"
    )
  })

  it("2026: tipo con MEI del 0,9 % y resultado provisional", () => {
    const resultado = calculado(
      calcularRegularizacion({
        ejercicio: 2026,
        rendimientoNeto: d(30000),
        cuotasSeguridadSocial: d(3780),
        meses: doceMeses(2026, 1000),
      })
    )
    expectImporte(resultado.valor.tipoTotal, "31.5")
    expect(resultado.provisional).toBe(true)
  })

  it("sin meses, con meses parciales o fuera del calendario: incompleto", () => {
    const con = (meses: ReturnType<typeof doceMeses>) =>
      calcularRegularizacion({
        ejercicio: 2025,
        rendimientoNeto: d(1000),
        cuotasSeguridadSocial: d(0),
        meses,
      })._tag
    expect(con([])).toBe("Incompleto")
    // Alta el 16 de marzo: 16 de 31 días.
    expect(
      con([{ mes: 3, baseProvisional: d(1000), diasRegularizables: 16 }])
    ).toBe("Incompleto")
    // 29 de febrero en un año no bisiesto.
    expect(
      con([{ mes: 2, baseProvisional: d(1000), diasRegularizables: 29 }])
    ).toBe("Incompleto")
    expect(
      con([
        { mes: 4, baseProvisional: d(1000), diasRegularizables: 30 },
        { mes: 4, baseProvisional: d(1000), diasRegularizables: 30 },
      ])
    ).toBe("Incompleto")
  })
})

describe("cambio de régimen 2022 → 2023 → 2024 → 2025 (mismo fisioterapeuta)", () => {
  it("de la base elegida a la regularización anual", () => {
    // 2022: base mínima elegida.
    const de2022 = calculado(
      calcularCotizacion2022({
        edadA1DeEnero: 40,
        basesMensuales: doce("960.60"),
      })
    )
    expectImporte(de2022.valor.cuotaAnual, "3527.28")

    // 2023: mantiene 960,60 como base provisional; 960,60 × 31,2 % = 299,71.
    const de2023 = calculado(
      calcularRegularizacion({
        ejercicio: 2023,
        rendimientoNeto: d(20000),
        cuotasSeguridadSocial: d("3596.52"),
        meses: doceMeses(2023, "960.60"),
      })
    )
    // (20.000 + 3.596,52) × 93 % × 30 / 365 = 1.803,68 → tramo 4, mínima 1.013,07
    expect(de2023.valor.tramo.tramo).toBe(4)
    expectImporte(de2023.valor.cuotaProvisional, "3596.52")
    expectImporte(de2023.valor.cuotaDefinitiva, "3792.96")
    expectImporte(de2023.valor.diferencia, "196.44")

    // 2024: base provisional 1.000 (313 al mes); rendimiento del caso completo.
    const de2024 = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: d("24650.60"),
        cuotasSeguridadSocial: d(3756),
        meses: doceMeses(2024, 1000),
      })
    )
    // (24.650,60 + 3.756) × 93 % × 30 / 366 = 2.165,42 → tramo 6, mínima 1.078,43
    expect(de2024.valor.tramo.tramo).toBe(6)
    expectImporte(de2024.valor.cuotaDefinitiva, "4050.6")
    expectImporte(de2024.valor.diferencia, "294.6")

    // 2025: base provisional 1.100 (345,40 al mes).
    const de2025 = calculado(
      calcularRegularizacion({
        ejercicio: 2025,
        rendimientoNeto: d("27131.24"),
        cuotasSeguridadSocial: d("4144.80"),
        meses: doceMeses(2025, 1100),
      })
    )
    // (27.131,24 + 4.144,80) × 93 % × 30 / 365 = 2.390,69 → tramo 7, mínima 1.356,21
    expect(de2025.valor.tramo.tramo).toBe(7)
    expectImporte(de2025.valor.cuotaDefinitiva, "5110.2")
    expectImporte(de2025.valor.diferencia, "965.4")

    expect(
      [de2022, de2023, de2024, de2025].map((r) => r.valor.tipoTotal.toString())
    ).toEqual(["30.6", "31.2", "31.3", "31.4"])
  })
})
