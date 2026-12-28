import { Result } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { calcularActividadesEconomicas } from "../actividades-economicas"
import {
  calcularCapitalInmobiliario,
  type InmuebleArrendado,
} from "../capital-inmobiliario"
import { calcularCapitalMobiliario } from "../capital-mobiliario"
import { clasificarGananciasPatrimoniales } from "../ganancias-patrimoniales"
import { calcularImputacionRentasInmobiliarias } from "../imputacion-rentas-inmobiliarias"

const viviendaBase = (
  contrato: Extract<InmuebleArrendado["uso"], { _tag: "Vivienda" }>["contrato"],
  datos: Partial<InmuebleArrendado> = {}
): InmuebleArrendado => ({
  id: "vivienda",
  rendimientoIntegroCentimos: 1_000_000,
  interesesYGastosFinanciacionCentimos: 0,
  reparacionYConservacionCentimos: 0,
  otrosGastosDeduciblesCentimos: 0,
  uso: { _tag: "Vivienda", contrato },
  ...datos,
})

describe("capital mobiliario (arts. 25, 26 y 46.a)", () => {
  it("separa ahorro (apartados 1 a 3) y general (apartado 4) con sus gastos", () => {
    const resultado = Result.getOrThrow(
      calcularCapitalMobiliario(2025, [
        {
          id: "dividendos",
          clase: "participacion-fondos-propios",
          rendimientoIntegroCentimos: 120_000,
          gastosDeduciblesCentimos: 2_000,
        },
        {
          id: "bono",
          clase: "cesion-capitales-propios",
          rendimientoIntegroCentimos: -50_000,
          gastosDeduciblesCentimos: 0,
        },
        {
          id: "alquiler-maquinaria",
          clase: "otros-apartado-4",
          rendimientoIntegroCentimos: 300_000,
          gastosDeduciblesCentimos: 45_000,
        },
      ])
    )
    expect(resultado.saldoRentaAhorroCentimos).toBe(68_000)
    expect(resultado.rentaGeneralCentimos).toBe(255_000)
    expect(
      resultado.pasos.every(
        (paso) => paso.verificacion.estado === "verificado_boe"
      )
    ).toBe(true)
  })

  it("lleva a la renta general el exceso de capitales cedidos a entidad vinculada sobre el triple de los fondos propios", () => {
    const cesion = (
      participacion: "socio" | "no-societaria",
      anio: 2014 | 2015
    ) =>
      Result.getOrThrow(
        calcularCapitalMobiliario(anio, [
          {
            id: "prestamo-sociedad",
            clase: "cesion-capitales-propios",
            rendimientoIntegroCentimos: 1_000_000,
            gastosDeduciblesCentimos: 0,
            cesionAEntidadVinculada: {
              capitalesPropiosCedidosCentimos: 40_000_000,
              fondosPropiosEntidadCentimos: 10_000_000,
              participacion:
                participacion === "socio"
                  ? { _tag: "ParticipacionSocioEntidad", porcentaje: 50 }
                  : { _tag: "VinculacionNoSocietaria" },
            },
          },
        ])
      )
    // 3 × 100.000 × 50 % = 150.000; exceso 250.000 / 400.000 = 62,5 %.
    expect(cesion("socio", 2015).rentaGeneralCentimos).toBe(625_000)
    expect(cesion("socio", 2015).saldoRentaAhorroCentimos).toBe(375_000)
    // Vinculación no societaria: 5 % hasta 2014 (límite 15.000) y 25 % desde 2015 (límite 75.000).
    expect(cesion("no-societaria", 2014).rentaGeneralCentimos).toBe(962_500)
    expect(cesion("no-societaria", 2015).rentaGeneralCentimos).toBe(812_500)
  })

  it("reduce los irregulares del apartado 4 un 40 % hasta 2014 y un 30 % desde 2015", () => {
    const irregular = (anio: 2014 | 2015, integro: number) =>
      calcularCapitalMobiliario(anio, [
        {
          id: "derechos-autor-heredados",
          clase: "otros-apartado-4",
          rendimientoIntegroCentimos: integro,
          gastosDeduciblesCentimos: 0,
          irregular: true,
        },
      ])
    expect(
      Result.getOrThrow(irregular(2014, 1_000_000)).rentaGeneralCentimos
    ).toBe(600_000)
    expect(
      Result.getOrThrow(irregular(2015, 1_000_000)).rentaGeneralCentimos
    ).toBe(700_000)
    const porEncimaDeLaBaseMaxima = irregular(2015, 30_000_001)
    expect(Result.isSuccess(porEncimaDeLaBaseMaxima)).toBe(true)
    expect(
      Result.getOrThrow(porEncimaDeLaBaseMaxima).reduccionIrregularesCentimos
    ).toBe(9_000_000)
    expect(Result.isSuccess(irregular(2014, 30_000_001))).toBe(true)
  })
})

