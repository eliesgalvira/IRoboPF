// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import type {
  ComponenteRenta,
  RendimientoMobiliarioCorte1,
  TransmisionCorte1,
} from "../lib/dominio/irpf/integracion/bases-corte1"
import {
  type AnualidadesAlimentosHijosCorte1,
  type HechosCorte1,
  liquidarCorte1,
  liquidarCorte1ConRentas,
  type LiquidacionCorte1,
} from "../lib/dominio/irpf/liquidar-corte1"
import type { DescendienteMinimo } from "../lib/dominio/irpf/minimos/minimo-personal-familiar"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const liquidar = (hechos: HechosCorte1) =>
  liquidarCorte1(hechos).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

const fallo = (hechos: HechosCorte1) => Effect.flip(liquidar(hechos))

/** Asalariado de Madrid en 2025 con 30.000 € y la cotización real. */
const ASALARIADO: HechosCorte1 = {
  ejercicio: 2025,
  residencia: "madrid",
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: {
    rendimientoIntegroCentimos: 3_000_000,
    gastos: {
      cotizacionesSeguridadSocialCentimos: 190_500,
      derechosPasivosCentimos: 0,
      colegiosHuerfanosCentimos: 0,
      cuotasSindicalesCentimos: 0,
      colegioProfesionalObligatorioCentimos: 0,
      defensaJuridicaCentimos: 0,
    },
    movilidadGeografica: sinMovilidad,
    discapacidadTrabajadorActivo: sinDiscapacidad,
    atribucionIncrementos: todoElTrabajo,
    prolongacionActividadLaboral: false,
    irregularConReduccionCentimos: 0,
    obtenidoEnCeutaMelilla: false,
  },
  capitalInmobiliario: [],
  capitalMobiliario: [],
  transmisiones: [],
  gananciasNoTransmision: [],
  saldosPendientesGananciasAhorro: [],
  descendientes: [],
  ascendientes: [],
  aportacionesPrevisionSocialCentimos: 0,
  anualidadesAlimentosHijos: null,
  ceutaMelilla: null,
}

const transmision = (
  cambios: Partial<TransmisionCorte1>
): TransmisionCorte1 => ({
  naturaleza: "valores",
  resultadoCentimos: 100_000,
  antiguedad: { _tag: "MasDeUnAnio" },
  adquisicionOnerosa: true,
  operacionConVinculado: false,
  recompraValoresHomogeneos: false,
  reinversionRentaVitalicia: false,
  viviendaHabitual: false,
  obtenidaEnCeutaMelilla: false,
  ...cambios,
})

const mobiliario = (
  cambios: Partial<RendimientoMobiliarioCorte1>
): RendimientoMobiliarioCorte1 => ({
  rendimientoIntegroCentimos: 100_000,
  gastosDeduciblesCentimos: 0,
  origen: { _tag: "CesionCapitales", entidadVinculada: false },
  obtenidoEnCeutaMelilla: false,
  ...cambios,
})

describe("liquidarCorte1", () => {
  it.effect(
    "encadena todas las etapas y firma la traza con el catálogo C1",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar(ASALARIADO)

        expect(liquidacion.catalogo).toEqual({
          identidad: catalogo.identidad,
          corte: catalogo.corte,
        })
        expect([...new Set(liquidacion.pasos.map((p) => p.etapa))]).toEqual([
          "trabajo",
          "integracion",
          "minimos",
          "cuota-general",
          "cuota-ahorro",
          "cuota-integra",
          "cuota-liquida",
        ])
        // Cotización real: el íntegro menos 1.905 € y los 2.000 € de la letra f).
        expect(liquidacion.trabajo?.rendimientoNeto.centimos).toBe(2_609_500)
        expect(liquidacion.bases.baseImponibleGeneral).toBe(2_609_500)
        expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(
          liquidacion.cuotaLiquida.estatal.centimos +
            liquidacion.cuotaLiquida.autonomico.centimos
        )
        const suelos = liquidacion.pasos.filter(
          (p) => p.etapa === "cuota-liquida"
        )
        expect(suelos.flatMap((p) => p.fuentes)).toEqual([
          "LIRPF, art. 67.2 (BOE-A-2014-12327)",
          "LIRPF, art. 77.2 (BOE-A-2014-12327)",
        ])
        expect(liquidacion.empates).toEqual(
          liquidacion.pasos.filter((p) => p.empateMedioCentimo)
        )
      })
  )

  it.effect("es determinista", () =>
    Effect.gen(function* () {
      expect(yield* liquidar(ASALARIADO)).toStrictEqual(
        yield* liquidar(ASALARIADO)
      )
    })
  )

  it.effect(
    "cita la redacción de los arts. 67.2 y 77.2 vigente al devengo",
    () =>
      Effect.gen(function* () {
        const fuentes = function* (ejercicio: HechosCorte1["ejercicio"]) {
          const liquidacion = yield* liquidar({ ...ASALARIADO, ejercicio })
          return liquidacion.pasos
            .filter((p) => p.etapa === "cuota-liquida")
            .flatMap((p) => p.fuentes)
        }
        // Ley 16/2012 modifica los arts. 67.1 y 77.1 con efectos desde 2013.
        expect(yield* fuentes(2012)).toEqual([
          "LIRPF, art. 67.2 (BOE-A-2009-20375)",
          "LIRPF, art. 77.2 (BOE-A-2009-20375)",
        ])
        // Real Decreto-ley 29/2026 modifica el art. 67.1; el 77 no cambia.
        expect(yield* fuentes(2026)).toEqual([
          "LIRPF, art. 67.2 (BOE-A-2026-20823)",
          "LIRPF, art. 77.2 (BOE-A-2014-12327)",
        ])
      })
  )

  it.effect("sin rentas la cuota líquida es cero, nunca negativa", () =>
    Effect.gen(function* () {
      const liquidacion = yield* liquidar({ ...ASALARIADO, trabajo: null })
      expect(liquidacion.cuotaLiquida.estatal.centimos).toBe(0)
      expect(liquidacion.cuotaLiquida.autonomico.centimos).toBe(0)
    })
  )

  describe("falla cerrado ante reglas fuera del Corte 1", () => {
    it.effect("pérdida diferida por recompra de valores homogéneos", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          transmisiones: [
            transmision({
              resultadoCentimos: -100_000,
              recompraValoresHomogeneos: true,
            }),
          ],
        })
        assert(error._tag === "ReglaPendienteCorte1")
        expect(error.regla).toBe("RecompraValoresHomogeneos")
      })
    )

    it.effect("saldos negativos del ahorro anteriores a 2015", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          ejercicio: 2016,
          saldosPendientesGananciasAhorro: [
            { ejercicioOrigen: 2013, importeCentimos: 50_000 },
          ],
        })
        assert(error._tag === "ReglaPendienteCorte1")
        expect(error.regla).toBe("SaldosPendientesAnteriores2015")
      })
    )
  })

  describe("no inventa importes que la ley o los hechos no fijan", () => {
    it.effect("2013: una transmisión sin antigüedad conocida (art. 46.b)", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          ejercicio: 2013,
          transmisiones: [transmision({ antiguedad: { _tag: "NoConsta" } })],
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.motivo).toBe("AntiguedadNoConsta")
      })
    )

    it.effect(
      "2016: un inmueble urbano sin fecha de adquisición (DA 37.ª)",
      () =>
        Effect.gen(function* () {
          const error = yield* fallo({
            ...ASALARIADO,
            ejercicio: 2016,
            transmisiones: [transmision({ naturaleza: "inmuebleUrbano" })],
          })
          assert(error._tag === "LiquidacionCorte1NoDeterminada")
          expect(error.motivo).toBe("FechaAdquisicionNoConsta")
        })
    )

    it.effect("un saldo negativo de hace más de cuatro años (art. 49.1)", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          ejercicio: 2025,
          saldosPendientesGananciasAhorro: [
            { ejercicioOrigen: 2020, importeCentimos: 50_000 },
          ],
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.motivo).toBe("SaldoPendienteFueraDePlazo")
      })
    )

    it.effect("la reducción del art. 20 cambia según qué rentas cuenten", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          trabajo: {
            ...ASALARIADO.trabajo!,
            rendimientoIntegroCentimos: 1_500_000,
            gastos: {
              ...ASALARIADO.trabajo!.gastos,
              cotizacionesSeguridadSocialCentimos: 95_250,
            },
          },
          transmisiones: [transmision({ resultadoCentimos: 700_000 })],
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.motivo).toBe("RentasDistintasDelTrabajo")
      })
    )

    it.effect("hechos contradictorios del trabajo", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          trabajo: {
            ...ASALARIADO.trabajo!,
            movilidadGeografica: { _tag: "OpcionTransitoria2015" },
          },
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.motivo).toBe("HechosContradictorios")
      })
    )

    it.effect(
      "Cataluña 2021: aplica el mínimo de 6.105 € antes de la STC 186/2021 (FJ 3 D) y 5.550 € desde su publicación",
      () =>
        Effect.gen(function* () {
          const base = {
            ...ASALARIADO,
            ejercicio: 2021 as const,
            residencia: "catalunya" as const,
            trabajo: null,
            capitalMobiliario: [
              mobiliario({ rendimientoIntegroCentimos: 1_200_000 }),
            ],
          }
          const antes = yield* liquidar({
            ...base,
            devengo: {
              _tag: "Fallecimiento",
              fecha: { anio: 2021, mes: 11, dia: 24 },
            },
          })
          expect(antes.minimos.minimoPersonalYFamiliarCentimos).toEqual({
            estatal: 555_000,
            autonomico: 610_500,
          })

          const desde = yield* liquidar({
            ...base,
            devengo: {
              _tag: "Fallecimiento",
              fecha: { anio: 2021, mes: 11, dia: 25 },
            },
          })
          expect(desde.minimos.minimoPersonalYFamiliarCentimos).toEqual({
            estatal: 555_000,
            autonomico: 555_000,
          })
        })
    )

    it.effect(
      "Ceuta: rentas de dentro y de fuera con pérdidas compensadas",
      () =>
        Effect.gen(function* () {
          const error = yield* fallo({
            ...ASALARIADO,
            residencia: "ceuta",
            trabajo: { ...ASALARIADO.trabajo!, obtenidoEnCeutaMelilla: true },
            gananciasNoTransmision: [
              { resultadoCentimos: -100_000, obtenidaEnCeutaMelilla: false },
            ],
            ceutaMelilla: { _tag: "Residente" },
          })
          assert(error._tag === "LiquidacionCorte1NoDeterminada")
          expect(error.motivo).toBe("RepartoRentasCeutaMelilla")
        })
    )
  })
})

