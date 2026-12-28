// Tests are Effect entry points, so they provide the service layer directly.
// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  calcularRetencionTrabajoAeat,
  RetencionTrabajoAeat,
  type CasoRetencionTrabajo,
} from "../lib/dominio/irpf/retenciones/retencion-trabajo-aeat"

describe("calcularRetencionTrabajoAeat", () => {
  it.effect(
    "calcula el tipo e importe anual de retención para un asalariado sin regularización",
    () =>
      Effect.gen(function* () {
        const resultado = yield* calcularRetencionTrabajoAeat(
          {
            anio: 2025,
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
          },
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
          {
            ...casoRetencionCalculable(),
            anio: 2025,
            discapacidad: "de33a65",
            movilidadReducidaPerceptor: true,
          },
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
        {
          anio: 2025,
          edad: 40,
          retribucionAnualCentimos: 15_876_00,
          cotizacionesCentimos: 1_028_77,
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
        },
        { modo: "canonico" }
      )

      expect(resultado).toMatchObject({
        _tag: "RetencionTrabajoCalculada",
        tipoRetencionPorcentaje: "0.00",
        importeRetencionAnualCentimos: 0,
      })
    })
  )

  it.effect("usa el umbral 2026 de situacion 2 con dos descendientes", () =>
    Effect.gen(function* () {
      const resultado = yield* calcularRetencionTrabajoAeat(
        {
          ...casoRetencionCalculable(),
          situacionFamiliar: "situacion2",
          descendientes: [
            {
              edad: 8,
              computoPorEntero: true,
              discapacidad: "sin-discapacidad",
              movilidadReducida: false,
              adopcionOAcogimientoMenosTresAnios: false,
            },
            {
              edad: 5,
              computoPorEntero: true,
              discapacidad: "sin-discapacidad",
              movilidadReducida: false,
              adopcionOAcogimientoMenosTresAnios: false,
            },
          ],
        },
        { modo: "canonico" }
      )

      expect(resultado.limite43Centimos).toBe(461_734)
    })
  )

  it.effect("usa el umbral 2019 de situacion 2 con dos descendientes", () =>
    Effect.gen(function* () {
      const resultado = yield* calcularRetencionTrabajoAeat(
        {
          ...casoRetencionCalculable(),
          anio: 2019,
          retribucionAnualCentimos: 21_000_00,
          situacionFamiliar: "situacion2",
          descendientes: [
            {
              edad: 8,
              computoPorEntero: true,
              discapacidad: "sin-discapacidad",
              movilidadReducida: false,
              adopcionOAcogimientoMenosTresAnios: false,
            },
            {
              edad: 5,
              computoPorEntero: true,
              discapacidad: "sin-discapacidad",
              movilidadReducida: false,
              adopcionOAcogimientoMenosTresAnios: false,
            },
          ],
        },
        { modo: "canonico" }
      )

      // 43 % de 21.000 menos el umbral de 17.634 (art. 81 RIRPF, RD 1461/2018).
      expect(resultado.limite43Centimos).toBe(144_738)
    })
  )

  it.effect("fuera de 2025 y 2026 aplica los parámetros del ejercicio", () =>
    Effect.gen(function* () {
      // Hasta 2022 el límite del 43 % solo alcanza retribuciones de hasta
      // 22.000 euros (art. 85.3 RIRPF); 35.200 rige desde 2023.
      const sinLimite = yield* calcularRetencionTrabajoAeat(
        { ...casoRetencionCalculable(), anio: 2019 },
        { modo: "canonico" }
      )
      expect(sinLimite.limite43Centimos).toBe(sinLimite.cuotaRetencionCentimos)

      // 2013: mínimo de 5.151 euros, escala con gravamen complementario y
      // anualidades por alimentos con el mínimo incrementado en 1.600 euros.
      const anualidades2013 = yield* calcularRetencionTrabajoAeat(
        {
          ...casoRetencionCalculable(),
          anio: 2013,
          cotizacionesCentimos: 1_905_00,
          anualidadesAlimentosHijosCentimos: 3_000_00,
        },
        { modo: "canonico" }
      )
      expect(anualidades2013).toMatchObject({
        minimoPersonalFamiliarCentimos: 515_100,
        baseRetencionCentimos: 2_544_300,
        cuotaRetencionCentimos: 487_490,
        tipoRetencionPorcentaje: "16.00",
      })

      // 2013: el activo de 66 años duplica la reducción de 2.652 euros.
      const mayor65 = yield* calcularRetencionTrabajoAeat(
        {
          ...casoRetencionCalculable(),
          anio: 2013,
          edad: 66,
          retribucionAnualCentimos: 20_000_00,
          cotizacionesCentimos: 1_270_00,
        },
        { modo: "canonico" }
      )
      expect(mayor65).toMatchObject({
        reduccionRendimientosTrabajoCentimos: 530_400,
        baseRetencionCentimos: 1_342_600,
        tipoRetencionPorcentaje: "9.00",
      })
    })
  )

  it.effect(
    "no supone la fecha del pago cuando los parámetros cambian dentro del ejercicio",
    () =>
      Effect.gen(function* () {
        const error = yield* calcularRetencionTrabajoAeat(
          { ...casoRetencionCalculable(), anio: 2015 },
          { modo: "canonico" }
        ).pipe(Effect.flip)

        expect(error._tag).toBe("ResultadoNoSoportado")
        expect(error.motivo).toContain("2015-07-12")
        // El rechazo cita el reglamento de 2015, no el algoritmo de 2026.
        expect(error.fuenteReconocida).toBe(
          "https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820"
        )
        const fuentes = error.rastro.pasos.flatMap((paso) => paso.fuentes)
        expect(fuentes.map((fuente) => fuente.referencia)).not.toContain(
          "docs/fuentes/aeat/algoritmo-retenciones-2026.md"
        )
        expect(fuentes.map((fuente) => fuente.titulo)).toContain(
          "Real Decreto 439/2007, Reglamento del IRPF, art. 86 (tipo de retención con dos decimales y tipos mínimos)"
        )
      })
  )

  it.effect("expone el procedimiento de retención como servicio Effect", () =>
    Effect.gen(function* () {
      const caso = casoRetencionCalculable()
      const retencion = yield* RetencionTrabajoAeat

      const resultado = yield* retencion.calcular(caso, { modo: "canonico" })

      expect(resultado._tag).toBe("RetencionTrabajoCalculada")
      expect(resultado.rastro.titulo).toBe(
        "Procedimiento de retención de trabajo 2026"
      )
    }).pipe(Effect.provide(RetencionTrabajoAeat.layer))
  )

  it.effect(
    "rechaza casos incompletos sin confundirlos con una liquidación anual",
    () =>
      Effect.gen(function* () {
        const caso = casoRetencionBasico()

        const error = yield* calcularRetencionTrabajoAeat(caso, {
          modo: "canonico",
        }).pipe(Effect.flip)

        expect(error).toEqual({
          _tag: "ResultadoNoSoportado",
          motivo:
            "Caso de retención de trabajo no soportado con las entradas actuales",
          fuenteReconocida: "docs/fuentes/aeat/algoritmo-retenciones-2026.md",
          rastro: {
            titulo: "Procedimiento de retención de trabajo 2026",
            pasos: [
              {
                _tag: "PasoExplicacion",
                titulo: "Caso de retención reconocido",
                descripcion:
                  "El motor ha recibido rendimientos del trabajo para calcular una retención a cuenta, no una liquidación anual del IRPF.",
                fuentes: [
                  {
                    titulo: "Algoritmo de retenciones 2026",
                    referencia:
                      "docs/fuentes/aeat/algoritmo-retenciones-2026.md",
                  },
                ],
              },
            ],
          },
        })
      })
  )
})

const casoRetencionBasico = (): CasoRetencionTrabajo => {
  const caso = {
    anio: 2026,
    retribucionAnualCentimos: 30_000_00,
    situacionFamiliar: "general",
    descendientes: 0,
    ascendientes: 0,
    discapacidad: "sin-discapacidad",
  } satisfies CasoRetencionTrabajo

  return caso
}

const casoRetencionCalculable = (): CasoRetencionTrabajo => ({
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
})
