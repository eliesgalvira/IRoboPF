import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  calcularBasesIrpf,
  sinPartidasPendientesBases,
  type EntradaBasesIrpf,
} from "../calcular-bases"

const baseEntrada = (
  cambios: Partial<EntradaBasesIrpf> = {}
): EntradaBasesIrpf => ({
  anio: 2025,
  tributacion: { _tag: "Individual" },
  rendimientosTrabajo: [
    {
      titular: "declarante",
      rendimientoNetoCentimos: 4_000_000,
      rendimientoNetoReducidoCentimos: 4_000_000,
    },
  ],
  capitalMobiliario: [],
  capitalInmobiliario: [],
  inmueblesConImputacion: [],
  actividades: [],
  gananciasPatrimoniales: [],
  previsionSocial: {},
  pendientes: sinPartidasPendientesBases,
  ...cambios,
})

describe("P14 · familias ampliadas de base imponible y liquidable", () => {
  it.effect(
    "ganancia desde la operación (arts. 34–37) con amortizaciones y exención vivienda > 65 (art. 33.4.b)",
    () =>
      Effect.gen(function* () {
        // Venta 250.000 € − 10.000 € gastos = 240.000 €; adquisición 150.000 € + 20.000 € mejoras − 15.000 € amortizaciones = 155.000 € → ganancia 85.000 €.
        const ordinaria = yield* calcularBasesIrpf(
          baseEntrada({
            gananciasPatrimoniales: [
              {
                id: "venta-piso",
                importeCentimos: 0,
                operacion: {
                  valorTransmisionCentimos: 25_000_000,
                  gastosTransmisionCentimos: 1_000_000,
                  valorAdquisicionCentimos: 15_000_000,
                  gastosMejorasCentimos: 2_000_000,
                  amortizacionesMinimasCentimos: 1_500_000,
                },
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(ordinaria.baseImponibleAhorroCentimos).toBe(8_500_000)

        const exenta65 = yield* calcularBasesIrpf(
          baseEntrada({
            gananciasPatrimoniales: [
              {
                id: "vivienda-habitual-65",
                importeCentimos: 0,
                operacion: {
                  valorTransmisionCentimos: 25_000_000,
                  gastosTransmisionCentimos: 1_000_000,
                  valorAdquisicionCentimos: 15_000_000,
                },
                exencion: { _tag: "ViviendaHabitualMayor65OGranDependencia" },
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(exenta65.baseImponibleAhorroCentimos).toBe(0)
        expect(exenta65.detalle.gananciasPatrimoniales.totalExentoCentimos).toBe(
          9_000_000
        )
      })
  )

  it.effect(
    "exención por reinversión en vivienda habitual (art. 38.1, total y parcial con hipoteca) y renta vitalicia > 65 (art. 38.3, límite 240.000 €)",
    () =>
      Effect.gen(function* () {
        // Venta neta 300.000 €, hipoteca cancelada 100.000 € → neto a reinvertir 200.000 €.
        // Ganancia 80.000 €. Reinversión de 150.000 € (75 %) → exento 60.000 €, tributa 20.000 €.
        const reinvVivienda = yield* calcularBasesIrpf(
          baseEntrada({
            gananciasPatrimoniales: [
              {
                id: "reinv-viv",
                importeCentimos: 8_000_000,
                exencion: {
                  _tag: "ReinversionViviendaHabitual",
                  valorTransmisionNetoCentimos: 30_000_000,
                  prestamoPendienteCanceladoCentimos: 10_000_000,
                  importeReinvertidoCentimos: 15_000_000,
                },
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(
          reinvVivienda.detalle.gananciasPatrimoniales.totalExentoCentimos
        ).toBe(6_000_000)
        expect(reinvVivienda.baseImponibleAhorroCentimos).toBe(2_000_000)

        // Art. 38.3: venta 300.000 €, ganancia 100.000 €, reinvierte 300.000 € pero tope 240.000 € →
        // exento = 100.000 × 240.000 / 300.000 = 80.000 €, tributa 20.000 €.
        const reinvVitalicia = yield* calcularBasesIrpf(
          baseEntrada({
            gananciasPatrimoniales: [
              {
                id: "reinv-rv",
                importeCentimos: 10_000_000,
                exencion: {
                  _tag: "ReinversionRentaVitaliciaMayor65",
                  valorTransmisionNetoCentimos: 30_000_000,
                  importeReinvertidoCentimos: 30_000_000,
                },
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(
          reinvVitalicia.detalle.gananciasPatrimoniales.totalExentoCentimos
        ).toBe(8_000_000)
        expect(reinvVitalicia.baseImponibleAhorroCentimos).toBe(2_000_000)

        // Antes de 2015, art. 38.3 no existía → BaseImponibleNoSoportada.
        const error2014 = yield* Effect.flip(
          calcularBasesIrpf(
            baseEntrada({
              anio: 2014,
              gananciasPatrimoniales: [
                {
                  id: "reinv-rv-2014",
                  importeCentimos: 1_000_000,
                  exencion: {
                    _tag: "ReinversionRentaVitaliciaMayor65",
                    valorTransmisionNetoCentimos: 10_000_000,
                    importeReinvertidoCentimos: 10_000_000,
                  },
                  origen: { _tag: "Transmision", adquiridoConMasDeUnAnio: true },
                },
              ],
            })
          )
        )
        expect(error2014._tag).toBe("BaseImponibleNoSoportada")

        // Regresión art. 42.4 RIRPF: el límite de 240.000 € es conjunto del contribuyente.
        // Dos ventas de 150.000 € con 50.000 € de ganancia cada una → 1.ª exime 50.000 € (consume 150.000 €),
        // 2.ª solo dispone de 90.000 € → exime 30.000 €; total exento 80.000 € (no 100.000 €), tributan 20.000 €.
        const dosVentasVitalicia = yield* calcularBasesIrpf(
          baseEntrada({
            gananciasPatrimoniales: [
              {
                id: "rv-1",
                importeCentimos: 5_000_000,
                exencion: {
                  _tag: "ReinversionRentaVitaliciaMayor65",
                  valorTransmisionNetoCentimos: 15_000_000,
                  importeReinvertidoCentimos: 15_000_000,
                },
                origen: { _tag: "Transmision" },
              },
              {
                id: "rv-2",
                importeCentimos: 5_000_000,
                exencion: {
                  _tag: "ReinversionRentaVitaliciaMayor65",
                  valorTransmisionNetoCentimos: 15_000_000,
                  importeReinvertidoCentimos: 15_000_000,
                },
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(
          dosVentasVitalicia.detalle.gananciasPatrimoniales.totalExentoCentimos
        ).toBe(8_000_000)
        expect(dosVentasVitalicia.baseImponibleAhorroCentimos).toBe(2_000_000)
      })
  )

  it.effect(
    "regla antiaplicación de pérdidas por recompra de valores homogéneos (art. 33.5.f y g)",
    () =>
      Effect.gen(function* () {
        // Ganancia +5.000 € y pérdida -4.000 € con recompra del 50 % → pérdida diferida 2.000 €, computable -2.000 € → BI ahorro = 3.000 €.
        const res = yield* calcularBasesIrpf(
          baseEntrada({
            gananciasPatrimoniales: [
              {
                id: "g1",
                importeCentimos: 500_000,
                origen: { _tag: "Transmision" },
              },
              {
                id: "p1",
                importeCentimos: -400_000,
                recompraValoresHomogeneos: {
                  bloqueada: true,
                  proporcion: { numerador: 1, denominador: 2 },
                },
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(
          res.detalle.gananciasPatrimoniales
            .totalPerdidaDiferidaPorRecompraCentimos
        ).toBe(200_000)
        expect(res.baseImponibleAhorroCentimos).toBe(300_000)
      })
  )

  it.effect(
    "seguros de vida: rentas vitalicias y temporales inmediatas (art. 25.3.a.2.º y 3.º)",
    () =>
      Effect.gen(function* () {
        // Vitalicia 10.000 €/año constituida con 67 años (20 %) = 2.000 €; temporal 10.000 €/año a 8 años (16 %) = 1.600 €.
        const res = yield* calcularBasesIrpf(
          baseEntrada({
            capitalMobiliario: [
              {
                id: "rv-67",
                clase: "capitalizacion-y-seguros",
                rendimientoIntegroCentimos: 0,
                gastosDeduciblesCentimos: 0,
                rentaAsegurada: {
                  _tag: "VitaliciaInmediata",
                  anualidadCentimos: 1_000_000,
                  edadPerceptorConstitucion: 67,
                },
              },
              {
                id: "rt-8",
                clase: "capitalizacion-y-seguros",
                rendimientoIntegroCentimos: 0,
                gastosDeduciblesCentimos: 0,
                rentaAsegurada: {
                  _tag: "TemporalInmediata",
                  anualidadCentimos: 1_000_000,
                  duracionAnios: 8,
                },
              },
            ],
          })
        )
        expect(res.baseImponibleAhorroCentimos).toBe(360_000)
      })
  )

  it.effect(
    "irregulares > 300.000 € (reparto proporcional exacto) y negativos (0 € de reducción)",
    () =>
      Effect.gen(function* () {
        // Dos rendimientos irregulares de 200.000 € y 200.000 € = 400.000 € → tope 300.000 € → 30 % = 90.000 €.
        const sobreTope = yield* calcularBasesIrpf(
          baseEntrada({
            rendimientosTrabajo: [],
            capitalMobiliario: [
              {
                id: "irreg-1",
                clase: "otros-apartado-4",
                rendimientoIntegroCentimos: 20_000_000,
                gastosDeduciblesCentimos: 0,
                irregular: true,
              },
              {
                id: "irreg-2",
                clase: "otros-apartado-4",
                rendimientoIntegroCentimos: 20_000_000,
                gastosDeduciblesCentimos: 0,
                irregular: true,
              },
            ],
          })
        )
        expect(sobreTope.detalle.capitalMobiliario.reduccionIrregularesCentimos).toBe(
          9_000_000
        )
        expect(sobreTope.baseImponibleGeneralCentimos).toBe(31_000_000)

        // Negativo irregular: 0 € de reducción (nunca reducción negativa).
        const negativo = yield* calcularBasesIrpf(
          baseEntrada({
            rendimientosTrabajo: [],
            capitalMobiliario: [
              {
                id: "irreg-neg",
                clase: "otros-apartado-4",
                rendimientoIntegroCentimos: 100_000,
                gastosDeduciblesCentimos: 300_000,
                irregular: true,
              },
            ],
          })
        )
        expect(negativo.detalle.capitalMobiliario.reduccionIrregularesCentimos).toBe(
          0
        )
        expect(negativo.baseImponibleGeneralCentimos).toBe(-200_000)
      })
  )

  it.effect(
    "reducciones de base: seguro colectivo dependencia (5.000 €), art. 53 discapacidad, art. 54 patrimonio protegido, DA 11.ª deportistas y conjunta",
    () =>
      Effect.gen(function* () {
        const res = yield* calcularBasesIrpf(
          baseEntrada({
            tributacion: { _tag: "ConjuntaBiparental" },
            rendimientosTrabajo: [
              {
                titular: "declarante",
                rendimientoNetoCentimos: 8_000_000,
                rendimientoNetoReducidoCentimos: 8_000_000,
              },
            ],
            previsionSocial: {
              declarante: {
                aportacionesPropiasCentimos: 150_000, // 1.500 €
                primasSeguroColectivoDependenciaCentimos: 600_000, // tope adicional 5.000 €
              },
            },
            previsionDiscapacidad: {
              aportacionPropiaCentimos: 1_500_000, // 15.000 €
              aportacionParienteCentimos: 1_200_000, // tope 10.000 €, pero resto conjunto 24.250 - 15.000 = 9.250 €
            },
            patrimonioProtegido: {
              aportacionCentimos: 1_000_000, // 10.000 €
              otrasAportacionesMismoPatrimonioCentimos: 2_000_000, // suma 30.000 > 24.250 → prorrateo 10/30 × 24.250 = 8.083,33 €
            },
            mutualidadDeportistas: {
              aportacionCentimos: 1_000_000, // 10.000 €
            },
          })
        )
        // Conjunta biparental: 3.400 €
        // Previsión social: 1.500 € + 5.000 € (dependencia) = 6.500 €
        // Art. 53: 15.000 + 9.250 = 24.250 €
        // Art. 54: roundHalfUp(10.000 × 24.250 / 30.000) = 8.083,33 € (808.333 c), exceso 191.667 c trasladable 4 años
        // DA 11.ª: 10.000 €
        // Total reducciones = 340.000 + 650.000 + 2.425.000 + 808.333 + 1.000.000 = 5.223.333 c
        // BL general = 8.000.000 − 5.223.333 = 2.776.667 c
        expect(res.baseLiquidableGeneralCentimos).toBe(2_776_667)
        expect(
          res.detalle.baseLiquidable.excesosPatrimonioProtegidoPendientes
        ).toEqual([{ anioOrigen: 2025, importeCentimos: 191_667 }])
      })
  )

  it.effect(
    "art. 53.1.b y 53.2 LIRPF: 3 familiares aportando 10.000 € cada uno sin aportación propia prorratean 24.250 € (8.083,33 € por familiar, no 4.250 €)",
    () =>
      Effect.gen(function* () {
        const res = yield* calcularBasesIrpf(
          baseEntrada({
            previsionDiscapacidad: {
              aportacionParienteCentimos: 1_000_000,
              otrasAportacionesMismoBeneficiarioCentimos: 2_000_000,
            },
          })
        )
        const red = res.detalle.baseLiquidable.reducciones.find(
          (r) => r.reduccion === "prevision-discapacidad"
        )
        expect(red?.aplicadaEnGeneralCentimos).toBe(808_333)
        expect(res.baseLiquidableGeneralCentimos).toBe(4_000_000 - 808_333)
      })
  )

  it.effect(
    "DA 11.ª.1.5.a y art. 84.2.1.º LIRPF: en tributación conjunta la mutualidad de deportistas usa solo los rendimientos del deportista (5.000 € + 30.000 € cónyuge → límite 5.000 €, no 10.000 €)",
    () =>
      Effect.gen(function* () {
        const res = yield* calcularBasesIrpf(
          baseEntrada({
            tributacion: { _tag: "ConjuntaBiparental" },
            rendimientosTrabajo: [
              {
                titular: "declarante",
                rendimientoNetoCentimos: 500_000,
                rendimientoNetoReducidoCentimos: 500_000,
              },
              {
                titular: "conyuge",
                rendimientoNetoCentimos: 3_000_000,
                rendimientoNetoReducidoCentimos: 3_000_000,
              },
            ],
            mutualidadDeportistas: {
              titular: "declarante",
              aportacionCentimos: 1_000_000,
            },
          })
        )
        const red = res.detalle.baseLiquidable.reducciones.find(
          (r) => r.reduccion === "mutualidad-deportistas"
        )
        expect(red?.aplicadaEnGeneralCentimos).toBe(500_000)
        expect(
          res.detalle.baseLiquidable.excesosMutualidadDeportistasPendientes
        ).toEqual([{ anioOrigen: 2025, importeCentimos: 500_000 }])
      })
  )
})