/** Asalariado de Castilla-La Mancha en 2025: el de los contraejemplos de la auditoría. */
const CLM_2025: HechosCorte1 = {
  ...ASALARIADO,
  residencia: "castilla-la-mancha",
}

const conCotizacion = (
  integro: number,
  cotizacion: number
): NonNullable<HechosCorte1["trabajo"]> => ({
  ...ASALARIADO.trabajo!,
  rendimientoIntegroCentimos: integro,
  gastos: {
    ...ASALARIADO.trabajo!.gastos,
    cotizacionesSeguridadSocialCentimos: cotizacion,
  },
})

/** N018 del banco: local urbano adquirido el 15-06-2012 con 20.000 € de ganancia. */
const N018: HechosCorte1 = {
  ...CLM_2025,
  trabajo: null,
  transmisiones: [
    transmision({
      naturaleza: "inmuebleUrbano",
      resultadoCentimos: 2_000_000,
      antiguedad: {
        _tag: "Fechas",
        adquisicion: { anio: 2012, mes: 6, dia: 15 },
        transmision: { anio: 2025, mes: 7, dia: 1 },
      },
    }),
  ],
}

const cuotaIntegraTotal = (liquidacion: LiquidacionCorte1) =>
  liquidacion.cuotaIntegra.estatal.centimos +
  liquidacion.cuotaIntegra.autonomico.centimos

