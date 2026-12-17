import ExcelJS from "exceljs"
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  auditarRangoSalarial,
  type AnioFiscal,
} from "../lib/dominio/compatibilidad-legacy/progresividad-frio"
import {
  construirBlobXlsxCompatibleConProgreso,
  construirLibroAuditoriaCompatibleConProgreso,
  type ProgresoExportacionCompatible,
} from "../lib/export/auditoria-excel"

const ANIOS_LEGACY = [
  2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
  2025, 2026,
] as const satisfies ReadonlyArray<AnioFiscal>

const HOJAS_LEGACY_COMPLETAS = [
  "CONTROL_GENERAL",
  "CONTROL_TRAMOS_IRPF",
  "COMPARATIVA_INFLACION",
  ...ANIOS_LEGACY.map((anio) => `DAT_${anio}`),
] as const

const OPCIONES_FIXTURE_RAPIDO = {
  detalle: {
    salarioMaximoEuros: 2,
  },
} as const

describe("construirLibroAuditoriaCompatible", () => {
  it.effect(
    "genera la estructura completa de forma incremental con progreso",
    () =>
      Effect.gen(function* () {
        const auditoria = yield* auditarRangoSalarial({
          salarioBrutoAnualMinimoCentimos: 1_500_000,
          salarioBrutoAnualMaximoCentimos: 1_500_000,
          pasoCentimos: 100_000,
          anioComparado: 2012,
          anioReferencia: 2026,
        })
        const eventos: Array<ProgresoExportacionCompatible> = []
        const libro = yield* construirLibroAuditoriaCompatibleConProgreso(
          auditoria,
          {
            ...OPCIONES_FIXTURE_RAPIDO,
            filasPorBloque: 500,
            onProgreso: (progreso) => eventos.push(progreso),
          }
        )

        expect(libro.worksheets.map((hoja) => hoja.name)).toEqual(
          HOJAS_LEGACY_COMPLETAS
        )
        expect(eventos.some((evento) => evento.hoja === "DAT_2026")).toBe(true)
        expect(eventos.at(-1)?.porcentaje).toBe(100)
      })
  )

  it.effect(
    "genera un XLSX compatible progresivo sin retener un Workbook ExcelJS",
    () =>
      Effect.gen(function* () {
        const eventos: Array<ProgresoExportacionCompatible> = []
        const archivo = yield* construirBlobXlsxCompatibleConProgreso(
          {
            ...OPCIONES_FIXTURE_RAPIDO,
            filasPorBloque: 2,
            onProgreso: (progreso) => eventos.push(progreso),
          },
          0
        )
        const libro = new ExcelJS.Workbook()
        yield* Effect.promise(() => archivo.arrayBuffer()).pipe(
          Effect.flatMap((buffer) =>
            Effect.promise(() => libro.xlsx.load(buffer))
          )
        )

        expect(libro.worksheets.map((hoja) => hoja.name)).toEqual(
          HOJAS_LEGACY_COMPLETAS
        )
        expect(libro.getWorksheet("DAT_2026")?.rowCount).toBe(4)
        expect(eventos.at(-1)?.porcentaje).toBe(100)
        expect(
          eventos.at(-1)?.milisegundosTranscurridos
        ).toBeGreaterThanOrEqual(0)
      })
  )
})
