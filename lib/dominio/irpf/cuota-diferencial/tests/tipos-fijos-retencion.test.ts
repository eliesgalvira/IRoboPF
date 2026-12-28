import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  tipoRetencionCapitalMobiliario,
  tipoRetencionFijoTrabajo,
  tipoRetencionRentaGeneral,
} from "../tipos-fijos-retencion"

const porcentaje = (anio: AnioFiscal, fecha?: string) =>
  tipoRetencionCapitalMobiliario(anio, Option.fromNullishOr(fecha)).pipe(
    Effect.map((tipo) => tipo.porcentaje.toString())
  )

describe("tipos fijos de retención", () => {
  it.effect(
    "capital mobiliario: 21 % en 2012-2014, 20 % o 19,5 % en 2015 según el 12 de julio y 19 % desde 2016",
    () =>
      Effect.gen(function* () {
        const porAnio: Record<string, string> = {}

        for (const anio of [
          2012, 2013, 2014, 2016, 2018, 2023, 2026,
        ] as const) {
          porAnio[anio] = yield* porcentaje(anio)
        }

        expect(porAnio).toEqual({
          2012: "21",
          2013: "21",
          2014: "21",
          2016: "19",
          2018: "19",
          2023: "19",
          2026: "19",
        })
        expect(yield* porcentaje(2015, "2015-07-11")).toBe("20")
        expect(yield* porcentaje(2015, "2015-07-12")).toBe("19.5")
      })
  )

  it.effect(
    "los arrendamientos urbanos siguen la misma elevación y la propiedad intelectual de no autor baja al 15 % desde 2023",
    () =>
      Effect.gen(function* () {
        const arrendamiento2013 = yield* tipoRetencionRentaGeneral({
          anio: 2013,
          clase: "arrendamiento_inmuebles_urbanos",
          fecha: Option.none(),
        })
        const noAutor2022 = yield* tipoRetencionRentaGeneral({
          anio: 2022,
          clase: "propiedad_intelectual_no_autor",
          fecha: Option.none(),
        })
        const noAutor2023 = yield* tipoRetencionRentaGeneral({
          anio: 2023,
          clase: "propiedad_intelectual_no_autor",
          fecha: Option.none(),
        })

        expect(arrendamiento2013.porcentaje.toString()).toBe("21")
        expect(noAutor2022.porcentaje.toString()).toBe("19")
        expect(noAutor2023.porcentaje.toString()).toBe("15")
      })
  )

  it.effect(
    "administradores: 42 % en 2012-2014, 37 % en 2015 y 35 % después; entidades pequeñas desde 2015",
    () =>
      Effect.gen(function* () {
        const consejero = (anio: AnioFiscal) =>
          tipoRetencionFijoTrabajo({
            anio,
            clase: "administradores_consejeros",
            fecha: Option.none(),
          }).pipe(Effect.map(({ porcentaje }) => porcentaje.toString()))
        const pequena = (anio: AnioFiscal, fecha?: string) =>
          tipoRetencionFijoTrabajo({
            anio,
            clase: "administradores_entidad_inferior_100000",
            fecha: Option.fromNullishOr(fecha),
          }).pipe(Effect.map(({ porcentaje }) => porcentaje.toString()))

        expect(yield* consejero(2013)).toBe("42")
        expect(yield* consejero(2015)).toBe("37")
        expect(yield* consejero(2016)).toBe("35")
        expect(yield* pequena(2015, "2015-03-01")).toBe("20")
        expect(yield* pequena(2015, "2015-10-01")).toBe("19.5")
        expect(yield* pequena(2020)).toBe("19")

        const anterior = yield* Effect.flip(pequena(2014))

        expect(anterior._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )

  it.effect(
    "cursos y conferencias: 15 % hasta agosto de 2012, 21 % hasta 2014, 19 % y 15 % en 2015; 7 % para obras desde 2023",
    () =>
      Effect.gen(function* () {
        const cursos = (anio: AnioFiscal, fecha: string) =>
          tipoRetencionFijoTrabajo({
            anio,
            clase: "cursos_conferencias_obras",
            fecha: Option.some(fecha),
          }).pipe(Effect.map(({ porcentaje }) => porcentaje.toString()))

        expect(yield* cursos(2012, "2012-08-31")).toBe("15")
        expect(yield* cursos(2012, "2012-09-01")).toBe("21")
        expect(yield* cursos(2015, "2015-07-11")).toBe("19")
        expect(yield* cursos(2015, "2015-07-12")).toBe("15")

        const obras2023 = yield* tipoRetencionFijoTrabajo({
          anio: 2023,
          clase: "obras_volumen_inferior_15000",
          fecha: Option.none(),
        })
        const obras2022 = yield* Effect.flip(
          tipoRetencionFijoTrabajo({
            anio: 2022,
            clase: "obras_volumen_inferior_15000",
            fecha: Option.none(),
          })
        )

        expect(obras2023.porcentaje.toString()).toBe("7")
        expect(obras2022._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )

  it.effect("rechaza una fecha de otro ejercicio", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        tipoRetencionCapitalMobiliario(2016, Option.some("2015-12-31"))
      )

      expect(error).toMatchObject({ campo: "fecha" })
    })
  )
})