describe("cierres de la auditoría fiscal del Corte 1", () => {
  describe("art. 49.1: el cruce del ejercicio va antes que los saldos anteriores", () => {
    it.effect(
      "N021 adaptado: cruza 5.000 € con la ganancia y después compensa 4.000 € de 2024",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar({
            ...CLM_2025,
            trabajo: null,
            capitalMobiliario: [
              mobiliario({ rendimientoIntegroCentimos: -500_000 }),
            ],
            transmisiones: [transmision({ resultadoCentimos: 2_000_000 })],
            saldosPendientesGananciasAhorro: [
              { ejercicioOrigen: 2024, importeCentimos: 400_000 },
            ],
          })
          // Fase 1.ª: mín(5.000, 25 % × 20.000). Fase 2.ª: mín(4.000, 15.000).
          expect(liquidacion.bases.ahorro).toMatchObject({
            compensadoRendimientos: 500_000,
            saldosAnterioresCompensados: 400_000,
            saldosAnterioresConRendimientos: 0,
          })
          expect(liquidacion.bases.baseLiquidableAhorro).toBe(1_100_000)
          // (570 + 525 − 527,25) × 2, no los 1.345,50 de compensar antes los saldos.
          expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(113_550)
        })
    )

    it.effect(
      "el resto de los saldos anteriores comparte con el cruce del ejercicio el 25 % de los rendimientos",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar({
            ...CLM_2025,
            trabajo: null,
            capitalMobiliario: [
              mobiliario({ rendimientoIntegroCentimos: 1_000_000 }),
            ],
            transmisiones: [transmision({ resultadoCentimos: -100_000 })],
            saldosPendientesGananciasAhorro: [
              { ejercicioOrigen: 2024, importeCentimos: 300_000 },
            ],
          })
          // Fase 1.ª: mín(1.000, 2.500). Fase 2.ª, 2.º: mín(3.000, 2.500 − 1.000).
          expect(liquidacion.bases.ahorro).toMatchObject({
            compensadoGanancias: 100_000,
            saldosAnterioresCompensados: 150_000,
            saldosAnterioresConRendimientos: 150_000,
          })
          expect(liquidacion.bases.baseLiquidableAhorro).toBe(750_000)
          expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(40_050)
        })
    )
  })

  describe("art. 68.4.2.º: rentas excluidas para no residentes en Ceuta o Melilla", () => {
    it.effect(
      "deduce solo por el alquiler del local: 488,88 €, no 3.666,60 € por toda la base",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar({
            ...CLM_2025,
            trabajo: {
              ...conCotizacion(3_000_000, 200_000),
              obtenidoEnCeutaMelilla: true,
            },
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 400_000,
                obtenidoEnCeutaMelilla: true,
                irregularConReduccionCentimos: 0,
              },
            ],
            ceutaMelilla: { _tag: "NoResidente" },
          })
          expect(liquidacion.bases.baseLiquidableGeneral).toBe(3_000_000)
          expect(cuotaIntegraTotal(liquidacion)).toBe(611_100)
          // 6.111 × 60 % × 4.000 / 30.000: el trabajo es la letra a) del 3.º.
          expect(liquidacion.deduccionCeutaMelilla?.total.centimos).toBe(48_888)
          expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(611_100 - 48_888)
        })
    )

    it.effect(
      "no liquida capital mobiliario obtenido allí sin saber si es de la letra i)",
      () =>
        Effect.gen(function* () {
          const error = yield* fallo({
            ...CLM_2025,
            trabajo: null,
            capitalMobiliario: [
              mobiliario({
                rendimientoIntegroCentimos: 1_000_000,
                obtenidoEnCeutaMelilla: true,
              }),
            ],
            ceutaMelilla: { _tag: "NoResidente" },
          })
          assert(error._tag === "LiquidacionCorte1NoDeterminada")
          expect(error.motivo).toBe("RentaCeutaMelillaSinClasificar")
        })
    )
  })

  describe("arts. 12 a 14: hechos dentro del período impositivo", () => {
    it.effect("rechaza un fallecimiento de otro ejercicio", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...CLM_2025,
          devengo: {
            _tag: "Fallecimiento",
            fecha: { anio: 2014, mes: 12, dia: 30 },
          },
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error).toMatchObject({
          etapa: "hechos",
          motivo: "DevengoFueraDelEjercicio",
        })
      })
    )

    it.effect(
      "rechaza transmisiones fuera del período o con fechas invertidas",
      () =>
        Effect.gen(function* () {
          const conFechas = (
            transmisionEn: { anio: number; mes: number; dia: number },
            adquisicion = { anio: 2012, mes: 6, dia: 15 }
          ): ReadonlyArray<TransmisionCorte1> => [
            {
              ...N018.transmisiones[0]!,
              antiguedad: {
                _tag: "Fechas",
                adquisicion,
                transmision: transmisionEn,
              },
            },
          ]
          const posterior = yield* fallo({
            ...N018,
            transmisiones: conFechas({ anio: 2026, mes: 7, dia: 1 }),
          })
          const anterior = yield* fallo({
            ...N018,
            transmisiones: conFechas({ anio: 2024, mes: 12, dia: 31 }),
          })
          const trasFallecer = yield* fallo({
            ...N018,
            devengo: {
              _tag: "Fallecimiento",
              fecha: { anio: 2025, mes: 3, dia: 31 },
            },
          })
          const invertidas = yield* fallo({
            ...N018,
            transmisiones: conFechas(
              { anio: 2025, mes: 7, dia: 1 },
              { anio: 2025, mes: 8, dia: 1 }
            ),
          })
          for (const error of [posterior, anterior, trasFallecer]) {
            assert(error._tag === "LiquidacionCorte1NoDeterminada")
            expect(error.motivo).toBe("TransmisionFueraDelPeriodo")
          }
          assert(invertidas._tag === "LiquidacionCorte1NoDeterminada")
          expect(invertidas.motivo).toBe("HechosContradictorios")
        })
    )
  })

  describe("reglas que el contrato exige declarar y el Corte 1 no aplica", () => {
    it.effect(
      "vivienda habitual (art. 33.4.b): N018 con 70 años y la venta de su vivienda",
      () =>
        Effect.gen(function* () {
          const local = yield* liquidar({
            ...N018,
            contribuyente: { ...N018.contribuyente, edad: 70 },
          })
          expect(local.cuotaLiquidaTotalCentimos).toBe(69_300)
          const error = yield* fallo({
            ...N018,
            contribuyente: { ...N018.contribuyente, edad: 70 },
            transmisiones: [
              { ...N018.transmisiones[0]!, viviendaHabitual: true },
            ],
          })
          assert(error._tag === "ReglaPendienteCorte1")
          expect(error.regla).toBe("ExencionViviendaHabitual")
        })
    )

    it.effect(
      "capital mobiliario: dividendos hasta 2014 (art. 7.y), cesión a vinculadas (art. 46.a) y seguros (art. 25.3)",
      () =>
        Effect.gen(function* () {
          const regla = function* (
            ejercicio: HechosCorte1["ejercicio"],
            origen: RendimientoMobiliarioCorte1["origen"]
          ) {
            const error = yield* fallo({
              ...CLM_2025,
              ejercicio,
              capitalMobiliario: [
                mobiliario({ rendimientoIntegroCentimos: 150_000, origen }),
              ],
            })
            assert(error._tag === "ReglaPendienteCorte1")
            return error.regla
          }
          expect(yield* regla(2014, { _tag: "FondosPropios" })).toBe(
            "ExencionDividendos"
          )
          expect(
            yield* regla(2025, {
              _tag: "CesionCapitales",
              entidadVinculada: true,
            })
          ).toBe("CapitalesCedidosAEntidadVinculada")
          expect(yield* regla(2025, { _tag: "SegurosYCapitalizacion" })).toBe(
            "RendimientosSegurosYCapitalizacion"
          )
          // Desde 2015 no hay exención y el dividendo tributa como el interés.
          const dividendo = yield* liquidar({
            ...CLM_2025,
            capitalMobiliario: [
              mobiliario({
                rendimientoIntegroCentimos: 150_000,
                origen: { _tag: "FondosPropios" },
              }),
            ],
          })
          const interes = yield* liquidar({
            ...CLM_2025,
            capitalMobiliario: [
              mobiliario({ rendimientoIntegroCentimos: 150_000 }),
            ],
          })
          expect(dividendo.cuotaLiquidaTotalCentimos).toBe(
            interes.cuotaLiquidaTotalCentimos
          )
        })
    )

    it.effect(
      "rendimientos irregulares con reducción: prima de 10.000 € generada en tres años (art. 18.2) y alquiler (art. 23.3)",
      () =>
        Effect.gen(function* () {
          const trabajo = yield* fallo({
            ...CLM_2025,
            trabajo: {
              ...conCotizacion(4_000_000, 200_000),
              irregularConReduccionCentimos: 1_000_000,
            },
          })
          assert(trabajo._tag === "ReglaPendienteCorte1")
          expect(trabajo.regla).toBe("ReduccionRendimientosIrregulares")
          const alquiler = yield* fallo({
            ...CLM_2025,
            capitalInmobiliario: [
              {
                _tag: "IngresosYGastos",
                ingresosIntegrosCentimos: 600_000,
                gastosDeduciblesCentimos: 100_000,
                obtenidoEnCeutaMelilla: false,
                irregularConReduccionCentimos: 300_000,
              },
            ],
          })
          assert(alquiler._tag === "ReglaPendienteCorte1")
          expect(alquiler.regla).toBe("ReduccionRendimientosIrregulares")
        })
    )
  })

  describe("empates de medio céntimo del trabajo", () => {
    /** N083 del banco: 14.115,01 € de trabajo y 1.000 € de cotización en 2019. */
    const N083: HechosCorte1 = {
      ...ASALARIADO,
      ejercicio: 2019,
      residencia: "cantabria",
      trabajo: conCotizacion(1_411_501, 100_000),
    }

    it.effect(
      "N083: recalcula la liquidación con la reducción del art. 20 desempatada a la baja",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar(N083)
          // 5.565 − 1,5 × (13.115,01 − 13.115) = 5.564,985.
          expect(
            liquidacion.empates.map((p) => [p.etapa, p.id, p.exacto])
          ).toEqual([["trabajo", "reduccion.cuantia", "5564.985"]])
          expect(liquidacion.trabajo?.reduccion.aplicada.centimos).toBe(556_499)
          expect(liquidacion.bases.baseLiquidableGeneral).toBe(555_002)

          expect(liquidacion.alternativas.map((a) => a.redondeo)).toEqual([
            { desempate: "mitadAbajo", transitoria2018: "exacta" },
          ])
          const aLaBaja = liquidacion.alternativas[0]!.liquidacion
          expect(aLaBaja.trabajo?.reduccion.aplicada.centimos).toBe(556_498)
          expect(aLaBaja.bases.baseImponibleGeneral).toBe(555_003)
          expect(aLaBaja.bases.baseLiquidableGeneral).toBe(555_003)
          expect(aLaBaja.cuotaLiquidaTotalCentimos).toBe(0)
          expect(aLaBaja.alternativas).toEqual([])
        })
    )

    it.effect(
      "el medio céntimo de una casilla de escala también se recalcula a la baja",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar({
            ...ASALARIADO,
            trabajo: conCotizacion(2_000_722, 0),
          })
          // Escala estatal de 2025 sobre la base liquidable general: 1.632,805.
          expect(
            liquidacion.empates.map((p) => [p.etapa, p.casilla, p.exacto])
          ).toEqual([["cuota-general", "0529", "1632.805"]])
          expect(liquidacion.alternativas.map((a) => a.redondeo)).toEqual([
            { desempate: "mitadAbajo", transitoria2018: "exacta" },
          ])
          const aLaBaja = liquidacion.alternativas[0]!.liquidacion
          const casilla0529 = (l: typeof liquidacion) =>
            l.pasos.find((p) => p.casilla === "0529")?.centimos
          expect(casilla0529(liquidacion)).toBe(163_281)
          expect(casilla0529(aLaBaja)).toBe(163_280)
          expect(
            liquidacion.cuotaLiquidaTotalCentimos -
              aLaBaja.cuotaLiquidaTotalCentimos
          ).toBe(1)
        })
    )

    it.effect(
      "el medio céntimo de la escala del ahorro también se recalcula a la baja",
      () =>
        Effect.gen(function* () {
          // 5.001,00 € de intereses al 9,5 % estatal y autonómico: 475,095.
          const liquidacion = yield* liquidar({
            ...ASALARIADO,
            capitalMobiliario: intereses(500_100),
          })
          expect(
            liquidacion.empates.map((p) => [p.etapa, p.gravamen, p.exacto])
          ).toEqual([
            ["cuota-ahorro", "estatal", "475.095"],
            ["cuota-ahorro", "autonomico", "475.095"],
          ])
          expect(liquidacion.alternativas.map((a) => a.redondeo)).toEqual([
            { desempate: "mitadAbajo", transitoria2018: "exacta" },
          ])
          const aLaBaja = liquidacion.alternativas[0]!.liquidacion
          expect(liquidacion.cuotasAhorro.cuotaCentimos).toBe(95_020)
          expect(aLaBaja.cuotasAhorro.cuotaCentimos).toBe(95_018)
          expect(
            liquidacion.cuotaLiquidaTotalCentimos -
              aLaBaja.cuotaLiquidaTotalCentimos
          ).toBe(2)
        })
    )

    it.effect(
      "sin medios céntimos ni reducción de 2018 no hay alternativa",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar(ASALARIADO)
          expect(liquidacion.empates).toEqual([])
          expect(liquidacion.alternativas).toEqual([])
        })
    )
  })

  describe("reducción mixta de 2018 (DA 47.ª.1 LIRPF)", () => {
    it.effect(
      "liquida la lectura exacta y ofrece la de cada cuantía al céntimo cuando cambia el importe",
      () =>
        Effect.gen(function* () {
          const liquidacion = yield* liquidar({
            ...ASALARIADO,
            ejercicio: 2018,
            trabajo: conCotizacion(1_500_000, 95_300),
          })
          // Rendimiento previo 14.047,00. R2017 = 3.700 − 1,15625 × 2.797 =
          // 465,96875 y R2019 = 5.565 − 1,5 × 932 = 4.167.
          // Exacta: 465,96875 + 3.701,03125 / 2 = 2.316,484375 → 2.316,48.
          expect(liquidacion.trabajo?.reduccion.aplicada.centimos).toBe(231_648)
          expect(liquidacion.empates).toEqual([])
          // Por cuantías: 465,97 + (4.167,00 − 465,97) / 2 = 465,97 + 1.850,515,
          // medio céntimo que sube a 1.850,52 → 2.316,49; a la baja da la
          // exacta y no se repite.
          expect(liquidacion.alternativas.map((a) => a.redondeo)).toEqual([
            { desempate: "mitadArriba", transitoria2018: "porCuantias" },
          ])
          const porCuantias = liquidacion.alternativas[0]!.liquidacion
          expect(porCuantias.trabajo?.reduccion.aplicada.centimos).toBe(231_649)
          expect(
            porCuantias.empates.map((p) => [p.etapa, p.id, p.exacto])
          ).toEqual([["trabajo", "reduccion.cuantia", "2316.485"]])
        })
    )
  })
})