describe("capital inmobiliario (arts. 22 a 24)", () => {
  it("reproduce el caso del Manual AEAT 2025 de vivienda en zona tensionada con rebaja de renta (90 %)", () => {
    const resultado = Result.getOrThrow(
      calcularCapitalInmobiliario(2025, [
        {
          id: "granollers",
          rendimientoIntegroCentimos: 585_000,
          interesesYGastosFinanciacionCentimos: 15_000,
          reparacionYConservacionCentimos: 15_750,
          otrosGastosDeduciblesCentimos: 83_250,
          elementosAmortizables: [
            {
              baseAmortizacionCentimos: 4_599_000,
              fraccionAnio: { numerador: 9, denominador: 12 },
            },
          ],
          amortizacionBienesMueblesCentimos: 38_813,
          uso: {
            _tag: "Vivienda",
            contrato: {
              fechaCelebracion: "2025-04-01",
              zonaMercadoTensionado: true,
              cumpleLimiteRentaArt17_6LAU: true,
              rentaRebajadaMasDel5PorCiento: true,
            },
          },
        },
      ])
    )
    const [inmueble] = resultado.inmuebles
    expect(inmueble?.amortizacionCentimos).toBe(142_291)
    expect(inmueble?.rendimientoNetoCentimos).toBe(328_709)
    expect(inmueble?.reduccionArrendamientoViviendaCentimos).toBe(295_838)
    expect(inmueble?.rendimientoNetoReducidoCentimos).toBe(32_871)
    expect(resultado.totalCentimos).toBe(32_871)
    const pasoNeto = resultado.pasos.find((paso) =>
      paso.id.endsWith("rendimiento-neto")
    )
    expect(pasoNeto?.verificacion.estado).toBe("pendiente_verificacion")
  })

  it("reproduce el caso del Manual AEAT 2025 de vivienda arrendada a un familiar (mínimo del art. 24)", () => {
    const resultado = Result.getOrThrow(
      calcularCapitalInmobiliario(2025, [
        {
          id: "hermano",
          rendimientoIntegroCentimos: 360_000,
          interesesYGastosFinanciacionCentimos: 420_000,
          reparacionYConservacionCentimos: 0,
          otrosGastosDeduciblesCentimos: 81_100,
          elementosAmortizables: [
            { baseAmortizacionCentimos: 2_925_000 },
            {
              baseAmortizacionCentimos: 150_000,
              fraccionAnio: { numerador: 6, denominador: 12 },
            },
          ],
          uso: {
            _tag: "Vivienda",
            contrato: { fechaCelebracion: "2020-01-01" },
          },
          arrendatarioPariente: {
            valor: {
              _tag: "ValorCatastral",
              valorCatastralCentimos: 1_380_000,
              revision: { _tag: "RevisionColectiva", anioEntradaEnVigor: 2012 },
            },
          },
        },
      ])
    )
    const [inmueble] = resultado.inmuebles
    expect(inmueble?.gastosFinanciacionYConservacionAplicadosCentimos).toBe(
      360_000
    )
    expect(inmueble?.amortizacionCentimos).toBe(90_000)
    expect(inmueble?.rendimientoNetoCentimos).toBe(-171_100)
    expect(inmueble?.reduccionArrendamientoViviendaCentimos).toBe(0)
    expect(inmueble?.rendimientoNetoReducidoCentimos).toBe(-171_100)
    expect(inmueble?.rendimientoComputableCentimos).toBe(15_180)
    expect(inmueble?.excesosPendientes).toEqual([
      { anioOrigen: 2025, importeCentimos: 60_000 },
    ])
  })

  it("hasta 2014 reduce también el rendimiento neto negativo; desde 2015 solo el positivo", () => {
    const negativo = (anio: 2014 | 2015) =>
      Result.getOrThrow(
        calcularCapitalInmobiliario(anio, [
          viviendaBase(
            { fechaCelebracion: "2010-01-01" },
            { otrosGastosDeduciblesCentimos: 1_100_000 }
          ),
        ])
      ).inmuebles[0]
    expect(negativo(2014)?.reduccionArrendamientoViviendaCentimos).toBe(-60_000)
    expect(negativo(2014)?.rendimientoNetoReducidoCentimos).toBe(-40_000)
    expect(negativo(2015)?.reduccionArrendamientoViviendaCentimos).toBe(0)
    expect(negativo(2015)?.rendimientoNetoReducidoCentimos).toBe(-100_000)
  })

  it("2012-2014: reducción del 100 % en la parte de arrendatarios jóvenes con rentas superiores al IPREM", () => {
    const resultado = Result.getOrThrow(
      calcularCapitalInmobiliario(2013, [
        viviendaBase({
          fechaCelebracion: "2012-09-01",
          arrendatarios: 2,
          arrendatariosConReduccionDel100: 1,
        }),
      ])
    )
    expect(resultado.inmuebles[0]?.reduccionArrendamientoViviendaCentimos).toBe(
      800_000
    )
  })

  it("Ley 12/2023: 90/70/60/50 % según los hechos del contrato y 60 % para contratos anteriores al 26-05-2023", () => {
    const reduccion = (
      contrato: Extract<
        InmuebleArrendado["uso"],
        { _tag: "Vivienda" }
      >["contrato"]
    ) =>
      Result.getOrThrow(
        calcularCapitalInmobiliario(2024, [viviendaBase(contrato)])
      ).inmuebles[0]?.reduccionArrendamientoViviendaCentimos
    expect(
      reduccion({
        fechaCelebracion: "2024-02-01",
        zonaMercadoTensionado: true,
        cumpleLimiteRentaArt17_6LAU: true,
        rentaRebajadaMasDel5PorCiento: true,
      })
    ).toBe(900_000)
    expect(
      reduccion({
        fechaCelebracion: "2024-02-01",
        zonaMercadoTensionado: true,
        cumpleLimiteRentaArt17_6LAU: true,
        primerArrendamiento: true,
        arrendatarios: 2,
        arrendatariosDe18a35Anios: 1,
      })
    ).toBe(600_000)
    expect(
      reduccion({
        fechaCelebracion: "2024-02-01",
        alquilerSocialOProgramaPublico: true,
      })
    ).toBe(700_000)
    expect(
      reduccion({
        fechaCelebracion: "2024-02-01",
        rehabilitacionEnLosDosAniosAnteriores: true,
      })
    ).toBe(600_000)
    expect(reduccion({ fechaCelebracion: "2024-02-01" })).toBe(500_000)
    expect(reduccion({ fechaCelebracion: "2023-05-25" })).toBe(600_000)
  })

  it("aplica primero los excesos de intereses y reparación de los cuatro años anteriores y deja caducar los del quinto", () => {
    const resultado = Result.getOrThrow(
      calcularCapitalInmobiliario(2024, [
        {
          id: "local",
          rendimientoIntegroCentimos: 500_000,
          interesesYGastosFinanciacionCentimos: 300_000,
          reparacionYConservacionCentimos: 100_000,
          otrosGastosDeduciblesCentimos: 0,
          excesosPendientes: [
            { anioOrigen: 2019, importeCentimos: 50_000 },
            { anioOrigen: 2020, importeCentimos: 150_000 },
            { anioOrigen: 2022, importeCentimos: 100_000 },
          ],
          uso: { _tag: "OtroUso" },
        },
      ])
    )
    const [inmueble] = resultado.inmuebles
    // Límite 5.000: 2020 (1.500) y 2022 (1.000) primero; del ejercicio solo caben 2.500 de 4.000.
    expect(inmueble?.gastosFinanciacionYConservacionAplicadosCentimos).toBe(
      500_000
    )
    expect(inmueble?.rendimientoNetoCentimos).toBe(0)
    expect(inmueble?.excesosPendientes).toEqual([
      { anioOrigen: 2024, importeCentimos: 150_000 },
    ])
    const sinIngresosSuficientes = Result.getOrThrow(
      calcularCapitalInmobiliario(2024, [
        {
          id: "local",
          rendimientoIntegroCentimos: 100_000,
          interesesYGastosFinanciacionCentimos: 0,
          reparacionYConservacionCentimos: 0,
          otrosGastosDeduciblesCentimos: 0,
          excesosPendientes: [{ anioOrigen: 2020, importeCentimos: 150_000 }],
          uso: { _tag: "OtroUso" },
        },
      ])
    ).inmuebles[0]
    expect(sinIngresosSuficientes?.excesosPendientes).toEqual([])
    expect(sinIngresosSuficientes?.excesosCaducados).toEqual([
      { anioOrigen: 2020, importeCentimos: 50_000 },
    ])
  })

  it("no inventa la reducción de los contratos posteriores al 1-12-2026 (Real Decreto-ley 29/2026)", () => {
    const resultado = calcularCapitalInmobiliario(2026, [
      viviendaBase({ fechaCelebracion: "2026-12-10" }),
    ])
    expect(Result.isFailure(resultado)).toBe(true)
    const fallo = Result.getFailure(resultado)
    expect(fallo._tag === "Some" && fallo.value.precepto).toContain("29/2026")
    expect(
      Result.isFailure(
        calcularCapitalInmobiliario(2026, [
          viviendaBase({
            fechaCelebracion: "2021-12-10",
            finPlazoMinimoProrrogaTacita: "2026-12-10",
          }),
        ])
      )
    ).toBe(true)
  })
})

