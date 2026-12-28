// Tests are Effect entry points, so they provide the AEAT service layer directly.
// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  calcularRetencionTrabajoAeat,
  type CasoRetencionTrabajo,
} from "../../retenciones/retencion-trabajo-aeat"
import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  simularRetencionTrabajo,
  type DescendienteRetencion,
  type EntradaRetencionTrabajo,
} from "../retencion-trabajo/simulador-retencion-trabajo"

const d = (valor: Decimal.Value) => new Decimal(valor)

const SIN_DISCAPACIDAD = {
  grado: "sin_discapacidad",
  asistenciaOMovilidadReducida: false,
} as const

const caso = (
  anio: AnioFiscal,
  cambios: Partial<EntradaRetencionTrabajo> = {}
): EntradaRetencionTrabajo => ({
  anio,
  fechaPago: Option.none(),
  mesDevengo: Option.none(),
  diferimientoPagador: Option.none(),
  retribucionesAnuales: d(30000),
  reduccionesIrregulares: d(0),
  cotizaciones: d(1905),
  situacionFamiliar: "situacion3",
  tipoPerceptor: "activo",
  edad: 40,
  discapacidad: SIN_DISCAPACIDAD,
  movilidadGeografica: false,
  prolongacionActividadLaboral: false,
  descendientes: [],
  ascendientes: [],
  pensionCompensatoriaConyuge: d(0),
  anualidadesAlimentosHijos: d(0),
  contrato: "general",
  pagosViviendaHabitualConFinanciacionAjena: false,
  rendimientosCeutaMelilla: false,
  ...cambios,
})

const resumen = (entrada: EntradaRetencionTrabajo) =>
  simularRetencionTrabajo(entrada).pipe(
    Effect.map((simulacion) => ({
      periodo: simulacion.periodo,
      base: simulacion.baseRetencion.toFixed(2),
      cuota: simulacion.cuotaRetencion.toFixed(4),
      tipo: simulacion.tipoRetencion.toFixed(2),
      importe: simulacion.importeAnual.liquidado.toFixed(2),
    }))
  )

describe("simulador de retenciones del trabajo 2012-2014 (tipo previo entero)", () => {
  it.effect(
    "2012: la escala complementaria de la DA 35.ª no se aplica a los pagos de enero",
    () =>
      Effect.gen(function* () {
        // Base 25.443: escala 6.415,754 − 1.236,24 (mínimo 5.151 al 24 %) = 5.179,514.
        // Complementaria: 287,516 − 38,6325 = 248,8835. Tipo previo 18,09 → 18; enero 17,27 → 17.
        const diciembre = yield* simularRetencionTrabajo(
          caso(2012, {
            fechaPago: Option.some("2012-12-31"),
            mesDevengo: Option.some(12),
          })
        )
        const enero = yield* simularRetencionTrabajo(
          caso(2012, {
            fechaPago: Option.some("2012-01-15"),
            mesDevengo: Option.some(1),
          })
        )

        expect(diciembre.periodo).toBe("2012-desde-febrero")
        expect(diciembre.baseRetencion.toFixed(2)).toBe("25443.00")
        expect(diciembre.cuotaEscala.toFixed(4)).toBe("5179.5140")
        expect(
          Option.getOrThrow(diciembre.cuotaEscalaComplementaria).toFixed(4)
        ).toBe("248.8835")
        expect(Option.getOrThrow(diciembre.tipoPrevioEntero).toFixed(0)).toBe(
          "18"
        )
        expect(diciembre.tipoRetencion.toFixed(2)).toBe("18.00")
        expect(diciembre.importeAnual.liquidado.toFixed(2)).toBe("5400.00")

        expect(enero.periodo).toBe("2012-enero-sin-complementaria")
        expect(Option.isNone(enero.cuotaEscalaComplementaria)).toBe(true)
        expect(Option.getOrThrow(enero.tipoPrevioEntero).toFixed(0)).toBe("17")
        expect(enero.importeAnual.liquidado.toFixed(2)).toBe("5100.00")
      })
  )

  it.effect(
    "2014: resta la deducción del art. 85 bis al importe previo y expresa el tipo con dos decimales",
    () =>
      Effect.gen(function* () {
        // RNT 13.111 → reducción 4.080 − 0,35 × 3.931 = 2.704,15; base 10.406,85.
        // Cuota 1.261,404 + 39,418875; tipo previo 9,29 → 9; importe previo 1.260.
        // Deducción 85 bis: 400 − 0,1 × 2.406,85 = 159,315 → (1.260 − 159,315) / 14.000 = 7,862 %.
        const simulacion = yield* simularRetencionTrabajo(
          caso(2014, { retribucionesAnuales: d(14000), cotizaciones: d(889) })
        )

        expect(simulacion.baseRetencion.toFixed(2)).toBe("10406.85")
        expect(simulacion.cuotaRetencion.toFixed(6)).toBe("1300.822875")
        expect(Option.getOrThrow(simulacion.tipoPrevioEntero).toFixed(0)).toBe(
          "9"
        )
        expect(Option.getOrThrow(simulacion.importePrevio).toFixed(2)).toBe(
          "1260.00"
        )
        expect(Option.getOrThrow(simulacion.deduccionArt85Bis).toFixed(3)).toBe(
          "159.315"
        )
        expect(simulacion.tipoRetencion.toFixed(2)).toBe("7.86")
        expect(simulacion.importeAnual.liquidado.toFixed(2)).toBe("1100.40")
      })
  )

  it.effect(
    "2014: el límite del art. 85.3 suma la deducción del art. 85 bis y el tipo previo redondea por el primer decimal",
    () =>
      Effect.gen(function* () {
        // Base 6.949,5; cuota 431,64 + 13,48875 = 445,12875 > límite 400 + 0,43 × (11.250 − 11.162) = 437,84.
        // Tipo previo 437,84 / 11.250 = 3,89 % → 4; (450 − 400) / 11.250 = 0,444 % → 0,44.
        const simulacion = yield* simularRetencionTrabajo(
          caso(2014, { retribucionesAnuales: d(11250), cotizaciones: d(700) })
        )

        expect(Option.getOrThrow(simulacion.limiteCuota).toFixed(2)).toBe(
          "437.84"
        )
        expect(simulacion.cuotaRetencion.toFixed(2)).toBe("437.84")
        expect(Option.getOrThrow(simulacion.tipoPrevioEntero).toFixed(0)).toBe(
          "4"
        )
        expect(simulacion.tipoRetencion.toFixed(2)).toBe("0.44")
        expect(simulacion.importeAnual.liquidado.toFixed(2)).toBe("49.50")
      })
  )
})