const hijo = (
  edad: number,
  cambios: Partial<DescendienteMinimo> = {}
): DescendienteMinimo => ({
  edad,
  discapacidad: sinDiscapacidad,
  rentasAnualesExcluidasExentasCentimos: 0,
  presentaDeclaracionConRentasSuperioresA1800: false,
  titulares: 1,
  convive: true,
  fallecidoEnElEjercicio: false,
  adopcionOAcogimiento: null,
  fechaNacimiento: null,
  ...cambios,
})

/** Alquiler neto de un local: base general sin trabajo ni reducciones. */
const alquiler = (
  netoCentimos: number
): HechosCorte1["capitalInmobiliario"] => [
  {
    _tag: "Neto",
    rendimientoNetoCentimos: netoCentimos,
    irregularConReduccionCentimos: 0,
    obtenidoEnCeutaMelilla: false,
  },
]

const intereses = (
  integroCentimos: number
): HechosCorte1["capitalMobiliario"] => [
  mobiliario({ rendimientoIntegroCentimos: integroCentimos }),
]

const anualidades = (
  importeCentimos: number,
  perceptores: AnualidadesAlimentosHijosCorte1["perceptores"] = [
    { _tag: "SinMinimo" },
  ]
): AnualidadesAlimentosHijosCorte1 => ({ importeCentimos, perceptores })

const AL_PRIMER_HIJO = [{ _tag: "Descendiente", indice: 0 }] as const

/**
 * N031 del banco: Canarias 2012, alquiler neto de 45.000 € y 7.200 € a un
 * hijo sin custodia, convivencia ni derecho al mínimo.
 */
const N031: HechosCorte1 = {
  ...ASALARIADO,
  ejercicio: 2012,
  residencia: "canarias",
  trabajo: null,
  capitalInmobiliario: alquiler(4_500_000),
  anualidadesAlimentosHijos: anualidades(720_000),
}

const pasoCuota = (
  liquidacion: LiquidacionCorte1,
  id: string,
  gravamen: "estatal" | "autonomico" | null
) => {
  const paso = liquidacion.pasos.find(
    (p) => p.etapa === "cuota-general" && p.id === id && p.gravamen === gravamen
  )
  assert(paso !== undefined, `falta el paso ${id}`)
  return paso
}

const cuotasIntegras = (liquidacion: LiquidacionCorte1) => [
  liquidacion.cuotaIntegra.estatal.centimos,
  liquidacion.cuotaIntegra.autonomico.centimos,
]

