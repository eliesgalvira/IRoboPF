// Retenciones sobre rendimientos profesionales desde el 12-07-2015.
import { describe, expect, it } from "vitest"

import { calcularRetencion } from "../../lib/dominio/irpf/autonomos/retenciones"
import type { FechaCivil } from "../../lib/dominio/irpf/autonomos/evidencia"
import { calculado, d, expectImporte } from "./ayudas"

const fecha = (valor: string) => valor as FechaCivil

describe("retención profesional", () => {
  it("paciente particular: sin retención", () => {
    const { valor } = calculado(
      calcularRetencion({
        fecha: fecha("2024-05-10"),
        pagador: "particular",
        territorio: "general",
        ingresoIntegro: d(60),
        inicio: null,
      })
    )
    expectImporte(valor.tipo, "0")
    expectImporte(valor.importe, "0")
  })

  it("mutua o clínica: 15 %", () => {
    const { valor } = calculado(
      calcularRetencion({
        fecha: fecha("2024-03-31"),
        pagador: "obligado-a-retener",
        territorio: "general",
        ingresoIntegro: d(3000),
        inicio: null,
      })
    )
    expectImporte(valor.tipo, "15")
    expectImporte(valor.importe, "450")
  })

  it("7 % en el año de inicio y los dos siguientes, 15 % después", () => {
    const inicio = {
      ejercicioInicio: 2023 as const,
      sinActividadProfesionalAnioAnterior: true,
      comunicadoAlPagador: true,
    }
    const tipo = (valor: string) =>
      calculado(
        calcularRetencion({
          fecha: fecha(valor),
          pagador: "obligado-a-retener",
          territorio: "general",
          ingresoIntegro: d(100),
          inicio,
        })
      ).valor.tipo.toString()
    expect([
      tipo("2023-02-01"),
      tipo("2025-12-31"),
      tipo("2026-01-01"),
    ]).toEqual(["7", "7", "15"])
  })

  it("sin comunicación al pagador, el tipo general", () => {
    const inicio = {
      ejercicioInicio: 2024 as const,
      sinActividadProfesionalAnioAnterior: true,
      comunicadoAlPagador: false,
    }
    expectImporte(
      calculado(
        calcularRetencion({
          fecha: fecha("2024-06-01"),
          pagador: "obligado-a-retener",
          territorio: "general",
          ingresoIntegro: d(100),
          inicio,
        })
      ).valor.tipo,
      "15"
    )
  })

  it("antes del 12-07-2015: tipos históricos (19 % en 2015-07-11, 15 % desde 2015-07-12)", () => {
    const rAntes = calcularRetencion({
      fecha: fecha("2015-07-11"),
      pagador: "obligado-a-retener",
      territorio: "general",
      ingresoIntegro: d(100),
      inicio: null,
    })
    expect(rAntes._tag).toBe("Calculado")
    if (rAntes._tag === "Calculado") {
      expect(rAntes.valor.tipo).toEqual(d("19"))
      expect(rAntes.valor.importe).toEqual(d("19"))
    }
    const rDespues = calcularRetencion({
      fecha: fecha("2015-07-12"),
      pagador: "obligado-a-retener",
      territorio: "general",
      ingresoIntegro: d(100),
      inicio: null,
    })
    expect(rDespues._tag).toBe("Calculado")
    if (rDespues._tag === "Calculado") {
      expect(rDespues.valor.tipo).toEqual(d("15"))
      expect(rDespues.valor.importe).toEqual(d("15"))
    }
  })

  it("Ceuta y Melilla (art. 95.1 RIRPF): reducción del 60 % desde 05-07-2018 (6 % general y 2,8 % inicio) y 50 % antes (7,5 %)", () => {
    const r2024 = calcularRetencion({
      fecha: fecha("2024-03-31"),
      pagador: "obligado-a-retener",
      territorio: "ceuta-melilla",
      ingresoIntegro: d(1000),
      inicio: null,
    })
    expect(r2024._tag).toBe("Calculado")
    if (r2024._tag === "Calculado") {
      expect(r2024.valor.tipo).toEqual(d("6"))
      expect(r2024.valor.importe).toEqual(d("60"))
    }
    const rInicio = calcularRetencion({
      fecha: fecha("2024-03-31"),
      pagador: "obligado-a-retener",
      territorio: "ceuta-melilla",
      ingresoIntegro: d(1000),
      inicio: {
        ejercicioInicio: 2024,
        sinActividadProfesionalAnioAnterior: true,
        comunicadoAlPagador: true,
      },
    })
    expect(rInicio._tag).toBe("Calculado")
    if (rInicio._tag === "Calculado") {
      expect(rInicio.valor.tipo).toEqual(d("2.8"))
      expect(rInicio.valor.importe).toEqual(d("28"))
    }
    const r2017 = calcularRetencion({
      fecha: fecha("2017-06-15"),
      pagador: "obligado-a-retener",
      territorio: "ceuta-melilla",
      ingresoIntegro: d(1000),
      inicio: null,
    })
    expect(r2017._tag).toBe("Calculado")
    if (r2017._tag === "Calculado") {
      expect(r2017.valor.tipo).toEqual(d("7.5"))
      expect(r2017.valor.importe).toEqual(d("75"))
    }
  })
})
