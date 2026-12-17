import { DateTime, Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  liquidarIrpfAnual,
  type CasoFiscalAnual,
} from "../lib/dominio/irpf/liquidacion/liquidar-irpf-anual"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
} from "../lib/dominio/irpf/caso-fiscal-anual"

const liquidarCasoCanonico = (caso: CasoFiscalAnual) =>
  Effect.runSync(liquidarIrpfAnual(caso, { modo: "canonico" }))

const fechaUtc = (fechaIso: string) =>
  DateTime.toDateUtc(DateTime.makeUnsafe(fechaIso))

type SituacionIndividual = Extract<
  CasoFiscalAnual["situacionFamiliar"],
  { tipo: "individual" }
>

const casoBase = (
  overrides: Omit<
    Partial<CasoFiscalAnual>,
    "situacionFamiliar" | "rendimientos"
  > & {
    situacionFamiliar?: Partial<SituacionIndividual>
    rendimientos?: Partial<CasoFiscalAnual["rendimientos"]>
  } = {}
): CasoFiscalAnual => {
  const { situacionFamiliar, rendimientos, ...resto } = overrides
  return {
    anio: 2025,
    comunidadAutonoma: "simulada-estatal",
    situacionFamiliar: {
      tipo: "individual",
      edad: 40,
      descendientes: [],
      ascendientes: [],
      discapacidad: sinDiscapacidad,
      ...situacionFamiliar,
    },
    rendimientos: {
      trabajo: [{ importeIntegroCentimos: 30_000_00 }],
      ...rendimientos,
    },
    reducciones: [],
    deducciones: [],
    retencionesSoportadasCentimos: 0,
    pagosACuentaCentimos: 0,
    ...resto,
  }
}