describe("arts. 64 y 75: anualidades por alimentos a los hijos", () => {
  it.effect(
    "N031 (Canarias 2012): escala separada con 1.600 € y gravamen complementario",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar(N031)

        assert(liquidacion.anualidades?._tag === "EscalaSeparada")
        expect(liquidacion.anualidades.incrementoMinimoCentimos).toBe(160_000)
        expect(cuotasIntegras(liquidacion)).toEqual([579_336, 520_741])
        expect(pasoCuota(liquidacion, "anualidades", null)).toMatchObject({
          casilla: "688",
          centimos: 720_000,
        })
        // Guía del Modelo 100 de 2012: [688] condiciona de [689] a [694].
        // [689] − [691] = 6.017,53 − 810,12 y [624] − [625] = 636,58 − 50,63.
        expect(
          [
            "minimo-incrementado-en-base-general",
            "escala-sobre-resto-base",
            "escala-sobre-anualidades",
            "escala-sobre-base",
            "escala-sobre-minimo",
            "complemento-sobre-resto-base",
            "complemento-sobre-anualidades",
            "complemento-sobre-base",
            "complemento-sobre-minimo",
            "cuota-escala-estatal",
            "cuota-complemento",
            "cuota-general",
          ].map((id) => {
            const p = pasoCuota(liquidacion, id, "estatal")
            return [id, p.casilla, p.centimos, p.exacto]
          })
        ).toEqual([
          ["minimo-incrementado-en-base-general", null, 675_100, null],
          ["escala-sobre-resto-base", null, null, "5153.528"],
          ["escala-sobre-anualidades", null, null, "864"],
          ["escala-sobre-base", "689", 601_753, "6017.528"],
          ["escala-sobre-minimo", "691", 81_012, "810.12"],
          ["complemento-sobre-resto-base", null, null, "582.584"],
          ["complemento-sobre-anualidades", null, null, "54"],
          ["complemento-sobre-base", "624", 63_658, "636.584"],
          ["complemento-sobre-minimo", "625", 5_063, "50.6325"],
          ["cuota-escala-estatal", "626", 520_741, null],
          ["cuota-complemento", "627", 58_595, null],
          ["cuota-general", "693", 579_336, null],
        ])
        expect(
          pasoCuota(liquidacion, "escala-sobre-base", "estatal").fuentes
        ).toEqual(["LIRPF, art. 64 (BOE-A-2006-20764)"])
        expect(
          pasoCuota(liquidacion, "escala-sobre-base", "autonomico").fuentes
        ).toEqual(["LIRPF, art. 75 (BOE-A-2009-20375)"])
        expect(
          pasoCuota(liquidacion, "complemento-sobre-base", "estatal").fuentes
        ).toEqual(["LIRPF, DA 35.ª.1.a (BOE-A-2012-8745)"])
        expect(
          liquidacion.cuotaGeneral.estatal.anualidades?.complemento
        ).not.toBeNull()
        expect(
          liquidacion.cuotaGeneral.autonomico.anualidades?.complemento
        ).toBeNull()
      })
  )

  it.effect(
    "el incremento del mínimo pasa de 1.600 € en 2014 a 1.980 € en 2015 (Ley 26/2014)",
    () =>
      Effect.gen(function* () {
        const madrid = { ...N031, residencia: "madrid" } as const
        const l2014 = yield* liquidar({ ...madrid, ejercicio: 2014 })
        const l2015 = yield* liquidar({ ...madrid, ejercicio: 2015 })

        for (const [liquidacion, incremento, redaccion75] of [
          [l2014, 160_000, "BOE-A-2009-20375"],
          [l2015, 198_000, "BOE-A-2014-12327"],
        ] as const) {
          assert(liquidacion.anualidades?._tag === "EscalaSeparada")
          expect(liquidacion.anualidades.incrementoMinimoCentimos).toBe(
            incremento
          )
          for (const gravamen of ["estatal", "autonomico"] as const) {
            const cuota = liquidacion.cuotaGeneral[gravamen]
            expect(cuota.anualidades?.minimoIncrementado.centimos).toBe(
              cuota.minimoEnBaseGeneral.centimos + incremento
            )
          }
          expect(
            pasoCuota(
              liquidacion,
              "minimo-incrementado-en-base-general",
              "autonomico"
            ).fuentes
          ).toEqual([`LIRPF, art. 75 (${redaccion75})`])
        }
        expect(
          pasoCuota(l2014, "minimo-incrementado-en-base-general", "estatal")
            .fuentes
        ).toEqual(["LIRPF, art. 64 (BOE-A-2006-20764)"])
        expect(
          pasoCuota(l2015, "minimo-incrementado-en-base-general", "estatal")
            .fuentes
        ).toEqual(["LIRPF, art. 64 (BOE-A-2014-12327)"])
        expect(pasoCuota(l2014, "anualidades", null).casilla).toBe("523")
        expect(pasoCuota(l2015, "anualidades", null).casilla).toBe("471")
        // N055 del banco (2015): 5.569,75 − 715,35.
        expect(l2015.cuotaGeneral.estatal.cuota.centimos).toBe(485_440)
      })
  )

  it.effect(
    "anualidades no inferiores a la base liquidable general: cuota ordinaria",
    () =>
      Effect.gen(function* () {
        const base: HechosCorte1 = {
          ...N031,
          ejercicio: 2025,
          residencia: "madrid",
          anualidadesAlimentosHijos: null,
        }
        const ordinaria = yield* liquidar(base)

        for (const importe of [4_500_000, 5_000_000]) {
          const liquidacion = yield* liquidar({
            ...base,
            anualidadesAlimentosHijos: anualidades(importe),
          })
          assert(liquidacion.anualidades?._tag === "NoAplicable")
          expect(liquidacion.anualidades.motivo).toBe(
            "ImporteNoInferiorABaseLiquidableGeneral"
          )
          expect(liquidacion.cuotaGeneral).toEqual(ordinaria.cuotaGeneral)
          expect(cuotasIntegras(liquidacion)).toEqual([564_850, 500_103])
          expect(
            pasoCuota(liquidacion, "anualidades.cuota-ordinaria", null).fuentes
          ).toEqual([
            "LIRPF, art. 64 (BOE-A-2025-76)",
            "LIRPF, art. 75 (BOE-A-2025-76)",
          ])
          expect(liquidacion.pasos.some((p) => p.id === "anualidades")).toBe(
            false
          )
        }

        // Un céntimo por debajo ya separa: el resto de la base es 0,01 €.
        const separada = yield* liquidar({
          ...base,
          anualidadesAlimentosHijos: anualidades(4_499_999),
        })
        assert(separada.anualidades?._tag === "EscalaSeparada")
        expect(
          pasoCuota(separada, "escala-sobre-resto-base", "estatal").exacto
        ).toBe("0.00095")
        expect(separada.cuotaGeneral.estatal.cuota.centimos).toBe(546_040)
      })
  )

  it.effect(
    "el hijo sin derecho al mínimo (26 años, o que no convive) sí separa",
    () =>
      Effect.gen(function* () {
        const mayor = yield* liquidar({
          ...N031,
          ejercicio: 2025,
          residencia: "madrid",
          descendientes: [hijo(26)],
          anualidadesAlimentosHijos: anualidades(720_000, AL_PRIMER_HIJO),
        })
        assert(mayor.anualidades?._tag === "EscalaSeparada")
        expect(mayor.minimos.exclusiones.map((e) => e.indice)).toEqual([0])
        expect(mayor.cuotaGeneral.estatal.cuota.centimos).toBe(481_240)

        // Antes de 2015 solo es dudoso el hijo con derecho al mínimo.
        const ausente = yield* liquidar({
          ...N031,
          ejercicio: 2013,
          residencia: "madrid",
          descendientes: [hijo(10, { convive: false })],
          anualidadesAlimentosHijos: anualidades(720_000, AL_PRIMER_HIJO),
        })
        assert(ausente.anualidades?._tag === "EscalaSeparada")
        expect(ausente.anualidades.incrementoMinimoCentimos).toBe(160_000)
        expect(ausente.cuotaGeneral.estatal.cuota.centimos).toBe(579_336)
      })
  )

  describe("falla cerrado si la ley o los hechos no fijan el régimen", () => {
    it.effect(
      "antes de 2015, a un hijo con derecho al mínimo: la exclusión no regía",
      () =>
        Effect.gen(function* () {
          const error = yield* fallo({
            ...N031,
            ejercicio: 2014,
            residencia: "madrid",
            descendientes: [hijo(12, { titulares: 2 })],
            anualidadesAlimentosHijos: anualidades(720_000, AL_PRIMER_HIJO),
          })
          assert(error._tag === "LiquidacionCorte1NoDeterminada")
          expect(error.etapa).toBe("cuota-general")
          expect(error.motivo).toBe("AnualidadesConMinimoPorDescendientes")
          expect(error.detalle).toContain("1 de enero de 2015")
        })
    )

    it.effect(
      "N150 (Galicia 2025): custodia compartida sin reparto de la convivencia efectiva",
      () =>
        Effect.gen(function* () {
          // 45.000 € de alquiler y 7.200 € al hijo cuyo mínimo comparten los
          // dos progenitores: la STS 1054/2026 y el TEAC compatibilizan mínimo
          // y anualidades por períodos de convivencia que los hechos no traen.
          for (const ejercicio of [2013, 2025] as const) {
            const error = yield* fallo({
              ...N031,
              ejercicio,
              residencia: "galicia",
              descendientes: [hijo(12, { titulares: 2 })],
              anualidadesAlimentosHijos: anualidades(720_000, AL_PRIMER_HIJO),
            })
            assert(error._tag === "LiquidacionCorte1NoDeterminada")
            expect(error.etapa).toBe("cuota-general")
            expect(error.motivo).toBe("AnualidadesConMinimoPorDescendientes")
            expect(error.detalle).toContain(
              "STS 1054/2026, de 23 de septiembre, FJ 6.º"
            )
            expect(error.detalle).toContain("RG 00/10590/2022")
            expect(error.detalle).toContain(
              "períodos de convivencia efectiva sin solapamiento"
            )
          }
        })
    )

    it.effect(
      "custodia compartida con calendario efectivo sin solapamiento (Galicia 2025, STS 1054/2026): liquida casilla a casilla y conserva el empate gallego",
      () =>
        Effect.gen(function* () {
          // Caso independiente asimétrico (5 meses convivencia, 7 meses anualidad
          // judicial de 4.200 €), sin suponer reparto 50/50.
          const liquidacion = yield* liquidar({
            ...N031,
            ejercicio: 2025,
            residencia: "galicia",
            descendientes: [
              hijo(12, {
                titulares: 2,
                periodosConvivencia: [
                  { desde: "2025-01-01", hasta: "2025-05-31" },
                ],
              }),
            ],
            anualidadesAlimentosHijos: {
              importeCentimos: 720_000,
              perceptores: [
                {
                  _tag: "Descendiente",
                  indice: 0,
                  obligacionJudicial: true,
                  periodosAnualidad: [
                    {
                      desde: "2025-06-01",
                      hasta: "2025-12-31",
                      importeCentimos: 420_000,
                    },
                  ],
                },
              ],
            },
          })
          assert(liquidacion.anualidades?._tag === "EscalaSeparada")
          expect(liquidacion.anualidades.importeCentimos).toBe(420_000)
          expect(liquidacion.anualidades.incrementoMinimoCentimos).toBe(198_000)
          expect(liquidacion.anualidades.modalidad).toBe(
            "SucesivaCustodiaCompartida"
          )
          expect(liquidacion.minimos.estatal.total.centimos).toBe(675_000)
          expect(liquidacion.minimos.autonomico.total.centimos).toBe(704_050)
          expect(liquidacion.cuotaGeneral.estatal.escalaSobreBase.centimos).toBe(
            579_775
          )
          expect(
            liquidacion.cuotaGeneral.estatal.escalaSobreMinimo.centimos
          ).toBe(82_935)
          expect(liquidacion.cuotaIntegra.estatal.centimos).toBe(496_840)
          expect(
            liquidacion.cuotaGeneral.autonomico.escalaSobreBase.centimos
          ).toBe(562_436)
          // 9.020,50 € × 9 % = 811,845 € -> empate exacto de medio céntimo en Galicia.
          expect(
            liquidacion.cuotaGeneral.autonomico.escalaSobreMinimo
              .empateMedioCentimo
          ).toBe(true)
          expect(
            liquidacion.cuotaGeneral.autonomico.escalaSobreMinimo.exacto.toFixed()
          ).toBe("811.845")
          expect(
            liquidacion.cuotaGeneral.autonomico.escalaSobreMinimo.centimos
          ).toBe(81_185)
          expect(liquidacion.cuotaIntegra.autonomico.centimos).toBe(481_251)
          expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(978_091)
        })
    )

    it.effect(
      "custodia compartida con solapamiento temporal entre convivencia y anualidad falla cerrado",
      () =>
        Effect.gen(function* () {
          const error = yield* fallo({
            ...N031,
            ejercicio: 2025,
            residencia: "galicia",
            descendientes: [
              hijo(12, {
                titulares: 2,
                periodosConvivencia: [
                  { desde: "2025-01-01", hasta: "2025-06-15" },
                ],
              }),
            ],
            anualidadesAlimentosHijos: {
              importeCentimos: 720_000,
              perceptores: [
                {
                  _tag: "Descendiente",
                  indice: 0,
                  obligacionJudicial: true,
                  periodosAnualidad: [
                    {
                      desde: "2025-06-01",
                      hasta: "2025-12-31",
                      importeCentimos: 420_000,
                    },
                  ],
                },
              ],
            },
          })
          assert(error._tag === "LiquidacionCorte1NoDeterminada")
          expect(error.etapa).toBe("cuota-general")
          expect(error.motivo).toBe("AnualidadesConMinimoPorDescendientes")
          expect(error.detalle).toContain("se solapa")
        })
    )

    it.effect(
      "anualidades iguales a la base con un hijo con derecho al mínimo y otro sin él: no hay cuota ordinaria antes del reparto",
      () =>
        Effect.gen(function* () {
          const hechos: HechosCorte1 = {
            ...N031,
            ejercicio: 2025,
            residencia: "madrid",
            descendientes: [hijo(12, { titulares: 2 })],
            anualidadesAlimentosHijos: null,
          }
          const { bases } = yield* liquidar(hechos)
          for (const importe of [
            bases.baseLiquidableGeneral,
            bases.baseLiquidableGeneral + 100_000,
          ]) {
            const error = yield* fallo({
              ...hechos,
              anualidadesAlimentosHijos: anualidades(importe, [
                { _tag: "Descendiente", indice: 0 },
                { _tag: "SinMinimo" },
              ]),
            })
            assert(error._tag === "LiquidacionCorte1NoDeterminada")
            expect(error.motivo).toBe("AnualidadesConMinimoPorDescendientes")
          }
        })
    )

    it.effect(
      "a hijos con y sin derecho al mínimo: no consta el reparto del importe",
      () =>
        Effect.gen(function* () {
          for (const [descendientes, perceptores] of [
            [
              [hijo(12, { titulares: 2 }), hijo(10, { convive: false })],
              [
                { _tag: "Descendiente", indice: 0 },
                { _tag: "Descendiente", indice: 1 },
              ],
            ],
            [
              [hijo(12, { titulares: 2 })],
              [{ _tag: "Descendiente", indice: 0 }, { _tag: "SinMinimo" }],
            ],
          ] as const) {
            const error = yield* fallo({
              ...N031,
              ejercicio: 2025,
              residencia: "madrid",
              descendientes,
              anualidadesAlimentosHijos: anualidades(720_000, perceptores),
            })
            assert(error._tag === "LiquidacionCorte1NoDeterminada")
            expect(error.motivo).toBe("AnualidadesConMinimoPorDescendientes")
          }
        })
    )

    it.effect("hechos de anualidades contradictorios", () =>
      Effect.gen(function* () {
        const unHijo = [hijo(26)]
        const casos: ReadonlyArray<
          readonly [
            AnualidadesAlimentosHijosCorte1,
            ReadonlyArray<DescendienteMinimo>,
            string,
          ]
        > = [
          [anualidades(0), [], "0,00 €; sin anualidades el hecho es null"],
          [anualidades(-100), [], "1,00 €"],
          [anualidades(720_000, []), unHijo, "ningún hijo las percibe"],
          [
            anualidades(720_000, AL_PRIMER_HIJO),
            [],
            "el perceptor 0 no está entre los 0 descendientes",
          ],
          [
            anualidades(720_000, [{ _tag: "Descendiente", indice: 0.5 }]),
            unHijo,
            "el perceptor 0.5 no está",
          ],
          [
            anualidades(720_000, [
              { _tag: "Descendiente", indice: 0 },
              { _tag: "Descendiente", indice: 0 },
            ]),
            unHijo,
            "figura dos veces",
          ],
        ]
        for (const [hecho, descendientes, detalle] of casos) {
          const error = yield* fallo({
            ...N031,
            descendientes,
            anualidadesAlimentosHijos: hecho,
          })
          assert(error._tag === "LiquidacionCorte1NoDeterminada")
          expect(error.etapa).toBe("hechos")
          expect(error.motivo).toBe("HechosContradictorios")
          expect(error.detalle).toContain(detalle)
        }
      })
    )
  })

  it.effect(
    "la cuota general no baja de cero y el mínimo del ahorro no cambia (art. 56.2)",
    () =>
      Effect.gen(function* () {
        // Base general de 14.000 €, mínimo de 17.450 € y 2.000 € de ahorro.
        const hechos: HechosCorte1 = {
          ...N031,
          ejercicio: 2025,
          residencia: "madrid",
          capitalInmobiliario: alquiler(1_400_000),
          capitalMobiliario: intereses(200_000),
          descendientes: [hijo(10), hijo(8), hijo(2)],
          anualidadesAlimentosHijos: anualidades(200_000),
        }
        const liquidacion = yield* liquidar(hechos)
        const sinAnualidades = yield* liquidar({
          ...hechos,
          anualidadesAlimentosHijos: null,
        })

        // 1.140 + 190 − 1.368,75 = −38,75: la ley no deja que sea negativa.
        expect(
          pasoCuota(liquidacion, "escala-sobre-base", "estatal").centimos
        ).toBe(133_000)
        expect(
          pasoCuota(liquidacion, "escala-sobre-minimo", "estatal").centimos
        ).toBe(136_875)
        expect(
          pasoCuota(liquidacion, "cuota-general", "estatal")
        ).toMatchObject({ centimos: 0, operacion: "máx(0, [0528] − [0530])" })
        expect(cuotasIntegras(liquidacion)).toEqual([0, 0])
        expect(liquidacion.minimos).toEqual(sinAnualidades.minimos)
        expect(liquidacion.cuotasAhorro).toEqual(sinAnualidades.cuotasAhorro)
        expect(liquidacion.cuotasAhorro.estatal.minimoAhorro.centimos).toBe(
          200_000
        )
      })
  )

  it.effect(
    "N063 (Melilla 2016): la deducción del art. 68.4 opera sobre la cuota del art. 64",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar({
          ...N031,
          ejercicio: 2016,
          residencia: "melilla",
          capitalInmobiliario: [
            { ...alquiler(4_500_000)[0]!, obtenidoEnCeutaMelilla: true },
          ],
          ceutaMelilla: { _tag: "Residente" },
        })
        expect(cuotasIntegras(liquidacion)).toEqual([481_240, 481_240])
        expect([
          liquidacion.cuotaLiquida.estatal.centimos,
          liquidacion.cuotaLiquida.autonomico.centimos,
        ]).toEqual([240_620, 240_620])
      })
  )

  it.effect(
    "el céntimo de [0528] se fija una vez sobre la suma exacta de las dos escalas",
    () =>
      Effect.gen(function* () {
        const madrid2025 = (baseCentimos: number) =>
          liquidar({
            ...N031,
            ejercicio: 2025,
            residencia: "madrid",
            capitalInmobiliario: alquiler(baseCentimos),
            anualidadesAlimentosHijos: anualidades(100_100),
          })

        // 3.432,75 + 95,095 = 3.527,845: empate en la casilla, no antes.
        const empate = yield* madrid2025(3_000_100)
        const casilla = pasoCuota(empate, "escala-sobre-base", "estatal")
        expect(casilla).toMatchObject({
          casilla: "0528",
          centimos: 352_785,
          exacto: "3527.845",
          empateMedioCentimo: true,
        })
        expect(empate.empates).toContainEqual(casilla)
        expect(
          pasoCuota(empate, "escala-sobre-anualidades", "estatal")
            .empateMedioCentimo
        ).toBe(false)

        // 950,095 + 95,095 = 1.045,19; redondeadas por separado darían 1.045,20.
        const unica = yield* madrid2025(1_100_200)
        expect(pasoCuota(unica, "escala-sobre-base", "estatal")).toMatchObject({
          centimos: 104_519,
          exacto: "1045.19",
        })
      })
  )

  it.effect(
    "reproduce el ejemplo del Manual práctico de Renta 2025 (Comunitat Valenciana)",
    () =>
      Effect.gen(function* () {
        // Manual AEAT 2025, parte 1, cap. 15, pp. 961-963: base general de
        // 63.000 €, 12.000 € de anualidades y 5.000 € de base del ahorro.
        const liquidacion = yield* liquidar({
          ...N031,
          ejercicio: 2025,
          residencia: "comunitat-valenciana",
          capitalInmobiliario: alquiler(6_300_000),
          capitalMobiliario: intereses(500_000),
          anualidadesAlimentosHijos: anualidades(1_200_000),
        })
        expect([
          liquidacion.cuotaGeneral.estatal.cuota.centimos,
          liquidacion.cuotaGeneral.autonomico.cuota.centimos,
        ]).toEqual([771_040, 768_235])
        expect(
          pasoCuota(
            liquidacion,
            "minimo-incrementado-en-base-general",
            "autonomico"
          ).centimos
        ).toBe(808_500)
        expect(cuotasIntegras(liquidacion)).toEqual([818_540, 815_735])
      })
  )
})

