import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  calcularRetencionTrabajoAeat,
  type CasoRetencionTrabajo,
} from "../lib/dominio/irpf/retenciones/retencion-trabajo-aeat"

const dosDescendientes = [
  {
    edad: 8,
    computoPorEntero: true,
    discapacidad: "sin-discapacidad" as const,
    movilidadReducida: false,
    adopcionOAcogimientoMenosTresAnios: false,
  },
  {
    edad: 5,
    computoPorEntero: true,
    discapacidad: "sin-discapacidad" as const,
    movilidadReducida: false,
    adopcionOAcogimientoMenosTresAnios: false,
  },
]

const casoRetencionCalculable = (
  overrides: Partial<CasoRetencionTrabajo> = {}
): CasoRetencionTrabajo => ({
  anio: 2026,
  edad: 40,
  retribucionAnualCentimos: 30_000_00,
  cotizacionesCentimos: 1_944_00,
  situacionFamiliar: "situacion3",
  situacionLaboral: "activo",
  contrato: "general",
  discapacidad: "sin-discapacidad",
  movilidadGeografica: false,
  descendientes: [],
  ascendientes: [],
  irregular1Centimos: 0,
  irregular2Centimos: 0,
  pensionCompensatoriaConyugeCentimos: 0,
  anualidadesAlimentosHijosCentimos: 0,
  residenciaCeutaMelilla: false,
  rendimientosCeutaMelilla: false,
  pagosViviendaHabitual: false,
  ...overrides,
})

describe("calcularRetencionTrabajoAeat", () => {
  it.effect(
    "calcula el tipo e importe anual de retención para un asalariado sin regularización",
    () =>
      Effect.gen(function* () {
        const resultado = yield* calcularRetencionTrabajoAeat(
          casoRetencionCalculable({ anio: 2025 }),
          { modo: "canonico" }
        )

        expect(resultado).toMatchObject({
          _tag: "RetencionTrabajoCalculada",
          baseRetencionCentimos: 2_605_600,
          minimoPersonalFamiliarCentimos: 555_000,
          cuotaRetencionCentimos: 492_780,
          tipoRetencionPorcentaje: "16.42",
          importeRetencionAnualCentimos: 492_600,
        })
      })
  )

  it.effect(
    "aplica movilidad reducida del perceptor con discapacidad en gastos y mínimo",
    () =>
      Effect.gen(function* () {
        const resultado = yield* calcularRetencionTrabajoAeat(
          casoRetencionCalculable({
            anio: 2025,
            discapacidad: "de33a65",
            movilidadReducidaPerceptor: true,
          }),
          { modo: "canonico" }
        )

        expect(resultado).toMatchObject({
          _tag: "RetencionTrabajoCalculada",
          baseRetencionCentimos: 1_830_600,
          minimoPersonalFamiliarCentimos: 1_155_000,
          cuotaRetencionCentimos: 157_644,
          tipoRetencionPorcentaje: "5.25",
          importeRetencionAnualCentimos: 157_500,
        })
      })
  )

  it.effect("devuelve retención cero cuando aplica el límite exento", () =>
    Effect.gen(function* () {
      const resultado = yield* calcularRetencionTrabajoAeat(
        casoRetencionCalculable({
          anio: 2025,
          retribucionAnualCentimos: 15_876_00,
          cotizacionesCentimos: 1_028_77,
        }),
        { modo: "canonico" }
      )

      expect(resultado).toMatchObject({
        _tag: "RetencionTrabajoCalculada",
        tipoRetencionPorcentaje: "0.00",
        importeRetencionAnualCentimos: 0,
      })
    })
  )

  it.effect.each([
    [2026, 461_734],
    [2019, 531_738],
  ] as const)(
    "usa el umbral %i de situacion 2 con dos descendientes",
    ([anio, limiteEsperado]) =>
      Effect.gen(function* () {
        const resultado = yield* calcularRetencionTrabajoAeat(
          casoRetencionCalculable({
            anio,
            situacionFamiliar: "situacion2",
            descendientes: dosDescendientes,
          }),
          { modo: "canonico" }
        )

        expect(resultado.limite43Centimos).toBe(limiteEsperado)
      })
  )

  it.effect(
    "rechaza casos incompletos sin confundirlos con una liquidación anual",
    () =>
      Effect.gen(function* () {
        const caso: CasoRetencionTrabajo = {
          anio: 2026,
          retribucionAnualCentimos: 30_000_00,
          situacionFamiliar: "general",
          descendientes: 0,
          ascendientes: 0,
          discapacidad: "sin-discapacidad",
        }

        const error = yield* calcularRetencionTrabajoAeat(caso, {
          modo: "canonico",
        }).pipe(Effect.flip)

        expect(error._tag).toBe("ResultadoNoSoportado")
      })
  )
})