describe("imputación de rentas inmobiliarias (art. 85 y DA 55.ª)", () => {
  it("reproduce los importes del Manual AEAT 2025", () => {
    const resultado = calcularImputacionRentasInmobiliarias(2025, [
      {
        id: "playa",
        valor: {
          _tag: "ValorCatastral",
          valorCatastralCentimos: 4_080_000,
          revision: { _tag: "RevisionColectiva", anioEntradaEnVigor: 2015 },
        },
      },
      {
        id: "sin-valor-catastral",
        valor: {
          _tag: "SinValorCatastral",
          valorComprobadoCentimos: 0,
          precioAdquisicionCentimos: 10_500_000,
        },
        diasComputables: 62,
      },
      {
        id: "granollers-enero-marzo",
        valor: {
          _tag: "ValorCatastral",
          valorCatastralCentimos: 4_620_000,
          revision: { _tag: "RevisionColectiva", anioEntradaEnVigor: 2012 },
        },
        diasComputables: 90,
      },
    ])
    expect(
      resultado.imputaciones.map((imputacion) => imputacion.imputacionCentimos)
    ).toEqual([44_880, 9_810, 12_531])
    expect(resultado.totalCentimos).toBe(67_221)
  })

  it("prorratea por días del año bisiesto y por titularidad", () => {
    const resultado = calcularImputacionRentasInmobiliarias(2024, [
      {
        id: "mitad",
        valor: {
          _tag: "ValorCatastral",
          valorCatastralCentimos: 10_000_000,
          revision: { _tag: "SinRevisionColectiva" },
        },
        diasComputables: 183,
        porcentajeTitularidad: 50,
      },
    ])
    // 100.000 × 2 % × 183/366 × 50 % = 500.
    expect(resultado.totalCentimos).toBe(50_000)
  })
})

