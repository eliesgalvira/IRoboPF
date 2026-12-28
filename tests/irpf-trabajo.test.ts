import { describe, expect, it } from "@effect/vitest"

import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
} from "../lib/dominio/irpf/caso-fiscal-anual"
import {
  NORMATIVA_TRABAJO,
  REFERENCIAS_GASTOS_TRABAJO,
} from "../lib/dominio/irpf/trabajo/normativa-trabajo"
import {
  calcularRendimientoTrabajo,
  conMovilidad,
  opcionTransitoria2015,
  pasosRendimientoTrabajo,
  sinMovilidad,
  todoElTrabajo,
  type HechosRendimientoTrabajo,
  type TrabajoConIncremento,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import {
  CASOS_BANCO,
  expectReferenciaTrazable,
  expectReferenciaVigente,
  hechosTrabajoDelBanco,
  otrosRendimientosGenerales,
} from "./helpers/banco-trabajo-minimos"

const SIN_GASTOS = {
  cotizacionesSeguridadSocialCentimos: 0,
  derechosPasivosCentimos: 0,
  colegiosHuerfanosCentimos: 0,
  cuotasSindicalesCentimos: 0,
  colegioProfesionalObligatorioCentimos: 0,
  defensaJuridicaCentimos: 0,
} as const

const trabajo = (
  ejercicio: AnioFiscal,
  integroCentimos: number,
  cambios: Partial<Omit<HechosRendimientoTrabajo, "ejercicio">> = {}
) =>
  calcularRendimientoTrabajo({
    ejercicio,
    devengo: DEVENGO_ORDINARIO,
    rendimientoIntegroCentimos: integroCentimos,
    gastos: SIN_GASTOS,
    movilidadGeografica: sinMovilidad,
    atribucionIncrementos: todoElTrabajo,
    discapacidadTrabajadorActivo: sinDiscapacidad,
    prolongacionActividadLaboral: false,
    rentasNoExentasDistintasDelTrabajoCentimos: 0,
    ...cambios,
  })

const fallecimiento = (anio: number, mes: number, dia: number) =>
  ({ _tag: "Fallecimiento", fecha: { anio, mes, dia } }) as const

const ANIOS = Array.from({ length: 15 }, (_, i) => (2012 + i) as AnioFiscal)

describe("rendimiento del trabajo: banco normativo de 150 casos", () => {
  const casos = CASOS_BANCO.flatMap((caso) => {
    const hechos = hechosTrabajoDelBanco(caso)
    return hechos === null ? [] : [{ caso, hechos }]
  })

  it("el banco aporta 55 casos de trabajo de los 15 ejercicios", () => {
    expect(casos).toHaveLength(55)
    expect(new Set(casos.map(({ caso }) => caso.ejercicio)).size).toBe(15)
  })

  it.each(casos.map(({ caso, hechos }) => [caso.id, caso, hechos] as const))(
    "%s: gasto del art. 19.2.f, reducción del art. 20 y base imponible general",
    (_id, caso, hechos) => {
      const calculo = calcularRendimientoTrabajo(hechos)

      expect({
        gasto_art19_f: calculo.gastos.otrosGastos.centimos,
        reduccion_art20: calculo.reduccion.aplicada.centimos,
        base_imponible_general:
          calculo.rendimientoNetoReducido.centimos +
          otrosRendimientosGenerales(caso),
      }).toEqual({
        gasto_art19_f: caso.esperado.gasto_art19_f,
        reduccion_art20: caso.esperado.reduccion_art20,
        base_imponible_general: caso.esperado.base_imponible_general,
      })
      for (const [, paso] of pasosRendimientoTrabajo(calculo)) {
        for (const referencia of paso.referencias) {
          expectReferenciaTrazable(referencia)
          expectReferenciaVigente(referencia, caso.ejercicio)
        }
      }
    }
  )
})

describe("art. 20 en la redacción del RDL 4/2024 (2024-2026)", () => {
  it("en 19.747,50 € la reducción es 0, no un residuo de la fórmula", () => {
    const calculo = trabajo(2024, 1_974_750)

    expect(calculo.reduccion.cuantia.centimos).toBe(0)
    expect(calculo.reduccion.cuantia.exacto.isZero()).toBe(true)
    expect(calculo.rendimientoNetoReducido.centimos).toBe(1_774_750)
  })

  it("un céntimo por debajo queda 2.364,34 − 1,14 × 2.073,97 = 0,0142 → 0,01", () => {
    const calculo = trabajo(2024, 1_974_749)

    expect(calculo.reduccion.cuantia.exacto.toString()).toBe("0.0142")
    expect(calculo.reduccion.cuantia.centimos).toBe(1)
  })

  it("los tramos empalman en 14.852 € y en 17.673,52 €", () => {
    expect(trabajo(2024, 1_485_200).reduccion.cuantia.centimos).toBe(730_200)
    expect(trabajo(2024, 1_600_000).reduccion.cuantia.centimos).toBe(529_300)
    expect(trabajo(2024, 1_767_352).reduccion.cuantia.centimos).toBe(236_434)
    expect(trabajo(2026, 1_767_353).reduccion.cuantia.exacto.toString()).toBe(
      "2364.3286"
    )
  })

  it("el umbral se mide antes de la letra f y el saldo no queda negativo", () => {
    // 14.852 de íntegro: la cuantía es la máxima aunque la letra f deje el
    // neto en 12.852.
    const calculo = trabajo(2025, 1_485_200)

    expect(calculo.rendimientoNetoPrevio.centimos).toBe(1_485_200)
    expect(calculo.gastos.otrosGastos.centimos).toBe(200_000)
    expect(calculo.reduccion.aplicada.centimos).toBe(730_200)
    expect(calculo.rendimientoNetoReducido.centimos).toBe(555_000)
  })
})

describe("art. 20 de 2015 a 2023", () => {
  it("2023: 6.498 € hasta 14.047,50 y 6.498 − 1,14 × exceso hasta 19.747,50", () => {
    expect(trabajo(2023, 1_404_750).reduccion.cuantia.centimos).toBe(649_800)
    expect(trabajo(2023, 1_500_000).reduccion.cuantia.centimos).toBe(541_215)
    expect(trabajo(2023, 1_974_750).reduccion.cuantia.centimos).toBe(0)
  })

  it("2019-2022: 5.565 € hasta 13.115 y 5.565 − 1,5 × exceso hasta 16.825", () => {
    expect(trabajo(2019, 1_311_500).reduccion.cuantia.centimos).toBe(556_500)
    expect(trabajo(2022, 1_400_000).reduccion.cuantia.centimos).toBe(423_750)
    expect(trabajo(2020, 1_682_500).reduccion.cuantia.centimos).toBe(0)
  })

  it("2015-2017: 3.700 € hasta 11.250 y 3.700 − 1,15625 × exceso hasta 14.450", () => {
    expect(trabajo(2015, 1_125_000).reduccion.cuantia.centimos).toBe(370_000)
    expect(trabajo(2016, 1_400_000).reduccion.cuantia.exacto.toString()).toBe(
      "520.3125"
    )
    expect(trabajo(2017, 1_445_000).reduccion.cuantia.centimos).toBe(0)
  })

  it("con más de 6.500 € de otras rentas no hay reducción; con 6.500 sí", () => {
    const conUmbral = trabajo(2016, 1_200_000, {
      rentasNoExentasDistintasDelTrabajoCentimos: 650_000,
    })
    const sobreUmbral = trabajo(2016, 1_200_000, {
      rentasNoExentasDistintasDelTrabajoCentimos: 650_001,
    })

    expect(conUmbral.reduccion.cuantia.exacto.toString()).toBe("2832.8125")
    expect(conUmbral.reduccion.cuantia.centimos).toBe(283_281)
    expect(sobreUmbral.reduccion.cuantia.centimos).toBe(0)
  })
})

describe("régimen transitorio de 2018 (DA 47.ª LIRPF)", () => {
  // 14.000 € de rendimiento previo: 520,3125 con la regla de 2017 y
  // 4.237,50 con la de 2019.
  it("devengo ordinario: R2017 + (R2019 − R2017) / 2 = 2.378,90625", () => {
    const calculo = trabajo(2018, 1_400_000)

    expect(calculo.reduccion.cuantia.exacto.toString()).toBe("2378.90625")
    expect(calculo.reduccion.cuantia.centimos).toBe(237_891)
  })

  it("fallecimiento el 4-7-2018: rige la regla de 2017", () => {
    const calculo = trabajo(2018, 1_400_000, {
      devengo: fallecimiento(2018, 7, 4),
    })

    expect(calculo.reduccion.cuantia.exacto.toString()).toBe("520.3125")
  })

  it("fallecimiento el 5-7-2018, entrada en vigor de la Ley 6/2018: transitoria", () => {
    const calculo = trabajo(2018, 1_400_000, {
      devengo: fallecimiento(2018, 7, 5),
    })

    expect(calculo.reduccion.cuantia.exacto.toString()).toBe("2378.90625")
  })

  it("si la regla de 2019 da menos, no se resta la diferencia", () => {
    // Por encima de 16.825 la regla de 2019 da 0 y la de 2017 también.
    expect(trabajo(2018, 1_700_000).reduccion.cuantia.centimos).toBe(0)
    // Entre 13.115 y 14.450 ambas reglas dan reducción.
    expect(trabajo(2018, 1_311_500).reduccion.cuantia.exacto.toString()).toBe(
      "3554.296875"
    )
  })
})

describe("art. 20 en la redacción de la Ley 39/2010 (2012-2014)", () => {
  it("4.080 € hasta 9.180; 4.080 − 0,35 × exceso hasta 13.260; 2.652 después", () => {
    expect(trabajo(2012, 918_000).reduccion.cuantia.centimos).toBe(408_000)
    expect(trabajo(2013, 1_100_000).reduccion.cuantia.centimos).toBe(344_300)
    expect(trabajo(2014, 1_326_000).reduccion.cuantia.centimos).toBe(265_200)
    expect(trabajo(2014, 3_000_000).reduccion.cuantia.centimos).toBe(265_200)
  })

  it("con otras rentas superiores a 6.500 € la cuantía es 2.652, no 0", () => {
    const calculo = trabajo(2013, 900_000, {
      rentasNoExentasDistintasDelTrabajoCentimos: 650_001,
    })

    expect(calculo.reduccion.cuantia.centimos).toBe(265_200)
  })

  it("prolongación de la actividad o movilidad duplican la cuantía, sin acumularse", () => {
    const prolonga = trabajo(2014, 900_000, {
      prolongacionActividadLaboral: true,
    })
    const ambas = trabajo(2014, 900_000, {
      prolongacionActividadLaboral: true,
      movilidadGeografica: conMovilidad,
    })

    expect(prolonga.reduccion.cuantia.centimos).toBe(816_000)
    expect(ambas.reduccion.cuantia.centimos).toBe(816_000)
  })

  it("discapacidad del trabajador activo: + 3.264 € o + 7.242 €, limitado al saldo", () => {
    const general = trabajo(2012, 1_200_000, {
      discapacidadTrabajadorActivo: discapacidad33a64(),
    })
    const ayuda = trabajo(2012, 1_200_000, {
      discapacidadTrabajadorActivo: discapacidad65OMas,
    })

    // 4.080 − 0,35 × 2.820 = 3.093.
    expect(general.reduccion.cuantia.centimos).toBe(309_300 + 326_400)
    expect(ayuda.reduccion.cuantia.centimos).toBe(309_300 + 724_200)
    expect(ayuda.reduccion.aplicada.centimos).toBe(1_033_500)
    expect(ayuda.rendimientoNetoReducido.centimos).toBe(166_500)
  })

  it("sin letra f: el gasto es 0 y la referencia cita el art. 19.2 de 2012-2014", () => {
    const calculo = trabajo(2013, 2_000_000, {
      movilidadGeografica: conMovilidad,
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(0)
    expect(calculo.gastos.otrosGastos.referencias).toEqual([
      REFERENCIAS_GASTOS_TRABAJO.sinOtrosGastos,
    ])
  })
})

describe("gastos deducibles del art. 19.2", () => {
  it("cotización real, sindicatos sin límite, colegio hasta 500 € y defensa hasta 300 €", () => {
    const calculo = trabajo(2016, 3_000_000, {
      gastos: {
        ...SIN_GASTOS,
        cotizacionesSeguridadSocialCentimos: 100_000,
        cuotasSindicalesCentimos: 70_000,
        colegioProfesionalObligatorioCentimos: 60_000,
        defensaJuridicaCentimos: 45_000,
      },
    })

    expect(calculo.gastos.cotizacionesSeguridadSocial.centimos).toBe(100_000)
    expect(calculo.gastos.cuotasSindicales.centimos).toBe(70_000)
    expect(calculo.gastos.colegioProfesional.centimos).toBe(50_000)
    expect(calculo.gastos.defensaJuridica.centimos).toBe(30_000)
    expect(calculo.rendimientoNetoPrevio.centimos).toBe(2_750_000)
    expect(calculo.rendimientoNeto.centimos).toBe(2_550_000)
  })

  it("la cotización no se estima desde el íntegro: 0 declarado es 0", () => {
    expect(
      trabajo(2025, 3_000_000).gastos.cotizacionesSeguridadSocial.centimos
    ).toBe(0)
  })

  it("letra f: 2.000 €, + 2.000 por movilidad, + 3.500 o + 7.750 por discapacidad", () => {
    const f = (cambios: Partial<HechosRendimientoTrabajo>) =>
      trabajo(2019, 3_000_000, cambios).gastos.otrosGastos.centimos

    expect(f({})).toBe(200_000)
    expect(f({ movilidadGeografica: conMovilidad })).toBe(400_000)
    expect(f({ discapacidadTrabajadorActivo: discapacidad33a64() })).toBe(
      550_000
    )
    expect(
      f({
        discapacidadTrabajadorActivo: discapacidad33a64({
          necesitaAyudaOMovilidadReducida: true,
        }),
      })
    ).toBe(975_000)
    expect(
      f({
        movilidadGeografica: conMovilidad,
        discapacidadTrabajadorActivo: discapacidad65OMas,
      })
    ).toBe(1_175_000)
  })

  it("la letra f no supera el íntegro menos los gastos a–e", () => {
    const calculo = trabajo(2016, 150_000)

    expect(calculo.gastos.otrosGastos.centimos).toBe(150_000)
    expect(calculo.rendimientoNeto.centimos).toBe(0)
    expect(calculo.reduccion.cuantia.centimos).toBe(370_000)
    expect(calculo.reduccion.aplicada.centimos).toBe(0)
  })

  it("con cotizaciones mayores que el íntegro el neto es negativo y la reducción 0", () => {
    const calculo = trabajo(2024, 0, {
      gastos: { ...SIN_GASTOS, cotizacionesSeguridadSocialCentimos: 10_000 },
    })

    expect(calculo.rendimientoNetoPrevio.centimos).toBe(-10_000)
    expect(calculo.gastos.otrosGastos.centimos).toBe(0)
    expect(calculo.reduccion.aplicada.centimos).toBe(0)
    expect(calculo.rendimientoNetoReducido.centimos).toBe(-10_000)
  })
})

const trabajoConIncremento = (
  rendimientoPrevioCentimos: number,
  genera: Partial<Omit<TrabajoConIncremento, "rendimientoPrevioCentimos">>
): TrabajoConIncremento => ({
  rendimientoPrevioCentimos,
  generaMovilidad: false,
  generaDiscapacidad: false,
  ...genera,
})

// P1.1: art. 11.2 RIRPF (Real Decreto 633/2015) y Manual de Renta 2015 de
// la AEAT, pp. 112-113.
describe("incrementos de la letra f) con varios trabajos (art. 11.2 RIRPF)", () => {
  it("20.000 € previos con 500 € del puesto que exige el traslado: 2.000 + 500, nunca 4.000", () => {
    const calculo = trabajo(2025, 2_000_000, {
      movilidadGeografica: conMovilidad,
      atribucionIncrementos: {
        _tag: "PorTrabajo",
        trabajos: [trabajoConIncremento(50_000, { generaMovilidad: true })],
      },
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(250_000)
    expect(calculo.rendimientoNeto.centimos).toBe(1_750_000)
    expect(calculo.rendimientoNetoReducido.centimos).toBe(1_750_000)
    expect(calculo.gastos.otrosGastos.operacion).toBe(
      "mín(2.000,00 + mín(mín(2.000,00, 500,00), 500,00), máx(0, 20.000,00))"
    )
    expect(calculo.gastos.otrosGastos.referencias).toContain(
      REFERENCIAS_GASTOS_TRABAJO.atribucionIncrementos
    )
  })

  it("si todo el rendimiento procede del puesto nuevo, el incremento es completo", () => {
    const todo = trabajo(2025, 2_000_000, { movilidadGeografica: conMovilidad })
    const desglosado = trabajo(2025, 2_000_000, {
      movilidadGeografica: conMovilidad,
      atribucionIncrementos: {
        _tag: "PorTrabajo",
        trabajos: [trabajoConIncremento(2_000_000, { generaMovilidad: true })],
      },
    })

    expect(todo.gastos.otrosGastos.centimos).toBe(400_000)
    expect(desglosado.gastos.otrosGastos.centimos).toBe(400_000)
  })

  it("discapacidad: el incremento se limita a lo obtenido como trabajador activo", () => {
    // 15.000 € de pensión y 1.000 € de un trabajo activo con un 34 %.
    const calculo = trabajo(2019, 1_600_000, {
      discapacidadTrabajadorActivo: discapacidad33a64(),
      atribucionIncrementos: {
        _tag: "PorTrabajo",
        trabajos: [trabajoConIncremento(100_000, { generaDiscapacidad: true })],
      },
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(200_000 + 100_000)
  })

  it("ejemplo del Manual de Renta 2015: 1.000 € con discapacidad y 800 € con traslado y discapacidad limitan ambos a 1.800 €", () => {
    // Enero: 1.000 € como activo con un 34 %. Diciembre: 800 € del puesto
    // que exigió el traslado. Entre medias, 6.000 € de desempleo.
    const calculo = trabajo(2015, 780_000, {
      movilidadGeografica: conMovilidad,
      discapacidadTrabajadorActivo: discapacidad33a64(),
      atribucionIncrementos: {
        _tag: "PorTrabajo",
        trabajos: [
          trabajoConIncremento(100_000, { generaDiscapacidad: true }),
          trabajoConIncremento(80_000, {
            generaMovilidad: true,
            generaDiscapacidad: true,
          }),
        ],
      },
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(200_000 + 180_000)
  })

  it("el gasto total sigue limitado al rendimiento previo de todos los trabajos", () => {
    const calculo = trabajo(2024, 150_000, {
      movilidadGeografica: conMovilidad,
      atribucionIncrementos: {
        _tag: "PorTrabajo",
        trabajos: [trabajoConIncremento(150_000, { generaMovilidad: true })],
      },
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(150_000)
    expect(calculo.rendimientoNeto.centimos).toBe(0)
  })

  it("una atribución que no casa con los incrementos declarados falla", () => {
    expect(() =>
      trabajo(2025, 2_000_000, {
        movilidadGeografica: conMovilidad,
        atribucionIncrementos: {
          _tag: "PorTrabajo",
          trabajos: [
            trabajoConIncremento(50_000, { generaDiscapacidad: true }),
          ],
        },
      })
    ).toThrow(RangeError)
    expect(() =>
      trabajo(2025, 2_000_000, {
        atribucionIncrementos: {
          _tag: "PorTrabajo",
          trabajos: [trabajoConIncremento(50_000, { generaMovilidad: true })],
        },
      })
    ).toThrow(RangeError)
    expect(() =>
      trabajo(2025, 2_000_000, {
        movilidadGeografica: conMovilidad,
        atribucionIncrementos: {
          _tag: "PorTrabajo",
          trabajos: [
            trabajoConIncremento(50_000, { generaMovilidad: true }),
            trabajoConIncremento(19_500_000, {}),
          ],
        },
      })
    ).toThrow(RangeError)
  })
})

// P1.2: DT 6.ª LIRPF y Manual de Renta 2015 de la AEAT, pp. 114-115.
describe("movilidad geográfica en 2015: opción de la DT 6.ª LIRPF", () => {
  it("20.000 € previos ejerciendo la opción: 2.000 de letra f) y 2.652 de reducción, 15.348 €", () => {
    const calculo = trabajo(2015, 2_000_000, {
      movilidadGeografica: opcionTransitoria2015,
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(200_000)
    expect(calculo.reduccion.cuantia.centimos).toBe(0)
    expect(calculo.reduccion.movilidadTransitoria2015?.centimos).toBe(265_200)
    expect(calculo.reduccion.aplicada.centimos).toBe(265_200)
    expect(calculo.rendimientoNetoReducido.centimos).toBe(1_534_800)
  })

  it("la vía ordinaria sigue disponible: 2.000 + 2.000 de letra f) y 16.000 €", () => {
    const calculo = trabajo(2015, 2_000_000, {
      movilidadGeografica: conMovilidad,
    })

    expect(calculo.gastos.otrosGastos.centimos).toBe(400_000)
    expect(calculo.reduccion.movilidadTransitoria2015).toBeNull()
    expect(calculo.rendimientoNetoReducido.centimos).toBe(1_600_000)
  })

  it("la reducción transitoria sigue la escala de 2014 y se suma a la de 2015 sin dejar saldo negativo", () => {
    // 10.000 € previos: 4.080 − 0,35 × 820 = 3.793 por la DT 6.ª y
    // 3.700 − 0 por el art. 20 de 2015 (10.000 ≤ 11.250).
    const media = trabajo(2015, 1_000_000, {
      movilidadGeografica: opcionTransitoria2015,
    })
    expect(media.reduccion.movilidadTransitoria2015?.centimos).toBe(379_300)
    expect(media.reduccion.cuantia.centimos).toBe(370_000)
    expect(media.reduccion.aplicada.centimos).toBe(749_300)
    expect(media.rendimientoNetoReducido.centimos).toBe(50_700)

    const baja = trabajo(2015, 500_000, {
      movilidadGeografica: opcionTransitoria2015,
    })
    expect(baja.reduccion.aplicada.centimos).toBe(300_000)
    expect(baja.rendimientoNetoReducido.centimos).toBe(0)
  })

  it("la traza cita la DT 6.ª y el art. 20 de 2014 aplicable en 2015", () => {
    const calculo = trabajo(2015, 2_000_000, {
      movilidadGeografica: opcionTransitoria2015,
    })
    const transitoria = calculo.reduccion.movilidadTransitoria2015
    if (transitoria === null) throw new Error("falta la reducción transitoria")

    expect(transitoria.referencias.map((r) => r.cita)).toEqual([
      "Ley 35/2006, DT 6.ª (añadida por la Ley 26/2014)",
      "Ley 35/2006, art. 20.1 (redacción de la Ley 39/2010, aplicable en 2015 por la DT 6.ª)",
      "Ley 35/2006, art. 20.2 (redacción de la Ley 39/2010, aplicable en 2015 por la DT 6.ª)",
    ])
    for (const [, paso] of pasosRendimientoTrabajo(calculo)) {
      for (const referencia of paso.referencias) {
        expectReferenciaTrazable(referencia)
        expectReferenciaVigente(referencia, 2015)
        expect(referencia.verificacion.estado).toBe("verificado_boe")
      }
    }
  })

  it("fuera de 2015 la opción no existe", () => {
    for (const ejercicio of [2014, 2016] as const) {
      expect(() =>
        trabajo(ejercicio, 2_000_000, {
          movilidadGeografica: opcionTransitoria2015,
        })
      ).toThrow(RangeError)
    }
  })
})

describe("procedencia de cada paso", () => {
  it.each(ANIOS)(
    "%i: cada paso cita una referencia trazable y vigente",
    (anio) => {
      const casos = [
        trabajo(anio, 1_400_000),
        trabajo(anio, 900_000, {
          movilidadGeografica: conMovilidad,
          prolongacionActividadLaboral: true,
          discapacidadTrabajadorActivo: discapacidad65OMas,
          gastos: {
            ...SIN_GASTOS,
            cotizacionesSeguridadSocialCentimos: 50_000,
            colegioProfesionalObligatorioCentimos: 60_000,
            defensaJuridicaCentimos: 40_000,
          },
        }),
      ]
      for (const calculo of casos) {
        for (const [, paso] of pasosRendimientoTrabajo(calculo)) {
          expect(paso.referencias.length).toBeGreaterThan(0)
          for (const referencia of paso.referencias) {
            expectReferenciaTrazable(referencia)
            expectReferenciaVigente(referencia, anio)
          }
        }
      }
    }
  )

  it("todas las referencias del trabajo están verificadas contra el BOE", () => {
    const referencias = [
      ...Object.values(REFERENCIAS_GASTOS_TRABAJO),
      ...ANIOS.flatMap((anio) =>
        pasosRendimientoTrabajo(trabajo(anio, 1_000_000)).flatMap(
          ([, paso]) => paso.referencias
        )
      ),
    ]

    expect(
      referencias.filter((r) => r.verificacion.estado !== "verificado_boe")
    ).toEqual([])
  })

  it("cada ejercicio tiene su regla de reducción", () => {
    expect(
      ANIOS.map((anio) => [anio, NORMATIVA_TRABAJO[anio].reduccion._tag])
    ).toEqual([
      [2012, "Ley39De2010"],
      [2013, "Ley39De2010"],
      [2014, "Ley39De2010"],
      [2015, "PorTramos"],
      [2016, "PorTramos"],
      [2017, "PorTramos"],
      [2018, "Transitoria2018"],
      [2019, "PorTramos"],
      [2020, "PorTramos"],
      [2021, "PorTramos"],
      [2022, "PorTramos"],
      [2023, "PorTramos"],
      [2024, "PorTramos"],
      [2025, "PorTramos"],
      [2026, "PorTramos"],
    ])
  })
})
