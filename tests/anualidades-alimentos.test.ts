import { describe, expect, it } from "vitest"

import {
  type ConsultaRegimenAnualidades,
  regimenAnualidades,
} from "../lib/dominio/irpf/cuota-general/anualidades-alimentos"

const consulta = (
  cambios: Partial<ConsultaRegimenAnualidades>
): ConsultaRegimenAnualidades => ({
  devengo: "2025-12-31",
  importeCentimos: 720_000,
  baseLiquidableGeneralCentimos: 4_500_000,
  perceptoresConDerechoAlMinimo: [false],
  ...cambios,
})

const regimen = (cambios: Partial<ConsultaRegimenAnualidades>) => {
  const r = regimenAnualidades(consulta(cambios))
  return r._tag === "EscalaSeparada"
    ? `${r._tag} +${r.incrementoMinimoCentimos}`
    : r._tag === "NoAplicable"
      ? `${r._tag} ${r.motivo}`
      : r._tag
}

describe("régimen de las anualidades por alimentos a los hijos", () => {
  it("el incremento cambia con el devengo del 1 de enero de 2015", () => {
    expect(regimen({ devengo: "2012-12-31" })).toBe("EscalaSeparada +160000")
    expect(regimen({ devengo: "2014-12-31" })).toBe("EscalaSeparada +160000")
    expect(regimen({ devengo: "2015-01-01" })).toBe("EscalaSeparada +198000")
    expect(regimen({ devengo: "2026-12-31" })).toBe("EscalaSeparada +198000")
  })

  it("cita la redacción de los arts. 64 y 75 vigente al devengo", () => {
    const redacciones = (devengo: string) => {
      const { fundamentos } = regimenAnualidades(consulta({ devengo }))
      return [fundamentos.estatal.redaccion, fundamentos.autonomico.redaccion]
    }
    expect(redacciones("2014-12-31")).toEqual([
      "BOE-A-2006-20764",
      "BOE-A-2009-20375",
    ])
    expect(redacciones("2015-01-01")).toEqual([
      "BOE-A-2014-12327",
      "BOE-A-2014-12327",
    ])
    // LO 1/2025, DF 14.ª: remite a las anualidades del art. 7.k desde el 3-4-2025.
    expect(redacciones("2025-04-02")).toEqual([
      "BOE-A-2014-12327",
      "BOE-A-2014-12327",
    ])
    expect(redacciones("2025-04-03")).toEqual([
      "BOE-A-2025-76",
      "BOE-A-2025-76",
    ])
  })

  it("sin hijos con derecho al mínimo, si no son inferiores a la base liquidable general, cuota ordinaria", () => {
    for (const devengo of ["2014-12-31", "2025-12-31"]) {
      for (const perceptoresConDerechoAlMinimo of [[false], [false, false]]) {
        expect(
          regimen({
            devengo,
            importeCentimos: 4_500_000,
            perceptoresConDerechoAlMinimo,
          })
        ).toBe("NoAplicable ImporteNoInferiorABaseLiquidableGeneral")
      }
    }
    expect(regimen({ importeCentimos: 4_499_999 })).toBe(
      "EscalaSeparada +198000"
    )
  })

  it("los hijos con derecho al mínimo se miran antes que el umbral de la base", () => {
    // Base general de 20.000 € y anualidades de 20.000 €: sin el reparto por
    // hijo no se sabe si la parte que se grava aparte es inferior a la base.
    for (const devengo of ["2014-12-31", "2025-12-31"]) {
      for (const perceptoresConDerechoAlMinimo of [
        [true],
        [true, false],
        [false, true],
      ]) {
        for (const importeCentimos of [2_000_000, 2_500_000]) {
          expect(
            regimen({
              devengo,
              importeCentimos,
              baseLiquidableGeneralCentimos: 2_000_000,
              perceptoresConDerechoAlMinimo,
            })
          ).toBe("NoDeterminado")
        }
      }
    }
  })

  it("perceptores con derecho al mínimo por descendientes: no determinado sin reparto de la convivencia", () => {
    const con = (devengo: string, perceptores: boolean[]) =>
      regimen({ devengo, perceptoresConDerechoAlMinimo: perceptores })
    expect(con("2015-12-31", [true])).toBe("NoDeterminado")
    expect(con("2015-12-31", [true, true])).toBe("NoDeterminado")
    expect(con("2015-12-31", [true, false])).toBe("NoDeterminado")
    expect(con("2015-12-31", [false, false])).toBe("EscalaSeparada +198000")
    expect(con("2014-12-31", [true])).toBe("NoDeterminado")
    expect(con("2014-12-31", [false, true])).toBe("NoDeterminado")
    expect(con("2014-12-31", [false])).toBe("EscalaSeparada +160000")
  })

  it("el motivo cita la STS 1054/2026 y el TEAC y la falta de reparto de la convivencia", () => {
    const detalle = (devengo: string, perceptores: boolean[]) => {
      const r = regimenAnualidades(
        consulta({ devengo, perceptoresConDerechoAlMinimo: perceptores })
      )
      return r._tag === "NoDeterminado" ? r.detalle : r._tag
    }
    for (const [devengo, perceptores] of [
      ["2012-12-31", [true]],
      ["2014-12-31", [true, false]],
      ["2015-01-01", [true]],
      ["2025-12-31", [true, false]],
    ] as const) {
      const texto = detalle(devengo, [...perceptores])
      expect(texto).toContain("STS 1054/2026, de 23 de septiembre, FJ 6.º")
      expect(texto).toContain("RG 00/10590/2022")
      expect(texto).toContain("períodos de convivencia efectiva")
    }
    expect(detalle("2014-12-31", [true])).toContain("1 de enero de 2015")
    expect(detalle("2025-12-31", [true, false])).toContain(
      "a hijos con derecho al mínimo por descendientes y a hijos sin él"
    )
  })

  it("custodia compartida con períodos sucesivos sin solapamiento (STS 1054/2026) aplica escala separada solo sobre la parte atribuible fuera de convivencia", () => {
    const r = regimenAnualidades(
      consulta({
        importeCentimos: 720_000,
        perceptoresConDerechoAlMinimo: [true],
        atribucionPorHijo: [
          {
            conDerechoAlMinimo: true,
            obligacionJudicial: true,
            periodosConvivencia: [{ desde: "2025-01-01", hasta: "2025-05-31" }],
            periodosAnualidad: [
              {
                desde: "2025-06-01",
                hasta: "2025-12-31",
                importeCentimos: 420_000,
              },
            ],
          },
        ],
      })
    )
    expect(r._tag).toBe("EscalaSeparada")
    if (r._tag === "EscalaSeparada") {
      expect(r.importeCentimos).toBe(420_000)
      expect(r.incrementoMinimoCentimos).toBe(198_000)
      expect(r.modalidad).toBe("SucesivaCustodiaCompartida")
    }
  })

  it("rechaza con fallo cerrado el solapamiento temporal entre convivencia y anualidad", () => {
    const r = regimenAnualidades(
      consulta({
        importeCentimos: 720_000,
        perceptoresConDerechoAlMinimo: [true],
        atribucionPorHijo: [
          {
            conDerechoAlMinimo: true,
            obligacionJudicial: true,
            periodosConvivencia: [{ desde: "2025-01-01", hasta: "2025-06-01" }],
            periodosAnualidad: [
              {
                desde: "2025-06-01",
                hasta: "2025-12-31",
                importeCentimos: 420_000,
              },
            ],
          },
        ],
      })
    )
    expect(r._tag).toBe("NoDeterminado")
    if (r._tag === "NoDeterminado") {
      expect(r.motivo).toBe("SolapamientoTemporal")
      expect(r.detalle).toContain("sucesiva, nunca simultánea")
    }
  })

  it("sin obligación judicial aplica cuota ordinaria y suma exacto con hijos mixtos", () => {
    const sinJudicial = regimenAnualidades(
      consulta({
        importeCentimos: 360_000,
        perceptoresConDerechoAlMinimo: [false],
        atribucionPorHijo: [
          {
            conDerechoAlMinimo: false,
            obligacionJudicial: false,
            importeCentimos: 360_000,
          },
        ],
      })
    )
    expect(sinJudicial._tag).toBe("NoAplicable")
    if (sinJudicial._tag === "NoAplicable") {
      expect(sinJudicial.motivo).toBe("SinImporteComputable")
    }

    const mixto = regimenAnualidades(
      consulta({
        importeCentimos: 900_000,
        perceptoresConDerechoAlMinimo: [true, false],
        atribucionPorHijo: [
          {
            conDerechoAlMinimo: true,
            obligacionJudicial: true,
            periodosConvivencia: [{ desde: "2025-01-01", hasta: "2025-04-30" }],
            periodosAnualidad: [
              {
                desde: "2025-05-01",
                hasta: "2025-12-31",
                importeCentimos: 480_000,
              },
            ],
          },
          {
            conDerechoAlMinimo: false,
            obligacionJudicial: true,
            importeCentimos: 300_000,
          },
        ],
      })
    )
    expect(mixto._tag).toBe("EscalaSeparada")
    if (mixto._tag === "EscalaSeparada") {
      expect(mixto.importeCentimos).toBe(780_000)
      expect(mixto.modalidad).toBe("SucesivaCustodiaCompartida")
    }
  })
})