describe("simulador de retenciones del trabajo desde 2015", () => {
  it.effect(
    "2015: la escala cambia para los pagos desde el 12 de julio y 2016 usa la ordinaria",
    () =>
      Effect.gen(function* () {
        // Base 26.095 (2.000 de otros gastos, sin reducción); mínimo 5.550.
        const antes = yield* resumen(
          caso(2015, { fechaPago: Option.some("2015-07-11") })
        )
        const despues = yield* resumen(
          caso(2015, {
            fechaPago: Option.some("2015-07-12"),
            diferimientoPagador: Option.some(false),
          })
        )
        const ordinaria = yield* resumen(caso(2016))

        expect(antes).toEqual({
          periodo: "2015-hasta-11-julio",
          base: "26095.00",
          cuota: "5144.9500",
          tipo: "17.14",
          importe: "5142.00",
        })
        expect(despues).toEqual({
          periodo: "2015-desde-12-julio",
          base: "26095.00",
          cuota: "5042.2250",
          tipo: "16.80",
          importe: "5040.00",
        })
        expect(ordinaria).toMatchObject({ cuota: "4939.5000", tipo: "16.46" })
      })
  )

  it.effect(
    "2018: desde el 5 de julio rigen el cuadro excluyente y la reducción mixta de la DA 47.ª",
    () =>
      Effect.gen(function* () {
        // RNT 14.047,5. Antes: reducción 2015 = 465,39 → base 11.582,11.
        // Después: 465,390625 + (4.166,25 − 465,390625) / 2 = 2.315,82 → base 9.731,68; umbral 12.643.
        const antes = yield* simularRetencionTrabajo(
          caso(2018, {
            fechaPago: Option.some("2018-07-04"),
            retribucionesAnuales: d(15000),
            cotizaciones: d("952.50"),
          })
        )
        const despues = yield* simularRetencionTrabajo(
          caso(2018, {
            fechaPago: Option.some("2018-07-05"),
            diferimientoPagador: Option.some(false),
            retribucionesAnuales: d(15000),
            cotizaciones: d("952.50"),
          })
        )

        expect(antes.reduccionRendimientosTrabajo.toFixed(2)).toBe("465.39")
        expect(antes.tipoRetencion.toFixed(2)).toBe("7.64")
        expect(Option.getOrThrow(antes.limiteExcluyente).toFixed(0)).toBe(
          "12000"
        )
        expect(despues.reduccionRendimientosTrabajo.toFixed(2)).toBe("2315.82")
        expect(despues.baseRetencion.toFixed(2)).toBe("9731.68")
        expect(Option.getOrThrow(despues.limiteExcluyente).toFixed(0)).toBe(
          "12643"
        )
        expect(despues.tipoRetencion.toFixed(2)).toBe("5.29")
        expect(despues.importeAnual.liquidado.toFixed(2)).toBe("793.50")
      })
  )

  it.effect("2021 añade el tramo del 47 % por encima de 300.000 euros", () =>
    Effect.gen(function* () {
      const anterior = yield* resumen(
        caso(2020, { retribucionesAnuales: d(400000), cotizaciones: d(5000) })
      )
      const posterior = yield* resumen(
        caso(2021, { retribucionesAnuales: d(400000), cotizaciones: d(5000) })
      )

      expect(anterior).toMatchObject({ cuota: "166697.0000", tipo: "41.67" })
      expect(posterior).toMatchObject({
        cuota: "168557.0000",
        tipo: "42.13",
        importe: "168520.00",
      })
    })
  )

  it.effect(
    "2023: los pagos de enero siguen la normativa de 2022 y los de febrero la nueva",
    () =>
      Effect.gen(function* () {
        // Enero: reducción 2.761,5, umbral 14.000 y límite del 85.3 hasta 22.000 (860 < 887,775).
        // Febrero: reducción 5.430,39, umbral 15.000, límite hasta 35.200 que no opera.
        const enero = yield* simularRetencionTrabajo(
          caso(2023, {
            fechaPago: Option.some("2023-01-31"),
            mesDevengo: Option.some(1),
            retribucionesAnuales: d(16000),
            cotizaciones: d(1016),
          })
        )
        const febrero = yield* simularRetencionTrabajo(
          caso(2023, {
            fechaPago: Option.some("2023-02-01"),
            mesDevengo: Option.some(2),
            retribucionesAnuales: d(16000),
            cotizaciones: d(1016),
          })
        )

        expect(enero.periodo).toBe("2023-enero-normativa-2022")
        expect(Option.getOrThrow(enero.limiteCuota).toFixed(2)).toBe("860.00")
        expect(enero.tipoRetencion.toFixed(2)).toBe("5.37")
        expect(febrero.periodo).toBe("2023-desde-febrero")
        expect(febrero.reduccionRendimientosTrabajo.toFixed(2)).toBe("5430.39")
        expect(febrero.tipoRetencion.toFixed(2)).toBe("2.37")
        expect(febrero.importeAnual.liquidado.toFixed(2)).toBe("379.20")
      })
  )

  it.effect(
    "2024: hasta el 7 de febrero, cuadro y reducción de 2023; desde el 8, los del RD 142/2024",
    () =>
      Effect.gen(function* () {
        const antes = yield* resumen(
          caso(2024, {
            fechaPago: Option.some("2024-02-07"),
            retribucionesAnuales: d(16000),
            cotizaciones: d(1016),
          })
        )
        const despues = yield* resumen(
          caso(2024, {
            fechaPago: Option.some("2024-02-08"),
            diferimientoPagador: Option.some(false),
            retribucionesAnuales: d(16000),
            cotizaciones: d(1016),
          })
        )

        expect(antes).toMatchObject({ tipo: "2.37", importe: "379.20" })
        // Reducción 7.071; base 5.913; cuota 68,97 > límite 0,43 × (16.000 − 15.876) = 53,32.
        expect(despues).toMatchObject({
          base: "5913.00",
          cuota: "53.3200",
          tipo: "0.33",
          importe: "52.80",
        })
      })
  )

  it.effect(
    "aplica los tipos mínimos del art. 86.2 aunque no se supere el límite excluyente",
    () =>
      Effect.gen(function* () {
        const temporal = yield* simularRetencionTrabajo(
          caso(2025, {
            retribucionesAnuales: d(12000),
            cotizaciones: d(762),
            contrato: "duracion_inferior_al_anio",
          })
        )
        const artista2022 = yield* simularRetencionTrabajo(
          caso(2022, {
            retribucionesAnuales: d(12000),
            cotizaciones: d(762),
            contrato: "relacion_especial_artistas",
          })
        )
        const artista2023 = yield* simularRetencionTrabajo(
          caso(2023, {
            fechaPago: Option.some("2023-12-31"),
            mesDevengo: Option.some(12),
            retribucionesAnuales: d(12000),
            cotizaciones: d(762),
            contrato: "relacion_especial_artistas",
          })
        )

        expect(temporal.exentoPorLimiteExcluyente).toBe(true)
        expect(temporal.tipoRetencion.toFixed(2)).toBe("2.00")
        expect(temporal.importeAnual.liquidado.toFixed(2)).toBe("240.00")
        expect(artista2022.tipoRetencion.toFixed(2)).toBe("15.00")
        expect(artista2023.tipoRetencion.toFixed(2)).toBe("2.00")
      })
  )

  it.effect("rechaza la situación 1 sin descendientes y fecha fuera del ejercicio", () =>
    Effect.gen(function* () {
      const situacion1 = yield* Effect.flip(
        simularRetencionTrabajo(caso(2025, { situacionFamiliar: "situacion1" }))
      )
      const fueraDelEjercicio = yield* Effect.flip(
        simularRetencionTrabajo(
          caso(2025, { fechaPago: Option.some("2024-12-31") })
        )
      )

      expect(situacion1).toMatchObject({
        _tag: "EntradaCuotaDiferencialInvalida",
        campo: "situacionFamiliar",
      })
      expect(fueraDelEjercicio).toMatchObject({ campo: "fechaPago" })
    })
  )

  it.effect("deja trazada cada etapa con su procedencia BOE", () =>
    Effect.gen(function* () {
      const simulacion = yield* simularRetencionTrabajo(caso(2014))
      const pasos = simulacion.traza.map(({ paso }) => paso)

      expect(pasos).toEqual(
        expect.arrayContaining([
          "base_retencion",
          "minimo_personal_familiar",
          "cuota_escala",
          "cuota_escala_complementaria",
          "tipo_previo_entero",
          "deduccion_art_85_bis",
          "tipo_retencion",
          "importe_anual",
        ])
      )
      expect(
        simulacion.traza.every(({ procedencia }) =>
          procedencia.referencias.every((referencia) =>
            referencia.idBoe.startsWith("BOE-A-")
          )
        )
      ).toBe(true)
      // «Con dos decimales» por truncamiento es criterio AEAT, no texto del BOE.
      expect(simulacion.estadoVerificacion).toBe("pendiente_verificacion")
    })
  )
})