describe("actividades en estimación directa simplificada (art. 30 RIRPF)", () => {
  const actividad = (ingresos: number, gastos: number, id = "a") => ({
    id,
    ingresosIntegrosCentimos: ingresos,
    gastosDeduciblesCentimos: gastos,
  })

  it("5 % sin tope en 2014, con tope de 2.000 euros desde 2015, 7 % en 2023", () => {
    expect(
      calcularActividadesEconomicas(2014, [actividad(15_000_000, 5_000_000)])
        .totalCentimos
    ).toBe(9_500_000)
    expect(
      calcularActividadesEconomicas(2015, [actividad(15_000_000, 5_000_000)])
        .totalCentimos
    ).toBe(9_800_000)
    expect(
      calcularActividadesEconomicas(2023, [actividad(3_000_000, 1_000_000)])
        .totalCentimos
    ).toBe(1_860_000)
    expect(
      calcularActividadesEconomicas(2024, [actividad(3_000_000, 1_000_000)])
        .totalCentimos
    ).toBe(1_900_000)
  })

  it("aplica el porcentaje actividad por actividad y el tope al conjunto, sin deducción sobre la negativa", () => {
    const resultado = calcularActividadesEconomicas(2025, [
      actividad(4_000_000, 1_000_000, "consultoria"),
      {
        ...actividad(2_000_000, 500_000, "formacion"),
        titular: "conyuge" as const,
      },
      actividad(500_000, 900_000, "tienda"),
    ])
    // 5 % de 30.000 (1.500) y de 15.000 (750) = 2.250 → tope 2.000 repartido 1.333,33 / 666,67.
    expect(
      resultado.actividades.map(
        (a) => a.provisionesYGastosDificilJustificacionCentimos
      )
    ).toEqual([133_333, 66_667, 0])
    expect(resultado.totalCentimos).toBe(4_100_000 - 200_000)
    expect(resultado.porTitular).toEqual({
      declarante: 2_466_667,
      conyuge: 1_433_333,
    })
  })
})

