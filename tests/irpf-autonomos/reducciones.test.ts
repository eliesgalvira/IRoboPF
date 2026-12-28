// Reducciones del art. 32 LIRPF: importes calculados a mano por régimen.
import type Decimal from "decimal.js"
import { describe, expect, it } from "vitest"

import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"
import { REDUCCION_IRREGULARES } from "../../lib/dominio/irpf/autonomos/datos-reducciones"
import {
  calcularReducciones,
  type DatosReducciones,
} from "../../lib/dominio/irpf/autonomos/reducciones"
import type { RendimientoNeto } from "../../lib/dominio/irpf/autonomos/rendimiento-neto"
import { calculado, d, expectImporte, paso, sinTramos } from "./ayudas"

const rendimiento = (
  ingresos: Decimal.Value,
  gastos: Decimal.Value,
  dificil: Decimal.Value = 0
): RendimientoNeto => {
  const previo = d(ingresos).minus(gastos)
  return {
    ingresos: d(ingresos),
    gastosDeducibles: d(gastos),
    rendimientoNetoPrevio: previo,
    dificilJustificacion: d(dificil),
    rendimientoNeto: previo.minus(dificil),
  }
}

const TRADE = {
  clienteUnicoOTrade: true,
  obligacionesFormales: true,
  sinRendimientosTrabajo: true,
  sinAtribucionRentas: true,
}

const datos = (
  ejercicio: AnioFiscal,
  rn: RendimientoNeto,
  cambios: Partial<DatosReducciones> = {}
): DatosReducciones => ({
  ejercicio,
  rendimiento: rn,
  rendimientoIrregular: d(0),
  irregularObtenidoDeFormaHabitual: false,
  ingresosSujetosARetencion: rn.ingresos,
  otrasRentasNoExentas: d(0),
  discapacidad: "ninguna",
  hechosDependiente: TRADE,
  reduccionArt20: d(0),
  inicioActividad: null,
  ...cambios,
})

const reducido = (entrada: DatosReducciones) =>
  calculado(calcularReducciones(entrada)).valor

describe("art. 32.2.1.º: actividad económicamente dependiente", () => {
  it("2023–2026: 2.000 + 6.498 − 1,14 × (15.000 − 14.047,5)", () => {
    const valor = reducido(datos(2024, rendimiento(20000, 5000)))
    expectImporte(valor.dependiente, "7412.15")
    expectImporte(valor.rendimientoNetoReducido, "7587.85")
  })

  it("2015–2022: con 15.000 ≥ 14.450 solo quedan los 2.000 generales", () => {
    expectImporte(
      reducido(datos(2022, rendimiento(20000, 5000))).dependiente,
      "2000"
    )
  })

  it("2015–2022: 2.000 + 3.700 − 1,15625 × (12.000 − 11.250)", () => {
    expectImporte(
      reducido(datos(2015, rendimiento(17000, 5000))).dependiente,
      "4832.8125"
    )
  })

  it("2012–2014: 2.652 por encima de 13.260 y tramo intermedio", () => {
    expectImporte(
      reducido(datos(2014, rendimiento(20000, 5000))).dependiente,
      "2652"
    )
    // 4.080 − 0,35 × (10.000 − 9.180)
    expectImporte(
      reducido(datos(2013, rendimiento(14000, 4000))).dependiente,
      "3793"
    )
  })

  it("2012–2014: otras rentas por encima de 6.500 dejan la reducción en 2.652", () => {
    const valor = reducido(
      datos(2012, rendimiento(12000, 3000), { otrasRentasNoExentas: d(7000) })
    )
    expectImporte(valor.dependiente, "2652")
  })

  it("discapacidad cualificada: el saldo no puede ser negativo", () => {
    const valor = reducido(
      datos(2024, rendimiento(20000, 5000), { discapacidad: "cualificada" })
    )
    // 7.412,15 + 7.750 = 15.162,15 > 15.000
    expectImporte(valor.dependiente, "15000")
    expectImporte(valor.rendimientoNetoReducido, "0")
  })

  it("gastos por encima del 30 % o difícil justificación aplicada: no hay reducción por dependencia", () => {
    expectImporte(
      reducido(datos(2024, rendimiento(20000, 6500))).dependiente,
      "0"
    )
    expectImporte(
      reducido(datos(2024, rendimiento(20000, 4000, 800))).dependiente,
      "0"
    )
  })

  it("menos del 70 % de ingresos con retención: no hay reducción por dependencia", () => {
    expectImporte(
      reducido(
        datos(2024, rendimiento(20000, 5000), {
          ingresosSujetosARetencion: d(13999),
        })
      ).dependiente,
      "0"
    )
  })
})