describe("contraste con el procedimiento AEAT 2026 ya implementado", () => {
  const descendiente = (
    edad: number,
    computoPorEntero = true,
    grado: DescendienteRetencion["discapacidad"]["grado"] = "sin_discapacidad"
  ): DescendienteRetencion => ({
    edad,
    computoPorEntero,
    adopcionOAcogimientoConIncremento: false,
    discapacidad: { grado, asistenciaOMovilidadReducida: false },
  })

  const gradoExistente = {
    sin_discapacidad: "sin-discapacidad",
    desde_33_hasta_65: "de33a65",
    desde_65: "desde65",
  } as const

  const contratoExistente = {
    general: "general",
    duracion_inferior_al_anio: "inferior-anio",
    relacion_laboral_especial: "especial",
  } as const

  const centimos = (euros: Decimal) => euros.mul(100).toNumber()

  const aCasoExistente = (
    entrada: EntradaRetencionTrabajo,
    contrato: keyof typeof contratoExistente
  ): CasoRetencionTrabajo => ({
    anio: entrada.anio,
    edad: entrada.edad,
    retribucionAnualCentimos: centimos(entrada.retribucionesAnuales),
    cotizacionesCentimos: centimos(entrada.cotizaciones),
    situacionFamiliar: entrada.situacionFamiliar,
    situacionLaboral: entrada.tipoPerceptor,
    contrato: contratoExistente[contrato],
    descendientes: entrada.descendientes.map((hijo) => ({
      edad: hijo.edad,
      computoPorEntero: hijo.computoPorEntero,
      discapacidad: gradoExistente[hijo.discapacidad.grado],
      movilidadReducida: hijo.discapacidad.asistenciaOMovilidadReducida,
      adopcionOAcogimientoMenosTresAnios:
        hijo.adopcionOAcogimientoConIncremento,
    })),
    ascendientes: entrada.ascendientes.map((ascendiente) => ({
      edad: ascendiente.edad,
      convivencia: ascendiente.contribuyentesConDerecho,
      discapacidad: gradoExistente[ascendiente.discapacidad.grado],
      movilidadReducida: ascendiente.discapacidad.asistenciaOMovilidadReducida,
    })),
    discapacidad: gradoExistente[entrada.discapacidad.grado],
    movilidadGeografica: entrada.movilidadGeografica,
    movilidadReducidaPerceptor:
      entrada.discapacidad.asistenciaOMovilidadReducida,
    irregular1Centimos: centimos(entrada.reduccionesIrregulares),
    irregular2Centimos: 0,
    pensionCompensatoriaConyugeCentimos: centimos(
      entrada.pensionCompensatoriaConyuge
    ),
    anualidadesAlimentosHijosCentimos: centimos(
      entrada.anualidadesAlimentosHijos
    ),
    residenciaCeutaMelilla: false,
    rendimientosCeutaMelilla: false,
    pagosViviendaHabitual: entrada.pagosViviendaHabitualConFinanciacionAjena,
  })

  const familias: ReadonlyArray<Partial<EntradaRetencionTrabajo>> = [
    {},
    { situacionFamiliar: "situacion2", descendientes: [descendiente(1)] },
    {
      situacionFamiliar: "situacion1",
      descendientes: [descendiente(7), descendiente(2, false)],
    },
    {
      situacionFamiliar: "situacion2",
      descendientes: [
        descendiente(12),
        descendiente(9),
        descendiente(4, true, "desde_65"),
      ],
      anualidadesAlimentosHijos: d(3000),
    },
    {
      edad: 70,
      discapacidad: {
        grado: "desde_33_hasta_65",
        asistenciaOMovilidadReducida: true,
      },
      ascendientes: [
        {
          edad: 82,
          contribuyentesConDerecho: 3,
          discapacidad: {
            grado: "desde_65",
            asistenciaOMovilidadReducida: false,
          },
        },
      ],
      pensionCompensatoriaConyuge: d(1200),
    },
  ]

  const retribuciones = [
    "9500",
    "15876",
    "15877",
    "16000",
    "17500",
    "19000",
    "21500",
    "28000",
    "35200",
    "35200.01",
    "48000",
    "75000",
    "320000",
  ]

  it.effect(
    "coincide en base, mínimo, cuota, tipo e importe para 2025 y 2026 en una rejilla de casos",
    () =>
      Effect.gen(function* () {
        let comparados = 0

        for (const anio of [2025, 2026] as const) {
          for (const familia of familias) {
            for (const retribucion of retribuciones) {
              for (const [tipoPerceptor, contrato, vivienda] of [
                ["activo", "general", false],
                ["activo", "duracion_inferior_al_anio", true],
                ["pensionista", "general", false],
                ["desempleado", "general", false],
                ["activo", "relacion_laboral_especial", false],
              ] as const) {
                const entrada = caso(anio, {
                  ...familia,
                  retribucionesAnuales: d(retribucion),
                  cotizaciones:
                    tipoPerceptor === "activo"
                      ? d(retribucion).mul("0.0635").toDecimalPlaces(2)
                      : d(0),
                  tipoPerceptor,
                  contrato,
                  pagosViviendaHabitualConFinanciacionAjena: vivienda,
                })
                const propio = yield* simularRetencionTrabajo(entrada)
                const existente = yield* calcularRetencionTrabajoAeat(
                  aCasoExistente(entrada, contrato),
                  { modo: "canonico" }
                )

                expect({
                  base: centimos(propio.baseRetencion.toDecimalPlaces(2)),
                  minimo: centimos(propio.minimo.total.toDecimalPlaces(2)),
                  cuota: centimos(propio.cuotaRetencion.toDecimalPlaces(2)),
                  tipo: propio.tipoRetencion.toFixed(2),
                  importe: centimos(propio.importeAnual.liquidado),
                }).toEqual({
                  base: existente.baseRetencionCentimos,
                  minimo: existente.minimoPersonalFamiliarCentimos,
                  cuota: existente.cuotaRetencionCentimos,
                  tipo: existente.tipoRetencionPorcentaje,
                  importe: existente.importeRetencionAnualCentimos,
                })
                comparados += 1
              }
            }
          }
        }

        expect(comparados).toBe(2 * familias.length * retribuciones.length * 5)
      })
  )
})
