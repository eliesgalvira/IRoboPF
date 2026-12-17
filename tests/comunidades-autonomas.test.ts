import Decimal from "decimal.js"
import { DateTime, Match } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { obtenerParametrosComunidadAutonoma } from "../lib/dominio/irpf/comunidades/comunidad-autonoma"
import { obtenerMinimosAutonomicosIrpf2023 } from "../lib/dominio/normativa/datos/minimos-autonomicos-2023"
import { obtenerMinimosAutonomicosIrpf2022 } from "../lib/dominio/normativa/datos/minimos-autonomicos-2022"

const fechaUtc = (fechaIso: string) =>
  DateTime.toDateUtc(DateTime.makeUnsafe(fechaIso))

describe("comunidad autónoma", () => {
  it("aplica reglas especiales de 2023 para contribuyentes fallecidos", () => {
    const extremaduraGeneral = obtenerParametrosComunidadAutonoma({
      anio: 2023,
      comunidadAutonoma: "extremadura",
    })
    const extremaduraFallecido = obtenerParametrosComunidadAutonoma({
      anio: 2023,
      comunidadAutonoma: "extremadura",
      fechaFallecimiento: fechaUtc("2023-09-14T00:00:00.000Z"),
    })
    const balearsGeneral = obtenerMinimosAutonomicosIrpf2023({
      comunidadAutonoma: "illes-balears",
    })
    const balearsFallecido = obtenerMinimosAutonomicosIrpf2023({
      comunidadAutonoma: "illes-balears",
      fechaFallecimiento: fechaUtc("2023-11-25T00:00:00.000Z"),
    })

    if (
      extremaduraGeneral._tag === "ParametrosComunidadAutonoma" &&
      extremaduraFallecido._tag === "ParametrosComunidadAutonoma"
    ) {
      expect(extremaduraGeneral.escalaAutonomica.tramos[0][1].toString()).toBe(
        "0.08"
      )
      expect(
        extremaduraFallecido.escalaAutonomica.tramos[0][1].toString()
      ).toBe("0.095")
    }

    expect(balearsGeneral.descendientes.segundo.toString()).toBe("2970")
    expect(balearsFallecido.descendientes.segundo.toString()).toBe("2700")
    expect(
      balearsFallecido.ascendientes.mayor65OConDiscapacidad.toString()
    ).toBe("1150")
  })

  it("aplica reglas especiales de 2022 para fallecidos en Comunitat Valenciana", () => {
    const comunitatGeneral = obtenerParametrosComunidadAutonoma({
      anio: 2022,
      comunidadAutonoma: "comunitat-valenciana",
    })
    const comunitatFallecido = obtenerParametrosComunidadAutonoma({
      anio: 2022,
      comunidadAutonoma: "comunitat-valenciana",
      fechaFallecimiento: fechaUtc("2022-10-27T12:00:00.000Z"),
    })
    const minimosGenerales = obtenerMinimosAutonomicosIrpf2022({
      comunidadAutonoma: "comunitat-valenciana",
    })
    const minimosFallecido = obtenerMinimosAutonomicosIrpf2022({
      comunidadAutonoma: "comunitat-valenciana",
      fechaFallecimiento: fechaUtc("2022-10-27T12:00:00.000Z"),
    })

    if (
      comunitatGeneral._tag === "ParametrosComunidadAutonoma" &&
      comunitatFallecido._tag === "ParametrosComunidadAutonoma"
    ) {
      expect(comunitatGeneral.escalaAutonomica.tramos[0][1].toString()).toBe(
        "0.09"
      )
      expect(comunitatFallecido.escalaAutonomica.tramos[0][1].toString()).toBe(
        "0.1"
      )
    }

    expect(minimosGenerales.contribuyente.general.toString()).toBe("6105")
    expect(minimosFallecido.contribuyente.general.toString()).toBe("5550")
  })

  it("aplica la escala de fallecidos 2015 en Illes Balears", () => {
    const balearsFallecido2015 = obtenerParametrosComunidadAutonoma({
      anio: 2015,
      comunidadAutonoma: "illes-balears",
      fechaFallecimiento: fechaUtc("2015-12-30T00:00:00.000Z"),
    })

    Match.valueTags(balearsFallecido2015, {
      ParametrosComunidadAutonoma: (parametros) =>
        expect(parametros.escalaAutonomica.tramos.at(-1)?.[1].toString()).toBe(
          "0.215"
        ),
      ComunidadAutonomaNoSoportada: (resultado) =>
        expect.fail(resultado.motivo),
    })
  })

  it.each([2014, 2015] as const)(
    "selecciona la escala de Galicia %i en el umbral 17707.20 / 17707.21",
    (anio) => {
      const baja = obtenerParametrosComunidadAutonoma({
        anio,
        baseLiquidableGeneral: new Decimal("17707.20"),
        comunidadAutonoma: "galicia",
      })
      const alta = obtenerParametrosComunidadAutonoma({
        anio,
        baseLiquidableGeneral: new Decimal("17707.21"),
        comunidadAutonoma: "galicia",
      })

      Match.valueTags(baja, {
        ParametrosComunidadAutonoma: (parametros) =>
          expect(parametros.escalaAutonomica.tramos[0][1].toString()).toBe(
            "0.115"
          ),
        ComunidadAutonomaNoSoportada: (resultado) =>
          expect.fail(resultado.motivo),
      })
      Match.valueTags(alta, {
        ParametrosComunidadAutonoma: (parametros) =>
          expect(parametros.escalaAutonomica.tramos[0][1].toString()).toBe(
            "0.12"
          ),
        ComunidadAutonomaNoSoportada: (resultado) =>
          expect.fail(resultado.motivo),
      })
    }
  )

  it("reserva 2026 al caso técnico con comunidad simulada estatal", () => {
    const simulada2026 = obtenerParametrosComunidadAutonoma({
      anio: 2026,
      comunidadAutonoma: "simulada-estatal",
    })
    const madrid2026 = obtenerParametrosComunidadAutonoma({
      anio: 2026,
      comunidadAutonoma: "madrid",
    })

    Match.valueTags(simulada2026, {
      ParametrosComunidadAutonoma: (parametros) => {
        expect(parametros.minimoAutonomicoIgualEstatal).toBe(true)
        expect(parametros.escalaAutonomicaIgualEstatal).toBe(true)
      },
      ComunidadAutonomaNoSoportada: (resultado) =>
        expect.fail(resultado.motivo),
    })

    Match.valueTags(madrid2026, {
      ParametrosComunidadAutonoma: () =>
        expect.fail("Madrid 2026 no debe estar soportado en auditoria"),
      ComunidadAutonomaNoSoportada: (resultado) =>
        expect(resultado.motivo).toContain("caso técnico"),
    })
  })
})