describe("art. 32.2.3.º: rentas inferiores a 12.000 euros", () => {
  const sinTrade = { ...TRADE, clienteUnicoOTrade: false }

  it("1.620 − 0,405 × (10.000 − 8.000), con y sin límite conjunto del art. 20", () => {
    const base = datos(2024, rendimiento(12000, 3000), {
      hechosDependiente: sinTrade,
      otrasRentasNoExentas: d(1000),
    })
    expectImporte(reducido(base).rentasBajas, "810")
    expectImporte(
      reducido({ ...base, reduccionArt20: d(3300) }).rentasBajas,
      "400"
    )
  })

  it("rentas de 7.000: 1.620; rentas de 12.000: nada", () => {
    expectImporte(
      reducido(
        datos(2024, rendimiento(9000, 2000), { hechosDependiente: sinTrade })
      ).rentasBajas,
      "1620"
    )
    expectImporte(
      reducido(
        datos(2024, rendimiento(15000, 3000), { hechosDependiente: sinTrade })
      ).rentasBajas,
      "0"
    )
  })

  it("no existe antes de 2015", () => {
    const valor = reducido(
      datos(2014, rendimiento(9000, 2000), { hechosDependiente: sinTrade })
    )
    expectImporte(valor.rentasBajas, "0")
    expectImporte(valor.rendimientoNetoReducido, "7000")
  })
})

describe("art. 32.1: rendimientos irregulares", () => {
  const sinTrade = { ...TRADE, clienteUnicoOTrade: false }

  it("desde 2015: 30 % sobre un máximo de 300.000", () => {
    const valor = reducido(
      datos(2024, rendimiento(450000, 50000), {
        rendimientoIrregular: d(350000),
        hechosDependiente: sinTrade,
      })
    )
    expectImporte(valor.irregulares, "90000")
    expectImporte(valor.rendimientoNetoReducido, "310000")
  })

  it("2012–2014: 40 % sin límite", () => {
    const valor = reducido(
      datos(2014, rendimiento(450000, 50000), {
        rendimientoIrregular: d(350000),
        hechosDependiente: sinTrade,
      })
    )
    expectImporte(valor.irregulares, "140000")
  })

  it("rendimientos plurianuales obtenidos de forma habitual por la actividad: sin reducción", () => {
    const entrada = (habitual: boolean) =>
      datos(2024, rendimiento(30000, 10000), {
        rendimientoIrregular: d(20000),
        irregularObtenidoDeFormaHabitual: habitual,
        hechosDependiente: sinTrade,
      })
    expectImporte(reducido(entrada(false)).irregulares, "6000")
    const habitual = calculado(calcularReducciones(entrada(true)))
    expectImporte(habitual.valor.irregulares, "0")
    expectImporte(habitual.valor.rendimientoNetoReducido, "20000")
    expect(paso(habitual.pasos, "reduccion-irregulares").estado).toBe(
      "verificado_boe"
    )
  })

  it("sin el límite de 300.000 en el catálogo desde 2015: incompleto, nunca sin límite", () => {
    const resultado = sinTramos(REDUCCION_IRREGULARES.limite, () =>
      calcularReducciones(
        datos(2024, rendimiento(450000, 50000), {
          rendimientoIrregular: d(350000),
          hechosDependiente: sinTrade,
        })
      )
    )
    expect(resultado._tag).toBe("Incompleto")
  })

  it("si además aplica el 32.2, el umbral sobre rendimiento ya reducido queda pendiente", () => {
    const resultado = calculado(
      calcularReducciones(
        datos(2024, rendimiento(30000, 5000), {
          rendimientoIrregular: d(20000),
        })
      )
    )
    // 25.000 − 30 % de 20.000 = 19.000 ≥ 19.747,5? No: 19.000 < 19.747,5.
    // 2.000 + 6.498 − 1,14 × (19.000 − 14.047,5) = 2.852,15
    expectImporte(resultado.valor.dependiente, "2852.15")
    expect(paso(resultado.pasos, "reduccion-dependiente").estado).toBe(
      "pendiente_verificacion"
    )
  })
})