describe("ganancias y pérdidas patrimoniales (arts. 45 y 46)", () => {
  const transmision = (
    id: string,
    importe: number,
    adquisicion: string,
    transmisionFecha: string
  ) => ({
    id,
    importeCentimos: importe,
    origen: {
      _tag: "Transmision" as const,
      fechaAdquisicion: adquisicion,
      fechaTransmision: transmisionFecha,
    },
  })

  it("2013-2014: la permanencia de un año o menos va a la general; más de un año, al ahorro", () => {
    const resultado = Result.getOrThrow(
      clasificarGananciasPatrimoniales(2013, [
        transmision("corto", -300_000, "2013-01-10", "2013-11-10"),
        transmision("largo", 500_000, "2010-01-10", "2013-11-10"),
        transmision("bisiesto-un-anio", 100_000, "2012-02-29", "2013-02-28"),
        transmision(
          "bisiesto-mas-de-un-anio",
          70_000,
          "2012-02-29",
          "2013-03-01"
        ),
        {
          id: "premio",
          importeCentimos: 20_000,
          origen: { _tag: "NoTransmision" },
        },
      ])
    )
    expect(resultado.saldoGeneralCentimos).toBe(-180_000)
    expect(resultado.saldoGeneralDeTransmisionesCentimos).toBe(-200_000)
    expect(resultado.saldoAhorroCentimos).toBe(570_000)
  })

  it("2012 y desde 2015 todas las transmisiones van al ahorro", () => {
    for (const anio of [2012, 2015, 2026] as const) {
      const resultado = Result.getOrThrow(
        clasificarGananciasPatrimoniales(anio, [
          transmision("corto", -300_000, "2015-01-10", "2015-02-10"),
          {
            id: "subvencion",
            importeCentimos: 40_000,
            origen: { _tag: "NoTransmision" },
          },
        ])
      )
      expect([
        resultado.saldoGeneralCentimos,
        resultado.saldoAhorroCentimos,
      ]).toEqual([40_000, -300_000])
    }
  })

  it("en 2013-2014 no clasifica una transmisión sin fechas", () => {
    const resultado = clasificarGananciasPatrimoniales(2014, [
      {
        id: "sin-fechas",
        importeCentimos: 100_000,
        origen: { _tag: "Transmision" },
      },
    ])
    expect(Result.isFailure(resultado)).toBe(true)
  })
})