const liquidarConRentas = (
  hechos: HechosCorte1,
  rentas: ReadonlyArray<ComponenteRenta>
) =>
  liquidarCorte1ConRentas(hechos, rentas).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

/** Rendimiento de una actividad que otro corte ya ha calificado y reducido. */
const actividad = (centimos: number): ComponenteRenta => ({
  concepto: "actividadEconomica",
  base: "general",
  clase: "rendimiento",
  centimos,
  obtenidaEnCeutaMelilla: false,
  parrafoCeutaMelilla: null,
  pasos: [],
})

describe("liquidarCorte1ConRentas: las anualidades de los arts. 64 y 75", () => {
  it.effect("sin rentas calificadas liquida igual que liquidarCorte1", () =>
    Effect.gen(function* () {
      expect(yield* liquidarConRentas(N031, [])).toEqual(yield* liquidar(N031))
    })
  )

  it.effect(
    "aplica la escala separada sobre la base que incluye la actividad",
    () =>
      Effect.gen(function* () {
        // El mismo neto de 45.000 € como actividad en vez de alquiler.
        const conActividad = yield* liquidarConRentas(
          { ...N031, capitalInmobiliario: [] },
          [actividad(4_500_000)]
        )
        const conAlquiler = yield* liquidar(N031)

        assert(conActividad.anualidades?._tag === "EscalaSeparada")
        expect(conActividad.anualidades).toEqual(conAlquiler.anualidades)
        expect(conActividad.bases.baseLiquidableGeneral).toBe(
          conAlquiler.bases.baseLiquidableGeneral
        )
        expect(cuotasIntegras(conActividad)).toEqual(
          cuotasIntegras(conAlquiler)
        )
      })
  )

  it.effect("falla en cerrado con anualidades contradictorias", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        liquidarConRentas(
          {
            ...N031,
            capitalInmobiliario: [],
            anualidadesAlimentosHijos: anualidades(720_000, AL_PRIMER_HIJO),
          },
          [actividad(4_500_000)]
        )
      )
      assert(error._tag === "LiquidacionCorte1NoDeterminada")
      expect(error.etapa).toBe("hechos")
      expect(error.motivo).toBe("HechosContradictorios")
      expect(error.detalle).toContain("no está entre los 0 descendientes")
    })
  )
})