describe("art. 32.3: inicio de actividad", () => {
  const sinTrade = { ...TRADE, clienteUnicoOTrade: false }
  const inicio = {
    ejercicioInicio: 2023 as const,
    primerEjercicioPositivo: 2023 as const,
    actividadAnioAnterior: "ninguna" as const,
    ingresosDeAnteriorEmpleador: d(0),
  }

  it("20 % en el primer ejercicio positivo y el siguiente", () => {
    const valor = reducido(
      datos(2024, rendimiento(40000, 10000), {
        hechosDependiente: sinTrade,
        inicioActividad: inicio,
      })
    )
    expectImporte(valor.inicioActividad, "6000")
    expectImporte(valor.rendimientoNetoReducido, "24000")
    expectImporte(
      reducido(
        datos(2025, rendimiento(40000, 10000), {
          hechosDependiente: sinTrade,
          inicioActividad: inicio,
        })
      ).inicioActividad,
      "0"
    )
  })

  it("límite de 100.000 euros de rendimiento", () => {
    const valor = reducido(
      datos(2024, rendimiento(200000, 50000), {
        hechosDependiente: sinTrade,
        inicioActividad: inicio,
      })
    )
    expectImporte(valor.inicioActividad, "20000")
  })

  it("más del 50 % de ingresos del anterior empleador: sin reducción", () => {
    const valor = reducido(
      datos(2024, rendimiento(40000, 10000), {
        hechosDependiente: sinTrade,
        inicioActividad: { ...inicio, ingresosDeAnteriorEmpleador: d(20001) },
      })
    )
    expectImporte(valor.inicioActividad, "0")
  })

  it("actividad anterior cesada sin rendimientos positivos: sí es inicio", () => {
    const entrada = (
      actividadAnioAnterior: "solo-cesadas-sin-rendimientos-positivos" | "otra"
    ) =>
      datos(2024, rendimiento(25000, 5000), {
        hechosDependiente: sinTrade,
        inicioActividad: {
          ...inicio,
          ejercicioInicio: 2024,
          primerEjercicioPositivo: 2024,
          actividadAnioAnterior,
        },
      })
    const cesadas = calculado(
      calcularReducciones(entrada("solo-cesadas-sin-rendimientos-positivos"))
    )
    // 20 % de 20.000
    expectImporte(cesadas.valor.inicioActividad, "4000")
    expect(paso(cesadas.pasos, "reduccion-inicio").estado).toBe(
      "verificado_boe"
    )
    expectImporte(reducido(entrada("otra")).inicioActividad, "0")
  })

  it("actividad iniciada antes de 2013: incompleto", () => {
    const resultado = calcularReducciones(
      datos(2013, rendimiento(40000, 10000), {
        hechosDependiente: sinTrade,
        inicioActividad: {
          ...inicio,
          ejercicioInicio: 2012,
          primerEjercicioPositivo: 2013,
        },
      })
    )
    expect(resultado._tag).toBe("Incompleto")
  })
})