describe("liquidarIrpfAnual", () => {
  it.effect(
    "liquida un primer caso individual con rendimientos del trabajo",
    () =>
      Effect.gen(function* () {
        const resultado = yield* liquidarIrpfAnual(casoBase(), {
          modo: "canonico",
        })

        expect(resultado).toMatchObject({
          _tag: "LiquidacionIrpfAnualCalculada",
          anio: 2025,
          perfil: "renta-individual-general",
          baseImponibleGeneralCentimos: 2_605_600,
          baseLiquidableGeneralCentimos: 2_605_600,
          cuotaIntegraGeneralCentimos: 598_230,
          cuotaMinimoPersonalCentimos: 105_450,
          cuotaLiquidaCentimos: 492_780,
          cuotaDiferencialCentimos: 492_780,
        })
      })
  )

  it("explica la conciliacion entre cuota anual e IRPF final del simulador legacy", () => {
    const caso = casoBase({
      rendimientos: { trabajo: [{ importeIntegroCentimos: 18_000_00 }] },
    })

    expect(liquidarCasoCanonico(caso)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      cuotaLiquidaCentimos: 103_539,
      cuotaDiferencialCentimos: 103_539,
      conciliacionSimuladorLegacy: {
        _tag: "Some",
        value: {
          _tag: "ConciliacionSimuladorLegacy",
          anio: 2025,
          cuotaLiquidadaAnualCentimos: 103_539,
          deduccionSmiCentimos: 5_520,
          cuotaTrasDeduccionSmiCentimos: 98_019,
          rendimientoIntegroTrabajoCentimos: 1_800_000,
          minimoExentoRetencionCentimos: 1_587_600,
          tipoMaximoRetencionNominaPorcentaje: "43",
          limiteRetencionNominaCentimos: 91_332,
          irpfFinalSimuladorCentimos: 91_332,
          diferenciaCuotaDiferencialEIrpfFinalCentimos: 12_207,
        },
      },
    })
  })

  it.effect(
    "resta la retención estimada y la incorpora al rastro general",
    () =>
      Effect.gen(function* () {
        const caso = casoBase({
          retencionTrabajoAeat: {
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
        })

        const resultado = yield* liquidarIrpfAnual(caso, { modo: "canonico" })

        expect(resultado).toMatchObject({
          _tag: "LiquidacionIrpfAnualCalculada",
          cuotaLiquidaCentimos: 492_780,
          retencionesYPagosACuentaCentimos: 492_600,
          cuotaDiferencialCentimos: 180,
        })
        expect(
          resultado.rastro.pasos.some(
            (paso) => paso.titulo === "Retención estimada de trabajo"
          )
        ).toBe(true)
      })
  )

  it.each([
    [66, 127_300, 470_930],
    [76, 153_900, 444_330],
  ] as const)(
    "aplica incremento de mínimo del contribuyente por edad (%i años)",
    (edad, cuotaMinimoPersonalCentimos, cuotaLiquidaCentimos) => {
      expect(
        liquidarCasoCanonico(casoBase({ situacionFamiliar: { edad } }))
      ).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        cuotaMinimoPersonalCentimos,
        cuotaLiquidaCentimos,
        cuotaDiferencialCentimos: cuotaLiquidaCentimos,
      })
    }
  )

  it("integra capital inmobiliario simplificado en la base general", () => {
    const caso = casoBase({
      rendimientos: {
        capitalInmobiliario: [{ importeIntegroCentimos: 1_000_00 }],
      },
    })

    expect(liquidarCasoCanonico(caso)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      baseImponibleGeneralCentimos: 2_705_600,
      baseLiquidableGeneralCentimos: 2_705_600,
      cuotaIntegraGeneralCentimos: 628_230,
      cuotaMinimoPersonalCentimos: 105_450,
      cuotaLiquidaCentimos: 522_780,
      cuotaDiferencialCentimos: 522_780,
    })
  })

  it("integra ganancias patrimoniales sujetas en la base del ahorro", () => {
    const caso = casoBase({
      rendimientos: {
        gananciasPatrimoniales: [
          {
            importeGananciaCentimos: 10_000_00,
            tratamientoMayores65: { _tag: "SinExencionMayores65" },
          },
        ],
      },
    })

    expect(liquidarCasoCanonico(caso)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      gananciaPatrimonialTotalCentimos: 1_000_000,
      gananciaPatrimonialExentaCentimos: 0,
      baseLiquidableAhorroCentimos: 1_000_000,
      cuotaIntegraAhorroCentimos: 198_000,
      cuotaLiquidaCentimos: 690_780,
      cuotaDiferencialCentimos: 690_780,
    })
  })

  it.each([
    [2025, 10_188_000, undefined],
    [2024, 9_988_000, undefined],
    [2023, 9_988_000, undefined],
    [2022, 9_688_000, 10_181_950],
    [2021, 9_688_000, 10_181_950],
    [2020, 9_088_000, 9_581_950],
    [2019, 9_088_000, 9_581_950],
    [2018, 9_088_000, 9_581_950],
    [2017, 9_088_000, 9_581_950],
    [2016, 9_088_000, 9_581_950],
    [2015, 9_288_000, 9_792_223],
    [2014, 10_728_000, 11_270_840],
    [2013, 10_728_000, 11_270_840],
    [2012, 10_728_000, 11_270_840],
  ] as const)(
    "liquida la escala del ahorro de %i para ganancia de 400000 euros",
    (anio, cuotaIntegraAhorroCentimos, cuotaLiquidaCentimos) => {
      const resultado = liquidarCasoCanonico(
        casoBase({
          anio,
          rendimientos: {
            gananciasPatrimoniales: [
              {
                importeGananciaCentimos: 400_000_00,
                tratamientoMayores65: { _tag: "SinExencionMayores65" },
              },
            ],
          },
        })
      )

      expect(resultado).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        baseLiquidableAhorroCentimos: 40_000_000,
        cuotaIntegraAhorroCentimos,
        ...(cuotaLiquidaCentimos === undefined
          ? {}
          : {
              cuotaLiquidaCentimos,
              cuotaDiferencialCentimos: cuotaLiquidaCentimos,
            }),
      })
    }
  )

  it.each([2014, 2013, 2012] as const)(
    "liquida %i con mínimos pre-reforma y sin gasto fijo general de trabajo",
    (anio) => {
      expect(liquidarCasoCanonico(casoBase({ anio }))).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        gastosDeduciblesTrabajoCentimos: 0,
        reduccionRendimientosTrabajoCentimos: 265_200,
        baseImponibleGeneralCentimos: 2_544_300,
        cuotaIntegraGeneralCentimos: 670_327,
        cuotaMinimoPersonalCentimos: 127_487,
        cuotaLiquidaCentimos: 542_840,
        cuotaDiferencialCentimos: 542_840,
      })
    }
  )

  it.each([
    [
      "2014 permanencia <= 1 año va a base general",
      2014,
      "2014-01-01",
      "2014-12-31",
      {
        baseImponibleGeneralCentimos: 3_544_300,
        baseLiquidableAhorroCentimos: 0,
        cuotaLiquidaCentimos: 867_198,
        cuotaDiferencialCentimos: 867_198,
      },
    ],
    [
      "2014 permanencia > 1 año va a base del ahorro",
      2014,
      "2014-01-01",
      "2015-01-02",
      {
        baseImponibleGeneralCentimos: 2_544_300,
        baseLiquidableAhorroCentimos: 1_000_000,
        cuotaIntegraAhorroCentimos: 226_000,
        cuotaLiquidaCentimos: 768_840,
        cuotaDiferencialCentimos: 768_840,
      },
    ],
    [
      "2013 permanencia <= 1 año va a base general",
      2013,
      "2013-01-01",
      "2013-12-31",
      {
        baseImponibleGeneralCentimos: 3_544_300,
        baseLiquidableAhorroCentimos: 0,
        cuotaLiquidaCentimos: 867_198,
        cuotaDiferencialCentimos: 867_198,
      },
    ],
    [
      "2012 transmisión siempre va a base del ahorro",
      2012,
      "2012-01-01",
      "2012-12-31",
      {
        baseImponibleGeneralCentimos: 2_544_300,
        baseLiquidableAhorroCentimos: 1_000_000,
        cuotaIntegraAhorroCentimos: 226_000,
        cuotaLiquidaCentimos: 768_840,
        cuotaDiferencialCentimos: 768_840,
      },
    ],
  ] as const)(
    "clasifica ganancias patrimoniales pre-2015: %s",
    (_desc, anio, fechaAdquisicion, fechaTransmision, esperado) => {
      const caso = casoBase({
        anio,
        rendimientos: {
          gananciasPatrimoniales: [
            {
              importeGananciaCentimos: 10_000_00,
              fechaAdquisicion,
              fechaTransmision,
              tratamientoMayores65: { _tag: "SinExencionMayores65" },
            },
          ],
        },
      })

      expect(liquidarCasoCanonico(caso)).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        gananciaPatrimonialTotalCentimos: 1_000_000,
        ...esperado,
      })
    }
  )

  it("aplica la exencion estatal del 50 por ciento para inmuebles urbanos adquiridos en 2012", () => {
    const caso = casoBase({
      anio: 2012,
      rendimientos: {
        gananciasPatrimoniales: [
          {
            importeGananciaCentimos: 10_000_00,
            fechaAdquisicion: "2012-06-01",
            fechaTransmision: "2025-01-01",
            tratamientoMayores65: { _tag: "SinExencionMayores65" },
            exencionInmuebleUrbanoAdquirido2012: {
              inmuebleUrbano: true,
              tituloOneroso: true,
              fechaAdquisicion: "2012-06-01",
              operacionConPersonaOEntidadVinculada: false,
            },
          },
        ],
      },
    })

    expect(liquidarCasoCanonico(caso)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      gananciaPatrimonialTotalCentimos: 1_000_000,
      gananciaPatrimonialExentaCentimos: 500_000,
      baseLiquidableAhorroCentimos: 500_000,
      cuotaIntegraAhorroCentimos: 105_000,
      cuotaLiquidaCentimos: 647_840,
      cuotaDiferencialCentimos: 647_840,
    })
  })

  it("exime la transmisión de vivienda habitual por contribuyente mayor de 65 años", () => {
    const caso = casoBase({
      situacionFamiliar: { edad: 66 },
      rendimientos: {
        gananciasPatrimoniales: [
          {
            importeGananciaCentimos: 80_000_00,
            tratamientoMayores65: { _tag: "ViviendaHabitualMayores65" },
          },
        ],
      },
    })

    expect(liquidarCasoCanonico(caso)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      gananciaPatrimonialTotalCentimos: 8_000_000,
      gananciaPatrimonialExentaCentimos: 8_000_000,
      baseLiquidableAhorroCentimos: 0,
      cuotaIntegraAhorroCentimos: 0,
      cuotaLiquidaCentimos: 470_930,
      cuotaDiferencialCentimos: 470_930,
    })
  })

  it("exime proporcionalmente la reinversión en renta vitalicia para mayores de 65 años", () => {
    const caso = casoBase({
      situacionFamiliar: { edad: 70 },
      rendimientos: {
        gananciasPatrimoniales: [
          {
            importeGananciaCentimos: 50_000_00,
            tratamientoMayores65: {
              _tag: "ReinversionRentaVitaliciaMayores65",
              importeTransmisionCentimos: 200_000_00,
              importeReinvertidoRentaVitaliciaCentimos: 100_000_00,
              reinversionesPreviasRentaVitaliciaCentimos: 0,
            },
          },
        ],
      },
    })

    expect(liquidarCasoCanonico(caso)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      gananciaPatrimonialTotalCentimos: 5_000_000,
      gananciaPatrimonialExentaCentimos: 2_500_000,
      baseLiquidableAhorroCentimos: 2_500_000,
      cuotaIntegraAhorroCentimos: 513_000,
      cuotaLiquidaCentimos: 983_930,
      cuotaDiferencialCentimos: 983_930,
    })
  })

  it.each([
    [2025, undefined, 472_600, 730_200, 0],
    [2023, undefined, 553_450, 649_800, 0],
    [2022, undefined, 788_125, 416_625, 44_294],
    [2021, undefined, 788_125, 416_625, 44_294],
    [2020, undefined, 788_125, 416_625, 44_294],
    [2019, undefined, 788_125, 416_625, 44_294],
    [2018, undefined, 973_168, 231_582, 79_452],
    [2018, "2018-07-04T00:00:00.000Z", 1_158_211, 46_539, 114_610],
    [2017, undefined, 1_158_211, 46_539, 114_610],
    [2016, undefined, 1_158_211, 46_539, 114_610],
    [2015, undefined, 1_158_211, 46_539, 117_626],
  ] as const)(
    "aplica reducción estatal del trabajo art. 20 en %i (fallecimiento=%s)",
    (
      anio,
      fechaFallecimientoIso,
      baseImponibleGeneralCentimos,
      reduccionRendimientosTrabajoCentimos,
      cuotaLiquidaCentimos
    ) => {
      const caso = casoBase({
        anio,
        ...(fechaFallecimientoIso === undefined
          ? {}
          : { fechaFallecimiento: fechaUtc(fechaFallecimientoIso) }),
        rendimientos: { trabajo: [{ importeIntegroCentimos: 15_000_00 }] },
      })

      expect(liquidarCasoCanonico(caso)).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        baseImponibleGeneralCentimos,
        baseLiquidableGeneralCentimos: baseImponibleGeneralCentimos,
        reduccionRendimientosTrabajoCentimos,
        cuotaLiquidaCentimos,
        cuotaDiferencialCentimos: cuotaLiquidaCentimos,
      })
    }
  )

  it.each([
    [2020, 39_489_858, 16_341_193, 102_675, 16_238_518],
    [2019, 39_489_858, 16_341_193, 102_675, 16_238_518],
    [2018, 39_514_159, 16_351_763, 102_675, 16_249_088],
    [2017, 39_514_159, 16_357_988, 105_450, 16_252_538],
    [2016, 39_522_480, 16_361_608, 105_450, 16_256_158],
    [2015, 39_525_223, 16_367_001, 105_450, 16_261_551],
  ] as const)(
    "liquida Madrid %i a 400000 euros con su escala estatal y autonómica",
    (
      anio,
      baseLiquidableGeneralCentimos,
      cuotaIntegraGeneralCentimos,
      cuotaMinimoPersonalCentimos,
      cuotaLiquidaCentimos
    ) => {
      const caso = casoBase({
        anio,
        comunidadAutonoma: "madrid",
        rendimientos: { trabajo: [{ importeIntegroCentimos: 400_000_00 }] },
      })

      expect(liquidarCasoCanonico(caso)).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        baseLiquidableGeneralCentimos,
        cuotaIntegraGeneralCentimos,
        cuotaMinimoPersonalCentimos,
        cuotaLiquidaCentimos,
      })
    }
  )

  it("selecciona la escala gallega 2015 segun la base liquidable general", () => {
    const casoBaseBaja = casoBase({
      anio: 2015,
      comunidadAutonoma: "galicia",
      rendimientos: { trabajo: [{ importeIntegroCentimos: 20_000_00 }] },
    })
    const casoBaseAlta = casoBase({
      anio: 2015,
      comunidadAutonoma: "galicia",
    })

    expect(liquidarCasoCanonico(casoBaseBaja)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      baseLiquidableGeneralCentimos: 1_673_000,
      cuotaIntegraGeneralCentimos: 362_030,
      cuotaMinimoPersonalCentimos: 116_550,
      cuotaLiquidaCentimos: 245_480,
    })
    expect(liquidarCasoCanonico(casoBaseAlta)).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      baseLiquidableGeneralCentimos: 2_609_500,
      cuotaIntegraGeneralCentimos: 629_616,
      cuotaMinimoPersonalCentimos: 119_325,
      cuotaLiquidaCentimos: 510_291,
    })
  })

  it.each([
    [
      "un descendiente sin discapacidad",
      [{ edad: 10, discapacidad: sinDiscapacidad }],
      151_050,
      447_180,
    ],
    [
      "un descendiente con discapacidad 33-64%",
      [{ edad: 10, discapacidad: discapacidad33a64() }],
      208_050,
      390_180,
    ],
    [
      "descendientes con discapacidad severa y asistencia",
      [
        {
          edad: 10,
          discapacidad: discapacidad33a64({
            necesitaAyudaOMovilidadReducida: true,
          }),
        },
        { edad: 8, discapacidad: discapacidad65OMas },
      ],
      598_230,
      0,
    ],
  ] as const)(
    "aplica mínimo por descendientes: %s",
    (
      _desc,
      descendientes,
      cuotaMinimoPersonalCentimos,
      cuotaLiquidaCentimos
    ) => {
      expect(
        liquidarCasoCanonico(
          casoBase({ situacionFamiliar: { descendientes: [...descendientes] } })
        )
      ).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        cuotaMinimoPersonalCentimos,
        cuotaLiquidaCentimos,
        cuotaDiferencialCentimos: cuotaLiquidaCentimos,
      })
    }
  )

  it.each([
    [
      "mayor de 75 años",
      [{ edad: 78, discapacidad: sinDiscapacidad }],
      153_900,
      444_330,
    ],
    [
      "menor de 65 con discapacidad 33-64%",
      [{ edad: 60, discapacidad: discapacidad33a64() }],
      184_300,
      413_930,
    ],
    [
      "menor de 65 sin discapacidad (ignorado)",
      [{ edad: 60, discapacidad: sinDiscapacidad }],
      105_450,
      492_780,
    ],
  ] as const)(
    "aplica mínimo por ascendientes: %s",
    (
      _desc,
      ascendientes,
      cuotaMinimoPersonalCentimos,
      cuotaLiquidaCentimos
    ) => {
      expect(
        liquidarCasoCanonico(
          casoBase({ situacionFamiliar: { ascendientes: [...ascendientes] } })
        )
      ).toMatchObject({
        _tag: "LiquidacionIrpfAnualCalculada",
        cuotaMinimoPersonalCentimos,
        cuotaLiquidaCentimos,
        cuotaDiferencialCentimos: cuotaLiquidaCentimos,
      })
    }
  )

  it("resta deducción autonómica agregada no desglosada de la cuota líquida", () => {
    expect(
      liquidarCasoCanonico(
        casoBase({ deduccionAutonomicaAgregadaCentimos: 100_00 })
      )
    ).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      deduccionesAutonomicasCentimos: 100_00,
      cuotaLiquidaCentimos: 482_780,
      cuotaDiferencialCentimos: 482_780,
    })
  })

  it.effect(
    "falla con ResultadoNoSoportado para deducciones autonómicas catalogadas no implementadas",
    () =>
      Effect.gen(function* () {
        const caso = casoBase({
          deducciones: [{ codigo: "madrid_gastos_educativos" }],
        })

        const error = yield* liquidarIrpfAnual(caso, {
          modo: "canonico",
        }).pipe(Effect.flip)

        expect(error).toMatchObject({
          _tag: "ResultadoNoSoportado",
          motivo:
            "Deducción autonómica reconocida no implementada: Por gastos educativos",
          fuenteReconocida:
            "docs/fuentes/aeat/manual-renta-2025-parte-2-deducciones-autonomicas.md",
        })
      })
  )

  it("liquida una comunidad real con su escala autonómica de 2025", () => {
    expect(
      liquidarCasoCanonico(casoBase({ comunidadAutonoma: "madrid" }))
    ).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      cuotaIntegraGeneralCentimos: 563_325,
      cuotaMinimoPersonalCentimos: 103_357,
      cuotaLiquidaCentimos: 459_969,
      cuotaDiferencialCentimos: 459_969,
    })
  })

  it("limita las deducciones autonómicas a la cuota autonómica disponible", () => {
    expect(
      liquidarCasoCanonico(
        casoBase({
          comunidadAutonoma: "madrid",
          deduccionAutonomicaAgregadaCentimos: 999_999_00,
        })
      )
    ).toMatchObject({
      _tag: "LiquidacionIrpfAnualCalculada",
      deduccionesAutonomicasCentimos: 213_579,
      cuotaLiquidaCentimos: 246_390,
      cuotaDiferencialCentimos: 246_390,
    })
  })
})