describe("integración con base-imponible (F8): saldos arrastrables entre dos ejercicios", () => {
  it.effect(
    "traslada pérdidas generales y del ahorro de 2024 a 2025 mediante pendientesSiguienteEjercicio",
    () =>
      Effect.gen(function* () {
        // 2024: trabajo neto reducido 20.000 €, pérdida general no transmisión 8.000 €
        // (compensa 25 % × 20.000 = 5.000 €, quedan 3.000 € pendientes para 2025)
        // y pérdida por transmisión en ahorro de 4.000 € con intereses de 2.000 €
        // (compensa 25 % × 2.000 = 500 €, quedan 3.500 € pendientes para 2025).
        const liq2024 = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2024,
          trabajo: {
            ...ASALARIADO.trabajo!,
            rendimientoIntegroCentimos: 2_200_000,
            gastos: {
              ...ASALARIADO.trabajo!.gastos,
              cotizacionesSeguridadSocialCentimos: 0,
            },
          },
          capitalMobiliario: [
            mobiliario({ rendimientoIntegroCentimos: 200_000 }),
          ],
          transmisiones: [transmision({ resultadoCentimos: -400_000 })],
          gananciasNoTransmision: [
            { resultadoCentimos: -800_000, obtenidaEnCeutaMelilla: false },
          ],
        })

        expect(liq2024.bases.baseImponibleGeneral).toBe(1_500_000)
        expect(liq2024.bases.baseImponibleAhorro).toBe(150_000)
        expect(
          liq2024.bases.pendientesSiguienteEjercicio.compensacion
            .perdidasGeneral
        ).toEqual([{ anioOrigen: 2024, importeCentimos: 300_000 }])
        expect(
          liq2024.bases.pendientesSiguienteEjercicio.compensacion.perdidasAhorro
        ).toEqual([{ anioOrigen: 2024, importeCentimos: 350_000 }])

        // 2025: trabajo neto reducido 20.000 € (compensa los 3.000 € generales pendientes
        // dentro del límite de 5.000 € → BIG 17.000 €), ganancia ahorro 1.000 € e intereses
        // 4.000 € (compensa 1.000 € contra ganancias + 1.000 € = 25 % × 4.000 € contra
        // rendimientos → BIA 3.000 €, quedan 1.500 € pendientes para 2026).
        const liq2025 = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2025,
          trabajo: {
            ...ASALARIADO.trabajo!,
            rendimientoIntegroCentimos: 2_200_000,
            gastos: {
              ...ASALARIADO.trabajo!.gastos,
              cotizacionesSeguridadSocialCentimos: 0,
            },
          },
          capitalMobiliario: [
            mobiliario({ rendimientoIntegroCentimos: 400_000 }),
          ],
          transmisiones: [transmision({ resultadoCentimos: 100_000 })],
          pendientesBases: liq2024.bases.pendientesSiguienteEjercicio,
        })

        expect(liq2025.bases.baseImponibleGeneral).toBe(1_700_000)
        expect(liq2025.bases.baseLiquidableGeneral).toBe(1_700_000)
        expect(liq2025.bases.baseImponibleAhorro).toBe(300_000)
        expect(liq2025.bases.baseLiquidableAhorro).toBe(300_000)
        expect(
          liq2025.bases.pendientesSiguienteEjercicio.compensacion
            .perdidasGeneral
        ).toEqual([])
        expect(
          liq2025.bases.pendientesSiguienteEjercicio.compensacion.perdidasAhorro
        ).toEqual([{ anioOrigen: 2024, importeCentimos: 150_000 }])
      })
  )

  it.effect(
    "traslada una base liquidable general negativa (art. 50.3) y reduce la base sometida a gravamen del año siguiente",
    () =>
      Effect.gen(function* () {
        const liq2024 = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2024,
          trabajo: null,
          capitalInmobiliario: [
            {
              _tag: "Neto",
              rendimientoNetoCentimos: -500_000,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: false,
            },
          ],
        })

        expect(liq2024.bases.baseLiquidableGeneral).toBe(-500_000)
        expect(liq2024.bases.baseLiquidableGeneralSometidaAGravamen).toBe(
          -500_000
        )
        expect(liq2024.cuotaGeneral.estatal.cuota.centimos).toBe(0)
        expect(
          liq2024.bases.pendientesSiguienteEjercicio
            .basesLiquidablesGeneralesNegativas
        ).toEqual([{ anioOrigen: 2024, importeCentimos: 500_000 }])

        const liq2025 = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2025,
          pendientesBases: liq2024.bases.pendientesSiguienteEjercicio,
        })

        // Base liquidable 26.095 € − 5.000 € de base negativa de 2024 = 21.095 € gravados.
        expect(liq2025.bases.baseLiquidableGeneral).toBe(2_609_500)
        expect(liq2025.bases.baseLiquidableGeneralSometidaAGravamen).toBe(
          2_109_500
        )
        expect(liq2025.cuotaGeneral.baseLiquidableGeneral.centimos).toBe(
          2_109_500
        )
        expect(
          liq2025.bases.pendientesSiguienteEjercicio
            .basesLiquidablesGeneralesNegativas
        ).toEqual([])
      })
  )
})

describe("previsión social (arts. 51 y 52 LIRPF)", () => {
  it.effect(
    "liquida N024 (Castilla-La Mancha 2025, 32.000 €, plan individual 1.000 €) al céntimo con traza",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2025,
          residencia: "castilla-la-mancha",
          trabajo: {
            ...ASALARIADO.trabajo!,
            rendimientoIntegroCentimos: 3_200_000,
            gastos: {
              ...ASALARIADO.trabajo!.gastos,
              cotizacionesSeguridadSocialCentimos: 0,
            },
          },
          aportacionesPrevisionSocialCentimos: 100_000,
        })

        expect(liq.bases.baseImponibleGeneral).toBe(3_000_000)
        expect(liq.bases.reducciones).toBe(100_000)
        expect(liq.bases.baseLiquidableGeneral).toBe(2_900_000)
        expect(liq.cuotaLiquida.estatal.centimos).toBe(290_550)
        expect(liq.cuotaLiquida.autonomico.centimos).toBe(290_550)
        expect(
          liq.pasos.some(
            (p) =>
              p.etapa === "integracion" &&
              p.id === "reducciones.prevision-social.declarante"
          )
        ).toBe(true)
      })
  )

  it.effect(
    "aplica el límite del 30 % y traslada el exceso pendiente al ejercicio siguiente (art. 52.2)",
    () =>
      Effect.gen(function* () {
        // Trabajo íntegro 6.000 €, gasto art. 19.2.f 2.000 € → neto art. 19 = 4.000 €
        // (art. 20 reduce a 0 la base? No, añadimos alquiler de 10.000 € para anular art. 20
        // porque otras rentas > 6.500 € y tener base suficiente).
        // Límite porcentual art. 52.1.a: 30 % × 4.000 € = 1.200 € (< tope absoluto 1.500 €).
        // Aportación individual de 1.500 € → reduce 1.200 € y genera 300 € arrastrables a 2025.
        const liq2024 = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2024,
          trabajo: {
            ...ASALARIADO.trabajo!,
            rendimientoIntegroCentimos: 600_000,
            gastos: {
              ...ASALARIADO.trabajo!.gastos,
              cotizacionesSeguridadSocialCentimos: 0,
            },
          },
          capitalInmobiliario: [
            {
              _tag: "Neto",
              rendimientoNetoCentimos: 1_000_000,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: false,
            },
          ],
          aportacionesPrevisionSocialCentimos: 150_000,
        })

        expect(liq2024.trabajo?.rendimientoNeto.centimos).toBe(400_000)
        expect(liq2024.bases.baseImponibleGeneral).toBe(1_400_000)
        expect(liq2024.bases.reducciones).toBe(120_000)
        expect(liq2024.bases.baseLiquidableGeneral).toBe(1_280_000)
        expect(
          liq2024.bases.pendientesSiguienteEjercicio.excesosPrevisionSocial
            .declarante
        ).toEqual([{ anioOrigen: 2024, importeCentimos: 30_000 }])

        // En 2025, sin nueva aportación, reduce los 300 € arrastrados de 2024.
        const liq2025 = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2025,
          pendientesBases: liq2024.bases.pendientesSiguienteEjercicio,
        })

        expect(liq2025.bases.reducciones).toBe(30_000)
        expect(liq2025.bases.baseLiquidableGeneral).toBe(
          liq2025.bases.baseImponibleGeneral - 30_000
        )
        expect(
          liq2025.bases.pendientesSiguienteEjercicio.excesosPrevisionSocial
            .declarante
        ).toEqual([])
      })
  )

  it.effect(
    "limita la aportación individual al tope absoluto de 1.500 € sin trasladar el exceso sobre ese tope",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2025,
          aportacionesPrevisionSocialCentimos: 200_000,
        })

        expect(liq.bases.reducciones).toBe(150_000)
        expect(liq.bases.baseLiquidableGeneral).toBe(
          liq.bases.baseImponibleGeneral - 150_000
        )
        expect(
          liq.bases.pendientesSiguienteEjercicio.excesosPrevisionSocial
            .declarante
        ).toEqual([])
      })
  )

  it.effect(
    "deriva mayorDe50Anios desde la edad en 2014 (55 años, 20.000 € netos, 9.000 € → 9.000 € y no 6.000 €)",
    () =>
      Effect.gen(function* () {
        const base2014: HechosCorte1 = {
          ...ASALARIADO,
          ejercicio: 2014,
          contribuyente: { edad: 55, discapacidad: sinDiscapacidad },
          trabajo: {
            ...ASALARIADO.trabajo!,
            rendimientoIntegroCentimos: 2_000_000,
            gastos: {
              ...ASALARIADO.trabajo!.gastos,
              cotizacionesSeguridadSocialCentimos: 0,
            },
          },
        }

        // Aportación detallada sin `mayorDe50Anios` explícito: 50 % × 20.000 = 10.000 € → reduce 9.000 € (no 6.000 €).
        const detallada = yield* liquidar({
          ...base2014,
          previsionSocial: { aportacionesPropiasCentimos: 900_000 },
        })
        expect(detallada.trabajo?.rendimientoNeto.centimos).toBe(2_000_000)
        expect(detallada.bases.reducciones).toBe(900_000)

        // Aportación simple: mismo resultado de 9.000 €.
        const simple = yield* liquidar({
          ...base2014,
          aportacionesPrevisionSocialCentimos: 900_000,
        })
        expect(simple.bases.reducciones).toBe(900_000)

        // Excesos pendientes solos de 2013 (sin nueva aportación): aplica límite de mayores de 50 años.
        const soloExcesos = yield* liquidar({
          ...base2014,
          pendientesBases: {
            compensacion: {
              perdidasGeneral: [],
              rendimientosAhorroNegativos: [],
              perdidasAhorro: [],
            },
            basesLiquidablesGeneralesNegativas: [],
            excesosPrevisionSocial: {
              declarante: [{ anioOrigen: 2013, importeCentimos: 900_000 }],
            },
          },
        })
        expect(soloExcesos.bases.reducciones).toBe(900_000)
        expect(
          soloExcesos.bases.pendientesSiguienteEjercicio.excesosPrevisionSocial
            .declarante
        ).toEqual([])

        // Contradicción explícita entre `mayorDe50Anios` y la edad del contribuyente: falla cerrado.
        const contradiccion = yield* fallo({
          ...base2014,
          previsionSocial: {
            aportacionesPropiasCentimos: 900_000,
            mayorDe50Anios: false,
          },
        })
        assert(contradiccion._tag === "LiquidacionCorte1NoDeterminada")
        expect(contradiccion.etapa).toBe("integracion")
        expect(contradiccion.motivo).toBe("HechosContradictorios")
      })
  )
})

