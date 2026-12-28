// Modelo 130 (arts. 109 y 110 RIRPF): importes calculados a mano.
import type Decimal from "decimal.js"
import { describe, expect, it } from "vitest"

import {
  calcularModelo130,
  type DatosModelo130,
  type TrimestreAcumulado,
} from "../../lib/dominio/irpf/autonomos/modelo-130"
import { actividad, calculado, d, expectImporte, gasto, paso } from "./ayudas"

const acumulado = (
  ingresos: Decimal.Value,
  cambios: Partial<TrimestreAcumulado> = {},
  modalidad: "normal" | "simplificada" = "normal"
): TrimestreAcumulado => ({
  rendimiento: actividad({ ingresos: d(ingresos), modalidad }),
  rendimientoIrregularAcumulado: d(0),
  retencionesAcumuladas: d(0),
  ingresosConRetencionAcumulados: d(0),
  ...cambios,
})

const base: Omit<DatosModelo130, "trimestres"> = {
  ejercicio: 2024,
  naturaleza: "profesional",
  referenciaDispensa: {
    _tag: "EjercicioAnterior",
    ingresos: d(10000),
    ingresosConRetencion: d(0),
  },
  rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(50000) },
  irregularObtenidoDeFormaHabitual: false,
}

describe("modelo 130", () => {
  it("minoración de 75 euros por trimestre con arrastre (rendimiento anterior de 9.500)", () => {
    const { valor } = calculado(
      calcularModelo130({
        ...base,
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(9500) },
        trimestres: [
          acumulado(250),
          acumulado(1000),
          acumulado(1500),
          acumulado(1500),
        ],
      })
    )
    const [t1, t2, t3, t4] = valor.trimestres
    // T1: 50 − min(75, 50) = 0, arrastre 25
    expectImporte(t1?.minoracion ?? d(-1), "50")
    expectImporte(t1?.aIngresar ?? d(-1), "0")
    // T2: 200 − 50 (pago anterior sin minoración) = 150; 150 − (75 + 25) = 50
    expectImporte(t2?.pagosAnteriores ?? d(-1), "50")
    expectImporte(t2?.aIngresar ?? d(-1), "50")
    // T3: 300 − 200 = 100; 100 − 75 = 25
    expectImporte(t3?.pagosAnteriores ?? d(-1), "200")
    expectImporte(t3?.aIngresar ?? d(-1), "25")
    // T4: 300 − 300 = 0
    expectImporte(t4?.aIngresar ?? d(-1), "0")
    expectImporte(valor.totalIngresado, "75")
  })

  it("dispensa del profesional con al menos el 70 % de ingresos retenidos el año anterior", () => {
    const { valor } = calculado(
      calcularModelo130({
        ...base,
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(10000),
          ingresosConRetencion: d(8000),
        },
        trimestres: [acumulado(5000), acumulado(10000)],
      })
    )
    expect(valor.trimestres.map((trimestre) => trimestre.obligado)).toEqual([
      false,
      false,
    ])
    expectImporte(valor.totalIngresado, "0")
  })

  it("inicio de actividad: la dispensa se mide en el periodo del pago", () => {
    const resultado = calculado(
      calcularModelo130({
        ...base,
        referenciaDispensa: { _tag: "InicioActividad" },
        trimestres: [
          acumulado(1000, {
            ingresosConRetencionAcumulados: d(800),
            retencionesAcumuladas: d(120),
          }),
          acumulado(2000, {
            ingresosConRetencionAcumulados: d(1000),
            retencionesAcumuladas: d(150),
          }),
        ],
      })
    )
    const [t1, t2] = resultado.valor.trimestres
    expect(t1?.obligado).toBe(false)
    // 20 % de 2.000 − 150 de retenciones
    expectImporte(t2?.aIngresar ?? d(-1), "250")
    expect(paso(resultado.pasos, "t1.dispensa").estado).toBe(
      "pendiente_verificacion"
    )
  })

  it("2026: T1–T3 con el 5 % de difícil justificación y T4 con el 10 % y tope de 3.000", () => {
    const resultado = calculado(
      calcularModelo130({
        ...base,
        ejercicio: 2026,
        trimestres: [
          acumulado(10000, {}, "simplificada"),
          acumulado(20000, {}, "simplificada"),
          acumulado(30000, {}, "simplificada"),
          acumulado(40000, {}, "simplificada"),
        ],
      })
    )
    const pagos = resultado.valor.trimestres.map((trimestre) =>
      trimestre.aIngresar.toString()
    )
    // RN acumulado: 9.500, 19.000, 28.500 y 37.000
    expect(pagos).toEqual(["1900", "1900", "1900", "1700"])
    expect(resultado.provisional).toBe(true)
  })

  it("sin actividad el ejercicio anterior: rendimiento previo cero y minoración de 100", () => {
    const resultado = calculado(
      calcularModelo130({
        ...base,
        rendimientoEjercicioAnterior: { _tag: "SinActividad" },
        trimestres: [acumulado(1000)],
      })
    )
    // 20 % de 1.000 − 100
    expectImporte(resultado.valor.trimestres[0]?.minoracion ?? d(-1), "100")
    expectImporte(resultado.valor.totalIngresado, "100")
    expect(paso(resultado.pasos, "t1.minoracion").estado).toBe(
      "pendiente_verificacion"
    )
  })

  it("inicio de actividad: el 70 % se mide en cada trimestre, no en el acumulado", () => {
    const { valor } = calculado(
      calcularModelo130({
        ...base,
        referenciaDispensa: { _tag: "InicioActividad" },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(20000) },
        trimestres: [
          acumulado(10000, {
            ingresosConRetencionAcumulados: d(10000),
            retencionesAcumuladas: d(1500),
          }),
          // Acumulado: 10.000 de 12.000 con retención (83 %); T2: 0 de 2.000.
          acumulado(12000, {
            ingresosConRetencionAcumulados: d(10000),
            retencionesAcumuladas: d(1500),
          }),
        ],
      })
    )
    const [t1, t2] = valor.trimestres
    expect(t1?.obligado).toBe(false)
    expect(t2?.obligado).toBe(true)
    // 12.000 × 20 % − 1.500
    expectImporte(t2?.aIngresar ?? d(-1), "900")
  })

  it("primer año sin actividad previa: dispensa trimestral y minoración de 100", () => {
    const { valor } = calculado(
      calcularModelo130({
        ...base,
        referenciaDispensa: { _tag: "InicioActividad" },
        rendimientoEjercicioAnterior: { _tag: "SinActividad" },
        trimestres: [
          acumulado(3000, {
            ingresosConRetencionAcumulados: d(3000),
            retencionesAcumuladas: d(210),
          }),
          acumulado(5000, {
            ingresosConRetencionAcumulados: d(3000),
            retencionesAcumuladas: d(210),
          }),
        ],
      })
    )
    expect(valor.trimestres.map((t) => t.obligado)).toEqual([false, true])
    // 5.000 × 20 % − 210 − 100
    expectImporte(valor.totalIngresado, "690")
  })

  it("inicio con acumulados que decrecen: incompleto", () => {
    expect(
      calcularModelo130({
        ...base,
        referenciaDispensa: { _tag: "InicioActividad" },
        trimestres: [
          acumulado(5000, { ingresosConRetencionAcumulados: d(4000) }),
          acumulado(4000, { ingresosConRetencionAcumulados: d(4000) }),
        ],
      })._tag
    ).toBe("Incompleto")
  })

  it("Ceuta y Melilla (art. 110.2 RIRPF): tipo reducido del 8 % desde 2018 (60 % reducción sobre 20 %)", () => {
    const ceuta = acumulado(10000)
    const r = calcularModelo130({
      ...base,
      trimestres: [
        {
          ...ceuta,
          rendimiento: { ...ceuta.rendimiento, territorio: "ceuta-melilla" },
        },
      ],
    })
    expect(r._tag).toBe("Calculado")
    if (r._tag === "Calculado") {
      // acumulado(10000) usa modalidad "normal" (sin difícil justificación): 8 % de 10.000 = 800 €
      expect(r.valor.trimestres[0]!.pagoSinMinoracion).toEqual(d("800"))
      expect(r.valor.trimestres[0]!.aIngresar).toEqual(d("800"))
    }
  })

  it("2014 calcula modelo 130 histórico y las retenciones empresariales siguen fuera de alcance", () => {
    const r2014 = calcularModelo130({
      ...base,
      ejercicio: 2014,
      trimestres: [acumulado(1000)],
    })
    expect(r2014._tag).toBe("Calculado")
    if (r2014._tag === "Calculado") {
      expect(r2014.valor.trimestres[0]!.aIngresar).toEqual(d("200"))
    }
    expect(
      calcularModelo130({
        ...base,
        naturaleza: "empresarial",
        trimestres: [acumulado(1000, { retencionesAcumuladas: d(10) })],
      })._tag
    ).toBe("FueraDeAlcance")
  })

  it("un trimestre con rendimiento negativo no da devolución", () => {
    const { valor } = calculado(
      calcularModelo130({
        ...base,
        trimestres: [
          acumulado(1000),
          {
            ...acumulado(1000),
            rendimiento: {
              ...acumulado(1000).rendimiento,
              gastos: [gasto("compra", 3000)],
            },
          },
        ],
      })
    )
    expectImporte(valor.trimestres[1]?.aIngresar ?? d(-1), "0")
  })
})