describe("regresiones de la auditoría fiscal", () => {
  it("art. 46.a: con fondos propios negativos todo el rendimiento va a la general, sin pérdida ficticia en el ahorro", () => {
    const resultado = Result.getOrThrow(
      calcularCapitalMobiliario(2025, [
        {
          id: "prestamo-sociedad",
          clase: "cesion-capitales-propios",
          rendimientoIntegroCentimos: 50_000,
          gastosDeduciblesCentimos: 0,
          cesionAEntidadVinculada: {
            capitalesPropiosCedidosCentimos: 1_000_000,
            fondosPropiosEntidadCentimos: -100_000,
            participacion: {
              _tag: "ParticipacionSocioEntidad",
              porcentaje: 100,
            },
          },
        },
      ])
    )
    expect(resultado.rentaGeneralCentimos).toBe(50_000)
    expect(resultado.saldoRentaAhorroCentimos).toBe(0)
  })

  it("art. 7.y (2012-2014): dividendos elegibles exentos hasta 1.500 euros anuales; sin elegibilidad declarada, rechazo", () => {
    const dividendo = (
      id: string,
      integro: number,
      elegibleExencionDividendos?: boolean
    ) => ({
      id,
      clase: "participacion-fondos-propios" as const,
      rendimientoIntegroCentimos: integro,
      gastosDeduciblesCentimos: 0,
      ...(elegibleExencionDividendos === undefined
        ? {}
        : { elegibleExencionDividendos }),
    })
    const ahorro = (
      anio: 2013 | 2014 | 2015,
      lista: ReadonlyArray<ReturnType<typeof dividendo>>
    ) =>
      Result.getOrThrow(calcularCapitalMobiliario(anio, lista))
        .saldoRentaAhorroCentimos
    expect(ahorro(2013, [dividendo("bolsa", 100_000, true)])).toBe(0)
    // 1.000 + 1.000 elegibles: 1.500 exentos; los de una IIC no.
    expect(
      ahorro(2014, [
        dividendo("a", 100_000, true),
        dividendo("b", 100_000, true),
        dividendo("fondo", 30_000, false),
      ])
    ).toBe(80_000)
    expect(ahorro(2015, [dividendo("bolsa", 100_000, true)])).toBe(100_000)
    expect(
      Result.isFailure(
        calcularCapitalMobiliario(2013, [dividendo("sin-dato", 100_000)])
      )
    ).toBe(true)
  })

  it("art. 16.2 RIRPF (2012-2014): sin incremento al 100 % por arrendatario joven si el rendimiento neto es negativo", () => {
    for (const anio of [2012, 2013, 2014] as const) {
      const inmueble = Result.getOrThrow(
        calcularCapitalInmobiliario(anio, [
          viviendaBase(
            {
              fechaCelebracion: "2011-06-01",
              arrendatariosConReduccionDel100: 1,
            },
            { otrosGastosDeduciblesCentimos: 1_100_000 }
          ),
        ])
      ).inmuebles[0]
      expect(inmueble?.rendimientoNetoCentimos).toBe(-100_000)
      expect(inmueble?.rendimientoNetoReducidoCentimos).toBe(-40_000)
    }
  })

  it("art. 23.2 (Ley 12/2023): sin reducción si el contrato en zona tensionada incumple el art. 17.6 LAU; sin el dato, rechazo", () => {
    const contrato = (cumpleLimiteRentaArt17_6LAU?: boolean) =>
      calcularCapitalInmobiliario(2025, [
        viviendaBase({
          fechaCelebracion: "2025-03-01",
          zonaMercadoTensionado: true,
          rentaRebajadaMasDel5PorCiento: true,
          ...(cumpleLimiteRentaArt17_6LAU === undefined
            ? {}
            : { cumpleLimiteRentaArt17_6LAU }),
        }),
      ])
    const incumple = Result.getOrThrow(contrato(false)).inmuebles[0]
    expect(incumple?.reduccionArrendamientoViviendaCentimos).toBe(0)
    expect(incumple?.rendimientoNetoReducidoCentimos).toBe(1_000_000)
    expect(
      Result.getOrThrow(contrato(true)).inmuebles[0]
        ?.reduccionArrendamientoViviendaCentimos
    ).toBe(900_000)
    expect(Result.isFailure(contrato())).toBe(true)
  })

  it("art. 46.b (2013-2014): rechaza fechas que no son civiles o con adquisición posterior a la transmisión", () => {
    const clasificar = (adquisicion: string, transmisionFecha: string) =>
      clasificarGananciasPatrimoniales(2014, [
        {
          id: "acciones",
          importeCentimos: 100_000,
          origen: {
            _tag: "Transmision",
            fechaAdquisicion: adquisicion,
            fechaTransmision: transmisionFecha,
          },
        },
      ])
    expect(Result.isFailure(clasificar("", "2014-06-01"))).toBe(true)
    expect(Result.isFailure(clasificar("2013-02-29", "2014-06-01"))).toBe(true)
    expect(Result.isFailure(clasificar("2014-6-1", "2014-06-01"))).toBe(true)
    expect(Result.isFailure(clasificar("2014-07-01", "2014-06-01"))).toBe(true)
    expect(Result.isSuccess(clasificar("2012-02-29", "2014-06-01"))).toBe(true)
    expect(
      Result.isFailure(
        calcularCapitalInmobiliario(2024, [
          viviendaBase({ fechaCelebracion: "" }),
        ])
      )
    ).toBe(true)
  })
})