describe("deducciones estatales (F11) integradas en liquidarCorte1", () => {
  it.effect(
    "aplica N057 (Ceuta 2015, art. 68.4) una sola vez por su campo dedicado en F11",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar({
          ...ASALARIADO,
          ejercicio: 2015,
          residencia: "ceuta",
          trabajo: null,
          capitalInmobiliario: [
            {
              _tag: "Neto",
              rendimientoNetoCentimos: 2_800_000,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: true,
            },
          ],
          capitalMobiliario: [
            mobiliario({ rendimientoIntegroCentimos: 908_135 }),
          ],
          ceutaMelilla: { _tag: "Residente" },
        })

        // Ceuta 2015: [641] = 2.811,63 €, reparto 50/50 = 1.405,82 € por gravamen, una sola vez.
        expect(liq.cuotaIntegra.estatal.centimos).toBe(364_904)
        expect(liq.cuotaIntegra.autonomico.centimos).toBe(380_670)
        expect(
          liq.deduccionesEstatales.estatal.tramos[0]?.deducibleCentimos
        ).toBe(140_582)
        expect(
          liq.deduccionesEstatales.autonomica.tramos[0]?.deducibleCentimos
        ).toBe(140_582)
        expect(liq.cuotaLiquida.estatal.centimos).toBe(224_322)
        expect(liq.cuotaLiquida.autonomico.centimos).toBe(240_088)
        expect(liq.cuotaLiquidaTotalCentimos).toBe(464_410)
      })
  )

  it.effect(
    "rechaza en N057 (Ceuta 2015) deducciones genéricas art. 68 en ajenas para impedir doble deducción",
    () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          ejercicio: 2015,
          residencia: "ceuta",
          trabajo: null,
          capitalInmobiliario: [
            {
              _tag: "Neto",
              rendimientoNetoCentimos: 2_800_000,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: true,
            },
          ],
          capitalMobiliario: [
            mobiliario({ rendimientoIntegroCentimos: 908_135 }),
          ],
          ceutaMelilla: { _tag: "Residente" },
          deduccionesEstatales: {
            ajenas: {
              articulo68EstatalCentimos: 140_582,
              articulo68AutonomicaCentimos: 140_582,
              autonomicasCentimos: 0,
            },
          },
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.etapa).toBe("deducciones-estatales")
        expect(error.motivo).toBe("HechosContradictorios")
      })
  )

  it.effect(
    "combina vivienda habitual (DT 18.ª) con donativos limitados al 10 % de la base liquidable (art. 69.1)",
    () =>
      Effect.gen(function* () {
        // ASALARIADO Madrid 2025: base liquidable general = 26.095,00 €.
        // Vivienda (DT 18.ª): 10.000 € aportados → base topada a 9.040 € → 678 € estatal + 678 € autonómica.
        // Donativo Ley 49/2002 (no plurianual, no prioritaria): 5.000 € → límite art. 69.1 = 10 % × 26.095 € = 2.609,50 €.
        // Deducción donativos 2025: 80 % × 250 € + 40 % × 2.359,50 € = 200 € + 943,80 € = 1.143,80 € (571,90 € cada lado).
        // Total deducible por gravamen: 678,00 + 571,90 = 1.249,90 €.
        const sinDeducciones = yield* liquidar(ASALARIADO)
        const conDeducciones = yield* liquidar({
          ...ASALARIADO,
          deduccionesEstatales: {
            viviendaHabitual: {
              inversiones: [
                {
                  _tag: "AdquisicionOConstruccion",
                  cantidadesCentimos: 1_000_000,
                  anteriorA2013: true,
                },
              ],
              deduccionPreviaA2013: { _tag: "Practicada" },
              tramoAutonomico: { _tag: "Supletorio" },
            },
            donativos: {
              ley49: [
                {
                  entidad: "Fundación de prueba",
                  importeCentimos: 500_000,
                  plurianual: false,
                  actividadPrioritaria: false,
                },
              ],
              fundacionesNoLey49Centimos: 0,
              partidosPoliticosCentimos: 0,
            },
          },
        })

        expect(
          conDeducciones.deduccionesEstatales.estatal.tramos[0]
            ?.deducibleCentimos
        ).toBe(124_990)
        expect(
          conDeducciones.deduccionesEstatales.autonomica.tramos[0]
            ?.deducibleCentimos
        ).toBe(124_990)
        expect(conDeducciones.cuotaLiquida.estatal.centimos).toBe(
          sinDeducciones.cuotaIntegra.estatal.centimos - 124_990
        )
        expect(conDeducciones.cuotaLiquida.autonomico.centimos).toBe(
          sinDeducciones.cuotaIntegra.autonomico.centimos - 124_990
        )
      })
  )

  it.effect(
    "falla cerrado cuando F11 devuelve una deducción incompleta",
    () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          deduccionesEstatales: {
            viviendaHabitual: {
              inversiones: [
                {
                  _tag: "AdquisicionOConstruccion",
                  cantidadesCentimos: 500_000,
                  anteriorA2013: true,
                },
              ],
              deduccionPreviaA2013: { _tag: "MotivoDesconocido" },
              tramoAutonomico: { _tag: "Supletorio" },
            },
          },
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.etapa).toBe("deducciones-estatales")
        expect(error.motivo).toBe("DeduccionesEstatalesIncompletas")
      })
  )

  it.effect(
    "rechaza calendarios contradictorios entre descendiente y perceptor con anualidad de 1.000 € en junio (STS 1054/2026)",
    () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...ASALARIADO,
          ejercicio: 2025,
          residencia: "madrid",
          descendientes: [
            {
              edad: 10,
              discapacidad: sinDiscapacidad,
              rentasAnualesExcluidasExentasCentimos: 0,
              presentaDeclaracionConRentasSuperioresA1800: false,
              titulares: 2,
              convive: true,
              periodosConvivencia: [
                { desde: "2025-01-01", hasta: "2025-06-30" },
              ],
              fallecidoEnElEjercicio: false,
              adopcionOAcogimiento: null,
              fechaNacimiento: null,
            },
          ],
          anualidadesAlimentosHijos: {
            importeCentimos: 100_000,
            perceptores: [
              {
                _tag: "Descendiente",
                indice: 0,
                obligacionJudicial: true,
                // Calendario más estrecho que omite junio, donde el descendiente sí convivía.
                periodosConvivencia: [
                  { desde: "2025-01-01", hasta: "2025-05-31" },
                ],
                periodosAnualidad: [
                  {
                    desde: "2025-06-01",
                    hasta: "2025-06-30",
                    importeCentimos: 100_000,
                  },
                ],
              },
            ],
          },
        })
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.etapa).toBe("hechos")
        expect(error.motivo).toBe("HechosContradictorios")
      })
  )
})
